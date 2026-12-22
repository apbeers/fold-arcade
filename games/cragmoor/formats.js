// Cragmoor: save formats, and the conversions that bring old saves and worlds up to date.
// A player several updates behind runs every conversion in turn, oldest first. Read the
// "Saves" section of games/cragmoor/AGENTS.md before changing what is saved.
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
  save: 2,          // the JSON save's version (game.saveVersion)
  saveSteps: {      // N: (save) => save, from version N - 1 to N
    // 2: a world's "meta" no longer holds a player (whoever saved last): each has their own record, MINE below.
    // The slot's save (this player's) is as it was; a meta from version 1 still has a player in it, and
    // worlds.js myPart() works out whose.
    2: (d) => d,
  },
  world: 1,         // the world blocks' format
  worldSteps: {},   // N: { chunk(blocks, meta, key), changes(list) }, from format N - 1 to N
};

// What in a save is the player's, not the world's: kept in their own record in the world (k.worlds.mine).
const MINE = ['player', 'bed', 'stats', 'goals', 'seen', 'placedKinds', 'seenVaults', 'dead', 'flying'];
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
  const v = Number.isInteger(rec?.v) ? rec.v : 1;
  if (v > F.world) throw new WorldKept(`made by a newer Cragmoor (world format ${v})`, { newer: true });
  if (v === F.world) {
    // a new world writes nothing until it has something to keep (world.js put): no empty worlds online
    if (!rec) { if (!(await db.keys('')).length) return { v, fresh: true }; const r = { v }; await db.set('format', r); return r; }
    return rec;
  }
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
