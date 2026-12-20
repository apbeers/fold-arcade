// The map and the compass.
//   - Compass (held): a dial on the HUD with the direction you face and a needle pointing home (your
//     bedroll, or where you began).
//   - Map (held): a small map in the corner. X opens the big map: the land from above, you, home, other
//     players, and vaults you've been near. A zooms, B / X / a tap outside closes.
// Colours come from each block's top texture (textures.js makes them), sampled lazily and cached.

import { BLOCKS, ITEMS, I, B, CHUNK, SEA, TINT } from './defs.js';
import { S, world, R } from './state.js';
import { text } from './screens.js';
import { vaultAt } from './structures.js';
import { column, landOf, onGenChange } from './gen.js';
import { KINDS as LAND_KINDS } from './land2.js';
import { KIND_COLOR, foundList, mapTarget } from './places.js';
import { KIND_NAMES } from './sites.js';
import { saved } from './saved.js';
import { inkedList } from './story.js';
import { markList } from './talk/marks.js';   // places villagers marked for you (talk/)

// Saved with the world (saved.js): vaults you've seen
saved('seenVaults', { fresh: () => [], clean: (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []) });

const MINI = 56, BIG = 150;
// What features add to the big map: buttons left of it ({ label, key: a controller button, go }: Travel,
// pastimes/travel.js) and marks on it (() => [{ x, z, color, label }]: attuned waystones)
export const MAP_BUTTONS = [];
export const MAP_MARKS = [];
const mapButton = (i) => ({ x: 160 - BIG / 2 - 50, y: 48 + BIG - 16 - i * 18, w: 46, h: 15 });
const cache = { key: '', t: 0, cols: null, n: 0, scale: 1 };
const blockCol = [];

// A block's colour seen from above (its top texture's average), with a fallback.
function colourOf(id) {
  if (blockCol[id]) return blockCol[id];
  const avg = R?.tileAvg?.[BLOCKS[id]?.top];
  const fallback = { [B.water]: [52, 96, 170], [B.turf]: [86, 140, 60], [B.sand]: [214, 200, 148], [B.stone]: [128, 128, 128], [B.snow]: [236, 240, 246], [B.snowturf]: [230, 236, 240] };
  blockCol[id] = avg || fallback[id] || [120, 110, 100];
  return blockCol[id];
}

// Land 2: grass, leaves and water take their land's colour on the map too (as render.js draws them),
// the kind looked up every 8 blocks and kept.
const kindAt = new Map();
let kindSeed = null;
onGenChange((seed) => { if (seed === kindSeed) kindAt.clear(); });     // the same seed with other land settings
function landTint(x, z, id) {
  const t = TINT[id];
  if (!t || landOf(S.seed) < 2) return null;
  if (kindSeed !== S.seed || kindAt.size > 40000) { kindAt.clear(); kindSeed = S.seed; }
  const key = (x >> 3) * 100000 + (z >> 3);
  let k = kindAt.get(key);
  if (k === undefined) { k = column(S.seed, (x >> 3) * 8 + 4, (z >> 3) * 8 + 4).kind; kindAt.set(key, k); }
  const d = LAND_KINDS[k];
  return d ? (t === 1 ? d.grass : t === 2 ? d.leaf : d.water) : null;
}

// Fill (or refresh) the grid of colours around the player: n x n cells, `scale` blocks per cell.
function refresh(n, scale, dt) {
  const P = S.player, key = `${n},${scale}`;
  cache.t -= dt;
  if (cache.key === key && cache.t > 0) return;
  cache.key = key; cache.t = 0.6; cache.n = n; cache.scale = scale;
  cache.cx = Math.floor(P.x); cache.cz = Math.floor(P.z);
  const cols = cache.cols = new Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = cache.cx + (i - n / 2) * scale, z = cache.cz + (j - n / 2) * scale;
    const y = world.surface(x, z);
    if (y < 0) { cols[i + j * n] = null; continue; }
    const id = world.get(x, y, z);
    const tint = landTint(x, z, id);
    const c = tint ? colourOf(id).map((v, k) => v * tint[k]) : colourOf(id), lift = Math.max(-0.25, Math.min(0.25, (y - 48) / 60));   // higher is lighter
    const top = world.get(x, y + 1, z), cover = top > 0 && BLOCKS[top].shape === 'cross' ? 0.9 : 1;
    cols[i + j * n] = `rgb(${c.map((v) => Math.round(Math.min(255, v * (1 + lift) * cover))).join(',')})`;
  }
}

function drawGrid(ctx, x0, y0, size, n) {
  const px = size / n;
  ctx.fillStyle = '#0b0e14'; ctx.fillRect(x0 - 2, y0 - 2, size + 4, size + 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const c = cache.cols?.[i + j * n];
    ctx.fillStyle = c || '#1a1f2a';
    ctx.fillRect(x0 + i * px, y0 + j * px, px + 0.05, px + 0.05);
  }
}

// A point in the world to the map, or null when off it.
function toMap(x, z, x0, y0, size, n) {
  const i = (x - cache.cx) / cache.scale + n / 2, j = (z - cache.cz) / cache.scale + n / 2;
  if (i < 0 || j < 0 || i >= n || j >= n) return null;
  return [x0 + i * size / n, y0 + j * size / n];
}

function marker(ctx, at, col, r = 2) { if (!at) return; ctx.fillStyle = '#000'; ctx.fillRect(at[0] - r - 0.5, at[1] - r - 0.5, r * 2 + 1, r * 2 + 1); ctx.fillStyle = col; ctx.fillRect(at[0] - r, at[1] - r, r * 2, r * 2); }

// You: an arrow pointing the way you face. Facing yaw 0 looks toward -z (up on the map).
function you(ctx, at, yaw) {
  const [x, y] = at, s = Math.sin(yaw), c = Math.cos(yaw);
  const pt = (f, r) => [x - s * f + c * r, y - c * f - s * r];
  ctx.fillStyle = '#000';
  ctx.beginPath(); for (const [f, r] of [[5, 0], [-3.5, 3.5], [-1.5, 0], [-3.5, -3.5]]) { const p = pt(f * 1.2, r * 1.2); ctx.lineTo(p[0], p[1]); } ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); for (const [f, r] of [[5, 0], [-3.5, 3.5], [-1.5, 0], [-3.5, -3.5]]) { const p = pt(f, r); ctx.lineTo(p[0], p[1]); } ctx.fill();
}

function overlay(ctx, x0, y0, size, n, big) {
  const home = S.bed || S.spawn;
  if (home) marker(ctx, toMap(home[0], home[2], x0, y0, size, n), '#ffd23a', big ? 2.5 : 1.5);
  for (const o of S.others || []) marker(ctx, toMap(o.x, o.z, x0, y0, size, n), '#7ac8ff', big ? 2 : 1.5);
  if (big) for (const key of S.seenVaults || []) {
    const [cx, cz] = key.split(',').map(Number);
    marker(ctx, toMap(cx * CHUNK + 8, cz * CHUNK + 8, x0, y0, size, n), S.vaults?.[key] ? '#8a8f98' : '#ff6a3a', 2.5);
  }
  if (big) {
    for (const f of Object.values(S.found || {})) {
      const at = toMap(f.x, f.z, x0, y0, size, n);
      if (!at) continue;
      ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(at[0], at[1], 3.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = KIND_COLOR[f.k] || '#fff'; ctx.beginPath(); ctx.arc(at[0], at[1], 2.3, 0, Math.PI * 2); ctx.fill();
    }
    if (chronicle()) inkMarks(ctx, x0, y0, size, n);
    for (const f of markList()) { const at = toMap(f.x, f.z, x0, y0, size, n); if (at) { ring(ctx, at, '#2a7a8a'); label(ctx, f.n, at[0], at[1] - 7); } }   // told of by villagers
    for (const marks of MAP_MARKS) for (const f of marks()) { const at = toMap(f.x, f.z, x0, y0, size, n); if (at) { ring(ctx, at, f.color || '#5ac8f0'); if (f.label) label(ctx, f.label, at[0], at[1] - 7); } }
    // treasure maps in your bag: an X where each leads
    for (const s of S.player.inv) {
      const t = mapTarget(s);
      if (t && !t.dug) cross(ctx, toMap(t.x, t.z, x0, y0, size, n), 3);
    }
  }
  you(ctx, [x0 + size / 2, y0 + size / 2], S.player.yaw);
}
// The Chronicle Map's inked places (story.js): a quill mark where each is, or, past the edge of the map, a
// mark on the edge pointing its way with its name and how far.
function inkMarks(ctx, x0, y0, size, n) {
  for (const f of inkedList()) {
    const at = toMap(f.x, f.z, x0, y0, size, n);
    if (at) { ring(ctx, at, '#8a2a1a'); label(ctx, f.n, at[0], at[1] - 7); continue; }
    // on the edge, toward it from the middle (you)
    const c = [x0 + size / 2, y0 + size / 2], dx = Math.sin(f.a), dz = -Math.cos(f.a);
    const t = (size / 2 - 5) / Math.max(Math.abs(dx), Math.abs(dz));
    const e = [c[0] + dx * t, c[1] + dz * t];
    ring(ctx, e, '#8a2a1a', 2.2);
    // the label inside the map, beside the mark: to its right on the left half, to its left on the right
    const left = e[0] < c[0], ly = Math.max(y0 + 7, Math.min(y0 + size - 7, e[1] + (e[1] < y0 + 12 ? 7 : e[1] > y0 + size - 12 ? -7 : 0)));
    text(ctx, `${f.n.length > 17 ? f.n.slice(0, 16) + '…' : f.n} · ${Math.round(f.d)}`, e[0] + (left ? 5 : -5), ly, { size: 5.5, align: left ? 'left' : 'right', color: '#ffe8b0' });
  }
}
function ring(ctx, at, col, r = 2.8) {
  ctx.fillStyle = '#f0e4c0'; ctx.beginPath(); ctx.arc(at[0], at[1], r + 1.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = col; ctx.beginPath(); ctx.arc(at[0], at[1], r, 0, Math.PI * 2); ctx.fill();
}
function label(ctx, s, x, y) { text(ctx, s.length > 26 ? s.slice(0, 25) + '…' : s, x, y, { size: 5.5, align: 'center', color: '#ffe8b0' }); }
function cross(ctx, at, r) {
  if (!at) return;
  ctx.lineCap = 'round';
  for (const [w, c] of [[3, '#000'], [1.6, '#e0302a']]) {
    ctx.strokeStyle = c; ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(at[0] - r, at[1] - r); ctx.lineTo(at[0] + r, at[1] + r); ctx.moveTo(at[0] + r, at[1] - r); ctx.lineTo(at[0] - r, at[1] + r); ctx.stroke();
  }
}

// Remember vaults you've passed near (their marker shows on the surface), for the big map.
let seenT = 0;
export function noteVaults(dt) {
  if ((seenT -= dt) > 0) return;
  seenT = 2;
  const P = S.player, cx = Math.floor(P.x / CHUNK), cz = Math.floor(P.z / CHUNK);
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
    const v = vaultAt(S.seed, cx + dx, cz + dz);
    if (v && !(S.seenVaults ||= []).includes(v.key)) S.seenVaults.push(v.key);
  }
}

const held = (id) => { const s = S.player.inv[S.player.hand]; return s && (s.id === id || (id === I.map && s.id === I.chronmap)); };   // the Chronicle Map is a map too
const chronicle = () => S.player.inv[S.player.hand]?.id === I.chronmap;

// ---------------------------------------------------------------- the big map, open
export function openMap() { S.mapView = { zoom: 1 }; cache.key = ''; }
export function updateMap(k, dt) {
  const inp = k.input, mv = S.mapView;
  if (inp.pressed('b') || inp.pressed('x') || !held(I.map)) { S.mapView = null; return; }
  if (inp.pressed('y')) mv.list = !mv.list;
  for (const b of MAP_BUTTONS) if (b.key && inp.pressed(b.key)) { S.mapView = null; b.go(); return; }
  const d = inp.dir?.(), list = mv.list ? placeList() : null;
  mv.scrollT = Math.max(0, (mv.scrollT || 0) - dt);
  const dy = inp.pressed('down') ? 1 : inp.pressed('up') ? -1 : d && Math.abs(d.y) > 0.6 && mv.scrollT <= 0 ? Math.sign(d.y) : 0;
  if (list && dy) { mv.top = Math.max(0, Math.min(Math.max(0, list.length - LIST_ROWS), (mv.top || 0) + dy)); mv.scrollT = 0.18; }
  if (inp.pressed('a') && !mv.list) { mv.zoom = mv.zoom === 1 ? 2 : mv.zoom === 2 ? 4 : 1; cache.key = ''; }
  const tap = inp.pointer?.();
  if (tap && tap.pressed) {
    const x0 = 160 - BIG / 2, y0 = 48;
    const bi = MAP_BUTTONS.findIndex((_, i) => { const b = mapButton(i); return tap.x >= b.x && tap.x < b.x + b.w && tap.y >= b.y && tap.y < b.y + b.h; });
    if (bi >= 0) { S.mapView = null; MAP_BUTTONS[bi].go(); return; }
    if (tap.y >= y0 + BIG + 3 && tap.y < y0 + BIG + 15 && Math.abs(tap.x - 160) < 60) mv.list = !mv.list;   // the Places button
    else if (tap.x < x0 || tap.x > x0 + BIG || tap.y < y0 || tap.y > y0 + BIG) S.mapView = null;
    else if (mv.list) { if (tap.x > x0 + BIG - 16 && tap.y < y0 + 16) S.mapView = null; }
    else if (tap.x > x0 + BIG - 16 && tap.y < y0 + 16) S.mapView = null;
    else { mv.zoom = mv.zoom === 1 ? 2 : mv.zoom === 2 ? 4 : 1; cache.key = ''; }
  }
  refresh(75, mv.zoom, dt);
}
export function drawMap(ctx) {
  const x0 = 160 - BIG / 2, y0 = 48, n = 75;
  ctx.fillStyle = '#000000a0'; ctx.fillRect(-320, -225, 960, 675);
  drawGrid(ctx, x0, y0, BIG, n);
  overlay(ctx, x0, y0, BIG, n, true);
  ctx.fillStyle = '#0b0e14'; ctx.fillRect(x0 + BIG - 14, y0, 14, 14);
  text(ctx, '✕', x0 + BIG - 7, y0 + 10.5, { size: 9, align: 'center' });
  text(ctx, 'N', x0 + BIG / 2, y0 + 9, { size: 8, align: 'center', color: '#ffd0a0' });
  if (S.mapView.list) drawPlaces(ctx, x0, y0);
  MAP_BUTTONS.forEach((b, i) => { const r = mapButton(i); ctx.fillStyle = '#2b3550'; ctx.fillRect(r.x, r.y, r.w, r.h); text(ctx, b.label, r.x + r.w / 2, r.y + 8, { size: 6.5, align: 'center' }); if (b.key) text(ctx, b.key.toUpperCase(), r.x + r.w / 2, r.y - 4, { size: 5, align: 'center', color: '#7d879a' }); });
  const n2 = placeList().length;
  text(ctx, S.mapView.list ? 'Y: back to the map' : `Y: Places (${n2})  ·  A zoom ${S.mapView.zoom}×  ·  ${Math.round(S.player.x)}, ${Math.round(S.player.z)}`, 160, y0 + BIG + 11, { size: 7, align: 'center', color: '#c8d0dc' });
}

// The places on the list: those you've found and, on the Chronicle Map, those inked on it but not found yet
// (marked as inked), nearest first.
function placeList() {
  const found = foundList();
  if (!chronicle()) return found;
  const more = inkedList().filter((f) => !found.some((g) => Math.abs(g.x - f.x) < 3 && Math.abs(g.z - f.z) < 3)).map((f) => ({ ...f, inked: true }));
  return [...found, ...more].sort((a, b) => a.d - b.d);
}
// The Places list over the map: what you've found, nearest first, with how far and which way.
const LIST_ROWS = 11;
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const bearing = (a) => COMPASS[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8];
function drawPlaces(ctx, x0, y0) {
  ctx.fillStyle = '#0b0e14e8'; ctx.fillRect(x0, y0, BIG, BIG);
  text(ctx, 'Places', x0 + 6, y0 + 10, { size: 8, color: '#ffe28a' });
  text(ctx, '✕', x0 + BIG - 7, y0 + 10.5, { size: 9, align: 'center' });
  const list = placeList(), top = Math.min(S.mapView.top || 0, Math.max(0, list.length - LIST_ROWS));
  if (!list.length) text(ctx, 'Nowhere yet: go exploring!', x0 + BIG / 2, y0 + 70, { size: 7, align: 'center', color: '#9aa3b5' });
  list.slice(top, top + LIST_ROWS).forEach((f, i) => {
    const y = y0 + 22 + i * 11.5;
    ctx.fillStyle = f.inked ? '#8a2a1a' : KIND_COLOR[f.k] || '#fff'; ctx.fillRect(x0 + 6, y - 3, 4, 4);
    text(ctx, f.n.length > 20 ? f.n.slice(0, 19) + '…' : f.n, x0 + 14, y + 1, { size: 6.5, color: f.inked ? '#f0c8a0' : '#e8ecf2' });
    text(ctx, f.d < 12 ? 'here' : `${Math.round(f.d)} ${bearing(f.a).replace('north', 'N').replace('south', 'S').replace('east', 'E').replace('west', 'W').replace('-', '')}`, x0 + BIG - 6, y + 1, { size: 6.5, align: 'right', color: '#9aa3b5' });
  });
  if (list.length > LIST_ROWS) text(ctx, `▲▼ ${top + 1}–${Math.min(list.length, top + LIST_ROWS)} of ${list.length}`, x0 + BIG / 2, y0 + BIG - 4, { size: 6, align: 'center', color: '#6a7388' });
}

// A treasure map held: a scrap of parchment round the X, drawn from the seed (it needn't be loaded).
const scrap = { key: '', img: null };
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function drawTreasureMap(ctx, slot) {
  const t = mapTarget(slot), P = S.player;
  const x0 = 8, y0 = S.opts.debug ? 98 : 58, size = 64, n = 32, step = 3;
  ctx.fillStyle = '#5a4020'; ctx.fillRect(x0 - 2, y0 - 2, size + 4, size + 4);
  if (!t) {
    ctx.fillStyle = '#d8c49a'; ctx.fillRect(x0, y0, size, size);
    text(ctx, 'Blank', x0 + size / 2, y0 + size / 2 + 2, { size: 7, align: 'center', color: '#6a5030', shadow: false });
    return;
  }
  if (scrap.key !== t.key) {
    scrap.key = t.key; scrap.cols = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const c = column(S.seed, t.x + (i - n / 2) * step, t.z + (j - n / 2) * step);
      const land = c.kind > 6 && LAND_KINDS[c.kind] ? hexRgb(LAND_KINDS[c.kind].map) : null;   // land 2's own kinds
      const base = land || c.h < SEA ? land || [96, 120, 132] : c.biome === 2 || c.biome === 5 ? [214, 190, 140] : c.biome === 3 ? [226, 222, 206] : c.h > 70 ? [150, 140, 120] : c.biome === 1 ? [120, 140, 90] : [160, 170, 110];
      const lift = c.h < SEA ? 0 : Math.max(-0.15, Math.min(0.2, (c.h - 50) / 80));
      // faded, like ink on old paper
      scrap.cols.push(`rgb(${base.map((v, k) => Math.round(((v * (1 + lift)) * 0.55 + [216, 196, 154][k] * 0.45))).join(',')})`);
    }
  }
  const px = size / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { ctx.fillStyle = scrap.cols[i + j * n]; ctx.fillRect(x0 + i * px, y0 + j * px, px + 0.05, px + 0.05); }
  if (!t.dug) cross(ctx, [x0 + size / 2, y0 + size / 2], 4);
  else text(ctx, 'Dug up', x0 + size / 2, y0 + size / 2 + 2, { size: 7, align: 'center', color: '#4a3010', shadow: false });
  const ix = (P.x - t.x) / step + n / 2, iz = (P.z - t.z) / step + n / 2;
  if (ix >= 0 && iz >= 0 && ix < n && iz < n) you(ctx, [x0 + ix * px, y0 + iz * px], P.yaw);
  const dist = Math.round(Math.hypot(t.x - P.x, t.z - P.z));
  const hint = dist < 4 ? 'Dig here!' : `X: ${dist} ${bearing(Math.atan2(t.x - P.x, -(t.z - P.z)))}`;
  text(ctx, hint, x0 + size / 2, y0 + size + 9, { size: 6, align: 'center', color: '#ffe28a' });
}

// ---------------------------------------------------------------- held: the HUD
export function drawHeldMap(ctx, k, dt) {
  const P = S.player;
  if (held(I.map) && !S.mapView) {
    refresh(MINI / 2, 1, dt);
    const x0 = 8, y0 = (S.opts.debug ? 98 : 58);
    drawGrid(ctx, x0, y0, MINI, MINI / 2);
    overlay(ctx, x0, y0, MINI, MINI / 2, false);
    text(ctx, 'X: open map', x0 + MINI / 2, y0 + MINI + 9, { size: 6, align: 'center', color: '#c8d0dc' });
  }
  if (held(I.tmap)) drawTreasureMap(ctx, P.inv[P.hand]);
  if (held(I.compass)) {
    const cx = 30, cy = (S.opts.debug ? 122 : 82), r = 18;
    ctx.fillStyle = '#0b0e14c0'; ctx.beginPath(); ctx.arc(cx, cy, r + 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d9cfb8'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    // the dial turns with you: north is where north is, relative to the way you face
    const rot = P.yaw;
    for (const [lab, a] of [['N', 0], ['E', Math.PI / 2], ['S', Math.PI], ['W', -Math.PI / 2]]) {
      const ang = a + rot;
      text(ctx, lab, cx + Math.sin(ang) * (r - 6), cy - Math.cos(ang) * (r - 6) + 3, { size: 7, align: 'center', color: lab === 'N' ? '#b0302a' : '#3a3428', shadow: false });
    }
    // the needle points home
    const home = S.bed || S.spawn;
    if (home) {
      const want = Math.atan2(home[0] + 0.5 - P.x, -(home[2] + 0.5 - P.z)) + rot;
      const nx = Math.sin(want), ny = -Math.cos(want);
      ctx.strokeStyle = '#c8302a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx - nx * 4, cy - ny * 4); ctx.lineTo(cx + nx * (r - 4), cy + ny * (r - 4)); ctx.stroke();
      ctx.fillStyle = '#2a2a2a'; ctx.beginPath(); ctx.arc(cx, cy, 2, 0, Math.PI * 2); ctx.fill();
      const dist = Math.round(Math.hypot(home[0] - P.x, home[2] - P.z));
      text(ctx, `Home ${dist}`, cx, cy + r + 10, { size: 6, align: 'center', color: '#e8ecf2' });
    }
  }
}
export const MAP_ITEMS = () => [ITEMS[I.map], ITEMS[I.compass]];
