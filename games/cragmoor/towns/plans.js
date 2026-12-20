// Living towns: what a builder puts up, as a list of blocks. A town growing, settlers mending a ruin and a
// villager building something you asked for all work from one of these: the era's own buildings (eras/,
// built by gen/build.js's builders, only recorded here: nothing is written to the world) or, in the older
// lands' villages, the classic cottage (sites.js house); and the small things of our own: a farm plot, a
// fenced pen, a well, a tower, a wall, a bridge, a road. A plan reads the world as it is (get), so it fits
// the ground it stands on, and a builder only ever puts a block where there's air, a plant or bare ground
// (never over anyone's building: work.js checks each block when it's placed).
//
//   PLANS                       other features' own plans (community/pieces.js), by kind
//   KINDS                       what can be built: { name, size: [w, d], wood, stone, coins, era (lot kind) }
//   planFor(kind, L, ctx)       -> [x, y, z, id, meta, ...] in the order to build (bottom up)
//   L: { x0, z0, x1, z1, y, door } (y: the ground's top), ctx: { site, era, style, seed, get, to: [x, z] }

import { B, DIRS, CHUNK, HEIGHT, BED0, WOOL0 } from '../defs.js';
import { rng } from '../noise.js';
import { house as classicHouse, col } from '../sites.js';
import { lotBuilder, feature } from '../gen/build.js';
import { genOf } from '../worldgen.js';
import { isSoft } from '../sim/jobs.js';

// What a builder can put up: its size, what it costs (wood and stone, or coins instead) and the era's lot it's
// built as (land 4 and later)
export const KINDS = {
  house: { name: 'a house', size: [7, 7], wood: 40, stone: 16, coins: 10, era: 'house' },
  farm: { name: 'a farm plot', size: [7, 7], wood: 8, stone: 0, coins: 4, era: 'farm' },
  pen: { name: 'a fenced pen', size: [7, 7], wood: 16, stone: 0, coins: 3, era: 'pen' },
  well: { name: 'a well', size: [5, 5], wood: 4, stone: 20, coins: 5 },
  tower: { name: 'a watchtower', size: [5, 5], wood: 10, stone: 40, coins: 12, era: 'tower' },
  wall: { name: 'a wall', size: [13, 1], wood: 0, stone: 40, coins: 6 },
  bridge: { name: 'a bridge', size: [3, 24], wood: 30, stone: 0, coins: 6 },
  road: { name: 'a road', size: [3, 120], wood: 0, stone: 0, coins: 8 },
  stall: { name: 'a market stall', size: [5, 5], wood: 14, stone: 0, coins: 4 },
};
// Plans of other features (community/pieces.js: lighthouses, halls, statues, harbours...): kind -> (w, L, M, ctx, lot)
export const PLANS = {};
export const BUILDS = ['house', 'farm', 'pen', 'well', 'tower', 'wall', 'bridge', 'road'];

// Record what a builder function writes, chunk by chunk (the builders clip to a chunk, as in generation)
export function record(x0, z0, x1, z1, get, f) {
  const out = new Map();
  const read = (x, y, z) => { const v = out.get(`${x},${y},${z}`); return v ? v[3] : get(x, y, z); };
  for (let cx = Math.floor(x0 / CHUNK); cx <= Math.floor(x1 / CHUNK); cx++) for (let cz = Math.floor(z0 / CHUNK); cz <= Math.floor(z1 / CHUNK); cz++) {
    const X0 = cx * CHUNK, Z0 = cz * CHUNK;
    const inside = (x, z) => x >= X0 && x < X0 + CHUNK && z >= Z0 && z < Z0 + CHUNK;
    const w = {
      X0, Z0, inside,
      touches: (a, b, c, d) => a <= X0 + 15 && c >= X0 && b <= Z0 + 15 && d >= Z0,
      get: (x, y, z) => (inside(x, z) ? read(x, y, z) : -1),
      set(x, y, z, id, m = 0) { if (inside(x, z) && y > 0 && y < HEIGHT) out.set(`${x},${y},${z}`, [x, y, z, id, m]); },
      box(a, b, c, d, e, g, id, m = 0) { for (let x = Math.max(a, X0); x <= Math.min(d, X0 + 15); x++) for (let z = Math.max(c, Z0); z <= Math.min(g, Z0 + 15); z++) for (let y = b; y <= e; y++) this.set(x, y, z, id, m); },
    };
    f(w);
  }
  return out;
}
// Into build order: bottom up; in each layer clearing first, then solid blocks, then doors, torches and beds
const LATE = new Set([B.doorlo, B.doorhi, B.torch, B.lantern, B.sign, B.ladder].filter((v) => v > 0));
function ordered(map, get) {
  const list = [...map.values()].filter(([x, y, z, id]) => get(x, y, z) !== id);
  list.sort((a, b) => a[1] - b[1] || rank(a[3]) - rank(b[3]) || a[0] - b[0] || a[2] - b[2]);
  const ops = [];
  for (const [x, y, z, id, m] of list) if (Number.isFinite(id)) ops.push(x, y, z, id, m | 0);
  return ops;
}
const rank = (id) => (id === 0 ? 0 : LATE.has(id) || (id >= BED0 && id < BED0 + 12) ? 2 : 1);

// The wood and stone of a town: its classic style, or an era's palette, or plain timber
function mats(ctx) {
  const st = ctx.style || {};
  return { wood: st.wall && st.wall !== B.sandstone ? st.wall : B.ashplanks, post: st.post || B.ashlog, stone: st.wall === B.sandstone ? B.sandstone : B.stonebrick, roof: st.roofId || B.thatch };
}

export function planFor(kind, L, ctx) {
  const get = ctx.get, K = KINDS[kind];
  if (!K) return [];
  const area = kind === 'road' || kind === 'bridge' ? lineBox(L, ctx) : [L.x0 - 3, L.z0 - 3, L.x1 + 3, L.z1 + 3];
  const G = genOf(ctx.seed);
  const colAt = (x, z) => col(ctx.seed, x, z);
  const era = ctx.site?.era && (G?.v ?? 1) >= 4 ? ctx.site : null;
  const lot = ctx.lot ? { ...ctx.lot } : { kind: K.era || kind, ...L, doorAt: doorSpot(L), n: 900 + (L.x0 & 63), seed: (L.x0 * 7919 + L.z0 * 104729) | 0, age: 0, floors: 1, color: Math.abs(L.x0 + L.z0) % 12 };
  const map = record(area[0], area[1], area[2], area[3], get, (w) => {
    if (era && (K.era || ctx.lot)) { lotBuilder(era, lot, colAt, ctx.seed, G).build(w); return; }
    if (era && kind === 'well') { const { C } = lotBuilder(era, lot, colAt, ctx.seed, G); feature(w, 'well', (L.x0 + L.x1) >> 1, L.y, (L.z0 + L.z1) >> 1, C); return; }
    const M = mats(ctx);
    switch (kind) {
      case 'house': classicHouse(w, { ...L, color: lot.color, prof: L.prof || ctx.prof || 'farmer' }, ctx.style || { wall: M.wood, post: M.post, floor: M.wood, roofId: M.roof }, rng(lot.seed), 'plain'); break;
      case 'farm': farm(w, L, M); break;
      case 'pen': pen(w, L, M); break;
      case 'well': well(w, L, M); break;
      case 'tower': tower(w, L, M); break;
      case 'stall': stall(w, L, M, lot.color); break;
      case 'wall': wall(w, L, M); break;
      case 'bridge': bridge(w, L, M); break;
      case 'road': road(w, L, ctx); break;
      default: PLANS[kind]?.(w, L, M, ctx, lot);
    }
  });
  return ordered(map, get);
}
const doorSpot = (L) => { const [dx, dz] = DIRS[L.door & 3]; return [dx ? (dx > 0 ? L.x1 + 1 : L.x0 - 1) : (L.x0 + L.x1) >> 1, dz ? (dz > 0 ? L.z1 + 1 : L.z0 - 1) : (L.z0 + L.z1) >> 1]; };
function lineBox(L, ctx) {
  const to = ctx.to || [L.x1, L.z1];
  return [Math.min(L.x0, to[0]) - 2, Math.min(L.z0, to[1]) - 2, Math.max(L.x1, to[0]) + 2, Math.max(L.z1, to[1]) + 2];
}

// ---- the small things of our own
function ground(w, x0, z0, x1, z1, y, top) {
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
    for (let k = y - 1; k > y - 5; k--) { const id = w.get(x, k, z); if (id > 0 && !isSoft(id) && id !== B.water) break; w.set(x, k, z, B.dirt); }
    if (top) w.set(x, y, z, top);
    for (let k = y + 1; k <= y + 5; k++) { const id = w.get(x, k, z); if (id > 0 && isSoft(id)) w.set(x, k, z, 0); }
  }
}
function ring(w, L, y, id, gate) {
  for (let x = L.x0; x <= L.x1; x++) for (let z = L.z0; z <= L.z1; z++) {
    if (x !== L.x0 && x !== L.x1 && z !== L.z0 && z !== L.z1) continue;
    const [gx, gz] = gateAt(L);
    if (gate && x === gx && z === gz) w.set(x, y, z, B.gate, L.door === 0 || L.door === 2 ? 0 : 1);
    else w.set(x, y, z, id);
  }
}
const gateAt = (L) => (L.door === 0 ? [(L.x0 + L.x1) >> 1, L.z0] : L.door === 2 ? [(L.x0 + L.x1) >> 1, L.z1] : L.door === 1 ? [L.x1, (L.z0 + L.z1) >> 1] : [L.x0, (L.z0 + L.z1) >> 1]);
function farm(w, L) {
  ground(w, L.x0, L.z0, L.x1, L.z1, L.y, B.turf);
  const cx = (L.x0 + L.x1) >> 1;
  for (let x = L.x0 + 1; x < L.x1; x++) for (let z = L.z0 + 1; z < L.z1; z++) {
    if (x === cx) { w.set(x, L.y, z, B.water); continue; }
    w.set(x, L.y, z, B.farmland); w.set(x, L.y + 1, z, (x + z) & 1 ? B.grain0 : B.root0);
  }
  ring(w, L, L.y + 1, B.fence, true);
}
function pen(w, L) {
  ground(w, L.x0, L.z0, L.x1, L.z1, L.y, B.turf);
  ring(w, L, L.y + 1, B.fence, true);
  w.set(L.x0 + 1, L.y + 1, L.z0 + 1, B.hay);
}
function well(w, L, M) {
  const cx = (L.x0 + L.x1) >> 1, cz = (L.z0 + L.z1) >> 1, y = L.y;
  ground(w, cx - 2, cz - 2, cx + 2, cz + 2, y, B.path);
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    if (!a && !b) { for (let k = y - 3; k <= y; k++) w.set(cx, k, cz, B.water); continue; }
    w.set(cx + a, y, cz + b, M.stone); w.set(cx + a, y + 1, cz + b, M.stone);
  }
  for (const [a, b] of [[-1, -1], [1, 1], [-1, 1], [1, -1]]) { w.set(cx + a, y + 2, cz + b, B.fence); w.set(cx + a, y + 3, cz + b, B.fence); }
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) w.set(cx + a, y + 4, cz + b, B.plankslab);
}
function tower(w, L, M) {
  const y = L.y;
  ground(w, L.x0, L.z0, L.x1, L.z1, y, M.stone);
  const [dx, dz] = DIRS[L.door & 3];
  const cx = (L.x0 + L.x1) >> 1, cz = (L.z0 + L.z1) >> 1;
  const doorX = dx ? (dx > 0 ? L.x1 : L.x0) : cx, doorZ = dz ? (dz > 0 ? L.z1 : L.z0) : cz;
  for (let k = 1; k <= 9; k++) for (let x = L.x0; x <= L.x1; x++) for (let z = L.z0; z <= L.z1; z++) {
    const edge = x === L.x0 || x === L.x1 || z === L.z0 || z === L.z1;
    if (k === 9) { if (edge && (x + z) % 2 === 0) w.set(x, y + k, z, M.stone); continue; }
    if (k === 8) { w.set(x, y + k, z, x === cx && z === cz ? 0 : M.stone); continue; }
    if (!edge) { w.set(x, y + k, z, 0); continue; }
    if (x === doorX && z === doorZ && k <= 2) { w.set(x, y + k, z, k === 1 ? B.doorlo : B.doorhi, L.door & 3); continue; }
    w.set(x, y + k, z, k === 5 && (x === cx || z === cz) ? 0 : M.stone);
  }
  for (let k = 1; k <= 8; k++) w.set(cx, y + k, cz + (dz ? -dz : 0) + 0, B.ladder, (L.door + 2) & 3);
  w.set(cx + (dx ? -dx : 1), y + 3, cz + (dz ? -dz : 0), B.torch, 5);
}
function stall(w, L, M, color) {
  ground(w, L.x0, L.z0, L.x1, L.z1, L.y, B.path);
  for (const [x, z] of [[L.x0 + 1, L.z0 + 1], [L.x1 - 1, L.z0 + 1], [L.x0 + 1, L.z1 - 1], [L.x1 - 1, L.z1 - 1]]) for (let k = 1; k <= 2; k++) w.set(x, L.y + k, z, B.fence);
  for (let x = L.x0 + 1; x <= L.x1 - 1; x++) for (let z = L.z0 + 1; z <= L.z1 - 1; z++) w.set(x, L.y + 3, z, WOOL0 + (color % 12));
  w.set((L.x0 + L.x1) >> 1, L.y + 1, (L.z0 + L.z1) >> 1, B.barrel);
}
// a wall across the way you looked: L.x0..x1 or z0..z1 is its line
function wall(w, L, M) {
  for (let x = L.x0; x <= L.x1; x++) for (let z = L.z0; z <= L.z1; z++) {
    ground(w, x, z, x, z, L.y, null);
    for (let k = 1; k <= 3; k++) w.set(x, L.y + k, z, M.stone);
    if ((x + z) % 2 === 0) w.set(x, L.y + 4, z, M.stone);
  }
}
// a bridge from the marked spot along the way you looked, until the far bank (or 24 blocks)
function bridge(w, L, M) {
  const [dx, dz] = DIRS[L.door & 3], sx = dz ? 1 : 0, sz = dx ? 1 : 0;
  const cx = (L.x0 + L.x1) >> 1, cz = (L.z0 + L.z1) >> 1, y = L.y;
  let n = 0;
  for (let i = 1; i <= 24; i++) {
    const x = cx + dx * i, z = cz + dz * i;
    const under = w.get(x, y, z);
    if (i > 2 && under > 0 && !isSoft(under) && under !== B.water) break;     // the far bank
    n = i;
  }
  for (let i = 0; i <= n; i++) for (let s = -1; s <= 1; s++) {
    const x = cx + dx * i + sx * s, z = cz + dz * i + sz * s;
    w.set(x, y, z, M.wood);
    if (s) w.set(x, y + 1, z, B.fence);
    if (s && i % 4 === 0) for (let k = y - 1; k > y - 12; k--) { const id = w.get(x, k, z); if (id > 0 && !isSoft(id) && id !== B.water) break; w.set(x, k, z, M.post); }
  }
}
// a road of trodden path from the marked spot to the town (ctx.to), following the ground; planks over water
function road(w, L, ctx) {
  const x0 = (L.x0 + L.x1) >> 1, z0 = (L.z0 + L.z1) >> 1, [x1, z1] = ctx.to || [x0, z0];
  const n = Math.min(120, Math.ceil(Math.hypot(x1 - x0, z1 - z0)));
  let y = L.y;
  for (let i = 0; i <= n; i++) {
    const x = Math.round(x0 + (x1 - x0) * i / (n || 1)), z = Math.round(z0 + (z1 - z0) * i / (n || 1));
    const across = Math.abs(x1 - x0) > Math.abs(z1 - z0) ? [0, 1] : [1, 0];
    for (let s = -1; s <= 1; s++) {
      const a = x + across[0] * s, b = z + across[1] * s;
      let top = null;
      for (let k = y + 3; k >= y - 4; k--) { const id = w.get(a, k, b); if (id < 0) break; if (id === 0 || isSoft(id)) continue; top = k; break; }
      if (top == null) continue;
      const id = w.get(a, top, b);
      if (id === B.water) w.set(a, top, b, B.ashplanks);
      else if ([B.turf, B.dirt, B.sand, B.snowturf, B.gravel, B.redsand, B.mud, B.moss, B.heather].includes(id)) w.set(a, top, b, B.path);
      else continue;
      for (let k = top + 1; k <= top + 2; k++) { const above = w.get(a, k, b); if (above > 0 && isSoft(above)) w.set(a, k, b, 0); }
      if (!s) y = top;
    }
  }
}
