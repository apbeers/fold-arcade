// Distant land, sampled and built as big blocks (pure; runs in the far-land worker, farworker.js, and in Node
// for the tests). A tile of the land far beyond the loaded chunks becomes 32 x 32 big blocks (2 blocks across
// next to the loaded land, then 4, 8, 16, 32 and 64 for the farthest: farCell), each the world's own column()
// at its middle (its land version and settings, read only: nothing here changes what generates), its height
// stepped like the near land (by its size, up to 8: farStep), never sloped. A big block's top is the colour of
// what lies there (turf with the land's grass tint, sand, snow, stone...), its sides the dirt and stone under
// it; water is flat at the water's level; forests are leaf blocks on trunks (boxes, next to you) or a layer
// of leaf blocks (further out). Faces alike side by side are joined (greedy), only steps get walls, and walls
// hang down where what's beyond may be drawn lower: a side meeting another size of tile and, near you, every
// chunk line (where farland.js stops drawing for the real chunks), so no crack shows. Walls facing away from
// you are left out. farPlan says which tiles to draw and how they're batched; farland.js draws them.
//
// sampleTile(seed, gen, x0, z0, size, palette, known, flags) -> { pos, col, quads, s, v, n, tops, ground, ymin, ymax }
//   pos Int16 x y z w per vertex, 4 a quad (in eighths of a block, x and z tile-local; w: the face, 0..5 for
//   +x -x +y -y +z -z, plus 8 x log2 of the big block size, for the shader), col Uint8 rgba (sRGB; a: 255 water,
//   else how cold it is, for winter snow, 0..200); two triangles a quad (farIndex). tops: each big block's top
//   y (n x n), ground: the real top block (ground or water) under its middle. known: Map "x,z" -> top y (x, z
//   multiples of 8), real heights of chunks a player changed, used for the big blocks they fall in. flags:
//   FAR_EDGE (sides meeting another size of tile), FAR_CHUNKS (may meet the loaded chunks), FAR_HIDE (sides
//   facing away from you).

import { CHUNK, SEA, B, BLOCKS } from './defs.js';
import { column, setGen, genOf, TREE_MIX, FROZEN } from './gen.js';
import { hash2 } from './noise.js';
import { K, KINDS } from './land2.js';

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
  // steep ground is bare rock (mixed in quarters, so tops alike join)
  const grassy = !(top === 'sand' || top === 'redsand' || top === 'bandclay' || top === 'basalt' || top === 'saltcrust' || top === 'starrock');
  if (grassy && slope > 0.75) { const t = Math.min(0.75, Math.round((slope - 0.75) * 6) / 4); mixIn(pal('stone'), t); if (t > 0.5) top = 'stone'; }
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

// A colour as one number (r, g, b, a), a little rounded so faces nearly alike join.
const q4 = (v) => Math.max(0, Math.min(255, Math.round(v / 4) * 4));
const pack = (c, a) => ((q4(c[0]) << 24) | (q4(c[1]) << 16) | (q4(c[2]) << 8) | a) >>> 0;

// Faces as they are stored: 0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z (a vertex's w: face + 8 * log2 of the big block size).
export const FAR_FACES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
export const FAR_UNIT = 8;                                // positions are stored in eighths of a block (Int16)

// A growable list of quads: 4 vertices each, positions Int16 x y z w (in eighths; w the face and size), colours rgba.
class Quads {
  constructor(s) { this.w = 8 * Math.log2(s); this.p = new Int16Array(1024 * 16); this.c = new Uint32Array(1024 * 4); this.n = 0; this.ymin = Infinity; this.ymax = -Infinity; }
  // corner a, edges u and v (u x v points along the face's normal), face f, colour (packed)
  add(ax, ay, az, ux, uy, uz, vx, vy, vz, f, c) {
    if ((this.n + 1) * 16 > this.p.length) {
      const p = new Int16Array(this.p.length * 2); p.set(this.p); this.p = p;
      const cc = new Uint32Array(this.c.length * 2); cc.set(this.c); this.c = cc;
    }
    const P = this.p, o = this.n * 16, w = this.w + f, U = FAR_UNIT;
    P[o] = ax * U; P[o + 1] = ay * U; P[o + 2] = az * U; P[o + 3] = w;
    P[o + 4] = (ax + ux) * U; P[o + 5] = (ay + uy) * U; P[o + 6] = (az + uz) * U; P[o + 7] = w;
    P[o + 8] = (ax + ux + vx) * U; P[o + 9] = (ay + uy + vy) * U; P[o + 10] = (az + uz + vz) * U; P[o + 11] = w;
    P[o + 12] = (ax + vx) * U; P[o + 13] = (ay + vy) * U; P[o + 14] = (az + vz) * U; P[o + 15] = w;
    const C = this.c, oc = this.n * 4, be = ((c >>> 24) | ((c >>> 8) & 0xff00) | ((c << 8) & 0xff0000) | ((c & 255) << 24)) >>> 0;   // rgba bytes
    C[oc] = C[oc + 1] = C[oc + 2] = C[oc + 3] = be;
    const y0 = Math.min(ay, ay + uy + vy), y1 = Math.max(ay, ay + uy + vy);
    if (y0 < this.ymin) this.ymin = y0;
    if (y1 > this.ymax) this.ymax = y1;
    this.n++;
  }
  // an axis-aligned box's faces (mask: +x -x +y -y +z -z), all one colour
  box(x0, y0, z0, x1, y1, z1, c, mask = 63) {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    if (mask & 1) this.add(x1, y0, z0, 0, dy, 0, 0, 0, dz, 0, c);
    if (mask & 2) this.add(x0, y0, z0, 0, 0, dz, 0, dy, 0, 1, c);
    if (mask & 4) this.add(x0, y1, z0, 0, 0, dz, dx, 0, 0, 2, c);
    if (mask & 8) this.add(x0, y0, z0, dx, 0, 0, 0, 0, dz, 3, c);
    if (mask & 16) this.add(x0, y0, z1, dx, 0, 0, 0, dy, 0, 4, c);
    if (mask & 32) this.add(x0, y0, z0, 0, dy, 0, dx, 0, 0, 5, c);
  }
  out() { return { pos: this.p.slice(0, this.n * 16), col: new Uint8Array(this.c.buffer.slice(0, this.n * 16)), quads: this.n }; }
}

// The big blocks: `size` / 32 blocks across (a tile is always 32 x 32 of them: 2 next to you, then 4, 8, 16, 32
// and 64 for the farthest). Heights step by the big block's size up to 8 blocks (cubes close by; further out,
// wide columns that still step in 8s, so far mountains keep their shape).
export const FAR_CELLS = 32;
export const farCell = (size) => Math.max(2, size / FAR_CELLS);
export const farStep = (s) => Math.min(s, 8);
export const farSkirt = (s) => 4 * s + 16;
// sampleTile's flags: the tile's sides that meet a tile of another size (+x, -x, +z, -z: walls hang down
// there), and FAR_CHUNKS: the tile may meet the loaded chunks (walls hang down along every chunk line).
export const FAR_EDGE = [1, 2, 4, 8];
export const FAR_CHUNKS = 16;
// and the sides that face away from you (+x, -x, +z, -z): their walls are left out, as you can't see them from
// where you are (farland.js builds the tile again before you could)
export const FAR_HIDE = [32, 64, 128, 256];
export const FAR_HIDE_MARGIN = 64;
export function farHidden(t, px, pz, margin = FAR_HIDE_MARGIN) {
  return (t.x0 > px + margin ? 32 : 0) | (t.x0 + t.size < px - margin ? 64 : 0) | (t.z0 > pz + margin ? 128 : 0) | (t.z0 + t.size < pz - margin ? 256 : 0);
}

// The tile of `size` blocks with its corner at (x0, z0).
export function sampleTile(seed, gen, x0, z0, size, palette = {}, known = null, flags = 0) {
  if (gen !== undefined) setGen(seed, gen);
  const G = genOf(seed), s = farCell(size), vs = farStep(s), N = size / s, M = N + 2, half = s / 2, MM = M * M;
  const pal = (n) => palette[n] || FALLBACK[n];
  const hasKnown = !!(known && known.size);
  // every big block, and a ring round the tile (the walls between them need their neighbours)
  const cols = new Array(MM), hs = new Float32Array(MM);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const c = column(seed, x0 + (i - 1) * s + half, z0 + (j - 1) * s + half, G);
    cols[i + j * M] = c;
    hs[i + j * M] = Math.max(c.h, c.wl ?? SEA - 1);
  }
  // each big block's top and colour, and the bands of colour down its sides (up to 4: thickness, colour)
  const top = new Float32Array(MM), topC = new Uint32Array(MM), bandT = new Float32Array(MM * 4), bandC = new Uint32Array(MM * 4), bandN = new Uint8Array(MM);
  const trees = [], tops = new Float32Array(N * N), ground = new Int16Array(N * N);
  const band = (k, th, c) => { const b = k * 4 + bandN[k]++; bandT[b] = th; bandC[b] = c; };
  const q8 = (v) => Math.floor(v / 8) * 8;
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const k = i + j * M, c = cols[k];
    const dx = hs[Math.min(i + 1, M - 1) + j * M] - hs[Math.max(i - 1, 0) + j * M], dz = hs[i + Math.min(j + 1, M - 1) * M] - hs[i + Math.max(j - 1, 0) * M];
    const look = farLook(c, Math.hypot(dx, dz) / (2 * s), palette, G);
    const wl = c.wl ?? SEA - 1, cold = Math.round(look.cold * 200);
    const wx = x0 + (i - 1) * s + half, wz = z0 + (j - 1) * s + half;
    const kh = hasKnown ? known.get(q8(wx) + ',' + q8(wz)) : undefined;
    let T, water = look.water;
    if (kh != null && kh + 1 > wl + 1) water = false;
    if (water) {
      T = wl + WATER_TOP;
      topC[k] = pack(look.col, 255);
      band(k, Infinity, topC[k]);
    } else {
      T = Math.max(Math.round(((kh ?? c.h) + 1) / vs) * vs, wl + 1);
      const [side, deep] = SIDES[look.top] || SIDES.turf;
      topC[k] = pack(look.col, cold);
      // trees: leaves on trunks next to you (boxes), a layer of leaf blocks over thick forest further out,
      // and the leaves' colour over the ground where they're few
      if (look.trees > 0 && kh == null && T >= SEA) {
        const cx = Math.floor(wx / s), cz = Math.floor(wz / s), leaf = pack(look.leaf, cold);
        if (s === 2) {
          const on = ((cx % 3) + 3) % 3 === 0 && ((cz % 3) + 3) % 3 === 0;
          if (on && i >= 1 && j >= 1 && i <= N && j <= N && hash2(seed + 7031, cx, cz) < look.trees * 36 / 25) trees.push(i - 1, j - 1, T, leaf, pack(pal('ashlog_side'), cold));
          if (look.trees < 0.3) topC[k] = pack(look.col.map((v, q) => v + (look.leaf[q] - v) * look.trees), cold);
        } else if (look.trees >= 0.3) { topC[k] = leaf; band(k, 8, leaf); T += 8; }
        else topC[k] = pack(look.col.map((v, q) => v + (look.leaf[q] - v) * look.trees * 1.5), cold);
      }
      if (s >= 8) band(k, Infinity, pack(pal(side).map((v, q) => (v + pal(deep)[q]) / 2), cold));   // far off: one colour down the side
      else { band(k, Math.max(vs, 4), pack(pal(side), cold)); band(k, Infinity, pack(pal(deep), cold)); }
    }
    top[k] = T;
    if (i >= 1 && j >= 1 && i <= N && j <= N) { tops[(i - 1) + (j - 1) * N] = T; ground[(i - 1) + (j - 1) * N] = hs[k]; }
  }

  const Q = new Quads(s), skirt = farSkirt(s);
  // tops: rectangles of big blocks at one height and colour (greedy)
  const done = new Uint8Array(MM);
  for (let j = 1; j <= N; j++) for (let i = 1; i <= N; i++) {
    const k = i + j * M;
    if (done[k]) continue;
    const T = top[k], C = topC[k];
    let w = 1;
    while (i + w <= N && !done[k + w] && top[k + w] === T && topC[k + w] === C) w++;
    let h = 1;
    grow: while (j + h <= N) { for (let a = 0; a < w; a++) { const q = k + a + h * M; if (done[q] || top[q] !== T || topC[q] !== C) break grow; } h++; }
    for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) done[k + a + b * M] = 1;
    Q.add((i - 1) * s, T, (j - 1) * s, 0, 0, h * s, w * s, 0, 0, 2, C);
  }
  // walls: where a big block stands over its neighbour, in bands of colour (and, along a side that meets
  // another size of tile and the chunk lines near you, hanging further down: what's beyond may be drawn lower).
  // A band joins the same band of the blocks beside it along the line.
  const open = [], next = [];
  const emit = (r, plane, axis, sgn) => {
    const dy = r.y1 - r.y0, len = r.a1 - r.a0;
    if (axis === 0) { if (sgn > 0) Q.add(plane, r.y0, r.a0, 0, dy, 0, 0, 0, len, 0, r.c); else Q.add(plane, r.y0, r.a0, 0, 0, len, 0, dy, 0, 1, r.c); } else if (sgn > 0) Q.add(r.a0, r.y0, plane, len, 0, 0, 0, dy, 0, 4, r.c);
    else Q.add(r.a0, r.y0, plane, 0, dy, 0, len, 0, 0, 5, r.c);
  };
  const DIRS = [[0, 1, 0], [0, -1, 1], [1, 1, 2], [1, -1, 3]];
  for (const [axis, sgn, side] of DIRS) {
    if (flags & FAR_HIDE[side]) continue;
    for (let line = 1; line <= N; line++) {
      const plane = (sgn > 0 ? line : line - 1) * s, world = (axis === 0 ? x0 : z0) + plane;
      const forced = ((sgn > 0 ? line === N : line === 1) && (flags & FAR_EDGE[side])) || ((flags & FAR_CHUNKS) && world % CHUNK === 0);
      open.length = 0;
      for (let along = 1; along <= N; along++) {
        const k = axis === 0 ? line + along * M : along + line * M, nb = axis === 0 ? k + sgn : k + sgn * M;
        const T = top[k], U = top[nb], bottom = forced ? Math.floor((Math.min(T, U) - skirt) / vs) * vs : U, a0 = (along - 1) * s;
        next.length = 0;
        if (bottom < T) {
          let y = T;
          for (let b = 0; b < bandN[k]; b++) {
            const y0 = Math.max(bottom, y - bandT[k * 4 + b]), c = bandC[k * 4 + b];
            if (y0 < y) {
              let r = null;
              for (let o = 0; o < open.length; o++) { const q = open[o]; if (q && q.y0 === y0 && q.y1 === y && q.c === c) { r = q; open[o] = null; break; } }
              if (r) r.a1 = a0 + s; else r = { y0, y1: y, c, a0, a1: a0 + s };
              next.push(r);
            }
            y = y0;
            if (y <= bottom) break;
          }
        }
        for (const q of open) if (q) emit(q, plane, axis, sgn);
        open.length = 0; open.push(...next);
      }
      for (const q of open) if (q) emit(q, plane, axis, sgn);
    }
  }
  // a floor under the whole tile, the colour of its lowest top: where faces meet, the screen can leave a pixel
  // open now and then; through it you see this, not the sky
  let low = 1 + M;
  for (let j = 1; j <= N; j++) for (let i = 1; i <= N; i++) if (top[i + j * M] < top[low]) low = i + j * M;
  Q.add(0, Math.floor((top[low] - 1) / vs) * vs, 0, 0, 0, size, size, 0, 0, 2, topC[low]);
  // the trees next to you: a trunk and a block of leaves (less the sides that face away from you)
  const sides = 63 & ~((flags & FAR_HIDE[0] ? 1 : 0) | (flags & FAR_HIDE[1] ? 2 : 0) | (flags & FAR_HIDE[2] ? 16 : 0) | (flags & FAR_HIDE[3] ? 32 : 0));
  for (let t = 0; t < trees.length; t += 5) {
    const x = trees[t] * s, z = trees[t + 1] * s, T = trees[t + 2], leaf = trees[t + 3], log = trees[t + 4];
    Q.box(x, T, z, x + s, T + 4, z + s, log, (1 | 2 | 16 | 32) & sides);
    Q.box(x - s, T + 4, z - s, x + 2 * s, T + 8, z + 2 * s, leaf, 63 & sides);
  }
  return { ...Q.out(), s, v: vs, n: N, tops, ground, ymin: isFinite(Q.ymin) ? Q.ymin : 0, ymax: isFinite(Q.ymax) ? Q.ymax : 0 };
}

// The tiles to draw round (px, pz) out to `dist`: a quadtree, finer near you (`size` 64 at the finest, its
// big blocks 2 across), coarser further out, each big block about as big on the screen. A tile under the
// loaded chunks (`view` blocks round you) is only seen from where they end, and one wholly under them not at all. Returns [{ key, x0, z0, size }].
export const FAR_MIN = 64;
export const FAR_SPLIT = 1;
export const FAR_FIRST = 0.7;   // the smallest big blocks only this close (x 128)
export function farTiles(px, pz, dist, split = FAR_SPLIT, view = 0) {
  const root = 2048, out = [];
  const visit = (x0, z0, size) => {
    const dx = Math.max(x0 - px, 0, px - (x0 + size)), dz = Math.max(z0 - pz, 0, pz - (z0 + size));
    const d = Math.hypot(dx, dz);
    if (d > dist) return;
    if (size > FAR_MIN && Math.max(d, view - 16) < size * (size === 2 * FAR_MIN ? FAR_FIRST : 1) * split) {
      const h = size / 2;
      visit(x0, z0, h); visit(x0 + h, z0, h); visit(x0, z0 + h, h); visit(x0 + h, z0 + h, h);
    } else if (Math.hypot(Math.max(px - x0, x0 + size - px), Math.max(pz - z0, z0 + size - pz)) > view - 40) out.push({ key: `${x0},${z0},${size}`, x0, z0, size });   // (one wholly under the loaded chunks isn't needed)
  };
  const r0x = Math.floor((px - dist) / root), r1x = Math.floor((px + dist) / root), r0z = Math.floor((pz - dist) / root), r1z = Math.floor((pz + dist) / root);
  for (let rz = r0z; rz <= r1z; rz++) for (let rx = r0x; rx <= r1x; rx++) visit(rx * root, rz * root, root);
  return out;
}

// Each tile's sides that meet a tile of another size (FAR_EDGE bits; a side with nothing beyond is left open).
export function farEdges(tiles) {
  const have = new Set(tiles.map((t) => t.key));
  const at = (x, z) => { for (let size = FAR_MIN; size <= 2048; size *= 2) { const k = `${Math.floor(x / size) * size},${Math.floor(z / size) * size},${size}`; if (have.has(k)) return size; } return 0; };
  for (const t of tiles) {
    let f = 0;
    for (let side = 0; side < 4; side++) {
      for (let a = FAR_MIN / 2; a < t.size; a += FAR_MIN) {
        const x = side === 0 ? t.x0 + t.size + 1 : side === 1 ? t.x0 - 1 : t.x0 + a, z = side === 2 ? t.z0 + t.size + 1 : side === 3 ? t.z0 - 1 : t.z0 + a;
        const n = at(x, z);
        if (n && n !== t.size) { f |= FAR_EDGE[side]; break; }
      }
    }
    t.flags = f;
  }
  return tiles;
}

// Tiles are drawn in batches, one mesh each: every tile under 512 blocks in a 512-block square together,
// tiles of 512 and 1024 in a 2048-block square, a 2048 tile alone.
export const farBatchSize = (size) => (size < 512 ? 512 : 2048);
export function farBatchOf(t) {
  const b = farBatchSize(t.size), bx = Math.floor(t.x0 / b) * b, bz = Math.floor(t.z0 / b) * b;
  return { key: `${bx},${bz},${b}`, bx, bz, size: b };
}
// What farland.js draws round (px, pz) out to `dist`, with the loaded chunks reaching `view` blocks: the tiles
// (with their flags: the sides that meet another size of tile, the sides that face away from you, and whether
// they may meet the loaded chunks), in batches [{ key, bx, bz, size, sig, tiles: [{ x0, z0, size, flags }] }].
// sig names what's in a batch (a batch is built again when it changes).
export function farPlan(px, pz, dist, view) {
  const tiles = farEdges(farTiles(px, pz, dist, FAR_SPLIT, view));
  const out = new Map();
  for (const t of tiles) {
    const near = Math.hypot(Math.max(t.x0 - px, 0, px - t.x0 - t.size), Math.max(t.z0 - pz, 0, pz - t.z0 - t.size)) < view + 32 && farCell(t.size) <= 8;
    const flags = t.flags | farHidden(t, px, pz) | (near ? FAR_CHUNKS : 0), b = farBatchOf(t);
    if (!out.has(b.key)) out.set(b.key, { ...b, sig: '', tiles: [] });
    out.get(b.key).tiles.push({ x0: t.x0, z0: t.z0, size: t.size, flags });
  }
  for (const b of out.values()) b.sig = b.tiles.map((t) => `${t.x0},${t.z0},${t.size},${t.flags}`).sort().join(';');
  return [...out.values()];
}
// Several tiles' meshes as one, placed from (bx, bz): list [{ m, x0, z0 }] (m: sampleTile's result).
export function joinTiles(list, bx, bz) {
  let quads = 0, ymin = Infinity, ymax = -Infinity;
  for (const { m } of list) { quads += m.quads; if (m.quads) { ymin = Math.min(ymin, m.ymin); ymax = Math.max(ymax, m.ymax); } }
  const pos = new Int16Array(quads * 16), col = new Uint8Array(quads * 16);
  let o = 0;
  for (const { m, x0, z0 } of list) {
    const ox = (x0 - bx) * FAR_UNIT, oz = (z0 - bz) * FAR_UNIT, P = m.pos, n = m.quads * 16;
    pos.set(P, o); col.set(m.col, o);
    for (let a = 0; a < n; a += 4) { pos[o + a] += ox; pos[o + a + 2] += oz; }
    o += n;
  }
  return { pos, col, quads, ymin: isFinite(ymin) ? ymin : 0, ymax: isFinite(ymax) ? ymax : 0 };
}
// Two triangles a quad, for up to n quads (shared by every batch's mesh).
export function farIndex(n) {
  const idx = new Uint32Array(n * 6);
  for (let q = 0; q < n; q++) { const v = q * 4, i = q * 6; idx[i] = v; idx[i + 1] = v + 1; idx[i + 2] = v + 2; idx[i + 3] = v; idx[i + 4] = v + 2; idx[i + 5] = v + 3; }
  return idx;
}
export const farChunkOf = (x) => Math.floor(x / CHUNK);
