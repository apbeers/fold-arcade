// Living towns: which towns are lively near the players right now. The world's villages, towns and cities
// (sites.js, from the seed), ruins once settlers have come back, and hamlets settlers founded (towns/grow.js)
// are looked up round each player every couple of seconds (never per frame); each lively town gets its
// summary in S.towns (store.js) the first time anyone comes near, and its buildings' boxes (what counts as
// its original build, for repairs: damage.js) are worked out once and kept.
//
//   lively()           the towns near a player now: [{ key, site, t, boxes }]
//   townOf(key)        the summary (S.towns.t[key]) of a town, made from its site if needed
//   inTown(x, y, z)    the lively town whose buildings (x, y, z) is in, or null (cheap: a box test)

import { S, T } from '../state.js';
import { CHUNK } from '../defs.js';
import { sitesNear } from '../sites.js';
import { TW, freshTown, today, addHist } from './store.js';

const NEAR = 140;            // a town within this of a player is lively
let scanT = 0, list = [];
const boxCache = new Map();

export const siteKind = (s) => (s?.kind === 'village' ? (s.variant === 'ruined' ? 'ruin' : s.variant === 'burned' ? 'burned' : 'village') : null);
export const houseCount = (s) => (s?.houses?.length || 0);
const watchers = () => (T?.dedicated ? [] : [S.player]).concat((S.others || []).filter((o) => !o.dead));

// The summary of a town, made the first time it's needed
export function townOf(key, site = null) {
  const tw = TW();
  let t = tw.t[key];
  if (!t && site) {
    const kind = siteKind(site);
    t = tw.t[key] = freshTown({ n: site.name, x: site.x, y: site.y, z: site.z, era: site.era || '', kind: kind === 'ruin' ? 'ruin' : 'village', d: today(), pop: kind === 'ruin' || kind === 'burned' ? 0 : houseCount(site) });
    if (kind === 'village') addHist(t, `${site.name || 'The town'} stood here long before anyone remembers`, 0);
    if (kind === 'ruin') addHist(t, `${site.name || 'The village'} was abandoned long ago`, 0);
    trimTowns();
  }
  return t || null;
}
// Too many towns remembered: the farthest with nothing going on are forgotten (they start fresh if met again)
function trimTowns() {
  const tw = TW(), keys = Object.keys(tw.t);
  if (keys.length <= 60) return;
  const P = S.player, busy = new Set(tw.jobs.map((j) => j.tn));
  const far = keys.filter((k) => !busy.has(k) && !tw.t[k].adds.length && tw.t[k].kind !== 'hamlet' && tw.t[k].kind !== 'own')
    .sort((a, b) => Math.hypot(tw.t[b].x - P.x, tw.t[b].z - P.z) - Math.hypot(tw.t[a].x - P.x, tw.t[a].z - P.z));
  for (const k of far.slice(0, keys.length - 60)) delete tw.t[k];
}

// A town's buildings as boxes [x0, y0, z0, x1, y1, z1] (its original build, and what it built since)
export function boxesOf(key, site, t) {
  let b = boxCache.get(key);
  if (b && b.adds === t.adds.length) return b.list;
  const out = [], add = (p, up = 16) => { if (p && [p.x0, p.z0, p.x1, p.z1].every(Number.isFinite)) out.push([p.x0 - 1, (p.y ?? t.y) - 2, p.z0 - 1, p.x1 + 1, (p.y ?? t.y) + up, p.z1 + 1]); };
  if (site) {
    if (site.plan?.lots) { for (const L of site.plan.lots) add(L, L.kind === 'temple' || L.kind === 'tower' ? 26 : 18); add(site.plan.centre, 8); }
    else { for (const h of site.houses || []) add(h, 10); for (const p of site.parts || []) add(p, 6); }
  }
  for (const a of t.adds) if (a.done) add(a, 14);
  if (boxCache.size > 80) boxCache.clear();
  boxCache.set(key, { adds: t.adds.length, list: out });
  return out;
}

// The towns near the players, refreshed every 2 s
export function lively(dt = 0, force = false) {
  if (!S || ((scanT -= dt) > 0 && !force)) return list;
  scanT = 2;
  const seen = new Map(), tw = TW();
  for (const p of watchers()) {
    const cx = Math.floor(p.x / CHUNK), cz = Math.floor(p.z / CHUNK);
    for (const s of sitesNear(S.seed, cx, cz, 0)) {
      const kind = siteKind(s);
      if (!kind || kind === 'burned' || seen.has(s.key) || Math.hypot(s.x - p.x, s.z - p.z) > NEAR) continue;
      const t = kind === 'ruin' ? tw.t[s.key] : townOf(s.key, s);
      if (kind === 'ruin' && !(t?.settled >= 0)) continue;           // a ruin: only once settlers have come
      seen.set(s.key, { key: s.key, site: s, t });
    }
  }
  // hamlets and players' own towns (anything with no site of its own)
  for (const [key, t] of Object.entries(tw.t)) {
    if ((t.kind !== 'hamlet' && t.kind !== 'own') || seen.has(key)) continue;
    if (watchers().some((p) => Math.hypot(t.x - p.x, t.z - p.z) < NEAR)) seen.set(key, { key, site: null, t });
  }
  list = [...seen.values()];
  for (const e of list) e.boxes = boxesOf(e.key, e.site, e.t);
  return list;
}
export const livelyNow = () => list;
export function livelyTown(key) { return list.find((e) => e.key === key) || null; }

// The lively town whose buildings hold (x, y, z), or null (inTown.box: the building's box, its floor at box[1] + 2)
export function inTown(x, y, z) {
  for (const e of list) {
    if (Math.abs(e.t.x - x) > 130 || Math.abs(e.t.z - z) > 130) continue;
    for (const b of e.boxes) if (x >= b[0] && x <= b[3] && z >= b[2] && z <= b[5] && y >= b[1] && y <= b[4]) { inTown.box = b; return e; }
  }
  return null;
}
inTown.box = null;
// The lively town nearest (x, z) within max blocks
export function townNearest(x, z, max = 90) {
  let best = null, bd = max;
  for (const e of list) { const d = Math.hypot(e.t.x - x, e.t.z - z); if (d < bd) { bd = d; best = e; } }
  return best;
}
export const placesDebug = { get list() { return list; }, boxCache, reset: () => { list = []; scanT = 0; boxCache.clear(); } };
