// Pastimes: one list screen for all of them (the travel screen, the noticeboard, the kitchen, the Skills page),
// drawn and driven through screens.js ownScreen. A screen is a description: tabs, rows (a list on the left, the
// picked row's words on the right), buttons and a hint; this file lays it out, draws it and takes touch and
// controller input the same way for each. By touch: tabs, rows (a tap picks, a second tap on the picked one
// does it), buttons, drag to scroll, the ✕ or a tap outside closes. Controller: ▲▼ pick (rows, then buttons),
// ◀▶ along the buttons, L/R tabs, A does it, B closes. Text stays below the status bar (rows 40 down).
//
//   panel(name, spec)  spec: { title(ui), tabs(ui) -> [label], rows(ui) -> [row], buttons(ui) -> [button],
//                      hint(ui), empty(ui), opened(ui), closed(ui) }
//                      row: { label, right, color, detail: [line] | () => [line], go(ui, k) }
//                      button: { label, go(ui, k), off, main }
//   openPanel(name, extra)   open it (S.ui = { screen: name, tab, cursor, scroll, ...extra })
//   panelLayout(S)     the open panel's boxes (tabs, rows, buttons, close) for the tests

import { S } from '../state.js';
import { ownScreen, openScreen, text } from '../screens.js';

const PANEL = { x: 8, y: 57, w: 304, h: 152 };
const CLOSE = { x: 284, y: 40, w: 32, h: 17 };
const LIST = { x: 12, w: 156 };
const DETAIL = { x: 176, y: 63, w: 130, step: 8.6, lines: 12 };
const ROW_Y = 63, ROW_H = 12, ROWS = 9;
const BTN_Y = 176, BTN_H = 15;
const SPECS = {};
const inBox = (p, b) => p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h;
const call = (f, ui, d) => { try { return typeof f === 'function' ? f(ui) : f ?? d; } catch (e) { console.warn('Cragmoor pastimes: a screen part failed', e); return d; } };

export function openPanel(name, extra = {}) {
  openScreen(S, name, { tab: 0, msg: null, ...extra });
  call(SPECS[name]?.opened, S.ui);
  return S.ui;
}
// a short message on the screen's hint line
export const say = (ui, t, color = '#ffd08a') => { if (ui) ui.msg = { text: t, color, t: 3 }; };

function tabBoxes(tabs) {
  const n = tabs.length, w = n > 3 ? 56 : 66;
  return tabs.map((label, i) => ({ label, i, b: { x: 160 - (n * (w + 2)) / 2 + i * (w + 2), y: 42, w, h: 13 } }));
}
function buttonBoxes(btns) {
  const n = btns.length, gap = 4, w = n ? Math.min(92, (PANEL.w - 16 - gap * (n - 1)) / n) : 0, x0 = 160 - (n * w + gap * (n - 1)) / 2;
  return btns.map((b, i) => ({ ...b, b: { x: x0 + i * (w + gap), y: BTN_Y, w, h: BTN_H } }));
}
function items(ui) {
  const spec = SPECS[ui.screen];
  const tabs = call(spec.tabs, ui, []);
  if (tabs.length && ui.tab >= tabs.length) ui.tab = 0;
  const rows = call(spec.rows, ui, []), btns = buttonBoxes(call(spec.buttons, ui, []));
  return { spec, tabs: tabBoxes(tabs), rows, btns };
}
export function panelLayout(S2 = S) {
  const ui = S2.ui;
  if (!ui || !SPECS[ui.screen]) return null;
  const it = items(ui);
  return {
    tabs: it.tabs.map((t) => ({ label: t.label, ...centre(t.b) })),
    rows: it.rows.map((r, i) => ({ label: r.label, visible: i >= ui.scroll && i < ui.scroll + ROWS, x: LIST.x + LIST.w / 2, y: ROW_Y + (i - ui.scroll) * ROW_H })),
    buttons: it.btns.map((b) => ({ label: b.label, off: !!b.off, ...centre(b.b) })),
    close: centre(CLOSE), cursor: ui.cursor, tab: ui.tab,
  };
}
const centre = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

function close(ui) { call(SPECS[ui.screen]?.closed, ui); S.ui = null; }
function keepInView(ui, n) {
  if (ui.cursor < n) { if (ui.cursor < ui.scroll) ui.scroll = ui.cursor; if (ui.cursor >= ui.scroll + ROWS) ui.scroll = ui.cursor - ROWS + 1; }
}
function doRow(ui, row, k) {
  if (!row?.go) return;
  row.go(ui, k);
  k?.sound?.play?.('select');
}
function doButton(ui, b, k) {
  if (!b) return;
  if (b.off) { if (typeof b.off === 'string') say(ui, b.off); return; }
  b.go(ui, k);
  k?.sound?.play?.('select');
}
function setTab(ui, i, n) { if (!n) return; ui.tab = (i + n) % n; ui.cursor = 0; ui.scroll = 0; }

function update(S2, k, dt) {
  const ui = S2.ui, inp = k.input;
  if (ui.msg && (ui.msg.t -= dt) <= 0) ui.msg = null;
  const it = items(ui), n = it.rows.length, total = n + it.btns.length;
  if (ui.cursor >= total) ui.cursor = Math.max(0, total - 1);
  // touch
  const p = k.ui?.menuPoint ? k.ui.menuPoint(inp.pointer()) : inp.pointer();
  if (p.pressed) ui.touch = { x0: p.x, y0: p.y, scroll0: ui.scroll, moved: false };
  const t = ui.touch;
  if (t) {
    if (Math.hypot(p.x - t.x0, p.y - t.y0) > 6) t.moved = true;
    if (t.moved && p.down && t.x0 < DETAIL.x - 4 && inBox({ x: t.x0, y: t.y0 }, PANEL)) ui.scroll = Math.max(0, Math.min(Math.max(0, n - ROWS), Math.round(t.scroll0 - (p.y - t.y0) / ROW_H)));
    if (p.released) {
      ui.touch = null;
      if (!t.moved) {
        if (inBox(p, CLOSE) || !inBox(p, { x: 0, y: 38, w: 320, h: 187 })) { close(ui); return false; }
        const ti = it.tabs.findIndex((tb) => inBox(p, tb.b));
        if (ti >= 0) { setTab(ui, ti, it.tabs.length); k.sound?.play?.('select'); return true; }
        const bi = it.btns.findIndex((b) => inBox(p, b.b));
        if (bi >= 0) { ui.cursor = n + bi; doButton(ui, it.btns[bi], k); return !!S2.ui; }
        if (p.x >= LIST.x && p.x < LIST.x + LIST.w && p.y >= ROW_Y - 6 && p.y < ROW_Y - 6 + ROWS * ROW_H) {
          const i = ui.scroll + Math.floor((p.y - ROW_Y + 6) / ROW_H);
          if (i < n) { if (ui.cursor === i) doRow(ui, it.rows[i], k); else { ui.cursor = i; k.sound?.play?.('select'); } }
          return !!S2.ui;
        }
        if (!inBox(p, PANEL) && !(p.y < PANEL.y && p.y >= 40)) { close(ui); return false; }
      }
    }
    if (!p.down && !p.released) ui.touch = null;
  }
  const wheel = inp.wheel?.() || 0;
  if (wheel) ui.scroll = Math.max(0, Math.min(Math.max(0, n - ROWS), ui.scroll + wheel));
  // controller
  if (inp.pressed('b')) { close(ui); k.sound?.play?.('select'); return false; }
  if (it.tabs.length > 1 && (inp.pressed('l') || inp.pressed('r'))) { setTab(ui, ui.tab + (inp.pressed('r') ? 1 : -1), it.tabs.length); k.sound?.play?.('select'); return true; }
  const dir = inp.pressed('down') ? 1 : inp.pressed('up') ? -1 : 0;
  if (dir && total) {
    if (ui.cursor >= n && dir > 0) ui.cursor = n ? 0 : ui.cursor;          // past the buttons: round to the top
    else if (ui.cursor >= n && dir < 0) ui.cursor = n ? n - 1 : ui.cursor;
    else ui.cursor = Math.max(0, Math.min(total - 1, ui.cursor + dir));
    keepInView(ui, n);
  }
  const lr = inp.pressed('right') ? 1 : inp.pressed('left') ? -1 : 0;
  if (lr && it.btns.length) {
    if (ui.cursor < n) ui.cursor = n + (lr > 0 ? 0 : it.btns.length - 1);
    else ui.cursor = n + Math.max(0, Math.min(it.btns.length - 1, ui.cursor - n + lr));
  }
  if (inp.pressed('a')) {
    if (ui.cursor < n) doRow(ui, it.rows[ui.cursor], k);
    else doButton(ui, it.btns[ui.cursor - n], k);
  }
  return !!S2.ui;
}

// ---------------------------------------------------------------- drawing
export function wrap(ctx, s, w, size = 6.5) {
  ctx.font = `normal ${size}px ui-rounded, system-ui, sans-serif`;
  const out = [];
  for (const para of String(s ?? '').split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const t = line ? `${line} ${word}` : word;
      if (ctx.measureText(t).width > w && line) { out.push(line); line = word; } else line = t;
    }
    out.push(line);
  }
  return out;
}
function draw(ctx, S2) {
  const ui = S2.ui, it = items(ui), n = it.rows.length;
  ctx.fillStyle = '#000000a0'; ctx.fillRect(-320, -225, 960, 675);
  // tabs, or the title
  if (it.tabs.length) {
    for (const tb of it.tabs) {
      const on = tb.i === ui.tab;
      ctx.fillStyle = on ? '#2c3a58' : '#161b26'; ctx.fillRect(tb.b.x, tb.b.y, tb.b.w, tb.b.h);
      if (on) { ctx.fillStyle = '#ffe28a'; ctx.fillRect(tb.b.x, tb.b.y + tb.b.h - 1.5, tb.b.w, 1.5); }
      text(ctx, tb.label, tb.b.x + tb.b.w / 2, tb.b.y + 7, { size: 6.5, align: 'center', color: on ? '#ffffff' : '#9aa3b5' });
    }
  } else text(ctx, call(it.spec.title, ui, ''), 160, 49, { size: 8, align: 'center', color: '#ffe28a' });
  ctx.fillStyle = '#0b0e14'; ctx.fillRect(CLOSE.x, CLOSE.y, CLOSE.w, CLOSE.h);
  text(ctx, '✕', CLOSE.x + CLOSE.w / 2, CLOSE.y + 9, { size: 9, align: 'center' });
  ctx.fillStyle = '#10141ccc'; ctx.fillRect(PANEL.x, PANEL.y, PANEL.w, PANEL.h);
  ctx.strokeStyle = '#ffffff22'; ctx.lineWidth = 1; ctx.strokeRect(PANEL.x + 0.5, PANEL.y + 0.5, PANEL.w - 1, PANEL.h - 1);
  if (it.tabs.length) text(ctx, call(it.spec.title, ui, ''), 14, PANEL.y - 0.5, { size: 5.5, color: '#7d879a', weight: 'normal' });
  // the list
  if (!n) for (const [i, l] of wrap(ctx, call(it.spec.empty, ui, 'Nothing here yet.'), LIST.w + DETAIL.w).slice(0, 6).entries()) text(ctx, l, 14, ROW_Y + i * 9, { size: 6.5, weight: 'normal', color: '#9aa3b5' });
  for (let r = 0; r < ROWS; r++) {
    const i = ui.scroll + r, row = it.rows[i];
    if (!row) break;
    const y = ROW_Y + r * ROW_H, on = ui.cursor === i;
    if (on) { ctx.fillStyle = '#2b3550'; ctx.fillRect(LIST.x - 2, y - 6, LIST.w + 4, ROW_H - 1); }
    const label = row.label.length > 28 ? `${row.label.slice(0, 27)}…` : row.label;
    text(ctx, label, LIST.x + 2, y, { size: 6.5, color: on ? '#ffe28a' : row.color || (row.dim ? '#8a93a6' : '#dfe4ee'), weight: row.dim ? 'normal' : 'bold' });
    if (row.right) text(ctx, String(row.right), LIST.x + LIST.w - 1, y, { size: 5.5, align: 'right', weight: 'normal', color: row.rightColor || '#9aa3b5' });
  }
  if (ui.scroll > 0) text(ctx, '▲', LIST.x + LIST.w / 2, 59, { size: 5.5, align: 'center', color: '#6a7388' });
  if (ui.scroll + ROWS < n) text(ctx, '▼', LIST.x + LIST.w / 2, 170.5, { size: 5.5, align: 'center', color: '#6a7388' });
  // the picked row's words
  if (n) {
    const row = it.rows[Math.min(ui.cursor, n - 1)];
    ctx.fillStyle = '#ffffff14'; ctx.fillRect(DETAIL.x - 4, PANEL.y + 3, 1, 112);
    const lines = [];
    for (const l of call(row?.detail, ui, []) || []) {
      const o = typeof l === 'string' ? { t: l } : l;
      for (const w of wrap(ctx, o.t, DETAIL.w, o.size || 6.5)) lines.push({ ...o, t: w });
    }
    lines.slice(0, DETAIL.lines).forEach((l, i) => text(ctx, l.t, DETAIL.x, DETAIL.y + i * DETAIL.step, { size: l.size || 6.5, weight: l.bold ? 'bold' : 'normal', color: l.color || '#dfe4ee' }));
  }
  // buttons
  it.btns.forEach((b, i) => {
    const on = ui.cursor === n + i;
    ctx.fillStyle = b.off ? '#161b26' : b.main ? (on ? '#3d6a3a' : '#2c4a2a') : on ? '#2b3550' : '#1c2230';
    ctx.fillRect(b.b.x, b.b.y, b.b.w, b.b.h);
    if (on) { ctx.strokeStyle = '#ffe28a'; ctx.strokeRect(b.b.x + 0.5, b.b.y + 0.5, b.b.w - 1, b.b.h - 1); }
    text(ctx, b.label, b.b.x + b.b.w / 2, b.b.y + b.b.h / 2, { size: 6.5, align: 'center', color: b.off ? '#6a7388' : '#e8ecf2' });
  });
  const hint = ui.msg?.text || call(it.spec.hint, ui, '') || `▲▼ pick · A choose${it.tabs.length > 1 ? ' · L/R tabs' : ''} · B close`;
  text(ctx, hint, 160, 214, { size: 6, align: 'center', weight: 'normal', color: ui.msg ? ui.msg.color : '#7d879a' });
}

export function panel(name, spec) {
  SPECS[name] = spec;
  ownScreen(name, { update, draw });
}
