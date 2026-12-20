// The simulation's jobs: pure work over the blocks (a reader with get(x, y, z) -> id, -1 where nothing is
// loaded, and getMeta), run in the simulation worker (sim/worker.js, over its shared view of the loaded
// chunks) or in-process with the world itself as the reader (Node bots, the online server, a phone without
// workers): the same code either way, so the bots see what a phone does. Each job returns plain data that
// the main thread applies through the world's own paths (world.set, the database), so saves, playing
// together and lighting stay as they were.
//
//   wither { x, y, z }                         leaves within 4 of a felled log with no log left within 4
//                                              of them ([x, y, z, ...], in farm.js's old order)
//   route { from: [x, y, z], to: [x, y, z], near, max }   a walking route for a creature 2 blocks tall
//                                              (A*: steps, climbs of 1, drops of up to 3, through doors)
//                                              -> [[x, y, z], ...] (cell centres, turning points only) or null
//   townSite { x, z, y, w, d, avoid: [[x0, z0, x1, z1]], rmin, rmax }   a free lot w x d for a town to build on
//                                              (towns/grow.js): flat natural ground, open sky, nothing of
//                                              anyone's in the way, nearest the town first -> { x0, z0, x1, z1, y, door } or null
//   pack { keys: [chunk key] }                 chunks run-length coded for the database -> { key: { b, m } }
//                                              (worker only: in-process the world packs its own)

import { SOLID, B, HEIGHT, BLOCKS, isLog, isLeaves } from '../defs.js';
import { rle } from './rle.js';

// ---------------------------------------------------------------- leaves withering
// A log at (x, y, z) is gone: every leaf block within 4 whose own 9 x 9 x 9 cube holds no log and no
// unloaded cell. One read of the 17-cube round the log and a running count, instead of a cube scan per leaf.
export function wither(r, { x, y, z }) {
  const R = 8, N = 2 * R + 1, N1 = N + 1;
  const P = new Int32Array(N1 * N1 * N1);      // prefix sums of "log or unloaded" over the 17-cube
  const at = (a, b, c) => a + b * N1 + c * N1 * N1;
  const ids = new Int32Array(N * N * N);
  for (let c = 0; c < N; c++) for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) {
    const id = r.get(x - R + a, y - R + c, z - R + b);
    ids[a + b * N + c * N * N] = id;
    const v = id < 0 || isLog(id) ? 1 : 0;
    P[at(a + 1, b + 1, c + 1)] = v + P[at(a, b + 1, c + 1)] + P[at(a + 1, b, c + 1)] + P[at(a + 1, b + 1, c)]
      - P[at(a, b, c + 1)] - P[at(a, b + 1, c)] - P[at(a + 1, b, c)] + P[at(a, b, c)];
  }
  const sum = (a0, b0, c0, a1, b1, c1) => P[at(a1, b1, c1)] - P[at(a0, b1, c1)] - P[at(a1, b0, c1)] - P[at(a1, b1, c0)]
    + P[at(a0, b0, c1)] + P[at(a0, b1, c0)] + P[at(a1, b0, c0)] - P[at(a0, b0, c0)];
  const out = [];
  for (let dy = -4; dy <= 4; dy++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
    const a = R + dx, b = R + dz, c = R + dy;
    if (!isLeaves(ids[a + b * N + c * N * N])) continue;
    if (sum(a - 4, b - 4, c - 4, a + 5, b + 5, c + 5) === 0) out.push(x + dx, y + dy, z + dz);
  }
  return out;
}

// ---------------------------------------------------------------- walking routes
const AVOID = new Set([B.lava, B.fire, B.cactus, B.magma].filter((v) => v != null));
// a cell a creature's body can be in: open, a plant, an open-or-shut door (villagers open them), water
function through(id) {
  if (id < 0 || AVOID.has(id)) return false;
  return id === 0 || !SOLID[id] || id === B.doorlo || id === B.doorhi;
}
// what it can stand on: solid ground that isn't a fence, a gate or a door (taller than a block, or open)
function standOn(id) {
  if (id <= 0 || AVOID.has(id)) return id === B.water;
  const s = BLOCKS[id]?.shape;
  return !!SOLID[id] && s !== 'fence' && s !== 'gate' && s !== 'door';
}
const DIR4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// A* over cells (x, y, z) where y is the feet's cell. Bounded by `max` cells looked at (2400) and 48
// blocks from the start; null when there's no way within that. Water to stand in costs more (swimming).
export function route(r, { from, to, near = 1, max = 2400 }) {
  const [sx, sy0, sz] = from.map(Math.floor), [gx, gy, gz] = to;
  const ok = (x, y, z) => y > 0 && y < HEIGHT - 1 && through(r.get(x, y, z)) && through(r.get(x, y + 1, z));
  const ground = (x, y, z) => standOn(r.get(x, y - 1, z));
  let sy = sy0;
  if (!ok(sx, sy, sz)) { if (ok(sx, sy + 1, sz)) sy++; else return null; }
  for (let i = 0; i < 3 && !ground(sx, sy, sz) && ok(sx, sy - 1, sz); i++) sy--;
  const key = (x, y, z) => `${x},${y},${z}`;
  const h = (x, y, z) => Math.abs(x + 0.5 - gx) + Math.abs(z + 0.5 - gz) + (gy == null ? 0 : Math.abs(y - gy) * 0.5);
  const arrived = (x, y, z) => Math.hypot(x + 0.5 - gx, z + 0.5 - gz) <= Math.max(0.75, near) && (gy == null || Math.abs(y - gy) <= 1);
  // a binary heap of [f, g, x, y, z, parentKey]
  const heap = [];
  const push = (n) => { heap.push(n); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= n[0]) break; heap[i] = heap[p]; i = p; } heap[i] = n; };
  const pop = () => {
    const top = heap[0], last = heap.pop(), n = heap.length;
    if (n) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        if (l >= n) break;
        const c = l + 1 < n && heap[l + 1][0] < heap[l][0] ? l + 1 : l;
        if (heap[c][0] >= last[0]) break;
        heap[i] = heap[c]; i = c;
      }
      heap[i] = last;
    }
    return top;
  };
  const best = new Map(), parent = new Map();
  const k0 = key(sx, sy, sz);
  best.set(k0, 0); parent.set(k0, null);
  push([h(sx, sy, sz), 0, sx, sy, sz]);
  let seen = 0, end = null;
  while (heap.length && seen < max) {
    const [, g, x, y, z] = pop();
    const kk = key(x, y, z);
    if (g > best.get(kk)) continue;
    seen++;
    if (arrived(x, y, z)) { end = kk; break; }
    for (const [dx, dz] of DIR4) {
      const nx = x + dx, nz = z + dz;
      if (Math.abs(nx - sx) > 48 || Math.abs(nz - sz) > 48) continue;
      // level, a step up (room over the head first), or down as far as 3
      let ny = null;
      if (ok(nx, y, nz)) {
        ny = y;
        for (let d = 0; d < 3 && !ground(nx, ny, nz) && ok(nx, ny - 1, nz); d++) ny--;
        if (!ground(nx, ny, nz)) ny = null;
      } else if (ok(nx, y + 1, nz) && through(r.get(x, y + 2, z)) && ground(nx, y + 1, nz) && r.get(x, y - 1, z) !== B.water) ny = y + 1;
      if (ny == null) continue;
      const wet = r.get(nx, ny, nz) === B.water || r.get(nx, ny - 1, nz) === B.water;
      const cost = g + 1 + (ny !== y ? 0.5 : 0) + (wet ? 2 : 0);
      const nk = key(nx, ny, nz);
      if (cost >= (best.get(nk) ?? Infinity)) continue;
      best.set(nk, cost); parent.set(nk, kk);
      push([cost + h(nx, ny, nz), cost, nx, ny, nz]);
    }
  }
  if (!end) return null;
  const cells = [];
  for (let k = end; k; k = parent.get(k)) cells.push(k.split(',').map(Number));
  cells.reverse();
  // keep the turning points (and every change of height): the creature walks straight between them
  const out = [];
  for (let i = 1; i < cells.length; i++) {
    const [x, y, z] = cells[i], next = cells[i + 1];
    const prev = cells[i - 1];
    if (!next || y !== prev[1] || next[1] !== y || next[0] - x !== x - prev[0] || next[2] - z !== z - prev[2]) out.push([x + 0.5, y, z + 0.5]);
  }
  return out;
}

// ---------------------------------------------------------------- packing chunks for the database
// (a view's own chunks: the worker's; in-process the world packs its own, world.writeChunk)
export function pack(view, { keys }) {
  const out = {};
  for (const key of keys) { const c = view.chunks.get(key); if (c?.blocks) out[key] = { b: rle(c.blocks), m: rle(c.meta) }; }
  return out;
}

// ---------------------------------------------------------------- a free lot for a town to build on
// Ground a town may build on (towns/): the land as it was made, not anyone's building
const NAT = new Set(['dirt', 'turf', 'sand', 'gravel', 'stone', 'snowturf', 'clay', 'redsand', 'bandclay', 'granite', 'mud', 'moss', 'basalt', 'saltcrust', 'snow'].map((k) => B[k]).filter((v) => v > 0));
// What may stand where a builder puts something (plants, snow, fire, ash): cleared without a second thought
const SOFT = new Set([0, ...BLOCKS.map((b, id) => (b?.replace && id !== B.water && id !== B.lava ? id : -1)).filter((v) => v > 0), ...['snowlayer', 'fire', 'ash', 'cobweb', 'bush', 'berrybush', 'deadbush', 'redbloom', 'goldbloom', 'frostbell', 'vine'].map((k) => B[k]).filter((v) => v > 0)]);
export const isNatural = (id) => NAT.has(id);
export const isSoft = (id) => SOFT.has(id);
export function townSite(r, { x, z, y, w = 7, d = 7, avoid = [], rmin = 12, rmax = 60, slope = 2 }) {
  const hit = (x0, z0, x1, z1) => avoid.some((b) => x0 <= b[2] + 2 && x1 >= b[0] - 2 && z0 <= b[3] + 2 && z1 >= b[1] - 2);
  for (let rad = rmin; rad <= rmax; rad += 3) {
    const n = Math.max(8, Math.round(rad / 3));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rad * 0.37;
      const cx = Math.round(x + Math.cos(a) * rad), cz = Math.round(z + Math.sin(a) * rad);
      const x0 = cx - (w >> 1), z0 = cz - (d >> 1), x1 = x0 + w - 1, z1 = z0 + d - 1;
      if (hit(x0, z0, x1, z1)) continue;
      let lo = Infinity, hi = -Infinity, bad = false;
      for (let a2 = x0 - 1; a2 <= x1 + 1 && !bad; a2++) for (let b2 = z0 - 1; b2 <= z1 + 1 && !bad; b2++) {
        let top = null;
        for (let yy = y + 12; yy >= y - 12; yy--) {
          const id = r.get(a2, yy, b2);
          if (id < 0) { bad = true; break; }
          if (SOFT.has(id)) continue;
          if (!NAT.has(id)) { bad = true; break; }
          top = yy; break;
        }
        if (bad || top == null) { bad = true; break; }
        lo = Math.min(lo, top); hi = Math.max(hi, top);
        if (hi - lo > slope) bad = true;
      }
      if (bad) continue;
      const dx = x - cx, dz = z - cz;
      const door = Math.abs(dx) >= Math.abs(dz) ? (dx > 0 ? 1 : 3) : dz > 0 ? 2 : 0;
      return { x0, z0, x1, z1, y: hi, door };
    }
  }
  return null;
}

export const JOBS = { wither, route, townSite };
