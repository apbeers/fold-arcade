// Cragmoor checks, in plain Node: sharing a world (share.js). A world packed as a file with your builds and
// things (or a fresh start), imported as a new world with a new id that opens with the builds in place; the
// world it came from untouched; bad, damaged and newer files refused with nothing written; world codes (seed and
// recipe) both ways, short for a built-in recipe. Runs with a stand-in for k.db (IndexedDB).
//
//   node tools/tests/bots/cragmoor-share.mjs

const { loadGame, check, done } = await import('../lib/kit-stub.mjs');
const { B, I } = await import('../../../games/cragmoor/defs.js');
const { SEED, flatSpot, LAND } = await import('../lib/cragmoor.mjs');

function fakeDB() {
  const m = new Map();
  return {
    m,
    get: async (k) => (m.has(k) ? structuredClone(m.get(k)) : undefined),
    set: async (k, v) => { m.set(k, structuredClone(v)); },
    del: async (k) => { m.delete(k); },
    keys: async (p = '') => [...m.keys()].filter((k) => k.startsWith(p)),
  };
}
const db = fakeDB();
const tick = () => new Promise((r) => setTimeout(r, 0));
const g = await loadGame('cragmoor');
const d = g.debug, sh = d.share;
g.k.db = db;
async function play(secs) { for (let i = 0; i < secs * 60; i++) { g.game.update(1 / 60, g.k); if (i % 4 === 0) await tick(); } }
async function untilOpen(max = 10) {
  for (let i = 0; i < max * 60; i++) {
    g.game.update(1 / 60, g.k); await tick();
    if (d.S.phase !== 'title' && d.world?.ready && !d.S.player.frozen) return true;
  }
  return false;
}
const snapshot = (id) => JSON.stringify([...db.m].filter(([k]) => k.startsWith(`${id}:`) || k === `save:${id}`).sort().map(([k, v]) => [k, v && v.b ? [Array.from(v.b), Array.from(v.m)] : v]));

d.reset(g.k, SEED, LAND);
for (let i = 0; i < 20; i++) { g.game.update(1 / 60, g.k); await tick(); }
d.S.startQueued = true;
await untilOpen();
const [x, y, z] = flatSpot(d);
await play(0.3);
const id = d.S.worldId, name = d.S.name;
d.world.set(x + 2, y + 1, z, B.gold || B.stone);
const built = d.world.get(x + 2, y + 1, z);
d.give(B.stone, 7);
await play(0.2);
await d.stashWorld();
for (let i = 0; i < 10; i++) await tick();
check('a world with a build in it, kept on the phone', built > 0 && !!(await db.get(`save:${id}`)) && (await db.keys(`${id}:`)).some((k) => /,/.test(k)));
const before = snapshot(id);

const f = await sh.packWorld(id);
const head = JSON.parse(f.text);
check('it packs into one file, compressed, named after the world', head.kind === 'cragmoor-world' && head.v === 1 && typeof head.gz === 'string' && f.name.endsWith('.cragworld.json') && head.name === name, f.name);
const w = await sh.readWorldFile(f.text);
check('the file reads back: the save and the changed chunks', w.save.worldId === id && w.records.some(([k]) => /,/.test(k)) && !!w.format);
const e = await sh.addSharedWorld(w);
check('importing adds a new world with its own id and “(shared)”', e.id !== id && e.name === `${name} (shared)` && d.worldList().some((x) => x.id === e.id));
check('the world it came from is untouched', snapshot(id) === before);
const ok = await d.switchWorld(e.id) && await untilOpen();
check('the shared world opens', ok && d.S.worldId === e.id && d.S.name === e.name, `${d.S.worldId} ${d.S.name}`);
await play(0.5);
check('with the build in place', d.world.get(x + 2, y + 1, z) === built);
check('and the sharer’s things in the bag', d.S.player.inv.some((s) => s && s.id === B.stone && s.n >= 7));
check('it is an own world (Singleplayer), not a copy of a shared one', !d.S.shared && !d.S.from);

// a fresh start
await d.stashWorld();
const fresh = await sh.readWorldFile((await sh.packWorld(id, { fresh: true })).text);
check('Fresh start: an empty bag, at the start, full health', !fresh.save.player.inv.some(Boolean) && fresh.save.player.hp === 20 && Math.abs(fresh.save.player.x - (fresh.save.spawn[0] + 0.5)) < 0.01);

// bad files: refused, nothing written
const count = db.m.size, list = d.worldList().length;
const refuse = async (text) => { try { await sh.readWorldFile(text); return null; } catch (err) { return err.message; } };
check('a file that isn’t a world is refused', /isn’t a shared Cragmoor world/.test(await refuse('hello')) && /isn’t a shared/.test(await refuse('{"kind":"other"}')));
check('a damaged one too', /damaged/.test(await refuse(JSON.stringify({ ...head, gz: head.gz.slice(0, 200) }))));
check('one from a newer Cragmoor asks for an update', /newer/.test(await refuse(JSON.stringify({ ...head, v: 2 }))));
const newer = JSON.parse(JSON.stringify({ kind: 'cragmoor-world', v: 1, name: 'X', body: { save: { ...w.save, sv: 999 }, records: [] } }));
check('as does a save from a newer version', /newer/.test(await refuse(JSON.stringify(newer))));
const junk = { kind: 'cragmoor-world', v: 1, name: 'J', body: { save: w.save, records: [['../evil', 1], ['save:x', {}], ['1,1', { b: { $ta: 'Nope', d: 'AA' } }], ['2,2', 'notachunk']] } };
const jw = await sh.readWorldFile(JSON.stringify(junk));
check('records it can’t use are left out', jw.records.length === 0);
check('nothing was written by the refused files', db.m.size === count && d.worldList().length === list);
const plain = JSON.stringify({ kind: 'cragmoor-world', v: 1, name: 'P', body: JSON.parse(JSON.stringify({ save: w.save, records: [] })) });
check('a file packed without compression reads too', (await sh.readWorldFile(plain)).save.seed === w.save.seed);

// world codes
const save = await db.get(`save:${id}`);
const code = await sh.worldCode(save);
const back = await sh.readCode(code);
check('a world code holds the seed and recipe', code.startsWith('CRAG1.') && back.seed === save.seed && !!back.recipe && back.name === name, code);
check('a built-in recipe’s code is short enough to type', code.length < 80, String(code.length));
const custom = { ...save, recipe: { ...back.recipe, name: 'My Odd World', about: 'Something of my own making with lots of words in it' } };
const c2 = await sh.worldCode(custom), b2 = await sh.readCode(c2);
check('a recipe of your own goes in the code whole', b2.recipe.name === 'My Odd World' && b2.seed === save.seed);
check('codes are found in pasted text, spaces and all', sh.findCode(`here: ${code.slice(0, 10)} ${code.slice(10)} !`) === code);
check('a wrong code reads as none', (await sh.readCode('CRAG1.AAAAAAAAAA')) === null && (await sh.readCode('hello')) === null);
d.createFromRecipe(b2.recipe, { seed: b2.seed, name: 'From a code' });
await untilOpen();
check('a code makes the world: same seed, same recipe', d.S.seed === save.seed && d.S.recipe?.name === 'My Odd World');
done();
