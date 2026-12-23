// Cragmoor's world writes on a phone that is full (games/cragmoor/world.js): a chunk or change list that fails to save is
// kept and tried again until it lands, and a newer write of the same key is never undone by an old retry.
//
//   node games/cragmoor/tests/writes.mjs

import '../../../tools/tests/lib/clock.mjs';
import { check, done } from '../../../tools/tests/lib/kit-stub.mjs';
import { World } from '../world.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms) { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await wait(50); } return !!(await fn()); }
const quota = () => { const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; return e; };

function flakyDB() {
  const m = new Map();
  let refuse = 0;
  const db = {
    m,
    set refuse(n) { refuse = n; },
    get: async (k) => (m.has(k) ? structuredClone(m.get(k)) : undefined),
    set: async (k, v) => { await wait(1); if (refuse > 0 && /^(-?\d+,-?\d+|changes)$/.test(k)) { refuse--; throw quota(); } m.set(k, structuredClone(v)); },
    del: async (k) => { if (refuse > 0) { refuse--; throw quota(); } m.delete(k); },
    keys: async (p = '') => [...m.keys()].filter((k) => k.startsWith(p)),
  };
  return db;
}
const db = flakyDB();
const w = new World({ seed: 7, worldId: 'wtest', db, workers: false, radius: 1 });
await w.opened;
check('test world opens', w.ready && !w.failed);
db.refuse = 3;
w.put('0,0', { b: new Uint16Array([1, 2]), m: new Uint16Array([0]) });
w.put('changes', [1, 2, 3, 4, 5]);
await wait(30);
check('a chunk the phone refuses is kept to try again', w.unsaved === 2 && !db.m.has('0,0'), `waiting ${w.unsaved}`);
await until(() => w.unsaved === 0 && db.m.has('0,0') && db.m.has('changes'), 12000);
check('…and lands once the phone takes it', db.m.has('0,0') && db.m.has('changes') && w.unsaved === 0, `waiting ${w.unsaved}`);
check('a new world records its format with its first piece', db.m.get('format')?.v >= 1);

// an old failed write never undoes a newer one
db.refuse = 1;
w.put('1,1', { b: new Uint16Array([1]), m: new Uint16Array([1]) });     // fails
await wait(10);
w.put('1,1', { b: new Uint16Array([9]), m: new Uint16Array([9]) });     // the newer one lands
await wait(4500);
check('a newer write of the same chunk wins over the retry of an older one', db.m.get('1,1')?.b?.[0] === 9 && w.unsaved === 0, JSON.stringify(db.m.get('1,1')));
w.stopped = true;

done();
