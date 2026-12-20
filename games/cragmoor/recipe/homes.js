// World recipes: where a field found in the wrong place belongs, for the fields two sections share a name for.
// 'wonders' is both land.wonders (how many, a number) and places.wonders (which ones, a list); 'biomes' is
// land.biomes (kinds of land weighed with numbers) and weather.biomes (their climates, by name; an empty one
// stays where it is); in realms, count, size, depth, hidden, kinds, kind and folk are realms' own, and in dungeons
// count, size, traps, kinds and kind are the dungeons' own. Every other
// field's home is the section that lists it in `homes` (recipe/sections/).

import { isObj, toNum } from './util.js';

const REALM_OWN = new Set(['count', 'size', 'depth', 'hidden', 'kinds', 'kind', 'folk']);
const DUNGEON_OWN = new Set(['count', 'size', 'traps', 'kinds', 'kind', 'amount', 'many']);
// the section `k` (with value v, found in section `at`, or at the top) belongs in; undefined: by `homes`
export const HOME_SPECIAL = (k, v, at) => (at === 'realms' && REALM_OWN.has(k) ? 'realms' : at === 'dungeons' && DUNGEON_OWN.has(k) ? 'dungeons' : k === 'wonders' ? (isObj(v) || Array.isArray(v) ? 'places' : 'land')
  : k === 'biomes' ? (isObj(v) && (Object.values(v).some((x) => typeof x === 'string' && toNum(x) == null) || (at && !Object.keys(v).length)) ? at && !Object.keys(v).length ? at : 'weather' : 'land') : undefined);
