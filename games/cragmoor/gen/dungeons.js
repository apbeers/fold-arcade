// Stage 'dungeons' (land 7): the eras' dungeons, rooms under the ground reached by a stairway from a gate on the
// surface: a Frontier collapsed mine, a Medieval crypt, a Norse barrow, Roman catacombs, an Egyptian tomb, a Samurai
// mountain shrine, Aztec temple depths, a Dynasty underground palace, a Pirate sea cave (dungeons/styles.js).
//
// A region of 8 x 8 chunks may hold one (the recipe's `dungeons`). It is planned whole once (dungeonAt, cached per
// seed): a grid of rooms grown from the entry room (each a cell of CELL blocks, joined by corridors), the deepest
// room the boss's chamber, a vault behind a sealed door that a puzzle room opens (levers in order, braziers to
// light, tiles to weigh down), trapped rooms (pressure plates that loose arrows or bring the ceiling down),
// flooded rooms, and chests by tier (a room's, the vault's, the boss's hoard). Everything is a list of boxes to
// fill (ops), indexed by chunk, so a chunk builds only its share, the same in any order. The game reads the plan
// (dungeons/: traps, puzzles, the boss, sealed chests) through dungeonsNear; nothing scans blocks.
// A region whose neighbour's dungeon overlaps it keeps the one with the higher roll; none go where a deep realm,
// a deep place, a mine, a castle, Emberhold or a giant build is.

import { hash2, rng } from '../noise.js';
import { CHUNK, HEIGHT, SEA, B, DIRS } from '../defs.js';
import { col, bigSite, smallSite } from '../sites.js';
import { emberholdNear } from '../emberhold.js';
import { onGenChange, erasOf } from '../worldgen.js';
import { realmAt, CELL as RCELL } from './realms.js';
import { giantRegion } from './giants.js';
import { ERA, eraOf } from '../eras/index.js';
import { mat } from '../eras/common.js';
import { styleOf, STYLES, PUZZLES } from '../dungeons/styles.js';
import { LAYER } from './chunk.js';

export const DUNGEON_LAND = 7;
export const CELL = 15;                                   // a room's cell: rooms are at most 13 across, walls and all
const SPAN = 8 * CHUNK;                              // a region: 128 blocks
const MARGIN = 20;                                        // its gate this far inside its region
const IDX = (x, y, z) => x + z * CHUNK + y * LAYER;
const roll = (seed, k, a, b) => hash2(Math.imul(seed + k, 0x2c1b3c6d) | 0, a, b);
export const dungeonsOn = (G) => !!G && G.v >= DUNGEON_LAND && G.dungeons > 0;
const rolls = (seed, rx, rz, G) => roll(seed, 7101, rx, rz) < Math.min(0.9, 0.3 * G.dungeons);

const cache = new Map(), raw = new Map();
onGenChange((seed) => { for (const m of [cache, raw]) for (const k of [...m.keys()]) if (k.startsWith(`${seed}:`)) m.delete(k); });
const put = (m, k, v) => { if (m.size > 300) m.clear(); m.set(k, v); return v; };

// The dungeon of region (rx, rz), or null.
export function dungeonAt(seed, rx, rz, G) {
  if (!dungeonsOn(G)) return null;
  const key = `${seed}:${rx},${rz}`;
  if (cache.has(key)) return cache.get(key);
  let s = rawAt(seed, rx, rz, G);
  // a neighbour's dungeon in the way: the higher roll keeps its place
  if (s) for (let dz = -1; dz <= 1 && s; dz++) for (let dx = -1; dx <= 1 && s; dx++) {
    if (!dx && !dz) continue;
    const o = rawAt(seed, rx + dx, rz + dz, G);
    if (o && boxHit(s, o, 6) && o.pri > s.pri) s = null;
  }
  return put(cache, key, s);
}
const boxHit = (a, b, m = 0) => a.x0 - m <= b.x1 && a.x1 + m >= b.x0 && a.z0 - m <= b.z1 && a.z1 + m >= b.z0;
function rawAt(seed, rx, rz, G) {
  const key = `${seed}:${rx},${rz}`;
  if (raw.has(key)) return raw.get(key);
  let s = null;
  if (rolls(seed, rx, rz, G)) for (let t = 0; t < 14 && !s; t++) s = plan(seed, rx, rz, G, t);
  return put(raw, key, s);
}
// Plans made ahead in the world worker, like the realms' (world.planAhead)
export const dungeonPlanned = (seed, rx, rz) => cache.has(`${seed}:${rx},${rz}`);
export function putDungeonPlan(seed, rx, rz, s) { const k = `${seed}:${rx},${rz}`; if (!cache.has(k)) put(cache, k, s); }
// The plan of region (rx, rz) if this thread has it (null: no dungeon there), else undefined: the world hands
// its plans to the worker making a chunk (world.genJob), so a chunk never waits ~100 ms on planning one
export const knownDungeon = (seed, rx, rz) => cache.get(`${seed}:${rx},${rz}`);
// Dungeons whose ground reaches chunk (cx, cz)
export function dungeonsTouching(seed, cx, cz, G) {
  if (!dungeonsOn(G)) return [];
  const rx = Math.floor(cx / 8), rz = Math.floor(cz / 8), out = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const s = dungeonAt(seed, rx + dx, rz + dz, G);
    if (s && cx * CHUNK + 15 >= s.x0 && cx * CHUNK <= s.x1 && cz * CHUNK + 15 >= s.z0 && cz * CHUNK <= s.z1) out.push(s);
  }
  return out;
}
// Dungeons whose gate is within rad blocks of (x, z): the places list, villagers' rumours, the map. On a phone's
// main thread (lookup.lazy, world.js) only the plans the world worker has made (world.planAhead), never a wait.
export const lookup = { lazy: false };
export function dungeonsNear(seed, x, z, G, rad = 200) {
  if (!dungeonsOn(G)) return [];
  const r = Math.ceil(rad / SPAN) + 1, rx = Math.floor(x / SPAN), rz = Math.floor(z / SPAN), out = [];
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    if (lookup.lazy && !dungeonPlanned(seed, rx + dx, rz + dz)) continue;
    const s = dungeonAt(seed, rx + dx, rz + dz, G);
    if (s && Math.hypot(s.x - x, s.z - z) <= rad) out.push(s);
  }
  return out;
}
// The dungeon holding block (x, y, z), and its room there (or null)
export function dungeonHere(seed, x, y, z, G) {
  for (const s of dungeonsNear(seed, x, z, G, 160)) {
    if (x < s.x0 || x > s.x1 || z < s.z0 || z > s.z1 || y < s.floor - 4 || y > s.y + 6) continue;
    return s;
  }
  return null;
}
export const roomAt = (s, x, y, z) => s.rooms.find((r) => Math.abs(x - r.x) <= r.hw && Math.abs(z - r.z) <= r.hw && y >= r.y - 2 && y <= r.y + r.h + 1) || null;
// A chest's tier in a dungeon (sites.js siteChestKind): 'dgn_room', 'dgn_vault' or 'dgn_boss'
export function dungeonChestKind(seed, x, y, z, G) {
  for (const s of dungeonsNear(seed, x, z, G, 160)) { const c = s.chests.find((c) => c[0] === x && c[1] === y && c[2] === z); if (c) return c[3]; }
  return null;
}

// ---------------------------------------------------------------- planning
// Which era's dungeon: the recipe's kinds (dungeonKinds), else the world's own eras
function pickEra(seed, rx, rz, G) {
  const kinds = Object.entries(G.dungeonKinds || {}).filter(([k, w]) => w > 0 && (ERA[k] || STYLES[k]));
  const list = kinds.length ? kinds : erasOf(G).filter(([k]) => ERA[k] || STYLES[k]);
  const sum = list.reduce((a, [, w]) => a + w, 0);
  if (!sum) return 'frontier';
  let t = roll(seed, 7103, rx, rz) * sum;
  for (const [k, w] of list) if ((t -= w) < 0) return k;
  return list[0][0];
}
const surf = (seed, x, z) => col(seed, x, z).h;
// Places under or on the ground it must keep clear of
function clashes(seed, s, G) {
  const box = { x0: s.x0 - 6, z0: s.z0 - 6, x1: s.x1 + 6, z1: s.z1 + 6 };
  // (cheapest first) a small place right at the gate
  const cx = Math.floor(s.x / CHUNK), cz = Math.floor(s.z / CHUNK);
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (smallSite(seed, cx + dx, cz + dz)) return true;
  if (emberholdNear(seed, s.x, s.z, 180)) return true;
  const gate = { x0: s.x - 10, z0: s.z - 10, x1: s.x + 10, z1: s.z + 10 };
  const rx0 = Math.floor(box.x0 / SPAN) - 1, rx1 = Math.floor(box.x1 / SPAN) + 1, rz0 = Math.floor(box.z0 / SPAN) - 1, rz1 = Math.floor(box.z1 / SPAN) + 1;
  for (let rz = rz0; rz <= rz1; rz++) for (let rx = rx0; rx <= rx1; rx++) {
    const b = bigSite(seed, rx, rz);
    if (b) {
      const bb = b.x0 != null ? b : { x0: b.x - (b.r || 40), x1: b.x + (b.r || 40), z0: b.z - (b.r || 40), z1: b.z + (b.r || 40) };
      const under = b.deep || b.kind === 'mine' || b.kind === 'castle' || b.kind === 'greatlib' || b.giant;
      // (under the ground: only where it reaches the dungeon's depth; a mine's shaft wherever it is)
      const lo = b.floor != null ? b.floor - 5 : (b.y ?? 64) - 14, hi = b.floor != null ? b.floor + (b.deep ? 32 : 6) : 999;
      const deepHit = under && boxHit(box, bb, 6) && lo <= s.floor + 12 && hi >= s.floor - 4;
      const shaft = b.kind === 'mine' && boxHit(box, { x0: b.x - 4, x1: b.x + 4, z0: b.z - 4, z1: b.z + 4 });
      if (deepHit || shaft || boxHit(gate, bb, 2)) return true;
    }
    const g = giantRegion(seed, rx, rz, G);
    if (g && boxHit(box, g, 8)) return true;
  }
  // the deep realms' caverns and ways in (land 5 on): their cells near
  if (G.realms > 0) {
    for (let gz = Math.floor(box.z0 / RCELL) - 1; gz <= Math.floor(box.z1 / RCELL) + 1; gz++) for (let gx = Math.floor(box.x0 / RCELL) - 1; gx <= Math.floor(box.x1 / RCELL) + 1; gx++) {
      const r = realmAt(seed, gx, gz, G);
      if (r && boxHit(box, r, 10)) return true;
    }
  }
  return false;
}

function plan(seed, rx, rz, G, t) {
  const r = rng((seed ^ Math.imul(rx, 9157) ^ Math.imul(rz, 7349) ^ (t * 1013) ^ 0x6d0e) | 0);
  const era = pickEra(seed, rx, rz, G), St = styleOf(era), E = eraOf(era);
  const size = G.dungeonSize ?? 1;
  // the gate: a flat dry spot inside the region
  const gx = rx * SPAN + MARGIN + Math.floor(r() * (SPAN - 2 * MARGIN)), gz = rz * SPAN + MARGIN + Math.floor(r() * (SPAN - 2 * MARGIN));
  const c0 = col(seed, gx, gz);
  if (c0.h <= SEA + 1 || c0.h > HEIGHT - 24 || c0.biome === 6) return null;
  const sd = Math.floor(r() * 4), [sx, sz] = DIRS[sd];             // the stairway runs this way from the gate, down
  // the gate's ground: level enough round it and along the top of the stair
  for (let k = -2; k <= 6; k++) for (let o = -2; o <= 2; o++) { const h = surf(seed, gx + sx * k - sz * o, gz + sz * k + sx * o); if (Math.abs(h - c0.h) > 3) return null; }
  // the rooms: a grid grown from the entry room, none along the stairway's line
  const nWant = Math.max(4, Math.min(14, Math.round(5 + 3 * size + r() * 2)));
  const lim = size >= 1.5 ? 3 : 2;
  const taken = new Map(), blocked = new Set();
  for (let k = 1; k <= 4; k++) blocked.add(`${-sx * k},${-sz * k}`);          // (the stair comes in from the gate's side: -sd from the entry room)
  const rooms = [{ i: 0, j: 0, parent: -1, depth: 0, kind: 'entry' }];
  taken.set('0,0', 0);
  const links = [];
  for (let tries = 0; rooms.length < nWant && tries < 200; tries++) {
    const a = rooms[Math.floor(r() * rooms.length)], d = Math.floor(r() * 4), i = a.i + DIRS[d][0], j = a.j + DIRS[d][1], k = `${i},${j}`;
    if (Math.abs(i) > lim || Math.abs(j) > lim || taken.has(k) || blocked.has(k)) continue;
    const n = rooms.length;
    rooms.push({ i, j, parent: rooms.indexOf(a), depth: a.depth + 1, kind: 'hall' });
    taken.set(k, n);
    links.push([rooms.indexOf(a), n]);
  }
  if (rooms.length < 4) return null;
  // one loop back, in bigger ones
  if (size >= 1 && r() < 0.6) for (let n = 0; n < 20; n++) {
    const a = Math.floor(r() * rooms.length), d = Math.floor(r() * 4), b = taken.get(`${rooms[a].i + DIRS[d][0]},${rooms[a].j + DIRS[d][1]}`);
    if (b != null && !links.some(([p, q]) => (p === a && q === b) || (p === b && q === a))) { links.push([a, b]); break; }
  }
  // kinds: the boss in the deepest room, the vault in another dead end behind a puzzle room, traps, a flood
  const degree = rooms.map((_, n) => links.filter(([p, q]) => p === n || q === n).length);
  const order = rooms.map((_, n) => n).filter((n) => n).sort((a, b) => rooms[b].depth - rooms[a].depth || degree[a] - degree[b]);
  const boss = order[0];
  rooms[boss].kind = 'boss';
  const vaultAt = order.find((n) => n !== boss && degree[n] === 1 && rooms[n].parent > 0 && rooms[rooms[n].parent].kind === 'hall' && links.filter(([p, q]) => p === n || q === n).length === 1);
  if (vaultAt != null) { rooms[vaultAt].kind = 'vault'; rooms[rooms[vaultAt].parent].kind = 'puzzle'; }
  const rest = rooms.map((_, n) => n).filter((n) => rooms[n].kind === 'hall').sort(() => r() - 0.5);
  const nTrap = Math.round((G.dungeonTraps ?? 1) * rooms.length * 0.22);
  for (let n = 0; n < rest.length; n++) {
    const R0 = rooms[rest[n]];
    if (n < nTrap) R0.kind = 'trap';
    else if (r() < St.flood && rooms.filter((q) => q.kind === 'flood').length < 2) R0.kind = 'flood';
  }
  // sizes and the floor's depth: rock over every roof
  for (const R0 of rooms) {
    R0.hw = R0.kind === 'boss' ? 6 : R0.kind === 'entry' ? 3 : R0.kind === 'puzzle' ? 4 : 3 + Math.floor(r() * 3);
    R0.h = R0.kind === 'boss' ? 8 : R0.kind === 'puzzle' ? 6 : 4;
  }
  const entryHw = rooms[0].hw;
  let floor = c0.h - 14 - Math.floor(r() * 6);
  let ex = 0, ez = 0, L = 0;
  for (let it = 0; it < 3; it++) {
    L = entryHw + 3 + (c0.h - floor - 1) + 1;                                     // from the entry room's middle to the gate
    ex = gx + sx * L; ez = gz + sz * L;                                             // (the stair climbs toward -sd... see below)
    let need = 0;
    for (const R0 of rooms) {
      const x = ex + R0.i * CELL, z = ez + R0.j * CELL, top = floor + R0.h + 1;
      for (const [ax, az] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]) need = Math.max(need, top + 5 - surf(seed, x + ax * R0.hw, z + az * R0.hw));
    }
    if (need <= 0) break;
    floor -= need;
  }
  if (floor < 12) return null;
  // everything in world coordinates
  for (const R0 of rooms) { R0.x = ex + R0.i * CELL; R0.z = ez + R0.j * CELL; R0.y = floor; }
  const names = E.names || { a: ['Old'], b: ['barrow'] };
  const name = `${names.a[Math.floor(roll(seed, 7105, rx, rz) * names.a.length)]}${names.b[Math.floor(roll(seed, 7106, rx, rz) * names.b.length)]} ${St.title}`;
  const s = {
    kind: 'dungeon', variant: era, key: `dgn:${rx},${rz}`, rx, rz, name, kindName: St.kindName, boss: St.boss, pri: roll(seed, 7102, rx, rz),
    x: gx, z: gz, y: c0.h, floor, sd, rooms, links, traps: [], chests: [], lights: [], puzzle: null, door: null, bossAt: null, stair: [],
    x0: 0, z0: 0, x1: 0, z1: 0, ops: [],
  };
  const xs = rooms.flatMap((q) => [q.x - q.hw - 2, q.x + q.hw + 2]).concat([gx - 4, gx + 4]), zs = rooms.flatMap((q) => [q.z - q.hw - 2, q.z + q.hw + 2]).concat([gz - 4, gz + 4]);
  s.x0 = Math.min(...xs); s.x1 = Math.max(...xs); s.z0 = Math.min(...zs); s.z1 = Math.max(...zs);
  if (clashes(seed, s, G)) return null;
  s.puzzleKind = vaultAt != null ? (r() < 0.7 ? St.puzzle : PUZZLES[Math.floor(r() * PUZZLES.length)]) : null;
  build(seed, s, St, r);
  index(s);
  return s;
}

// ---------------------------------------------------------------- the boxes to fill
const M = (k) => mat(k);
function build(seed, s, St, r) {
  const O = s.ops, box = (x0, y0, z0, x1, y1, z1, m) => O.push(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), m[0], m[1]);
  const set = (x, y, z, m) => box(x, y, z, x, y, z, m);
  const wall = M(St.wall), band = M(St.band), floorM = M(St.floor), ceil = M(St.ceil), trim = M(St.trim), light = M('glowgel'), AIR = [0, 0];      // (lights set in the ceiling: a hung lantern would drop)
  const { rooms, links, floor } = s;
  const sunk = (q) => (q.kind === 'flood' ? 2 : 0);
  // corridors between linked rooms (along the grid's lines)
  const halls = links.map(([a, b]) => {
    const A = rooms[a], Bq = rooms[b], alongX = A.j === Bq.j;
    const [P, Q] = alongX ? (A.x < Bq.x ? [A, Bq] : [Bq, A]) : (A.z < Bq.z ? [A, Bq] : [Bq, A]);
    return alongX ? { alongX, a0: P.x + P.hw + 1, a1: Q.x - Q.hw - 1, c: P.z, P, Q } : { alongX, a0: P.z + P.hw + 1, a1: Q.z - Q.hw - 1, c: P.x, P, Q };
  });
  const hallBox = (h, lat, y0, y1, m) => (h.alongX ? box(h.a0, y0, h.c - lat, h.a1, y1, h.c + lat, m) : box(h.c - lat, y0, h.a0, h.c + lat, y1, h.a1, m));
  // the stairway: from the entry room's wall on the -sd side... it climbs toward the gate
  const [sx, sz] = DIRS[s.sd], E0 = rooms[0];
  const steps = [];
  for (let t = E0.hw + 1; ; t++) {
    const k = t - (E0.hw + 3);                                                    // two flat blocks, then up one a block
    const fl = Math.min(s.y, floor + Math.max(0, k + 1));
    const x = E0.x - sx * t, z = E0.z - sz * t;
    steps.push([x, z, fl]);
    if (fl >= s.y && Math.abs(x - s.x) + Math.abs(z - s.z) === 0) break;
    if (steps.length > 200) break;
  }
  s.stair = steps.map(([x, z, fl]) => [x, fl, z]);
  // 1. shells: rooms, corridors, the stairway's walls (only under the ground: up top it's an open cutting)
  for (const q of rooms) box(q.x - q.hw - 1, floor - sunk(q) - 1, q.z - q.hw - 1, q.x + q.hw + 1, floor + q.h + 1, q.z + q.hw + 1, wall);
  for (const h of halls) hallBox(h, 2, floor, floor + 4, wall);
  for (const [x, z, fl] of steps) {
    const lx = sz ? 1 : 0, lz = sx ? 1 : 0;
    for (let o = -2; o <= 2; o++) { const X = x + lx * o, Z = z + lz * o, g = surf(seed, X, Z); const top = Math.min(fl + 4, g); if (top >= fl - 1) box(X, fl - 1, Z, X, top, Z, wall); }
  }
  // 2. the spaces inside
  for (const q of rooms) box(q.x - q.hw, floor - sunk(q) + 1, q.z - q.hw, q.x + q.hw, floor + q.h, q.z + q.hw, AIR);
  for (const h of halls) hallBox(h, 1, floor + 1, floor + 3, AIR);
  for (const [x, z, fl] of steps) {
    const lx = sz ? 1 : 0, lz = sx ? 1 : 0;
    for (let o = -1; o <= 1; o++) { const X = x + lx * o, Z = z + lz * o, g = surf(seed, X, Z); set(X, fl, Z, floorM); box(X, fl + 1, Z, X, g - fl <= 5 ? Math.max(fl + 3, g + 1) : fl + 3, Z, AIR); }
  }
  // 3. floors, bands round the walls, ceilings
  for (const q of rooms) {
    const fy = floor - sunk(q);
    box(q.x - q.hw, fy, q.z - q.hw, q.x + q.hw, fy, q.z + q.hw, floorM);
    box(q.x - q.hw - 1, floor + q.h + 1, q.z - q.hw - 1, q.x + q.hw + 1, floor + q.h + 1, q.z + q.hw + 1, ceil);
    // a band of the accent at head height on the walls (left out where the corridors come in: they're cut after)
    for (const [ax, az, bx, bz] of [[-1, -1, 1, -1], [-1, 1, 1, 1], [-1, -1, -1, 1], [1, -1, 1, 1]]) box(q.x + ax * (q.hw + 1), floor + 3, q.z + az * (q.hw + 1), q.x + bx * (q.hw + 1), floor + 3, q.z + bz * (q.hw + 1), band);
    // posts in the corners
    for (const [ax, az] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(q.x + ax * q.hw, fy + 1, q.z + az * q.hw, q.x + ax * q.hw, floor + q.h, q.z + az * q.hw, trim);
  }
  for (const h of halls) { hallBox(h, 1, floor, floor, floorM); hallBox(h, 1, floor + 1, floor + 3, AIR); }
  for (const [x, z, fl] of steps.slice(0, 2)) { const lx = sz ? 1 : 0, lz = sx ? 1 : 0; box(x - lx, fl + 1, z - lz, x + lx, fl + 3, z + lz, AIR); }
  // 4. lights (lanterns hung from the ceiling), the gate up top
  for (const q of rooms) {
    if (q.kind === 'puzzle' && s.puzzleKind === 'braziers') continue;
    const spots = q.kind === 'boss' ? [[-3, 0], [3, 0], [0, -3], [0, 3]] : [[0, 0]];
    for (const [ax, az] of spots) { set(q.x + ax, floor + q.h + 1, q.z + az, light); s.lights.push([q.x + ax, floor + q.h + 1, q.z + az]); }
  }
  const lx = sz ? 1 : 0, lz = sx ? 1 : 0;
  for (const o of [-2, 2]) { const X = s.x + lx * o, Z = s.z + lz * o; box(X, s.y - 2, Z, X, s.y + 4, Z, trim); }
  box(s.x - lx * 2, s.y + 5, s.z - lz * 2, s.x + lx * 2, s.y + 5, s.z + lz * 2, band);
  // 5. each room's own things
  for (let n = 0; n < rooms.length; n++) {
    const q = rooms[n], y = floor;
    // which side the room is entered from (toward its parent, or the stair for the entry)
    const P = q.parent >= 0 ? rooms[q.parent] : null;
    const inDir = P ? dirTo(q, P) : (s.sd + 2) & 3;
    const free = [0, 1, 2, 3].filter((d) => !links.some(([a, b]) => (a === n && dirTo(q, rooms[b]) === d) || (b === n && dirTo(q, rooms[a]) === d)) && !(n === 0 && d === ((s.sd + 2) & 3)));
    const want = (inDir + 2) & 3, back = free.includes(want) ? want : free[0] ?? want, [bx, bz] = DIRS[back];
    q.free = free;
    if (q.kind === 'hall' && r() < 0.65) { const c = [q.x + bx * q.hw, y + 1, q.z + bz * q.hw]; set(...c, M('chest')); s.chests.push([...c, 'dgn_room']); }
    if (q.kind === 'hall' && r() < 0.5) for (const [ax, az] of [[-1, -1], [1, 1]]) set(q.x + ax * (q.hw - 1), y + q.h, q.z + az * (q.hw - 1), M('cobweb'));
    if (q.kind === 'flood') {
      box(q.x - q.hw, y - 1, q.z - q.hw, q.x + q.hw, y, q.z + q.hw, M('water'));
      // stepping stones across, a block under the water's top
      for (let t = -q.hw; t <= q.hw; t += 2) { const X = bx ? q.x + t : q.x, Z = bz ? q.z + t : q.z; set(X, y - 1, Z, floorM); }
    }
    if (q.kind === 'trap') trapRoom(s, q, St, r, set, back);
    if (q.kind === 'boss') {
      for (const [ax, az] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) box(q.x + ax, y + 1, q.z + az, q.x + ax, y + q.h, q.z + az, trim);     // pillars to hide behind
      s.bossAt = [q.x, y + 1, q.z];
      for (const o of [-2, 2]) { const c = [q.x + bx * q.hw - (bz ? o : 0), y + 1, q.z + bz * q.hw - (bx ? o : 0)]; set(...c, M('chest')); s.chests.push([...c, 'dgn_boss']); }
      box(q.x - 1, y, q.z - 1, q.x + 1, y, q.z + 1, band);
    }
    if (q.kind === 'vault') {
      for (const o of [-2, 0, 2]) { const c = [q.x + bx * q.hw - (bz ? o : 0), y + 1, q.z + bz * q.hw - (bx ? o : 0)]; set(...c, M('chest')); s.chests.push([...c, 'dgn_vault']); }
    }
    if (q.kind === 'puzzle') puzzleRoom(s, q, St, r, set, box, back, rooms, halls);
  }
  // the dark corridors get a lantern in their middle (not the one with the vault's door)
  for (const h of halls) if (h.a1 - h.a0 >= 2 && !(h.P.kind === 'vault' || h.Q.kind === 'vault')) { const m = (h.a0 + h.a1) >> 1; if (h.alongX) set(m, floor + 4, h.c, light); else set(h.c, floor + 4, m, light); }
}
const dirTo = (a, b) => (b.i > a.i ? 1 : b.i < a.i ? 3 : b.j > a.j ? 2 : 0);

// A trapped room: pressure plates across its middle that loose arrows from slits in the side walls, or bring the
// ceiling down (sand, gravel) over them. The plan keeps where; dungeons/traps.js springs them.
function trapRoom(s, q, St, r, set, back) {
  const y = s.floor, kind = r() < 0.6 ? St.trap : St.trap === 'arrows' ? 'fall' : 'arrows';
  const [bx, bz] = DIRS[back], ax = bz ? 1 : 0, az = bx ? 1 : 0;      // across the room (the slits in line with the plates)
  const plates = [];
  // (a row two blocks in from the middle, toward the back: anyone crossing the room steps on one; the side walls'
  // doorways are in the middle three, so the slits, in line with the plates, are in solid wall)
  for (let o = -2; o <= 2; o++) { const p = [q.x + ax * o + bx * 2, y + 1, q.z + az * o + bz * 2]; set(...p, [B.plate, 0]); plates.push(p); }
  if (kind === 'arrows') {
    const from = [];
    for (const side of [-1, 1]) { const X = q.x + ax * side * (q.hw + 1) + bx * 2, Z = q.z + az * side * (q.hw + 1) + bz * 2; set(X, y + 2, Z, mat('carving')); from.push([X, y + 2, Z, -ax * side, -az * side]); }
    s.traps.push({ kind, room: s.rooms.indexOf(q), plates, from });
  } else {
    const drops = [];
    for (let o = -2; o <= 2; o++) for (let b = 1; b <= 3; b++) { const X = q.x + ax * o + bx * b, Z = q.z + az * o + bz * b;   // (over the plates)
      set(X, y + q.h + 1, Z, mat(St.wall === 'rubble' ? 'mossrubble' : 'rubble')); drops.push([X, y + q.h, Z]); }
    s.traps.push({ kind, room: s.rooms.indexOf(q), plates, drops, id: mat(St.fall)[0] });
  }
}

// The puzzle room in front of the vault: the vault's corridor has a door that stays shut until the puzzle is done.
function puzzleRoom(s, q, St, r, set, box, back, rooms, halls) {
  const y = s.floor, vault = rooms.findIndex((v) => v.kind === 'vault' && v.parent === rooms.indexOf(q));
  const V = rooms[vault], vd = dirTo(q, V), [vx, vz] = DIRS[vd];
  const free = (q.free || []).filter((d) => d !== vd);
  const kind = s.puzzleKind === 'levers' && !free.length ? 'braziers' : s.puzzleKind;
  s.puzzleKind = kind;
  const P = { kind, room: rooms.indexOf(q), vault };
  // the door, in the middle of the vault's corridor, in a wall across it
  const h = halls.find((hh) => (hh.P === q && hh.Q === V) || (hh.P === V && hh.Q === q));
  const m = (h.a0 + h.a1) >> 1, [dx, dz] = h.alongX ? [m, h.c] : [h.c, m];
  for (let o = -1; o <= 1; o++) { const X = h.alongX ? dx : dx + o, Z = h.alongX ? dz + o : dz; box(X, y + 1, Z, X, y + 3, Z, mat(St.wall)); }
  set(dx, y + 1, dz, [B.doorlo, vd]); set(dx, y + 2, dz, [B.doorhi, vd]);
  s.door = [dx, y + 1, dz];
  // the puzzle itself, on the room's side away from where it's entered
  const side = free.includes(back) ? back : free[0] ?? back;
  const [sx2, sz2] = DIRS[side], tx = sz2 ? 1 : 0, tz = sx2 ? 1 : 0;
  if (kind === 'levers') {
    // three levers on the wall; above each, gold marks in the wall: pull them fewest marks first
    const perm = [1, 2, 3].sort(() => r() - 0.5);
    P.levers = []; P.order = [];
    [-2, 0, 2].forEach((o, i) => {
      const X = q.x + sx2 * q.hw + tx * o, Z = q.z + sz2 * q.hw + tz * o;
      set(X, y + 2, Z, [B.lever, side + 1]);
      for (let k = 0; k < perm[i]; k++) set(X + sx2, y + 3 + k, Z + sz2, mat('giltstone'));
      P.levers.push([X, y + 2, Z]); P.order.push(perm[i]);
    });
  } else if (kind === 'braziers') {
    // four stone bowls in the dark: a flame on each (a torch, a campfire, fire) lights the way in
    P.bowls = [];
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const X = q.x + a * (q.hw - 1), Z = q.z + b * (q.hw - 1);
      set(X, y + 1, Z, mat(St.trim)); P.bowls.push([X, y + 2, Z]);
    }
  } else {
    // three gilded tiles in the floor: each must bear a weight at once (a block set on it, or someone standing)
    P.tiles = [];
    for (const o of [-2, 0, 2]) { const X = q.x + tx * o + sx2 * (q.hw - 1), Z = q.z + tz * o + sz2 * (q.hw - 1); set(X, y, Z, mat('giltstone')); P.tiles.push([X, y, Z]); }
  }
  s.puzzle = P;
}

function index(s) {
  const idx = new Map(), a = s.ops;
  for (let i = 0; i < a.length; i += 8) {
    for (let cx = Math.floor(a[i] / CHUNK); cx <= Math.floor(a[i + 3] / CHUNK); cx++) for (let cz = Math.floor(a[i + 2] / CHUNK); cz <= Math.floor(a[i + 5] / CHUNK); cz++) {
      const k = cx * 65536 + cz; let l = idx.get(k);
      if (!l) idx.set(k, (l = []));
      l.push(i);
    }
  }
  Object.defineProperty(s, '_byChunk', { value: idx, enumerable: false, configurable: true });
  Object.defineProperty(s, 'ops', { value: s.ops, enumerable: false, configurable: true });
}
// (a plan sent from the worker lost its index: made again)
export function reindex(s) { if (!s._byChunk && Array.isArray(s.ops)) index(s); return s; }

export function buildDungeon(ctx, s) {
  const { blocks, meta, x0, z0 } = ctx;
  if (!s._byChunk) return;
  const a = s.ops;
  for (const i of s._byChunk.get(ctx.cx * 65536 + ctx.cz) || []) {
    const ax = Math.max(a[i], x0), bx = Math.min(a[i + 3], x0 + 15), az = Math.max(a[i + 2], z0), bz = Math.min(a[i + 5], z0 + 15);
    const ay = Math.max(1, a[i + 1]), by = Math.min(HEIGHT - 1, a[i + 4]), id = a[i + 6], m = a[i + 7];
    for (let z = az; z <= bz; z++) for (let x = ax; x <= bx; x++) for (let y = ay; y <= by; y++) { const k = IDX(x - x0, y, z - z0); blocks[k] = id; meta[k] = m; }
  }
}

export const dungeonTest = { noBuild: false };
export default {
  name: 'dungeons',
  reads: ['dungeons', 'dungeonSize', 'dungeonTraps', 'dungeonKinds'],
  plan: (seed, rx, rz, G) => dungeonAt(seed, rx, rz, G),
  chunk(ctx) {
    if (!dungeonsOn(ctx.G) || dungeonTest.noBuild) return;
    for (const s of dungeonsTouching(ctx.seed, ctx.cx, ctx.cz, ctx.G)) buildDungeon(ctx, s);
  },
};
