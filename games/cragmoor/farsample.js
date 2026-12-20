// Distant land, sampled (pure; runs in the far-land worker, farworker.js, and in Node for the tests).
// A tile of the land far beyond the loaded chunks as a small height field: every `step` blocks, the
// world's own column() (its land version and settings, read only: nothing here changes what generates),
// coloured by what grows and lies there (the top block's colour, the land's grass, leaf and water tints,
// trees as their leaves' colour and a canopy a few blocks up), with snow on the peaks. farland.js draws it.
//
// sampleTile(seed, gen, x0, z0, step, palette, known) -> { pos, nor, col, ymin, ymax }
//   (FAR_N + 1)^2 grid vertices then the skirt's (FAR_PERIM, under the edge, hiding cracks between tiles
//   of different detail); pos Float32 xyz (tile-local x, z), nor Int8 xyz, col Uint8 rgba (sRGB; a: 255
//   water, else how cold it is, for winter snow, 0..200). known: Map "x,z" -> top y, real heights of
//   chunks a player changed, used where a sample lands on one. ground: each grid vertex's top block y.

import { CHUNK, SEA, B, BLOCKS } from './defs.js';
import { column, setGen, genOf, TREE_MIX, FROZEN } from './gen.js';
import { K, KINDS } from './land2.js';

export const FAR_N = 32;                                 // cells along a tile's edge
export const FAR_VERTS = (FAR_N + 1) ** 2;
export const FAR_PERIM = FAR_N * 4;
export const FAR_SINK = 0.6;                             // sits a little under the real ground, never above it,
export const farSink = (step) => FAR_SINK + step * 0.12;   // and further under where it's coarser (and further off)

// The blocks whose colours the far land uses (farland.js fills them from the texture pack's averages).
export const FAR_BLOCKS = ['turf', 'sand', 'snow', 'snowturf', 'stone', 'gravel', 'redsand', 'bandclay', 'mud', 'moss', 'packedice',
  'clay', 'saltcrust', 'basalt', 'ash', 'obsidian', 'starrock', 'dirt', 'ashleaves', 'pineleaves', 'birchleaves', 'darkleaves',
  'acacialeaves', 'cherryleaves', 'mangroveleaves'];
const FALLBACK = {
  turf: [92, 140, 62], sand: [214, 200, 148], snow: [236, 240, 246], snowturf: [226, 232, 238], stone: [124, 124, 124], gravel: [128, 122, 118],
  redsand: [190, 104, 58], bandclay: [176, 112, 78], mud: [88, 72, 58], moss: [78, 112, 52], packedice: [150, 186, 230], clay: [150, 156, 170],
  saltcrust: [232, 228, 218], basalt: [62, 62, 68], ash: [96, 92, 90], obsidian: [28, 22, 40], starrock: [70, 64, 88], dirt: [122, 88, 60],
  ashleaves: [70, 116, 48], pineleaves: [52, 86, 58], birchleaves: [104, 140, 64], darkleaves: [44, 70, 40], acacialeaves: [110, 128, 48],
  cherryleaves: [230, 160, 200], mangroveleaves: [66, 104, 50],
};
const WATER = [44, 88, 168];
const LEAF_OF = { ash: 'ashleaves', swamp: 'ashleaves', jungle: 'ashleaves', giantjungle: 'ashleaves', shrub: 'ashleaves', pine: 'pineleaves', spruce: 'pineleaves',
  birch: 'birchleaves', dark: 'darkleaves', giantdark: 'darkleaves', toadstool: 'darkleaves', acacia: 'acacialeaves', cherry: 'cherryleaves', mangrove: 'mangroveleaves' };
const HOT = new Set([K.DESERT, K.DUNES, K.SAVANNA, K.BADLANDS, K.JUNGLE, K.REEF, K.MANGROVE, K.SALT, K.VOLCANO, K.BASALT]);
const ONE = [1, 1, 1];

// The palette as farland.js sends it: { name: [r, g, b] } (0..255, sRGB); missing ones fall back.
export const farPalette = (avgOf) => Object.fromEntries(FAR_BLOCKS.map((n) => [n, (B[n] != null && avgOf(BLOCKS[B[n]]?.top)) || FALLBACK[n]]));

// What a column looks like from far off: its colour (sRGB 0..255), how much its trees raise it, whether
// it's water, how cold. G: the land's settings (null: land 1).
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
    return { col: out, canopy: 0, water: true, cold: 0 };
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
  if (!land2 && kind === K.HIGH && h > SEA + 52) mixIn(pal('snow'), 0.8);
  // steep ground is bare rock
  const grassy = !(top === 'sand' || top === 'redsand' || top === 'bandclay' || top === 'basalt' || top === 'saltcrust' || top === 'starrock');
  if (grassy && slope > 0.75) mixIn(pal('stone'), Math.min(0.85, (slope - 0.75) * 1.5));
  // trees: their leaves' colour over the ground, and a canopy a little above it
  const tm = TREE_MIX[kind];
  let canopy = 0;
  if (tm) {
    const trees = G ? (G.trees ?? 1) : 1, cover = Math.min(0.85, tm[0] * trees * (slope > 1.2 ? 0.4 : 1));
    const leaf = LEAF_OF[tm[1](0.5)];
    if (leaf && cover > 0.02) { mixIn(pal(leaf), cover * 0.9, leaf === 'cherryleaves' || leaf === 'acacialeaves' ? ONE : leafT); canopy = cover * 3.5; }
  }
  const cold = FROZEN.has(kind) || kind === K.GLACIER ? 1 : HOT.has(kind) ? 0 : kind === K.TAIGA || kind === K.HIGH || kind === K.MOOR ? 0.85 : 0.6;
  return { col: out, canopy, water: false, cold };
}

// The tile with its corner at (x0, z0), `step` blocks between samples.
export function sampleTile(seed, gen, x0, z0, step, palette = {}, known = null) {
  if (gen !== undefined) setGen(seed, gen);
  const G = genOf(seed), n = FAR_N + 3;
  const cols = new Array(n * n), hs = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = x0 + (i - 1) * step, z = z0 + (j - 1) * step;
    const c = column(seed, x, z, G);
    cols[i + j * n] = c;
    const wl = c.wl ?? SEA - 1;
    hs[i + j * n] = Math.max(c.h, wl);
  }
  const V = FAR_VERTS, total = V + FAR_PERIM;
  const pos = new Float32Array(total * 3), nor = new Int8Array(total * 3), col = new Uint8Array(total * 4);
  const ground = new Int16Array(V);                     // each vertex's top block (ground or water), for the tests
  let ymin = Infinity, ymax = -Infinity;
  for (let j = 0; j <= FAR_N; j++) for (let i = 0; i <= FAR_N; i++) {
    const si = (i + 1) + (j + 1) * n, c = cols[si], v = i + j * (FAR_N + 1);
    const dx = hs[si + 1] - hs[si - 1], dz = hs[si + n] - hs[si - n];
    const slope = Math.hypot(dx, dz) / (2 * step);
    const look = farLook(c, slope, palette, G);
    const wl = c.wl ?? SEA - 1;
    ground[v] = Math.max(c.h, wl);
    let y = look.water ? wl + 0.88 - 0.3 - step * 0.03 : c.h + 1 + look.canopy - farSink(step);
    const kx = x0 + i * step, kz = z0 + j * step;
    const kh = known && known.get(kx + ',' + kz);
    if (kh != null) y = Math.max(kh + 1 - farSink(step), look.water ? y : -Infinity);
    pos[v * 3] = i * step; pos[v * 3 + 1] = y; pos[v * 3 + 2] = j * step;
    const nx = -dx, ny = 2 * step, nz = -dz, l = Math.hypot(nx, ny, nz);
    nor[v * 3] = Math.round(nx / l * 127); nor[v * 3 + 1] = Math.round(ny / l * 127); nor[v * 3 + 2] = Math.round(nz / l * 127);
    for (let k = 0; k < 3; k++) col[v * 4 + k] = Math.max(0, Math.min(255, Math.round(look.col[k])));
    col[v * 4 + 3] = look.water ? 255 : Math.round(look.cold * 200);
    if (y < ymin) ymin = y;
    if (y > ymax) ymax = y;
  }
  // the skirt: each edge vertex again, hanging down
  const drop = Math.max(6, step * 1.5);
  farPerimeter().forEach((v, k) => {
    const s = V + k;
    pos[s * 3] = pos[v * 3]; pos[s * 3 + 1] = pos[v * 3 + 1] - drop; pos[s * 3 + 2] = pos[v * 3 + 2];
    for (let q = 0; q < 3; q++) nor[s * 3 + q] = nor[v * 3 + q];
    for (let q = 0; q < 4; q++) col[s * 4 + q] = col[v * 4 + q];
  });
  return { pos, nor, col, ground, ymin: ymin - drop, ymax };
}

// The edge vertices in order round the tile.
let perim = null;
export function farPerimeter() {
  if (perim) return perim;
  const W = FAR_N + 1, p = [];
  for (let i = 0; i < FAR_N; i++) p.push(i);                       // along z = 0
  for (let j = 0; j < FAR_N; j++) p.push(FAR_N + j * W);           // along x = N
  for (let i = FAR_N; i > 0; i--) p.push(i + FAR_N * W);           // along z = N, back
  for (let j = FAR_N; j > 0; j--) p.push(j * W);                   // along x = 0, back
  return (perim = p);
}

// The triangles every tile shares (grid, then skirt).
export function farIndex() {
  const W = FAR_N + 1, idx = [];
  for (let j = 0; j < FAR_N; j++) for (let i = 0; i < FAR_N; i++) {
    const a = i + j * W, b = a + 1, c = a + W, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const p = farPerimeter();
  for (let k = 0; k < p.length; k++) {
    const a = p[k], b = p[(k + 1) % p.length], sa = FAR_VERTS + k, sb = FAR_VERTS + (k + 1) % p.length;
    idx.push(a, sb, b, a, sa, sb);
  }
  return new Uint16Array(idx);
}

// The tiles to draw round (px, pz) out to `dist`: a quadtree, finer near you (`size` 256 at the finest,
// a sample every 8 blocks), coarser further out. Returns [{ key, x0, z0, size }].
export const FAR_MIN = 256;
export function farTiles(px, pz, dist, split = 1.6) {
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
export const farChunkOf = (x) => Math.floor(x / CHUNK);
