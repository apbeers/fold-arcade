// Orchards: fruit trees you plant. A fruit sapling (apple, pear, cherry or plum: from a workbench's crabapples,
// a bounty's reward, or now and then from a fruit tree's leaves) set on grass or dirt grows into a small tree
// in about two days (into open air only: it never cuts into what's built round it). Its leaves follow the
// seasons (seasons.js): blossom in spring (white on apples and pears, pink on cherries and plums), fruit in
// summer (cherries, plums) or autumn (apples, pears, plums), plain leaves in winter. Rain helps fruit set,
// snow and hail spoil it (weather.js: the day's weather). Tap fruiting leaves to pick the fruit. In a world
// without seasons a tree blossoms and fruits on its own week. The host keeps the trees (S.orchard, the world's);
// a guest's planting and picking are sent to the host. Recipe: pastimes.fruit (0 no fruit, 1 usual, up to 3).

import { S, world, T, kk, toast, give } from '../state.js';
import { B, I, PLANT_GROUND } from '../defs.js';
import { saved } from '../saved.js';
import { system, left } from '../sched.js';
import { feat } from '../goals.js';
import { seasonNow } from '../weather.js';
import { PLACED, PERK } from './hooks.js';
import { pastimesOf } from './settings.js';
import { useHooks } from '../actions.js';
import { onAct, onRes, ask, shared } from './sync.js';

export const KINDS = ['apple', 'pear', 'cherry', 'plum'];
const FRUIT = () => [I.orchardapple, I.pear, I.cherries, I.plum];
// which seasons each fruits in (0 spring, 1 summer, 2 autumn, 3 winter)
const FRUITS_IN = [[2], [2], [1], [1, 2]];
const GROW_DAYS = 2;
const LEAF = new Set([B.orchardleaves, B.blossom, B.fruitleaves]);
const settings = () => pastimesOf(S?.recipe);
const keyOf = (x, y, z) => `${x},${y},${z}`;
const cleanOrchard = (v) => Object.fromEntries(Object.entries(v && typeof v === 'object' ? v : {}).filter(([k, t]) => /^-?\d+,\d+,-?\d+$/.test(k) && t && Number.isFinite(t.d)).slice(0, 500)
  .map(([k, t]) => [k, { k: (t.k | 0) & 3, d: +t.d, ...(t.g ? { g: 1 } : {}), ...(Number.isFinite(t.s) ? { s: t.s | 0 } : {}) }]));
// Saved with the world: "x,y,z" (the sapling's, then the trunk's foot) -> { k: kind, d: day planted, g: grown, s: the look it has now }
saved('orchard', { fresh: () => ({}), clean: cleanOrchard });
shared('orchard', cleanOrchard);
export const stats = { ms: 0, grown: 0, looks: 0, picked: 0 };
const today = () => (S.day || 0) + (S.time || 0);

// ---------------------------------------------------------------- planting
export function plant(x, y, z, kind) {
  (S.orchard ||= {})[keyOf(x, y, z)] = { k: kind & 3, d: today() };
}
PLACED.push((x, y, z, id, meta) => {
  if (id !== B.fruitsapling) return;
  if (T?.guest) ask('plant', { x, y, z, k: meta & 3 }); else plant(x, y, z, meta);
  toast(`A ${KINDS[meta & 3]} tree, in a couple of days`, '#c8f0a0');
  S.stats.planted = (S.stats.planted || 0) + 1;
});
onAct('plant', (d) => {
  const x = Math.floor(+d.x), y = Math.floor(+d.y), z = Math.floor(+d.z);
  if ([x, y, z].every(Number.isFinite) && world?.get(x, y, z) === B.fruitsapling) plant(x, y, z, d.k | 0);
  return null;
});

// ---------------------------------------------------------------- growing: a trunk and a round crown, into air only
const free = (x, y, z) => { const id = world.get(x, y, z); return id === 0 || id === B.tallgrass; };
export function growTree(x, y, z, kind) {
  for (let h = 1; h <= 5; h++) if (!free(x, y + h, z)) return false;      // room to grow up
  world.set(x, y, z, B.ashlog);
  for (let h = 1; h <= 2; h++) world.set(x, y + h, z, B.ashlog);
  for (let dy = 2; dy <= 4; dy++) {
    const r = dy === 4 ? 1 : 2;
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (Math.abs(dx) === r && Math.abs(dz) === r) continue;            // round the corners
      if (!dx && !dz && dy < 3) continue;
      if (free(x + dx, y + dy, z + dz)) world.set(x + dx, y + dy, z + dz, B.orchardleaves, kind & 3);
    }
  }
  if (free(x, y + 5, z)) world.set(x, y + 5, z, B.orchardleaves, kind & 3);
  stats.grown++;
  kk?.sound?.tone?.({ freq: 220, to: 330, dur: 0.3, type: 'triangle', vol: 0.03 });
  return true;
}

// ---------------------------------------------------------------- the seasons on a tree
// What a tree of this kind looks like now: 0 leaves, 1 blossom, 2 fruit
export function lookOf(kind, s = seasonNow(), day = today()) {
  if (!s) { const w = ((day % 7) + 7) % 7; return w < 1.5 ? 1 : w >= 3 && w < 6 ? 2 : 0; }   // no seasons: its own week
  if (s.idx === 0) return s.t < 0.6 ? 1 : 0;
  return FRUITS_IN[kind].includes(s.idx) && s.t > 0.15 ? 2 : 0;
}
// How much fruit sets: the recipe's fruit, and the weather (rain helps, snow and hail spoil it)
export function fruitShare(kind = S.weather?.kind) {
  const f = settings().fruit;
  if (!(f > 0)) return 0;
  const w = { rain: 1.3, drizzle: 1.2, storm: 1.1, hail: 0.4, snow: 0.5, blizzard: 0.3, sleet: 0.5, sandstorm: 0.6 }[kind] ?? 1;
  return Math.min(0.9, 0.22 * f * w);
}
function rnd(x, y, z, salt) { let h = (x * 374761393 + y * 668265263 + z * 2147483647 + salt * 974711) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
// Change a grown tree's leaves to how they look now (only the tree's own leaf blocks), once each time its look
// changes: the fruit set then is all it has till next time (picked fruit leaves plain leaves)
export function dress(x, y, z, t) {
  const look = lookOf(t.k), share = look === 2 ? fruitShare() : 0, salt = Math.floor(today());
  let n = 0;
  for (let dy = 2; dy <= 5; dy++) for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
    const id = world.get(x + dx, y + dy, z + dz);
    if (!LEAF.has(id) || (world.getMeta(x + dx, y + dy, z + dz) & 3) !== t.k) continue;
    const want = look === 1 ? B.blossom : look === 2 && rnd(x + dx, y + dy, z + dz, salt) < share ? B.fruitleaves : B.orchardleaves;
    if (id !== want) { world.set(x + dx, y + dy, z + dz, want, t.k); n++; }
  }
  t.s = look;
  stats.looks++;
  return n;
}

// ---------------------------------------------------------------- picking
export function pick(x, y, z) {
  if (world.get(x, y, z) !== B.fruitleaves) return 0;
  const kind = world.getMeta(x, y, z) & 3, n = 1 + (PERK.harvest() > 0 ? 1 : 0);
  world.set(x, y, z, B.orchardleaves, kind);
  return { id: FRUIT()[kind], n };
}
useHooks.push((t) => {
  if (t.id !== B.fruitleaves) return false;
  if (T?.guest) { ask('pick', { x: t.x, y: t.y, z: t.z }); return true; }
  const got = pick(t.x, t.y, t.z);
  if (got) gotFruit(got);
  return true;
});
function gotFruit(got) {
  give(got.id, got.n);
  S.stats.harvested = (S.stats.harvested || 0) + 1;
  S.stats.picked = (S.stats.picked || 0) + got.n;
  stats.picked++;
  kk?.sound?.tone?.({ freq: 880, to: 1320, dur: 0.08, type: 'sine', vol: 0.05 });
}
onAct('pick', (d) => {
  const got = pick(Math.floor(+d.x), Math.floor(+d.y), Math.floor(+d.z));
  return got ? { ok: true, id: got.id, n: got.n } : null;
});
onRes('pick', (d) => { if (d.ok && FRUIT().includes(d.id)) gotFruit({ id: d.id, n: Math.min(2, d.n | 0) || 1 }); });

// ---------------------------------------------------------------- the host, a few trees at a time
const near = (x, z) => [S.player, ...(S.others || [])].some((p) => p && Math.hypot(p.x - x, p.z - z) < 80);
let i0 = 0, slowT = 0;
function tickOrchard(dt) {
  if (!S || S.phase === 'title' || T?.guest || !world || (slowT -= dt) > 0) return;
  slowT = 1;
  const t0 = performance.now?.() ?? 0, keys = Object.keys(S.orchard || {});
  for (let n = 0; n < Math.min(12, keys.length); n++) {
    const k = keys[(i0++) % keys.length], t = S.orchard[k];
    const [x, y, z] = k.split(',').map(Number);
    const id = world.get(x, y, z);
    if (id < 0 || !near(x, z)) continue;                                   // not loaded, or nobody near: later
    if (!t.g) {
      if (id !== B.fruitsapling) { delete S.orchard[k]; continue; }        // broken or gone
      if (today() - t.d >= GROW_DAYS && PLANT_GROUND.has(world.get(x, y - 1, z)) && growTree(x, y, z, t.k)) t.g = 1;
    } else {
      if (id !== B.ashlog) { delete S.orchard[k]; continue; }              // felled
      if (lookOf(t.k) !== t.s) dress(x, y, z, t);
    }
    if (left() <= 0) break;
  }
  stats.ms = (performance.now?.() ?? 0) - t0;
}
system('orchard', { phase: 'host', eco: 'slower', order: 481, budget: 0.2, defer: true, tick: (dt) => tickOrchard(dt) });
feat('orchardist', () => (S.stats?.picked || 0) >= 10);
export const orchardDebug = { plant, growTree, lookOf, fruitShare, dress, pick, tickOrchard, stats, KINDS, resetSlow: () => { slowT = 0; } };
