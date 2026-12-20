// Cragmoor: a world's generation settings, the one place every tunable of the land lives. Pure, no
// imports: the world worker, the online server and the tests all read it.
//
// A world keeps its settings in its save (worlds.js saves `gen`, world scope) and they never change once
// it's made: its chunks were built with them. A save with no `gen` is from before lands: land 1, made
// exactly as it always was (gen.js column()). Everything that asks the seed about the ground (gen.js,
// land2.js, sites.js and the places, the map, the spawn) reads the settings through gen.js genOf(seed),
// set when a world opens (worlds.js), carried by every message to the world worker and in the host's
// welcome to guests (together.js), so every phone builds the same ground.
//
// The defaults are the newest land (`v`) as designed. A land never changes once shipped: land 2 worlds are
// land 2 with these numbers (setGen(seed, 2) is land 2's defaults), and the settings land 3 added (volcanic,
// wonders, underground) are read only by land 3. To add a setting: a default here, its range in RANGE, read it
// where it matters (only in a new land version, if it would change an older land's ground), and a line in the
// Guide's "Lands and biomes" topic. To add a preset: an entry in PRESETS (only what differs).

export const GEN_VERSION = 7;            // the land a new world gets: `v` of a new world
export const LAND_MAX = 7;               // the newest land this version can build (land 7: land 6 with the eras' dungeons)

// Every setting, its default and what it does. Numbers are multipliers unless said: 1 is as designed.
export const DEFAULT_GEN = {
  v: 7,             // the land version (generator): 2 = land2.js, 3 = land2.js's land 3 shape and gen3.js, 4 = land 3's
                    // shape built by gen/'s stages, with the eras' villages, towns and cities (eras/), 5 = land 4 and
                    // the deep realms (gen/realms.js), 6 = land 5 with the generation sweep's fixes, 7 = land 6 with
                    // the eras' dungeons (gen/dungeons.js) and the sweep's next fixes (docs/lands.md)
  size: 1,          // how big everything is: continents, mountain ranges, rivers and biomes (0.5 compact, 2 vast)
  variety: 1,       // how fast one biome gives way to the next, apart from size (2: twice as many, smaller)
  ocean: 1,         // how much of the world is sea (0 nearly none, 2 islands in open sea)
  mountains: 1,     // height and number of mountain ranges, cliffs and plateaus (0 none)
  rivers: 1,        // rivers (0 none, 2 twice as many)
  lakes: 1,         // mountain lakes and oases (0 none)
  trees: 1,         // how many trees (0 none)
  plants: 1,        // grass, flowers, canes, coral, lily pads (0 none)
  caves: 1,         // how much of the ground is hollow (0 solid)
  ores: 1,          // how much ore is in the rock (0 none)
  places: 1,        // places to find: camps, towers, temples, castles, deep places (0 none, 2 twice as many)
  villages: 1,      // villages, and the people in them (0 none, 2 about half as many again)
  structures: 1,    // the old things: ruined hamlets, ruins, cave dungeons, sunken vaults (0 none)
  volcanic: 1,      // land 3: volcanoes, geysers and hot vents (0 none, 2 twice as many)
  wonders: 1,       // land 3: the rest of nature's wonders: arches, stone bridges, sinkholes and cenotes, sea stacks
                    // and arches, basalt coasts, star craters, salt flats, waterfalls, boulders, fallen logs (0 none)
  underground: 1,   // land 3: the kinds of cave: lush caves, dripstone, crystal caverns, lava tubes, underground lakes
                    // and lava pools deep down (0 plain caves only)
  // land 4 (gen/, eras/): settlements of the eras. Only in a land 4 world's settings (cleanGen), so the
  // settings of lands 2 and 3 are exactly what they were.
  eras: {},         // land 4: an era's key (eras/index.js) -> weight; none: Frontier, the classic villages
  towns: 0,         // land 4: towns (bigger than villages: a main street, shops by trade, a square) (0 none)
  cities: 0,        // land 4: cities (districts, a centre, walls and gates, docks) (0 none)
  citySize: 1,      // land 4: how big towns and cities are (0.5 small, 2 vast)
  walls: 1,         // land 4: walls and gates round towns and cities (0 none, 2 every one)
  ports: 1,         // land 4: harbours, docks and ships by the sea (0 none)
  detail: 1,        // land 4: how much is in and round each building: furniture, props, wear (0 plain, 2 rich)
  crews: 'friendly',// land 4: pirate crews (the Pirates era): 'friendly' traders or 'hostile' raiders
  // land 5 (gen/realms.js): the deep realms, towns in huge caverns far under ground. Only in a land 5 world's
  // settings (cleanGen), so land 4's settings are exactly what they were.
  realms: 1,        // land 5: how many deep realms (0 none, 1 about one in every three or four big stretches of land, 3 most)
  realmSize: 1,     // land 5: how big their caverns are, and how many (0.5 small, 2 vast)
  realmDepth: 1,    // land 5: how deep they lie (0.5 just under the hills, 2 down near the lava)
  realmKinds: {},   // land 5: a kind of realm (REALM_KINDS) -> weight 0..3; none set: every kind alike
  realmFolk: 'deep',// land 5: who lives there: 'deep' the deep folk's own look, 'eras' the world's eras, or an era's key
  realmHidden: 0.25,// land 5: how many have no way in from the surface, found only by digging (0 none, 1 all)
  // land 7 (gen/dungeons.js): the eras' dungeons, rooms under the ground with traps, puzzles, loot and a boss.
  // Only in a land 7 world's settings (cleanGen), so land 6's settings are exactly what they were.
  dungeons: 1,      // land 7: how many dungeons (0 none, 1 about one in every four or five stretches of land, 3 most)
  dungeonSize: 1,   // land 7: how many rooms each has (0.5 a handful, 2 a maze of them)
  dungeonTraps: 1,  // land 7: how many of their rooms are trapped (0 none, 2 most)
  dungeonKinds: {}, // land 7: an era's key -> weight 0..3 for which kinds of dungeon (none set: the world's own eras)
  story: true,      // the story's places stay even where places or villages are thinned out (STORY_KINDS);
                    // with story false and places 0 there is no Emberhold either
  biomes: {},       // a biome's key (BIOME_KEYS) -> weight: 0 off (its neighbours take its ground),
                    // 1 as designed (the default for any not listed), 2-3 it spreads over its neighbours
};

// The range each number may take (cleanGen clamps to it).
export const RANGE = {
  size: [0.4, 2.5], variety: [0.25, 3], ocean: [0, 2], mountains: [0, 2], rivers: [0, 2], lakes: [0, 3],
  trees: [0, 2], plants: [0, 2], caves: [0, 2], ores: [0, 3], places: [0, 3], villages: [0, 3], structures: [0, 3],
  volcanic: [0, 3], wonders: [0, 3], underground: [0, 2],
};
// Land 4's own numbers (only in land 4 settings).
// citySize over 2 (huge and colossal towns and cities) came later: only recipes that ask for it reach it.
export const RANGE4 = { towns: [0, 3], cities: [0, 3], citySize: [0.5, 4], walls: [0, 2], ports: [0, 2], detail: [0, 2] };
export const LAND4_KEYS = ['eras', ...Object.keys(RANGE4), 'crews'];
// Land 5's own (only in land 5 settings).
export const RANGE5 = { realms: [0, 3], realmSize: [0.5, 2], realmDepth: [0.5, 2], realmHidden: [0, 1] };
export const REALM_KINDS = ['miners', 'mushroom', 'crystal', 'forge', 'ruined'];
export const LAND5_KEYS = [...Object.keys(RANGE5), 'realmKinds', 'realmFolk'];
// Land 7's own (only in land 7 settings).
export const RANGE7 = { dungeons: [0, 3], dungeonSize: [0.5, 2], dungeonTraps: [0, 2] };
export const LAND7_KEYS = [...Object.keys(RANGE7), 'dungeonKinds'];
// Biome keys for `biomes`, by kind number (land2.js KINDS). Rivers, lakes and the open sea go by their own
// settings, not here.
export const BIOME_KEYS = ['meadow', 'forest', 'desert', 'tundra', 'highlands', 'shore', null, 'birch', 'gloamwood', 'taiga', 'blossom',
  'jungle', 'savanna', 'badlands', 'dunes', 'swamp', 'mangrove', 'moor', 'flowers', 'snowy', 'icespikes', 'glacier', 'deepocean',
  'reef', 'stonyshore', null, null, null, 'saltflats', 'basalt', null, null];
// (28 Salt Flats and 29 Basalt Coast are land 3's; 30 Volcano and 31 Star Crater go by the volcanic and wonders
// settings)

// Ready-made worlds for the Create New World screen. Each is DEFAULT_GEN with these changes.
export const PRESETS = [
  { key: 'default', name: 'Default', about: 'Every land and every place, as designed.', gen: {} },
  { key: 'empty', name: 'Empty', about: 'Just the land and its wonders: no places, villages, ruins or story.', gen: { places: 0, villages: 0, structures: 0, story: false } },
  { key: 'wild', name: 'Wild', about: 'No villages or people; more trees, rivers, lakes, volcanoes and wonders.', gen: { villages: 0, story: false, trees: 1.5, plants: 1.6, rivers: 1.5, lakes: 1.8, places: 0.6, volcanic: 1.8, wonders: 1.8, underground: 1.5 } },
  { key: 'bustling', name: 'Bustling', about: 'More villages, market towns, a city or two, and more places to find.', gen: { villages: 2.2, places: 2, structures: 1.5, towns: 1.5, cities: 0.8, eras: { frontier: 2, medieval: 1 } } },
  { key: 'islands', name: 'Islands', about: 'Islands scattered over warm seas, and the odd volcano.', gen: { ocean: 1.9, size: 0.8, mountains: 0.6, volcanic: 1.5, biomes: { reef: 2 } } },
  { key: 'mountains', name: 'Mountains', about: 'High ranges, cliffs and glaciers, lakes and falls in the hills.', gen: { mountains: 2, lakes: 1.6, ocean: 0.6, volcanic: 1.3, wonders: 1.3, biomes: { glacier: 2, taiga: 2 } } },
  { key: 'compact', name: 'Compact', about: 'Smaller lands, closer together: many biomes in a short walk.', gen: { size: 0.55, variety: 2 } },
];

const num = (v, d, [lo, hi]) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);

// Any saved or received settings (maybe damaged, maybe from a newer version) to ones this version can
// build: every number clamped and filled with its default, unknown biomes dropped. null stays null (land 1).
export function cleanGen(g) {
  if (g == null) return null;
  if (typeof g !== 'object' || Array.isArray(g)) return { ...DEFAULT_GEN, biomes: {} };
  const out = { v: Number.isInteger(g.v) && g.v >= 2 ? Math.min(g.v, LAND_MAX) : GEN_VERSION };   // (an old land stays its own)
  for (const [k, r] of Object.entries(RANGE)) out[k] = num(g[k], DEFAULT_GEN[k], r);
  if (out.v >= 4) {
    out.eras = weights(g.eras && typeof g.eras === 'object' ? Object.fromEntries(Object.entries(g.eras).sort()) : null, 3, true) || {};
    for (const [k, r] of Object.entries(RANGE4)) out[k] = num(g[k], DEFAULT_GEN[k], r);
    out.crews = g.crews === 'hostile' ? 'hostile' : 'friendly';
    const gi = cleanGiants(g.giants);
    if (gi) out.giants = gi;
  }
  if (out.v >= 5) {
    for (const [k, r] of Object.entries(RANGE5)) out[k] = num(g[k], DEFAULT_GEN[k], r);
    const rk = {};
    if (g.realmKinds && typeof g.realmKinds === 'object') for (const k of REALM_KINDS) if (typeof g.realmKinds[k] === 'number' && Number.isFinite(g.realmKinds[k])) rk[k] = Math.round(Math.max(0, Math.min(3, g.realmKinds[k])) * 100) / 100;
    out.realmKinds = rk;
    out.realmFolk = word(g.realmFolk) ? g.realmFolk : 'deep';
  }
  if (out.v >= 7) {
    for (const [k, r] of Object.entries(RANGE7)) out[k] = num(g[k], DEFAULT_GEN[k], r);
    out.dungeonKinds = weights(g.dungeonKinds && typeof g.dungeonKinds === 'object' ? Object.fromEntries(Object.entries(g.dungeonKinds).sort()) : null, 3, true) || {};
  }
  out.story = g.story !== false;
  out.biomes = {};
  if (g.biomes && typeof g.biomes === 'object') for (const [k, w] of Object.entries(g.biomes)) if (BIOME_KEYS.includes(k) && typeof w === 'number' && Number.isFinite(w)) out.biomes[k] = Math.max(0, Math.min(3, w));
  cleanExtras(g, out);
  return out;
}

// ---------------------------------------------------------------- a recipe's extras (recipe.js)
// Settings only a recipe sets. Each is left out entirely unless set, so settings without them (every world
// made before recipes, and the Default recipe) are exactly what they were: same key, same ground, same
// places. They change only which places are made and what they're called, never the land's shape, so any
// land version reads them (sites.js, wonders.js). A phone from before them can't build such a world:
// together.js adds RECIPE_WF to the welcome's world format for it (genExtras).
//   kinds    a place kind (sites.js KIND_NAMES; 'village:<kind of village>') -> 0 none .. 1 as designed .. 2 more
//            (more only for small places, one a chunk: a big place is one a region, as designed at most)
//   wkinds   a wonder of nature (wonders.js) -> 0 none .. 1 as designed .. 3
//   names    { a: [...], b: [...] }: the two halves place names are made of (sites.js placeName)
//   palette  { wall, post, floor, roof, shape }: block keys (defs.js B) villages' houses are built of, and
//            their roofs' shape ('gable' or 'flat')
//   keep     place kinds a world's own story needs, kept like STORY_KINDS where places are thinned out
export const GEN_EXTRAS = ['kinds', 'wkinds', 'names', 'palette', 'keep'];
const word = (v, n = 24) => typeof v === 'string' && /^[\p{L}\p{N} '’:_-]+$/u.test(v) && v.length <= n;
function weights(v, hi, ones = false) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const out = {};
  for (const [k, w] of Object.entries(v)) if (word(k) && typeof w === 'number' && Number.isFinite(w)) out[k] = Math.round(Math.max(0, Math.min(hi, w)) * 100) / 100;
  if (!ones) for (const k of Object.keys(out)) if (out[k] === 1) delete out[k];          // 1 is as designed: not worth keeping
  return Object.keys(out).length ? out : null;
}
function cleanExtras(g, out) {
  const kinds = weights(g.kinds, 2), wkinds = weights(g.wkinds, 3);
  if (kinds) out.kinds = kinds;
  if (wkinds) out.wkinds = wkinds;
  const half = (l) => (Array.isArray(l) ? [...new Set(l.filter((x) => word(x, 12)))].slice(0, 32) : []);
  if (g.names && typeof g.names === 'object') { const a = half(g.names.a), b = half(g.names.b); if (a.length >= 2 && b.length >= 2) out.names = { a, b }; }
  if (g.palette && typeof g.palette === 'object') {
    const p = {};
    for (const k of ['wall', 'post', 'floor', 'roof']) if (word(g.palette[k])) p[k] = g.palette[k];
    if (g.palette.shape === 'gable' || g.palette.shape === 'flat') p.shape = g.palette.shape;
    if (Object.keys(p).length) out.palette = p;
  }
  if (Array.isArray(g.keep)) { const keep = [...new Set(g.keep.filter((k) => word(k)))].slice(0, 32).sort(); if (keep.length) out.keep = keep; }
}
// Land 4's giants (gen/giants.js), only when a recipe asks for them: { k: { kind: weight 0-3 }, n: how many
// (0-3), s: scale 1 large, 2 huge, 3 colossal }. None, or none of any kind: no key at all (the land as before).
export function cleanGiants(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const k = weights(v.k, 3, true);
  const n = num(v.n, 1, [0, 3]), sc = Math.round(num(v.s, 2, [1, 3]));
  if (!k || !n || !Object.values(k).some((w) => w > 0)) return null;
  return { k: Object.fromEntries(Object.entries(k).sort()), n: Math.round(n * 100) / 100, s: sc };
}
// Do these settings reach past what the first land 4 phones could build (giants, or towns and cities over
// size 2)? together.js tells such phones to update rather than build another world.
export const genBeyond = (g) => !!g && typeof g === 'object' && (!!g.giants || g.citySize > 2);
// Do these settings have any of a recipe's extras?
export const genExtras = (g) => !!g && typeof g === 'object' && GEN_EXTRAS.some((k) => g[k] != null);
// A place kind's weight (kinds; a village's kind of village too), 1 when not set.
export function kindWeight(g, s) {
  const k = g?.kinds;
  if (!k || !s) return 1;
  let w = k[s.kind] ?? 1;
  if (s.kind === 'village' && s.variant) w *= k[`village:${s.variant}`] ?? 1;
  return w;
}
// A preset's settings, whole.
export function presetGen(key) {
  const p = PRESETS.find((q) => q.key === key) || PRESETS[0];
  return cleanGen({ ...DEFAULT_GEN, ...p.gen, biomes: { ...(p.gen.biomes || {}) } });
}
// Which preset these settings are, or null (changed by hand). (Any land version: a land 2 world made with a
// preset is still that preset.)
export function presetOf(g) {
  if (!g) return null;
  const s = JSON.stringify({ ...cleanGen(g), v: 0 });
  return PRESETS.find((p) => JSON.stringify({ ...presetGen(p.key), v: 0 }) === s)?.key || null;
}
// Settings in a short stable string (caches compare worlds by it).
export const genKey = (g) => (g ? JSON.stringify(g) : 'land1');
// ---------------------------------------------------------------- chunk-local settings (changing a world)
// The settings read only inside one chunk's own making (gen/ stages trees, plants, ores, caves, underground;
// gen3.js and gen.js likewise), never by the land's shape (land2.js column) or by anything that plans places
// over many chunks (sites.js, settlements, giants, realms, wonders). So a world may change them for land not
// made yet (edit/history.js: each region of land keeps the settings it was first made with) without moving
// anything planned: a chunk is made from the world's own settings with its region's values of these.
// bots/cragmoor-edit-world.mjs checks that nothing but those stages reads them.
export const LOCAL_KEYS = ['trees', 'plants', 'ores', 'caves', 'underground'];
// A world's chunk-local settings ({ trees, ... }), or null for land 1 (it has none).
export function localOf(g) {
  if (!g || typeof g !== 'object') return null;
  return Object.fromEntries(LOCAL_KEYS.map((k) => [k, num(g[k], DEFAULT_GEN[k], RANGE[k])]));
}
// The settings a chunk is made with: g, with a region's own chunk-local values. g itself (the same object)
// when there are none or they're g's own, so a world never changed makes exactly what it always made.
const localMade = new WeakMap();          // g -> Map(local key -> settings)
export function withLocal(g, local) {
  if (!g || !local || typeof local !== 'object' || LOCAL_KEYS.every((k) => local[k] == null || local[k] === g[k])) return g;
  let m = localMade.get(g);
  if (!m) { m = new Map(); localMade.set(g, m); }
  const key = LOCAL_KEYS.map((k) => local[k] ?? g[k]).join(',');
  let out = m.get(key);
  if (!out) {
    out = { ...g };
    for (const k of LOCAL_KEYS) if (local[k] != null) out[k] = num(local[k], g[k], RANGE[k]);
    if (m.size > 16) m.clear();
    m.set(key, out);
  }
  return out;
}
// genKey without the chunk-local settings: what the land's shape depends on (land2.js keeps its lakes and
// craters by it, so a chunk made with other chunk-local values doesn't throw them away).
const shapeKeys = new WeakMap();
export function shapeKey(g) {
  if (!g || typeof g !== 'object') return genKey(g);
  let k = shapeKeys.get(g);
  if (k === undefined) { const c = { ...g }; for (const x of LOCAL_KEYS) delete c[x]; k = JSON.stringify(c); shapeKeys.set(g, k); }
  return k;
}
// The weight of a biome kind (land2.js), 1 when not set.
export const biomeWeight = (g, kind) => { const k = BIOME_KEYS[kind]; return k && g?.biomes && g.biomes[k] != null ? g.biomes[k] : 1; };
// Are these settings just the defaults (no biome weights, every number 1)? land2.js takes a faster path.
export const plainGen = (g) => !!g && Object.keys(RANGE).every((k) => g[k] === 1) && !Object.keys(g.biomes || {}).length;
// A land 4 world's eras, weighed: [[key, weight], ...] (none set: Frontier alone).
export const erasOf = (g) => { const e = Object.entries(g?.eras || {}).filter(([, w]) => w > 0); return e.length ? e : [['frontier', 1]]; };

// The places the story sends you to (stories/moor.js places, with their fallbacks): with story on, those
// within STORY_RANGE blocks of the middle of the world are kept even where places or villages are
// thinned out, so the story can always be followed. Emberhold, the cottage and the Great Libraries too.
export const STORY_KINDS = new Set(['lighthouse', 'dock', 'wreck', 'village', 'wizard', 'greatlib', 'monastery', 'watchpost', 'hillfort',
  'shrine', 'icecave', 'caverns', 'city', 'camp', 'castle', 'emberhold', 'home']);
export const STORY_RANGE = 1700;

// ---------------------------------------------------------------- the settings of each seed in play
// gen.js column() reads a seed's settings from here (null: land 1). Set when a world opens (worlds.js), and
// in the world worker with every message (each carries them). Here, not in gen.js, so any module can watch
// for a change while the modules are still loading.
export const genMap = new Map();          // seed -> settings (null: land 1)
const genKeys = new Map();
const genWatch = [];
// g: settings (cleaned here), null or 1 for land 1, a land version (2, 3) for that land's defaults.
export const landDefaults = (v) => cleanGen({ ...DEFAULT_GEN, v });
// A new world's land when nothing chose one: the Default recipe's (recipe.js registers it: every world is
// made from a recipe; this file stays free of imports).
let defaultMaker = null;
export const setDefaultWorld = (f) => { defaultMaker = f; };
export const newWorldGen = () => (defaultMaker ? defaultMaker() : presetGen('default'));
export function setGen(seed, g) {
  g = g === 1 || g == null ? null : typeof g === 'number' ? landDefaults(g) : cleanGen(g);
  const key = genKey(g), was = genKeys.get(seed);
  if (was === key) return;
  genMap.set(seed, g); genKeys.set(seed, key);
  if (was !== undefined || key !== 'land1') for (const f of genWatch) f(seed);    // caches made for other settings are wrong now
}
export const genOf = (seed) => genMap.get(seed) || null;
export const landOf = (seed) => genMap.get(seed)?.v || 1;
// fn(seed) when a seed's settings change (sites.js and the others forget what they worked out for it).
export function onGenChange(fn) { genWatch.push(fn); }
