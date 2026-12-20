// Living towns: what they keep and the small helpers every part of towns/ uses (a leaf: only state.js and
// saved.js). The host's (S.towns, saved with the world): each town's summary (people, food, safety, wealth,
// stock, what it has built since the world was made, empty houses, its history, the blocks broken in its
// buildings), the work in hand (repairs, growth, commissions, chores) and the world's own clock for towns.
//
//   S.towns = { d: last day the world's towns were stepped, n: next job id, t: { siteKey: town }, jobs: [job] }
//   town    { n: name, x, y, z, era, kind: 'village' | 'hamlet' | 'ruin' | 'own' (a player's: community/), d: day it was stepped to,
//             pop, kids: [days old], food, safe, rich (0..2), stock: { food, wood, stone, ore, cloth }, sold,
//             adds: [{ k, x0, z0, x1, z1, y, door, done, prof }], gone: [house], fallow, want: [kinds],
//             hist: [[day, text]], dmg: { "x,y,z": [id, meta] ([0, 0]: a player's own) }, board: [x, y, z] | null, settled: day settlers came (a ruin), mend: its houses mended,
//             credit: work owed (work.js), lt: when it was last near anyone }
//   job     { i, k: kind, tn: town, w: who asked (a player key; '' the town's own), by: villager key, nm: name,
//             o: [x, y, z] origin, ops: [dx, dy, dz, id, meta, ...] still to place, n0, add: index in adds,
//             d: day begun, t: seconds left (chores), what, x, y, z (a chore's spot), to: town key (a delivery) }
//
// A new saved key (saved.js: no save version needed); clean() repairs anything damaged.

import { S, T } from '../state.js';
import { saved } from '../saved.js';

export const JOBS_MAX = 12;           // jobs in hand in the whole world
export const DMG_MAX = 800;           // broken blocks (and players' own) a town remembers
export const HIST_MAX = 14;           // lines of a town's history
export const ADDS_MAX = 24;           // buildings a town adds over its life
export const TOWNS_MAX = 60;          // towns kept (the least lively forgotten first)

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const fin = (v, d = 0) => (Number.isFinite(v) ? v : d);
const str = (v, n = 60) => (typeof v === 'string' ? v.slice(0, n) : '');
const lvl = (v, d = 1) => Math.max(0, Math.min(2, fin(v, d)));
const int = (v, d = 0) => Math.round(fin(v, d));

export const STOCKS = ['food', 'wood', 'stone', 'ore', 'cloth'];
export function freshTowns() { return { d: -1, n: 1, t: {}, jobs: [] }; }
export function freshTown(o = {}) {
  return { n: o.n || 'a town', x: int(o.x), y: int(o.y, 64), z: int(o.z), era: o.era || '', kind: o.kind || 'village', d: fin(o.d, 0), pop: fin(o.pop, 0), kids: [],
    food: 1, safe: 1, rich: 1, stock: { food: 1, wood: 1, stone: 1, ore: 1, cloth: 1 }, sold: {}, adds: [], gone: [], fallow: 0, want: [], hist: [], dmg: {}, board: null, settled: -1, mend: 0, credit: 0, lt: NaN };
}
export function cleanTown(v) {
  const o = obj(v), t = freshTown({ n: str(o.n, 40) || 'a town', x: o.x, y: o.y, z: o.z, era: str(o.era, 20), kind: ['village', 'hamlet', 'ruin', 'own'].includes(o.kind) ? o.kind : 'village', d: o.d, pop: o.pop });
  t.pop = Math.max(0, Math.min(200, Math.round(fin(o.pop))));
  t.kids = (Array.isArray(o.kids) ? o.kids : []).filter(Number.isFinite).slice(0, 12);
  for (const k of ['food', 'safe', 'rich']) t[k] = lvl(o[k]);
  for (const k of STOCKS) t.stock[k] = lvl(obj(o.stock)[k]);
  for (const [k, n] of Object.entries(obj(o.sold)).slice(0, 20)) if (Number.isFinite(n)) t.sold[str(k, 12)] = n;
  t.adds = (Array.isArray(o.adds) ? o.adds : []).filter((a) => a && typeof a.k === 'string' && [a.x0, a.z0, a.x1, a.z1, a.y].every(Number.isFinite)).slice(0, ADDS_MAX)
    .map((a) => ({ k: str(a.k, 16), x0: int(a.x0), z0: int(a.z0), x1: int(a.x1), z1: int(a.z1), y: int(a.y), door: int(a.door) & 3, done: !!a.done, prof: str(a.prof, 20), ...(a.by ? { by: str(a.by, 40) } : {}) }));
  t.gone = (Array.isArray(o.gone) ? o.gone : []).filter(Number.isFinite).map(int).slice(0, 60);
  t.fallow = o.fallow ? 1 : 0;
  t.want = (Array.isArray(o.want) ? o.want : []).filter((k) => typeof k === 'string').map((k) => k.slice(0, 16)).slice(0, 4);
  t.hist = (Array.isArray(o.hist) ? o.hist : []).filter((h) => Array.isArray(h) && Number.isFinite(h[0]) && typeof h[1] === 'string').slice(-HIST_MAX).map((h) => [h[0], h[1].slice(0, 90)]);
  for (const [k, b] of Object.entries(obj(o.dmg)).slice(0, DMG_MAX)) if (/^-?\d+,\d+,-?\d+$/.test(k) && Array.isArray(b) && Number.isFinite(b[0]) && b[0] >= 0) t.dmg[k] = [int(b[0]), int(b[1]) & 255];
  t.board = Array.isArray(o.board) && o.board.length === 3 && o.board.every(Number.isFinite) ? o.board.map(int) : null;
  t.settled = fin(o.settled, -1);
  t.mend = Math.max(0, int(o.mend));
  t.credit = Math.max(0, Math.min(5000, fin(o.credit)));
  t.lt = fin(o.lt, NaN);
  return t;
}
export function cleanJob(v) {
  const o = obj(v);
  if (typeof o.k !== 'string' || typeof o.tn !== 'string' || !Number.isFinite(o.i)) return null;
  const j = { i: int(o.i), k: str(o.k, 16), tn: str(o.tn, 80), w: str(o.w, 40), by: str(o.by, 90), nm: str(o.nm, 30), d: fin(o.d), what: str(o.what, 30) };
  if (Array.isArray(o.o) && o.o.length === 3 && o.o.every(Number.isFinite)) j.o = o.o.map(int);
  if (Array.isArray(o.ops)) {                           // whole blocks only (x, y, z, id, meta): a damaged one is left out
    j.ops = [];
    for (let i = 0; i + 4 < o.ops.length && j.ops.length < 25000; i += 5) { const q = o.ops.slice(i, i + 5); if (q.every(Number.isFinite)) j.ops.push(...q.map(int)); }
  }
  if (j.ops && !j.o) delete j.ops;
  j.n0 = Math.max(int(o.n0), j.ops ? j.ops.length / 5 : 0);
  if (Number.isFinite(o.add)) j.add = int(o.add);
  if (Number.isFinite(o.t)) j.t = Math.max(0, o.t);
  for (const k of ['x', 'y', 'z']) if (Number.isFinite(o[k])) j[k] = int(o[k]);
  if (typeof o.to === 'string') j.to = str(o.to, 80);
  if (Number.isFinite(o.item)) j.item = int(o.item);
  if (Number.isFinite(o.cnt)) j.cnt = int(o.cnt);
  return j;
}
export function cleanTowns(v) {
  const o = obj(v), out = freshTowns();
  out.d = fin(o.d, -1);
  out.n = Math.max(1, int(o.n, 1));
  for (const [k, t] of Object.entries(obj(o.t)).slice(0, TOWNS_MAX)) if (t && Number.isFinite(t.x) && Number.isFinite(t.z)) out.t[str(k, 80)] = cleanTown(t);
  out.jobs = (Array.isArray(o.jobs) ? o.jobs : []).map(cleanJob).filter((j) => j && out.t[j.tn]).slice(0, JOBS_MAX);
  for (const j of out.jobs) out.n = Math.max(out.n, j.i + 1);
  return out;
}
saved('towns', { fresh: freshTowns, clean: cleanTowns });

export const TW = () => (S.towns ||= freshTowns());
export const isHost = () => !T?.guest;
export const today = () => S?.day || 0;
export const now = () => (S?.day || 0) + (S?.time || 0);

// The world's town settings (recipe/sections/towns.js), as the game reads them
export const DEFAULTS = Object.freeze({ life: 1, repair: 1, growth: 1, decline: 1, settlers: 1, commissions: true, trust: 3, traders: 1, bandits: 0, economy: 1, festivals: true });
let setFrom = null, setNow = DEFAULTS;
export function settings() {
  const r = S?.recipe?.towns;
  if (!r || typeof r !== 'object') return DEFAULTS;
  let same = r === setFrom;                              // (made again when the recipe's section changes, no garbage a frame)
  if (same) for (const k in DEFAULTS) if (setNow[k] !== (r[k] ?? DEFAULTS[k])) { same = false; break; }
  if (!same) { setFrom = r; setNow = Object.freeze(Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, r[k] ?? DEFAULTS[k]]))); }
  return setNow;
}

// Seeded numbers 0..1 from strings and numbers (the same every time for the same world)
export function hashOf(...parts) {
  let h = 2166136261 ^ (S?.seed | 0) ^ 0x51ed;
  for (const p of parts) { const s = String(p); for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h = Math.imul(h ^ 0x7f4a, 2246822519); }
  h ^= h >>> 15; h = Math.imul(h, 2654435761); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

// A line in a town's history ("Day 12: Bram built a well for Ash")
export function addHist(t, text, day = today()) {
  if (!t) return;
  if (t.hist.some((h) => h[1] === text && day - h[0] < 1)) return;
  t.hist.push([day, String(text).slice(0, 90)]);
  if (t.hist.length > HIST_MAX) t.hist.splice(0, t.hist.length - HIST_MAX);
}

// Our own world.set calls (repairs, builders, farmers) aren't damage
export const W = { self: 0 };
export function setBlock(world, x, y, z, id, meta = 0) {
  W.self++;
  try { return world.set(x, y, z, id, meta); } finally { W.self--; }
}
