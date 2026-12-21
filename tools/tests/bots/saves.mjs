// The kit's save slot (kit/storage.js on kit/vault.js): old saves are converted step by step, and a save
// whose conversion fails is kept aside, never lost, and comes back once a fixed conversion ships.
//
//   node tools/tests/bots/saves.mjs
import { createVault } from '../../../kit/vault.js';
const { makeSave, openSaves } = await import('../../../kit/storage.js');

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };
let V = createVault({ local: null, idb: null, report: false });
const fresh = () => { V = createVault({ local: null, idb: null, report: false }); };
// a launch of the game: its save read before it starts, as kit.js does
const launch = async (version, migrations = {}) => { await V.idle(); return makeSave('g', version, migrations, await openSaves('g', V), V); };
const raw = async (k) => { await V.idle(); return k ? V.read('g', 'keep', `save${k}`) : V.read('g', 'save', 'slot'); };

// version 1 save, game now at version 3 with two conversions
(await launch(1)).write({ hp: 5 });
const v3 = { 2: (d) => ({ ...d, mp: 0 }), 3: (d) => ({ life: d.hp, mp: d.mp }) };
const s = (await launch(3, v3)).read();
check('a save two versions old is converted step by step', s?.v === 3 && s.data.life === 5 && s.data.mp === 0, JSON.stringify(s));
check('the original is backed up', (await raw('.backup.v1'))?.data.hp === 5);
check('the slot now holds the converted save', (await raw(''))?.v === 3);

// a broken conversion: kept, not lost
fresh();
(await launch(1)).write({ hp: 7 });
const broken = { 2: () => { throw new Error('bug'); } };
check('a failed conversion starts fresh', (await launch(2, broken)).read() === null);
check('…but keeps the save aside', (await raw('.kept.v1'))?.data.hp === 7 && (await raw('')) === null);
check('…and still keeps it after another launch with the bug', (await launch(2, broken)).read() === null && (await raw('.kept.v1'))?.data.hp === 7);
const fixed = (await launch(2, { 2: (d) => ({ ...d, fixed: true }) })).read();
check('a fixed conversion brings it back', fixed?.data.hp === 7 && fixed.data.fixed && (await raw('.kept.v1')) === null, JSON.stringify(fixed));

// no conversion for a step: kept too
fresh();
(await launch(1)).write({ a: 1 });
check('a missing conversion keeps the save', (await launch(3, { 3: (d) => d })).read() === null && (await raw('.kept.v1'))?.data.a === 1);
// a newer save than the game (a downgrade): left alone
fresh();
(await launch(5)).write({ new: 1 });
check('a save from a newer version is kept, not overwritten', (await launch(4)).read() === null && (await raw('.kept.v5'))?.data.new === 1);
// keep(): the game's load threw
fresh();
const slot = await launch(1);
slot.write({ x: 1 });
slot.keep();
check('a save the game could not load is kept', (await raw('')) === null && (await raw('.kept.v1'))?.data.x === 1);
// a slot that couldn't be read at launch isn't taken for empty: what's there is put aside before a write
fresh();
(await launch(1)).write({ old: 1 });
await V.idle();
const blind = makeSave('g', 1, {}, null, V);     // (no read before it: as if the phone's storage didn't answer)
blind.write({ new: 1 });
await blind.flushed();
const aside = (await V.entries('g', 'keep', 'save.unread.')).map(([, x]) => x);
check('a save over a slot that wasn’t read first puts the old one aside', aside.some((x) => x.data?.old === 1) && (await raw(''))?.data.new === 1, JSON.stringify(aside));

console.log(`\n${pass}/${pass + fail} passed`);
process.exitCode = fail ? 1 : 0;
