// Distant land, sampled and built as big blocks (pure; runs in the far-land worker, farworker.js, and in Node
// for the tests). A tile of the land far beyond the loaded chunks becomes a grid of cube-shaped big blocks
// (2 blocks across next to the loaded land, then 4, 8, 16, and 32 for the farthest: farCell), each the
// world's own column() at its middle (its land version and settings, read only: nothing here changes what
// generates), its height snapped to the big block's grid so the land steps like the near land, never slopes.
// A big block's top is the colour of what lies there (turf with the land's grass tint, sand, snow, stone...),
// its sides the dirt and stone under it; water is flat at the water's level; forests are leaf blocks on
// trunks (boxes, next to you) or a layer of leaf blocks (further out). Faces alike side by side are joined
// (greedy), and walls hang down past where they meet: at the tile's edge (a coarser or finer neighbour) and,
// near you, along every chunk line (where farland.js stops drawing for the real chunks), so no crack shows.
// farland.js draws it.
//
// sampleTile(seed, gen, x0, z0, size, palette, known, edge) -> { pos, nor, col, idx, quads, s, n, tops, ground, ymin, ymax }
//   pos Float32 xyz (tile-local x, z), nor Int8 xyzw (the face's axis * 127; w: log2 of the big block size,
//   for the shader's per-block shading), col Uint8 rgba (sRGB; a: 255 water, else how cold it is, for winter
//   snow, 0..200), idx Uint32 (two triangles a quad). tops: each big block's top y (n x n), ground: the real
//   top block (ground or water) under its middle. known: Map "x,z" -> top y (x, z multiples of 8), real
//   heights of chunks a player changed, used for the big blocks they fall in. edge: the tile may meet the
//   loaded chunks (walls hang down along every chunk line in it).

import { CHUNK, SEA, B, BLOCKS } from './defs.js';
import { column, setGen, genOf, TREE_MIX, FROZEN } from './gen.js';
import { hash2 } from './noise.js';
import { K, KINDS } from './land2.js';

// The big block size of a tile of `size` blocks (farTiles: 64 next to you, doubling ring by ring).
export const farCell = (size) => (size >= 2048 ? 32 : Math.max(2, Math.min(16, size / 32)));
export const farSkirt = (s) => 2 * s + 8;
export const WATER_TOP = 0.875;                          // the water's surface in its block, as the near land draws it

// The blocks whose colours the far land uses (farland.js fills them from the texture pack's averages:
// a name is its block's top tile, name_side its side tile).
export const FAR_BLOCKS = ['turf', 'sand', 'snow', 'snowturf', 'stone', 'gravel', 'redsand', 'bandclay', 'mud', 'moss', 'packedice',
  'clay', 'saltcrust', 'basalt', 'ash', 'obsidian', 'starrock', 'dirt', 'ashleaves', 'pineleaves', 'birchleaves', 'darkleaves',
  'acacialeaves', 'cherryleaves', 'mangroveleaves', 'turf_side', 'snowturf_side', 'sandstone_side', 'ashlog_side'];
const FALLBACK = {
  turf: [92, 140, 62], sand: [214, 200, 148], snow: [236, 240, 246], snowturf: [226, 232, 238], stone: [124, 124, 124], gravel: [128, 122, 118],
  redsand: [190, 104, 58], bandclay: [176, 112, 78], mud: [88, 72, 58], moss: [78, 112, 52], packedice: [150, 186, 230], clay: [150, 156, 170],
  saltcrust: [232, 228, 218], basalt: [62, 62, 68], ash: [96, 92, 90], obsidian: [28, 22, 40], starrock: [70, 64, 88], dirt: [122, 88, 60],
  ashleaves: [70, 116, 48], pineleaves: [52, 86, 58], birchleaves: [104, 140, 64], darkleaves: [44, 70, 40], acacialeaves: [110, 128, 48],
  cherryleaves: [230, 160, 200], mangroveleaves: [66, 104, 50], turf_side: [118, 96, 62], snowturf_side: [170, 160, 150],
  sandstone_side: [200, 184, 130], ashlog_side: [96, 74, 48],
};
const WATER = [44, 88, 168];
const LEAF_OF = { ash: 'ashleaves', swamp: 'ashleaves', jungle: 'ashleaves', giantjungle: 'ashleaves', shrub: 'ashleaves', pine: 'pineleaves', spruce: 'pineleaves',
  birch: 'birchleaves', dark: 'darkleaves', giantdark: 'darkleaves', toadstool: 'darkleaves', acacia: 'acacialeaves', cherry: 'cherryleaves', mangrove: 'mangroveleaves' };
const HOT = new Set([K.DESERT, K.DUNES, K.SAVANNA, K.BADLANDS, K.JUNGLE, K.REEF, K.MANGROVE, K.SALT, K.VOLCANO, K.BASALT]);
const ONE = [1, 1, 1];
// What shows on a big block's sides under each kind of top: the top block's own side, then what's deeper.
const SIDES = {
  turf: ['turf_side', 'stone'], moss: ['dirt', 'stone'], mud: ['mud', 'dirt'], snowturf: ['snowturf_side', 'stone'], snow: ['snow', 'stone'],
  sand: ['sand', 'sandstone_side'], redsand: ['redsand', 'bandclay'], bandclay: ['bandclay', 'bandclay'], packedice: ['packedice', 'packedice'],
  gravel: ['gravel', 'stone'], stone: ['stone', 'stone'], saltcrust: ['saltcrust', 'stone'], basalt: ['basalt', 'basalt'], starrock: ['starrock', 'starrock'],
};

// The palette as farland.js sends it: { name: [r, g, b] } (0..255, sRGB); missing ones fall back.
export const farPalette = (avgOf) => Object.fromEntries(FAR_BLOCKS.map((n) => {
  const side = n.endsWith('_side'), b = BLOCKS[B[side ? n.slice(0, -5) : n]];
  return [n, (b && avgOf(side ? b.side : b.top)) || FALLBACK[n]];
}));

// What a column looks like from far off: its top's colour (sRGB 0..255) and block, whether it's water, how
// cold, and its trees (how many: the chance of a tree on 5 x 5 blocks, and their leaves' colour). G: the land's
// settings (null: land 1).
export function farLook(c, slope, P, G) {
  const kind = c.kind ?? c.biome, d = KINDS[kind] || KINDS[0], land2 = !!G;
  const grass = land2 ? d.grass : ONE, leafT = land2 ? d.leaf : ONE, waterT = land2 ? d.water : ONE;
  const wl = c.wl ?? SEA - 1, h = c.h;
  const pal = (n) => P[n] || FALLBACK[n];
  const out = [0, 0, 0];
  const mixIn = (col, t, tint = ONE) => { for (let i = 0; i < 3; i++) out[i] += (col[i] * tint[i] - out[i]) * t; };
  if (h < wl) {
    // water: deeper is darker; shallow shows the floor
    const depth = wl - h, floor = kind === K.REEF ? [120, 200, 196] : pal('sand');
    for (let i = 0; i < 3; i++) out[i] = WATER[i] * waterT[i];
    mixIn(floor, Math.max(0, 0.45 - depth * 0.07));
    if (depth > 12) for (let i = 0; i < 3; i++) out[i] *= 0.8;
    return { col: out, top: 'water', water: true, cold: 0, trees: 0, leaf: null };
  }
  let top = 'turf', tint = grass;
  switch (kind) {
    case K.DESERT: case K.DUNES: case K.SHORE: case K.REEF: case K.SEA: case K.RIVER: case K.LAKE: case K.OASIS: top = 'sand'; tint = ONE; break;
    case K.BADLANDS: top = slope > 0.4 ? 'bandclay' : 'redsand'; tint = ONE; break;
    case K.SWAMP: case K.MANGROVE: top = 'mud'; tint = ONE; break;
    case K.TUNDRA: case K.SNOWY: top = 'snowturf'; tint = ONE; break;
    case K.SPIKES: top = 'snow'; tint = ONE; break;
    case K.GLACIER: top = 'packedice'; tint = ONE; break;
    case K.HIGH: top = h > SEA + 58 ? 'snow' : 'stone'; tint = ONE; break;
    case K.STONY: top = 'gravel'; tint = ONE; break;
    case K.DEEP: top = 'gravel'; tint = ONE; break;
    case K.SALT: top = 'saltcrust'; tint = ONE; break;
    case K.BASALT: top = 'basalt'; tint = ONE; break;
    case K.VOLCANO: top = 'basalt'; tint = ONE; break;
    case K.CRATER: top = 'starrock'; tint = ONE; break;
    default: break;
  }
  for (let i = 0; i < 3; i++) out[i] = pal(top)[i] * tint[i];
  if (kind === K.HIGH && h <= SEA + 58) mixIn(pal('turf'), 0.4, grass);
  if (kind === K.GLACIER) mixIn(pal('snow'), 0.2);
  if (kind === K.VOLCANO) mixIn(pal('ash'), 0.4);
  if (kind === K.SWAMP || kind === K.MANGROVE) mixIn(pal('turf'), 0.45, grass);
  if (kind === K.GLOAM) mixIn(pal('moss'), 0.4, grass);
  // land 1's highlands go white above the snow line too
  if (!land2 && kind === K.HIGH && h > SEA + 52) { mixIn(pal('snow'), 0.8); top = 'snow'; }
  // steep ground is bare rock
  const grassy = !(top === 'sand' || top === 'redsand' || top === 'bandclay' || top === 'basalt' || top === 'saltcrust' || top === 'starrock');
  if (grassy && slope > 0.75) { const t = Math.min(0.85, (slope - 0.75) * 1.5); mixIn(pal('stone'), t); if (t > 0.5) top = 'stone'; }
  // trees: how many, and their leaves' colour
  const tm = TREE_MIX[kind];
  let trees = 0, leaf = null;
  if (tm) {
    trees = Math.min(0.96, tm[0] * (G ? (G.trees ?? 1) : 1)) * (slope > 1.2 ? 0.4 : 1);
    const ln = LEAF_OF[tm[1](0.5)];
    if (ln && trees > 0.02) { const lt = ln === 'cherryleaves' || ln === 'acacialeaves' ? ONE : leafT; leaf = pal(ln).map((v, i) => v * lt[i]); } else trees = 0;
  }
  const cold = FROZEN.has(kind) || kind === K.GLACIER ? 1 : HOT.has(kind) ? 0 : kind === K.TAIGA || kind === K.HIGH || kind === K.MOOR ? 0.85 : 0.6;
  return { col: out, top, water: false, cold, trees, leaf };
}

// A colour as one number (r, g, b, a), so faces alike compare at once.
const pack = (c, a) => ((Math.max(0, Math.min(255, Math.round(c[0]))) << 24) | (Math.max(0, Math.min(255, Math.round(c[1]))) << 16)
  | (Math.max(0, Math.min(255, Math.round(c[2]))) << 8) | a) >>> 0;

// A growable list of quads: 4 vertices each.
class Quads {
  constructor(s) { this.s = Math.log2(s); this.pos = []; this.nor = []; this.col = []; this.n = 0; this.ymin = Infinity; this.ymax = -Infinity; }
  // corner a, edges u and v (u x v points along the face's normal), axis normal n, colour (packed)
  add(ax, ay, az, ux, uy, uz, vx, vy, vz, nx, ny, nz, c) {
    const P = this.pos;
    P.push(ax, ay, az, ax + ux, ay + uy, az + uz, ax + ux + vx, ay + uy + vy, az + uz + vz, ax + vx, ay + vy, az + vz);
    for (let k = 0; k < 4; k++) { this.nor.push(nx * 127, ny * 127, nz * 127, this.s); this.col.push(c >>> 24, (c >>> 16) & 255, (c >>> 8) & 255, c & 255); }
    const y0 = Math.min(ay, ay + uy + vy), y1 = Math.max(ay, ay + uy + vy);
    if (y0 < this.ymin) this.ymin = y0;
    if (y1 > this.ymax) this.ymax = y1;
    this.n++;
  }
  // an axis-aligned box's faces (mask: +x -x +y -y +z -z), one colour for the top, one for the rest
  box(x0, y0, z0, x1, y1, z1, top, side, mask = 63) {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    if (mask & 1) this.add(x1, y0, z0, 0, dy, 0, 0, 0, dz, 1, 0, 0, side);
    if (mask & 2) this.add(x0, y0, z0, 0, 0, dz, 0, dy, 0, -1, 0, 0, side);
    if (mask & 4) this.add(x0, y1, z0, 0, 0, dz, dx, 0, 0, 0, 1, 0, top);
    if (mask & 8) this.add(x0, y0, z0, dx, 0, 0, 0, 0, dz, 0, -1, 0, side);
    if (mask & 16) this.add(x0, y0, z1, dx, 0, 0, 0, dy, 0, 0, 0, 1, side);
    if (mask & 32) this.add(x0, y0, z0, 0, dy, 0, dx, 0, 0, 0, 0, -1, side);
  }
  out() {
    const idx = new Uint32Array(this.n * 6);
    for (let q = 0; q < this.n; q++) { const v = q * 4, i = q * 6; idx[i] = v; idx[i + 1] = v + 1; idx[i + 2] = v + 2; idx[i + 3] = v; idx[i + 4] = v + 2; idx[i + 5] = v + 3; }
    return { pos: new Float32Array(this.pos), nor: new Int8Array(this.nor), col: new Uint8Array(this.col), idx, quads: this.n };
  }
}

// The tile of `size` blocks with its corner at (x0, z0).
export function sampleTile(seed, gen, x0, z0, size, palette = {}, known = null, edge = false) {
  if (gen !== undefined) setGen(seed, gen);
  const G = genOf(seed), s = farCell(size), N = size / s, M = N + 2, half = s >> 1;
  const pal = (n) => palette[n] || FALLBACK[n];
  // every big block, and a ring round the tile (its neighbours' walls and our edge walls need them)
  const cols = new Array(M * M), hs = new Float32Array(M * M);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const c = column(seed, x0 + (i - 1) * s + half, z0 + (j - 1) * s + half, G);
    cols[i + j * M] = c;
    hs[i + j * M] = Math.max(c.h, c.wl ?? SEA - 1);
  }
  const top = new Float32Array(M * M), topC = new Uint32Array(M * M), bands = new Array(M * M), sig = new Int32Array(M * M);
  const sigs = new Map(), trees = [];
  const tops = new Float32Array(N * N), ground = new Int16Array(N * N);
  const q8 = (v) => Math.floor(v / 8) * 8;
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const k = i + j * M, c = cols[k];
    const dx = hs[Math.min(i + 1, M - 1) + j * M] - hs[Math.max(i - 1, 0) + j * M], dz = hs[i + Math.min(j + 1, M - 1) * M] - hs[i + Math.max(j - 1, 0) * M];
    const look = farLook(c, Math.hypot(dx, dz) / (2 * s), palette, G);
    const wl = c.wl ?? SEA - 1, cold = Math.round(look.cold * 200);
    const wx = x0 + (i - 1) * s + half, wz = z0 + (j - 1) * s + half;
    const kh = known && known.get(q8(wx) + ',' + q8(wz));
    let T, b, water = look.water;
    if (kh != null && (!water || kh + 1 > wl + 1)) water = false;
    if (water) {
      T = wl + WATER_TOP;
      const wc = pack(look.col, 255);
      topC[k] = wc; b = [[Infinity, wc]];
    } else {
      T = Math.max(Math.round((c.h + 1) / s) * s, wl + 1);
      if (kh != null) T = Math.max(Math.round((kh + 1) / s) * s, wl + 1);
      const [side, deep] = SIDES[look.top] || SIDES.turf;
      topC[k] = pack(look.col, cold);
      b = [[Math.max(s, 4), pack(pal(side), cold)], [Infinity, pack(pal(deep), cold)]];
      // trees: leaves on trunks next to you (boxes; then pillars of a leaf block on a log), a layer of leaf
      // blocks over thick forest further out, and the leaves' colour over the ground where they're few
      const cx = Math.floor(wx / s), cz = Math.floor(wz / s), roll = hash2(seed + 7031, cx, cz);
      if (look.trees > 0 && kh == null && T >= SEA) {
        const leaf = pack(look.leaf, cold), log = pack(pal('ashlog_side'), cold), on = (g) => ((cx % g) + g) % g === 0 && ((cz % g) + g) % g === 0;
        if (s === 2) {
          if (i >= 1 && j >= 1 && i <= N && j <= N && on(3) && roll < look.trees * 36 / 25) trees.push([i - 1, j - 1, T, leaf, log]);
        } else if (s === 4) {
          if (on(2) && roll < look.trees * 64 / 25) { topC[k] = leaf; b = [[4, leaf], [4, log], ...b]; T += 8; }
        } else if (look.trees >= 0.3) { topC[k] = leaf; b = [[8, leaf], ...b]; T += 8; }
        else topC[k] = pack(look.col.map((v, q) => v + (look.leaf[q] - v) * look.trees * 1.5), cold);
      }
    }
    top[k] = T; bands[k] = b;
    const key = b.map((x) => x[0] + ':' + x[1]).join();
    let id = sigs.get(key);
    if (id == null) sigs.set(key, (id = sigs.size));
    sig[k] = id;
    if (i >= 1 && j >= 1 && i <= N && j <= N) { tops[(i - 1) + (j - 1) * N] = T; ground[(i - 1) + (j - 1) * N] = hs[k]; }
  }

  const Q = new Quads(s), skirt = farSkirt(s);
  // tops: rectangles of big blocks at one height and colour
  const done = new Uint8Array(M * M);
  for (let j = 1; j <= N; j++) for (let i = 1; i <= N; i++) {
    const k = i + j * M;
    if (done[k]) continue;
    const T = top[k], C = topC[k], same = (q) => !done[q] && top[q] === T && topC[q] === C;
    let w = 1;
    while (i + w <= N && same(k + w)) w++;
    let h = 1;
    grow: while (j + h <= N) { for (let a = 0; a < w; a++) if (!same(k + a + h * M)) break grow; h++; }
    for (let b2 = 0; b2 < h; b2++) for (let a = 0; a < w; a++) done[k + a + b2 * M] = 1;
    Q.add((i - 1) * s, T, (j - 1) * s, 0, 0, h * s, w * s, 0, 0, 0, 1, 0, C);
  }
  // walls: where a big block stands over its neighbour (and, along the tile's edge and the chunk lines near
  // you, hanging further down: what's beyond may be drawn lower), joined along the edge, in bands of colour
  const wall = (k, plane, a0, a1, bottom, axis, sgn) => {
    let y = top[k];
    for (const [th, c] of bands[k]) {
      const y0 = Math.max(bottom, y - th);
      if (y0 < y) {
        const dy = y - y0, len = a1 - a0;
        if (axis === 0) { if (sgn > 0) Q.add(plane, y0, a0, 0, dy, 0, 0, 0, len, 1, 0, 0, c); else Q.add(plane, y0, a0, 0, 0, len, 0, dy, 0, -1, 0, 0, c); } else if (sgn > 0) Q.add(a0, y0, plane, len, 0, 0, 0, dy, 0, 0, 0, 1, c);
        else Q.add(a0, y0, plane, 0, dy, 0, len, 0, 0, 0, 0, -1, c);
      }
      y = y0;
      if (y <= bottom) break;
    }
  };
  for (const [axis, sgn] of [[0, 1], [0, -1], [1, 1], [1, -1]]) {
    for (let line = 1; line <= N; line++) {
      // the plane, tile-local and in the world
      const plane = (sgn > 0 ? line : line - 1) * s, world = (axis === 0 ? x0 : z0) + plane;
      const forced = (sgn > 0 ? line === N : line === 1) || (edge && world % CHUNK === 0);
      let run = null;
      const flush = () => { if (run) wall(run.k, plane, run.a0, run.a1, run.bottom, axis, sgn); run = null; };
      for (let along = 1; along <= N; along++) {
        const k = axis === 0 ? line + along * M : along + line * M, nb = axis === 0 ? k + sgn : k + sgn * M;
        const T = top[k], U = top[nb], bottom = forced ? Math.min(T, U) - skirt : U;
        if (bottom >= T) { flush(); continue; }
        const a0 = (along - 1) * s;
        if (run && run.T === T && run.bottom === bottom && run.sig === sig[k] && run.a1 === a0) { run.a1 += s; continue; }
        flush();
        run = { k, T, bottom, sig: sig[k], a0, a1: a0 + s };
      }
      flush();
    }
  }
  // the trees next to you: a trunk and a block of leaves
  for (const [i, j, T, leaf, log] of trees) {
    const x = i * s, z = j * s;
    Q.box(x, T, z, x + s, T + 4, z + s, log, log, 1 | 2 | 16 | 32);
    Q.box(x - s, T + 4, z - s, x + 2 * s, T + 8, z + 2 * s, leaf, leaf);
  }
  const o = Q.out();
  return { ...o, s, n: N, tops, ground, ymin: Q.ymin, ymax: Q.ymax };
}

// The tiles to draw round (px, pz) out to `dist`: a quadtree, finer near you (`size` 64 at the finest, its
// big blocks 2 across), coarser further out. Returns [{ key, x0, z0, size }].
export const FAR_MIN = 64;
export function farTiles(px, pz, dist, split = 0.8) {
  const root = 2048, out = [];
  const visit = (x0, z0, size) => {
    const dx = Math.max(x0 - px, 0, px - (x0 + size)), dz = Math.max(z0 - pz, 0, pz - (z0 + size));
    const d = Math.hypot(dx, dz);
    if (d > dist) return;
    if (size > FAR_MIN && d < size * split) {
      const h = size / 2;
      visit(x0, z0, h); visit(x0 + h, z0, h); visit(x0, z0 + h, h); visit(x0 + h, z0 + h, h);
    } else out.push({ key: `${x0},${z0},${size}`, x0, z0, size });
  };
  const r0x = Math.floor((px - dist) / root), r1x = Math.floor((px + dist) / root), r0z = Math.floor((pz - dist) / root), r1z = Math.floor((pz + dist) / root);
  for (let rz = r0z; rz <= r1z; rz++) for (let rx = r0x; rx <= r1x; rx++) visit(rx * root, rz * root, root);
  return out;
}

// Tiles are drawn in batches, one mesh each: every small tile in a 512-block square together, a big tile alone.
export const FAR_BATCH = 512;
export const farBatchOf = (t) => (t.size < FAR_BATCH ? `${Math.floor(t.x0 / FAR_BATCH) * FAR_BATCH},${Math.floor(t.z0 / FAR_BATCH) * FAR_BATCH},${FAR_BATCH}` : t.key);
// Several tiles' meshes as one, placed from (bx, bz).
export function joinTiles(list, bx, bz) {
  let nv = 0, ni = 0, ymin = Infinity, ymax = -Infinity, quads = 0;
  for (const { m } of list) { nv += m.pos.length / 3; ni += m.idx.length; ymin = Math.min(ymin, m.ymin); ymax = Math.max(ymax, m.ymax); quads += m.quads; }
  const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), col = new Uint8Array(nv * 4), idx = new Uint32Array(ni);
  let v = 0, i = 0;
  for (const { m, x0, z0 } of list) {
    const ox = x0 - bx, oz = z0 - bz, n = m.pos.length / 3;
    for (let a = 0; a < n; a++) { pos[(v + a) * 3] = m.pos[a * 3] + ox; pos[(v + a) * 3 + 1] = m.pos[a * 3 + 1]; pos[(v + a) * 3 + 2] = m.pos[a * 3 + 2] + oz; }
    nor.set(m.nor, v * 4); col.set(m.col, v * 4);
    for (let a = 0; a < m.idx.length; a++) idx[i + a] = m.idx[a] + v;
    v += n; i += m.idx.length;
  }
  return { pos, nor, col, idx, quads, ymin: isFinite(ymin) ? ymin : 0, ymax: isFinite(ymax) ? ymax : 0 };
}
export const farChunkOf = (x) => Math.floor(x / CHUNK);
