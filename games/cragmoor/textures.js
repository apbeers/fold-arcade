// Cragmoor's art, painted in code: a 256 x 256 atlas of 16 x 16 tiles for blocks and
// items, and an icon sheet (blocks as little 3D cubes) for the inventory. Every tile is
// drawn from a seeded random generator, so it looks the same on every launch.

import { TILES, tile, BLOCKS, ITEMS, TIERS, ARMOR_MATS, ARMOR_SLOTS, COLORS } from './defs.js';
import { rng } from './noise.js';

const T = 16;

// ---------------------------------------------------------------- colour helpers
function hex(c) {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
function shade([r, g, b], k) { return k >= 0 ? [r + (255 - r) * k, g + (255 - g) * k, b + (255 - b) * k] : [r * (1 + k), g * (1 + k), b * (1 + k)]; }
function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

// A 16x16 RGBA tile being painted.
class Tile {
  constructor(seed) { this.d = new Uint8ClampedArray(T * T * 4); this.r = rng(seed); }
  set(x, y, c, a = 255) {
    if (x < 0 || y < 0 || x >= T || y >= T) return;
    const i = (y * T + x) * 4;
    this.d[i] = clamp(c[0]); this.d[i + 1] = clamp(c[1]); this.d[i + 2] = clamp(c[2]); this.d[i + 3] = a;
  }
  get(x, y) { const i = (y * T + x) * 4; return [this.d[i], this.d[i + 1], this.d[i + 2]]; }
  alpha(x, y) { return this.d[(y * T + x) * 4 + 3]; }
  // Fill with a base colour and per-pixel jitter.
  fill(c, jit = 0.08) { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) this.set(x, y, shade(c, (this.r() - 0.5) * jit * 2)); return this; }
  speckle(c, p, jit = 0.1) { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) if (this.r() < p) this.set(x, y, shade(c, (this.r() - 0.5) * jit * 2)); return this; }
  blob(cx, cy, rad, c, jit = 0.1) {
    for (let y = Math.floor(cy - rad); y <= cy + rad; y++) for (let x = Math.floor(cx - rad); x <= cx + rad; x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 <= rad * rad + this.r() * rad) this.set(x, y, shade(c, (this.r() - 0.5) * jit * 2));
    }
    return this;
  }
  rect(x0, y0, w, h, c, jit = 0.05) { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) this.set(x, y, shade(c, (this.r() - 0.5) * jit * 2)); return this; }
  line(pts, c) { for (const [x, y] of pts) this.set(x, y, c); return this; }
  clear() { this.d.fill(0); return this; }
  // Draw a small pixel map: rows of characters, palette maps chars to colours.
  sprite(rows, pal, ox = 0, oy = 0) {
    rows.forEach((row, y) => [...row].forEach((ch, x) => { if (pal[ch]) this.set(ox + x, oy + y, shade(hex(pal[ch]), (this.r() - 0.5) * 0.08)); }));
    return this;
  }
  outline(c) {
    const a = this.d.slice();
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      if (a[(y * T + x) * 4 + 3]) continue;
      const n = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const X = x + dx, Y = y + dy; return X >= 0 && Y >= 0 && X < T && Y < T && a[(Y * T + X) * 4 + 3] > 128; });
      if (n) this.set(x, y, c);
    }
    return this;
  }
}

let seedN = 1;
const P = {};   // tile name -> painter(t: Tile)

// ---------------------------------------------------------------- terrain
const STONE = hex('#8a8f96'), DIRT = hex('#7a5638'), TURF = hex('#5f9e3e'), SAND = hex('#ddc98f');
P.stone = (t) => { t.fill(STONE, 0.07); for (let i = 0; i < 6; i++) { const x = Math.floor(t.r() * 14), y = Math.floor(t.r() * 15); t.set(x, y, shade(STONE, -0.25)); t.set(x + 1, y, shade(STONE, -0.18)); t.set(x, y + 1, shade(STONE, 0.12)); } };
P.dirt = (t) => { t.fill(DIRT, 0.1).speckle(shade(DIRT, -0.3), 0.08).speckle(shade(DIRT, 0.25), 0.05); };
P.turf_top = (t) => { t.fill(TURF, 0.12).speckle(shade(TURF, 0.2), 0.12).speckle(shade(TURF, -0.22), 0.1); };
P.turf_side = (t) => {
  P.dirt(t);
  for (let x = 0; x < T; x++) { const d = 2 + Math.floor(t.r() * 3); for (let y = 0; y < d; y++) t.set(x, y, shade(TURF, (t.r() - 0.5) * 0.25 - y * 0.06)); }
};
P.sand = (t) => { t.fill(SAND, 0.06).speckle(shade(SAND, -0.15), 0.1).speckle(shade(SAND, 0.15), 0.06); };
P.gravel = (t) => { t.fill(hex('#7f7a76'), 0.1); for (let i = 0; i < 14; i++) t.blob(t.r() * 16, t.r() * 16, 1 + t.r(), shade(hex(['#9c958e', '#66615d', '#a89f97'][i % 3]), 0), 0.1); };
P.mantle = (t) => { t.fill(hex('#2c2733'), 0.15).speckle(hex('#4a4054'), 0.15).speckle(hex('#141118'), 0.15); };
P.water = (t) => { t.fill(hex('#2f6fc0'), 0.04); for (let i = 0; i < 5; i++) { const y = Math.floor(t.r() * 16), x = Math.floor(t.r() * 12); for (let k = 0; k < 4; k++) t.set(x + k, y, hex('#5d95dc')); } };
P.sandstone = (t) => { t.fill(hex('#d6bd7e'), 0.05); for (const y of [3, 4, 9, 13]) for (let x = 0; x < T; x++) t.set(x, y, shade(hex('#c4a764'), (t.r() - 0.5) * 0.1)); };
P.sandstone_top = (t) => { t.fill(hex('#dcc38a'), 0.05).speckle(hex('#c9ad6e'), 0.1); };
P.snow = (t) => { t.fill(hex('#eef3f8'), 0.03).speckle(hex('#d5e1ee'), 0.12); };
P.snowturf_side = (t) => { P.dirt(t); for (let x = 0; x < T; x++) { const d = 3 + Math.floor(t.r() * 2); for (let y = 0; y < d; y++) t.set(x, y, shade(hex('#eef3f8'), -(t.r() * 0.06))); } };
P.ice = (t) => { t.fill(hex('#9cc8ef'), 0.04); for (let i = 0; i < 3; i++) { const x = Math.floor(t.r() * 12), y = Math.floor(t.r() * 12); for (let k = 0; k < 4; k++) t.set(x + k, y + k, hex('#d8ecfc')); } };
P.clay = (t) => { t.fill(hex('#9ea4b0'), 0.05).speckle(hex('#8b919c'), 0.1); };
P.magma = (t) => {
  t.fill(hex('#4a1d12'), 0.15);
  for (let i = 0; i < 4; i++) { let x = t.r() * 16, y = t.r() * 16; for (let k = 0; k < 9; k++) { t.set(Math.floor(x), Math.floor(y), hex(k % 3 ? '#ff8a1f' : '#ffd04a')); x += t.r() * 2 - 1; y += t.r() * 2 - 0.6; } }
};

// ---------------------------------------------------------------- wood and plants
function bark(t, c, dark) { t.fill(c, 0.06); for (let x = 0; x < T; x++) if (t.r() < 0.35) for (let y = 0; y < T; y++) if (t.r() < 0.8) t.set(x, y, shade(dark, (t.r() - 0.5) * 0.1)); }
function rings(t, bark, inner, ring) {
  t.fill(inner, 0.04);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
    if (d > 6.5) t.set(x, y, shade(bark, (t.r() - 0.5) * 0.1));
    else if (Math.round(d) % 3 === 0) t.set(x, y, ring);
  }
}
P.ashlog = (t) => bark(t, hex('#b4a690'), hex('#857865'));
P.ashlog_top = (t) => rings(t, hex('#9c8e78'), hex('#e2cc9c'), hex('#c4a874'));
P.pinelog = (t) => bark(t, hex('#5b3a26'), hex('#3d2618'));
P.pinelog_top = (t) => rings(t, hex('#4a2f1f'), hex('#c99766'), hex('#a8784c'));
function leaves(t, c) {
  t.clear();
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) if (t.r() < 0.9) t.set(x, y, shade(c, (t.r() - 0.5) * 0.35 - (x === 0 || y === 0 ? 0.12 : 0)));
}
P.ashleaves = (t) => leaves(t, hex('#6ea83c'));
P.pineleaves = (t) => leaves(t, hex('#2e6b4e'));
function planks(t, c) {
  t.fill(c, 0.05);
  for (let y = 0; y < T; y++) {
    if (y % 4 === 3) { for (let x = 0; x < T; x++) t.set(x, y, shade(c, -0.3)); continue; }
    if (t.r() < 0.3) for (let x = 0; x < T; x++) if (t.r() < 0.5) t.set(x, y, shade(c, -0.08));
  }
  for (let r = 0; r < 4; r++) { const x = (r * 5 + (r & 1) * 7) % 16; for (let y = r * 4; y < r * 4 + 3; y++) t.set(x, y, shade(c, -0.25)); }
}
P.ashplanks = (t) => planks(t, hex('#cfae74'));
P.pineplanks = (t) => planks(t, hex('#9a6142'));
P.thatch = (t) => { t.fill(hex('#c9a84f'), 0.05); for (let i = 0; i < 40; i++) { const x = Math.floor(t.r() * 16), y = Math.floor(t.r() * 14); t.set(x, y, hex('#a7862f')); t.set(x, y + 1, hex('#a7862f')); t.set(x, y + 2, hex('#e0c470')); } };

function plant(t, stem, draw) { t.clear(); draw(t); }
P.tuft = (t) => plant(t, null, () => {
  for (let b = 0; b < 9; b++) {
    let x = 1 + t.r() * 14; const hgt = 5 + Math.floor(t.r() * 9); const lean = (t.r() - 0.5) * 0.4;
    for (let y = 0; y < hgt; y++) { t.set(Math.floor(x), 15 - y, shade(TURF, -0.15 + y * 0.03 + (t.r() - 0.5) * 0.1)); x += lean; }
  }
});
function flower(t, petal, center) {
  t.clear();
  for (let y = 7; y < 16; y++) t.set(7 + (y > 11 ? 0 : 1) - 1, y, hex('#3f7f2c'));
  t.set(5, 11, hex('#4f9238')); t.set(4, 10, hex('#4f9238')); t.set(8, 12, hex('#4f9238')); t.set(9, 11, hex('#4f9238'));
  for (const [dx, dy] of [[0, -2], [2, 0], [0, 2], [-2, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]]) t.set(7 + dx, 5 + dy, shade(petal, (t.r() - 0.5) * 0.15));
  t.set(7, 5, center);
}
P.redbloom = (t) => flower(t, hex('#e0503c'), hex('#ffd24a'));
P.goldbloom = (t) => flower(t, hex('#f2c230'), hex('#9a5a1a'));
function bush(t, berries) {
  t.clear();
  for (let i = 0; i < 16; i++) t.blob(3 + t.r() * 10, 6 + t.r() * 8, 2 + t.r() * 1.5, hex('#3f7c35'), 0.2);
  for (let x = 6; x < 10; x++) t.set(x, 15, hex('#5b3a26'));
  if (berries) for (let i = 0; i < 7; i++) { const x = 3 + Math.floor(t.r() * 10), y = 6 + Math.floor(t.r() * 8); t.set(x, y, hex('#d8304a')); t.set(x, y - 1, hex('#ff7088')); }
}
P.berrybush = (t) => bush(t, true);
P.bush = (t) => bush(t, false);
P.deadbush = (t) => { t.clear(); let pts = [[7, 15]]; for (let b = 0; b < 6; b++) { let x = 7, y = 15; const dx = t.r() * 2 - 1; for (let k = 0; k < 9; k++) { x += dx * 0.8; y -= 1; t.set(Math.round(x), y, hex('#8a6a3e')); } } };
function sapling(t, c) { t.clear(); for (let y = 9; y < 16; y++) t.set(7, y, hex('#6b4a2e')); t.blob(7, 6, 3.2, c, 0.2); t.blob(5, 9, 1.6, c, 0.2); t.blob(9, 8, 1.6, c, 0.2); }
P.ashsapling = (t) => sapling(t, hex('#6ea83c'));
P.pinesapling = (t) => sapling(t, hex('#2e6b4e'));
P.cactus = (t) => { t.fill(hex('#4f8a3a'), 0.06); for (const x of [1, 5, 10, 14]) for (let y = 0; y < T; y++) t.set(x, y, hex('#3a6b2a')); for (let i = 0; i < 10; i++) t.set(Math.floor(t.r() * 16), Math.floor(t.r() * 16), hex('#e8e2b0')); };
P.cactus_top = (t) => { t.fill(hex('#5c9a44'), 0.06); for (let i = 0; i < 6; i++) t.set(2 + Math.floor(t.r() * 12), 2 + Math.floor(t.r() * 12), hex('#e8e2b0')); };

// ---------------------------------------------------------------- stone work and ores
function bricks(t, c, mortar, h = 4, w = 8) {
  t.fill(mortar, 0.04);
  for (let row = 0; row < T / h; row++) {
    const off = row % 2 ? w / 2 : 0;
    for (let bx = -1; bx < T / w + 1; bx++) {
      const x0 = bx * w + off, cc = shade(c, (t.r() - 0.5) * 0.15);
      for (let y = row * h; y < row * h + h - 1; y++) for (let x = x0; x < x0 + w - 1; x++) t.set(x, y, shade(cc, (t.r() - 0.5) * 0.08));
    }
  }
}
P.rubble = (t) => { t.fill(hex('#5e6168'), 0.05); for (let i = 0; i < 9; i++) t.blob(t.r() * 16, t.r() * 16, 2 + t.r() * 1.8, shade(STONE, (t.r() - 0.5) * 0.3), 0.08); };
P.mossrubble = (t) => { P.rubble(t); for (let i = 0; i < 5; i++) t.blob(t.r() * 16, t.r() * 16, 1.5 + t.r() * 1.5, hex('#4f7d3a'), 0.2); };
P.brick = (t) => bricks(t, hex('#a24d3a'), hex('#c9b8a6'));
P.stonebrick = (t) => bricks(t, hex('#8f949b'), hex('#5c6067'), 8, 8);
P.stoneslab = (t) => { t.fill(hex('#9da2a8'), 0.04); for (let x = 0; x < T; x++) { t.set(x, 0, hex('#7a7f86')); t.set(x, 7, hex('#6c7177')); t.set(x, 8, hex('#7a7f86')); t.set(x, 15, hex('#6c7177')); } };
P.stoneslab_top = (t) => { t.fill(hex('#a4a9af'), 0.04); for (let i = 0; i < T; i++) { t.set(i, 0, hex('#7a7f86')); t.set(i, 15, hex('#6c7177')); t.set(0, i, hex('#7a7f86')); t.set(15, i, hex('#6c7177')); } };
function ore(t, c1, c2, n = 6) { P.stone(t); for (let i = 0; i < n; i++) { const x = 2 + t.r() * 12, y = 2 + t.r() * 12; t.blob(x, y, 1.1, c1, 0.1); t.set(Math.floor(x), Math.floor(y), c2); } }
P.coalore = (t) => ore(t, hex('#2b2b2e'), hex('#4b4b52'));
P.copperore = (t) => ore(t, hex('#d07a3a'), hex('#4fb8a0'));
P.ironore = (t) => ore(t, hex('#d8b394'), hex('#f3d9c3'));
P.sunore = (t) => ore(t, hex('#ffc93a'), hex('#fff3b0'), 5);
P.glass = (t) => {
  t.clear();
  const f = hex('#d9eef5');
  for (let i = 0; i < T; i++) { t.set(i, 0, f, 230); t.set(i, 15, f, 230); t.set(0, i, f, 230); t.set(15, i, f, 230); }
  for (let k = 0; k < 4; k++) { t.set(3 + k, 4 - k + 6, hex('#ffffff'), 170); t.set(9 + k, 12 - k, hex('#ffffff'), 140); }
};

// ---------------------------------------------------------------- things you build
P.torch = (t) => { t.clear(); for (let y = 6; y < 16; y++) { t.set(7, y, hex('#7a5232')); t.set(8, y, hex('#5e3e24')); } t.set(7, 5, hex('#ffd04a')); t.set(8, 5, hex('#ffb02a')); t.set(7, 4, hex('#fff0a0')); t.set(8, 4, hex('#ffd04a')); t.set(7, 3, hex('#ff9a2a')); };
P.torch_top = (t) => { t.fill(hex('#ffd04a'), 0.1); t.blob(7.5, 7.5, 3, hex('#fff3b0'), 0.05); };
P.bench_top = (t) => { planks(t, hex('#cfae74')); for (let i = 1; i < 15; i++) { t.set(i, 1, hex('#5a3d22')); t.set(i, 14, hex('#5a3d22')); t.set(1, i, hex('#5a3d22')); t.set(14, i, hex('#5a3d22')); } for (let i = 4; i < 12; i++) t.set(i, 8, hex('#8a8f96')); for (let i = 6; i < 11; i++) t.set(5, i, hex('#6b4a2e')); };
P.bench_side = (t) => { planks(t, hex('#b38f5a')); for (let x = 2; x < 14; x++) { t.set(x, 4, hex('#9aa3ad')); if (x % 2) t.set(x, 5, hex('#9aa3ad')); } for (let y = 9; y < 15; y++) { t.set(3, y, hex('#5a3d22')); t.set(12, y, hex('#5a3d22')); } };
P.forge_side = (t) => { bricks(t, hex('#6e7278'), hex('#45484d'), 4, 8); t.rect(4, 7, 8, 6, hex('#1a1210')); t.rect(5, 10, 6, 3, hex('#ff7a1f'), 0.2); t.rect(6, 11, 4, 1, hex('#ffd04a'), 0.1); };
P.forge_top = (t) => { bricks(t, hex('#6e7278'), hex('#45484d'), 4, 8); t.rect(5, 5, 6, 6, hex('#2a1a14')); t.rect(6, 6, 4, 4, hex('#ff8a2a'), 0.2); };
P.chest_side = (t) => { planks(t, hex('#a8743e')); for (let x = 0; x < T; x++) { t.set(x, 0, hex('#5a3d22')); t.set(x, 15, hex('#5a3d22')); t.set(x, 6, hex('#3a3f45')); } for (let y = 0; y < T; y++) { t.set(0, y, hex('#5a3d22')); t.set(15, y, hex('#5a3d22')); } t.rect(7, 5, 2, 4, hex('#d9c27a'), 0); };
P.chest_top = (t) => { planks(t, hex('#b07c44')); for (let i = 0; i < T; i++) { t.set(i, 0, hex('#5a3d22')); t.set(i, 15, hex('#5a3d22')); t.set(0, i, hex('#5a3d22')); t.set(15, i, hex('#5a3d22')); } };
function door(t, top) {
  planks(t, hex('#b0814b'));
  for (let i = 0; i < T; i++) { t.set(0, i, hex('#6b4a2e')); t.set(15, i, hex('#6b4a2e')); }
  if (top) { t.set(0, 0, hex('#6b4a2e')); for (let i = 0; i < T; i++) t.set(i, 0, hex('#6b4a2e')); for (let y = 3; y < 10; y++) for (let x = 3; x < 13; x++) t.set(x, y, (x === 7 || x === 8 || y === 6) ? hex('#6b4a2e') : hex('#a9d4e6'), 255); }
  else { for (let i = 0; i < T; i++) t.set(i, 15, hex('#6b4a2e')); t.rect(12, 2, 2, 2, hex('#2a2a2a'), 0); for (let x = 3; x < 13; x++) { t.set(x, 6, hex('#8a6038')); t.set(x, 12, hex('#8a6038')); } }
}
P.door_lo = (t) => door(t, false);
P.door_hi = (t) => door(t, true);
P.ladder = (t) => { t.clear(); for (let y = 0; y < T; y++) { t.set(2, y, hex('#8a6038')); t.set(3, y, hex('#6b4a2e')); t.set(12, y, hex('#8a6038')); t.set(13, y, hex('#6b4a2e')); } for (const y of [2, 6, 10, 14]) for (let x = 4; x < 12; x++) t.set(x, y, hex('#a8743e')); };
P.bed_top = (t) => { t.fill(hex('#3e6fb0'), 0.05); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) if ((x + y) % 6 < 2) t.set(x, y, hex('#d8d2c0')); t.rect(0, 0, 16, 4, hex('#efe8da'), 0.03); };
P.bed_side = (t) => { t.fill(hex('#3e6fb0'), 0.05); for (let x = 0; x < T; x++) if (x % 6 < 2) for (let y = 0; y < T; y++) t.set(x, y, hex('#d8d2c0')); };
// wool: soft, curly; beds: a coloured blanket over a white sheet; dyes: a little pot of colour
COLORS.forEach(([key, , col]) => {
  const c = hex(col);
  P['wool_' + key] = (t) => {
    t.fill(c, 0.06);
    for (let i = 0; i < 28; i++) { const x = Math.floor(t.r() * 16), y = Math.floor(t.r() * 16); t.set(x, y, shade(c, 0.12)); t.set((x + 1) % 16, y, shade(c, -0.12)); }
  };
  P['bedtop_' + key] = (t) => { t.fill(c, 0.05); t.rect(0, 0, 16, 5, hex('#efe8da'), 0.03); for (let x = 0; x < 16; x++) t.set(x, 5, shade(c, -0.2)); };
  P['bedside_' + key] = (t) => { t.fill(c, 0.05); for (let x = 0; x < 16; x++) t.set(x, 0, shade(c, 0.15)); };
  P['dye_' + key] = (t) => {
    t.clear();
    t.blob(7.5, 9.5, 4.6, hex('#d8d0c0'), 0.05);
    t.blob(7.5, 8.6, 3.3, c, 0.08);
    t.rect(6, 2, 4, 3, hex('#b8a888'), 0.05);
    t.outline(hex('#3a3028'));
  };
});
P.frostbell = (t) => {
  t.clear();
  for (let y = 6; y < 16; y++) t.set(7, y, hex('#3f7f2c'));
  t.set(6, 12, hex('#4f9238')); t.set(8, 10, hex('#4f9238'));
  for (const [x, y] of [[5, 5], [6, 4], [6, 6], [5, 7], [9, 5], [10, 6], [9, 7], [10, 8], [7, 3]]) t.set(x, y, shade(hex('#5a7ee8'), (t.r() - 0.5) * 0.2));
  t.set(7, 4, hex('#c8d8ff'));
};
P.bow = (t) => {
  t.clear();
  for (let i = 0; i < 12; i++) { const a = -1.15 + i * 0.21; t.set(Math.round(4 + Math.cos(a) * 9), Math.round(8 + Math.sin(a) * 7), hex(i % 3 ? '#8a5a30' : '#6e4626')); }
  t.line([[13, 1], [13, 4], [13, 8], [13, 12], [13, 15]].flatMap(([x, y], i, a) => i ? [[x, y]] : [[x, y]]), hex('#e8e8f0'));
  for (let y = 2; y < 15; y++) t.set(13, y, hex('#dcdce4'));
  t.outline(hex('#2e1a10'));
};
P.arrow = (t) => {
  t.clear();
  for (let i = 3; i < 13; i++) t.set(i, 15 - i, hex('#9a6a3e'));
  t.set(12, 2, hex('#d8dce4')); t.set(13, 2, hex('#d8dce4')); t.set(13, 3, hex('#d8dce4')); t.set(13, 1, hex('#a8acb4')); t.set(14, 2, hex('#a8acb4'));
  t.set(2, 12, hex('#f0f0f0')); t.set(3, 13, hex('#f0f0f0')); t.set(2, 13, hex('#d8d8d8')); t.set(4, 11, hex('#e8e8e8')); t.set(1, 13, hex('#c8c8c8'));
};
P.feather = (t) => {
  t.clear();
  for (let i = 0; i < 11; i++) { const x = 4 + i * 0.7, y = 13 - i; t.set(Math.round(x), y, hex('#a89880')); for (let w = 1; w < 3 + (i > 2 && i < 9 ? 1 : 0); w++) { t.set(Math.round(x) - w, y, shade(hex('#f4f0e8'), -w * 0.05)); t.set(Math.round(x) + w, y - 1, shade(hex('#e8e4dc'), -w * 0.05)); } }
  t.outline(hex('#8a8070'));
};
P.lever = (t) => {
  t.clear();
  t.rect(3, 11, 10, 4, hex('#8a8a8a'), 0.08);
  t.line([[7, 11], [7, 10], [8, 9], [8, 8], [9, 7], [9, 6], [10, 5], [10, 4]], hex('#8a6038'));
  t.line([[8, 11], [8, 10], [9, 9], [9, 8], [10, 7], [10, 6], [11, 5]], hex('#6a4828'));
  t.blob(10.5, 3.5, 1.6, hex('#b8352e'), 0.05);
  t.outline(hex('#2a2018'));
};
P.button = (t) => { t.clear(); t.rect(4, 5, 8, 6, hex('#c9a66b'), 0.06); t.rect(5, 6, 6, 1, hex('#e0c48a'), 0.02); t.outline(hex('#5e3e24')); };
P.plate = (t) => { t.clear(); t.rect(1, 10, 14, 3, hex('#c9a66b'), 0.06); t.rect(2, 10, 12, 1, hex('#e0c48a'), 0.02); t.outline(hex('#5e3e24')); };
P.hive_side = (t) => {
  t.fill(hex('#d9a441'), 0.06);
  for (let y = 0; y < 16; y += 4) for (let x = 0; x < 16; x++) t.set(x, y, hex('#a8741e'));
  for (let y = 0; y < 16; y += 4) for (let x = (y / 4) % 2 ? 2 : 6; x < 16; x += 8) t.set(x, y + 1, hex('#a8741e')), t.set(x, y + 2, hex('#a8741e'));
  t.rect(6, 9, 4, 3, hex('#3a2410'), 0);
};
P.hive_top = (t) => { t.fill(hex('#c99536'), 0.06); for (let i = 2; i < 14; i += 3) { t.rect(i, 2, 1, 12, hex('#a8741e'), 0); } };
P.pot_side = (t) => { t.clear(); t.rect(0, 4, 16, 12, hex('#4a4c52'), 0.08); t.rect(0, 4, 16, 2, hex('#6e7278'), 0.05); t.rect(2, 9, 12, 1, hex('#3a3c40'), 0); };
P.pot_top = (t) => { t.fill(hex('#4a4c52'), 0.06); t.rect(2, 2, 12, 12, hex('#a86a2e'), 0.15); t.blob(6, 6, 1.5, hex('#d89a4a'), 0.1); t.blob(10, 10, 1.2, hex('#c8803a'), 0.1); };
P.jar = (t) => { t.clear(); t.rect(5, 2, 6, 2, hex('#8a6038'), 0.05); t.rect(4, 4, 8, 10, hex('#cfe8f4'), 0.02); t.rect(5, 5, 1, 7, hex('#ffffff'), 0); t.outline(hex('#5a7080')); };
P.honey = (t) => { t.clear(); t.rect(5, 2, 6, 2, hex('#8a6038'), 0.05); t.rect(4, 4, 8, 10, hex('#cfe8f4'), 0.02); t.rect(4, 7, 8, 7, hex('#f0a820'), 0.08); t.rect(5, 5, 1, 7, hex('#ffffff'), 0); t.outline(hex('#6a4a10')); };
P.comb = (t) => {
  t.clear();
  for (const [x, y] of [[4, 4], [9, 4], [6.5, 8], [11.5, 8], [4, 12], [9, 12], [1.5, 8]]) t.blob(x, y, 2.4, hex('#f0b830'), 0.08), t.set(Math.round(x), Math.round(y), hex('#c8861a'));
  t.outline(hex('#6a4a10'));
};
P.honeycake = (t) => { t.clear(); t.rect(2, 7, 12, 6, hex('#e8c88a'), 0.06); t.rect(2, 5, 12, 3, hex('#f0a820'), 0.08); t.set(4, 8, hex('#f0a820')); t.set(9, 9, hex('#f0a820')); t.outline(hex('#6a4a20')); };
const bowl = (t, soup) => { t.clear(); for (let y = 8; y < 14; y++) { const w = 7 - (y - 8) * 0.8; t.rect(Math.round(8 - w), y, Math.round(w * 2), 1, hex('#8a6038'), 0.05); } t.rect(2, 7, 12, 2, hex(soup), 0.12); t.outline(hex('#3a2410')); };
P.fishstew = (t) => { bowl(t, '#c8b890'); t.set(6, 7, hex('#e8a080')); t.set(9, 8, hex('#a0c070')); };
P.rootstew = (t) => { bowl(t, '#b8682a'); t.set(5, 7, hex('#f0c060')); t.set(10, 7, hex('#7a2a4a')); };
P.glazed = (t) => { t.clear(); t.blob(8, 9, 5, hex('#9a4a22'), 0.1); t.blob(7, 7.5, 3, hex('#e8a020'), 0.12); t.line([[12, 4], [13, 3], [14, 2]], hex('#f0e8d8')); t.outline(hex('#3a1a0a')); };
P.compass = (t) => {
  t.clear();
  t.blob(7.5, 7.5, 6.4, hex('#d77b42'), 0.06); t.blob(7.5, 7.5, 5, hex('#e8e0c8'), 0.04);
  t.line([[7, 3], [7, 4], [8, 4], [7, 5], [8, 5], [7, 6], [8, 6]], hex('#c8302a'));
  t.line([[7, 9], [8, 9], [7, 10], [8, 10], [8, 11]], hex('#3a3a40'));
  t.set(7, 7, hex('#2a2a2a')); t.set(8, 8, hex('#2a2a2a')); t.set(7, 8, hex('#2a2a2a')); t.set(8, 7, hex('#2a2a2a'));
  t.outline(hex('#5a2a12'));
};
P.map = (t) => {
  t.clear();
  t.rect(2, 3, 12, 10, hex('#c9a66b'), 0.05);
  t.blob(6, 7, 2.4, hex('#6a9a4a'), 0.1); t.blob(10.5, 9.5, 2, hex('#4a78b0'), 0.1); t.blob(9, 5.5, 1.4, hex('#8a8a8a'), 0.1);
  t.set(5, 10, hex('#c8302a')); t.set(6, 11, hex('#c8302a')); t.set(6, 10, hex('#c8302a')); t.set(5, 11, hex('#c8302a'));
  t.outline(hex('#5a4020'));
};
P.mawheart = (t) => {
  t.clear();
  t.blob(5.5, 6, 3.2, hex('#6e6a63'), 0.08); t.blob(10.5, 6, 3.2, hex('#6e6a63'), 0.08);
  for (let y = 6; y < 14; y++) { const w = (14 - y) * 0.9; for (let x = Math.round(8 - w); x <= Math.round(7 + w); x++) t.set(x, y, shade(hex('#5d5a55'), (x + y) % 3 ? 0 : -0.1)); }
  t.line([[8, 4], [7, 6], [8, 8], [7, 10], [8, 12]], hex('#ff7a2a')); t.line([[5, 6], [6, 7]], hex('#ffb43a')); t.line([[11, 6], [10, 8]], hex('#ffb43a'));
  t.outline(hex('#2a2622'));
};
P.heartblade = (t) => {
  t.clear();
  for (let i = 0; i < 11; i++) { t.set(3 + i, 12 - i, hex('#ffe9a8')); t.set(4 + i, 12 - i, hex('#ffcf3a')); t.set(4 + i, 13 - i, hex('#c98a1e')); }
  t.line([[6, 9], [7, 8], [8, 7], [9, 6], [10, 5]], hex('#ff7a2a'));
  t.line([[1, 11], [2, 12], [3, 13], [4, 14], [2, 10], [5, 13]], hex('#5d5a55'));
  t.line([[1, 14], [2, 13], [0, 15]], hex('#3a2a22'));
  t.outline(hex('#3a2410'));
};
P.shield = (t) => {
  t.clear();
  for (let y = 1; y < 15; y++) { const w = y < 10 ? 6 : 6 - (y - 9) * 1.2; for (let x = Math.round(7.5 - w); x <= Math.round(7.5 + w); x++) t.set(x, y, shade(hex('#8a6038'), (x % 4 === 0 ? -0.1 : 0) + (y < 3 ? 0.1 : 0))); }
  for (let y = 1; y < 14; y++) { t.set(7, y, hex('#b8bcc4')); t.set(8, y, hex('#a0a4ac')); }
  t.rect(5, 6, 6, 2, hex('#b8bcc4'), 0.04);
  t.outline(hex('#2a2018'));
};
P.shears = (t) => {
  t.clear();
  t.line([[3, 3], [4, 4], [5, 5], [6, 6], [7, 7]], hex('#d0d4dc')); t.line([[3, 4], [4, 5], [5, 6], [6, 7]], hex('#8a9098'));
  t.line([[12, 3], [11, 4], [10, 5], [9, 6], [8, 7]], hex('#d0d4dc')); t.line([[12, 4], [11, 5], [10, 6], [9, 7]], hex('#8a9098'));
  t.blob(5, 11, 2.2, hex('#b8352e'), 0.05); t.blob(10.5, 11, 2.2, hex('#b8352e'), 0.05); t.set(5, 11, [0, 0, 0], 0); t.set(10, 11, [0, 0, 0], 0);
  t.outline(hex('#2a2a30'));
};
P.lantern = (t) => { t.clear(); t.rect(5, 6, 6, 9, hex('#ffd46a'), 0.1); for (let y = 6; y < 15; y++) { t.set(5, y, hex('#3b3f46')); t.set(10, y, hex('#3b3f46')); } for (let x = 5; x < 11; x++) { t.set(x, 6, hex('#3b3f46')); t.set(x, 14, hex('#3b3f46')); } t.rect(7, 4, 2, 2, hex('#3b3f46'), 0); };
P.lantern_top = (t) => { t.fill(hex('#3b3f46'), 0.05); t.rect(6, 6, 4, 4, hex('#ffd46a'), 0.1); };
P.glowgel = (t) => { t.fill(hex('#6fe8c4'), 0.08); for (let i = 0; i < 6; i++) t.blob(t.r() * 16, t.r() * 16, 1.5, hex('#c8fff0'), 0.05); };

// ---------------------------------------------------------------- farming
// tilled soil: dry is a pale, dusty brown; watered is dark and rich
function furrows(t, base, k) {
  t.fill(base, 0.08);
  for (let y = 0; y < T; y++) if (y % 4 === 1 || y % 4 === 2) for (let x = 0; x < T; x++) t.set(x, y, shade(base, (y % 4 === 1 ? -0.32 * k : 0.08) + (t.r() - 0.5) * 0.12));
}
P.farmland = (t) => { furrows(t, mix(DIRT, hex('#c9a57a'), 0.45), 0.8); for (let i = 0; i < 10; i++) t.set(Math.floor(t.r() * 16), Math.floor(t.r() * 16), hex('#d9bf98')); };
P.farmland_wet = (t) => furrows(t, shade(DIRT, -0.5), 1.4);
// Crops: a stage 0..3 grows from short sprouts to full stalks.
function stalks(t, stage, leaf, head) {
  t.clear();
  const tall = [5, 8, 12, 15][stage];
  for (let b = 0; b < 6; b++) {
    const x0 = 1 + b * 2.6 + t.r(); const hgt = tall - Math.floor(t.r() * 3);
    for (let y = 0; y < hgt; y++) t.set(Math.round(x0 + (y > hgt / 2 ? (b & 1 ? 0.6 : -0.6) : 0)), 15 - y, shade(stage === 3 && head ? hex('#b8a040') : leaf, -0.15 + y * 0.03));
    if (head && stage >= 2) for (let y = 0; y < 4; y++) { const x = Math.round(x0 + (b & 1 ? 0.6 : -0.6)); t.set(x, 15 - hgt + y, shade(head, stage === 3 ? (t.r() - 0.5) * 0.15 : -0.35)); t.set(x + 1, 15 - hgt + y + 1, shade(head, -0.2)); }
  }
}
for (let s = 0; s < 4; s++) {
  P[`grain${s}`] = (t) => stalks(t, s, hex('#5a9a32'), hex('#e8c860'));
  P[`root${s}`] = (t) => {
    stalks(t, Math.min(s, 2), hex('#3f8a3a'), null);
    if (s === 3) for (const x of [3, 8, 12]) { t.blob(x, 13.5, 1.6, hex('#e8782a'), 0.1); t.set(x, 12, hex('#ffb070')); }
  };
}
P.fence = (t) => { t.clear(); for (const x of [2, 12]) t.rect(x, 1, 3, 15, hex('#cfae74'), 0.06); for (const y of [4, 10]) t.rect(0, y, 16, 2, hex('#b8945a'), 0.06); t.outline(hex('#5e3e24')); };
P.gate = (t) => { t.clear(); for (const x of [0, 13]) t.rect(x, 1, 3, 15, hex('#cfae74'), 0.06); for (const y of [4, 10]) t.rect(3, y, 10, 2, hex('#b8945a'), 0.06); t.rect(7, 4, 2, 8, hex('#b8945a'), 0.06); t.outline(hex('#5e3e24')); };
P.hoe = (t) => { t.clear(); handle(t, 10, 3, 13); t.rect(9, 1, 5, 2, hex('#8f949b'), 0.06); t.rect(9, 3, 2, 2, hex('#8f949b'), 0.06); t.outline(hex('#3a3d42')); };
P.seeds = (t) => { t.clear(); for (const [x, y] of [[5, 7], [8, 5], [10, 8], [6, 10], [9, 11], [12, 11], [4, 12]]) { t.set(x, y, hex('#c8b060')); t.set(x + 1, y, hex('#a08a40')); t.set(x, y + 1, hex('#8a7030')); } };
P.grain = (t) => { t.clear(); for (let i = 0; i < 4; i++) { const x = 4 + i * 2; for (let y = 6; y < 15; y++) t.set(x + (y > 10 ? 0 : 1), y, hex('#b8a040')); for (let y = 1; y < 7; y++) { t.set(x + 1, y + i % 2, shade(hex('#f0d070'), (t.r() - 0.5) * 0.2)); t.set(x + 2, y + 1 + i % 2, hex('#d0a840')); } } t.line([[3, 11], [4, 11], [5, 11], [6, 11], [7, 11], [8, 11], [9, 11], [10, 11], [11, 11], [12, 11]], hex('#a0402a')); };
P.sweetroot = (t) => { t.clear(); for (let i = 0; i < 9; i++) t.blob(6 + i * 0.6, 12 - i * 0.9, 2.4 - i * 0.18, hex('#e8782a'), 0.06); for (const [x, y] of [[7, 9], [9, 7], [10, 10]]) t.set(x, y, hex('#b85a1a')); for (const [x, y] of [[11, 3], [12, 2], [13, 1], [12, 4], [14, 3], [13, 5]]) t.set(x, y, hex('#4f9238')); };
P.egg = (t) => { t.clear(); for (let y = 0; y < 11; y++) { const w = Math.sqrt(1 - ((y - 6) / 6) ** 2) * (y < 6 ? 3.6 : 4.2); for (let x = Math.round(7.5 - w); x <= Math.round(7.5 + w); x++) t.set(x, y + 3, shade(hex('#efe2c8'), (x < 7 && y < 6 ? 0.25 : 0) - (x > 9 ? 0.12 : 0))); } t.outline(hex('#8a7450')); };
P.bread = (t) => { t.clear(); for (let i = 0; i < 10; i++) t.blob(3.5 + i, 9 - Math.sin(i / 9 * Math.PI) * 1.5, 2.8, hex('#c8873a'), 0.05); for (const x of [5, 8, 11]) t.line([[x, 6], [x + 1, 7]], hex('#f0c070')); t.outline(hex('#5a3410')); };
P.friedegg = (t) => { t.clear().blob(7.5, 8, 5.5, hex('#f8f4ea'), 0.04); t.blob(8, 8, 2.2, hex('#f8b818'), 0.05); t.set(7, 7, hex('#ffe080')); t.outline(hex('#a89c88')); };
// fish: a body with a tail, belly and an eye
const fishIcon = (body, belly, fin, glow) => (t) => {
  t.clear();
  for (let x = 2; x < 12; x++) {
    const w = Math.sqrt(Math.max(0, 1 - ((x - 7) / 5.2) ** 2)) * 3.2;
    for (let y = Math.round(8 - w); y <= Math.round(8 + w); y++) t.set(x, y, shade(hex(y > 8 ? belly : body), (y < 7 ? 0.1 : 0) - (x > 9 ? 0.08 : 0)));
  }
  t.line([[12, 7], [13, 6], [14, 5]], hex(fin)); t.line([[12, 9], [13, 10], [14, 11]], hex(fin)); t.set(13, 8, hex(fin)); t.set(12, 8, hex(fin));
  t.line([[6, 4], [7, 4], [8, 4]], hex(fin));
  t.set(4, 7, hex('#101418'));
  if (glow) { t.set(6, 9, hex(glow)); t.set(8, 9, hex(glow)); t.set(10, 8, hex(glow)); }
  t.outline(hex('#1e2630'));
};
P.silverfin = fishIcon('#b8c8d8', '#e8eef4', '#7890a8');
P.mudcat = fishIcon('#7a6a48', '#b8a478', '#4e4430');
P.moortrout = fishIcon('#6a8a5a', '#e0b8a0', '#4a6a3e');
P.frostperch = fishIcon('#8ab8e0', '#e8f4ff', '#5a88b8');
P.glowgill = fishIcon('#3a4a6a', '#5a6a8a', '#2a3450', '#8affd8');
P.grilledfish = (t) => { fishIcon('#a8682e', '#d89a58', '#6e3e1a')(t); t.line([[4, 6], [5, 8], [6, 10]], hex('#5a3010')); t.line([[8, 6], [9, 8], [10, 10]], hex('#5a3010')); };
P.rod = (t) => {
  t.clear();
  t.line([[2, 14], [3, 13], [4, 12], [5, 11], [6, 10], [7, 9], [8, 8], [9, 7], [10, 6], [11, 5], [12, 4], [13, 3], [14, 2]], hex('#9a6a3e'));
  t.line([[2, 13], [3, 12]], hex('#6e4626'));
  t.line([[14, 3], [14, 5], [14, 7], [14, 9], [14, 11]], hex('#e8e8f0'));
  t.set(14, 12, hex('#e83a3a')); t.set(14, 13, hex('#f4f4f4'));
};
P.saddle = (t) => { t.clear(); t.rect(3, 5, 10, 4, hex('#6e3e22'), 0.06); t.rect(2, 4, 3, 2, hex('#8a5230'), 0.05); t.rect(11, 3, 3, 3, hex('#8a5230'), 0.05); t.rect(7, 9, 2, 4, hex('#4a2a18'), 0); t.rect(6, 12, 4, 2, hex('#c8c8d0'), 0.05); t.outline(hex('#2e1a10')); };
P.boat = (t) => { t.clear(); for (let x = 1; x < 15; x++) { const d = Math.min(x - 1, 14 - x); t.set(x, 7, hex('#c8955a')); for (let y = 8; y < 8 + Math.min(4, d + 2); y++) t.set(x, y, shade(hex('#9a6a3e'), (y - 8) * -0.08)); } t.line([[4, 4], [5, 5], [6, 6], [7, 7]], hex('#6e4626')); t.line([[12, 4], [11, 5], [10, 6], [9, 7]], hex('#6e4626')); t.outline(hex('#4a2e18')); };
P.pie = (t) => { t.clear(); t.rect(2, 7, 12, 6, hex('#c8873a'), 0.05); t.rect(3, 6, 10, 2, hex('#e8a858'), 0.05); for (const x of [4, 7, 10]) t.set(x, 7, hex('#e8782a')); t.rect(2, 13, 12, 1, hex('#8a5a28'), 0); t.outline(hex('#5a3410')); };

// ---------------------------------------------------------------- items
const pal = (o) => o;
P.stick = (t) => t.clear().line([[11, 3], [10, 4], [9, 5], [8, 6], [7, 7], [6, 8], [5, 9], [4, 10], [3, 11]], hex('#8a6038')).line([[12, 3], [11, 4], [10, 5], [9, 6], [8, 7], [7, 8], [6, 9], [5, 10], [4, 11]], hex('#5e3e24'));
P.coal = (t) => { t.clear().blob(7.5, 8, 4.5, hex('#2d2d33'), 0.25); t.set(6, 6, hex('#5a5a66')); t.set(9, 9, hex('#5a5a66')); };
function ingot(t, c) { t.clear(); for (let y = 6; y < 11; y++) for (let x = 3 + (10 - y); x < 13 - (y - 6) * 0; x++) t.set(x, y, shade(c, y === 6 ? 0.3 : y === 10 ? -0.3 : 0)); t.outline(shade(c, -0.55)); }
P.copper = (t) => ingot(t, hex('#d77b42'));
P.iron = (t) => ingot(t, hex('#d3d6db'));
P.sunstone = (t) => { t.clear(); t.sprite(['    aa    ', '   abba   ', '  abbbba  ', ' abbbbbba ', ' accbbbba ', '  accbba  ', '   acca   ', '    aa    '], pal({ a: '#b37a00', b: '#ffd23a', c: '#fff6b8' }), 3, 4); };
P.rawmeat = (t) => { t.clear().blob(7.5, 8, 5, hex('#d9505c'), 0.1); t.blob(6, 7, 1.5, hex('#f2c7c7'), 0.05); t.outline(hex('#7a2430')); };
P.roast = (t) => { t.clear().blob(7.5, 8, 5, hex('#9a5428'), 0.12); t.blob(6, 7, 1.5, hex('#d8a06a'), 0.05); t.outline(hex('#4a2410')); };
P.berries = (t) => { t.clear(); for (const [x, y] of [[6, 8], [9, 7], [8, 10], [5, 11], [10, 10]]) { t.blob(x, y, 1.6, hex('#d8304a'), 0.1); t.set(x - 1, y - 1, hex('#ff8a9a')); } t.line([[8, 3], [8, 4], [7, 5], [9, 5]], hex('#3f7c35')); };
P.apple = (t) => { t.clear().blob(7.5, 9, 4.5, hex('#c8402e'), 0.1); t.set(6, 7, hex('#f08a70')); t.line([[8, 3], [8, 4]], hex('#5e3e24')); t.set(9, 3, hex('#4f9238')); t.set(10, 3, hex('#4f9238')); };
P.hide = (t) => { t.clear().sprite([' aaaa  aaaa ', 'abbbbaabbbba', 'abbbbbbbbbba', ' abbbbbbbba ', ' abbbbbbbba ', 'abbbbbbbbbba', 'abbbbaabbbba', ' aaa    aaa '], pal({ a: '#5c3a22', b: '#a87448' }), 2, 4); };
P.silk = (t) => { t.clear(); for (let i = 0; i < 4; i++) for (let a = 0; a < 6.3; a += 0.3) t.set(Math.round(7.5 + Math.cos(a) * (2 + i)), Math.round(8 + Math.sin(a) * (2 + i)), hex(i % 2 ? '#e8e8f0' : '#c8c8d8')); };
P.gel = (t) => { t.clear().blob(7.5, 9, 4.5, hex('#5ee0b8'), 0.1); t.blob(6, 7, 1.4, hex('#d8fff2'), 0.05); t.outline(hex('#2a8a70')); };
P.door = (t) => { t.clear(); t.rect(4, 1, 8, 14, hex('#b0814b'), 0.06); t.rect(5, 3, 6, 4, hex('#a9d4e6'), 0); t.set(10, 9, hex('#2a2a2a')); t.outline(hex('#5e3e24')); };
P.stew = (t) => { t.clear().rect(3, 8, 10, 4, hex('#8a6038'), 0.05); t.rect(4, 12, 8, 2, hex('#6b4a2e'), 0.05); t.rect(4, 7, 8, 2, hex('#b8304a'), 0.1); t.set(6, 7, hex('#ff8a9a')); t.outline(hex('#3e2614')); };

// Tools: a handle plus a head in the tier's colour.
const TIER_COL = { wood: '#b38550', stone: '#8f949b', copper: '#d77b42', iron: '#dfe3e8', sunstone: '#ffd23a' };
const HEADS = {
  pick: ['  hhhhhh  ', ' h      h ', 'h        h'],
  axe: ['  hh', ' hhh', 'hhhh', ' hhh'],
  shovel: [' hh ', 'hhhh', 'hhhh', ' hh '],
};
function handle(t, n = 9, x0 = 3, y0 = 13) { for (let i = 0; i < n; i++) { t.set(x0 + i, y0 - i, hex('#7a5232')); t.set(x0 + i + 1, y0 - i, hex('#4f3520')); } }
for (const tier of TIERS.slice(1)) {
  const c = hex(TIER_COL[tier]);
  P[`${tier}_pick`] = (t) => { t.clear(); handle(t, 10, 3, 13); const rows = ['   xxxxx   ', ' xx     xx ', 'x         x'];
    for (let i = 0; i < 6; i++) { t.set(8 + i, 1 + Math.floor(i / 2) - 0, shade(c, 0.15)); }
    for (const [x, y] of [[6, 2], [7, 1], [8, 1], [9, 1], [10, 2], [11, 3], [12, 4], [13, 5], [14, 7], [5, 3], [4, 4], [3, 6], [12, 2], [13, 3], [14, 5]]) t.set(x, y, shade(c, y < 3 ? 0.2 : -0.05));
    t.outline(shade(c, -0.6)); void rows; };
  P[`${tier}_axe`] = (t) => { t.clear(); handle(t, 10, 3, 13); t.blob(10.5, 4.5, 3.2, c, 0.08); t.set(12, 2, shade(c, 0.3)); t.set(13, 3, shade(c, 0.3)); t.outline(shade(c, -0.6)); };
  P[`${tier}_shovel`] = (t) => { t.clear(); handle(t, 8, 3, 13); t.blob(11.5, 3.5, 2.6, c, 0.08); t.set(12, 2, shade(c, 0.3)); t.outline(shade(c, -0.6)); };
  P[`${tier}_sword`] = (t) => {
    t.clear();
    for (let i = 0; i < 10; i++) { t.set(4 + i, 11 - i, shade(c, 0.15)); t.set(5 + i, 11 - i, c); t.set(5 + i, 12 - i, shade(c, -0.2)); }
    t.line([[2, 11], [3, 12], [4, 13], [5, 14], [3, 10], [6, 13]], hex('#5a3d22'));
    t.line([[2, 14], [3, 13], [1, 15]], hex('#7a5232'));
    t.outline(shade(c, -0.6));
  };
  void HEADS;
}
// Armor
const MAT_COL = { hide: '#a87448', copper: '#d77b42', iron: '#d3d6db', sunstone: '#ffd23a' };
const ARMOR_SHAPES = {
  helm: ['  aaaaaa  ', ' abbbbbba ', 'abbbbbbbba', 'abbbbbbbba', 'abb    bba', 'ab      ba'],
  coat: ['aa  aa  aa', 'abbbaabbba', 'abbbbbbbba', ' abbbbbba ', ' abbbbbba ', ' abbbbbba ', ' abbbbbba ', ' aaaaaaaa '],
  legs: ['aaaaaaaaaa', 'abbbbbbbba', 'abbbbbbbba', 'abbba abba', 'abbba abba', 'abbba abba', 'abbba abba', 'aaaaa aaaa'],
  boots: ['abba  abba', 'abba  abba', 'abbaa abbaa', 'abbbbaabbbba', 'aaaaaaaaaaaa'],
};
for (const mat of ARMOR_MATS) for (const slot of ARMOR_SLOTS) {
  P[`${mat}_${slot}`] = (t) => { t.clear(); const c = MAT_COL[mat]; const rows = ARMOR_SHAPES[slot]; t.sprite(rows, { a: '#' + shade(hex(c), -0.5).map((v) => clamp(v).toString(16).padStart(2, '0')).join(''), b: c }, Math.floor((16 - rows[0].length) / 2), Math.floor((16 - rows.length) / 2)); };
}
// Mining cracks, 8 stages.
for (let s = 0; s < 8; s++) {
  tile(`crack${s}`);
  P[`crack${s}`] = (t) => {
    t.clear();
    const r = rng(99);
    const lines = 2 + s;
    for (let l = 0; l < lines; l++) {
      let x = 8, y = 8, a = r() * Math.PI * 2;
      const len = 3 + s * 1.2;
      for (let k = 0; k < len; k++) { t.set(Math.round(x), Math.round(y), [20, 20, 20], 200); x += Math.cos(a); y += Math.sin(a); a += (r() - 0.5) * 0.9; }
    }
  };
}

// ---------------------------------------------------------------- build
function newCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  throw new Error('no OffscreenCanvas');
}

// The texture atlas: TILES laid out 16 per row.
export function paintAtlas() {
  const c = newCanvas(256, 256);
  const g = c.getContext('2d');
  const img = g.createImageData(256, 256);
  const avg = [];
  TILES.forEach((name, i) => {
    const t = new Tile(1000 + i * 7919);
    (P[name] || ((t) => t.fill(hex('#ff00ff'), 0)))(t);
    const tx = (i % 16) * T, ty = Math.floor(i / 16) * T;
    let r = 0, gg = 0, b = 0, n = 0;
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const s = (y * T + x) * 4, d = ((ty + y) * 256 + tx + x) * 4;
      for (let k = 0; k < 4; k++) img.data[d + k] = t.d[s + k];
      if (t.d[s + 3] > 128) { r += t.d[s]; gg += t.d[s + 1]; b += t.d[s + 2]; n++; }
    }
    avg[i] = n ? [r / n, gg / n, b / n] : [128, 128, 128];
  });
  g.putImageData(img, 0, 0);
  return { canvas: c, avg };
}

// Icons for the inventory, 32 x 32 each, by item id: blocks as small cubes, the rest flat.
export function paintIcons(atlas) {
  const S = 32;
  const c = newCanvas(S * 16, S * 16);
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  const tileAt = (t) => [(t % 16) * T, Math.floor(t / 16) * T];
  for (const it of ITEMS) {
    if (!it) continue;
    const ox = (it.id % 16) * S, oy = Math.floor(it.id / 16) * S;
    g.save();
    g.beginPath(); g.rect(ox, oy, S, S); g.clip();
    g.translate(ox, oy);
    const b = it.block != null ? BLOCKS[it.block] : null;
    if (b && ['cube', 'cutout', 'slab', 'cactus', 'bed', 'carpet'].includes(b.shape)) {
      // three faces of a cube: top, left, right (isometric, in a 32 x 32 cell)
      const hgt = b.shape === 'slab' ? 0.5 : b.shape === 'bed' ? 0.4 : b.shape === 'carpet' ? 0.12 : 1;
      const drop = 14 * (1 - hgt);
      const faces = [
        [b.top, [0.875, 0.4375, -0.875, 0.4375, 16, 2 + drop], 0, 16],
        [b.side, [0.875, 0.4375, 0, 0.875, 2, 9], 0.22, 16 * hgt],
        [b.side, [0.875, -0.4375, 0, 0.875, 16, 16], 0.4, 16 * hgt],
      ];
      for (const [t, m, dark, sh] of faces) {
        const [sx, sy] = tileAt(t);
        const off = newCanvas(16, 16), og = off.getContext('2d');
        og.drawImage(atlas, sx, sy, 16, 16, 0, 0, 16, 16);
        if (dark) { og.globalCompositeOperation = 'source-atop'; og.fillStyle = `rgba(0,0,0,${dark})`; og.fillRect(0, 0, 16, 16); }
        g.save();
        g.transform(...m);
        if (sh === 16) g.drawImage(off, 0, 0);
        else g.drawImage(off, 0, 16 - sh, 16, sh, 0, 16 - sh, 16, sh);
        g.restore();
      }
    } else {
      const t = b ? b.icon ?? b.side : it.icon;
      const [sx, sy] = tileAt(t);
      g.drawImage(atlas, sx, sy, 16, 16, 0, 0, S, S);
    }
    g.restore();
  }
  return c;
}

// The pixels of an item's flat tile, for building a 3D held-item model.
export function tilePixels(atlasCanvas, t) {
  const g = atlasCanvas.getContext('2d');
  return g.getImageData((t % 16) * T, Math.floor(t / 16) * T, T, T).data;
}
