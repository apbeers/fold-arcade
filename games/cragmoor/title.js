// Cragmoor: World modes (Survival, Peaceful, Creative) and the main menu, drawn over the slowly turning
// world behind it. Pages: main (Continue, Singleplayer, Multiplayer, Options, Guide), single (the worlds on
// this phone: play, create, delete), create (a new world's name, mode and seed) and multi (online servers,
// nearby phones). Works by tapping the screen and with the controller (▲▼ choose, ◀▶ change, A, B, X, Y).

import { World } from './world.js';
import { MOBS } from './mobs.js';
import { text } from './screens.js';
import { S, world, T, kk, toast } from './state.js';
import { worldList, worldName, switchWorld, deleteWorld, NAME_A, NAME_B } from './worlds.js';
import { openScreen } from './screens.js';

// A world's mode: Survival, Peaceful (no monsters or hunger) or Creative.
export const MODES = ['survival', 'peaceful', 'creative'];
export const MODE_NAMES = { survival: 'Survival', peaceful: 'Peaceful', creative: 'Creative' };
export const MODE_HELP = { survival: 'Health, hunger and monsters at night', peaceful: 'Build and explore: no monsters, no hunger', creative: 'Any item, flying, no harm, set the time' };
export function modeOf() { return S.creative ? 'creative' : S.peaceful ? 'peaceful' : 'survival'; }
export function setMode(mode) {
  if (T?.guest) { toast('The host picks the game mode'); return; }
  S.creative = mode === 'creative'; S.peaceful = mode === 'peaceful';
  if (!S.creative) { S.player.flying = false; S.timeLock = false; }
  if (S.peaceful) clearMonsters();
}
export function clearMonsters() { S.mobs = S.mobs.filter((m) => !MOBS[m.type].hostile); S.spits = []; }


// The menu's own state: kept here, not in S, so it lives through a new seed (a fresh S).
let pendingHost = false;     // Multiplayer → Host: invite nearby phones once the picked world is open
const H = { page: 'main', sel: 0, scroll: 0, focus: 0, confirm: null, confirmT: 0, name: null, host: false, drag: null };
export function homePage(page = 'main', extra = {}) { pendingHost = false; Object.assign(H, { page, sel: 0, scroll: 0, focus: 0, confirm: null, drag: null, host: false, name: null }, extra); }
export function homeState() { return H; }
export function takePendingHost() { const p = pendingHost; pendingHost = false; return p; }

// game.js hands over a way to remake the world behind the menu from a new seed (create page).
let reseed = null;
export function setReseed(fn) { reseed = fn; }

// Worlds on this phone, most recently played first.
export function savedWorlds() {
  return worldList().filter((w) => w.id !== S.worldId).sort((a, b) => (b.at || 0) - (a.at || 0));
}

const BTN = { x: 90, w: 140, h: 17 };
const box = (x, y, w, h) => ({ x, y, w, h });
const inside = (p, b) => p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h;
const LIST = { x: 22, y: 60, w: 276, rowH: 22, rows: 5 };
const BAR_Y = 184;
const barButtons = (labels) => {           // the bottom row of buttons on the inner pages
  const w = Math.min(66, Math.floor(276 / labels.length) - 4), gap = 4, total = labels.length * w + (labels.length - 1) * gap;
  return labels.map((l, i) => ({ ...l, b: box(160 - total / 2 + i * (w + gap), BAR_Y, w, 16) }));
};

function mainButtons() {
  const last = savedWorlds().find((w) => !w.kept);
  const out = [
    { label: last ? `Continue: ${last.name}` : 'Play a new world', go: () => (last ? play(last.id) : startNew()), b: box(BTN.x - 20, 106, BTN.w + 40, 19), main: true },
    { label: 'Singleplayer', go: () => homePage('single'), b: box(BTN.x, 130, BTN.w, BTN.h) },
    { label: 'Multiplayer', go: () => homePage('multi'), b: box(BTN.x, 151, BTN.w, BTN.h) },
    { label: 'Options', go: () => openScreen(S, 'options', { only: true }), b: box(BTN.x, 172, 68, BTN.h) },
    { label: 'Guide', go: () => openScreen(S, 'guide', { only: true }), b: box(BTN.x + 72, 172, 68, BTN.h) },
  ];
  return out;
}
function singleButtons() {
  const list = savedWorlds(), has = list.length > 0;
  return barButtons([
    { label: 'A Play', key: 'a', off: !has, go: () => has && play(list[H.sel].id) },
    { label: 'Y New world', key: 'y', go: () => homePage('create', { host: H.host }) },
    { label: H.confirm && H.confirm === list[H.sel]?.id ? 'X Sure?' : 'X Delete', key: 'x', off: !has, danger: true, go: () => has && askDelete(list[H.sel]) },
    { label: 'B Back', key: 'b', go: () => homePage(H.host ? 'multi' : 'main') },
  ]);
}
function multiButtons() {
  const out = [];
  if (kk?.online) out.push({ label: 'Online servers', help: 'Worlds that stay on, on the internet', go: () => ({ online: true }) });
  out.push({ label: 'Join a nearby phone', help: 'Scan the code another phone shows', go: () => { if (T) T.join(); } });
  out.push({ label: 'Host a world for nearby phones', help: 'Pick a world, then others scan its code', go: () => homePage('single', { host: true }) });
  return out.map((o, i) => ({ ...o, b: box(70, 64 + i * 30, 180, 18) }));
}
const createRows = () => [
  { label: 'Name', b: box(60, 66, 200, 18) },
  { label: 'Mode', b: box(60, 92, 200, 18) },
  { label: 'Seed', b: box(60, 128, 200, 18) },
];
const createButtons = () => barButtons([{ label: 'A Create', key: 'a', go: () => create() }, { label: 'B Back', key: 'b', go: () => homePage(H.host ? 'single' : 'main', { host: H.host }) }]);

function play(id) { if (H.host) pendingHost = true; switchWorld(id); }
function startNew() { S.name = H.name || S.name || worldName(S.seed); if (H.host) pendingHost = true; S.startQueued = true; }
function create() { S.name = H.name || worldName(S.seed); startNew(); }
function askDelete(w) {
  if (!w) return;
  if (H.confirm !== w.id) { H.confirm = w.id; H.confirmT = 4; return; }
  H.confirm = null;
  deleteWorld(w.id);
  toast(`${w.name} deleted from this phone`);
  H.sel = Math.max(0, Math.min(H.sel, savedWorlds().length - 2));
}
function newName(d) {
  const cur = H.name || worldName(S.seed);
  const all = []; for (const b of NAME_B) for (const a of NAME_A) all.push(`${a} ${b}`);
  const i = all.indexOf(cur);
  H.name = i < 0 ? all[Math.floor(Math.random() * all.length)] : all[(i + d * (1 + Math.floor(Math.random() * 20)) + all.length * 40) % all.length];
}
function newSeed() {
  const mode = modeOf(), name = H.name;
  reseed?.(Math.floor(Math.random() * 2 ** 31));
  setMode(mode);
  H.name = name;
}

// ◀ ▶ / ▲ ▼ / A / B / X / Y and taps. Returns 'start' (a new world), 'online', or null; playing a saved
// world happens here (switchWorld).
export function titleInput(k) {
  const inp = k.input, ptr = k.input.pointer();
  const tap = ptr.released && !H.dragged ? ptr : null;
  if (ptr.pressed) { H.drag = { y: ptr.y, scroll: H.scroll }; H.dragged = false; }
  if (!ptr.down && !ptr.released) H.drag = null;
  if (H.confirm && (H.confirmT -= 1 / 60) <= 0) H.confirm = null;
  const click = () => k.sound.play('select');
  let out = null;
  const run = (o) => { click(); const r = o.go(); if (r?.online) out = 'online'; };

  if (H.page === 'main') {
    const bs = mainButtons();
    if (kk?.online && inp.pressed('y')) { click(); return 'online'; }
    H.focus = Math.min(H.focus, bs.length - 1);
    if (inp.pressed('down')) { H.focus = H.focus === 3 ? 3 : Math.min(bs.length - 1, H.focus + 1); click(); }
    if (inp.pressed('up')) { H.focus = H.focus === 4 ? 2 : Math.max(0, H.focus - 1); click(); }
    if (inp.pressed('right') && H.focus === 3) { H.focus = 4; click(); }
    if (inp.pressed('left') && H.focus === 4) { H.focus = 3; click(); }
    if (tap) { const i = bs.findIndex((o) => inside(tap, o.b)); if (i >= 0) { H.focus = i; run(bs[i]); } }
    else if (inp.pressed('a') || inp.pressed('start') || inp.pressed('zl')) run(bs[H.focus]);
  } else if (H.page === 'single') {
    const list = savedWorlds(), bs = singleButtons();
    H.sel = Math.max(0, Math.min(H.sel, list.length - 1));
    if (inp.pressed('down') && H.sel < list.length - 1) { H.sel++; H.confirm = null; click(); }
    if (inp.pressed('up') && H.sel > 0) { H.sel--; H.confirm = null; click(); }
    // drag the list to scroll it
    if (H.drag && ptr.down && inside({ x: ptr.x, y: H.drag.y }, box(LIST.x, LIST.y, LIST.w, LIST.rowH * LIST.rows))) {
      const dy = ptr.y - H.drag.y;
      if (Math.abs(dy) > 4) H.dragged = true;
      if (H.dragged) H.scroll = Math.max(0, Math.min(Math.max(0, list.length - LIST.rows), Math.round(H.drag.scroll - dy / LIST.rowH)));
    } else {
      if (H.sel < H.scroll) H.scroll = H.sel;
      if (H.sel >= H.scroll + LIST.rows) H.scroll = H.sel - LIST.rows + 1;
    }
    if (tap) {
      const hit = bs.find((o) => inside(tap, o.b));
      if (hit) { if (!hit.off) run(hit); }
      else if (inside(tap, box(LIST.x, LIST.y, LIST.w, LIST.rowH * LIST.rows))) {
        const i = H.scroll + Math.floor((tap.y - LIST.y) / LIST.rowH);
        if (i < list.length) { if (i === H.sel) run(bs[0]); else { H.sel = i; H.confirm = null; click(); } }
      }
    } else for (const o of bs) if (inp.pressed(o.key) && !o.off) { run(o); break; }
  } else if (H.page === 'create') {
    const rows = createRows(), bs = createButtons();
    const change = (row, d) => {
      click();
      if (row === 0) newName(d);
      else if (row === 1) { const i = MODES.indexOf(modeOf()); setMode(MODES[(i + d + MODES.length) % MODES.length]); }
      else newSeed();
    };
    if (inp.pressed('down')) { H.focus = Math.min(2, H.focus + 1); click(); }
    if (inp.pressed('up')) { H.focus = Math.max(0, H.focus - 1); click(); }
    if (inp.pressed('left') || inp.pressed('right')) change(H.focus, inp.pressed('left') ? -1 : 1);
    if (tap) {
      const r = rows.findIndex((o) => inside(tap, o.b));
      const hit = bs.find((o) => inside(tap, o.b));
      if (r >= 0) { H.focus = r; change(r, tap.x < rows[r].b.x + rows[r].b.w / 2 ? -1 : 1); }
      else if (hit) run(hit);
    } else for (const o of bs) if (inp.pressed(o.key)) { run(o); break; }
    if (out === null && S.startQueued) out = 'start';
  } else if (H.page === 'multi') {
    const bs = multiButtons(), back = barButtons([{ label: 'B Back', key: 'b', go: () => homePage('main') }])[0];
    H.focus = Math.min(H.focus, bs.length - 1);
    if (inp.pressed('down')) { H.focus = Math.min(bs.length - 1, H.focus + 1); click(); }
    if (inp.pressed('up')) { H.focus = Math.max(0, H.focus - 1); click(); }
    if (tap) {
      const i = bs.findIndex((o) => inside(tap, o.b));
      if (i >= 0) { H.focus = i; run(bs[i]); } else if (inside(tap, back.b)) run(back);
    } else if (inp.pressed('a')) run(bs[H.focus]);
    else if (inp.pressed('b')) run(back);
  }
  if (S.startQueued) return 'start';
  return out;
}

// ---------------------------------------------------------------- drawing
function button(ctx, o, on, { size = 8.5, color } = {}) {
  const b = o.b;
  ctx.fillStyle = o.off ? '#1a1e28b0' : on ? '#3a4560e8' : o.main ? '#2d3a28e0' : '#1c2230d8';
  ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.strokeStyle = on ? '#ffe28a' : '#ffffff38'; ctx.lineWidth = on ? 1.2 : 1;
  ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
  // a block-like bevel
  ctx.fillStyle = '#ffffff14'; ctx.fillRect(b.x + 1, b.y + 1, b.w - 2, 1.5);
  ctx.fillStyle = '#00000040'; ctx.fillRect(b.x + 1, b.y + b.h - 2.5, b.w - 2, 1.5);
  const label = fit(ctx, o.label, b.w - 8, size);
  text(ctx, label, b.x + b.w / 2, b.y + b.h / 2 + 0.5, { size, align: 'center', color: o.off ? '#6a7385' : color || (o.danger && H.confirm ? '#ffb0a0' : on ? '#ffe28a' : '#e8ecf2') });
}
function fit(ctx, s, w, size, weight = 'bold') {
  ctx.font = `${weight} ${size}px ui-rounded, system-ui, sans-serif`;
  if (ctx.measureText(s).width <= w) return s;
  while (s.length > 2 && ctx.measureText(s + '…').width > w) s = s.slice(0, -1);
  return s + '…';
}
function panel(ctx, x, y, w, h) {
  ctx.fillStyle = '#0d1118dc'; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#ffffff24'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}
function logo(ctx, y, size) {
  ctx.save();
  ctx.font = `900 ${size}px ui-rounded, system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#2a1d12'; ctx.fillText('CRAGMOOR', 162, y + 2);
  const lg = ctx.createLinearGradient(0, y - size / 2, 0, y + size / 2);
  lg.addColorStop(0, '#ffe7a6'); lg.addColorStop(0.55, '#e0a050'); lg.addColorStop(1, '#8a5a2a');
  ctx.fillStyle = lg; ctx.fillText('CRAGMOOR', 160, y);
  ctx.restore();
}
const MODE_COLOR = { survival: '#c89a5a', peaceful: '#6ac27a', creative: '#6a9ae0' };
function ago(t) {
  if (!t) return '';
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
}

export function drawTitle(ctx, k, covered = false) {   // covered: Options or Guide is open over it
  const g = ctx.createLinearGradient(0, 40, 0, 225);
  g.addColorStop(0, '#0b0f1800'); g.addColorStop(0.5, '#0b0f1850'); g.addColorStop(1, '#0b0f18e0');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 320, 225);
  if (covered) return;

  if (H.page === 'main') {
    logo(ctx, 72, 34);
    text(ctx, 'Dig deep. Build a home. Live through the night.', 160, 93, { size: 7.5, align: 'center', color: '#e8ecf2' });
    mainButtons().forEach((o, i) => button(ctx, o, i === H.focus, o.main ? { size: 9 } : {}));
    const n = savedWorlds().length;
    text(ctx, `${n ? `${n} world${n > 1 ? 's' : ''} on this phone · ` : ''}▲▼ choose · A select${kk?.online ? ' · Y online' : ''}`, 160, 205, { size: 6.5, align: 'center', color: '#8a93a8' });
  } else if (H.page === 'single') {
    panel(ctx, 14, 44, 292, 162);
    text(ctx, H.host ? 'Host which world? Others will scan its code' : 'Your worlds', 160, 52, { size: 9, align: 'center', color: '#ffe28a' });
    const list = savedWorlds();
    if (!list.length) {
      text(ctx, 'No saved worlds yet.', 160, 100, { size: 8.5, align: 'center' });
      text(ctx, 'Create one with New world (Y).', 160, 114, { size: 7.5, align: 'center', color: '#9aa3b5' });
    }
    for (let r = 0; r < LIST.rows; r++) {
      const i = H.scroll + r, w = list[i];
      if (!w) break;
      const y = LIST.y + r * LIST.rowH, on = i === H.sel;
      ctx.fillStyle = on ? '#34405ae0' : '#ffffff0c'; ctx.fillRect(LIST.x, y, LIST.w, LIST.rowH - 2);
      if (on) { ctx.strokeStyle = '#ffe28a'; ctx.lineWidth = 1; ctx.strokeRect(LIST.x + 0.5, y + 0.5, LIST.w - 1, LIST.rowH - 3); }
      // a little grass block for each world, tinted by its mode
      const c = MODE_COLOR[w.mode] || '#8a7a5a';
      ctx.fillStyle = '#6b4a2b'; ctx.fillRect(LIST.x + 4, y + 3, 14, 14);
      ctx.fillStyle = c; ctx.fillRect(LIST.x + 4, y + 3, 14, 5);
      ctx.fillStyle = '#00000030'; ctx.fillRect(LIST.x + 4, y + 8, 14, 1);
      text(ctx, fit(ctx, `${w.name}${w.shared ? ' · shared' : ''}`, 150, 8.5), LIST.x + 24, y + 6.5, { size: 8.5, color: on ? '#ffe28a' : '#e8ecf2' });
      const sub = w.kept ? 'Needs an update to open · kept safe'
        : [w.mode ? MODE_NAMES[w.mode] : 'Saved world', w.day ? `day ${w.day}` : '', ago(w.at)].filter(Boolean).join(' · ');
      text(ctx, sub, LIST.x + 24, y + 15, { size: 6.5, color: w.kept ? '#ffd08a' : '#9aa3b5' });
      if (on) text(ctx, 'tap to play', LIST.x + LIST.w - 6, y + 10, { size: 6.5, align: 'right', color: '#ffe28aa0' });
    }
    if (list.length > LIST.rows) {
      const frac = LIST.rows / list.length, th = Math.max(10, LIST.rowH * LIST.rows * frac);
      const ty = LIST.y + (LIST.rowH * LIST.rows - th) * (H.scroll / Math.max(1, list.length - LIST.rows));
      ctx.fillStyle = '#ffffff30'; ctx.fillRect(LIST.x + LIST.w + 2, ty, 2, th);
    }
    singleButtons().forEach((o) => button(ctx, o, false, { size: 7.5 }));
  } else if (H.page === 'create') {
    panel(ctx, 40, 44, 240, 162);
    text(ctx, 'Create a new world', 160, 54, { size: 9, align: 'center', color: '#ffe28a' });
    const mode = modeOf();
    const vals = [H.name || worldName(S.seed), MODE_NAMES[mode], String(S.seed)];
    createRows().forEach((r, i) => {
      const o = { label: `${r.label}:  ‹ ${vals[i]} ›`, b: r.b };
      button(ctx, o, i === H.focus, { size: 8, color: i === 1 ? MODE_COLOR[mode] : undefined });
    });
    text(ctx, MODE_HELP[mode], 160, 117, { size: 6.5, align: 'center', color: '#9aa3b5' });
    text(ctx, 'A new seed makes a different land: look behind', 160, 153, { size: 6.5, align: 'center', color: '#9aa3b5' });
    text(ctx, '▲▼ choose · ◀▶ or tap to change', 160, 165, { size: 6.5, align: 'center', color: '#7d879a' });
    createButtons().forEach((o) => button(ctx, o, false, { size: 7.5 }));
  } else if (H.page === 'multi') {
    panel(ctx, 40, 44, 240, 162);
    text(ctx, 'Multiplayer', 160, 54, { size: 9, align: 'center', color: '#ffe28a' });
    multiButtons().forEach((o, i) => {
      button(ctx, o, i === H.focus);
      text(ctx, o.help, 160, o.b.y + o.b.h + 5.5, { size: 6.5, align: 'center', color: '#9aa3b5' });
    });
    if (kk?.online?.name) text(ctx, `Online as ${kk.online.name}`, 160, 172, { size: 6.5, align: 'center', color: '#7d879a' });
    barButtons([{ label: 'B Back' }]).forEach((o) => button(ctx, o, false, { size: 7.5 }));
  }

  // a world that couldn't be opened (worlds.js parkWorld): say so, and that it's kept
  if (S.notice) {
    ctx.font = 'bold 7px system-ui, sans-serif';
    const lines = [''];
    for (const word of S.notice.text.split(' ')) {
      const t = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${word}` : word;
      if (ctx.measureText(t).width > 280 && lines[lines.length - 1]) lines.push(word); else lines[lines.length - 1] = t;
    }
    ctx.fillStyle = '#3a2a10e8'; ctx.fillRect(10, 44, 300, 8 + lines.length * 9);
    lines.forEach((l, i) => text(ctx, l, 160, 52.5 + i * 9, { size: 7, align: 'center', color: '#ffd08a' }));
  }
}
