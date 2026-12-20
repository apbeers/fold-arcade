// Changing a world already made, the record (saved with the world as `edits`, world scope): the recipe's
// revisions (for going back), and which settings each region of land was made with. A recipe's parts are
// 'live' (read as the game runs: they change at once), 'new-land' (worldgen.js LOCAL_KEYS: trees, plants,
// ores, caves, kinds of cave, read only inside one chunk's own making) or 'locked' (recipe.js existingClass).
// New-land settings may differ from region to region: every region of land (EDIT_REGION x EDIT_REGION chunks)
// keeps the land revision it was first made with, for good, so land already made (saved or made again from
// the seed) never changes and land made from now on follows the newest settings.
//
//   S.edits = {
//     revs:  [{ n, at, how, r }]   the recipe at each change (r: without its story, which never changes); none
//                                  until the first change (then revision 0, as the world was, comes first)
//     lands: [local, ...]          land revisions: chunk-local settings (worldgen.js localOf; null: land 1)
//     cur:   i                     the land revision new land is made with
//     land:  { 'rx,rz': i }        each region of land made so far, and its land revision
//     old:   [rx0, rz0, rx1, rz1]  a world from before edits (formats.js save 2): land in this box was made
//                                  before anyone kept the list, so it stays land revision 0; null otherwise
//   }
//
// landLocalAt(cx, cz) is what the world asks when it makes a chunk (world.js genJob, worlds.js startWorld):
// it records the region the first time. Playing together, every phone records the regions it makes and they
// swap them (edit/sync.js); the host's record wins.

import { saved } from '../saved.js';
import { S, world } from '../state.js';
import { localOf, LOCAL_KEYS, landDefaults } from '../worldgen.js';
import { editsFromSave, EDIT_REGION } from '../formats.js';

export { EDIT_REGION };
const REV_MAX = 30;                 // revisions kept for going back (the first, as the world was made, always)
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const copy = (v) => JSON.parse(JSON.stringify(v));
const intIn = (v, n) => Number.isInteger(v) && v >= 0 && v < n;

// ---------------------------------------------------------------- the saved record
function cleanLocal(v) { return isObj(v) ? localOf(v) : null; }
export function cleanEdits(v, d = {}) {
  if (!isObj(v) || !Array.isArray(v.lands) || !v.lands.length) return d && typeof d.seed === 'number' ? editsFromSave(d) : null;
  const lands = v.lands.slice(0, 64).map(cleanLocal);
  const land = {};
  if (isObj(v.land)) for (const [k, i] of Object.entries(v.land)) if (/^-?\d+,-?\d+$/.test(k) && intIn(i, lands.length)) land[k] = i;
  const revs = (Array.isArray(v.revs) ? v.revs : []).filter((x) => isObj(x) && Number.isInteger(x.n) && (x.r === null || isObj(x.r)))
    .map((x) => ({ n: x.n, at: Number.isFinite(x.at) ? x.at : 0, how: typeof x.how === 'string' ? x.how.slice(0, 16) : 'change', r: x.r ? copy(x.r) : null }));
  const old = Array.isArray(v.old) && v.old.length === 4 && v.old.every(Number.isInteger) ? v.old.slice() : null;
  return { revs, lands, cur: intIn(v.cur, lands.length) ? v.cur : 0, land, old };
}
// (a world from before edits gets its record from the save conversion, formats.js; a world made now, none
// until it needs one: made from its land then, with nothing made before it)
saved('edits', { fresh: () => null, clean: (v, d) => cleanEdits(v, d) });

// A world's land settings as an object (a land 2 or 3 world may be saved as just its number: that land's
// defaults), or null for land 1, which has none.
export const genObj = (W) => (isObj(W?.gen) ? W.gen : typeof W?.gen === 'number' && W.gen >= 2 ? landDefaults(W.gen) : null);
// A world's record (W: S, or a save's JSON), made if it has none yet (a world just made: nothing before it).
export function editsOf(W = S) {
  if (!W) return null;
  if (!W.edits) W.edits = { revs: [], lands: [localOf(genObj(W))], cur: 0, land: {}, old: null };
  return W.edits;
}

// ---------------------------------------------------------------- regions of land
export const regionOf = (cx, cz) => `${Math.floor(cx / EDIT_REGION)},${Math.floor(cz / EDIT_REGION)}`;
const inOld = (E, key) => { if (!E.old) return false; const [rx, rz] = key.split(',').map(Number); return rx >= E.old[0] && rz >= E.old[1] && rx <= E.old[2] && rz <= E.old[3]; };
export const pinLog = [];           // regions recorded on this phone and not yet told to the others (edit/sync.js)
// The land revision of region `key` (recording it, the first time: the current one, or 0 in an old world's box).
export function landIndex(key, E = editsOf()) {
  let i = E.land[key];
  if (i === undefined) {
    i = inOld(E, key) ? 0 : E.cur;
    E.land[key] = i;
    pinLog.push(key);
  }
  return i;
}
// The chunk-local settings chunk (cx, cz) is made with (null: the world's own, or land 1).
export function landLocalAt(cx, cz) {
  const E = editsOf();
  if (!E || (E.lands.length === 1 && E.lands[0] === null)) return null;   // land 1: nothing to keep apart
  return E.lands[landIndex(regionOf(cx, cz), E)] || null;
}
// Without recording (the map, a wonder's name): the settings block (x, z) is, or would be, made with.
export function localAtBlock(x, z) {
  const E = S?.edits;
  if (!E) return null;
  const key = regionOf(Math.floor(x / 16), Math.floor(z / 16));
  return E.lands[E.land[key] ?? (inOld(E, key) ? 0 : E.cur)] || null;
}
// A world from before edits: its edited chunks are land that was made too (their regions and round them stay
// land revision 0). Once a world opens.
export function noteSavedChunks(keys, E = S?.edits) {
  if (!E?.old) return;
  const o = E.old;
  for (const key of keys) {
    const [cx, cz] = key.split(',').map(Number);
    if (!Number.isFinite(cx) || !Number.isFinite(cz)) continue;
    const rx = Math.floor(cx / EDIT_REGION), rz = Math.floor(cz / EDIT_REGION);
    o[0] = Math.min(o[0], rx - 3); o[1] = Math.min(o[1], rz - 3); o[2] = Math.max(o[2], rx + 3); o[3] = Math.max(o[3], rz + 3);
  }
}
// (worlds.js startWorld) once the world's saved chunks are listed
export function watchWorld(w) {
  if (!w || !S?.edits?.old) return;
  const E = S.edits;
  Promise.resolve(w.opened).then(() => { if (S?.edits === E && !w.failed) noteSavedChunks([...w.saved, ...w.memSaved.keys()], E); }).catch(() => {});
}

// ---------------------------------------------------------------- revisions
// The chunk-local settings a recipe asks for (null for land 1: it has none).
export function localOfRecipe(r, W = S) {
  const g = genObj(W);
  if (!g) return null;
  return localOf({ ...g, ...Object.fromEntries(LOCAL_KEYS.filter((k) => r?.land?.[k] != null).map((k) => [k, r.land[k]])) });
}
const sameLocal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// New land is made with these settings from now on (a land revision: one already kept, or a new one).
export function useLand(local, E) {
  let i = E.lands.findIndex((l) => sameLocal(l, local));
  if (i < 0) { E.lands.push(local); i = E.lands.length - 1; }
  E.cur = i;
  return i;
}
const storyless = (r) => { if (!r) return null; const c = copy(r); delete c.story; return c; };
// Keep a change: the recipe before it (the first time) and after it. how: 'screen', 'chat', 'undo'.
export function addRevision(W, before, after, how) {
  const E = editsOf(W);
  if (!E.revs.length) E.revs.push({ n: 0, at: 0, how: 'made', r: storyless(before) });
  const n = E.revs[E.revs.length - 1].n + 1;
  E.revs.push({ n, at: Number.isFinite(W.day) ? W.day : 0, how, r: storyless(after) });
  if (E.revs.length > REV_MAX) E.revs.splice(1, E.revs.length - REV_MAX);
  return n;
}
// The recipe of revision n, with the world's story (it never changes), or null.
export function revisionRecipe(W, n) {
  const rev = W?.edits?.revs?.find((x) => x.n === n);
  if (!rev?.r) return null;
  return { ...copy(rev.r), story: W.recipe ? copy(W.recipe.story) : rev.r.story };
}
