// The kit's save slot (kit/storage.js): old saves are converted step by step, and a save whose
// conversion fails is kept aside, never lost, and comes back once a fixed conversion ships.
//
//   node tools/tests/bots/saves.mjs
const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k), key: (i) => [...mem.keys()][i], get length() { return mem.size; },
};
Object.keys = ((orig) => (o) => (o === globalThis.localStorage ? [...mem.keys()] : orig(o)))(Object.keys);
const { makeSave } = await import('../../../kit/storage.js');

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };
const raw = (k) => JSON.parse(mem.get(`fold-arcade.g.save${k}`) || 'null');

// version 1 save, game now at version 3 with two conversions
makeSave('g', 1).write({ hp: 5 });
const v3 = { 2: (d) => ({ ...d, mp: 0 }), 3: (d) => ({ life: d.hp, mp: d.mp }) };
const s = makeSave('g', 3, v3).read();
check('a save two versions old is converted step by step', s?.v === 3 && s.data.life === 5 && s.data.mp === 0, JSON.stringify(s));
check('the original is backed up', raw('.backup.v1')?.data.hp === 5);
check('the slot now holds the converted save', raw('')?.v === 3);

// a broken conversion: kept, not lost
mem.clear();
makeSave('g', 1).write({ hp: 7 });
const broken = { 2: () => { throw new Error('bug'); } };
check('a failed conversion starts fresh', makeSave('g', 2, broken).read() === null);
check('…but keeps the save aside', raw('.kept.v1')?.data.hp === 7 && raw('') === null);
check('…and still keeps it after another launch with the bug', makeSave('g', 2, broken).read() === null && raw('.kept.v1')?.data.hp === 7);
const fixed = makeSave('g', 2, { 2: (d) => ({ ...d, fixed: true }) }).read();
check('a fixed conversion brings it back', fixed?.data.hp === 7 && fixed.data.fixed && raw('.kept.v1') === null, JSON.stringify(fixed));

// no conversion for a step: kept too
mem.clear();
makeSave('g', 1).write({ a: 1 });
check('a missing conversion keeps the save', makeSave('g', 3, { 3: (d) => d }).read() === null && raw('.kept.v1')?.data.a === 1);
// a newer save than the game (a downgrade): left alone
mem.clear();
makeSave('g', 5).write({ new: 1 });
check('a save from a newer version is kept, not overwritten', makeSave('g', 4).read() === null && raw('.kept.v5')?.data.new === 1);
// keep(): the game's load threw
mem.clear();
const slot = makeSave('g', 1);
slot.write({ x: 1 });
slot.keep();
check('a save the game could not load is kept', raw('') === null && raw('.kept.v1')?.data.x === 1);

console.log(`\n${pass}/${pass + fail} passed`);
process.exitCode = fail ? 1 : 0;
