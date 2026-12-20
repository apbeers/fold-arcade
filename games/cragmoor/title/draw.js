// Drawing the main menu over the turning world: the logo, pages, buttons, settings and sliders, the world list
// with its icons, the Writing and summary pages, and the new world's progress while it's made.

import { text } from '../screens.js';
import { T, S } from '../state.js';
import { openingName } from '../worlds.js';
import { RANGE, DEFAULT_GEN } from '../worldgen.js';
import { summarize } from '../maker.js';
import { MODE_COLOR, LIST, CANCEL } from './layout.js';
import { MODE_NAMES } from './modes.js';
import { H, rowStatus, joining } from './menu.js';
import { shownGen } from './land.js';
import { pageOf } from './pages.js';

function button(ctx, o, on, { size = 8, color } = {}) {
  const b = o.b;
  ctx.fillStyle = o.off ? '#1a1e28b0' : on ? '#3a4560e8' : o.main ? '#2d3a28e0' : o.small ? '#141a24c0' : '#1c2230d8';
  ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.strokeStyle = on ? '#ffe28a' : '#ffffff38'; ctx.lineWidth = on ? 1.2 : 1;
  ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
  // a block-like bevel
  ctx.fillStyle = '#ffffff14'; ctx.fillRect(b.x + 1, b.y + 1, b.w - 2, 1.5);
  ctx.fillStyle = '#00000040'; ctx.fillRect(b.x + 1, b.y + b.h - 2.5, b.w - 2, 1.5);
  const label = fit(ctx, o.label, b.w - 8, size);
  text(ctx, label, b.x + b.w / 2, b.y + b.h / 2 + 0.5, { size, align: 'center', color: o.off ? '#6a7385' : color || (o.danger ? '#ffb0a0' : on ? '#ffe28a' : '#e8ecf2') });
}
function settingButton(ctx, o, on) {
  const b = o.b;
  button(ctx, { ...o, label: '' }, on);
  text(ctx, o.label, b.x + 16, b.y + b.h / 2 + 0.5, { size: 7.5, color: '#9aa3b5' });
  text(ctx, fit(ctx, o.value, b.w - 104, 8), b.x + b.w - 70, b.y + b.h / 2 + 0.5, { size: 8, align: 'center', color: o.color || (on ? '#ffe28a' : '#e8ecf2') });
  if (!o.view) text(ctx, '‹', b.x + 6, b.y + b.h / 2, { size: 9, align: 'center', color: '#ffffff80' });    // (a row to look at only opens)
  text(ctx, '›', b.x + b.w - 6, b.y + b.h / 2, { size: 9, align: 'center', color: '#ffffff80' });
}
// A slider: its name and its value in words, the bar with a mark where the land is as designed.
function sliderButton(ctx, o, on, g, ro) {
  const b = o.b, sl = o.slider, [lo, hi] = RANGE[sl.key], v = g[sl.key] ?? DEFAULT_GEN[sl.key];
  button(ctx, { ...o, label: '' }, on);
  text(ctx, fit(ctx, sl.label, b.w - 60, 6.5), b.x + 5, b.y + 5.5, { size: 6.5, color: '#c8cede' });
  const word = sl.word(v);
  text(ctx, word, b.x + b.w - 5, b.y + 5.5, { size: 6.5, align: 'right', color: word === 'Normal' ? '#9aa3b5' : on ? '#ffe28a' : '#e8d090' });
  const x0 = b.x + 6, w = b.w - 12, y = b.y + b.h - 4.5, t = (v - lo) / (hi - lo), t1 = (1 - lo) / (hi - lo);
  ctx.fillStyle = '#00000070'; ctx.fillRect(x0, y, w, 2.5);
  ctx.fillStyle = ro ? '#6a7385' : '#7fb0e8'; ctx.fillRect(x0, y, w * t, 2.5);
  ctx.fillStyle = '#ffffff60'; ctx.fillRect(x0 + w * t1 - 0.5, y - 1.5, 1, 5.5);       // as designed
  ctx.fillStyle = ro ? '#9aa3b5' : on ? '#ffe28a' : '#e8ecf2'; ctx.fillRect(x0 + w * t - 2, y - 2.5, 4, 7.5);
}
// A kind of land or place: its name, and how much of it (Off, Normal, More, Lots; Off, Few, On, More).
function biomeButton(ctx, o, on, g) {
  const b = o.b, w = o.wOf(g), size = o.size || 6.5;
  button(ctx, { ...o, label: '' }, on);
  text(ctx, fit(ctx, o.label, b.w - 26, size), b.x + 3, b.y + b.h / 2 + 0.5, { size, color: w ? '#e8ecf2' : '#6a7385' });
  text(ctx, o.words[w], b.x + b.w - 3, b.y + b.h / 2 + 0.5, { size, align: 'right', color: w === 0 ? '#ff9a8a' : w === o.norm ? '#9aa3b5' : w < o.norm ? '#e8d090' : '#ffd070' });
}
// A preset on New World's first page: its name, what it adds, and the one recommended to start with.
function cardButton(ctx, o, on) {
  const b = o.b;
  button(ctx, { ...o, label: '', main: o.best }, on);
  if (o.best) { ctx.fillStyle = on ? '#ffe28a' : '#8fd07a'; ctx.fillRect(b.x + 1, b.y + 1, 2.5, b.h - 2); }
  const big = b.h >= 20;
  text(ctx, o.label, b.x + 9, b.y + (big ? 7.5 : b.h / 2 + 0.5), { size: 8.5, color: on ? '#ffe28a' : '#f4f6fa' });
  if (o.best) text(ctx, 'Start here', b.x + b.w - 6, b.y + (big ? 7.5 : b.h / 2 + 0.5), { size: 6, align: 'right', color: '#a8f090' });
  if (big) text(ctx, fit(ctx, o.sub, b.w - 16, 6, 'normal'), b.x + 9, b.y + 16.5, { size: 6, weight: 'normal', color: '#b8c0d0' });
}
function fit(ctx, s, w, size, weight = 'bold') {
  s = String(s ?? '');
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
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// When a world was last played: "Dec 19, 21:05" (with the year if it isn't this year).
export function playedAt(t) {
  if (!t) return '';
  const d = new Date(t), now = new Date();
  const hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${MONTHS[d.getMonth()]} ${d.getDate()}${d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : ''}, ${hm}`;
}
// A little block for each row: grass tinted by the world's mode, or a server / a phone.
function rowIcon(ctx, x, y, kind, mode) {
  if (kind === 'online') {
    ctx.fillStyle = '#3a4a6a'; ctx.fillRect(x, y, 14, 14);
    ctx.fillStyle = '#9ac0ff'; for (let i = 0; i < 3; i++) ctx.fillRect(x + 2, y + 2 + i * 4, 10, 2);
    ctx.fillStyle = '#8ff0a0'; ctx.fillRect(x + 10, y + 2, 2, 2);
    return;
  }
  if (kind === 'nearby') {
    ctx.fillStyle = '#2a2f3a'; ctx.fillRect(x + 3, y, 8, 14);
    ctx.fillStyle = '#7ac0e0'; ctx.fillRect(x + 4, y + 1, 6, 10);
    ctx.fillStyle = '#e8ecf2'; ctx.fillRect(x + 6, y + 12, 2, 1);
    return;
  }
  ctx.fillStyle = '#6b4a2b'; ctx.fillRect(x, y, 14, 14);
  ctx.fillStyle = MODE_COLOR[mode] || '#8a7a5a'; ctx.fillRect(x, y, 14, 5);
  ctx.fillStyle = '#00000030'; ctx.fillRect(x, y + 5, 14, 1);
}
function drawList(ctx, pg) {
  const list = pg.list, rows = list.rows;
  ctx.fillStyle = '#05080cb0'; ctx.fillRect(LIST.x - 2, LIST.y - 2, LIST.w + 4, LIST.rowH * LIST.rows + 2);
  if (!rows.length) (pg.empty || []).forEach((t, i) => text(ctx, t, 160, 100 + i * 13, { size: i ? 7 : 8.5, align: 'center', color: i ? '#9aa3b5' : '#e8ecf2' }));
  for (let r = 0; r < LIST.rows; r++) {
    const i = H.scroll + r, w = rows[i];
    if (!w) break;
    const y = LIST.y + r * LIST.rowH, on = i === H.sel;
    ctx.fillStyle = on ? '#34405ae0' : '#ffffff0c'; ctx.fillRect(LIST.x, y, LIST.w, LIST.rowH - 2);
    if (on) { ctx.strokeStyle = H.focus === -1 ? '#ffe28a' : '#ffe28a70'; ctx.lineWidth = 1; ctx.strokeRect(LIST.x + 0.5, y + 0.5, LIST.w - 1, LIST.rowH - 3); }
    const multi = list.multi;
    rowIcon(ctx, LIST.x + 4, y + 3, multi ? w.kind : 'world', w.mode);
    const right = multi ? rowStatus(w) : playedAt(w.at);
    const rw = right ? Math.min(110, (ctx.font = 'bold 6.5px system-ui, sans-serif', ctx.measureText(right).width) + 4) : 0;
    text(ctx, fit(ctx, w.name, LIST.w - 34 - rw, 8.5), LIST.x + 24, y + 6.5, { size: 8.5, color: on ? '#ffe28a' : '#e8ecf2' });
    if (right) text(ctx, fit(ctx, right, 110, 6.5), LIST.x + LIST.w - 5, y + 6.5, { size: 6.5, align: 'right', color: multi && /^Online ·/.test(right) ? '#8ff0a0' : '#9aa3b5' });
    const sub = multi
      ? [w.kind === 'online' ? 'Online server' : 'Nearby phone', w.host ? `hosted by ${w.host}` : '', w.kind === 'nearby' && w.at ? playedAt(w.at) : ''].filter(Boolean).join(' · ')
      : w.kept ? 'Needs an update to open · kept safe'
        : [MODE_NAMES[w.mode] || 'Saved world', w.day ? `Day ${w.day}` : '', w.shared ? 'shared with others' : ''].filter(Boolean).join(' · ');
    text(ctx, fit(ctx, sub, LIST.w - 30, 6.5), LIST.x + 24, y + 15.5, { size: 6.5, color: w.kept ? '#ffd08a' : multi ? '#9aa3b5' : MODE_COLOR[w.mode] || '#9aa3b5' });
  }
  if (rows.length > LIST.rows) {
    const frac = LIST.rows / rows.length, th = Math.max(10, LIST.rowH * LIST.rows * frac);
    const ty = LIST.y + (LIST.rowH * LIST.rows - th) * (H.scroll / Math.max(1, rows.length - LIST.rows));
    ctx.fillStyle = '#ffffff40'; ctx.fillRect(LIST.x + LIST.w + 1, ty, 2, th);
  }
}

// Text in lines that fit a width (at most max lines, the last cut with …).
function wrap(ctx, s, w, size, max = 3, weight = 'normal') {
  ctx.font = `${weight} ${size}px ui-rounded, system-ui, sans-serif`;
  const lines = [''];
  for (const word of String(s || '').split(/\s+/).filter(Boolean)) {
    const t = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${word}` : word;
    if (ctx.measureText(t).width > w && lines[lines.length - 1]) lines.push(word); else lines[lines.length - 1] = t;
  }
  if (lines.length > max) { lines.length = max; lines[max - 1] = fit(ctx, `${lines[max - 1]}…`, w, size, weight); }
  return lines.filter(Boolean);
}
// The making page: which pass, a spinner, the helper starting (a bar) or writing (the words so far).
export function drawMaking(ctx, mk) {
  const t = (Date.now() - (mk.t0 || Date.now())) / 1000;
  const what = mk.of > 1 ? `Part ${mk.pass} of ${mk.of}: ${mk.pass === 1 ? 'the land, its places and people' : 'the story'}` : 'The land, its places and people';
  text(ctx, what, 160, 82, { size: 7.5, align: 'center', color: '#e8ecf2' });
  // a ring of dots turning
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + t * 3;
    ctx.fillStyle = `rgba(255,226,138,${(0.15 + 0.85 * (i + 1) / 8).toFixed(2)})`;
    ctx.fillRect(160 + Math.cos(a) * 9 - 1.5, 104 + Math.sin(a) * 9 - 1.5, 3, 3);
  }
  if (mk.phase === 'loading') {
    text(ctx, `Starting the helper… ${Math.floor((mk.progress || 0) * 100)}%`, 160, 126, { size: 7, align: 'center', color: '#9aa3b5' });
    ctx.fillStyle = '#00000070'; ctx.fillRect(70, 133, 180, 3);
    ctx.fillStyle = '#7fb0e8'; ctx.fillRect(70, 133, 180 * Math.min(1, mk.progress || 0), 3);
  } else {
    text(ctx, `${mk.tokens || 0} pieces written · ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`, 160, 126, { size: 7, align: 'center', color: '#9aa3b5' });
    // the end of what it's writing, so you can see it work
    ctx.font = 'normal 6px ui-monospace, Menlo, monospace';
    let tail = mk.tail || '';
    while (tail.length > 1 && ctx.measureText(tail).width > 236) tail = tail.slice(1);
    text(ctx, tail, 160, 140, { size: 6, align: 'center', color: '#7f8aa0', weight: 'normal' });
  }
}
// The made page: what the world is, in plain lines, and what was fixed.
export function drawMade(ctx, r, match) {
  const rec = r.recipe, sum = summarize(rec);
  let y = 61;
  if (match) {
    // why (wrapped, never cut off), then the ready-made row under it
    wrap(ctx, r.reason ? `${r.reason} The closest ready-made world:` : 'The closest ready-made world to your words:', 290, 6, 2)
      .forEach((l, i) => text(ctx, l, 160, 59 + i * 7, { size: 6, align: 'center', color: '#ffd08a', weight: 'normal' }));
    y = 96;
  }
  for (const l of wrap(ctx, rec.world.intro || rec.about, 284, 6.5, match ? 2 : 3)) { text(ctx, l, 160, y, { size: 6.5, align: 'center', color: '#c8cede' }); y += 8; }
  y += 3;
  for (const [label, v] of [['Land', sum.land], ['Places', sum.places], ['Life', sum.life], ['Story', sum.story]]) {
    text(ctx, label, 16, y, { size: 6.5, color: '#ffe28a' });
    text(ctx, fit(ctx, v, 250, 6.5, 'normal'), 48, y, { size: 6.5, color: '#e8ecf2', weight: 'normal' });
    y += 9;
  }
  const fixed = [r.storyNote, ...(r.notes || [])].filter(Boolean);
  if (fixed.length && y < 166) {
    const first = r.storyNote || (match ? r.notes.join(' ') : `Fixed to fit: ${r.notes.slice(0, 2).join('; ')}${r.notes.length > 2 ? ` (and ${r.notes.length - 2} more)` : ''}`);
    for (const l of wrap(ctx, first, 288, 6, Math.max(1, Math.min(2, Math.floor((168 - y) / 7.5))))) { text(ctx, l, 160, y, { size: 6, align: 'center', color: '#e8c890', weight: 'normal' }); y += 7.5; }
  }
}

function drawPage(ctx) {
  const pg = pageOf();
  if (H.page === 'main') {
    logo(ctx, 70, 34);
    text(ctx, 'Dig deep. Build a home. Live through the night.', 160, 91, { size: 7.5, align: 'center', color: '#e8ecf2' });
  } else if (pg.panel) panel(ctx, pg.panel.x, pg.panel.y, pg.panel.w, pg.panel.h);
  else panel(ctx, 8, 43, 304, 180);
  if (pg.title) text(ctx, fit(ctx, pg.title, 250, 9.5), 160, pg.panel ? pg.panel.y + 9 : 50.5, { size: 9.5, align: 'center', color: '#ffe28a' });
  if (pg.list) drawList(ctx, pg);
  pg.draw?.(ctx);
  for (const [t, y] of pg.notes || []) text(ctx, fit(ctx, t, 236, 6.5, 'normal'), 160, y, { size: 6.5, align: 'center', color: '#9aa3b5' });
  const g = pg.linear ? shownGen() : null;
  pg.items.forEach((o, i) => (o.card ? cardButton(ctx, o, i === H.focus) : o.slider ? sliderButton(ctx, o, i === H.focus, g, pg.ro) : o.biome ? biomeButton(ctx, o, i === H.focus, g)
    : o.row || o.view ? settingButton(ctx, o, i === H.focus)
      : button(ctx, o, i === H.focus, { size: o.main ? 8.5 : o.small ? 7 : 7.5, color: o.small && i !== H.focus ? (o.accent ? '#a8e4ff' : '#e8d090') : undefined })));
  // the line at the bottom: keys, or a join under way (with Cancel)
  if (joining()) {
    ctx.fillStyle = '#1c2a3ae8'; ctx.fillRect(20, 208, 280, 15);
    const who = T.online?.name || 'a nearby phone';
    text(ctx, fit(ctx, `${T.role ? 'Joining' : 'Connecting to'} ${who}…`, 190, 7), 28, 215.5, { size: 7, color: '#c8e0ff' });
    button(ctx, { label: 'Cancel (B)', b: CANCEL }, false, { size: 6.5 });
  } else if (pg.hint) text(ctx, fit(ctx, pg.hint, 296, 6.5), 160, H.page === 'main' ? 200 : 215, { size: 6.5, align: 'center', color: '#8a93a8' });
}

// Starting a world: what's being made, by the ground made round where you begin (S.making, game.js).
export const startingStep = (p) => (p < 0.45 ? 'Making the land…' : p < 0.85 ? 'Building the places…' : 'Almost ready…');
function drawStarting(ctx) {
  const p = Math.max(0, Math.min(1, S.making?.p || 0));
  ctx.fillStyle = '#0b0f18e8'; ctx.fillRect(60, 92, 200, 62);
  ctx.strokeStyle = '#3a4560'; ctx.lineWidth = 1; ctx.strokeRect(60.5, 92.5, 199, 61);
  text(ctx, S.name || 'Your world', 160, 106, { size: 9, align: 'center', color: '#ffd34d' });
  text(ctx, startingStep(p), 160, 120, { size: 7, align: 'center', color: '#dfe4ec' });
  ctx.fillStyle = '#1a2232'; ctx.fillRect(80, 130, 160, 7);
  ctx.fillStyle = '#7fdc95'; ctx.fillRect(80, 130, Math.round(160 * Math.max(0.04, p)), 7);
  text(ctx, `${Math.floor(p * 100)}%`, 160, 148, { size: 6, align: 'center', color: '#9aa3b5' });
}
export function drawTitle(ctx, k, covered = false) {   // covered: Options or Guide is open over it
  const g = ctx.createLinearGradient(0, 40, 0, 225);
  g.addColorStop(0, '#0b0f1800'); g.addColorStop(0.5, '#0b0f1850'); g.addColorStop(1, '#0b0f18e0');
  ctx.fillStyle = g; ctx.fillRect(-320, -225, 960, 675);
  if (covered) return;
  // a new world on its way (Create, Make world): its progress, in place of the menu
  if (S.startQueued) { if (k?.ui?.fitMenu) k.ui.fitMenu(ctx, () => drawStarting(ctx)); else drawStarting(ctx); return; }
  if (k?.ui?.fitMenu) k.ui.fitMenu(ctx, () => drawPage(ctx)); else drawPage(ctx);

  // a world being opened (worlds.js switchWorld): say so, so Play never looks like it did nothing
  if (openingName) {
    ctx.fillStyle = '#0b0f18e8'; ctx.fillRect(60, 96, 200, 30);
    text(ctx, fit(ctx, `Opening ${openingName}…`, 186, 9), 160, 107, { size: 9, align: 'center', color: '#f4f6fa' });
    ctx.fillStyle = '#ffd34d'; ctx.fillRect(110 + Math.abs(((performance.now() / 8) % 160) - 80), 117, 20, 2);
  }
  // a short message (Recipe saved, …) as in play
  if (S.toast && S.toast.t > 0 && !S.notice) {
    ctx.globalAlpha = Math.min(1, S.toast.t * 2);
    ctx.fillStyle = '#0b0f18d0'; ctx.fillRect(20, 44, 280, 13);
    text(ctx, fit(ctx, S.toast.text, 272, 7), 160, 51, { size: 7, align: 'center', color: S.toast.color || '#f4f6fa' });
    ctx.globalAlpha = 1;
  }
  // a world that couldn't be opened (worlds.js parkWorld, switchWorld): say so, and that it's kept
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
