// The eras (eras/README.md): every era a land 4 world's villages, towns and cities can be built in, by key.
// Add an era: a folder eras/<key>/ with an index.js (plain data and a few builders), and a line below. Its key
// never changes once shipped (worlds keep it in their settings), and neither do its builders' results:
// bots/cragmoor-eras.mjs pins each shipped era's buildings by hash.

import frontier from './frontier/index.js';
import medieval from './medieval/index.js';
import norse from './norse/index.js';
import roman from './roman/index.js';
import egyptian from './egyptian/index.js';
import samurai from './samurai/index.js';
import aztec from './aztec/index.js';
import dynasty from './dynasty/index.js';
import pirates from './pirates/index.js';
import { mat } from './common.js';
import { K } from '../land2.js';
import { BIOME_KEYS } from '../worldgen.js';

export const ERAS = [frontier, medieval, norse, roman, egyptian, samurai, aztec, dynasty, pirates];
export const ERA = Object.fromEntries(ERAS.map((e) => [e.key, e]));
export const ERA_KEYS = ERAS.map((e) => e.key);
export const eraOf = (key) => ERA[key] || frontier;

// Every era's palette starts from these (a block key, or 'key:look'), so an era names only what it changes.
export const BASE_PALETTE = {
  wall: 'ashplanks', wall2: null, post: 'ashlog', beam: null, column: null, floor: 'ashplanks', ceiling: null, found: 'cobbles', yard: 'path',
  roof: 'thatch', roof2: null, ridge: null, flat: null, trim: null, gable: null, window: 'glass', chimney: 'brick',
  path: 'path', road: 'path', street: 'path', lane: 'path', kerb: null, plaza: 'cobbles', plaza2: null, step: null,
  fence: 'fence', light: 'lantern', lampPost: 'fence', bridge: 'pineplanks', rail: 'fence', deck: 'pineplanks',
  cityWall: 'stonebrick', crenel: null, statue: 'stonebrick', obelisk: 'sandstone', leaves: null, treeLog: null, rug: null, inLight: null,
};

// The kinds of land in groups an era's look changes by (era.variants[group]).
const GROUP = {};
for (const k of [K.DESERT, K.DUNES, K.BADLANDS, K.SAVANNA, K.SALT]) GROUP[k] = 'desert';
for (const k of [K.TUNDRA, K.SNOWY, K.SPIKES, K.GLACIER, K.TAIGA]) GROUP[k] = 'snow';
for (const k of [K.JUNGLE, K.SWAMP, K.MANGROVE]) GROUP[k] = 'jungle';
for (const k of [K.SHORE, K.REEF, K.STONY, K.BASALT]) GROUP[k] = 'coast';
export const groupOf = (kind) => GROUP[kind] || 'temperate';
export const GROUPS = ['temperate', 'desert', 'snow', 'jungle', 'coast'];

// An era's palette for a kind of land, every entry [id, meta].
const pals = new Map();
export function paletteFor(E, kind) {
  const g = groupOf(kind), key = `${E.key}:${g}`;
  let P = pals.get(key);
  if (!P) {
    const raw = { ...BASE_PALETTE, ...E.palette, ...(E.variants?.[g] || {}) };
    P = {};
    for (const [k, v] of Object.entries(raw)) P[k] = v == null ? null : mat(v);
    P.yard ||= P.path;
    pals.set(key, P);
  }
  return P;
}

// How well an era suits a kind of land: 2 one it prefers, 0.1 one it avoids, 1 otherwise.
const kindKey = (kind) => BIOME_KEYS[kind];
export function eraFit(E, kind) {
  const k = kindKey(kind), g = groupOf(kind);
  if (E.biomes?.avoid?.includes(k) || E.biomes?.avoid?.includes(g)) return 0.1;
  if (E.biomes?.prefer?.includes(k) || E.biomes?.prefer?.includes(g)) return 2;
  return 1;
}

// Story places the eras' settlements have (a story's place kinds: stories/README.md), and the roles a story's
// characters can take (with a title, a colour and the kind of place they're found at).
export const ERA_PLACE_KINDS = [...new Set(ERAS.flatMap((e) => [e.centre?.kind, ...Object.values(e.story?.places || {})]).filter(Boolean)), 'harbour', 'ship'];
export const ERA_ROLES = Object.fromEntries(ERAS.flatMap((e) => Object.entries(e.story?.roles || {}).map(([k, v]) => [k, { ...v, era: e.key }])));
