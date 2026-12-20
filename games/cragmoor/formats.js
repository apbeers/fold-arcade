// Cragmoor: save formats, and the conversions that bring old saves and worlds up to date.
// A player several updates behind runs every conversion in turn, oldest first. Read the
// "Saves" section of games/cragmoor/AGENTS.md before changing what is saved.
//
// Two kinds of saved data, each with its own version number:
//
// 1. A world's save: the plain JSON game.save() returns (player, chests, creatures, time...).
//    The kit keeps the world being played in its save slot and converts it with
//    game.saveVersion / game.saveMigrations (kit/storage.js); the other worlds on the phone
//    wait in k.db as "save:<id>" and are converted by upgradeSave() when opened. Both use
//    F.saveSteps, so one conversion serves both.
//
//      F.save = 2;
//      F.saveSteps[2] = (d) => ({ ...d, pets: d.pets || [] });       // from version 1 to 2
//
// 2. A world's blocks: its edited chunks ("<id>:<cx>,<cz>", run-length coded blocks and
//    meta) and the change list of a shared world ("<id>:changes"), in k.db. Their version is
//    "<id>:format" ({ v }; none means 1). When a world older than F.world is opened, every
//    chunk is converted in memory first; only when all of them converted are the originals
//    copied to "<id>:was<v>:<key>" and the converted ones written, then the new version.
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
// A chunk step edits blocks (Uint16Array) / meta (Uint8Array), indexed x + z * 16 + y * 256, in
// place, or returns { blocks, meta } to replace them. A changes step edits the flat
// [x, y, z, id, meta, ...] list in place or returns a new one. A step with neither (`{ same: true }`)
// changes no data: the new format only tells older versions of the game to keep out (they can't
// read it), so opening the world just records the new version, with nothing copied or rewritten.
// Never remove a step: old saves still need it.

export const F = {
  save: 3,          // the JSON save's version (game.saveVersion)
  saveSteps: {},    // N: (save) => save, from version N - 1 to N
  world: 2,         // the world blocks' format
  worldSteps: {},   // N: { chunk(blocks, meta, key), changes(list) } or { same: true }, from format N - 1 to N
};

// Format 2: block ids in 16 bits, so blocks can have ids from 256 to 4095 (defs.js). Saved chunks
// were always run-length coded into 16-bit numbers and change lists are plain numbers, so every
// format 1 world already reads as format 2: nothing to convert. Older versions of the game, which
// would cut a block id above 255 down to a byte, see format 2 and keep the world safe instead.
F.worldSteps[2] = { same: true };

// Save 2: a world's changes (edit/history.js, the saved field `edits`). A world saved before it had none: its
// recipe as it is becomes revision 0, its land's chunk-local settings (worldgen.js LOCAL_KEYS) land revision 0,
// and since nobody kept a list of the land it had made so far, every region of land round anywhere it is known
// to have been (the players, the spawn, the bed, places found; edited chunks are added when it opens) stays
// land revision 0 for good. Plain data only: this step must keep doing exactly this.
export const EDIT_REGION = 8;                  // chunks across a region of land (edit/history.js)
export const EDIT_MARGIN = 8;                  // regions round where a world from before edits is known to have been
export function editsFromSave(d) {
  const L = ['trees', 'plants', 'ores', 'caves', 'underground'];
  const g = d && d.gen && typeof d.gen === 'object' && !Array.isArray(d.gen) ? d.gen : (typeof d?.gen === 'number' && d.gen >= 2 ? {} : null);
  const land0 = g ? Object.fromEntries(L.map((k) => [k, typeof g[k] === 'number' && Number.isFinite(g[k]) ? g[k] : 1])) : null;
  const xs = [], zs = [];
  const at = (x, z) => { if (Number.isFinite(x) && Number.isFinite(z)) { xs.push(Math.floor(x / (16 * EDIT_REGION))); zs.push(Math.floor(z / (16 * EDIT_REGION))); } };
  at(d?.player?.x, d?.player?.z);
  if (Array.isArray(d?.spawn)) at(d.spawn[0], d.spawn[2]);
  if (Array.isArray(d?.bed)) at(d.bed[0], d.bed[2]);
  for (const f of Object.values(d?.found && typeof d.found === 'object' ? d.found : {})) at(f?.x, f?.z);
  for (const p of Object.values(d?.guests && typeof d.guests === 'object' ? d.guests : {})) at(p?.x, p?.z);
  if (!xs.length) at(0, 0);
  const m = EDIT_MARGIN;
  return { revs: [], lands: [land0], cur: 0, land: {}, old: [Math.min(...xs) - m, Math.min(...zs) - m, Math.max(...xs) + m, Math.max(...zs) + m] };
}
// (a save written back by an older phone keeps the newer keys it had, `edits` among them: kept as they are)
F.saveSteps[2] = (d) => ({ ...d, edits: d.edits && typeof d.edits === 'object' && Array.isArray(d.edits.lands) ? d.edits : editsFromSave(d) });

// Save 3: new worlds start from a preset (recipes/presets/: Plain by default), not the whole base game. A world
// saved before it without a recipe of its own (made before recipes, or a copy without one) played by the base
// game's settings as they were: it gets its own copy of them, so it keeps every feature it had whatever the
// base game or the presets become. The settings below are recipes/base.js as it was at save 3, as plain data
// (never edit them); its land parts come from the world's own land settings (`gen`, the land's truth), field by
// field as recipe.js recipeFromGen read them then; a world from before land settings keeps the base land.
export const EVERYTHING_3 = Object.freeze({
  world: { name: '', intro: '', seed: '' },
  land: { size: 1, variety: 1, ocean: 1, mountains: 1, rivers: 1, lakes: 1, trees: 1, plants: 1, caves: 1, ores: 1, volcanic: 1, wonders: 1, underground: 1, biomes: {} },
  places: { places: 1, villages: 1, structures: 1, storyPlaces: true, kinds: {}, wonders: {}, names: { first: [], second: [] }, palette: { wall: '', post: '', floor: '', roof: '', shape: '' } },
  settlements: { eras: {}, towns: 0, cities: 0, citySize: 1, walls: 1, ports: 1, detail: 1, crews: 'friendly' },
  realms: { count: 1, size: 1, depth: 1, kinds: {}, folk: 'deep', hidden: 0.25 },
  creatures: { hostile: true, animals: 1, monsters: 1, spawns: {} },
  rules: { mode: 'survival', dayLength: 1, startKit: [['apple', 3]], guestCreative: false, keepInventory: false, goalHints: false, fireSpread: true, pets: { digging: true, digMinutes: 6 } },
  weather: { frequency: {}, wind: 1, climate: 'normal', biomes: {} },
  skies: { clouds: 1, systems: 1, fronts: true, weatherMatters: true, life: true, water: true, sea: true, events: 1, redMoon: true, winter: true, microclimates: true, seasonal: true },
  seasons: { on: true, length: 7, fixed: null, start: 'spring', winterCrops: 0.4 },
  talk: { chattiness: 1, gossip: 1, hints: 1, unreliable: 0.1, voices: false, model: true, people: {} },
  pastimes: { fastTravel: true, travelCost: 1, roads: true, boards: true, bounties: 1, fruit: 1, buffs: true, skills: true, skillPace: 1 },
  towns: { life: 1, repair: 1, growth: 1, decline: 1, settlers: 1, commissions: true, trust: 3, traders: 1, bandits: 0, economy: 1, festivals: true },
  community: { charters: true, movers: 1, projects: 1, projectSize: 1, roles: true, perks: 1, addWorld: 'on', addPieces: 8 },
  theme: { fog: '', haze: 0 },
  giants: { amount: 0, scale: 2, kinds: {} },
});
const LAND_3 = ['size', 'variety', 'ocean', 'mountains', 'rivers', 'lakes', 'trees', 'plants', 'caves', 'ores', 'volcanic', 'wonders', 'underground'];
export function recipeFromSave3(d) {
  const r = { format: 1, name: 'Everything', about: 'Made before presets: every system the game has.', preset: 'everything', ...JSON.parse(JSON.stringify(EVERYTHING_3)) };
  const g = d && d.gen && typeof d.gen === 'object' && !Array.isArray(d.gen) ? d.gen : null;
  const n = (v, x) => (typeof v === 'number' && Number.isFinite(v) ? v : x);
  const map = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? { ...v } : {});
  if (g) {
    for (const k of LAND_3) r.land[k] = n(g[k], r.land[k]);
    r.land.biomes = map(g.biomes);
    for (const k of ['places', 'villages', 'structures']) r.places[k] = n(g[k], r.places[k]);
    r.places.storyPlaces = g.story !== false;
    r.places.kinds = map(g.kinds);
    r.places.wonders = map(g.wkinds);
    if (g.names && Array.isArray(g.names.a) && Array.isArray(g.names.b)) r.places.names = { first: g.names.a.slice(), second: g.names.b.slice() };
    if (g.palette && typeof g.palette === 'object') r.places.palette = { ...r.places.palette, ...g.palette };
    const v = n(g.v, 3);
    if (v >= 4) {
      r.settlements = { eras: map(g.eras), towns: n(g.towns, 0), cities: n(g.cities, 0), citySize: n(g.citySize, 1), walls: n(g.walls, 1), ports: n(g.ports, 1), detail: n(g.detail, 1), crews: g.crews === 'hostile' ? 'hostile' : 'friendly' };
      if (g.giants && typeof g.giants === 'object') r.giants = { amount: n(g.giants.n, 0), scale: n(g.giants.s, 2), kinds: map(g.giants.k) };
    }
    if (v >= 5) r.realms = { count: n(g.realms, 1), size: n(g.realmSize, 1), depth: n(g.realmDepth, 1), kinds: map(g.realmKinds), folk: typeof g.realmFolk === 'string' ? g.realmFolk : 'deep', hidden: n(g.realmHidden, 0.25) };
  }
  const id = d && d.story && typeof d.story.id === 'string' ? d.story.id : null;
  r.story = id && /^[a-z0-9_]{1,40}$/.test(id) && id !== 'custom' ? id : 'none';
  if (typeof d?.guestCreative === 'boolean') r.rules.guestCreative = d.guestCreative;
  if (typeof d?.goalHints === 'boolean') r.rules.goalHints = d.goalHints;
  return r;
}
F.saveSteps[3] = (d) => (d.recipe && typeof d.recipe === 'object' && !Array.isArray(d.recipe) ? d : { ...d, recipe: recipeFromSave3(d) });

// A world that can't be opened yet; its data is untouched.
export class WorldKept extends Error {
  constructor(message, { newer = false, cause = null } = {}) { super(message); this.newer = newer; this.cause = cause; }
}

// A world's save from the phone ("save:<id>"), brought up to F.save. Throws if it can't be.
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

// Bring a world's blocks in k.db up to F.world before it opens. Resolves to its format record
// ({ v, from?, checked? }); throws WorldKept (nothing changed) if it can't be converted.
// rle / decode: world.js's coding, passed in to keep this file free of imports.
export async function prepareWorld(db, id, { rle, decode }) {
  if (!db) return { v: F.world };
  const rec = await db.get(`${id}:format`);
  const v = Number.isInteger(rec?.v) ? rec.v : 1;
  if (v > F.world) throw new WorldKept(`made by a newer Cragmoor (world format ${v})`, { newer: true });
  if (v === F.world) {
    if (!rec) { const r = { v }; await db.set(`${id}:format`, r); return r; }
    return rec;
  }
  // steps that change no data (format 2): record the version, touch nothing else
  let converts = false;
  for (let s = v + 1; s <= F.world; s++) {
    const step = F.worldSteps[s];
    if (!step) throw new WorldKept(`no conversion to world format ${s}`);
    if (step.chunk || step.changes) converts = true;
  }
  if (!converts) {
    const r = { v: F.world, from: v, at: Date.now() };
    await db.set(`${id}:format`, r);
    return r;
  }
  const was = `${id}:was${v}:`;
  const keys = (await db.keys(`${id}:`)).map((k) => k.slice(id.length + 1)).filter((k) => CHUNK_KEY.test(k));
  const out = [];
  try {
    for (const key of keys) {
      // a copy from a run that stopped half way is the true original
      const orig = (await db.get(was + key)) ?? (await db.get(`${id}:${key}`));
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
    const origChanges = (await db.get(`${was}changes`)) ?? (await db.get(`${id}:changes`));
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
    for (const [key, , conv] of out) await db.set(`${id}:${key}`, conv);
    if (changes) await db.set(`${id}:changes`, changes);
    const r = { v: F.world, from: v, at: Date.now(), checked: false };
    await db.set(`${id}:format`, r);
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
  await db.set(`${id}:format`, { ...rec });
  for (const k of await db.keys(`${id}:was`)) await db.del(k);
}
