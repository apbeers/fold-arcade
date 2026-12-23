// Cragmoor: save formats, and the conversions that bring old saves and worlds up to date.
// A player several updates behind runs every conversion in turn, oldest first. Read
// games/cragmoor/SAVES.md before changing what is saved.
//
// Two kinds of saved data, each with its own version number:
//
// 1. A world's save: the plain JSON game.save() returns (player, chests, creatures, time...).
//    The kit keeps the world being played in its save slot and converts it with
//    game.saveVersion / game.saveMigrations (kit/storage.js); every world also keeps it in its
//    own store (k.worlds) as "meta", converted by upgradeSave() when opened. Both use
//    F.saveSteps, so one conversion serves both.
//
//      F.save = 2;
//      F.saveSteps[2] = (d) => ({ ...d, pets: d.pets || [] });       // from version 1 to 2
//
// 2. A world's blocks: its edited chunks ("<cx>,<cz>", run-length coded blocks and meta) and
//    the change list of a shared world ("changes"), in the world's store. Their version is
//    "format" ({ v }; none means 1). When a world older than F.world is opened, every
//    chunk is converted in memory first; only when all of them converted are the originals
//    copied to "was<v>:<key>" and the converted ones written, then the new version.
//    The copies are deleted once the converted world has been played for a while. If a
//    conversion throws, nothing is written: the world is kept as it was, the player is told
//    it needs an update, and the next update (with the conversion fixed) tries again.
//
//      F.world = 2;
//      F.worldSteps[2] = {
//        chunk(blocks, meta, key) { for (let i = 0; i < blocks.length; i++) if (blocks[i] === 40) blocks[i] = 41; },
//        changes(list) { for (let i = 3; i < list.length; i += 5) if (list[i] === 40) list[i] = 41; },
//      };
//
// A chunk step edits blocks / meta (Uint8Array, x + z * 16 + y * 256) in place, or returns
// { blocks, meta } to replace them. A changes step edits the flat [x, y, z, id, meta, ...] list
// in place or returns a new one. Never remove a step: old saves still need it.

export const F = {
  save: 5,          // the JSON save's version (game.saveVersion)
  saveSteps: {      // N: (save) => save, from version N - 1 to N
    // 2: a world's "meta" no longer holds a player (whoever saved last): each has their own record, MINE below.
    // The slot's save (this player's) is as it was; a meta from version 1 still has a player in it, and
    // worlds.js myPart() works out whose.
    2: (d) => d,
    // 3: Cragmoor made simpler: vaults and their boss, bees and honey, the Cooking Pot and stews are gone. What a
    // player had of them becomes something ordinary worth about as much (swapSlot below), wherever it is: bags,
    // chests, on the ground, what the host keeps for each guest. Worlds from before keep their sunken halls as plain
    // ruins (halls: gen.js builds them only for these), so explored land stays as it was.
    3: (d) => {
      const slots = (list) => (Array.isArray(list) ? list.map(swapSlot) : list);
      const bag = (p) => (p && typeof p === 'object' ? { ...p, inv: slots(p.inv) } : p);
      const without = (o, ids) => (o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).filter(([k]) => !ids.includes(k))) : o);
      const each = (o, fn) => (o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, fn(v)])) : o);
      const { vaults, seenVaults, ...out } = d;
      if (out.player) out.player = bag(out.player);
      if (out.guests) out.guests = each(out.guests, bag);
      if (out.chests) out.chests = each(out.chests, slots);
      if (Array.isArray(out.loose)) out.loose = out.loose.map((l) => {      // [item, n, x, y, z, age, wear, keep]
        if (!Array.isArray(l) || !SWAPS[l[0]]) return l;
        const s = swapSlot({ id: l[0], n: l[1], dmg: l[6] });
        return [s.id, s.n, l[2], l[3], l[4], l[5], s.dmg, ...l.slice(7)];
      });
      if (out.goals) out.goals = without(out.goals, ['heart']);
      if (out.seen) out.seen = without(out.seen, Object.keys(SWAPS));
      if (out.placedKinds) out.placedKinds = without(out.placedKinds, Object.keys(SWAPS));
      if (typeof out.seed === 'number') out.halls = true;                     // (the world's part, not a player's)
      return out;
    },
    // 4: weather has a strength, and the snow that has settled (settle.js)
    4: (d) => (d.weather && typeof d.weather === 'object' ? { ...d, weather: { hard: d.weather.kind === 'storm' ? 0.9 : 0.5, lay: 0, cold: 0.42, ...d.weather } } : d),
    // 5: buckets. Nothing changes; an older Cragmoor, which doesn't know the new items, waits for its update instead of
    // opening a bag or chest with one in it.
    5: (d) => d,
  },
  world: 2,         // the world blocks' format
  worldSteps: {     // N: { chunk(blocks, meta, key), changes(list) }, from format N - 1 to N
    // 2: beehives (102) become a log like the trunk they hung on, cooking pots (103) a forge, which cooks too
    2: {
      chunk(blocks, meta) { for (let i = 0; i < blocks.length; i++) if (OLD_BLOCKS[blocks[i]]) { blocks[i] = OLD_BLOCKS[blocks[i]]; meta[i] = 0; } },
      changes(list) { for (let i = 3; i < list.length; i += 5) if (OLD_BLOCKS[list[i]]) { list[i] = OLD_BLOCKS[list[i]]; list[i + 1] = 0; } },
    },
  },
};

// Save step 3 and world step 2: what each thing that's gone becomes. Plain numbers, never to change: old saves need them.
const OLD_BLOCKS = { 102: 8, 103: 26 };
const SWAPS = {             // item: [what it becomes, how many for one]
  102: [12, 8],             // beehive: ashwood planks
  103: [131, 3],            // cooking pot: iron ingots
  141: [185, 1], 221: [185, 1],     // berry stew, harvest stew: root pie
  212: [132, 5],            // maw heart: sunstone
  213: [163, 1],            // Heartblade: sunstone sword, as worn as it was
  216: [19, 1],             // glass jar: glass
  217: [167, 1], 219: [167, 2],     // honey jar, honey cake: bread
  218: [138, 1],            // honeycomb: silk
  220: [194, 2],            // fish stew: grilled fish
  222: [134, 2],            // glazed roast: roast meat
};
function swapSlot(s) {
  const to = s && SWAPS[s.id];
  if (!to) return s;
  return { ...s, id: to[0], n: (s.n || 1) * to[1], dmg: s.id === 213 ? Math.floor((s.dmg || 0) * 1500 / 2500) : 0 };
}

// What in a save is the player's, not the world's: kept in their own record in the world (k.worlds.mine).
const MINE = ['player', 'bed', 'stats', 'goals', 'seen', 'placedKinds', 'dead', 'flying'];
// A save as [the world's part (its "meta"), the player's part].
export function splitSave(d) {
  const w = {}, me = { sv: d.sv, savedAt: d.savedAt };
  for (const [k, v] of Object.entries(d)) (MINE.includes(k) ? me : w)[k] = v;
  return [w, me];
}

// A world that can't be opened yet; its data is untouched.
export class WorldKept extends Error {
  constructor(message, { newer = false, cause = null } = {}) { super(message); this.newer = newer; this.cause = cause; }
}

// A world's save (its store's "meta"), brought up to F.save. Throws if it can't be.
export function upgradeSave(d) {
  if (!d || typeof d !== 'object') throw new WorldKept('not a save');
  const from = Number.isInteger(d.sv) ? d.sv : 1;
  if (from > F.save) throw new WorldKept(`saved by a newer Cragmoor (save version ${from})`, { newer: true });
  let out = d;
  for (let v = from + 1; v <= F.save; v++) {
    const step = F.saveSteps[v];
    if (typeof step !== 'function') throw new WorldKept(`no conversion to save version ${v}`);
    out = step(structuredClone(out));
    if (!out || typeof out !== 'object') throw new WorldKept(`conversion to save version ${v} returned nothing`);
    out.sv = v;
  }
  return out;
}

// The save checks game.load() makes, without loading it.
export function saveProblem(d) {
  if (!d || typeof d.seed !== 'number' || !d.player || !Array.isArray(d.player.inv)) return 'bad save';
  return null;
}

const CHUNK_KEY = /^-?\d+,-?\d+$/;

// Bring a world's blocks (db: its store) up to F.world before it opens. Resolves to its format record
// ({ v, from?, checked? }); throws WorldKept (nothing changed) if it can't be converted.
// rle / decode: world.js's coding, passed in to keep this file free of imports.
export async function prepareWorld(db, id, { rle, decode }) {
  if (!db) return { v: F.world };
  const rec = await db.get('format');
  // a new world writes nothing until it has something to keep (world.js put): no empty worlds online
  if (!rec && !(await db.keys('')).length) return { v: F.world, fresh: true };
  const v = Number.isInteger(rec?.v) ? rec.v : 1;
  if (v > F.world) throw new WorldKept(`made by a newer Cragmoor (world format ${v})`, { newer: true });
  if (v === F.world) return rec;
  const was = `was${v}:`;
  const keys = (await db.keys('')).filter((k) => CHUNK_KEY.test(k));
  const out = [];
  try {
    for (const key of keys) {
      // a copy from a run that stopped half way is the true original
      const orig = (await db.get(was + key)) ?? (await db.get(key));
      if (!orig) continue;
      let blocks, meta;
      try { ({ blocks, meta } = decode(orig)); } catch { continue; }   // unreadable: left as it is (world.js keeps it aside)
      for (let s = v + 1; s <= F.world; s++) {
        const step = F.worldSteps[s];
        if (!step) throw new Error(`no conversion to world format ${s}`);
        const r = step.chunk?.(blocks, meta, key);
        if (r) ({ blocks, meta } = r);
      }
      out.push([key, orig, { b: rle(blocks), m: rle(meta) }]);
    }
    let changes = null;
    const origChanges = (await db.get(`${was}changes`)) ?? (await db.get('changes'));
    if (Array.isArray(origChanges)) {
      changes = origChanges.slice();
      for (let s = v + 1; s <= F.world; s++) {
        const r = F.worldSteps[s]?.changes?.(changes);
        if (r) changes = r;
      }
    }
    // everything converted: keep the originals, then write the new, then say so
    for (const [key, orig] of out) if ((await db.get(was + key)) == null) await db.set(was + key, orig);
    if (changes && (await db.get(`${was}changes`)) == null) await db.set(`${was}changes`, origChanges);
    for (const [key, , conv] of out) await db.set(key, conv);
    if (changes) await db.set('changes', changes);
    const r = { v: F.world, from: v, at: Date.now(), checked: false };
    await db.set('format', r);
    return r;
  } catch (e) {
    if (e instanceof WorldKept) throw e;
    throw new WorldKept(`world conversion from format ${v} failed: ${e?.message || e}`, { cause: e });
  }
}

// The converted world has been played: the originals can go.
export async function confirmWorld(db, id, rec) {
  if (!db || !rec || rec.checked !== false) return;
  rec.checked = true;
  await db.set('format', { ...rec });
  for (const k of await db.keys('was')) await db.del(k);
}
