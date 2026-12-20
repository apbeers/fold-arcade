// A town's waystone and noticeboard. Towns were built by the world's generator, which never changes (land
// output is fixed), so these are set down in play: the first time a player comes near a town the talk knows
// (talk/gossip.js TK().towns), the host looks round its square for open ground (trodden paths, cobbles,
// grass: two free blocks above, open on every side, about as high as the square) and sets a waystone and a
// noticeboard there, a little apart. Never on a wall, a doorstep, water or a building; a town with no open
// ground gets none (tried three times as more of it loads). The world remembers what it did (S.townSpots).
// Recipe: pastimes.fastTravel (the waystone: also off when boards and travel are off) and pastimes.boards.

import { S, world, T } from '../state.js';
import { B } from '../defs.js';
import { saved } from '../saved.js';
import { system, left } from '../sched.js';
import { TK } from '../talk/store.js';
import { addStone } from './travel.js';
import { pastimesOf } from './settings.js';

// Saved with the world: town key -> { w: [x,y,z] | 0 (none fits) , b: [x,y,z] | 0, n: tries }
const xyz = (v) => (Array.isArray(v) && v.length === 3 && v.every(Number.isFinite) ? v.map(Math.floor) : 0);
saved('townSpots', {
  fresh: () => ({}),
  clean: (v) => Object.fromEntries(Object.entries(v && typeof v === 'object' ? v : {}).slice(0, 600)
    .map(([k, s]) => [k.slice(0, 60), { w: xyz(s?.w), b: xyz(s?.b), n: Math.min(9, s?.n | 0) }])),
});
export const stats = { ms: 0, placed: 0, looked: 0 };
const NEAR = 48;
const GROUND = new Set([B.path, B.cobbles, B.flagstone, B.gravel, B.turf, B.dirt, B.sand].filter((x) => x != null));
const DOORS = new Set([B.doorlo, B.doorhi].filter((x) => x != null));

// The ground at a column near height y0 (the top solid block with two free above), or null
function groundAt(x, z, y0) {
  for (let y = Math.min(126, y0 + 6); y >= Math.max(1, y0 - 6); y--) {
    const id = world.get(x, y, z);
    if (id < 0) return null;
    if (id === 0) continue;
    return GROUND.has(id) && world.get(x, y + 1, z) === 0 && world.get(x, y + 2, z) === 0 ? y : null;
  }
  return null;
}
// Open on every side (nothing to block, no doorway beside it), with sky over it
function open(x, y, z) {
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
    if (!dx && !dz) continue;
    const a = world.get(x + dx, y + 1, z + dz), b2 = world.get(x + dx, y + 2, z + dz);
    if (a !== 0 || b2 !== 0 || DOORS.has(world.get(x + dx, y + 1, z + dz))) return false;
    const g = world.get(x + dx, y, z + dz);
    if (g <= 0 || g === B.water) return false;            // no edge or water beside it
  }
  for (let yy = y + 3; yy < Math.min(128, y + 14); yy++) if (world.get(x, yy, z) !== 0) return false;
  return true;
}
// The square's height: the ground under the town's centre, or nearby
function squareY(t) {
  for (let r = 0; r <= 3; r++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
    for (let y = 120; y > 1; y--) { const id = world.get(t.x + dx, y, t.z + dz); if (id < 0) return null; if (id && id !== B.water) return y; }
  }
  return null;
}
// Open spots round a town's centre, nearest first (rings 3 to 11 out)
export function spotsFor(t, want = 2) {
  const y0 = squareY(t);
  if (y0 == null) return null;
  const out = [];
  for (let r = 3; r <= 11 && out.length < want; r++) {
    for (let i = 0; i < r * 8 && out.length < want; i++) {
      const s = i / (r * 8) * 4, side = Math.floor(s), f = s - side;
      const dx = [-r + f * 2 * r, r, r - f * 2 * r, -r][side], dz = [-r, -r + f * 2 * r, r, r - f * 2 * r][side];
      const x = Math.round(t.x + dx), z = Math.round(t.z + dz), y = groundAt(x, z, y0);
      if (y == null || Math.abs(y - y0) > 3 || !open(x, y, z)) continue;
      if (out.some((o) => Math.hypot(o[0] - x, o[2] - z) < 3)) continue;
      out.push([x, y + 1, z]);
    }
  }
  return out;
}
const near = (t) => [S.player, ...(S.others || [])].some((p) => p && Math.hypot(p.x - t.x, p.z - t.z) < NEAR);
// The host, a town at a time
export function settleTown(key, t) {
  const set = pastimesOf(S.recipe), rec = (S.townSpots ||= {})[key] ||= { w: 0, b: 0, n: 0 };
  const needW = set.fastTravel !== false && !rec.w, needB = set.boards && !rec.b;
  if ((!needW && !needB) || rec.n >= 3) return false;
  if (world.get(t.x, 64, t.z) < 0) return false;            // its middle isn't loaded yet
  const spots = spotsFor(t, (needW ? 1 : 0) + (needB ? 1 : 0) + (rec.w || rec.b ? 1 : 0));
  stats.looked++;
  if (!spots) return false;
  const free = spots.filter((p) => ![rec.w, rec.b].some((o) => o && Math.hypot(o[0] - p[0], o[2] - p[2]) < 3));
  if (needW && free.length) { const p = free.shift(); world.set(...p, B.waystone); rec.w = p; addStone(...p, `${t.n} waystone`, 'town', key); stats.placed++; }
  if (needB && free.length) { const p = free.shift(); world.set(...p, B.noticeboard); rec.b = p; stats.placed++; }
  if ((needW && !rec.w) || (needB && !rec.b)) rec.n++;
  return true;
}
// Which town a noticeboard (or a waystone) at x, z belongs to
export function townAt(x, z, far = 40) {
  let best = null, bd = far;
  for (const [key, t] of Object.entries(TK().towns || {})) { const d = Math.hypot(t.x - x, t.z - z); if (d < bd) { bd = d; best = { key, ...t }; } }
  return best;
}
let lookT = 0;
function tickTowns(dt) {
  if (!S || S.phase === 'title' || T?.guest || !world || (lookT -= dt) > 0) return;
  lookT = 1.5;
  const t0 = performance.now?.() ?? 0;
  for (const [key, t] of Object.entries(TK().towns || {})) {
    if (!near(t)) continue;
    if (settleTown(key, t) && left() <= 0) break;
  }
  stats.ms = (performance.now?.() ?? 0) - t0;
}
system('pastimeTowns', { phase: 'host', eco: 'slower', order: 476, budget: 0.3, defer: true, tick: (dt) => tickTowns(dt) });
export const townsDebug = { spotsFor, settleTown, townAt, stats, groundAt, open };
