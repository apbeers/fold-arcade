// Cragmoor's art, painted in code: a 256 x (16 * ATLAS_ROWS) atlas of 16 x 16 tiles for blocks and
// items, and an icon sheet (blocks as little 3D cubes) for the inventory. Every tile is
// drawn from a seeded random generator, so it looks the same on every launch. The texture
// packs (Options → Textures) are built from the same painters: PACKS below.

import { TILES, tile, BLOCKS, ITEMS, TIERS, ARMOR_MATS, ARMOR_SLOTS, COLORS, ATLAS_ROWS, iconCells, iconCell } from './defs.js';
import { paintDecor, drawDecorIcon } from './decorart.js';
import { paintCollect } from './collectart.js';
import { rng } from './noise.js';

const T = 16;
const AH = 16 * ATLAS_ROWS;          // the atlas's height in pixels

// ---------------------------------------------------------------- colour helpers
function hex(c) {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
function shade([r, g, b], k) { return k >= 0 ? [r + (255 - r) * k, g + (255 - g) * k, b + (255 - b) * k] : [r * (1 + k), g * (1 + k), b * (1 + k)]; }
function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

// A square RGBA tile being painted: 16 x 16 (Classic), or larger for the Detailed pack.
class Tile {
  constructor(seed, n = T) { this.n = n; this.d = new Uint8ClampedArray(n * n * 4); this.r = rng(seed); }
  set(x, y, c, a = 255) {
    if (x < 0 || y < 0 || x >= this.n || y >= this.n) return;
    const i = (y * this.n + x) * 4;
    this.d[i] = clamp(c[0]); this.d[i + 1] = clamp(c[1]); this.d[i + 2] = clamp(c[2]); this.d[i + 3] = a;
  }
  get(x, y) { const i = (y * this.n + x) * 4; return [this.d[i], this.d[i + 1], this.d[i + 2]]; }
  alpha(x, y) { return this.d[(y * this.n + x) * 4 + 3]; }
  // Fill with a base colour and per-pixel jitter.
  fill(c, jit = 0.08) { for (let y = 0; y < this.n; y++) for (let x = 0; x < this.n; x++) this.set(x, y, shade(c, (this.r() - 0.5) * jit * 2)); return this; }
  speckle(c, p, jit = 0.1) { for (let y = 0; y < this.n; y++) for (let x = 0; x < this.n; x++) if (this.r() < p) this.set(x, y, shade(c, (this.r() - 0.5) * jit * 2)); return this; }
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
    for (let y = 0; y < this.n; y++) for (let x = 0; x < this.n; x++) {
      if (a[(y * this.n + x) * 4 + 3]) continue;
      const n = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const X = x + dx, Y = y + dy; return X >= 0 && Y >= 0 && X < this.n && Y < this.n && a[(Y * this.n + X) * 4 + 3] > 128; });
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

// ---- the lands' woods (land 2): birch, Gloamwood, Thornwood, Blossomwood, mangrove
P.birchlog = (t) => { t.fill(hex('#e6e2d6'), 0.04); for (let i = 0; i < 9; i++) { const y = Math.floor(t.r() * 16), x = Math.floor(t.r() * 13), w = 2 + Math.floor(t.r() * 3); for (let k = 0; k < w; k++) t.set(x + k, y, shade(hex('#3a3632'), (t.r() - 0.5) * 0.2)); } t.speckle(hex('#c8c2b4'), 0.08); };
P.birchlog_top = (t) => rings(t, hex('#e0dccf'), hex('#e8d6a8'), hex('#cdb88a'));
P.birchplanks = (t) => planks(t, hex('#dcc896'));
P.birchleaves = (t) => leaves(t, hex('#86b24a'));
P.birchsapling = (t) => { t.clear(); for (let y = 8; y < 16; y++) t.set(7, y, y % 3 ? hex('#e6e2d6') : hex('#3a3632')); t.blob(7, 6, 3, hex('#86b24a'), 0.2); t.blob(9, 9, 1.5, hex('#86b24a'), 0.2); };
P.darklog = (t) => bark(t, hex('#3e2e22'), hex('#261a12'));
P.darklog_top = (t) => rings(t, hex('#2e2018'), hex('#6e4e34'), hex('#54382a'));
P.darkplanks = (t) => planks(t, hex('#5a3e2a'));
P.darkleaves = (t) => leaves(t, hex('#2f5a2a'));
P.darksapling = (t) => sapling(t, hex('#2f5a2a'));
P.acacialog = (t) => { bark(t, hex('#7a6e62'), hex('#5a5048')); for (let i = 0; i < 4; i++) t.set(Math.floor(t.r() * 16), Math.floor(t.r() * 16), hex('#a8583a')); };
P.acacialog_top = (t) => rings(t, hex('#6a5e52'), hex('#d0703e'), hex('#a8542e'));
P.acaciaplanks = (t) => planks(t, hex('#c46a3a'));
P.acacialeaves = (t) => leaves(t, hex('#7a9a34'));
P.acaciasapling = (t) => { t.clear(); for (let y = 8; y < 16; y++) t.set(7 + (y < 11 ? 1 : 0), y, hex('#7a6e62')); t.rect(3, 5, 10, 2, hex('#7a9a34'), 0.15); t.rect(5, 4, 6, 1, hex('#7a9a34'), 0.15); };
P.cherrylog = (t) => bark(t, hex('#4a2e30'), hex('#2e1a1e'));
P.cherrylog_top = (t) => rings(t, hex('#3a2426'), hex('#d8a090'), hex('#b07a6e'));
P.cherryplanks = (t) => planks(t, hex('#e0aaa0'));
P.cherryleaves = (t) => { leaves(t, hex('#f0a8c8')); for (let i = 0; i < 12; i++) t.set(Math.floor(t.r() * 16), Math.floor(t.r() * 16), hex(t.r() < 0.5 ? '#ffd8ea' : '#d8789e')); };
P.cherrysapling = (t) => sapling(t, hex('#f0a8c8'));
P.mangrovelog = (t) => bark(t, hex('#6a4a36'), hex('#4a3020'));
P.mangrovelog_top = (t) => rings(t, hex('#5a3e2c'), hex('#a8604a'), hex('#84483a'));
P.mangroveplanks = (t) => planks(t, hex('#8e4a3a'));
P.mangroveleaves = (t) => leaves(t, hex('#4a8a3a'));
P.mangrovesapling = (t) => { sapling(t, hex('#4a8a3a')); t.set(5, 15, hex('#6a4a36')); t.set(6, 14, hex('#6a4a36')); t.set(9, 15, hex('#6a4a36')); t.set(8, 14, hex('#6a4a36')); };

// ---- the lands' ground and plants
P.redsand = (t) => { t.fill(hex('#c4683a'), 0.06).speckle(hex('#a8502a'), 0.1).speckle(hex('#dc8a56'), 0.06); };
const BANDS = [['#b8643e', '#a0502e'], ['#d8b07a', '#c49862'], ['#8a4a3a', '#743a2e'], ['#e0cdb4', '#c8b49a']];
BANDS.forEach(([c, d], i) => { P['bandclay' + i] = (t) => { t.fill(hex(c), 0.04); for (let y = 0; y < T; y++) if (y % 5 === 2 || t.r() < 0.06) for (let x = 0; x < T; x++) if (t.r() < 0.85) t.set(x, y, shade(hex(d), (t.r() - 0.5) * 0.08)); }; });
P.granite = (t) => { t.fill(hex('#9a8e8a'), 0.06).speckle(hex('#c8b8b0'), 0.12).speckle(hex('#5a5250'), 0.12).speckle(hex('#d89a8a'), 0.05); };
P.mud = (t) => { t.fill(hex('#4a3a2e'), 0.08).speckle(hex('#3a2c22'), 0.15); for (let i = 0; i < 3; i++) t.blob(t.r() * 16, t.r() * 16, 1.2, hex('#5e4a3a'), 0.1); };
P.packedice = (t) => { t.fill(hex('#a8c8ec'), 0.03); for (let i = 0; i < 6; i++) { const x = Math.floor(t.r() * 14), y = Math.floor(t.r() * 14); t.set(x, y, hex('#e4f0fc')); t.set(x + 1, y + 1, hex('#e4f0fc')); } t.speckle(hex('#8cb0dc'), 0.06); };
P.blueice = (t) => { t.fill(hex('#5c94dc'), 0.04); for (let i = 0; i < 4; i++) { const x = Math.floor(t.r() * 12), y = Math.floor(t.r() * 12); for (let k = 0; k < 4; k++) t.set(x + k, y + (k >> 1), hex('#a8d0fc')); } };
P.moss = (t) => { t.fill(hex('#4e8a34'), 0.12).speckle(hex('#6aa844'), 0.12).speckle(hex('#3a6a28'), 0.1); };
P.moss_side = (t) => { P.dirt(t); for (let x = 0; x < T; x++) { const d = 3 + Math.floor(t.r() * 3); for (let y = 0; y < d; y++) t.set(x, y, shade(hex('#4e8a34'), (t.r() - 0.5) * 0.2)); } };
P.heather = (t) => { t.clear(); for (let b = 0; b < 7; b++) { const x0 = 2 + Math.floor(t.r() * 12), h = 4 + Math.floor(t.r() * 7); for (let y = 0; y < h; y++) t.set(x0, 15 - y, hex(y > h - 4 ? (t.r() < 0.6 ? '#9a5ab0' : '#c88ad8') : '#4a5a32')); } };
P.petals = (t) => { t.clear(); for (let i = 0; i < 26; i++) { const x = Math.floor(t.r() * 15), y = Math.floor(t.r() * 15); t.set(x, y, hex(t.r() < 0.5 ? '#f4b0d0' : '#e888b4')); if (t.r() < 0.4) t.set(x + 1, y, hex('#ffd8ea')); } };
P.petals_side = (t) => { t.clear(); for (let x = 0; x < T; x++) if (t.r() < 0.5) t.set(x, 15, hex('#f4b0d0')); };
P.lilypad = (t) => { t.clear(); t.blob(7.5, 7.5, 6, hex('#3e8a3a'), 0.12); for (let k = 0; k < 6; k++) t.set(8 + k, 8, 0); for (let k = 0; k < 6; k++) t.d[((8) * t.n + 8 + k) * 4 + 3] = 0; t.set(5, 5, hex('#5aa84e')); t.set(4, 9, hex('#f0e0f0')); t.set(5, 9, hex('#e8a8d0')); };
P.lilypad_side = (t) => { t.clear(); for (let x = 2; x < 14; x++) t.set(x, 15, hex('#3e8a3a')); };
P.vine = (t) => { t.clear(); for (let s = 0; s < 4; s++) { let x = 2 + s * 4 + Math.floor(t.r() * 2); for (let y = 0; y < T; y++) { if (t.r() < 0.25) x += t.r() < 0.5 ? -1 : 1; x = Math.max(0, Math.min(15, x)); t.set(x, y, hex('#3e7a2a')); if (t.r() < 0.3) t.set(Math.min(15, x + 1), y, hex('#5a9a3a')); } } };
P.cane = (t) => { t.clear(); for (const x0 of [3, 8, 12]) for (let y = 0; y < T; y++) { t.set(x0, y, hex(y % 5 === 0 ? '#7a9a3e' : '#9ac85a')); t.set(x0 + 1, y, hex('#7aa848')); } t.set(2, 6, hex('#9ac85a')); t.set(10, 10, hex('#9ac85a')); };
const CORALS = [['#e8586a', '#ff8a96'], ['#f0a032', '#ffd06a'], ['#a85ad8', '#d08af0'], ['#3ab0c8', '#7ae0f0']];
CORALS.forEach(([c, l], i) => { P['coral' + i] = (t) => { t.fill(hex(c), 0.08); for (let n = 0; n < 14; n++) { const x = Math.floor(t.r() * 15), y = Math.floor(t.r() * 15); t.set(x, y, hex(l)); t.set(x + 1, y, shade(hex(c), -0.25)); } }; });
P.tallgrass = (t) => plant(t, null, () => {
  for (let b = 0; b < 12; b++) {
    let x = 1 + t.r() * 14; const hgt = 9 + Math.floor(t.r() * 7); const lean = (t.r() - 0.5) * 0.5;
    for (let y = 0; y < hgt; y++) { t.set(Math.max(0, Math.min(15, Math.floor(x))), 15 - y, shade(TURF, -0.1 + y * 0.025 + (t.r() - 0.5) * 0.1)); x += lean; }
  }
});
P.melon = (t) => { t.fill(hex('#5a9a2e'), 0.05); for (const x of [1, 5, 9, 13]) for (let y = 0; y < T; y++) { t.set(x, y, hex('#3a6a1e')); t.set(x + 1, y, hex('#447a24')); } };
P.melon_top = (t) => { t.fill(hex('#5a9a2e'), 0.05); t.blob(7.5, 7.5, 2, hex('#3a6a1e'), 0.05); t.set(7, 7, hex('#6b4a2e')); };
P.woodcap = (t) => { t.clear(); for (const [x, y, r] of [[5, 9, 3], [11, 11, 2.2]]) { for (let k = Math.round(y); k < 16; k++) t.set(x, k, hex('#e8dcc4')); t.blob(x, y, r, hex('#9a6a3e'), 0.1); t.set(x - 1, y - 1, hex('#c89a6a')); } };
P.melonslice = (t) => { t.clear(); for (let y = 4; y < 14; y++) for (let x = 2; x < 14; x++) { const d = Math.hypot(x - 8, y - 4); if (y >= 4 && d < 9.5) t.set(x, y, hex(d > 8.3 ? '#3a7a24' : d > 7.4 ? '#d8f0b0' : '#e84a4a')); } for (const [x, y] of [[6, 7], [9, 8], [7, 10], [10, 6]]) t.set(x, y, hex('#2a1a1a')); t.outline(hex('#1e3a14')); };
P.woodcapstew = (t) => { t.clear().rect(3, 8, 10, 4, hex('#8a6038'), 0.05); t.rect(4, 12, 8, 2, hex('#6b4a2e'), 0.05); t.rect(4, 7, 8, 2, hex('#a8784a'), 0.1); t.set(6, 7, hex('#e8dcc4')); t.set(9, 7, hex('#c89a6a')); t.outline(hex('#3e2614')); };
// ---- land 3: volcanoes, geysers, salt flats, star craters, the caves
P.basalt = (t) => { t.fill(hex('#4a4a52'), 0.06); for (const x of [0, 5, 10, 15]) for (let y = 0; y < T; y++) t.set(x, y, shade(hex('#34343a'), (t.r() - 0.5) * 0.1)); for (let y = 0; y < T; y += 6) for (let x = 0; x < T; x++) if (t.r() < 0.5) t.set(x, y + Math.floor(t.r() * 2), hex('#3c3c44')); t.speckle(hex('#5c5c66'), 0.06); };
P.basalt_top = (t) => {
  t.fill(hex('#505058'), 0.05);
  // six-sided column tops
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const u = (x + (Math.floor(y / 5) % 2) * 3) % 6, v = y % 5; if (u === 0 || v === 0) t.set(x, y, shade(hex('#34343c'), (t.r() - 0.5) * 0.1)); }
  t.speckle(hex('#62626c'), 0.05);
};
P.obsidian = (t) => { t.fill(hex('#1e1626'), 0.12).speckle(hex('#3a2a4e'), 0.12); for (let i = 0; i < 4; i++) { const x = Math.floor(t.r() * 13), y = Math.floor(t.r() * 13); t.set(x, y, hex('#8a6ab8')); t.set(x + 1, y + 1, hex('#5a4280')); } };
P.lava = (t) => {
  t.fill(hex('#e85a12'), 0.08);
  for (let i = 0; i < 6; i++) { let x = t.r() * 16, y = t.r() * 16; for (let k = 0; k < 10; k++) { t.set(Math.floor(x), Math.floor(y), hex(k % 3 ? '#ffb030' : '#fff070')); x += t.r() * 2 - 1; y += t.r() * 1.4 - 0.7; } }
  for (let i = 0; i < 5; i++) t.blob(t.r() * 16, t.r() * 16, 1, hex('#a8300c'), 0.1);
};
P.sinter = (t) => { t.fill(hex('#d8c8a8'), 0.05); for (let y = 0; y < T; y++) if (y % 4 === 3) for (let x = 0; x < T; x++) t.set(x, y, shade(hex('#c89a62'), (t.r() - 0.5) * 0.15)); t.speckle(hex('#e8a050'), 0.06); };
P.sinter_top = (t) => { t.fill(hex('#e6dcc4'), 0.05).speckle(hex('#d6c8a6'), 0.2).speckle(hex('#f2ecdc'), 0.12); for (let i = 0; i < 3; i++) t.blob(t.r() * 16, t.r() * 16, 1.4, hex('#d8b07a'), 0.12); t.speckle(hex('#b8d0c4'), 0.03); };   // pale mineral crust, a few rusty stains
P.saltcrust = (t) => {
  t.fill(hex('#f2eee6'), 0.03);
  // cracked into tiles by the sun
  const pts = [[2, 3], [9, 1], [14, 6], [6, 9], [12, 13], [3, 14]];
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const d = pts.map(([a, b]) => Math.min(Math.hypot(x - a, y - b), Math.hypot(x - a - 16, y - b), Math.hypot(x - a, y - b - 16), Math.hypot(x - a + 16, y - b), Math.hypot(x - a, y - b + 16))).sort((p, q) => p - q);
    if (d[1] - d[0] < 0.9) t.set(x, y, hex('#d4ccbc'));
  }
  t.speckle(hex('#ffffff'), 0.08);
};
P.saltcrust_side = (t) => { P.sand(t); for (let x = 0; x < T; x++) { const d = 2 + Math.floor(t.r() * 2); for (let y = 0; y < d; y++) t.set(x, y, shade(hex('#f2eee6'), -(t.r() * 0.06))); } };
P.skyironore = (t) => { t.fill(hex('#3a3440'), 0.1).speckle(hex('#2a2430'), 0.1); for (let i = 0; i < 6; i++) { const x = 2 + t.r() * 12, y = 2 + t.r() * 12; t.blob(x, y, 1.1, hex('#7ab4e8'), 0.1); t.set(Math.floor(x), Math.floor(y), hex('#e0f4ff')); } };
P.starrock = (t) => { t.fill(hex('#4a3e38'), 0.12).speckle(hex('#2e2622'), 0.15); for (let i = 0; i < 7; i++) t.set(Math.floor(t.r() * 16), Math.floor(t.r() * 16), hex('#b8c8d8')); for (let i = 0; i < 3; i++) t.blob(t.r() * 16, t.r() * 16, 1.2, hex('#6a4a3a'), 0.1); };
P.dripstone = (t) => { t.fill(hex('#8c7a66'), 0.07).speckle(hex('#a89480'), 0.14).speckle(hex('#6e604f'), 0.12); for (let y = 2; y < T; y += 5) for (let x = 0; x < T; x++) if (t.r() < 0.7) t.set(x, y + (t.r() < 0.3 ? 1 : 0), shade(hex('#7a6856'), (t.r() - 0.5) * 0.1)); };   // banded stone, not grain
function spike(t, down) {
  t.clear();
  for (let y = 0; y < T; y++) {
    const k = down ? 15 - y : y, w = Math.max(0, Math.round((k + 1) / 16 * 6));
    for (let x = 8 - w; x < 8 + w; x++) t.set(x, y, shade(hex('#9a7e62'), (x < 8 ? 0.12 : -0.12) + (t.r() - 0.5) * 0.1 + (x === 8 - w ? 0.1 : 0)));
  }
  t.set(7, down ? 15 : 0, hex('#c8b090'));
}
P.stalagmite = (t) => spike(t, false);
P.stalactite = (t) => spike(t, true);
P.glowvine = (t) => {
  t.clear();
  for (const x0 of [4, 10]) { let x = x0; for (let y = 0; y < T; y++) { if (t.r() < 0.2) x += t.r() < 0.5 ? -1 : 1; t.set(x, y, hex('#3e6a2a')); if (t.r() < 0.3) t.set(x + 1, y, hex('#5a8a3a')); if (y % 5 === 3) { t.set(x + 1, y + 1, hex('#ffb83a')); t.set(x + 2, y + 1, hex('#ffe07a')); t.set(x + 1, y + 2, hex('#ff9a2a')); } } }
};
P.roots = (t) => { t.clear(); for (let s = 0; s < 6; s++) { let x = 1 + s * 2.5 + t.r(); const len = 6 + Math.floor(t.r() * 10); for (let y = 0; y < len; y++) { x += (t.r() - 0.5) * 0.8; t.set(Math.floor(x), y, shade(hex('#8a6a4a'), (t.r() - 0.5) * 0.2)); } } };
P.crystalbud = (t) => {
  t.clear();
  for (const [x0, h, c] of [[3, 7, '#c8a0ff'], [7, 11, '#a8e0ff'], [11, 6, '#e0b0ff']]) for (let y = 16 - h; y < 16; y++) { const w = y < 16 - h + 2 ? 1 : 2; for (let x = x0; x < x0 + w; x++) t.set(x, y, shade(hex(c), (x === x0 ? 0.3 : 0) + (t.r() - 0.5) * 0.1)); }
};
P.skyiron = (t) => { t.clear(); t.sprite(['   aaaa   ', '  abbbba  ', ' abccbbba ', 'abcbbbbbba', 'abbbbbbbba', ' abbbbbba ', '  aaaaaa  '], pal({ a: '#2a4a6a', b: '#7ab4e8', c: '#e8f6ff' }), 3, 5); };
P.glowberries = (t) => { t.clear(); for (const [x, y] of [[6, 8], [9, 7], [8, 10], [5, 11], [10, 10]]) { t.blob(x, y, 1.6, hex('#ffa830'), 0.1); t.set(x - 1, y - 1, hex('#fff0a0')); } t.line([[8, 3], [8, 4], [7, 5], [9, 5]], hex('#3e6a2a')); };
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
// the Pet Bed (pets.js): a round cushion in a wicker rim
P.petbed_top = (t) => { t.fill(hex('#9a6a3a'), 0.06); for (let y = 2; y < 14; y++) for (let x = 2; x < 14; x++) if ((x - 7.5) ** 2 + (y - 7.5) ** 2 < 34) t.set(x, y, shade(hex('#c84a4a'), ((x * 7 + y * 3) % 5) * 0.02 - 0.04)); for (let i = 4; i < 12; i++) t.set(i, 7, shade(hex('#c84a4a'), -0.18)); };
P.petbed_side = (t) => { t.fill(hex('#9a6a3a'), 0.06); for (let x = 0; x < T; x++) for (let y = 0; y < T; y++) if ((x + (y >> 1)) % 3 === 0) t.set(x, y, hex('#7a5028')); for (let x = 0; x < T; x++) t.set(x, 10, hex('#c84a4a')); };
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
// ---------------------------------------------------------------- places (sites.js)
const IRON = hex('#8f969e'), TIE = hex('#7a5232');
function railTile(t, look) {
  t.clear();
  if (look < 2) {                                   // straight: bars along the run, ties across it
    const ns = look === 0;
    for (const a of [1, 5, 9, 13]) for (let b = 1; b < 15; b++) { const c = shade(TIE, (t.r() - 0.5) * 0.15 + (b === 1 || b === 14 ? -0.2 : 0)); ns ? t.set(b, a, c) : t.set(a, b, c); ns ? t.set(b, a + 1, shade(c, -0.15)) : t.set(a + 1, b, shade(c, -0.15)); }
    for (let a = 0; a < 16; a++) for (const b of [3, 12]) { ns ? t.set(b, a, IRON) : t.set(a, b, IRON); ns ? t.set(b + 1, a, shade(IRON, -0.3)) : t.set(a, b + 1, shade(IRON, -0.3)); }
    return;
  }
  const [cx, cy] = [[16, 0], [0, 0], [16, 16], [0, 16]][look - 2];   // ne, nw, se, sw: the corner it bends round
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.hypot(dx, dy);
    const ang = Math.atan2(Math.abs(dy), Math.abs(dx)) * 180 / Math.PI;
    if (d > 2 && d < 15 && ang % 22.5 < 7) t.set(x, y, shade(TIE, (t.r() - 0.5) * 0.15));
    if (Math.abs(d - 4) < 0.8 || Math.abs(d - 12) < 0.8) t.set(x, y, IRON);
    else if (Math.abs(d - 4.9) < 0.45 || Math.abs(d - 12.9) < 0.45) t.set(x, y, shade(IRON, -0.3));
  }
}
['rail_ns', 'rail_ew', 'rail_ne', 'rail_nw', 'rail_se', 'rail_sw'].forEach((n, i) => { P[n] = (t) => railTile(t, i); });
P.barrel_side = (t) => {
  for (let x = 0; x < T; x++) { const c = shade(hex('#9a6a3a'), (x % 4 === 0 ? -0.25 : 0) + (t.r() - 0.5) * 0.06); for (let y = 0; y < T; y++) t.set(x, y, shade(c, (t.r() - 0.5) * 0.05)); }
  for (const y of [2, 3, 12, 13]) for (let x = 0; x < T; x++) t.set(x, y, shade(hex('#4a4d52'), y % 2 ? -0.2 : 0));
};
P.barrel_top = (t) => {
  planks(t, hex('#a8743e'));
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const d = Math.hypot(x - 7.5, y - 7.5); if (d > 6.5) t.set(x, y, hex('#4a4d52')); }
};
P.cobweb = (t) => {
  t.clear();
  const c = hex('#e8eaee');
  for (let i = 0; i < 16; i++) { t.set(i, i, c, 200); t.set(15 - i, i, c, 200); t.set(i, 8, c, 170); t.set(8, i, c, 170); }
  for (const r of [3, 6]) for (let a = 0; a < 32; a++) { const x = Math.round(8 + Math.cos(a / 5.1) * r), y = Math.round(8 + Math.sin(a / 5.1) * r); t.set(x, y, c, 180); }
};
P.bell = (t) => {
  t.clear();
  for (let y = 7; y < 16; y++) { const w = y < 9 ? 2 : y < 14 ? 3 : 3; for (let x = 8 - w; x < 8 + w; x++) t.set(x, y, shade(hex('#e0b040'), (x < 8 ? 0.15 : -0.15) + (y === 14 ? -0.3 : 0))); }
  t.rect(5, 15, 6, 1, hex('#a07820'), 0); t.rect(7, 5, 2, 2, hex('#4a4d52'), 0);
};
P.bell_top = (t) => { t.fill(hex('#c89a30'), 0.06); t.rect(6, 6, 4, 4, hex('#4a4d52'), 0); };
const STRAW = hex('#d8b850');
P.hay_side = (t) => { for (let x = 0; x < T; x++) for (let y = 0; y < T; y++) t.set(x, y, shade(STRAW, ((x * 7 + y * 3) % 5 === 0 ? -0.18 : 0) + (t.r() - 0.5) * 0.12)); for (const y of [3, 12]) for (let x = 0; x < T; x++) t.set(x, y, hex('#8a5a2a')); };
P.hay_top = (t) => { t.fill(STRAW, 0.15); for (let i = 0; i < 40; i++) { const a = t.r() * 6.28, r = t.r() * 7; t.set(Math.round(8 + Math.cos(a) * r), Math.round(8 + Math.sin(a) * r), shade(STRAW, -0.2)); } };
P.path_top = (t) => { t.fill(mix(DIRT, hex('#b89a6a'), 0.45), 0.08); for (let i = 0; i < 10; i++) t.blob(t.r() * 16, t.r() * 16, 0.8, hex('#9a8a78'), 0.1); };
P.campfire = (t) => { t.clear(); for (const y of [12, 13, 14]) for (let x = 2; x < 14; x++) t.set(x, y, shade(hex('#6b4a2e'), y === 12 ? 0.1 : -0.1)); t.rect(4, 10, 8, 2, hex('#2a2420'), 0.1); };
P.campfire_top = (t) => {
  t.clear();
  for (let i = 2; i < 14; i++) { t.set(i, 7, hex('#6b4a2e')); t.set(i, 8, hex('#4f3520')); t.set(7, i, hex('#7a5232')); t.set(8, i, hex('#5a3d22')); }
  t.blob(7.5, 7.5, 2.5, hex('#ff8a2a'), 0.25); t.blob(7.5, 7.5, 1.2, hex('#ffe07a'), 0.1);
};
P.crystal = (t) => {
  t.clear();
  for (const [x0, h, c] of [[2, 10, '#b78cf0'], [6, 14, '#9ad8f0'], [10, 9, '#c8a8ff'], [12, 6, '#8ac8e8']]) {
    for (let y = 16 - h; y < 16; y++) { const w = y < 16 - h + 2 ? 1 : 2; for (let x = x0; x < x0 + w; x++) t.set(x, y, shade(hex(c), (x === x0 ? 0.25 : -0.05) + (t.r() - 0.5) * 0.1)); }
  }
};
P.geode = (t) => { t.fill(hex('#a8a0b0'), 0.08); for (let i = 0; i < 7; i++) t.blob(t.r() * 16, t.r() * 16, 1, hex('#8a8094'), 0.08); for (let i = 0; i < 4; i++) t.set(Math.floor(t.r() * 16), Math.floor(t.r() * 16), hex('#d8c8f0')); };
P.mushstem = (t) => { for (let x = 0; x < T; x++) { const c = shade(hex('#e6dcc4'), (x % 5 === 0 ? -0.1 : 0)); for (let y = 0; y < T; y++) t.set(x, y, shade(c, (t.r() - 0.5) * 0.08)); } };
P.mushstem_top = (t) => { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const d = Math.hypot(x - 7.5, y - 7.5); t.set(x, y, shade(hex('#d8ccb0'), Math.floor(d) % 3 === 0 ? -0.12 : 0)); } };
P.mushcap = (t) => { t.fill(hex('#b8302a'), 0.08); for (let i = 0; i < 5; i++) t.blob(1.5 + t.r() * 13, 1.5 + t.r() * 13, 1.3, hex('#f0e8d8'), 0.05); };
// the fourth batch: the Enchanting Table, glowcaps and lamp stones, carved stone
P.ench_side = (t) => { bricks(t, hex('#3a3448'), hex('#241f30'), 8, 8); t.rect(0, 0, 16, 3, hex('#7a2a3a'), 0.08); for (let x = 1; x < 16; x += 3) t.set(x, 3, hex('#d8b040')); };
P.ench_top = (t) => {
  t.fill(hex('#7a2a3a'), 0.06);
  for (let i = 0; i < 16; i++) { t.set(i, 0, hex('#d8b040')); t.set(i, 15, hex('#d8b040')); t.set(0, i, hex('#d8b040')); t.set(15, i, hex('#d8b040')); }
  t.rect(3, 4, 10, 8, hex('#f0e4c4'), 0.03); for (let y = 4; y < 12; y++) t.set(8, y, hex('#b8a888'));
  for (const y of [5, 7, 9]) { t.rect(4, y, 3, 1, hex('#6a5aa8'), 0.2); t.rect(9, y, 3, 1, hex('#6a5aa8'), 0.2); }
  for (const [x, y] of [[2, 2], [13, 2], [2, 13], [13, 13]]) t.set(x, y, hex('#9ae8ff'));
};
P.glowcap = (t) => { t.fill(hex('#2a7a8a'), 0.08); for (let i = 0; i < 7; i++) t.blob(1.5 + t.r() * 13, 1.5 + t.r() * 13, 1.2 + t.r() * 0.8, hex('#8affe8'), 0.08); t.speckle(hex('#e8fff8'), 0.04, 0); };
P.lampstone = (t) => { bricks(t, hex('#8f949b'), hex('#5c6067'), 8, 8); t.rect(4, 4, 8, 8, hex('#bfeeff'), 0.06); t.rect(6, 6, 4, 4, hex('#f4ffff'), 0.02); for (const [x, y] of [[4, 4], [11, 4], [4, 11], [11, 11]]) t.set(x, y, hex('#5c6067')); };
P.lampstone_top = (t) => { t.fill(hex('#8f949b'), 0.05); t.blob(7.5, 7.5, 5, hex('#bfeeff'), 0.05); t.blob(7.5, 7.5, 2.5, hex('#f4ffff'), 0.02); };
const carving = (t, base, dark, sun) => {
  t.fill(base, 0.05);
  for (let i = 0; i < 16; i++) { t.set(i, 0, dark); t.set(i, 15, dark); t.set(0, i, dark); t.set(15, i, dark); }
  if (sun) {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const d = Math.hypot(x - 7.5, y - 7.5); if (d > 2 && d < 3.3) t.set(x, y, dark); }
    for (let a = 0; a < 8; a++) { const c = Math.cos(a * Math.PI / 4), s = Math.sin(a * Math.PI / 4); for (let r = 4.5; r < 6.5; r++) t.set(Math.round(7.5 + c * r), Math.round(7.5 + s * r), dark); }
    t.set(7, 7, shade(base, 0.2)); t.set(8, 8, shade(base, 0.2));
  } else {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const a = Math.hypot(x - 7.5, y - 7.5), b = Math.hypot(x - 10, y - 6); if (a < 5.2 && a > 4 && b > 4.6) t.set(x, y, dark); if (a < 4 && b > 4.6) t.set(x, y, shade(dark, 0.25)); }
  }
};
P.carve_sun = (t) => carving(t, hex('#8f949b'), hex('#4c5057'), true);
P.carve_moon = (t) => carving(t, hex('#8f949b'), hex('#4c5057'), false);
P.carve_sandsun = (t) => carving(t, hex('#d6bd7e'), hex('#8a6a34'), true);
P.carve_sandmoon = (t) => carving(t, hex('#d6bd7e'), hex('#8a6a34'), false);
// the eras' building blocks (defs.js 310-329, eras/)
const plasterT = (t, c, k = 0.04) => { t.fill(c, k); for (let i = 0; i < 10; i++) t.set(Math.floor(t.r() * 16), Math.floor(t.r() * 16), shade(c, -0.08 - t.r() * 0.06)); for (let i = 0; i < 6; i++) t.set(Math.floor(t.r() * 16), Math.floor(t.r() * 16), shade(c, 0.08)); };
P.plaster = (t) => plasterT(t, hex('#e8e2d4'));
P.ochreplaster = (t) => plasterT(t, hex('#d8a456'));
P.lacquer = (t) => { planks(t, hex('#b0302a')); for (let x = 0; x < T; x++) { t.set(x, 0, hex('#5a1410')); t.set(x, 15, hex('#5a1410')); } for (let y = 0; y < T; y++) { t.set(0, y, hex('#d8b04a')); t.set(15, y, hex('#7a2018')); } };
const tilesT = (t, c, dark) => { t.fill(c, 0.05); for (let y = 0; y < T; y += 4) { const off = (y / 4) % 2 ? 2 : 0; for (let x = 0; x < T; x++) { t.set(x, y + 3, shade(dark, (t.r() - 0.5) * 0.1)); if ((x + off) % 4 === 0) { t.set(x, y, shade(dark, 0.1)); t.set(x, y + 1, shade(dark, 0.2)); } } for (let x = 0; x < T; x++) t.set(x, y + 1, shade(c, 0.12)); } };
P.rooftile = (t) => tilesT(t, hex('#b45a34'), hex('#7a3418'));
P.slatetile = (t) => tilesT(t, hex('#5c6470'), hex('#363c46'));
P.jadetile = (t) => tilesT(t, hex('#3f8a5e'), hex('#1e5236'));
P.inktile = (t) => tilesT(t, hex('#34363e'), hex('#16171c'));
P.marble = (t) => { t.fill(hex('#ecebe6'), 0.03); for (let i = 0; i < 3; i++) { let x = Math.floor(t.r() * 16), y = 0; while (y < 16) { t.set(x, y, hex('#c4c2ba')); y++; x = Math.max(0, Math.min(15, x + Math.floor(t.r() * 3) - 1)); } } };
P.column = (t) => { t.fill(hex('#ecebe6'), 0.03); for (const x of [1, 4, 7, 10, 13]) for (let y = 0; y < T; y++) { t.set(x, y, hex('#c8c6be')); t.set(x + 1, y, hex('#f8f8f4')); } };
P.marblebrick = (t) => bricks(t, hex('#e6e4dc'), hex('#b4b2aa'), 8, 8);
P.mudbrick = (t) => bricks(t, hex('#9a7048'), hex('#6e4e30'), 4, 8);
P.glyphstone = (t) => {
  t.fill(hex('#dcc488'), 0.04);
  for (let x = 0; x < T; x++) { t.set(x, 0, hex('#2e6aa8')); t.set(x, 1, hex('#c8a040')); t.set(x, 14, hex('#c8a040')); t.set(x, 15, hex('#2e6aa8')); }
  // a figure in profile, a sun disc and a reed: painted, our own shapes
  t.rect(3, 5, 2, 7, hex('#a0402a')); t.rect(3, 3, 2, 2, hex('#3a2a20')); t.set(5, 4, hex('#3a2a20')); t.rect(2, 7, 1, 3, hex('#c8a040'));
  t.blob(10.5, 5.5, 1.8, hex('#d84a20'), 0); t.rect(10, 8, 1, 5, hex('#2e8a5a')); t.set(9, 9, hex('#2e8a5a')); t.set(11, 10, hex('#2e8a5a'));
};
P.cobbles = (t) => { t.fill(hex('#6e6a64'), 0.03); for (let y = 1; y < 16; y += 4) for (let x = (y % 8 === 1 ? 1 : 3); x < 16; x += 4) t.blob(x, y, 1.6, shade(hex('#9a948a'), (t.r() - 0.5) * 0.2), 0.05); };
P.flagstone = (t) => { t.fill(hex('#a8a49a'), 0.05); for (let x = 0; x < T; x++) { t.set(x, 7, hex('#76726a')); t.set(x, 15, hex('#76726a')); } for (let y = 0; y < 7; y++) t.set(5, y, hex('#76726a')); for (let y = 8; y < 15; y++) t.set(11, y, hex('#76726a')); };
P.timberframe = (t) => { plasterT(t, hex('#eae2cc')); const b = hex('#4a3020'); for (let i = 0; i < T; i++) { t.set(0, i, b); t.set(1, i, b); t.set(i, 0, b); t.set(i, 15, b); t.set(i, 14, b); t.set(i, i, b); if (i < 15) t.set(i + 1, i, b); } };
P.paperscreen = (t) => { t.fill(hex('#f4ecd8'), 0.02); const f = hex('#6a4a2a'); for (let i = 0; i < T; i++) { t.set(0, i, f); t.set(15, i, f); t.set(i, 0, f); t.set(i, 15, f); t.set(5, i, f); t.set(10, i, f); t.set(i, 5, f); t.set(i, 10, f); } };
P.jade = (t) => { t.fill(hex('#4aa07a'), 0.06).speckle(hex('#8ad0aa'), 0.08).speckle(hex('#2a6a4c'), 0.1); };
P.relief = (t) => {
  bricks(t, hex('#8a9088'), hex('#5a5e58'), 16, 16);
  const d = hex('#4e544c');
  // a coiled pattern and steps, carved: our own design
  for (const [x, y] of [[3, 3], [4, 3], [5, 3], [6, 3], [6, 4], [6, 5], [6, 6], [5, 6], [4, 6], [4, 5], [10, 3], [11, 3], [12, 3], [12, 4], [12, 5], [11, 5], [10, 5], [10, 6], [10, 7], [11, 7], [12, 7]]) t.set(x, y, d);
  for (let i = 0; i < 4; i++) for (let x = 2 + i * 3; x < 14; x++) t.set(x, 13 - i * 1, d);
};
P.tatami = (t) => { t.fill(hex('#c8c08a'), 0.03); for (let y = 0; y < T; y += 2) for (let x = 0; x < T; x++) t.set(x, y, hex('#b4ac76')); for (let y = 0; y < T; y++) { t.set(0, y, hex('#3a4a3a')); t.set(15, y, hex('#3a4a3a')); } };
P.tatami_side = (t) => { t.fill(hex('#b4ac76'), 0.03); for (let x = 0; x < T; x++) for (let y = 0; y < 3; y++) t.set(x, y, hex('#3a4a3a')); };
P.giltstone = (t) => { t.fill(hex('#e0be5a'), 0.04); for (let x = 0; x < T; x++) { t.set(x, 0, hex('#a07a24')); t.set(x, 15, hex('#a07a24')); } for (let y = 0; y < T; y++) { t.set(0, y, hex('#a07a24')); t.set(15, y, hex('#a07a24')); } t.speckle(hex('#fff0b0'), 0.06); };
// the deep realms (land 5): deepstone bricks, the heart crystal, rope bridge planks, glowroot, spore loam
P.cavebrick = (t) => { bricks(t, hex('#4a5060'), hex('#262a34'), 5, 8); t.speckle(hex('#6a7488'), 0.04, 0); };
P.heartcrystal = (t) => {
  // pale violet-white (it glows: warm lamplight on it stays pale, not green), bright facets, deeper edges
  t.fill(hex('#cdb8ff'), 0.05);
  for (let i = 0; i < 5; i++) { const x0 = Math.floor(t.r() * 14); for (let y = 0; y < T; y++) { const x = (x0 + Math.floor(y / 3)) % 16; t.set(x, y, hex('#ffffff')); t.set((x + 1) % 16, y, hex('#ebe0ff')); } }
  for (let y = 0; y < T; y++) { t.set(0, y, hex('#8a6ae0')); t.set(15, y, hex('#8a6ae0')); }
  for (let x = 0; x < T; x++) { t.set(x, 0, hex('#8a6ae0')); t.set(x, 15, hex('#8a6ae0')); }
};
P.ropeplank = (t) => { planks(t, hex('#9a7446')); for (let x = 0; x < T; x++) for (const y of [3, 12]) { t.set(x, y, hex((x & 1) ? '#d8c08a' : '#b89a60')); } };
for (let s = 0; s < 4; s++) P[`glowroot${s}`] = (t) => {
  stalks(t, Math.min(s, 2), hex('#2f6a6a'), null);
  if (s >= 1) for (const x of [3, 8, 12]) { t.blob(x, 13.5, 0.8 + s * 0.45, hex(s === 3 ? '#8affd8' : '#4ac8a8'), 0.1); if (s === 3) t.set(x, 12, hex('#e8fff8')); }
};
P.glowroot = (t) => { t.clear(); for (let i = 0; i < 8; i++) t.blob(6 + i * 0.6, 12 - i * 0.9, 2.3 - i * 0.18, hex('#5ae0c0'), 0.06); for (const [x, y] of [[7, 9], [9, 7], [10, 10]]) t.set(x, y, hex('#e8fff8')); for (const [x, y] of [[11, 3], [12, 2], [13, 1], [12, 4], [14, 3], [13, 5]]) t.set(x, y, hex('#2f6a6a')); };
// pastimes (pastimes/AGENTS.md): the waystone, the noticeboard, the stove, garden crops, fruit trees, dishes
P.waystone = (t) => { bricks(t, hex('#8f949b'), hex('#5c6067'), 8, 8); for (const [x, y] of [[7, 3], [8, 4], [7, 5], [8, 6], [6, 7], [9, 7], [7, 8], [8, 9], [7, 10], [8, 11], [7, 12]]) { t.set(x, y, hex('#9ae8ff')); t.set(x + 1, y, hex('#4ab0d8')); } };
P.waystone_top = (t) => { t.fill(hex('#8f949b'), 0.05); t.blob(7.5, 7.5, 3.2, hex('#5ac8f0'), 0.1); t.set(7, 6, hex('#e8fbff')); t.outline(hex('#5c6067')); };
P.noticeboard = (t) => { planks(t, hex('#a8824e')); const papers = [[1, 2, 6, 5, '#f0e8d0'], [9, 1, 5, 6, '#e8dcc0'], [2, 9, 5, 5, '#f4ecd8'], [9, 9, 6, 5, '#efe0b8']];
  for (const [x0, y0, w, h, c] of papers) { t.rect(x0, y0, w, h, hex(c), 0.03); for (let y = y0 + 1; y < y0 + h - 1; y += 2) for (let x = x0 + 1; x < x0 + w - 1; x++) if (t.r() < 0.7) t.set(x, y, hex('#6a5a48')); t.set(x0 + (w >> 1), y0, hex('#c03020')); } };
P.stove = (t) => { bricks(t, hex('#7a7c82'), hex('#4a4c50'), 4, 8); t.rect(3, 7, 10, 7, hex('#2a2224'), 0.05); for (let x = 4; x < 12; x++) { t.set(x, 12, hex(x & 1 ? '#ff9a2a' : '#ffd060')); t.set(x, 11, hex(x % 3 ? '#e85a1a' : '#ff9a2a')); } t.rect(3, 6, 10, 1, hex('#5a5c62'), 0); };
P.stove_top = (t) => { t.fill(hex('#3a3c42'), 0.05); for (const [cx, cy] of [[4.5, 4.5], [11, 11]]) { t.blob(cx, cy, 2.6, hex('#26262a'), 0.05); t.blob(cx, cy, 1.2, hex('#e85a1a'), 0.1); } };
const gardenCrop = (stage, leaf, fruit, kind) => (t) => {
  stalks(t, Math.min(stage, 2), hex(leaf), null);
  if (kind === 'tomato' && stage >= 2) for (const [x, y] of [[4, 8], [9, 6], [12, 10], [6, 11], [10, 12]]) { t.blob(x, y, stage === 3 ? 1.5 : 1, hex(stage === 3 ? fruit : '#7ac04a'), 0.1); if (stage === 3) t.set(x - 1, y - 1, hex('#ff9a80')); }
  if (kind === 'onion' && stage >= 1) for (const x of [3, 8, 12]) { t.blob(x, 14, 0.8 + stage * 0.5, hex(fruit), 0.1); if (stage === 3) t.set(x, 13, hex('#f8e8d8')); }
  if (kind === 'herbs' && stage >= 2) for (let i = 0; i < (stage === 3 ? 9 : 4); i++) t.set(2 + Math.floor(t.r() * 12), 2 + Math.floor(t.r() * 8) + (3 - stage) * 3, hex(stage === 3 ? fruit : '#9ad87a'));
};
for (let s = 0; s < 4; s++) {
  P[`tomato${s}`] = gardenCrop(s, '#4a8a32', '#e0402a', 'tomato');
  P[`onion${s}`] = gardenCrop(s, '#6ab04a', '#d8b0a0', 'onion');
  P[`herbs${s}`] = gardenCrop(s, '#3f8a4a', '#b89aff', 'herbs');
}
P.tomato = (t) => { t.clear().blob(7.5, 9, 4.6, hex('#e0402a'), 0.08); t.set(6, 7, hex('#ff9a80')); for (const [x, y] of [[7, 4], [8, 4], [6, 5], [9, 5], [8, 3]]) t.set(x, y, hex('#3f8a32')); t.outline(hex('#6a1a10')); };
P.onion = (t) => { t.clear(); for (let i = 0; i < 6; i++) t.blob(7.5, 10 - i * 0.6, 4.4 - i * 0.6, hex('#d8a888'), 0.08); for (let y = 1; y < 5; y++) t.set(8, y, hex('#6ab04a')); t.line([[6, 8], [6, 11]], hex('#b8805a')); t.outline(hex('#6a4028')); };
P.herbs = (t) => { t.clear(); for (const x of [5, 8, 11]) { for (let y = 6; y < 15; y++) t.set(x + (y < 10 ? 1 : 0), y, hex('#3f7c35')); for (const [dx, dy] of [[-1, 6], [2, 7], [-1, 9], [2, 10], [0, 4]]) t.set(x + dx, dy, hex('#6ac04a')); } t.set(8, 3, hex('#b89aff')); t.line([[4, 14], [12, 14]], hex('#c8a060')); };
P.fruitsapling = (t) => { sapling(t, hex('#5aa848')); t.set(6, 5, hex('#ffffff')); t.set(9, 7, hex('#ffd0e0')); };
P.fruitsapling_icon = P.fruitsapling;
P.orchardleaves = (t) => leaves(t, hex('#5a9a3a'));
const blossomT = (petal) => (t) => { leaves(t, hex('#5a9a3a')); for (let i = 0; i < 22; i++) { const x = Math.floor(t.r() * 16), y = Math.floor(t.r() * 16); t.set(x, y, hex(petal)); if (t.r() < 0.4) t.set((x + 1) & 15, y, hex('#ffffff')); } };
P.blossom_white = blossomT('#f4f0ee');
P.blossom_pink = blossomT('#f8b8d0');
const fruitT = (c, hi, big) => (t) => { leaves(t, hex('#4f8f34')); for (const [x, y] of [[3, 3], [11, 2], [7, 7], [2, 11], [12, 10], [8, 13]]) { t.blob(x, y, big, hex(c), 0.06); t.set(x - 1, y - 1, hex(hi)); } };
P.fruit_apple = fruitT('#d8302a', '#ff9a80', 1.5);
P.fruit_pear = fruitT('#c8c040', '#f4f0a0', 1.5);
P.fruit_cherry = fruitT('#a01828', '#f06070', 1);
P.fruit_plum = fruitT('#6a2a7a', '#b88ad0', 1.3);
P.orchardapple = (t) => { t.clear().blob(7.5, 9, 4.6, hex('#d8302a'), 0.08); t.blob(9, 10, 2, hex('#f0c040'), 0.1); t.set(6, 7, hex('#ff9a80')); t.line([[8, 3], [8, 4]], hex('#5e3e24')); t.set(9, 3, hex('#4f9238')); t.outline(hex('#5a1010')); };
P.pear = (t) => { t.clear(); t.blob(7.5, 10, 4.2, hex('#c8c040'), 0.08); t.blob(7.5, 6, 2.6, hex('#c8c040'), 0.08); t.set(6, 6, hex('#f4f0a0')); t.line([[8, 1], [8, 3]], hex('#5e3e24')); t.outline(hex('#5a5010')); };
P.cherries = (t) => { t.clear(); t.line([[5, 3], [6, 5], [6, 8]], hex('#3f7c35')); t.line([[7, 3], [9, 5], [10, 8]], hex('#3f7c35')); t.blob(6, 10, 2.2, hex('#a01828'), 0.08); t.blob(10.5, 10, 2.2, hex('#a01828'), 0.08); t.set(5, 9, hex('#f06070')); t.set(10, 9, hex('#f06070')); t.outline(hex('#3a0810')); };
P.plum = (t) => { t.clear().blob(7.5, 9, 4.6, hex('#6a2a7a'), 0.08); t.set(6, 7, hex('#b88ad0')); t.line([[8, 3], [8, 4]], hex('#5e3e24')); t.outline(hex('#200a28')); };
const dishT = (soup, bits) => (t) => { bowl(t, soup); for (const [x, y, c] of bits) t.set(x, y, hex(c)); };
P.gardenstew = dishT('#9a5a2a', [[5, 7, '#e0402a'], [8, 8, '#6ab04a'], [11, 7, '#f0c060']]);
P.tomatosoup = dishT('#d8402a', [[6, 7, '#ff9a80'], [10, 8, '#6ab04a']]);
P.onionsoup = dishT('#c89a5a', [[5, 8, '#f8e8d8'], [9, 7, '#f8e8d8'], [11, 8, '#6ab04a']]);
P.fishchowder = dishT('#ece0c4', [[6, 7, '#e8a080'], [9, 8, '#d8a888'], [11, 7, '#6ab04a']]);
P.herbbread = (t) => { P.bread(t); for (const [x, y] of [[5, 8], [8, 7], [11, 8], [7, 10]]) t.set(x, y, hex('#4f9238')); };
const pieT = (fill) => (t) => { t.clear(); t.rect(2, 7, 12, 6, hex('#c8873a'), 0.05); t.rect(3, 6, 10, 2, hex('#e8a858'), 0.05); for (const x of [4, 7, 10]) { t.set(x, 7, hex(fill)); t.set(x + 1, 8, hex(fill)); } t.rect(2, 13, 12, 1, hex('#8a5a28'), 0); t.outline(hex('#5a3410')); };
P.applepie = pieT('#f0c040');
P.cherrypie = pieT('#a01828');
P.peartart = (t) => { t.clear(); t.rect(2, 9, 12, 4, hex('#d8a050'), 0.05); for (const x of [3, 6, 9, 12]) t.blob(x, 9, 1.4, hex('#c8c040'), 0.05); t.outline(hex('#5a3410')); };
P.plumjam = (t) => { t.clear(); t.rect(4, 5, 8, 10, hex('#5a1a6a'), 0.08); t.rect(4, 3, 8, 2, hex('#e8e0c8'), 0.02); t.rect(5, 7, 2, 5, hex('#9a5ab8'), 0); t.outline(hex('#200a28')); };
// the weather's (weather/AGENTS.md)
P.stormglass = (t) => { t.clear(); const f = hex('#cfe4ff'); for (let i = 0; i < 16; i++) { t.set(i, 0, f, 210); t.set(i, 15, f, 210); t.set(0, i, f, 210); t.set(15, i, f, 210); }
  for (const [x, y] of [[3, 2], [4, 4], [6, 5], [7, 7], [6, 9], [8, 10], [10, 12], [9, 8], [11, 6], [12, 4]]) { t.set(x, y, hex('#f4f8ff'), 230); t.set(x + 1, y, hex('#9ab8ff'), 160); }
  for (let i = 0; i < 10; i++) t.set(1 + Math.floor(t.r() * 14), 1 + Math.floor(t.r() * 14), hex('#b8c8ff'), 90); };
P.lightningrod = (t) => { t.clear(); for (let y = 1; y < 16; y++) { t.set(7, y, hex('#d8844a')); t.set(8, y, hex('#a85a2e')); } t.set(7, 0, hex('#ffd0a0')); t.set(8, 0, hex('#e8a070')); for (const y of [5, 10]) { t.set(6, y, hex('#c06a3a')); t.set(9, y, hex('#8a4a26')); } };
P.lightningrod_top = (t) => { t.clear(); t.rect(7, 7, 2, 2, hex('#e8a070')); };
P.weathervane = (t) => { t.clear(); for (let y = 6; y < 16; y++) { t.set(7, y, hex('#3a3a40')); t.set(8, y, hex('#26262a')); } for (let x = 2; x < 14; x++) t.set(x, 4, hex('#2e2e34')); t.line([[12, 3], [13, 4], [12, 5], [11, 2], [11, 6]], hex('#2e2e34')); t.line([[2, 2], [3, 3], [2, 6], [3, 5], [4, 3], [4, 5]], hex('#c8a040')); t.set(7, 5, hex('#c8a040')); t.set(8, 5, hex('#c8a040')); };
P.weathervane_top = (t) => { t.clear(); t.rect(7, 7, 2, 2, hex('#3a3a40')); };
P.starfragment = (t) => { t.clear(); t.blob(7.5, 8, 3.4, hex('#4a4a78'), 0.15); for (const [x, y] of [[7, 3], [8, 4], [7, 12], [3, 8], [12, 7], [7, 7], [8, 8], [6, 9], [9, 6]]) t.set(x, y, hex(x === y || x + y === 15 ? '#ffffff' : '#ffe8a0')); t.set(5, 6, hex('#a8d8ff')); t.set(10, 10, hex('#a8d8ff')); t.outline(hex('#1a1a30')); };
P.snowball = (t) => { t.clear(); t.blob(7.5, 8.5, 4.6, hex('#eef4fc'), 0.05); for (const [x, y] of [[9, 10], [10, 9], [8, 11], [10, 11]]) t.set(x, y, hex('#c4d2e4')); t.set(6, 6, hex('#ffffff')); t.outline(hex('#8a9ab0')); };
P.sled = (t) => { t.clear(); for (let x = 2; x < 13; x++) { t.set(x, 7, hex('#c8955a')); t.set(x, 8, hex('#9a6a3e')); } for (const x of [4, 10]) { t.set(x, 9, hex('#5a5a60')); t.set(x, 10, hex('#5a5a60')); } for (let x = 1; x < 15; x++) t.set(x, 11, hex('#7a7a84')); t.set(14, 10, hex('#7a7a84')); t.set(15, 9, hex('#7a7a84')); t.line([[2, 6], [2, 5], [3, 4]], hex('#6e4626')); t.outline(hex('#3a2414')); };
P.barometer = (t) => { t.clear(); t.blob(7.5, 7.5, 6, hex('#a8743a'), 0.08); t.blob(7.5, 7.5, 4.6, hex('#f0e8d4'), 0.03); for (const [x, y] of [[4, 6], [5, 4], [7, 3], [10, 4], [11, 6]]) t.set(x, y, hex('#3a2a1a')); t.line([[7, 7], [8, 6], [9, 5]], hex('#c03020')); t.set(7, 8, hex('#3a2a1a')); t.outline(hex('#4a2e14')); };
P.charter = (t) => { t.clear(); t.rect(3, 3, 10, 10, hex('#efe0b8'), 0.04); t.rect(2, 2, 12, 2, hex('#b88a4a'), 0.05); t.rect(2, 12, 12, 2, hex('#b88a4a'), 0.05); for (let y = 5; y <= 10; y += 2) t.rect(5, y, 6, 1, hex('#6a5a40'), 0); t.blob(10, 11, 1.6, hex('#c03030'), 0); t.outline(hex('#5a3a1a')); };
P.almanac = (t) => { t.clear(); t.rect(3, 2, 10, 12, hex('#3a5a8a'), 0.04); t.rect(12, 3, 2, 11, hex('#e8e0c8'), 0.02); for (const [x, y] of [[6, 5], [8, 5], [7, 7], [9, 8], [6, 9]]) t.set(x, y, hex('#ffe8a0')); t.blob(9, 10.5, 1.4, hex('#f0f0f8'), 0); t.set(10, 10, hex('#3a5a8a')); t.outline(hex('#1a2a44')); };
P.sporeloam = (t) => { t.fill(hex('#5a4a62'), 0.08); for (let i = 0; i < 14; i++) t.set(Math.floor(t.r() * 16), Math.floor(t.r() * 16), hex(t.r() < 0.5 ? '#b89ad0' : '#8ae0c8')); };
P.sporeloam_side = (t) => { P.dirt(t); for (let x = 0; x < T; x++) { const h = 2 + Math.floor(t.r() * 3); for (let y = 0; y < h; y++) t.set(x, y, shade(hex('#5a4a62'), (t.r() - 0.5) * 0.15)); } };
P.oldplanks = (t) => { planks(t, hex('#8a7c68')); for (let i = 0; i < 5; i++) { const x = Math.floor(t.r() * 14), y = Math.floor(t.r() * 16); t.set(x, y, hex('#5a5044')); t.set(x + 1, y, hex('#5a5044')); } };
// fire (fire.js): tongues of flame, red at the edges, orange, then yellow and a pale core low down; drawn on
// four planes like a crop, with flickering flame cubes on top (mesh.js, render.js)
P.fire = (t) => {
  t.clear();
  const tongues = [[2, 9], [5, 14], [8, 11], [11, 15], [14, 8]];        // x, height
  for (let x = 0; x < 16; x++) {
    let h = 3 + Math.floor(t.r() * 2);
    for (const [tx, th] of tongues) h = Math.max(h, Math.round(th - Math.abs(x - tx) * (2.2 + t.r() * 0.6)));
    for (let y = 0; y < h; y++) {
      const k = y / h, edge = h - y <= 1;
      const c = edge ? '#c8321a' : k > 0.7 ? '#ff6a1a' : k > 0.4 ? '#ff9a2a' : k > 0.18 ? '#ffc840' : '#fff0a8';
      t.set(x, 15 - y, shade(hex(c), (t.r() - 0.5) * 0.12));
    }
  }
  for (let i = 0; i < 4; i++) t.set(Math.floor(t.r() * 16), Math.floor(t.r() * 5), hex('#ff8a2a'));   // sparks above
};
P.flint = (t) => { t.clear().sprite(['   aa   ', '  abba  ', ' abbbba ', 'abbcbbba', 'abbbbcba', ' abbbbba', '  abbba ', '   aaa  '], pal({ a: '#26262c', b: '#4a4a54', c: '#8a8a98' }), 4, 4); };
P.flintsteel = (t) => {
  t.clear();
  t.sprite(['  aaaaa ', ' a     a', 'a       ', 'a       ', 'a       ', ' a     a', '  aaaaa '], pal({ a: '#c8ccd4' }), 1, 2);   // the steel striker, a C
  t.sprite(['  aa ', ' abba', 'abbba', ' abba', '  aa '], pal({ a: '#26262c', b: '#555560' }), 9, 8);                        // the flint
  t.set(8, 7, hex('#ffd04a')); t.set(9, 6, hex('#ff9a2a')); t.set(7, 6, hex('#fff0a0'));                                     // a spark
};
P.firecharge = (t) => { t.clear().blob(7.5, 8, 4.6, hex('#3a2a22'), 0.2); for (const [x, y] of [[6, 6], [9, 7], [7, 10], [10, 10], [5, 9]]) t.set(x, y, hex(x % 2 ? '#ff8a1f' : '#ffd04a')); t.set(8, 8, hex('#fff0a0')); t.outline(hex('#1a120e')); };

// charred wood (burned villages): blackened planks with glowing-ember cracks, a burnt log, ash, scorched stone
P.charred = (t) => { planks(t, hex('#3a2f28')); for (let i = 0; i < 6; i++) { const x = Math.floor(t.r() * 15), y = Math.floor(t.r() * 16); t.set(x, y, hex('#1a1512')); t.set(x + 1, y, hex('#211a16')); } for (let i = 0; i < 3; i++) t.set(Math.floor(t.r() * 16), Math.floor(t.r() * 16), hex('#8a4a22')); };
P.charred_log = (t) => { bark(t, hex('#2e2620'), hex('#141110')); for (let i = 0; i < 4; i++) { const x = Math.floor(t.r() * 16), y = Math.floor(t.r() * 14); t.set(x, y, hex('#6a5a4e')); t.set(x, y + 1, hex('#58493e')); } };
P.charred_log_top = (t) => rings(t, hex('#1c1714'), hex('#4a3a30'), hex('#2a211c'));
P.ash = (t) => { t.fill(hex('#7c7874'), 0.08).speckle(hex('#5e5a57'), 0.18).speckle(hex('#a29d97'), 0.1); for (let i = 0; i < 3; i++) t.blob(t.r() * 16, t.r() * 16, 1.2, hex('#3e3a37'), 0.1); };
P.scorched = (t) => { P.stone(t); for (let i = 0; i < 7; i++) t.blob(t.r() * 16, t.r() * 16, 2 + t.r() * 2, hex('#3a3836'), 0.12); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) if (t.r() < 0.5) t.set(x, y, shade(t.get(x, y), -0.35)); };
P.minecart = (t) => {
  t.clear();
  t.rect(2, 5, 12, 6, hex('#7a8088'), 0.06); t.rect(2, 5, 12, 1, hex('#a8b0b8'), 0); t.rect(3, 6, 10, 2, hex('#4a4f56'), 0.05);
  for (const x of [4, 10]) { t.blob(x + 0.5, 12, 1.6, hex('#2a2c30'), 0); t.set(x, 12, hex('#8f969e')); }
  t.outline(hex('#26282c'));
};
P.coin = (t) => { t.clear(); t.blob(7.5, 7.5, 5.2, hex('#e0b848'), 0.05); t.blob(7.5, 7.5, 3.6, hex('#f0cc60'), 0.05); t.line([[6, 5], [6, 10], [7, 7], [8, 8], [9, 7], [9, 10]], hex('#a07820')); t.outline(hex('#6a4a10')); };
P.tmap = (t) => {
  t.clear();
  t.rect(2, 3, 12, 10, hex('#d8bf88'), 0.06);
  for (const [x, y] of [[4, 11], [5, 10], [6, 10], [7, 9], [8, 8], [9, 8]]) t.set(x, y, hex('#7a5a30'));
  t.line([[10, 5], [12, 7], [11, 6], [12, 5], [10, 7]], hex('#c8302a'));
  t.outline(hex('#5a4020'));
};
P.shard = (t) => { t.clear(); for (let y = 3; y < 14; y++) { const w = y < 6 ? y - 2 : y > 10 ? 14 - y : 3; for (let x = 8 - w; x <= 7 + w; x++) t.set(x, y, shade(hex('#b78cf0'), (x < 8 ? 0.25 : -0.1) + (t.r() - 0.5) * 0.08)); } t.outline(hex('#4a2a7a')); };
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

// ---------------------------------------------------------------- the story (story.js): books, the journal, the Chronicle Map, signs, memorials
P.book = (t) => {
  t.clear();
  t.rect(3, 2, 10, 12, hex('#7a3a2a'), 0.06);                 // the cover
  for (let y = 3; y < 13; y++) t.set(12, y, hex('#e8dcc0'));     // the pages' edge
  for (let y = 2; y < 14; y++) t.set(3, y, hex('#4a2018'));      // the spine
  t.rect(6, 5, 4, 2, hex('#d8b048'), 0.04); t.set(7, 9, hex('#d8b048')); t.set(8, 9, hex('#d8b048'));
  t.outline(hex('#2a1008'));
};
P.journal = (t) => {
  t.clear();
  t.rect(3, 2, 10, 12, hex('#5a4a2e'), 0.08);
  for (let y = 3; y < 13; y++) t.set(12, y, hex('#efe4c8'));
  for (let x = 3; x < 13; x++) t.set(x, 8, hex('#a07a3a'));       // the strap
  t.set(11, 8, hex('#d8b048')); t.set(11, 9, hex('#d8b048'));
  t.blob(7, 5, 1.2, hex('#c8c0a8'), 0.05);                        // a moon on the cover
  t.outline(hex('#2a2010'));
};
P.chronmap = (t) => {
  t.clear();
  t.rect(2, 3, 12, 10, hex('#e0cc9a'), 0.06);
  for (const [x, y] of [[4, 5], [5, 6], [6, 6], [7, 7], [8, 7], [9, 8], [10, 9]]) t.set(x, y, hex('#5a4030'));   // an inked road
  t.blob(11, 5, 1.1, hex('#3a2a6a'), 0.05); t.blob(4.5, 10.5, 1.1, hex('#3a2a6a'), 0.05);
  for (const x of [2, 13]) for (let y = 3; y < 13; y++) t.set(x, y, hex('#a08050'));   // rolled edges
  t.outline(hex('#4a3018'));
};
P.heartshard = (t) => {
  t.clear();
  for (let y = 2; y < 15; y++) { const w = y < 7 ? (y - 1) * 0.8 : (15 - y) * 0.55; for (let x = Math.round(8 - w); x <= Math.round(7 + w); x++) t.set(x, y, shade(hex('#ff9a5a'), (x < 8 ? 0.3 : -0.05) + (t.r() - 0.5) * 0.1)); }
  t.line([[8, 4], [7, 7], [8, 10], [7, 12]], hex('#fff0c0'));
  t.outline(hex('#6a2a10'));
};
P.sign = (t) => { planks(t, hex('#a8824e')); for (const y of [5, 8, 11]) for (let x = 3; x < 13; x++) if (t.r() < 0.7) t.set(x, y, hex('#5a4020')); };
P.sign_item = (t) => {
  t.clear();
  t.rect(2, 3, 12, 7, hex('#a8824e'), 0.06);
  for (const y of [5, 7]) for (let x = 4; x < 12; x++) if (t.r() < 0.75) t.set(x, y, hex('#5a4020'));
  for (let y = 10; y < 15; y++) { t.set(7, y, hex('#6b4a2e')); t.set(8, y, hex('#5a3a22')); }
  t.outline(hex('#3a2410'));
};
P.memorial = (t) => {
  t.fill(hex('#8a8c90'), 0.07);
  for (let x = 0; x < 16; x++) { t.set(x, 0, hex('#6a6c70')); t.set(x, 15, hex('#5a5c60')); }
  t.blob(8, 4, 1.8, hex('#c8ccd4'), 0.02); t.blob(8.8, 3.6, 1.3, hex('#8a8c90'), 0.02);   // a crescent moon
  for (const y of [8, 10, 12]) for (let x = 3; x < 13; x++) if (t.r() < 0.7) t.set(x, y, hex('#4a4c50'));   // worn words
};
P.memorial_top = (t) => { t.fill(hex('#8a8c90'), 0.07); t.speckle(hex('#6a7a5a'), 0.08); };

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
P.reefdarter = fishIcon('#f0a032', '#ffd06a', '#3a7ab8');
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
const TIER_COL = { wood: '#b38550', stone: '#8f949b', copper: '#d77b42', iron: '#dfe3e8', sunstone: '#ffd23a', skyiron: '#7ab4e8' };
const HEADS = {
  pick: ['  hhhhhh  ', ' h      h ', 'h        h'],
  axe: ['  hh', ' hhh', 'hhhh', ' hhh'],
  shovel: [' hh ', 'hhhh', 'hhhh', ' hh '],
};
function handle(t, n = 9, x0 = 3, y0 = 13) { for (let i = 0; i < n; i++) { t.set(x0 + i, y0 - i, hex('#7a5232')); t.set(x0 + i + 1, y0 - i, hex('#4f3520')); } }
for (const tier of [...TIERS.slice(1), 'skyiron']) {      // (skyiron: land 3's tools, defs.js SKYIRON)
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

// furniture, decorations and paintings (decorart.js)
paintDecor(P, { hex, shade, mix, planks });
paintCollect(P, { hex, shade, mix });

// ---------------------------------------------------------------- texture packs
// Options → Textures. Every pack paints the same TILES in the same places (16 per row), so a
// pack swaps in without touching a mesh:
//   classic   the 16 x 16 tiles above
//   detailed  32 x 32: the main ground, stone and wood painted again with finer detail (D below),
//             every other tile drawn up from its Classic pixels with smoothed edges and shading
//   relief    Classic colours plus a height map from each pixel's brightness: render.js raises
//             and lowers the pixels so the sun, torches and the Shaders light catch their edges
// HUD icons and flat item models stay Classic in every pack. To add a pack, add it to PACKS and
// to paintPack(); see games/cragmoor/AGENTS.md → Texture packs.
export const PACKS = ['classic', 'detailed', 'relief'];
export const PACK_NAMES = { classic: 'Classic', detailed: 'Detailed', relief: 'Relief' };

const N = 32;    // Detailed tile size
const D = {};    // tile name -> 32 x 32 painter (the rest are drawn up from Classic)

// small helpers for the 32-pixel painters
const jitter = (t, c, k) => shade(c, (t.r() - 0.5) * k * 2);
function pebble(t, cx, cy, rx, ry, c, { hi = 0.18, lo = -0.25, jit = 0.05 } = {}) {
  for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++) for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) {
    const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry, d = dx * dx + dy * dy;
    if (d > 1 + t.r() * 0.15) continue;
    // lit from the top left: a highlight on that side, a shadow on the other
    const k = d > 0.6 ? (dx + dy < 0 ? hi : lo) : (dx + dy) * -0.06;
    t.set((x + t.n) % t.n, (y + t.n) % t.n, jitter(t, shade(c, k), jit));
  }
}
function grassBlades(t, c, n, maxH = 3) {
  for (let i = 0; i < n; i++) {
    const x = Math.floor(t.r() * t.n), y = Math.floor(t.r() * t.n), h = 1 + Math.floor(t.r() * maxH);
    for (let k = 0; k < h; k++) t.set(x, (y - k + t.n) % t.n, shade(c, 0.12 + k * 0.06 + (t.r() - 0.5) * 0.08));
    t.set(x, (y + 1) % t.n, shade(c, -0.22));
  }
}
D.stone = (t) => {
  t.fill(STONE, 0.05);
  for (let i = 0; i < 9; i++) pebble(t, t.r() * 32, t.r() * 32, 3 + t.r() * 3, 2 + t.r() * 2, shade(STONE, (t.r() - 0.5) * 0.12), { hi: 0.1, lo: -0.14, jit: 0.04 });
  for (let i = 0; i < 6; i++) {   // hairline cracks
    let x = t.r() * 32, y = t.r() * 32, a = t.r() * Math.PI * 2;
    for (let k = 0; k < 6 + t.r() * 6; k++) { t.set(Math.floor(x) & 31, Math.floor(y) & 31, shade(STONE, -0.3)); t.set((Math.floor(x) + 1) & 31, (Math.floor(y) + 1) & 31, shade(STONE, 0.1)); x += Math.cos(a); y += Math.sin(a); a += (t.r() - 0.5) * 0.8; }
  }
  t.speckle(shade(STONE, -0.2), 0.03).speckle(shade(STONE, 0.18), 0.03);
};
D.dirt = (t) => {
  t.fill(DIRT, 0.08);
  for (let i = 0; i < 26; i++) pebble(t, t.r() * 32, t.r() * 32, 0.8 + t.r() * 1.4, 0.7 + t.r(), shade(DIRT, (t.r() - 0.5) * 0.4), { hi: 0.15, lo: -0.3 });
  t.speckle(shade(DIRT, -0.35), 0.05).speckle(shade(DIRT, 0.25), 0.03);
};
D.turf_top = (t) => {
  t.fill(TURF, 0.1);
  for (let i = 0; i < 10; i++) t.blob(t.r() * 32, t.r() * 32, 2 + t.r() * 3, shade(TURF, (t.r() - 0.5) * 0.18), 0.08);
  grassBlades(t, TURF, 150);
  t.speckle(shade(TURF, -0.25), 0.04);
};
D.turf_side = (t) => {
  D.dirt(t);
  for (let x = 0; x < N; x++) {
    const d = 4 + Math.floor(t.r() * 5);
    for (let y = 0; y < d; y++) t.set(x, y, shade(TURF, (t.r() - 0.5) * 0.22 - y * 0.03));
    t.set(x, d, shade(TURF, -0.35));
    if (t.r() < 0.3) t.set(x, d + 1, shade(TURF, -0.3));
  }
};
D.snowturf_side = (t) => {
  D.dirt(t);
  for (let x = 0; x < N; x++) { const d = 6 + Math.floor(t.r() * 3); for (let y = 0; y < d; y++) t.set(x, y, shade(hex('#eef3f8'), -(t.r() * 0.05) - (y === d - 1 ? 0.12 : 0))); }
};
D.sand = (t) => {
  t.fill(SAND, 0.05);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (Math.sin(x * 0.45 + y * 0.9 + Math.sin(x * 0.2) * 2) > 0.85) t.set(x, y, shade(SAND, -0.08));   // wind ripples
  t.speckle(shade(SAND, -0.18), 0.07).speckle(shade(SAND, 0.18), 0.05).speckle(hex('#b8a070'), 0.01);
};
D.gravel = (t) => {
  t.fill(hex('#6f6a66'), 0.1);
  for (let i = 0; i < 40; i++) pebble(t, t.r() * 32, t.r() * 32, 1.3 + t.r() * 1.8, 1.1 + t.r() * 1.4, hex(['#9c958e', '#66615d', '#a89f97', '#857f79'][i % 4]), { hi: 0.2, lo: -0.3 });
};
D.snow = (t) => { t.fill(hex('#eef3f8'), 0.025); for (let i = 0; i < 12; i++) t.blob(t.r() * 32, t.r() * 32, 2 + t.r() * 2, hex('#e2eaf4'), 0.02); t.speckle(hex('#ffffff'), 0.04, 0).speckle(hex('#cfdcea'), 0.04); };
D.clay = (t) => { t.fill(hex('#9ea4b0'), 0.04); for (let y = 0; y < N; y += 6 + Math.floor(t.r() * 3)) for (let x = 0; x < N; x++) t.set(x, y, hex('#8b919c')); t.speckle(hex('#8b919c'), 0.06); };
function barkD(t, c, dark) {
  t.fill(c, 0.05);
  for (let x = 0; x < N; x++) {
    if (t.r() < 0.4) { const len = 6 + t.r() * 20, y0 = t.r() * 32; for (let k = 0; k < len; k++) t.set(x, Math.floor(y0 + k) & 31, shade(dark, (t.r() - 0.5) * 0.1)); }
    else if (t.r() < 0.2) for (let y = 0; y < N; y++) if (t.r() < 0.5) t.set(x, y, shade(c, 0.12));
  }
  for (let i = 0; i < 2; i++) pebble(t, 4 + t.r() * 24, 4 + t.r() * 24, 2, 1.6, shade(dark, -0.2), { hi: 0.1, lo: -0.3 });   // knots
}
function ringsD(t, bark, inner, ring) {
  t.fill(inner, 0.03);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const d = Math.hypot(x - 15.5, y - 15.5) * 0.85 + Math.max(Math.abs(x - 15.5), Math.abs(y - 15.5)) * 0.15;
    if (Math.max(Math.abs(x - 15.5), Math.abs(y - 15.5)) > 13.5) t.set(x, y, jitter(t, bark, 0.08));
    else if (Math.round(d + Math.sin(Math.atan2(y - 15.5, x - 15.5) * 5) * 0.4) % 4 === 0) t.set(x, y, jitter(t, ring, 0.05));
  }
  t.set(15, 15, ring); t.set(16, 16, ring);
}
D.ashlog = (t) => barkD(t, hex('#b4a690'), hex('#857865'));
D.ashlog_top = (t) => ringsD(t, hex('#9c8e78'), hex('#e2cc9c'), hex('#c4a874'));
D.pinelog = (t) => barkD(t, hex('#5b3a26'), hex('#3d2618'));
D.pinelog_top = (t) => ringsD(t, hex('#4a2f1f'), hex('#c99766'), hex('#a8784c'));
function planksD(t, c) {
  t.fill(c, 0.04);
  for (let row = 0; row < 4; row++) {
    const y0 = row * 8, cc = shade(c, (t.r() - 0.5) * 0.1);
    for (let y = y0; y < y0 + 7; y++) for (let x = 0; x < N; x++) t.set(x, y, shade(cc, Math.sin(x * 0.35 + y * 1.7 + row * 3) * 0.04 + (t.r() - 0.5) * 0.05));
    for (let x = 0; x < N; x++) { t.set(x, y0 + 7, shade(c, -0.35)); t.set(x, y0, shade(cc, 0.08)); }
    const seam = (row * 13 + 5) % 32;
    for (let y = y0; y < y0 + 7; y++) { t.set(seam, y, shade(c, -0.3)); t.set((seam + 1) & 31, y, shade(cc, 0.06)); }
    for (const nx of [(seam + 3) & 31, (seam + 28) & 31]) { t.set(nx, y0 + 2, shade(c, -0.45)); t.set(nx, y0 + 5, shade(c, -0.45)); }   // nails
  }
}
D.ashplanks = (t) => planksD(t, hex('#cfae74'));
D.pineplanks = (t) => planksD(t, hex('#9a6142'));
D.rubble = (t) => { t.fill(hex('#4e5157'), 0.05); for (let i = 0; i < 16; i++) pebble(t, t.r() * 32, t.r() * 32, 3 + t.r() * 2.5, 2.5 + t.r() * 2, shade(STONE, (t.r() - 0.5) * 0.3), { hi: 0.2, lo: -0.25 }); };
D.mossrubble = (t) => { D.rubble(t); for (let i = 0; i < 8; i++) t.blob(t.r() * 32, t.r() * 32, 2 + t.r() * 3, hex('#4f7d3a'), 0.2); grassBlades(t, hex('#4f7d3a'), 20, 2); };
function leavesD(t, c) {
  t.clear();
  for (let i = 0; i < 70; i++) {
    const x = t.r() * 32, y = t.r() * 32, a = t.r() * Math.PI;
    for (let k = -2; k <= 2; k++) for (let w = -1; w <= 1; w++) {
      const px = Math.round(x + Math.cos(a) * k - Math.sin(a) * w * 0.8), py = Math.round(y + Math.sin(a) * k + Math.cos(a) * w * 0.8);
      t.set(px & 31, py & 31, shade(c, (w < 0 ? 0.12 : w > 0 ? -0.18 : 0) + (t.r() - 0.5) * 0.2));
    }
  }
}
D.ashleaves = (t) => leavesD(t, hex('#6ea83c'));
D.pineleaves = (t) => leavesD(t, hex('#2e6b4e'));
function bricksD(t, c, mortar, h, w) {
  t.fill(mortar, 0.05);
  for (let row = 0; row < N / h; row++) {
    const off = row % 2 ? w / 2 : 0;
    for (let bx = -1; bx < N / w + 1; bx++) {
      const x0 = bx * w + off, cc = shade(c, (t.r() - 0.5) * 0.16);
      for (let y = row * h; y < row * h + h - 2; y++) for (let x = x0; x < x0 + w - 2; x++) {
        const edge = y === row * h ? 0.12 : y === row * h + h - 3 || x === x0 + w - 3 ? -0.15 : 0;
        t.set(x, y, shade(cc, edge + (t.r() - 0.5) * 0.08));
      }
    }
  }
}
D.brick = (t) => bricksD(t, hex('#a24d3a'), hex('#c9b8a6'), 8, 16);
D.stonebrick = (t) => bricksD(t, hex('#8f949b'), hex('#5c6067'), 16, 16);
function oreD(t, c1, c2, n) {
  D.stone(t);
  for (let i = 0; i < n; i++) {
    const x = 4 + t.r() * 24, y = 4 + t.r() * 24;
    pebble(t, x, y, 1.8 + t.r(), 1.5 + t.r() * 0.8, c1, { hi: 0.25, lo: -0.3 });
    t.set(Math.floor(x - 0.5), Math.floor(y - 0.5), c2);
  }
}
D.coalore = (t) => oreD(t, hex('#2b2b2e'), hex('#4b4b52'), 8);
D.copperore = (t) => oreD(t, hex('#d07a3a'), hex('#4fb8a0'), 8);
D.ironore = (t) => oreD(t, hex('#d8b394'), hex('#f3d9c3'), 8);
D.sunore = (t) => oreD(t, hex('#ffc93a'), hex('#fff3b0'), 6);
D.sandstone = (t) => { t.fill(hex('#d6bd7e'), 0.04); for (const y of [6, 7, 18, 26]) for (let x = 0; x < N; x++) t.set(x, y, jitter(t, hex(y === 7 ? '#e2cc94' : '#c4a764'), 0.05)); t.speckle(hex('#c9ad6e'), 0.05); };
D.sandstone_top = (t) => { t.fill(hex('#dcc38a'), 0.04).speckle(hex('#c9ad6e'), 0.08).speckle(hex('#ead39c'), 0.05); };
D.farmland = (t) => { const b = mix(DIRT, hex('#c9a57a'), 0.45); t.fill(b, 0.08); for (let y = 0; y < N; y++) if (y % 8 >= 2 && y % 8 <= 4) for (let x = 0; x < N; x++) t.set(x, y, shade(b, (y % 8 === 2 ? -0.3 : y % 8 === 4 ? 0.1 : -0.15) + (t.r() - 0.5) * 0.1)); t.speckle(hex('#d9bf98'), 0.03); };
D.farmland_wet = (t) => { const b = shade(DIRT, -0.5); t.fill(b, 0.08); for (let y = 0; y < N; y++) if (y % 8 >= 2 && y % 8 <= 4) for (let x = 0; x < N; x++) t.set(x, y, shade(b, (y % 8 === 2 ? -0.45 : y % 8 === 4 ? 0.12 : -0.2) + (t.r() - 0.5) * 0.12)); };

// Classic pixels drawn up to 32 x 32: Scale2x keeps edges and diagonals smooth, then each new
// pixel is shaded a little by the neighbour it faces (a soft bevel) with fine grain, so a tile
// without its own painter still looks finer, in the same colours.
function upscale(src) {
  const n = T, out = new Uint8ClampedArray(N * N * 4);
  const px = (x, y) => { x = Math.max(0, Math.min(n - 1, x)); y = Math.max(0, Math.min(n - 1, y)); return (y * n + x) * 4; };
  const same = (a, b) => src[a] === src[b] && src[a + 1] === src[b + 1] && src[a + 2] === src[b + 2] && (src[a + 3] > 128) === (src[b + 3] > 128);
  const lum = (i) => src[i] * 0.3 + src[i + 1] * 0.59 + src[i + 2] * 0.11;
  const r = rng(77);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const P0 = px(x, y), A = px(x, y - 1), Bq = px(x + 1, y), C = px(x - 1, y), Dq = px(x, y + 1);
    const pick = [
      same(C, A) && !same(C, Dq) && !same(A, Bq) ? A : P0,
      same(A, Bq) && !same(A, C) && !same(Bq, Dq) ? Bq : P0,
      same(Dq, C) && !same(Dq, Bq) && !same(C, A) ? C : P0,
      same(Bq, Dq) && !same(Bq, A) && !same(Dq, C) ? Dq : P0,
    ];
    for (let k = 0; k < 4; k++) {
      const sx = k & 1, sy = k >> 1, s = pick[k], o = ((y * 2 + sy) * N + x * 2 + sx) * 4;
      const nb = px(x + (sx ? 1 : -1), y + (sy ? 1 : -1));
      let k2 = src[nb + 3] > 128 && src[s + 3] > 128 ? (lum(nb) - lum(s)) / 255 * 0.35 : 0;
      k2 += (sx + sy === 0 ? 0.03 : sx + sy === 2 ? -0.04 : 0) + (r() - 0.5) * 0.06;
      for (let c = 0; c < 3; c++) out[o + c] = src[s + c] + (k2 >= 0 ? (255 - src[s + c]) * k2 : src[s + c] * k2);
      out[o + 3] = src[s + 3];
    }
  }
  return out;
}

// One pack's atlas canvas (and for Relief its height map). classic: paintAtlas()'s result.
export function paintPack(name, classic) {
  if (name === 'detailed') {
    const c = newCanvas(N * 16, N * ATLAS_ROWS), g = c.getContext('2d');
    const img = g.createImageData(N * 16, N * ATLAS_ROWS);
    const src = classic.canvas.getContext('2d').getImageData(0, 0, 256, AH).data;
    TILES.forEach((tname, i) => {
      let px;
      if (D[tname]) { const t = new Tile(5000 + i * 7919, N); D[tname](t); px = t.d; }
      else {
        const one = new Uint8ClampedArray(T * T * 4), tx = (i % 16) * T, ty = Math.floor(i / 16) * T;
        for (let y = 0; y < T; y++) one.set(src.subarray(((ty + y) * 256 + tx) * 4, ((ty + y) * 256 + tx + T) * 4), y * T * 4);
        px = upscale(one);
      }
      const ox = (i % 16) * N, oy = Math.floor(i / 16) * N;
      for (let y = 0; y < N; y++) img.data.set(px.subarray(y * N * 4, (y + 1) * N * 4), ((oy + y) * N * 16 + ox) * 4);
    });
    g.putImageData(img, 0, 0);
    return { name, canvas: c, tile: N };
  }
  if (name === 'relief') return { name, canvas: classic.canvas, tile: T, height: paintHeights(classic.canvas) };
  return { name: 'classic', canvas: classic.canvas, tile: T };
}

// Relief's height map: each Classic pixel's brightness against its tile's (lighter stands
// proud, darker sinks: mortar, cracks, the gaps between pebbles), stretched so every tile has
// some depth. Grey (R = G = B), 0 low to 255 high; see-through pixels sit in the middle.
export function paintHeights(atlasCanvas) {
  const src = atlasCanvas.getContext('2d').getImageData(0, 0, 256, AH).data;
  const c = newCanvas(256, AH), g = c.getContext('2d');
  const img = g.createImageData(256, AH);
  for (let ty = 0; ty < ATLAS_ROWS; ty++) for (let tx = 0; tx < 16; tx++) {
    const L = [];
    let lo = 255, hi = 0, sum = 0, n = 0;
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const i = ((ty * T + y) * 256 + tx * T + x) * 4;
      const l = src[i + 3] > 128 ? src[i] * 0.3 + src[i + 1] * 0.59 + src[i + 2] * 0.11 : -1;
      L.push(l);
      if (l >= 0) { lo = Math.min(lo, l); hi = Math.max(hi, l); sum += l; n++; }
    }
    const mean = n ? sum / n : 128, span = Math.max(24, hi - lo);
    L.forEach((l, k) => {
      const x = k % T, y = Math.floor(k / T), i = ((ty * T + y) * 256 + tx * T + x) * 4;
      const h = l < 0 ? 0.5 : Math.max(0, Math.min(1, 0.5 + (l - mean) / span * 0.9));
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(h * 255); img.data[i + 3] = 255;
    });
  }
  g.putImageData(img, 0, 0);
  return c;
}

// ---------------------------------------------------------------- build
function newCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  throw new Error('no OffscreenCanvas');
}

// The texture atlas: TILES laid out 16 per row.
export function paintAtlas() {
  const c = newCanvas(256, AH);
  const g = c.getContext('2d');
  const img = g.createImageData(256, AH);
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
  const c = newCanvas(S * 16, S * iconCells() / 16);
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  const tileAt = (t) => [(t % 16) * T, Math.floor(t / 16) * T];
  const faceCache = new Map();
  // every item at its cell: ids below 256 by id, the kinds of specimens and curios from cell 256 on, higher ids after (defs.js iconCell)
  const cells = [];
  for (const it of ITEMS) {
    if (!it) continue;
    cells.push([iconCell({ id: it.id }), it]);
    if (it.kinds) it.kinds.forEach((k, d) => { if (k) cells.push([256 + it.kindBase + d, k.decor ? { decor: k.decor } : { icon: k.t }]); });
  }
  for (const [cell, it] of cells) {
    const ox = (cell % 16) * S, oy = Math.floor(cell / 16) * S;
    g.save();
    g.beginPath(); g.rect(ox, oy, S, S); g.clip();
    g.translate(ox, oy);
    const b = it.block != null ? BLOCKS[it.block] : null;
    if (it.decor) drawDecorIcon(g, it.decor, (t, dark) => {
      const key = t * 8 + Math.round(dark * 5);
      let f = faceCache.get(key);
      if (!f) {
        const [sx, sy] = tileAt(t);
        f = newCanvas(16, 16); const og = f.getContext('2d');
        og.drawImage(atlas, sx, sy, 16, 16, 0, 0, 16, 16);
        if (dark) { og.globalCompositeOperation = 'source-atop'; og.fillStyle = `rgba(0,0,0,${dark})`; og.fillRect(0, 0, 16, 16); }
        faceCache.set(key, f);
      }
      return f;
    });
    else if (b && ['cube', 'cutout', 'slab', 'cactus', 'bed', 'carpet'].includes(b.shape)) {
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
