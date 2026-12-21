// Storage never fails silently (kit/storage.js, kit/health.js, Cragmoor's world writes): a write the phone
// refuses (storage full) is reported (a note for Copy report), kept in memory, read back from memory, and
// written once the phone takes it again; nothing is lost. A Cragmoor chunk or change list that fails to save
// is kept and tried again until it lands, and a newer write of the same key is never undone by an old retry.
//
//   node tools/tests/bots/storage.mjs

const mem = new Map();
let full = false;     // the pretend phone's storage is full
const quota = () => { const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; return e; };
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { if (full && k !== 'fold-arcade.problems') throw quota(); mem.set(k, String(v)); },
  removeItem: (k) => mem.delete(k), key: (i) => [...mem.keys()][i], get length() { return mem.size; },
};
Object.keys = ((orig) => (o) => (o === globalThis.localStorage ? [...mem.keys()] : orig(o)))(Object.keys);
const { makeSave, makeStore, unsavedKeys } = await import('../../../kit/storage.js');
const { failing, setReadOnly } = await import('../../../kit/health.js');
const { problemLog } = await import('../../../kit/problems.js');
const { World } = await import('../../../games/cragmoor/world.js');

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms) { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await wait(50); } return !!fn(); }

// ---------------------------------------------------------------- the save slot and k.store, storage full
const save = makeSave('g', 1), store = makeStore('g');
save.write({ hp: 3 });
full = true;
const ok = save.write({ hp: 9 });
store.set('opts', { music: false });
check('a save the phone refuses says so (write returns false)', ok === false);
check('…and is reported (Copy report has it)', problemLog().some((p) => p.game === 'g' && /Couldn’t save/.test(p.text) && /full/.test(p.text)), JSON.stringify(problemLog()[0]));
check('…and the kit knows it is still failing', failing().some(([g]) => g === 'g'), JSON.stringify(failing()));
check('the newest save is kept in memory and read back from there', save.read()?.data.hp === 9 && store.get('opts')?.music === false);
check('the last good save on the phone is untouched', JSON.parse(mem.get('fold-arcade.g.save')).data.hp === 3);
full = false;
await until(() => !unsavedKeys().length, 5000);
check('once there is room again, the waiting writes land by themselves', JSON.parse(mem.get('fold-arcade.g.save') || '{}').data?.hp === 9 && JSON.parse(mem.get('fold-arcade.g.opts') || '{}').music === false, unsavedKeys().join());
check('…and nothing is reported as failing any more', !failing().length, JSON.stringify(failing()));

// a save put aside (its conversion failed) while storage is full stays where it is
mem.clear();
makeSave('h', 1).write({ hp: 7 });
full = true;
const broken = makeSave('h', 2, { 2: () => { throw new Error('bug'); } });
broken.read();
full = false;
check('a save that can’t be put aside (storage full) is not removed', JSON.parse(mem.get('fold-arcade.h.save') || 'null')?.data?.hp === 7 || JSON.parse(mem.get('fold-arcade.h.save.kept.v1') || 'null')?.data?.hp === 7);

// read-only (another window is the one writing): nothing is written
mem.clear();
setReadOnly('r', true);
makeSave('r', 1).write({ hp: 1 }); makeStore('r').set('x', 1);
check('a game open read-only writes nothing', !mem.has('fold-arcade.r.save') && !mem.has('fold-arcade.r.x'));
setReadOnly('r', false);

// ---------------------------------------------------------------- Cragmoor's world writes
function flakyDB() {
  const m = new Map();
  let refuse = 0;
  const db = {
    m,
    set refuse(n) { refuse = n; },
    get: async (k) => (m.has(k) ? structuredClone(m.get(k)) : undefined),
    set: async (k, v) => { await wait(1); if (refuse > 0 && /:(-?\d+,-?\d+|changes)$/.test(k)) { refuse--; throw quota(); } m.set(k, structuredClone(v)); },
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
check('a chunk the phone refuses is kept to try again', w.unsaved === 2 && !db.m.has('wtest:0,0'), `waiting ${w.unsaved}`);
await until(() => w.unsaved === 0 && db.m.has('wtest:0,0') && db.m.has('wtest:changes'), 12000);
check('…and lands once the phone takes it', db.m.has('wtest:0,0') && db.m.has('wtest:changes') && w.unsaved === 0, `waiting ${w.unsaved}`);

// an old failed write never undoes a newer one
db.refuse = 1;
w.put('1,1', { b: new Uint16Array([1]), m: new Uint16Array([1]) });     // fails
await wait(10);
w.put('1,1', { b: new Uint16Array([9]), m: new Uint16Array([9]) });     // the newer one lands
await wait(4500);
check('a newer write of the same chunk wins over the retry of an older one', db.m.get('wtest:1,1')?.b?.[0] === 9 && w.unsaved === 0, JSON.stringify(db.m.get('wtest:1,1')));
w.stopped = true;

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
