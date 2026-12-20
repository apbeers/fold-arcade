// Photo mode and the Photo Album (pause menu → Photo mode / Photo album).
//
// Photo mode hides the HUD and hand and gives a free camera (orbit round you or fly), a preview time of day
// and weather (only in the picture: the world's own clock and weather go on and come back on leaving), field of
// view, a colour filter, vignette and depth haze through the Shaders look's grading (post.js), and you shown
// standing or posed (or hidden). The shutter keeps the picture (the 3D frame only, no HUD) as a JPEG in the
// album: k.db `photo:<id>` ({ t, world, w, h, jpg: Uint8Array }), listed in k.store `photos` ([{ id, t, world,
// size }]). The album shows them one at a time with Save to phone (k.online.ui.saveFile) and Delete.
// Nothing here is part of a world or a save: photos belong to the phone.
import { S, R, kk, EYE, toast, world } from './state.js';
import { WEATHER, WEATHER_NAMES, LOOK } from './climate.js';
import { weatherView } from './weather.js';
import { text } from './screens.js';
import { vault } from './worlds.js';

export const ALBUM_MAX = 60;
const TIMES = [['Now', null], ['Dawn', 0.0], ['Morning', 0.08], ['Noon', 0.25], ['Afternoon', 0.36], ['Golden hour', 0.44], ['Sunset', 0.482], ['Dusk', 0.52], ['Night', 0.75]];
const FOVS = [40, 50, 60, 70, 80, 90, 100];
// colour grades on the Shaders look: [name, sat, gain, lift]
export const FILTERS = [
  ['Natural', null],
  ['Warm', 1.18, [1.08, 1.0, 0.86], [0.01, 0, 0]],
  ['Cool', 1.0, [0.9, 0.99, 1.1], [0, 0.01, 0.03]],
  ['Vivid', 1.5, [1.04, 1.04, 1.04], [0, 0, 0]],
  ['Faded', 0.75, [0.95, 0.95, 0.95], [0.07, 0.06, 0.08]],
  ['Mono', 0, [1.05, 1.05, 1.05], [0.01, 0.01, 0.01]],
  ['Sepia', 0.3, [1.3, 1.0, 0.62], [0.05, 0.025, 0]],
  ['Twilight', 0.9, [1.06, 0.86, 1.02], [0.02, 0, 0.06]],
];
const VIGNETTE = [['Off', 0], ['Soft', 0.28], ['Strong', 0.95]];
const HAZE = [['Off', 1], ['Light', 0.55], ['Heavy', 0.3]];
export const POSES = ['Hidden', 'Standing', 'Wave', 'Cheer', 'Sit'];

// The settings row: [key, label, values (names)]
export const SETTINGS = [
  ['cam', 'Camera', ['Orbit', 'Fly']],
  ['time', 'Time', TIMES.map((t) => t[0])],
  ['weather', 'Weather', ['Now', ...WEATHER.map((w) => WEATHER_NAMES[w])]],
  ['fov', 'Zoom', FOVS.map((f) => `${f}°`)],
  ['filter', 'Filter', FILTERS.map((f) => f[0])],
  ['vignette', 'Vignette', VIGNETTE.map((v) => v[0])],
  ['haze', 'Depth haze', HAZE.map((v) => v[0])],
  ['pose', 'You', POSES],
];

// ---------------------------------------------------------------- photo mode
export function photoMenu() {
  if (!S || S.phase !== 'play' || !world) return [];
  const items = [];
  if (!S.photo) items.push(['Photo mode', () => startPhoto()]);
  items.push(['Photo album', () => openAlbum()]);
  return items;
}

export function startPhoto() {
  if (!S || S.phase !== 'play') return;
  S.ui = null; S.reader = null; S.mapView = null; S.album = null;
  const P = S.player;
  S.photo = {
    sel: 0, cam: 0, time: 0, weather: 0, fov: 3, filter: 0, vignette: 1, haze: 0, pose: 1,
    x: P.x, y: P.y + EYE, z: P.z, yaw: P.yaw + Math.PI, pitch: -0.15, dist: 4, hideUI: false,
    rich: R ? R.rich : false, flash: 0, snap: false, drag: null, confirm: 0,
  };
  if (R && !R.rich) R.setRich(true);           // the filters are the Shaders look's grading
  toast('Photo mode: A or ◉ to take a picture');
}

export function endPhoto() {
  if (!S?.photo) return;
  if (R && R.rich !== S.photo.rich) R.setRich(S.photo.rich);
  S.photo = null;
}

const sunDir = (t) => { const a = t * Math.PI * 2, v = [Math.cos(a), Math.sin(a), 0.3], l = Math.hypot(...v); return { x: v[0] / l, y: v[1] / l, z: v[2] / l }; };

function change(key, d) {
  const ph = S.photo, n = SETTINGS.find((s) => s[0] === key)[2].length;
  const e = eyeOf(ph);
  ph[key] = (ph[key] + d + n) % n;
  if (key === 'cam' && ph.cam === 1) Object.assign(ph, { x: e.x, y: e.y, z: e.z });   // fly on from where the orbit camera was
}

function eyeOf(ph) {
  const P = S.player;
  if (ph.cam === 1) return { x: ph.x, y: ph.y, z: ph.z, yaw: ph.yaw, pitch: ph.pitch };
  // orbit: round your middle, looking at you; pulled in if a block is in the way
  const cx = P.x, cy = P.y + 1.1, cz = P.z;
  const dx = Math.sin(ph.yaw) * Math.cos(ph.pitch), dy = -Math.sin(ph.pitch), dz = Math.cos(ph.yaw) * Math.cos(ph.pitch);
  let d = ph.dist;
  for (let s = 0.5; s <= ph.dist; s += 0.25) if (world.isSolid(cx + dx * s, cy + dy * s, cz + dz * s)) { d = Math.max(0.6, s - 0.3); break; }
  return { x: cx + dx * d, y: cy + dy * d, z: cz + dz * d, yaw: ph.yaw, pitch: ph.pitch };
}

// The buttons along the bottom, in game pixels: [name, x, y, w, h]
const BAR_Y = 200;
const BUTTONS = [['exit', 4, BAR_Y, 22, 22], ['prev', 34, BAR_Y, 20, 22], ['label', 56, BAR_Y, 168, 22], ['next', 226, BAR_Y, 20, 22], ['hide', 252, BAR_Y, 22, 22], ['snap', 284, BAR_Y - 6, 32, 28]];
const hit = (p) => BUTTONS.find(([, x, y, w, h]) => p.x >= x && p.x < x + w && p.y >= y && p.y < y + h)?.[0];

export function updatePhoto(dt, k) {
  const ph = S.photo, inp = k.input, P = S.player;
  if (ph.flash > 0) ph.flash -= dt;
  if (ph.confirm > 0) ph.confirm -= dt;
  const key = SETTINGS[ph.sel][0];
  // buttons
  if (inp.pressed('b')) { endPhoto(); return; }
  if (inp.pressed('a')) ph.snap = true;
  if (inp.pressed('r')) ph.sel = (ph.sel + 1) % SETTINGS.length;
  if (inp.pressed('l')) ph.sel = (ph.sel + SETTINGS.length - 1) % SETTINGS.length;
  if (inp.pressed('y')) change(key, 1);
  if (inp.pressed('x')) change(key, -1);
  if (inp.pressed('select')) ph.hideUI = !ph.hideUI;
  // touch: the bar's buttons, or drag on the picture to look round
  const p = inp.pointer();
  if (p.pressed) ph.drag = (ph.hideUI ? null : hit(p)) ? null : { x: p.x, y: p.y };
  if (p.down && ph.drag) {
    ph.yaw += (p.x - ph.drag.x) * 0.012;
    ph.pitch += (p.y - ph.drag.y) * 0.012;
    ph.drag = { x: p.x, y: p.y };
  }
  if (p.released) {
    const b = ph.hideUI ? null : hit(p);
    if (ph.hideUI && !ph.drag) ph.hideUI = false;
    else if (b === 'exit') { endPhoto(); return; }
    else if (b === 'prev') change(key, -1);
    else if (b === 'next') change(key, 1);
    else if (b === 'label') ph.sel = (ph.sel + 1) % SETTINGS.length;
    else if (b === 'hide') ph.hideUI = true;
    else if (b === 'snap') ph.snap = true;
    ph.drag = null;
  }
  // the look pad and right stick
  const lk = inp.look(), sens = (0.5 + S.opts.sens * 0.15) * Math.PI, flip = 1;
  ph.yaw -= lk.x * sens * flip; ph.pitch -= lk.y * sens * flip;
  const rx = inp.axis('rx'), ry = inp.axis('ry');
  ph.yaw -= Math.sign(rx) * rx * rx * 2.4 * dt * flip; ph.pitch -= Math.sign(ry) * ry * ry * 1.8 * dt * flip;
  ph.pitch = Math.max(-1.5, Math.min(1.5, ph.pitch));
  // the move stick: fly, or round and nearer / further in orbit; triggers up and down
  const d = inp.dir(), up = (inp.held('zr') ? 1 : 0) - (inp.held('zl') ? 1 : 0);
  if (ph.cam === 1) {
    const sp = 5 * dt, fx = -Math.sin(ph.yaw), fz = -Math.cos(ph.yaw);
    const nx = ph.x + (fx * -d.y + Math.cos(ph.yaw) * d.x) * sp, nz = ph.z + (fz * -d.y - Math.sin(ph.yaw) * d.x) * sp, ny = ph.y + up * sp;
    // stays near you (the ground around you is what's loaded) and out of solid blocks
    if (Math.hypot(nx - P.x, nz - P.z) < 40 && Math.abs(ny - P.y) < 40 && !world.isSolid(nx, ny, nz)) { ph.x = nx; ph.y = ny; ph.z = nz; }
  } else {
    ph.yaw -= d.x * 1.6 * dt;
    ph.dist = Math.max(1.5, Math.min(14, ph.dist + (d.y + -up) * 5 * dt));
  }
}

// What render.frame draws in photo mode: the camera, the preview time, weather and look.
export function photoFrame(v) {
  const ph = S.photo;
  if (!ph) return v;
  const e = eyeOf(ph), out = { ...v, eye: { x: e.x, y: e.y, z: e.z }, yaw: e.yaw, pitch: e.pitch, target: null, crack: 0, hand: -2, bob: 0, eating: 0, fish: null };
  out.fov = FOVS[ph.fov];
  const t = TIMES[ph.time][1];
  if (t != null) { out.time = t; out.sunDir = sunDir(t); out.daylight = Math.max(0, Math.min(1, (out.sunDir.y + 0.12) / 0.32)); }
  if (ph.weather > 0) {
    const kind = WEATHER[ph.weather - 1], L = LOOK[kind] || LOOK.clear, fx = weatherView().fx || 1;
    Object.assign(out, { wet: L.wet || 0, cloud: L.cloud || 0, precip: (L.precip || 0) * fx, form: L.form || 'rain', snow: L.form === 'snow', fog: L.fog || 0, rainbow: 0, flash: 0 });
    if (L.fogCol) out.fogCol = [1, 3, 5].map((i) => parseInt(L.fogCol.slice(i, i + 2), 16) / 255);
  }
  out.viewDist = v.viewDist * HAZE[ph.haze][1];
  const f = FILTERS[ph.filter];
  out.grade = { vignette: VIGNETTE[ph.vignette][1], ...(f[1] != null ? { sat: f[1], gain: f[2], lift: f[3] } : {}) };
  // you, standing or posed (not when the camera is inside you)
  const P = S.player;
  if (ph.pose > 0 && Math.hypot(e.x - P.x, e.y - (P.y + 1), e.z - P.z) > 0.9) {
    const me = { id: 'photo-me', type: 'friend0', x: P.x, y: P.y, z: P.z, yaw: P.yaw + Math.PI, vx: 0, vz: 0, walk: 0, h: 1.8, pose: POSES[ph.pose].toLowerCase() };
    out.mobs = [...v.mobs, me];
  }
  return out;
}

// Right after the frame is drawn (draw()): the shutter keeps it.
let lastDrawn = -1, quick = false;
// A picture of the view as it is, straight into the album (a computer's F2: desktop.js)
export function snapPhoto() { if (R) quick = true; }
export function photoAfter() {
  const ph = S?.photo, n = R?.drawn ?? 0;
  if (n === lastDrawn && R) return;        // (nothing new drawn this time)
  lastDrawn = n;
  if (!ph?.snap && !quick) return;
  quick = false;
  if (ph) { ph.snap = false; ph.flash = 0.35; }
  let url = null;
  try { url = R?.renderer?.domElement?.toDataURL('image/jpeg', 0.9); } catch { url = null; }
  if (!url || !url.startsWith('data:image/jpeg')) { toast('This phone couldn’t take the picture'); return; }
  const c = R.renderer.domElement;
  savePhoto(dataBytes(url), c.width, c.height);
}

const dataBytes = (url) => { const b = atob(url.slice(url.indexOf(',') + 1)), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };

// ---------------------------------------------------------------- the album
export const albumList = () => (kk?.store.get('photos', []) || []).filter((p) => p && typeof p.id === 'string');
export const albumBytes = () => albumList().reduce((n, p) => n + (p.size || 0), 0);
const sizeText = (n) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

export async function savePhoto(jpg, w, h) {
  const list = albumList();
  if (list.length >= ALBUM_MAX) { toast(`The album is full (${ALBUM_MAX}): delete some first`, '#ffc890'); return null; }
  const t = Date.now(), id = `photo:${t.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
  try { await vault.set(id, { t, world: S?.name || '', w, h, jpg }); } catch { toast('The picture couldn’t be kept: is the phone full?', '#ffc890'); return null; }
  kk.store.set('photos', [...albumList(), { id, t, world: S?.name || '', size: jpg.length }]);
  toast(`Photo saved to the album (${list.length + 1} of ${ALBUM_MAX})`);
  return id;
}

export async function deletePhoto(id) {
  try { await vault.del(id); } catch { /* already gone */ }
  kk.store.set('photos', albumList().filter((p) => p.id !== id));
}

export function openAlbum() {
  if (!S) return;
  S.ui = null; S.reader = null; S.mapView = null;
  S.album = { i: Math.max(0, albumList().length - 1), pic: null, picId: null, confirm: 0, busy: false };
}

function showPic(A) {
  const e = albumList()[A.i];
  if (!e || A.picId === e.id) return;
  A.picId = e.id; A.pic = null;
  vault.get(e.id).then(async (rec) => {
    if (A.picId !== e.id || !rec?.jpg) return;
    if (typeof createImageBitmap === 'function') A.pic = await createImageBitmap(new Blob([rec.jpg], { type: 'image/jpeg' }));
    A.rec = rec;
  }).catch(() => {});
}

const ABTN = [['close', 292, 44, 24, 18], ['prev', 4, 200, 34, 22], ['next', 282, 200, 34, 22], ['save', 70, 200, 96, 22], ['delete', 172, 200, 80, 22]];
const ahit = (p) => ABTN.find(([, x, y, w, h]) => p.x >= x && p.x < x + w && p.y >= y && p.y < y + h)?.[0];

export function updateAlbum(dt, k) {
  const A = S.album, inp = k.input, list = albumList(), p = inp.pointer();
  if (A.confirm > 0) A.confirm -= dt;
  const b = p.released ? ahit(p) : null;
  const d = inp.dir(), edge = Math.abs(d.x) > 0.6 ? Math.sign(d.x) : 0;
  const step = (inp.pressed('r') || inp.pressed('right') || b === 'next' || (edge > 0 && !A.held) ? 1 : 0) - (inp.pressed('l') || inp.pressed('left') || b === 'prev' || (edge < 0 && !A.held) ? 1 : 0);
  A.held = edge !== 0;
  if (inp.pressed('b') || b === 'close') { S.album = null; return; }
  if (list.length) {
    if (step) { A.i = (A.i + step + list.length) % list.length; A.confirm = 0; }
    A.i = Math.min(A.i, list.length - 1);
    showPic(A);
    if ((inp.pressed('x') || b === 'save') && !A.busy) exportPhoto(A, list[A.i]);
    if (inp.pressed('y') || b === 'delete') {
      if (A.confirm > 0) { A.confirm = 0; const id = list[A.i].id; A.picId = null; A.pic = null; deletePhoto(id); toast('Photo deleted'); }
      else A.confirm = 3;
    }
  }
}

async function exportPhoto(A, e) {
  A.busy = true;
  try {
    const rec = A.rec?.jpg && A.picId === e.id ? A.rec : await vault.get(e.id);
    if (!rec?.jpg) return;
    const name = `cragmoor-${new Date(e.t).toISOString().slice(0, 19).replace(/[T:]/g, '-')}.jpg`;
    await kk.online.ui.saveFile({ title: 'Save the photo', help: `${name}: share it or keep it in your photos`, name, text: new Blob([rec.jpg], { type: 'image/jpeg' }), type: 'image/jpeg' });
  } finally { A.busy = false; }
}

export function drawAlbum(ctx) {
  const A = S.album, list = albumList();
  ctx.fillStyle = '#0b0f18'; ctx.fillRect(-320, -225, 960, 675);
  const btn = (name, label, on = true) => {
    const [, x, y, w, h] = ABTN.find((b) => b[0] === name);
    ctx.fillStyle = on ? '#24304a' : '#1a2030'; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#4a5a80'; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    text(ctx, label, x + w / 2, y + h / 2, { size: 8, align: 'center', color: on ? '#e8ecf2' : '#707a90' });
  };
  text(ctx, 'Photo Album', 8, 52, { size: 10 });
  text(ctx, `${list.length} of ${ALBUM_MAX} · ${sizeText(albumBytes())}`, 288, 52, { size: 7, align: 'right', color: '#9aa6c0' });
  btn('close', '✕');
  if (!list.length) {
    text(ctx, 'No photos yet.', 160, 116, { size: 10, align: 'center' });
    text(ctx, 'Pause → Photo mode, then A (or ◉) to take one.', 160, 132, { size: 8, align: 'center', color: '#9aa6c0' });
    return;
  }
  const e = list[Math.min(A.i, list.length - 1)];
  // the picture, fitted in the frame
  const fx = 8, fy = 64, fw = 304, fh = 130;
  ctx.fillStyle = '#05070c'; ctx.fillRect(fx, fy, fw, fh);
  if (A.pic) {
    const s = Math.min(fw / A.pic.width, fh / A.pic.height), w = A.pic.width * s, h = A.pic.height * s;
    ctx.drawImage(A.pic, fx + (fw - w) / 2, fy + (fh - h) / 2, w, h);
  } else text(ctx, 'Opening…', 160, fy + fh / 2, { size: 8, align: 'center', color: '#9aa6c0' });
  const when = new Date(e.t);
  text(ctx, `${A.i + 1} / ${list.length}${e.world ? ` · ${e.world}` : ''} · ${when.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`, 160, fy - 5, { size: 7, align: 'center', color: '#c0c8da' });
  btn('prev', '◀ L'); btn('next', 'R ▶');
  btn('save', A.busy ? 'Saving…' : 'X Save to phone', !A.busy);
  btn('delete', A.confirm > 0 ? 'Sure? Again' : 'Y Delete');
}

// ---------------------------------------------------------------- photo mode's bar
export function drawPhoto(ctx) {
  const ph = S.photo;
  if (ph.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${Math.min(1, ph.flash * 3)})`; ctx.fillRect(-320, -225, 960, 675); }
  if (ph.hideUI) return;
  const [key, label, names] = SETTINGS[ph.sel];
  // a strip of the settings, the chosen one bright
  ctx.fillStyle = '#0008'; ctx.fillRect(0, BAR_Y - 16, 320, 41);
  let x = 6;
  ctx.font = `bold 6px system-ui, sans-serif`;
  for (let i = 0; i < SETTINGS.length; i++) {
    const s = SETTINGS[i][1], w = ctx.measureText(s).width;
    text(ctx, s, x, BAR_Y - 8, { size: 6, color: i === ph.sel ? '#ffe08a' : '#8d97ad', shadow: false });
    x += w + 8;
  }
  const box = (name, fill) => { const [, bx, by, bw, bh] = BUTTONS.find((b) => b[0] === name); ctx.fillStyle = fill; ctx.fillRect(bx, by, bw, bh); return [bx, by, bw, bh]; };
  let [bx, by, bw, bh] = box('exit', '#3a2228'); text(ctx, '✕', bx + bw / 2, by + bh / 2, { size: 10, align: 'center' });
  [bx, by, bw, bh] = box('prev', '#24304a'); text(ctx, '◀', bx + bw / 2, by + bh / 2, { size: 8, align: 'center' });
  [bx, by, bw, bh] = box('label', '#1a2233');
  text(ctx, `${label}: ${names[ph[key]]}`, bx + bw / 2, by + bh / 2, { size: 9, align: 'center' });
  [bx, by, bw, bh] = box('next', '#24304a'); text(ctx, '▶', bx + bw / 2, by + bh / 2, { size: 8, align: 'center' });
  [bx, by, bw, bh] = box('hide', '#24304a'); text(ctx, 'Hide', bx + bw / 2, by + bh / 2, { size: 6, align: 'center' });
  // the shutter
  const [, sx, sy, sw, sh] = BUTTONS.find((b) => b[0] === 'snap'), cx = sx + sw / 2, cy = sy + sh / 2;
  ctx.beginPath(); ctx.arc(cx, cy, 12, 0, Math.PI * 2); ctx.fillStyle = '#e8ecf2'; ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy, 9, 0, Math.PI * 2); ctx.strokeStyle = '#1a2233'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.lineWidth = 1;
  text(ctx, 'L/R setting · X/Y change · A snap · B exit · SELECT hide', 160, 46, { size: 6, align: 'center', color: '#c0c8dacc' });
}
