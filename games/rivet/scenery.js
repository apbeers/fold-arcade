// Rivet Raid: the scenery. Painted parallax backdrops (built once per mission into
// tileable strips), the set dressing along the route (houses, palms, pipes, statues),
// and the ground, platform, wall and liquid tiles. Decoration only: sim.js never reads it.

import { TILE, T } from './levels.js';

const W = 320, H = 225;
// Smelter lava tiles: their two gradients (surface and deep), made once per canvas.
let lava = null;
function lavaGrad(ctx, surf) {
  if (lava?.ctx !== ctx) {
    const make = (top) => { const g = ctx.createLinearGradient(0, 0, 0, TILE); g.addColorStop(0, top); g.addColorStop(1, '#c03a14'); return g; };
    lava = { ctx, surf: make('#ff9a2a'), deep: make('#e0501a') };
  }
  return surf ? lava.surf : lava.deep;
}
const hash = (n) => { n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d); n = Math.imul(n ^ (n >>> 12), 0x297a2d39); return ((n ^ (n >>> 15)) >>> 0) / 4294967296; };
function rand(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hex = (c) => '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const dith = (x, y) => BAYER[(y & 3) * 4 + (x & 3)];

// periodic smooth noise: period P pixels, `cells` lattice points per period
function pnoise(P, cells, seed) {
  const v = Array.from({ length: cells }, (_, i) => hash(seed * 977 + i * 131));
  return (x) => {
    const f = (((x % P) + P) % P) / P * cells, i = Math.floor(f), t = f - i, s = t * t * (3 - 2 * t);
    return v[i % cells] + (v[(i + 1) % cells] - v[i % cells]) * s;
  };
}

// A canvas with a pixel buffer for per-pixel painting, then ordinary drawing on top.
function canvas(w, h) {
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d');
  const img = g.createImageData(w, h), d = img.data;
  let used = false;
  return {
    c, g, w, h,
    px(x, y, col, a = 255) { used = true; x = ((x % w) + w) % w; if (y < 0 || y >= h) return; const i = (y * w + x) * 4; d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = a; },
    commit() { if (used) g.putImageData(img, 0, 0); used = false; },
    // fill a rect, wrapping around the strip's width
    r(x, y, ww, hh, col) { g.fillStyle = col; x = Math.round(x); y = Math.round(y); g.fillRect(x, y, ww, hh); if (x + ww > w) g.fillRect(x - w, y, ww, hh); if (x < 0) g.fillRect(x + w, y, ww, hh); },
  };
}

// A mountain ridge painted per pixel: lit and shaded slopes, a bright rim, dithered strata.
function ridge(cv, { base, amp, cells, seed, lit, shade, rim, deep, strata = 0, sunRight = true, cells2 = 0, amp2 = 0 }) {
  const n1 = pnoise(cv.w, cells, seed), n2 = cells2 ? pnoise(cv.w, cells2, seed + 7) : () => 0;
  const fh = (x) => base - n1(x) * amp - n2(x) * amp2, top = (x) => Math.round(fh(x));
  const L = rgb(lit), S = rgb(shade), Rm = rgb(rim), D = rgb(deep || shade);
  for (let x = 0; x < cv.w; x++) {
    const y0 = top(x), slope = (fh(x + 3) - fh(x - 3)) / 6;
    const light = Math.max(0, Math.min(1, 0.5 + (sunRight ? slope : -slope) * 1.6));   // 1 = facing the sun
    for (let y = Math.max(0, y0); y < cv.h; y++) {
      const depth = (y - y0) / Math.max(8, cv.h - y0);
      let c = dith(x, y) < light ? L : S;
      if (Math.abs(light - 0.5) < 0.2 && dith(x + 1, y) < 0.5) c = mix(L, S, 0.5);
      c = mix(c, D, Math.min(1, depth * 1.1));
      if (strata && ((y + Math.round(n1(x * 2) * 5)) % strata) === 0 && dith(x, y) < 0.5) c = mix(c, D, 0.3);
      if (y === y0) c = light > 0.45 ? Rm : mix(S, Rm, 0.3);
      cv.px(x, y, c);
    }
  }
  return top;
}

function cloud(cv, cx, cy, size, light, mid, dark, seed) {
  const rn = rand(seed), blobs = [];
  for (let i = 0; i < 5 + size / 6; i++) blobs.push([cx + (rn() - 0.5) * size * 1.6, cy - rn() * size * 0.35, size * (0.25 + rn() * 0.3)]);
  const L = rgb(light), M = rgb(mid), D = rgb(dark);
  for (let y = Math.floor(cy - size); y <= cy + 2; y++) for (let x = Math.floor(cx - size * 1.4); x <= cx + size * 1.4; x++) {
    let inside = false, best = 0;
    for (const [bx, by, br] of blobs) { const d = Math.hypot(x - bx, (y - by) * 1.3); if (d < br) { inside = true; best = Math.max(best, (by - y) / br + (1 - d / br) * 0.5); } }
    if (!inside) continue;
    const t = (y - (cy - size * 0.6)) / (size * 0.6);
    let c = t < 0.2 ? L : t < 0.7 ? (dith(x, y) < 0.5 + best * 0.4 ? L : M) : t < 0.95 ? (dith(x, y) < 0.5 ? M : D) : D;
    cv.px(x, y, c);
  }
}

// ---------------------------------------------------------------- props (drawn with rects)

function palm(r, x, y, h, lean, s = 1, cols = {}) {
  const trunk = cols.trunk || '#8a6a42', tD = cols.trunkD || '#5a4228', tL = cols.trunkL || '#b8966a';
  const leaf = cols.leaf || '#4e9a3a', lD = cols.leafD || '#2e6a26', lL = cols.leafL || '#8acc5a';
  let tx = x;
  for (let i = 0; i < h; i += 2) {
    const k = i / h, xx = Math.round(x + lean * k * k * h * 0.4);
    const w = Math.max(2, Math.round((4 - k * 1.5) * s));
    r(xx, y - i - 2, w, 2, trunk); r(xx, y - i - 2, 1, 2, tL); r(xx + w - 1, y - i - 2, 1, 2, tD);
    if ((i / 2) % 3 === 0) r(xx, y - i - 1, w, 1, tD);
    tx = xx + w / 2;
  }
  const ty = y - h;
  const fronds = [[-1, -0.25], [-0.75, 0.35], [-0.35, 0.65], [0.35, 0.65], [0.75, 0.35], [1, -0.25], [0.15, -0.6], [-0.2, -0.55]];
  for (const [dx, droop] of fronds) {
    const len = (14 + Math.abs(dx) * 6) * s;
    for (let i = 0; i < len; i++) {
      const k = i / len, fx = Math.round(tx + dx * i), fy = Math.round(ty + droop * i * 0.6 + k * k * 9 * s - (droop < 0 ? 0 : 2));
      const wd = Math.max(1, Math.round((1 - k) * 3 * s));
      r(fx, fy, 1, wd + 1, lD); r(fx, fy, 1, wd, leaf); if (i % 3 === 0) r(fx, fy - 1, 1, 1, lL);
      if (i % 2 === 0 && k > 0.2) r(fx, fy + wd + 1, 1, Math.round(2 * s), lD);
    }
  }
  r(tx - 2, ty - 1, 3, 3, '#6a4a20'); r(tx + 1, ty, 3, 3, '#7a5a28'); r(tx - 1, ty, 1, 1, '#a07a40');
}

function adobe(r, x, y, w, h, o = {}) {
  const wall = o.wall || '#d8a874', wL = o.wallL || '#f0c898', wD = o.wallD || '#a87448', wDD = o.wallDD || '#7a5232';
  r(x, y - h, w, h, wall);
  r(x, y - h, 2, h, wL); r(x + w - 3, y - h, 3, h, wD);
  for (let i = 0; i < w * h / 30; i++) { const px = x + 2 + Math.floor(hash(x * 31 + i) * (w - 5)), py = y - h + Math.floor(hash(x * 17 + i * 7) * h); r(px, py, 2 + (i % 2), 1, i % 3 ? wD : wL); }
  // cracks and bare brick
  r(x + w * 0.2, y - h * 0.7, 8, 5, wD); r(x + w * 0.2 + 1, y - h * 0.7 + 1, 3, 1, wDD); r(x + w * 0.2 + 4, y - h * 0.7 + 3, 3, 1, wDD);
  // roof parapet
  r(x - 2, y - h - 3, w + 4, 4, wL); r(x - 2, y - h, w + 4, 1, wD);
  for (let i = 0; i < w; i += 10) r(x + i, y - h - 6, 5, 3, wL);
  // door arch and windows
  const dx = x + Math.round(w * 0.55), dw = 12;
  r(dx, y - 20, dw, 20, wDD); r(dx + 2, y - 22, dw - 4, 2, wDD); r(dx + 1, y - 19, dw - 2, 19, '#3a2416'); r(dx + 1, y - 19, 2, 19, '#24160c');
  r(dx - 2, y - 23, dw + 4, 2, wD);
  for (const wx of [x + 6, x + w - 18]) if (wx + 10 < dx || wx > dx + dw) { r(wx, y - h + 10, 9, 10, wDD); r(wx + 1, y - h + 11, 7, 8, '#2a1a10'); r(wx + 1, y - h + 11, 7, 2, '#4a3020'); r(wx - 1, y - h + 20, 11, 2, wL); }
  // a striped awning over the door
  if (o.awning) {
    const [a, b] = o.awning, ax = dx - 8, ay = y - 30;
    for (let i = 0; i < dw + 16; i++) { const c = Math.floor(i / 4) % 2 ? a : b; r(ax + i, ay + Math.floor(i / 9), 1, 6, c); }
    r(ax, ay + 6, dw + 16, 1, '#00000050');
    for (let i = 0; i < dw + 16; i += 4) r(ax + i, ay + 6 + Math.floor(i / 9), 2, 2, Math.floor(i / 4) % 2 ? a : b);
    r(ax, ay + 6, 1, 23, '#6a4a2a'); r(ax + dw + 15, ay + 6, 1, 23, '#6a4a2a');
  }
  // a sign board above
  if (o.sign) {
    r(x + 6, y - h - 16, w - 12, 11, '#5a3a22'); r(x + 7, y - h - 15, w - 14, 9, o.sign); r(x + 7, y - h - 15, w - 14, 1, '#ffffff40');
    for (let i = 0; i < (w - 20) / 7; i++) r(x + 10 + i * 7, y - h - 12, 4, 3, '#ffffffa0');
    r(x + 9, y - h - 6, 1, 4, '#3a2416'); r(x + w - 10, y - h - 6, 1, 4, '#3a2416');
  }
}

function sandbags(r, x, y, n, rows = 2) {
  for (let j = 0; j < rows; j++) for (let i = 0; i < n - j; i++) {
    const bx = x + i * 9 + j * 4, by = y - 5 - j * 5;
    r(bx, by, 9, 5, '#8a7650'); r(bx + 1, by, 7, 1, '#b8a070'); r(bx, by + 4, 9, 1, '#5a4a30'); r(bx + 4, by + 1, 1, 3, '#6a5a3a');
  }
}

function bones(r, x, y) {
  r(x, y - 3, 22, 1, '#e8e0c8'); r(x + 18, y - 5, 5, 4, '#e8e0c8'); r(x + 19, y - 4, 1, 1, '#3a2a1a');
  for (let i = 2; i < 18; i += 3) { r(x + i, y - 6, 1, 7, '#d8d0b0'); r(x + i, y - 6, 1, 1, '#f8f4e8'); }
  r(x - 3, y - 6, 3, 6, '#d8d0b0');
}

function wreck(r, x, y, w, h) {
  for (let i = 0; i < w; i++) {
    const k = i / w, top = Math.round(y - h + Math.pow(Math.abs(k - 0.45) * 2, 3) * h * 0.4);
    const bot = Math.round(y - Math.max(0, (1 - Math.abs(k - 0.5) * 2)) * 3);
    r(x + i, top, 1, bot - top, i % 9 === 0 ? '#5a2e1a' : '#8a4a2a');
    r(x + i, top, 1, 2, '#c87040');
    if (hash(x + i) > 0.7) r(x + i, top + 3 + Math.floor(hash(i * 3 + x) * (bot - top - 4)), 1, 2, '#3a1e12');
  }
  r(x + w * 0.35, y - h - 22, 3, 24, '#5a3a22'); r(x + w * 0.35 - 7, y - h - 18, 17, 2, '#5a3a22');
  r(x + w * 0.6, y - h * 0.7, 10, 7, '#2a160c'); r(x + w * 0.2, y - h * 0.6, 7, 6, '#2a160c');
}

function scrub(r, x, y, c = ['#6a8a3a', '#4a6a2a', '#9aba5a']) {
  for (let i = 0; i < 7; i++) { const hh = 3 + Math.floor(hash(x + i * 13) * 5); r(x + i * 2 - 1 + (i % 2), y - hh, 1, hh, c[i % 2]); }
  r(x, y - 2, 13, 2, c[1]); r(x + 3, y - 5, 1, 1, c[2]); r(x + 8, y - 6, 1, 1, c[2]);
}

function pipeRun(r, x, y, w, d = 8) {
  r(x, y - d, w, d, '#6a727c'); r(x, y - d, w, 2, '#a4acb6'); r(x, y - 3, w, 3, '#40464e');
  for (let i = 4; i < w; i += 28) { r(x + i, y - d - 1, 4, d + 2, '#8a929c'); r(x + i, y - d - 1, 4, 1, '#c8d0d8'); r(x + i + 1, y - 4, 2, 1, '#2a2e34'); }
}

function tank(r, x, y, w, h) {
  r(x, y - h, w, h, '#7a5a48'); r(x + 2, y - h, w - 4, 2, '#a88068'); r(x, y - h + 3, 3, h - 3, '#9a7258'); r(x + w - 4, y - h + 3, 4, h - 3, '#4e3428');
  for (let i = 6; i < h; i += 9) r(x, y - h + i, w, 1, '#4e3428');
  r(x + 4, y - h + 5, w - 8, 6, '#ffd040'); for (let i = 0; i < w - 8; i += 6) r(x + 4 + i, y - h + 5, 3, 6, '#2a2420');
  r(x + w / 2 - 2, y - h - 6, 4, 6, '#5a6470'); r(x + w / 2 - 4, y - h - 7, 8, 2, '#8a96a4');
}

function furnace(r, x, y) {
  r(x, y - 46, 30, 46, '#5a4a44'); r(x - 4, y - 50, 38, 6, '#7a6660'); r(x - 4, y - 50, 38, 1, '#a08880');
  r(x + 2, y - 46, 3, 46, '#7a6660'); r(x + 26, y - 46, 4, 46, '#3a302c');
  for (let i = 0; i < 46; i += 8) r(x, y - 46 + i, 30, 1, '#3a302c');
  r(x + 7, y - 20, 16, 14, '#2a1a14'); r(x + 9, y - 18, 12, 12, '#ff7a1a'); r(x + 11, y - 14, 8, 8, '#ffd060'); r(x + 13, y - 12, 4, 4, '#fff4c0');
  r(x + 10, y - 66, 10, 16, '#4a3c38'); r(x + 9, y - 68, 12, 3, '#6a5a54');
}

function lamp(r, x, y, h = 34) {
  r(x, y - h, 3, h, '#3a3028'); r(x - 1, y - 3, 5, 3, '#2a221c'); r(x + 1, y - h, 1, h - 4, '#5a4a3c');
  r(x - 3, y - h - 8, 9, 2, '#8a6a30'); r(x - 2, y - h - 6, 7, 7, '#ffd070'); r(x - 1, y - h - 5, 5, 5, '#fff4c0'); r(x - 3, y - h + 1, 9, 2, '#8a6a30');
  r(x, y - h - 10, 3, 2, '#d4a640');
}

function statue(r, x, y) {
  r(x - 2, y - 12, 26, 12, '#6e6458'); r(x - 2, y - 12, 26, 2, '#a49a84'); r(x - 2, y - 2, 26, 2, '#463e36');
  r(x + 4, y - 46, 14, 34, '#8a7a5a'); r(x + 4, y - 46, 3, 34, '#b8a47a'); r(x + 15, y - 46, 3, 34, '#5a4e3a');
  r(x + 6, y - 56, 10, 10, '#8a7a5a'); r(x + 7, y - 56, 3, 9, '#b8a47a'); r(x + 7, y - 60, 8, 4, '#d4a640'); r(x + 9, y - 62, 4, 2, '#f0d070');
  r(x + 17, y - 44, 4, 16, '#8a7a5a'); r(x + 18, y - 60, 2, 48, '#5a4e3a'); r(x + 15, y - 64, 8, 6, '#d4a640');
  for (let i = 0; i < 34; i += 6) r(x + 7, y - 44 + i, 8, 1, '#6e6050');
}

function banner(r, x, y, col = '#b8382a') {
  r(x, y - 60, 2, 60, '#4a3a2a'); r(x - 1, y - 62, 4, 2, '#d4a640');
  r(x + 2, y - 58, 14, 26, col); r(x + 2, y - 58, 14, 1, '#ffffff40'); r(x + 13, y - 58, 3, 26, '#00000040');
  r(x + 2, y - 32, 5, 4, col); r(x + 11, y - 32, 5, 4, col);
  r(x + 6, y - 50, 6, 6, '#d4a640'); r(x + 7, y - 49, 4, 4, col); r(x + 8, y - 48, 2, 2, '#d4a640');
}

function arch(r, x, y, w, h) {
  const st = '#6e6458', sL = '#9a8e7a', sD = '#463e36';
  r(x, y - h, 10, h, st); r(x, y - h, 2, h, sL); r(x + 8, y - h, 2, h, sD);
  r(x + w - 10, y - h, 10, h, st); r(x + w - 10, y - h, 2, h, sL); r(x + w - 2, y - h, 2, h, sD);
  r(x, y - h - 10, w, 10, st); r(x, y - h - 10, w, 2, sL); r(x, y - h - 1, w, 1, sD);
  for (let i = 0; i < w; i += 12) r(x + i, y - h - 6, 1, 5, sD);
  for (let i = 0; i < h; i += 7) { r(x, y - h + i, 10, 1, sD); r(x + w - 10, y - h + i, 10, 1, sD); }
  r(x + w / 2 - 3, y - h - 9, 6, 7, '#d4a640'); r(x + w / 2 - 1, y - h - 7, 2, 3, '#8a6420');
}

// ---------------------------------------------------------------- the three backdrops

const P = 512;   // strip width: every backdrop layer repeats every 512 px

function buildShore() {
  const L = [];
  // clouds (slowest)
  const cl = canvas(P, 170);
  const rn = rand(11);
  for (let i = 0; i < 9; i++) { const x = i * 57 + rn() * 30, y = 24 + (i % 3) * 40 + rn() * 30, s = 8 + rn() * 14 + (i % 3) * 3; cloud(cl, x, y, s, '#ffffff', '#e4eef8', '#b8cce4', i * 31); cloud(cl, x + P, y, s, '#ffffff', '#e4eef8', '#b8cce4', i * 31); cloud(cl, x - P, y, s, '#ffffff', '#e4eef8', '#b8cce4', i * 31); }
  cl.commit(); L.push({ c: cl.c, par: 0.04, y: -150, h: 170 });
  // far mountains: hazy lavender, then rose-sand mesas
  const fm = canvas(P, 90);
  ridge(fm, { base: 60, amp: 44, cells: 6, cells2: 19, amp2: 10, seed: 3, lit: '#c8bcd0', shade: '#a49cba', rim: '#e8e0f0', deep: '#b0b0c8' });
  ridge(fm, { base: 82, amp: 36, cells: 9, cells2: 27, amp2: 6, seed: 9, lit: '#e8b88a', shade: '#b8846a', rim: '#ffe0b0', deep: '#c8a088', strata: 5 });
  fm.commit(); L.push({ c: fm.c, par: 0.1, y: -80, h: 90 });
  // the sea is drawn per frame; then dunes with a ruined town, wrecks and palms
  const md = canvas(P, 120);
  ridge(md, { base: 70, amp: 22, cells: 5, cells2: 13, amp2: 6, seed: 21, lit: '#e8c084', shade: '#c49660', rim: '#fff0c0', deep: '#b8885a' });
  md.commit();
  const r = md.r.bind(md);
  const g = { r };
  wreck(r, 40, 62, 90, 20);
  for (const [x, h] of [[160, 26], [196, 34], [228, 22]]) { adobe(r, x, 66, 30, h, { wall: '#d0a880', wallL: '#e8c8a0', wallD: '#aa8462', wallDD: '#8a6a50' }); }
  r(268, 40, 18, 26, '#d0a880'); r(266, 30, 22, 10, '#d0a880'); r(277 - 9, 24, 18, 6, '#e8c8a0'); r(271, 18, 12, 6, '#d0a880'); r(275, 12, 4, 6, '#e8c8a0');   // a domed tower
  for (const [x, hh, ln] of [[140, 40, 0.6], [300, 46, -0.5], [400, 52, 0.4], [430, 38, -0.7], [10, 44, 0.5]]) palm(r, x, 68, hh, ln, 0.75, { trunk: '#8a7458', trunkD: '#6a5440', trunkL: '#aa9474', leaf: '#5a8a4a', leafD: '#3e6a36', leafL: '#86b06a' });
  for (let i = 0; i < 12; i++) scrub(r, Math.floor(hash(i * 7) * P), 72 + Math.floor(hash(i * 3) * 30), ['#8a9a5a', '#6a7a46', '#aaba7a']);
  L.push({ c: md.c, par: 0.35, y: -44, h: 120 });
  void g;
  return L;
}

function buildSmelter() {
  const L = [];
  const sm = canvas(P, 120);
  const rn = rand(5);
  for (let i = 0; i < 6; i++) { const x = i * 90 + rn() * 30, y = 30 + rn() * 50, s = 12 + rn() * 12; for (const o of [0, P, -P]) cloud(sm, x + o, y, s, '#e89a6a', '#b0605a', '#6a3448', i * 17); }
  sm.commit(); L.push({ c: sm.c, par: 0.04, y: -110, h: 120 });
  // far: refinery skyline, lit from the sunset behind
  const fr = canvas(P, 120);
  ridge(fr, { base: 100, amp: 18, cells: 7, seed: 41, lit: '#6a3a48', shade: '#5a3040', rim: '#c8704a', deep: '#4a2a3a' });
  fr.commit();
  { const r = fr.r.bind(fr);
    for (let i = 0; i < 14; i++) {
      const x = Math.floor(hash(i * 11) * P), w = 6 + Math.floor(hash(i * 5) * 10), h = 30 + Math.floor(hash(i * 3) * 70);
      r(x, 110 - h, w, h + 10, '#4a2838'); r(x, 110 - h, 1, h, '#a85a48'); r(x - 1, 110 - h, w + 2, 2, '#5a3040');
      if (i % 3 === 0) { r(x + 1, 108 - h - 4, w - 2, 3, '#ffb050'); r(x + 2, 108 - h - 7, w - 4, 3, '#ff7a30'); }
      for (let j = 0; j < h / 10; j++) if (hash(i * 7 + j) > 0.6) r(x + 2, 116 - h + j * 9, 2, 2, '#ffb05a');
    }
    for (let i = 0; i < 4; i++) { const x = 40 + i * 130, y = 92; for (let a = 0; a < 16; a++) r(x - 16 + a * 2, y - Math.round(Math.sqrt(256 - (a * 2 - 16) ** 2)), 2, 40, a < 4 ? '#a85a48' : '#4a2838'); r(x - 20, y + 2, 40, 2, '#5a3040'); }
  }
  L.push({ c: fr.c, par: 0.1, y: -96, h: 120 });
  // mid: sawtooth-roofed halls with glowing windows, a conveyor bridge
  const mh = canvas(P, 140);
  { const r = mh.r.bind(mh);
    for (let i = 0; i < 5; i++) {
      const x = i * 104 + Math.floor(hash(i) * 20), w = 80, top = 50 + Math.floor(hash(i * 9) * 30);
      r(x, top, w, 140 - top, '#3a2430'); r(x, top, 2, 140 - top, '#6a3a3a');
      for (let j = 0; j < w; j += 16) for (let k = 0; k < 10; k++) r(x + j + k, top - 10 + k, 1, 10 - k + 1, '#3a2430'), (k === 0 && r(x + j, top - 10, 1, 10, '#8a4a3a'));
      for (let j = 0; j < 4; j++) for (let k = 0; k < 3; k++) if (hash(i * 31 + j * 7 + k) > 0.35) { r(x + 8 + j * 18, top + 14 + k * 18, 10, 8, '#ff9a3a'); r(x + 8 + j * 18, top + 14 + k * 18, 10, 2, '#ffd080'); r(x + 12 + j * 18, top + 14 + k * 18, 1, 8, '#3a2430'); }
      r(x + w - 16, top - 40, 10, 40, '#2e1c26'); r(x + w - 17, top - 42, 12, 3, '#5a3438');
    }
    for (let x = 0; x < P; x += 2) { r(x, 40, 2, 4, '#2e1c26'); if (x % 24 === 0) { r(x, 44, 2, 30, '#2e1c26'); r(x - 6, 52, 14, 1, '#2e1c26'); } }
    r(0, 40, P, 1, '#7a4040');
  }
  mh.commit(); L.push({ c: mh.c, par: 0.32, y: -60, h: 140 });
  return L;
}

function buildCitadel() {
  const L = [];
  const fc = canvas(P, 130);
  { const r = fc.r.bind(fc);
    for (let i = 0; i < 16; i++) {
      const x = Math.floor(hash(i * 13) * P), w = 12 + Math.floor(hash(i * 3) * 14), h = 40 + Math.floor(hash(i * 7) * 70);
      r(x, 130 - h, w, h, '#2e2850'); r(x, 130 - h, 2, h, '#4a4270');
      const dr = Math.ceil(w / 2) + 1;
      for (let a = 0; a <= dr * 2; a++) { const hh = Math.round(Math.sqrt(Math.max(0, dr * dr - (a - dr) ** 2))); r(x + a - 1, 130 - h - hh, 1, hh, a < dr ? '#9a7a40' : '#6a5428'); }
      r(x + w / 2 - 1, 130 - h - dr - 5, 2, 5, '#c8a050');
      for (let j = 0; j < h / 12; j++) if (hash(i * 5 + j) > 0.4) r(x + 3 + (j % 2) * (w - 8), 136 - h + j * 11, 3, 4, '#ffd070');
    }
  }
  fc.commit(); L.push({ c: fc.c, par: 0.1, y: -110, h: 130 });
  // mid: the curtain wall, towers, banners and torches
  const mw = canvas(P, 140);
  { const r = mw.r.bind(mw);
    r(0, 40, P, 100, '#262040'); r(0, 40, P, 2, '#3e3664');
    for (let x = 0; x < P; x += 14) { r(x, 30, 8, 10, '#262040'); r(x, 30, 8, 1, '#3e3664'); }
    for (let y = 46; y < 140; y += 8) for (let x = (y / 8) % 2 ? 0 : 8; x < P; x += 16) r(x, y, 1, 7, '#201a36'), r(x, y + 7, 16, 1, '#201a36');
    for (let i = 0; i < 4; i++) {
      const x = 30 + i * 128;
      r(x, 6, 30, 134, '#2a2448'); r(x, 6, 3, 134, '#423a6a'); r(x + 26, 6, 4, 134, '#1c1832');
      for (let k = 0; k < 30; k += 8) r(x + k, 0, 5, 6, '#2a2448');
      r(x + 11, 24, 8, 12, '#ffc060'); r(x + 12, 25, 6, 10, '#fff0b0'); r(x + 14, 24, 2, 12, '#2a2448');
      r(x + 60, 48, 2, 30, '#3a2a20'); r(x + 62, 50, 12, 20, '#9a2e2a'); r(x + 62, 50, 12, 1, '#c85048'); r(x + 66, 56, 4, 4, '#d4a640');
    }
  }
  mw.commit(); L.push({ c: mw.c, par: 0.3, y: -50, h: 140 });
  return L;
}

const BUILD = { shore: buildShore, smelter: buildSmelter, citadel: buildCitadel };
const layers = {};

const SKY = {
  shore: [['#3a8ad8', 0], ['#7ec0ee', 0.45], ['#cde8f4', 0.8], ['#f4ecd0', 1]],
  smelter: [['#1e1028', 0], ['#5a2440', 0.35], ['#c0503a', 0.7], ['#ffb060', 1]],
  citadel: [['#0c0a20', 0], ['#1e1840', 0.45], ['#4a2e5e', 0.85], ['#7a4a6a', 1]],
};

export function drawBackdrop(ctx, theme, cx0, cy0, t) {
  if (!layers[theme]) layers[theme] = BUILD[theme]();
  const horizon = Math.round(168 - (cy0 - 170) * 0.3);
  const g = ctx.createLinearGradient(0, horizon - 170, 0, horizon);
  for (const [c, s] of SKY[theme]) g.addColorStop(s, c);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  if (theme === 'shore') {
    // the sun with a soft halo
    for (const [rr, a] of [[34, 0.12], [24, 0.18], [17, 0.3]]) { ctx.fillStyle = `rgba(255,250,220,${a})`; ctx.beginPath(); ctx.arc(150, horizon - 100, rr, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#fffbe8'; ctx.beginPath(); ctx.arc(150, horizon - 100, 12, 0, 7); ctx.fill();
  } else if (theme === 'smelter') {
    for (const [rr, a] of [[60, 0.1], [40, 0.16], [26, 0.25]]) { ctx.fillStyle = `rgba(255,200,120,${a})`; ctx.beginPath(); ctx.arc(90, horizon - 30, rr, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#ffe0a0'; ctx.beginPath(); ctx.arc(90, horizon - 30, 18, 0, 7); ctx.fill();
  } else {
    for (let i = 0; i < 60; i++) {
      const x = Math.floor(hash(i * 3) * W), y = Math.floor(hash(i * 7) * (horizon - 30));
      ctx.fillStyle = hash(i * 11 + Math.floor(t * 2)) > 0.85 ? '#ffffff' : hash(i) > 0.6 ? '#c8c0ff' : '#8a84b8'; ctx.fillRect(x, y, 1, 1);
    }
    for (const [rr, a] of [[30, 0.08], [20, 0.12]]) { ctx.fillStyle = `rgba(230,220,255,${a})`; ctx.beginPath(); ctx.arc(176, horizon - 112, rr, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#f4ecd8'; ctx.beginPath(); ctx.arc(176, horizon - 112, 13, 0, 7); ctx.fill();
    ctx.fillStyle = '#d8ccb0'; ctx.fillRect(170, horizon - 116, 4, 3); ctx.fillRect(178, horizon - 108, 5, 4); ctx.fillRect(180, horizon - 118, 2, 2);
  }
  const strip = (Ly, i) => {
    const off = ((cx0 * Ly.par) % P + P) % P;
    const y = horizon + Ly.y;
    ctx.drawImage(Ly.c, Math.floor(off), 0, Math.min(P - Math.floor(off), W), Ly.h, 0, y, Math.min(P - Math.floor(off), W), Ly.h);
    const done = P - Math.floor(off);
    if (done < W) ctx.drawImage(Ly.c, 0, 0, W - done, Ly.h, done, y, W - done, Ly.h);
    if (i === L.length - 1 || true) { /* fill below the strip */ }
  };
  const L = layers[theme];
  strip(L[0], 0); strip(L[1], 1);
  if (theme === 'shore') {
    // the sea between the mountains and the dunes
    ctx.fillStyle = '#2e78b8'; ctx.fillRect(0, horizon - 10, W, 60);
    ctx.fillStyle = '#4a98d0'; ctx.fillRect(0, horizon - 10, W, 2);
    ctx.fillStyle = '#5aa8dc'; ctx.fillRect(0, horizon - 8, W, 3);
    for (let i = 0; i < 22; i++) {
      const x = ((i * 53 - cx0 * 0.15 + Math.sin(t * 0.8 + i) * 3) % 340 + 340) % 340 - 10, y = horizon - 6 + (i % 5) * 3;
      ctx.fillStyle = (i + Math.floor(t * 3)) % 4 ? '#8ccaf0' : '#ffffff'; ctx.fillRect(Math.round(x), y, 6 + (i % 3) * 3, 1);
    }
  }
  for (let i = 2; i < L.length; i++) strip(L[i], i);
  // smoke from the far stacks
  if (theme === 'smelter') {
    for (let i = 0; i < 4; i++) {
      const bx = ((40 + i * 130 - cx0 * 0.1) % P + P) % P;
      for (let j = 0; j < 6; j++) {
        const k = (t * 6 + j * 9 + i * 5) % 54, a = 0.35 * (1 - k / 54);
        ctx.fillStyle = `rgba(90,60,80,${a})`; ctx.beginPath(); ctx.arc(bx + k * 0.6, horizon - 20 - k, 5 + k * 0.2, 0, 7); ctx.fill();
      }
    }
  }
  return horizon;
}

// ---------------------------------------------------------------- set dressing on the play plane

// Items stand on flat stretches of ground, chosen from the level's tiles (the same every run).
const decoCache = new WeakMap();
function decoFor(Lv) {
  let d = decoCache.get(Lv);
  if (d) return d;
  d = [];
  const top = (c) => { for (let r = 0; r < Lv.h; r++) { const t = Lv.tiles[r * Lv.w + c]; if (t) return t === T.GROUND ? r : -1; } return -1; };
  let c = 2;
  const rn = rand(Lv.cols * 7 + Lv.theme.length);
  while (c < Lv.w - 4) {
    const r = top(c);
    if (r < 0) { c++; continue; }
    let run = 1; while (c + run < Lv.w && top(c + run) === r) run++;
    // fill this flat stretch with a few things
    let x = c * TILE + 4;
    const end = (c + run) * TILE - 4, y = r * TILE;
    while (x < end - 20) {
      const kinds = KINDS[Lv.theme], k = kinds[Math.floor(rn() * kinds.length)];
      if (x + k.w > end) { x += 10; continue; }
      d.push({ k: k.n, x, y, s: Math.floor(rn() * 1000) });
      x += k.w + 10 + Math.floor(rn() * 60);
    }
    c += run;
  }
  decoCache.set(Lv, d);
  return d;
}

const KINDS = {
  shore: [{ n: 'house', w: 70 }, { n: 'palm', w: 30 }, { n: 'palm', w: 30 }, { n: 'bags', w: 30 }, { n: 'bones', w: 26 }, { n: 'scrub', w: 14 }, { n: 'hull', w: 80 }, { n: 'house2', w: 56 }, { n: 'posts', w: 40 }],
  smelter: [{ n: 'pipes', w: 90 }, { n: 'pipes', w: 90 }, { n: 'tank', w: 30 }, { n: 'furnace', w: 34 }, { n: 'ingots', w: 24 }, { n: 'girder', w: 50 }, { n: 'girder', w: 50 }, { n: 'barrier', w: 26 }, { n: 'ingots', w: 24 }],
  citadel: [{ n: 'lamp', w: 14 }, { n: 'statue', w: 28 }, { n: 'banner', w: 18 }, { n: 'arch', w: 64 }, { n: 'lamp', w: 14 }, { n: 'gear', w: 40 }],
};

// draw straight onto the screen canvas, wrapping nothing
function screenR(ctx) { return (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); }; }

const decoImg = new Map();   // each item painted once into its own canvas
function decoCanvas(theme, it) {
  const key = theme + it.k + (it.s % 3);
  let c = decoImg.get(key);
  if (c) return c;
  const cw = 120, ch = 110, by = 100, bx = 20;
  const cv = new OffscreenCanvas(cw, ch), g = cv.getContext('2d');
  const r = screenR(g);
  const v = it.s % 3;
  switch (it.k) {
    case 'house': adobe(r, bx, by, 64, 42 + v * 6, { awning: v === 1 ? ['#3a8a4a', '#e8e0c8'] : ['#c83a2a', '#f0e0c0'], sign: v === 2 ? '#3a6aa0' : '#8a3a2a' }); break;
    case 'house2': adobe(r, bx, by, 50, 36 + v * 4, { wall: '#c89a6a', wallL: '#e8b888', wallD: '#986a44', awning: v ? null : ['#2a6aa0', '#e8e0c8'] }); break;
    case 'palm': palm(r, bx + 12, by, 58 + v * 10, v === 1 ? -0.7 : 0.6, 1); break;
    case 'bags': sandbags(r, bx, by, 3, 2); break;
    case 'bones': bones(r, bx + 2, by); break;
    case 'scrub': scrub(r, bx, by); break;
    case 'hull': wreck(r, bx, by, 80, 24); break;
    case 'posts': for (let i = 0; i < 3; i++) { r(bx + i * 16, by - 16, 3, 16, '#6a4a2a'); r(bx + i * 16, by - 16, 1, 16, '#8a6a40'); } r(bx, by - 13, 35, 1, '#c8a060'); r(bx, by - 8, 35, 1, '#a88048'); break;
    case 'pipes': pipeRun(r, bx, by, 86, 10); pipeRun(r, bx + 10, by - 12, 60, 6); r(bx + 40, by - 34, 6, 22, '#6a727c'); r(bx + 38, by - 36, 10, 3, '#c8302a'); r(bx + 41, by - 38, 4, 2, '#c8302a'); break;
    case 'tank': tank(r, bx, by, 26, 38); break;
    case 'furnace': furnace(r, bx, by); break;
    case 'ingots': for (let j = 0; j < 3; j++) for (let i = 0; i < 3 - j; i++) { r(bx + i * 7 + j * 3, by - 4 - j * 4, 7, 4, '#c8a040'); r(bx + i * 7 + j * 3, by - 4 - j * 4, 7, 1, '#f8e080'); r(bx + i * 7 + j * 3 + 6, by - 4 - j * 4, 1, 4, '#8a6420'); } break;
    case 'girder': for (let i = 0; i < 50; i += 2) { r(bx + i, by - 36, 2, 3, '#7a6a64'); r(bx + i, by - 6, 2, 3, '#7a6a64'); } for (let i = 0; i < 50; i += 10) { for (let k = 0; k < 30; k++) { r(bx + i + Math.floor(k / 3), by - 33 + k, 1, 1, '#5a4c48'); } r(bx + i, by - 36, 2, 36, '#8a7a74'); } break;
    case 'barrier': for (let i = 0; i < 24; i++) r(bx + i, by - 12, 1, 6, Math.floor((i + 2) / 4) % 2 ? '#ffd040' : '#2a2420'); r(bx + 2, by - 6, 3, 6, '#5a5048'); r(bx + 19, by - 6, 3, 6, '#5a5048'); r(bx, by - 13, 24, 1, '#fff0a0'); break;
    case 'lamp': lamp(r, bx + 4, by, 30 + v * 4); break;
    case 'statue': statue(r, bx, by); break;
    case 'banner': banner(r, bx + 2, by, v ? '#9a2e2a' : '#2e5a8a'); break;
    case 'arch': arch(r, bx, by, 60, 50); break;
    case 'gear': { const cxg = bx + 20, cyg = by - 22; for (let a = 0; a < 12; a++) { const an = a / 12 * Math.PI * 2; r(cxg + Math.cos(an) * 17 - 2, cyg + Math.sin(an) * 17 - 2, 5, 5, '#b8903a'); } g.fillStyle = '#d4a640'; g.beginPath(); g.arc(cxg, cyg, 16, 0, 7); g.fill(); g.fillStyle = '#8a6420'; g.beginPath(); g.arc(cxg, cyg, 11, 0, 7); g.fill(); g.fillStyle = '#d4a640'; g.beginPath(); g.arc(cxg, cyg, 5, 0, 7); g.fill(); g.fillStyle = '#f0d070'; g.fillRect(cxg - 12, cyg - 13, 6, 2); r(cxg - 14, by - 6, 28, 6, '#6e6458'); r(cxg - 14, by - 6, 28, 1, '#a49a84'); break; }
  }
  c = { c: cv, bx, by, cw, ch };
  decoImg.set(key, c);
  return c;
}

export function drawDeco(ctx, Lv, cx0, cy0, t) {
  for (const it of decoFor(Lv)) {
    const x = it.x - cx0, y = it.y - cy0;
    if (x > W + 20 || x < -110) continue;
    const d = decoCanvas(Lv.theme, it);
    ctx.drawImage(d.c, Math.round(x - d.bx), Math.round(y - d.by));
    // lights that glow
    if (it.k === 'lamp' || it.k === 'furnace') {
      const gx = it.k === 'lamp' ? x + 5 : x + 15, gy = it.k === 'lamp' ? y - 34 - (it.s % 3) * 4 - 2 : y - 13;
      const f = 0.85 + Math.sin(t * 9 + it.s) * 0.08 + Math.sin(t * 23 + it.s) * 0.05;
      for (const [rr, a] of [[22, 0.07], [14, 0.1], [8, 0.14]]) { ctx.fillStyle = `rgba(255,190,90,${a * f})`; ctx.beginPath(); ctx.arc(gx, gy, rr * f, 0, 7); ctx.fill(); }
    }
  }
}

// ---------------------------------------------------------------- tiles

const GROUND = {
  shore: { base: '#d8a868', light: '#ecc488', dark: '#b07c48', deep: '#7a5232', speck: ['#c08c52', '#f0d098', '#9a6a3e'], lip: '#f8dca0', lipD: '#c89458', tuft: ['#8aa24a', '#6a842e', '#b4c870'] },
  smelter: { base: '#5a4a44', light: '#7a6a60', dark: '#3e322e', deep: '#221a18', speck: ['#6a5a50', '#8a7a6a', '#2e2420'], lip: '#9a8878', lipD: '#4a3c36', tuft: null },
  citadel: { base: '#8a8270', light: '#aaa088', dark: '#6a6252', deep: '#3a342c', speck: ['#7a7262', '#9a927e', '#5a5446'], lip: '#c4baa0', lipD: '#6a6252', tuft: ['#5a7a4a', '#3e5a34', '#7a9a62'] },
};

const texCache = {};
function groundTex(theme) {
  if (texCache[theme]) return texCache[theme];
  const G = GROUND[theme], S = 64;
  const cv = canvas(S, S);
  const n = pnoise(S, 8, 77), base = rgb(G.base), lt = rgb(G.light), dk = rgb(G.dark);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const v = n(x + y * 2.3) * 0.5 + n(x * 2 - y) * 0.5;
    let c = v > 0.62 ? (dith(x, y) < (v - 0.62) * 4 ? lt : base) : v < 0.38 ? (dith(x, y) < (0.38 - v) * 4 ? dk : base) : base;
    if (theme === 'citadel') {   // cobbles
      const row = Math.floor(y / 8), off = row % 2 ? 6 : 0;
      if (y % 8 === 0 || (x + off) % 12 === 0) c = dk;
      else if (y % 8 === 1 || (x + off) % 12 === 1) c = lt;
    }
    cv.px(x, y, c);
  }
  cv.commit();
  const r = cv.r.bind(cv), rn = rand(theme.length * 99);
  for (let i = 0; i < 40; i++) { const x = Math.floor(rn() * S), y = Math.floor(rn() * S), s = G.speck[i % 3]; r(x, y, 1 + (i % 3 === 0), 1, s); }
  if (theme === 'shore') for (let i = 0; i < 6; i++) { const x = Math.floor(rn() * 60), y = Math.floor(rn() * 60); r(x, y, 4, 3, '#a89070'); r(x + 1, y, 2, 1, '#d8c8a8'); r(x, y + 2, 4, 1, '#7a6448'); }
  if (theme === 'smelter') for (let i = 0; i < 5; i++) { const x = Math.floor(rn() * 56), y = Math.floor(rn() * 56); r(x, y, 7, 5, '#4a4a52'); r(x, y, 7, 1, '#7a7a86'); r(x + 1, y + 1, 1, 1, '#9a9aa6'); r(x + 5, y + 3, 1, 1, '#9a9aa6'); }
  texCache[theme] = cv.c;
  return cv.c;
}

function metalTile(theme, v, edges) {
  const key = `m${theme}${v}${edges}`;
  if (texCache[key]) return texCache[key];
  const c = new OffscreenCanvas(TILE, TILE), g = c.getContext('2d'), r = screenR(g);
  const [up, dn, lf, rt] = [edges & 1, edges & 2, edges & 4, edges & 8];
  if (theme === 'citadel') {
    r(0, 0, 16, 16, '#7a7062');
    for (const [y, off] of [[0, 0], [8, 8]]) { for (let x = -off; x < 16; x += 16) { r(x, y, 16, 1, '#a49a84'); r(x, y + 7, 16, 1, '#4e463c'); r(x + 15, y, 1, 8, '#4e463c'); r(x, y, 1, 8, '#9a907a'); } }
    if (v === 1) { r(4, 3, 3, 2, '#6a6052'); r(10, 11, 2, 2, '#6a6052'); }
    if (v === 2) { r(0, 7, 16, 1, '#d4a640'); r(0, 8, 16, 1, '#8a6a28'); }
  } else {
    const base = theme === 'shore' ? '#8a5034' : '#5e6874', lt = theme === 'shore' ? '#b47048' : '#8a96a4', dk = theme === 'shore' ? '#5a3020' : '#3a424c';
    r(0, 0, 16, 16, base);
    r(0, 0, 16, 1, lt); r(0, 0, 1, 16, lt); r(15, 0, 1, 16, dk); r(0, 15, 16, 1, dk);
    for (const [x, y] of [[2, 2], [13, 2], [2, 13], [13, 13]]) { r(x, y, 1, 1, lt); r(x + 1, y + 1, 1, 1, dk); }
    if (theme === 'shore') { for (let i = 0; i < 4; i++) r(Math.floor(hash(v * 7 + i) * 13) + 1, Math.floor(hash(v * 3 + i * 9) * 10) + 3, 2, 3 + (i % 2) * 3, i % 2 ? '#a0603a' : '#6a3a24'); r(3 + v * 3, 1, 1, 6, '#c08050'); }
    else { if (v === 0) { r(5, 5, 6, 6, '#2a2e34'); r(6, 6, 4, 4, '#ff8a3a'); r(7, 7, 2, 2, '#ffd080'); } if (v === 3) { r(1, 7, 14, 2, '#ffd040'); for (let i = 1; i < 15; i += 4) r(i, 7, 2, 2, '#2a2420'); } }
  }
  if (up) { r(0, 0, 16, 2, theme === 'citadel' ? '#c4baa0' : theme === 'shore' ? '#d08858' : '#aab6c4'); }
  if (dn) r(0, 14, 16, 2, '#00000050');
  if (lf) r(0, 0, 2, 16, '#ffffff22');
  if (rt) r(14, 0, 2, 16, '#00000040');
  texCache[key] = c;
  return c;
}

function platTile(theme, v) {
  const key = `p${theme}${v}`;
  if (texCache[key]) return texCache[key];
  const c = new OffscreenCanvas(TILE, 12), g = c.getContext('2d'), r = screenR(g);
  if (theme === 'smelter') {
    r(0, 0, 16, 2, '#9aa6b4'); r(0, 0, 16, 1, '#d0d8e0'); r(0, 2, 16, 3, '#4a525c');
    for (let i = 0; i < 16; i += 3) r(i, 2, 1, 3, '#2a2e34');
    r(0, 5, 16, 1, '#6a7480'); for (let i = 1; i < 16; i += 5) { r(i, 6, 1, 4, '#6a7480'); r(i + 1, 7 + (i % 2), 2, 1, '#4a525c'); }
  } else if (theme === 'citadel') {
    r(0, 0, 16, 5, '#8a7a62'); r(0, 0, 16, 1, '#c4b498'); r(0, 4, 16, 1, '#4e463c'); r(v % 2 ? 7 : 11, 1, 1, 3, '#5e5446');
    r(4, 5, 8, 3, '#6e6252'); r(6, 8, 4, 2, '#5e5446');
  } else {
    r(0, 0, 16, 5, '#9a6a3a'); r(0, 0, 16, 1, '#d09a5a'); r(0, 4, 16, 1, '#5a3a1e');
    r(v % 2 ? 6 : 10, 1, 1, 3, '#6a4424'); r(1, 2, 1, 1, '#3a2414'); r(14, 2, 1, 1, '#3a2414');
    r(2, 5, 3, 6, '#7a5230'); r(11, 5, 3, 6, '#7a5230'); r(2, 5, 1, 6, '#9a6a3a');
  }
  texCache[key] = c;
  return c;
}

export function drawTiles(ctx, Lv, cx0, cy0, t) {
  const G = GROUND[Lv.theme], tex = groundTex(Lv.theme);
  const c0 = Math.max(0, Math.floor(cx0 / TILE)), c1 = Math.min(Lv.w - 1, Math.floor((cx0 + W) / TILE));
  const r0 = Math.max(0, Math.floor(cy0 / TILE)), r1 = Math.min(Lv.h - 1, Math.floor((cy0 + H) / TILE));
  const at = (c, r) => (c < 0 || c >= Lv.w || r < 0 || r >= Lv.h ? 0 : Lv.tiles[r * Lv.w + c]);
  const deep = rgb(G.deep);
  // an air tile inside a pit: liquid below it in this column, and ground at or above this row nearby
  const pitRow = (c, r) => {
    let below = r + 1; while (below < Lv.h && at(c, below) === T.AIR) below++;
    if (at(c, below) !== T.HAZARD) return false;
    for (let d = 1; d <= 4; d++) for (const cc of [c - d, c + d]) { const t = at(cc, r); if (t === T.GROUND) return true; if (t === T.HAZARD) break; }
    return false;
  };
  for (let c = c0; c <= c1; c++) {
    let depth = -1;
    // how far below the surface each row is, for the darkening
    for (let r = 0; r <= r1; r++) {
      const tt = at(c, r);
      if (tt === T.GROUND) depth = depth < 0 ? 0 : depth + 1; else depth = -1;
      if (r < r0) continue;
      if (!tt) {
        // inside a pit: dark earth between the banks, above the liquid
        if (pitRow(c, r)) {
          const x = c * TILE - cx0, y = r * TILE - cy0;
          ctx.drawImage(tex, (c * TILE) % 64, (r * TILE) % 64, TILE, TILE, x, y, TILE, TILE);
          ctx.fillStyle = `rgba(${deep[0]},${deep[1]},${deep[2]},0.72)`; ctx.fillRect(x, y, TILE, TILE);
        }
        continue;
      }
      const x = c * TILE - cx0, y = r * TILE - cy0;
      if (tt === T.GROUND) {
        ctx.drawImage(tex, (c * TILE) % 64, (r * TILE) % 64, TILE, TILE, x, y, TILE, TILE);
        if (depth > 0) { ctx.fillStyle = `rgba(${deep[0]},${deep[1]},${deep[2]},${Math.min(0.75, depth * 0.11)})`; ctx.fillRect(x, y, TILE, TILE); }
        if (depth === 0) {
          // the surface lip: a bright crust and a dark line under it
          ctx.fillStyle = G.lip; ctx.fillRect(x, y, TILE, 2);
          ctx.fillStyle = G.light; ctx.fillRect(x, y + 2, TILE, 2);
          ctx.fillStyle = G.lipD; for (let i = 0; i < TILE; i += 2) ctx.fillRect(x + i, y + 4 + ((c * 7 + i) % 3 === 0 ? 1 : 0), 2, 1);
          if (Lv.theme === 'shore') { ctx.fillStyle = '#fff0c0'; for (let i = 0; i < 3; i++) ctx.fillRect(x + Math.floor(hash(c * 5 + i) * 13), y + 1, 3, 1); }
          if (at(c - 1, r) !== T.GROUND) { ctx.fillStyle = '#ffffff20'; ctx.fillRect(x, y, 2, TILE); }
          if (at(c + 1, r) !== T.GROUND) { ctx.fillStyle = '#00000030'; ctx.fillRect(x + TILE - 2, y, 2, TILE); }
        }
      } else if (tt === T.METAL) {
        const e = (at(c, r - 1) !== T.METAL ? 1 : 0) | (at(c, r + 1) !== T.METAL ? 2 : 0) | (at(c - 1, r) !== T.METAL ? 4 : 0) | (at(c + 1, r) !== T.METAL ? 8 : 0);
        ctx.drawImage(metalTile(Lv.theme, Math.floor(hash(c * 131 + r * 17) * 4), e), x, y);
      } else if (tt === T.PLAT) {
        ctx.drawImage(platTile(Lv.theme, c % 4), x, y);
      } else if (tt === T.HAZARD) {
        const surf = at(c, r - 1) !== T.HAZARD;
        if (Lv.theme === 'smelter') {
          // the lava's gradient is made once per canvas, in tile space, and moved to the tile
          ctx.translate(x, y); ctx.fillStyle = lavaGrad(ctx, surf); ctx.fillRect(0, 0, TILE, TILE); ctx.translate(-x, -y);
          if (surf) {
            for (let i = 0; i < TILE; i += 2) { const wy = Math.round(Math.sin((c * 16 + i) * 0.3 + t * 2) * 1.5); ctx.fillStyle = '#ffd060'; ctx.fillRect(x + i, y + 1 + wy, 2, 2); ctx.fillStyle = '#fff4b0'; if ((i + c) % 6 === 0) ctx.fillRect(x + i, y + 1 + wy, 1, 1); }
            if (hash(c * 9 + Math.floor(t * 3)) > 0.8) { ctx.fillStyle = '#fff0a0'; ctx.fillRect(x + 5, y + 4, 3, 3); ctx.fillStyle = '#ff7020'; ctx.fillRect(x + 6, y + 3, 1, 1); }
            ctx.fillStyle = 'rgba(255,140,40,0.18)'; ctx.fillRect(x - 2, y - 10, TILE + 4, 10);
          } else { ctx.fillStyle = '#ff7a2a'; if ((c + r + Math.floor(t * 2)) % 5 === 0) ctx.fillRect(x + 6, y + 6, 3, 2); }
        } else {
          const dark = Lv.theme === 'citadel';
          ctx.fillStyle = surf ? (dark ? '#2e5a70' : '#2a7ab8') : (dark ? '#1c3848' : '#1c5a94'); ctx.fillRect(x, y, TILE, TILE);
          if (surf) {
            for (let i = 0; i < TILE; i += 2) {
              const wy = Math.round(Math.sin((c * 16 + i) * 0.35 + t * 3) * 1.5);
              ctx.fillStyle = dark ? '#5a9ab0' : '#8ad0f0'; ctx.fillRect(x + i, y + 1 + wy, 2, 2);
              if ((i + c * 3 + Math.floor(t * 4)) % 7 === 0) { ctx.fillStyle = '#ffffff'; ctx.fillRect(x + i, y + wy, 2, 1); }
            }
            ctx.fillStyle = dark ? '#3a6a80' : '#4a9ad0'; ctx.fillRect(x, y + 5, TILE, 2);
          } else if ((c * 3 + r + Math.floor(t * 2)) % 9 === 0) { ctx.fillStyle = '#ffffff40'; ctx.fillRect(x + 4, y + 6, 4, 1); }
        }
      }
    }
  }
  // tufts on the crust, drawn above the tiles
  if (G.tuft) for (let c = c0; c <= c1; c++) {
    for (let r = r0; r <= r1; r++) {
      if (at(c, r) !== T.GROUND || at(c, r - 1)) continue;
      if (hash(c * 17 + 3) > 0.45) continue;
      const x = c * TILE - cx0 + Math.floor(hash(c) * 8), y = r * TILE - cy0;
      for (let i = 0; i < 5; i++) { const hh = 2 + Math.floor(hash(c * 13 + i) * 4); ctx.fillStyle = G.tuft[i % 2]; ctx.fillRect(x + i * 2, y - hh, 1, hh); }
      ctx.fillStyle = G.tuft[2]; ctx.fillRect(x + 4, y - 5, 1, 1);
      break;
    }
  }
}
