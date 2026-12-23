// Lighting and meshing for one chunk. Runs in the world worker.
//
// Light: two channels per block, 0..15. Sky light falls straight down from the top of
// the world and spreads sideways into caves and under overhangs; block light spreads
// from torches, lanterns, magma and glowing ore. Both spread with a breadth-first flood
// fill, losing one level per block (more through leaves and water). The chunk is lit
// together with its 8 neighbours (a 48 x 48 column), so light crossing chunk borders is
// exact: nothing more than 15 blocks away can reach it.
//
// Mesh: a quad per visible block face. Each vertex gets smooth light (the average of
// the 4 cells around that corner) and ambient occlusion (darker in creases), which is
// most of what makes block worlds look right. Day and night, torch colour and sun
// shadows are applied later in the shader, so time of day never needs a remesh.
// Faces alike side by side are joined into bigger quads (greedy meshing) where that draws exactly the same,
// the vertices are packed small (Buf), the triangles kept by 16-block section of height, and each section
// says which of its sides see each other (sectionVis), for the 3D view's cave culling (visibility.js).

import { CHUNK, HEIGHT, OPAQUE, FILTER, EMIT, SHAPE, SHAPES, BLOCKS, blockBoxes, B, DIRS, WET_FARMLAND } from './defs.js';
import { snowMesh } from './settle.js';
import { lampTable, lampCode, NEUTRAL, LAMP_BITS } from './lamps.js';
const LAMP = lampTable(EMIT), NEUTRAL_C = lampCode(NEUTRAL);

const R = CHUNK * 3;             // region width
const LAYER = R * R;
const N = LAYER * HEIGHT;
const S_CUBE = SHAPES.indexOf('cube'), S_CUTOUT = SHAPES.indexOf('cutout'), S_LIQUID = SHAPES.indexOf('liquid'),
  S_CROSS = SHAPES.indexOf('cross'), S_NONE = SHAPES.indexOf('none'), S_CROP = SHAPES.indexOf('crop'), S_TORCH = SHAPES.indexOf('torch');
const WATER = B.water;
// The 4th light byte of a vertex: how much it sways (leaves 255, a plant's top 160, a crop's 110), or, for faces
// that don't sway, a mark the Shaders looks read (looks.js): glass (lit windows glow at night), a face under water
// (caustics), a glowing block (it blooms). Marks are under 6: the shader sways only what's above.
export const MARK = { glass: 3, wet: 4, glow: 5 };
// Water's 3rd light byte (the corner shade on blocks) is how deep the water is under each corner of its surface,
// in 21sts of a block (up to 12 deep): with Shaders, shallow water is clear, deep water dark, and the shore foams.
export const DEPTH_STEP = 21;

// Copy the 3x3 chunks into one region array. chunks[(dz + 1) * 3 + (dx + 1)].
export function buildRegion(chunks) {
  const rb = new Uint8Array(N);
  for (let cz = 0; cz < 3; cz++) for (let cx = 0; cx < 3; cx++) {
    const c = chunks[cz * 3 + cx];
    if (!c) continue;
    for (let y = 0; y < HEIGHT; y++) for (let z = 0; z < CHUNK; z++) {
      const src = z * CHUNK + y * CHUNK * CHUNK;
      const dst = cx * CHUNK + (cz * CHUNK + z) * R + y * LAYER;
      rb.set(c.subarray(src, src + CHUNK), dst);
    }
  }
  return rb;
}

let queue = new Int32Array(1 << 16);
function grow() { const q = new Int32Array(queue.length * 2); q.set(queue); queue = q; }

function flood(level, rb, head, tail, hue = null) {
  // queue[head..tail) holds cells whose light must spread
  while (head < tail) {
    const c = queue[head++];
    const L = level[c];
    if (L <= 1) continue;
    const x = c % R, z = ((c / R) | 0) % R, y = (c / LAYER) | 0;
    for (let k = 0; k < 6; k++) {
      let n;
      if (k === 0) { if (x === 0) continue; n = c - 1; }
      else if (k === 1) { if (x === R - 1) continue; n = c + 1; }
      else if (k === 2) { if (z === 0) continue; n = c - R; }
      else if (k === 3) { if (z === R - 1) continue; n = c + R; }
      else if (k === 4) { if (y === 0) continue; n = c - LAYER; }
      else { if (y === HEIGHT - 1) continue; n = c + LAYER; }
      const f = FILTER[rb[n]];
      if (f >= 15) continue;
      const nl = L - 1 - f;
      if (nl > level[n]) {
        level[n] = nl;
        if (hue) hue[n] = hue[c];          // block light carries its colour (lamps.js)
        if (tail >= queue.length) grow();
        queue[tail++] = n;
      }
    }
  }
}

// Sky and block light for the whole region, and the colour of the block light (hue: the brightest light's colour
// reaching each cell, lamps.js; read only where blk > 0, and kept from call to call, so no clearing).
let hueBuf = null;
export function computeLight(rb) {
  const sky = new Uint8Array(N), blk = new Uint8Array(N), hue = (hueBuf ||= new Uint16Array(N));
  let maxY = 0;
  // Sky: straight down each column.
  for (let z = 0; z < R; z++) for (let x = 0; x < R; x++) {
    let L = 15;
    for (let y = HEIGHT - 1; y >= 0; y--) {
      const c = x + z * R + y * LAYER;
      const f = FILTER[rb[c]];
      if (f) { if (y > maxY) maxY = y; L = f >= 15 ? 0 : Math.max(0, L - f); }
      sky[c] = L;
      if (!L) { break; }
    }
  }
  // Then sideways: seed every lit cell next to a darker open one.
  let tail = 0;
  const top = Math.min(HEIGHT - 1, maxY + 1);
  for (let y = 0; y <= top; y++) for (let z = 0; z < R; z++) for (let x = 0; x < R; x++) {
    const c = x + z * R + y * LAYER;
    const L = sky[c];
    if (L < 2) continue;
    const t = L - 1;
    if ((x > 0 && sky[c - 1] < t && FILTER[rb[c - 1]] < 15) ||
        (x < R - 1 && sky[c + 1] < t && FILTER[rb[c + 1]] < 15) ||
        (z > 0 && sky[c - R] < t && FILTER[rb[c - R]] < 15) ||
        (z < R - 1 && sky[c + R] < t && FILTER[rb[c + R]] < 15) ||
        (y > 0 && sky[c - LAYER] < t && FILTER[rb[c - LAYER]] < 15)) {
      if (tail >= queue.length) grow();
      queue[tail++] = c;
    }
  }
  flood(sky, rb, 0, tail);
  // Blocks that glow.
  tail = 0;
  for (let c = 0; c < N; c++) {
    const e = EMIT[rb[c]];
    if (e) { blk[c] = e; hue[c] = LAMP[rb[c]]; if (tail >= queue.length) grow(); queue[tail++] = c; }
  }
  flood(blk, rb, 0, tail, hue);
  return { sky, blk, hue };
}

// The centre chunk's light, for the game (mob spawning, lighting mobs and the hand), and the lowest block with any
// sky light.
function centreLight(sky, blk) {
  const light = new Uint8Array(CHUNK * CHUNK * HEIGHT);
  let lowSky = HEIGHT;
  for (let y = 0; y < HEIGHT; y++) for (let lz = 0; lz < CHUNK; lz++) for (let lx = 0; lx < CHUNK; lx++) {
    const c = lx + CHUNK + (lz + CHUNK) * R + y * LAYER;
    light[lx + lz * CHUNK + y * CHUNK * CHUNK] = (sky[c] << 4) | blk[c];
    if (sky[c] && y < lowSky) lowSky = y;
  }
  return [light, lowSky];
}
// Only that light, as meshChunk gives it: for a world nobody draws (world.js).
export function lightChunk(chunks) { const { sky, blk } = computeLight(buildRegion(chunks)); return centreLight(sky, blk)[0]; }

// ---------------------------------------------------------------- geometry builder

// A mesh's vertices, packed small (what goes to the GPU, 19 bytes a vertex):
//   pos   Uint16 x3: the chunk-local position plus POS_OFF, in 256ths of a block (render.js scales the mesh by
//         1/256 and moves it back by POS_OFF)
//   uv    Uint16 x2: where in its tile, in tiles, plus UV_OFF, in 256ths. A joined face runs over several
//         tiles (u, v past 1): the shader repeats the tile (render.js TILE_UV_GLSL)
//   tile  Uint16:    which atlas tile (16 a row; 9 bits), and above it the colour of the block light there
//                    (lamps.js lampCode: a torch's where there's no other)
//   light Uint8 x4, normal Int8 x3 (normalized)
// Indices are kept per 16-block section of height (SECTIONS), so the 3D view can draw only the sections
// that can be seen (visibility.js): `sections` holds where each starts in the index.
export const POS_SCALE = 256, POS_OFF = 1, UV_OFF = 16, SECTION = 16, SECTIONS = HEIGHT / SECTION;
class Buf {
  constructor() {
    this.pos = new Uint16Array(4096 * 3); this.uv = new Uint16Array(4096 * 2); this.tl = new Uint16Array(4096); this.lt = new Uint8Array(4096 * 4);
    this.nm = new Int8Array(4096 * 3); this.n = 0;
    this.idx = Array.from({ length: SECTIONS }, () => []); this.sec = 0;
  }
  ensure() {
    if (this.n + 4 <= this.tl.length) return;
    const cap = this.tl.length * 2;
    const g = (A, k) => { const b = new A.constructor(cap * k); b.set(A); return b; };
    this.pos = g(this.pos, 3); this.uv = g(this.uv, 2); this.tl = g(this.tl, 1); this.lt = g(this.lt, 4); this.nm = g(this.nm, 3);
  }
  // (u, v: where in tile t, in tiles, v up)
  // (lamp: the light's colour as lamps.js lampCode)
  vert(x, y, z, t, u, v, sky, blk, ao, w, nx, ny, nz, lamp = NEUTRAL_C) {
    const i = this.n++;
    this.pos[i * 3] = Math.round((x + POS_OFF) * POS_SCALE); this.pos[i * 3 + 1] = Math.round((y + POS_OFF) * POS_SCALE); this.pos[i * 3 + 2] = Math.round((z + POS_OFF) * POS_SCALE);
    this.uv[i * 2] = Math.round((u + UV_OFF) * POS_SCALE); this.uv[i * 2 + 1] = Math.round((v + UV_OFF) * POS_SCALE);
    this.tl[i] = t | (lamp << LAMP_BITS);
    this.lt[i * 4] = sky; this.lt[i * 4 + 1] = blk; this.lt[i * 4 + 2] = ao; this.lt[i * 4 + 3] = w;
    this.nm[i * 3] = nx; this.nm[i * 3 + 1] = ny; this.nm[i * 3 + 2] = nz;
  }
  quad(flip) {
    const b = this.n - 4, idx = this.idx[this.sec];
    if (flip) idx.push(b + 1, b + 2, b + 3, b + 1, b + 3, b);
    else idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  out() {
    const n = this.n;
    let total = 0;
    const sections = new Uint32Array(SECTIONS + 1);
    for (let s = 0; s < SECTIONS; s++) { sections[s] = total; total += this.idx[s].length; }
    sections[SECTIONS] = total;
    const index = n > 65535 ? new Uint32Array(total) : new Uint16Array(total);
    for (let s = 0; s < SECTIONS; s++) index.set(this.idx[s], sections[s]);
    return {
      pos: this.pos.slice(0, n * 3), uv: this.uv.slice(0, n * 2), tile: this.tl.slice(0, n), light: this.lt.slice(0, n * 4), normal: this.nm.slice(0, n * 3),
      index, sections,
    };
  }
}

// Six faces: axis (0 x, 1 y, 2 z), sign, and tangent axes.
const FACES = [];
for (const [d, s] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
  const u = (d + 1) % 3, v = (d + 2) % 3;
  const corners = s > 0 ? [[0, 0], [1, 0], [1, 1], [0, 1]] : [[0, 0], [0, 1], [1, 1], [1, 0]];
  FACES.push({ d, s, u, v, corners, n: [d === 0 ? s : 0, d === 1 ? s : 0, d === 2 ? s : 0] });
}
// Face light: top 1, sides 0.8 / 0.65, bottom 0.5 (the classic block-world shading) is
// done in the shader from the normal.

function faceUV(f, p) {
  // p = [x, y, z] in 0..1 inside the cell; returns [u, v] with v up for sides.
  const [x, y, z] = p;
  if (f.d === 1) return [x, f.s > 0 ? 1 - z : z];
  if (f.d === 0) return [f.s > 0 ? 1 - z : z, y];
  return [f.s > 0 ? x : 1 - x, y];
}

// ---------------------------------------------------------------- greedy meshing
// Faces waiting to be joined (meshChunk): per face direction and block, a key (tile, light, shade: gA), the
// far side's light and shade (gC), the light's colour at its start and far side (gD) and its mark (gM: MARK). The greedy pass joins runs of equal keys into rectangles, never across a
// section of height (the 3D view culls by section), and empties the arrays again.
const CELLS = CHUNK * CHUNK * HEIGHT, DIMS = [CHUNK, HEIGHT, CHUNK];
const gA = new Uint32Array(6 * CELLS), gC = new Int32Array(6 * CELLS), gD = new Uint16Array(6 * CELLS), gM = new Uint8Array(6 * CELLS);
// which of a face's corners (FACES[].corners) is at (u, v) = (0, 0), (1, 0), (0, 1), (1, 1)
const K_POS = [0, 1, 3, 2], K_NEG = [0, 3, 1, 2];
const OVERLAP = 1 / POS_SCALE;
const STRIDE = [1, CHUNK * CHUNK, CHUNK];          // x, y, z steps in a face's cells
const gCount = new Uint16Array(6 * HEIGHT);         // faces waiting per direction and slice (empty slices are skipped)
function greedy(buf) {
  const cell = [0, 0, 0], at = [0, 0, 0];
  for (let fi = 0; fi < 6; fi++) {
    const f = FACES[fi], du = DIMS[f.u], dv = DIMS[f.v], su = STRIDE[f.u], sv = STRIDE[f.v], sd = STRIDE[f.d];
    for (let a = 0; a < DIMS[f.d]; a++) {
      if (!gCount[fi * HEIGHT + a]) continue;
      gCount[fi * HEIGHT + a] = 0;
      const base = fi * CELLS + a * sd;
      for (let j = 0; j < dv; j++) for (let i = 0; i < du; i++) {
        const g = base + i * su + j * sv, A = gA[g];
        if (!A) continue;
        const C = gC[g], D = gD[g], M = gM[g], mode = (A >>> 28) & 3;
        const same = (q) => gA[q] === A && gC[q] === C && gD[q] === D && gM[q] === M;
        // as wide as it goes along u, then as tall along v (a section of height at most)
        const uEnd = f.u === 1 ? Math.min(du, (((i / SECTION) | 0) + 1) * SECTION) : du;
        const vEnd = f.v === 1 ? Math.min(dv, (((j / SECTION) | 0) + 1) * SECTION) : dv;
        let w = 1;
        if (mode !== 2) for (let q = g + su; i + w < uEnd && same(q); w++, q += su);
        let h = 1;
        if (mode !== 1) grow: for (; j + h < vEnd; h++) {
          for (let k = 0, q = g + h * sv; k < w; k++, q += su) if (!same(q)) break grow;
        }
        for (let jj = 0; jj < h; jj++) for (let k = 0, q = g + jj * sv; k < w; k++, q += su) gA[q] = 0;
        at[f.d] = a; at[f.u] = i; at[f.v] = j;
        const x0 = at[0], y0 = at[1], z0 = at[2];
        const t = A & 511;
        const sky0 = (A >>> 9) & 255, blk0 = (A >>> 17) & 255, ao0 = ((A >>> 25) & 3) * 85;
        const sky1 = mode ? C & 255 : sky0, blk1 = mode ? (C >>> 8) & 255 : blk0, ao1 = mode ? ((C >>> 16) & 3) * 85 : ao0;
        buf.sec = (y0 / SECTION) | 0;
        buf.ensure();
        for (let k = 0; k < 4; k++) {
          const [cu, cv] = f.corners[k];
          cell[f.d] = f.s > 0 ? 1 : 0; cell[f.u] = cu ? w : 0; cell[f.v] = cv ? h : 0;
          const [u, v] = faceUV(f, cell);
          const far = mode === 1 ? cv : mode === 2 ? cu : 0;      // the far side's values (they change across the face)
          // a joined face reaches 1/256 of a block past its edges (the picture stays the same: same plane, the overlap
          // is under a pixel), so where its long edge meets other faces' corners part way along, no gap lets a pixel
          // of what's behind show through (T-junction hairlines)
          // (never down past the bottom of its section of height: the 3D view culls by section)
          if (cu || f.u !== 1 || y0 % SECTION) cell[f.u] += cu ? OVERLAP : -OVERLAP;
          if (cv || f.v !== 1 || y0 % SECTION) cell[f.v] += cv ? OVERLAP : -OVERLAP;
          buf.vert(x0 + cell[0], y0 + cell[1], z0 + cell[2], t, u, v, far ? sky1 : sky0, far ? blk1 : blk0, far ? ao1 : ao0, M, f.n[0] * 127, f.n[1] * 127, f.n[2] * 127, far ? D >> 8 : D & 255);
        }
        buf.quad(false);
      }
    }
  }
}

// ---------------------------------------------------------------- which sides of a section see each other
// For the 3D view's cave culling (visibility.js): per 16-block section of the centre chunk, a bit for each
// pair of its six sides (0 -x, 1 +x, 2 -y, 3 +y, 4 -z, 5 +z; bit order as PAIR there) that open blocks join.
const PAIRBIT = new Int8Array(36);
{ let n = 0; for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) { PAIRBIT[a * 6 + b] = PAIRBIT[b * 6 + a] = n++; } }
const S3 = CHUNK * CHUNK * SECTION, secSeen = new Uint8Array(S3), secStack = new Int32Array(S3);
export function sectionVis(rb) {
  const out = new Uint16Array(SECTIONS);
  for (let sy = 0; sy < SECTIONS; sy++) {
    secSeen.fill(0);
    let open = 0, bits = 0;
    const cellAt = (i) => (i & 15) + CHUNK + (((i >> 4) & 15) + CHUNK) * R + (sy * SECTION + (i >> 8)) * LAYER;   // i: x + z*16 + y*256
    for (let i = 0; i < S3; i++) if (OPAQUE[rb[cellAt(i)]]) secSeen[i] = 1; else open++;
    if (open === S3) { out[sy] = 0x7fff; continue; }
    for (let i0 = 0; i0 < S3; i0++) {
      if (secSeen[i0]) continue;
      let top = 0, faces = 0;
      secStack[top++] = i0; secSeen[i0] = 1;
      while (top) {
        const i = secStack[--top], x = i & 15, z = (i >> 4) & 15, y = i >> 8;
        if (x === 0) faces |= 1; if (x === 15) faces |= 2; if (y === 0) faces |= 4; if (y === 15) faces |= 8; if (z === 0) faces |= 16; if (z === 15) faces |= 32;
        if (x > 0 && !secSeen[i - 1]) { secSeen[i - 1] = 1; secStack[top++] = i - 1; }
        if (x < 15 && !secSeen[i + 1]) { secSeen[i + 1] = 1; secStack[top++] = i + 1; }
        if (z > 0 && !secSeen[i - 16]) { secSeen[i - 16] = 1; secStack[top++] = i - 16; }
        if (z < 15 && !secSeen[i + 16]) { secSeen[i + 16] = 1; secStack[top++] = i + 16; }
        if (y > 0 && !secSeen[i - 256]) { secSeen[i - 256] = 1; secStack[top++] = i - 256; }
        if (y < 15 && !secSeen[i + 256]) { secSeen[i + 256] = 1; secStack[top++] = i + 256; }
      }
      for (let a = 0; a < 6; a++) if (faces & (1 << a)) for (let b = a + 1; b < 6; b++) if (faces & (1 << b)) bits |= 1 << PAIRBIT[a * 6 + b];
    }
    out[sy] = bits;
  }
  return out;
}

// Build the mesh for the centre chunk. chunks: 3x3 block arrays; meta: the centre's.
// { greedy: false }: every face its own quad (tests). place [seed, cx, cz]: with the snow that can lie on it (settle.js).
export function meshChunk(chunks, meta, { greedy: joining = true, place = null } = {}) {
  const rb = buildRegion(chunks);
  const { sky, blk, hue } = computeLight(rb);
  const solid = new Buf(), water = new Buf();
  const flames = [];        // where torch flames burn (drawn and flickered by render.js)
  const at = (x, y, z) => x + z * R + y * LAYER;

  // per-vertex helpers
  const vLight = [0, 0, NEUTRAL], cell = [0, 0, 0];
  const cs = [0, 0, 0, 0], cb = [0, 0, 0, 0], ca = [0, 0, 0, 0], cl = [0, 0, 0, 0];
  // the colour of a cell's block light, and of the light round a corner (each cell's colour by its brightness)
  const lampAt = (c) => (blk[c] ? lampCode(hue[c]) : NEUTRAL_C);
  let lw = 0, la = 0, lb2 = 0;
  const lampAdd = (c) => { const b = blk[c]; if (b) { lw += b; la += b * (hue[c] & 255); lb2 += b * (hue[c] >> 8); } };
  const lampOut = () => (lw ? Math.round(la / lw) | (Math.round(lb2 / lw) << 8) : NEUTRAL);
  // how deep the water is from cell c down (0: not water), up to 12
  const depthAt = (c) => { let n = 0; while (n < 12 && c >= 0 && rb[c] === WATER) { n++; c -= LAYER; } return n; };
  function cornerLight(c, du, dv, f) {
    // c: index of the cell in front of the face; du/dv: steps along the tangents.
    const a = c, s1 = c + du, s2 = c + dv, cc = c + du + dv;
    const o1 = OPAQUE[rb[s1]], o2 = OPAQUE[rb[s2]], oc = OPAQUE[rb[cc]];
    let ss = sky[a], bb = blk[a], n = 1;
    lw = 0; la = 0; lb2 = 0; lampAdd(a);
    if (!o1) { ss += sky[s1]; bb += blk[s1]; n++; lampAdd(s1); }
    if (!o2) { ss += sky[s2]; bb += blk[s2]; n++; lampAdd(s2); }
    if (!oc && !(o1 && o2)) { ss += sky[cc]; bb += blk[cc]; n++; lampAdd(cc); }
    vLight[0] = ss / n; vLight[1] = bb / n; vLight[2] = lampOut();
    return o1 && o2 ? 0 : 3 - o1 - o2 - oc;
  }
  const stride = [1, LAYER, R];   // x, y, z steps in the region

  for (let y = 0; y < HEIGHT; y++) for (let lz = 0; lz < CHUNK; lz++) for (let lx = 0; lx < CHUNK; lx++) {
    const x = lx + CHUNK, z = lz + CHUNK;
    const c = at(x, y, z);
    const id = rb[c];
    if (!id) continue;
    const shape = SHAPE[id];
    const def = BLOCKS[id];
    const m = meta[lx + lz * CHUNK + y * CHUNK * CHUNK];
    solid.sec = water.sec = (y / SECTION) | 0;

    if (shape === S_CUBE || shape === S_CUTOUT) {
      const sway = (id === B.ashleaves || id === B.pineleaves) ? 1 : 0;
      const mark0 = EMIT[id] ? MARK.glow : id === B.glass ? MARK.glass : 0;
      for (let fi = 0; fi < 6; fi++) {
        const f = FACES[fi];
        const pos = [x, y, z];
        pos[f.d] += f.s;
        if (pos[1] < 0) continue;
        let nb = pos[1] >= HEIGHT ? 0 : rb[at(pos[0], pos[1], pos[2])];
        if (OPAQUE[nb]) continue;
        if (shape === S_CUTOUT && nb === id) continue;
        const front = pos[1] >= HEIGHT ? c : at(pos[0], pos[1], pos[2]);
        const mark = sway ? 0 : mark0 || (nb === WATER ? MARK.wet : 0);
        const t = f.d === 1 ? (f.s > 0 ? (id === B.farmland && (m & 1) ? WET_FARMLAND : def.top) : def.bottom) : def.side;
        const du = stride[f.u], dv = stride[f.v];
        for (let k = 0; k < 4; k++) {
          const [cu, cv] = f.corners[k];
          let ao = 3;
          if (pos[1] >= HEIGHT || pos[1] < 0) { vLight[0] = 15; vLight[1] = 0; vLight[2] = NEUTRAL; }
          else ao = cornerLight(front, cu ? du : -du, cv ? dv : -dv, f);
          cs[k] = (vLight[0] * 17) & 255; cb[k] = (vLight[1] * 17) & 255; ca[k] = ao; cl[k] = vLight[2];
        }
        // A face that doesn't sway waits for the greedy pass below, which joins it with its neighbours alike into
        // one bigger quad, when its light and shade are the same at all four corners (joined both ways), or
        // change only across one direction (joined along the other): what's drawn is the same (light that changes
        // only one way is a straight line across the face however it's cut), with far fewer triangles. Any other
        // face is made now.
        if (joining && !sway) {
          // corner k's values, and which corners are (cu, cv) = (0, 0), (1, 0), (0, 1), (1, 1)
          const K = f.s > 0 ? K_POS : K_NEG, a = K[0], b = K[1], c2 = K[2], d2 = K[3];
          const eq = (p, q) => cs[p] === cs[q] && cb[p] === cb[q] && ca[p] === ca[q] && (cl[p] === cl[q] || lampCode(cl[p]) === lampCode(cl[q]));
          const uFlat = eq(a, b) && eq(c2, d2), vFlat = eq(a, c2) && eq(b, d2);
          if (uFlat || vFlat) {
            const mode = uFlat && vFlat ? 0 : uFlat ? 1 : 2;      // 0: both ways, 1: along u, 2: along v
            const p0 = a, p1 = mode === 1 ? c2 : b;               // the values at its start and at its far side
            const g = fi * CELLS + lx + lz * CHUNK + y * CHUNK * CHUNK;
            gA[g] = 0x80000000 | t | (cs[p0] << 9) | (cb[p0] << 17) | (ca[p0] << 25) | (mode << 28);
            gC[g] = mode ? cs[p1] | (cb[p1] << 8) | (ca[p1] << 16) : 0;
            gD[g] = lampCode(cl[p0]) | (lampCode(cl[p1]) << 8); gM[g] = mark;
            gCount[fi * HEIGHT + (f.d === 0 ? lx : f.d === 1 ? y : lz)]++;
            continue;
          }
        }
        solid.ensure();
        for (let k = 0; k < 4; k++) {
          const [cu, cv] = f.corners[k];
          cell[0] = 0; cell[1] = 0; cell[2] = 0;
          cell[f.d] = f.s > 0 ? 1 : 0; cell[f.u] = cu; cell[f.v] = cv;
          const [u, v] = faceUV(f, cell);
          solid.vert(lx + cell[0], y + cell[1], lz + cell[2], t, u, v, cs[k], cb[k], ca[k] * 85, sway ? 255 : mark, f.n[0] * 127, f.n[1] * 127, f.n[2] * 127, lampCode(cl[k]));
        }
        solid.quad(ca[0] + ca[2] < ca[1] + ca[3]);
      }
    } else if (shape === S_LIQUID) {
      const above = y + 1 < HEIGHT ? rb[c + LAYER] : 0;
      const lvl = m & 7;
      const h = above === WATER ? 1 : lvl ? Math.max(0.12, (8 - lvl) / 9) : 0.88;
      for (let fi = 0; fi < 6; fi++) {
        const f = FACES[fi];
        const pos = [x, y, z];
        pos[f.d] += f.s;
        if (pos[1] < 0) continue;
        const nb = pos[1] >= HEIGHT ? 0 : rb[at(pos[0], pos[1], pos[2])];
        if (nb === WATER || (OPAQUE[nb] && !(f.d === 1 && f.s > 0))) continue;
        if (f.d === 1 && f.s > 0 && OPAQUE[nb]) continue;
        const front = pos[1] >= HEIGHT ? c : at(pos[0], pos[1], pos[2]);
        const ls = sky[front] * 17, lb = blk[front] * 17, lamp = lampAt(front), top = f.d === 1 && f.s > 0;
        const t = def.side;
        water.ensure();
        for (let k = 0; k < 4; k++) {
          const [cu, cv] = f.corners[k];
          cell[0] = 0; cell[1] = 0; cell[2] = 0;
          cell[f.d] = f.s > 0 ? 1 : 0; cell[f.u] = cu; cell[f.v] = cv;
          const yy = cell[1] * h;
          const [u, v] = faceUV(f, cell);
          // the surface: how deep the water is under this corner (the 4 columns round it; not water counts 0)
          let dp = 255;
          if (top) { const ox = cell[0] ? 0 : -1, oz = cell[2] ? 0 : -1; dp = 0; for (let a2 = 0; a2 < 2; a2++) for (let b2 = 0; b2 < 2; b2++) dp += depthAt(at(x + ox + a2, y, z + oz + b2)); dp = Math.min(255, Math.round(dp / 4 * DEPTH_STEP)); }
          water.vert(lx + cell[0], y + yy, lz + cell[2], t, u, v, ls, lb, dp, top ? 255 : 0, f.n[0] * 127, f.n[1] * 127, f.n[2] * 127, lamp);
        }
        water.quad(false);
      }
    } else if (shape === S_CROSS) {
      const ls = sky[c] * 17, lb = blk[c] * 17;
      const t = def.side;
      const j = ((lx * 7 + lz * 13 + y * 3) % 5) * 0.03;
      const q = [[0.15 + j, 0.15, 0.85 + j, 0.85], [0.85 - j, 0.15, 0.15 - j, 0.85]];
      for (const [ax, az, bx, bz] of q) {
        for (const side of [0, 1]) {
          solid.ensure();
          const p = side ? [[bx, bz, 0], [ax, az, 0], [ax, az, 1], [bx, bz, 1]] : [[ax, az, 0], [bx, bz, 0], [bx, bz, 1], [ax, az, 1]];
          const us = side ? [1, 0, 0, 1] : [0, 1, 1, 0];
          for (let k = 0; k < 4; k++) {
            const [px, pz, py] = p[k];
            solid.vert(lx + px, y + py * 0.95, lz + pz, t, us[k], py, ls, lb, 255, py ? 160 : 0, 0, 127, 0, lampAt(c));
          }
          solid.quad(false);
        }
      }
    } else if (shape === S_CROP) {
      // Four planes in a # over the soil, both sides, swaying a little at the top.
      const ls = sky[c] * 17, lb = blk[c] * 17;
      const t = def.side;
      for (const [ax, az, bx, bz] of [[0.25, 0, 0.25, 1], [0.75, 0, 0.75, 1], [0, 0.25, 1, 0.25], [0, 0.75, 1, 0.75]]) {
        for (const side of [0, 1]) {
          solid.ensure();
          const p = side ? [[bx, bz, 0], [ax, az, 0], [ax, az, 1], [bx, bz, 1]] : [[ax, az, 0], [bx, bz, 0], [bx, bz, 1], [ax, az, 1]];
          const us = side ? [1, 0, 0, 1] : [0, 1, 1, 0];
          for (let k = 0; k < 4; k++) {
            const [px, pz, py] = p[k];
            solid.vert(lx + px, y + py * 0.94, lz + pz, t, us[k], py, ls, lb, 255, py ? 110 : 0, 0, 127, 0, lampAt(c));
          }
          solid.quad(false);
        }
      }
    } else if (shape === S_TORCH) {
      torchStick(solid, flames, lx, y, lz, m, def, sky[c] * 17, blk[c] * 17, lampAt(c));
    } else if (shape !== S_NONE) {
      // Small shapes: torch, slab, door, ladder, bed, cactus, lantern.
      const ls = sky[c] * 17, lb = blk[c] * 17;
      for (const bx of blockBoxes(id, m)) {
        for (let fi = 0; fi < 6; fi++) {
          const f = FACES[fi];
          const lo = bx[f.d], hi = bx[f.d + 3];
          const onEdge = f.s > 0 ? hi >= 1 : lo <= 0;
          let fl = ls, fb = lb;
          if (onEdge) {
            const pos = [x, y, z];
            pos[f.d] += f.s;
            if (pos[1] >= 0 && pos[1] < HEIGHT) {
              const n2 = at(pos[0], pos[1], pos[2]);
              if (OPAQUE[rb[n2]]) continue;
              fl = Math.max(ls, sky[n2] * 17); fb = Math.max(lb, blk[n2] * 17);
            }
          }
          const t = f.d === 1 ? (f.s > 0 ? def.top : def.bottom) : def.side;
          solid.ensure();
          for (let k = 0; k < 4; k++) {
            const [cu, cv] = f.corners[k];
            cell[f.d] = f.s > 0 ? hi : lo;
            cell[f.u] = cu ? bx[f.u + 3] : bx[f.u];
            cell[f.v] = cv ? bx[f.v + 3] : bx[f.v];
            const [u, v] = faceUV(f, cell);
            solid.vert(lx + cell[0], y + cell[1], lz + cell[2], t, u, v, fl, fb, 255, 0, f.n[0] * 127, f.n[1] * 127, f.n[2] * 127, lampAt(c));
          }
          solid.quad(false);
        }
      }
    }
  }

  greedy(solid);

  const [light, lowSky] = centreLight(sky, blk);
  // The sun's shadows only fall where the sky's light reaches: the sections below the lowest open block with any
  // sky light (and one more) never cast a shadow anyone sees, and the shadow map leaves them out (visibility.js)
  const shadowFrom = Math.max(0, ((lowSky / SECTION) | 0) - 1);
  return { solid: solid.out(), water: water.out(), light, flames: new Float32Array(flames), vis: sectionVis(rb), shadowFrom, snow: place ? snowMesh(rb, sky, blk, ...place) : null };
}

// A torch: a square stick, standing up or leaning out from its wall, with the burning tip
// where a flame goes (render.js draws the flickering flame there).
const _v = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
function torchStick(buf, flames, lx, y, lz, meta, def, ls, lb, lamp) {
  const p = 1 / 16;
  let base, top, side;
  if (!meta) { base = [0.5, 0, 0.5]; top = [0.5, 10 * p, 0.5]; side = [1, 0, 0]; }
  else {
    const [dx, dz] = DIRS[meta - 1];          // toward the wall it hangs on
    base = [0.5 + dx * 7.9 * p, 3 * p, 0.5 + dz * 7.9 * p];
    top = [0.5 + dx * 3.2 * p, 13 * p, 0.5 + dz * 3.2 * p];
    side = [-dz, 0, dx];
  }
  const ax = [top[0] - base[0], top[1] - base[1], top[2] - base[2]];
  const len = Math.hypot(...ax);
  const u = ax.map((q) => q / len);
  // c: across the stick the other way (side x u)
  const cc = [side[1] * u[2] - side[2] * u[1], side[2] * u[0] - side[0] * u[2], side[0] * u[1] - side[1] * u[0]];
  const hw = p;
  const corner = (end, sa, sc) => _v(_v(end, side, sa * hw), cc, sc * hw);
  const ts = def.side, tt = def.top;
  const quad = (pts, n, uvs, t) => {
    // wind the quad to face out along n
    const e1 = [pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]], e2 = [pts[2][0] - pts[0][0], pts[2][1] - pts[0][1], pts[2][2] - pts[0][2]];
    const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] < 0) { pts = [pts[0], pts[3], pts[2], pts[1]]; uvs = [uvs[0], uvs[3], uvs[2], uvs[1]]; }
    buf.ensure();
    for (let k = 0; k < 4; k++) buf.vert(lx + pts[k][0], y + pts[k][1], lz + pts[k][2], t, uvs[k][0], uvs[k][1], ls, lb, 255, 0, Math.round(n[0] * 127), Math.round(n[1] * 127), Math.round(n[2] * 127), lamp);
    buf.quad(false);
  };
  const v1 = 10 * p;                          // the stick's pixels in the torch tile
  for (const [sa, sc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const n = sa ? side.map((q) => q * sa) : cc.map((q) => q * sc);
    const pa = sa ? [sa, -1] : [-1, sc], pb = sa ? [sa, 1] : [1, sc];
    const pts = [corner(base, pa[0], pa[1]), corner(base, pb[0], pb[1]), corner(top, pb[0], pb[1]), corner(top, pa[0], pa[1])];
    quad(pts, n, [[7 * p, 0], [9 * p, 0], [9 * p, v1], [7 * p, v1]], ts);
  }
  for (const [end, s] of [[top, 1], [base, -1]]) {
    const pts = [corner(end, -1, -1), corner(end, 1, -1), corner(end, 1, 1), corner(end, -1, 1)];
    quad(pts, u.map((q) => q * s), [[7 * p, 7 * p], [9 * p, 7 * p], [9 * p, 9 * p], [7 * p, 9 * p]], s > 0 ? tt : ts);
  }
  const f = _v(top, u, 0.5 * p);
  flames.push(lx + f[0], y + f[1], lz + f[2]);
}
