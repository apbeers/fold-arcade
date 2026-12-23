// Storage never fails silently (kit/vault.js, kit/storage.js, kit/health.js): a write
// the phone refuses (storage full) is reported (a note for Copy report), kept in memory, read back from memory,
// and written once the phone takes it again; nothing is lost. (A Cragmoor
// world's own writes: bots/cragmoor-writes.mjs)
//
//   node tools/tests/bots/storage.mjs

import '../lib/clock.mjs';
import { createVault, memoryLocal, memoryBig } from '../../../kit/vault.js';
const { makeSave, makeStore, openSaves } = await import('../../../kit/storage.js');
const { failing, setReadOnly } = await import('../../../kit/health.js');
const { problemLog } = await import('../../../kit/problems.js');

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms) { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await wait(50); } return !!(await fn()); }
const quota = () => { const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; return e; };

// a phone whose storage can be full: small records (localStorage) and big ones (IndexedDB)
let full = false;
const ls = memoryLocal(), setItem = ls.setItem;
ls.setItem = (k, v) => { if (full) throw quota(); setItem(k, v); };
const bigMem = memoryBig(), put = bigMem.put;
bigMem.put = (entries) => (full ? Promise.reject(quota()) : put(entries));
const V = createVault({ local: ls, idb: null });
V._setBig(bigMem);

// ---------------------------------------------------------------- the save slot and k.store, storage full
const save = makeSave('g', 1, {}, await openSaves('g', V), V), store = makeStore('g', V);
save.write({ hp: 3 });
await V.idle();
full = true;
save.write({ hp: 9 });
const ok = store.set('opts', { music: false });
await wait(50);
check('a setting the phone refuses says so (set returns false)', ok === false);
check('…and is reported (Copy report has it)', problemLog().some((p) => p.game === 'g' && /Couldn’t save/.test(p.text) && /full/.test(p.text)), JSON.stringify(problemLog()[0]));
check('…and the kit knows it is still failing', failing().some(([g]) => g === 'g') && V.status().local.ok === false, JSON.stringify(failing()));
check('the newest save is kept in memory and read back from there', save.read()?.data.hp === 9 && store.get('opts')?.music === false && (await V.read('g', 'save', 'slot'))?.data.hp === 9);
check('the last good save on the phone is untouched', bigMem.map.get('g/save/slot')?.v.data.hp === 3);
full = false;
await until(() => !V.unsaved().length, 9000); await V.idle();
check('once there is room again, the waiting writes land by themselves', bigMem.map.get('g/save/slot')?.v.data.hp === 9 && JSON.parse(ls.getItem('fa:g/store/opts') || '{}').v?.music === false, V.unsaved().join());
check('…and nothing is reported as failing any more', !failing().length && V.status().local.ok, JSON.stringify(failing()));

// read-only (another window is the one writing): nothing is written
setReadOnly('r', true);
makeSave('r', 1, {}, null, V).write({ hp: 1 }); makeStore('r', V).set('x', 1);
await V.idle();
check('a game open read-only writes nothing', !bigMem.map.has('r/save/slot') && ls.getItem('fa:r/store/x') == null);
setReadOnly('r', false);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
