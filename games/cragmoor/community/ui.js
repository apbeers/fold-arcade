// Community: one small list screen the town, projects and party screens share (screens.js ownScreen), so they
// look and work alike: a title, a ✕ (a tap there or outside, or B, closes), rows of a label, a value and an
// optional bar (A or a tap does a row's thing; ◀ ▶ change a row that changes), buttons along the bottom, and
// the list scrolls (▲▼ with the controller, a drag by touch). Drawn in game pixels inside k.ui.fitMenu.
//
//   listScreen(name, build)   build(ui) -> { title, sub, rows: [{ label, value, color, bar, barColor, go(), lr(d) }],
//                                            buttons: [{ label, go(), main, off }], hint, extra(ctx, ui) }
//   screenItems(ui)           (tests) the rows and buttons with their boxes

import { S, kk } from '../state.js';
import { ownScreen, text } from '../screens.js';

export const PANEL = { x: 8, y: 57, w: 304, h: 128 };
export const CLOSE = { x: 284, y: 40, w: 32, h: 17 };
const ROW_H = 12, ROW_Y = 63, ROWS = 10;
const BTN_Y = 190, BTN_H = 15;
const inBox = (p, b) => p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h;
const builds = {};

function buttonBoxes(buttons) {
  const w = Math.min(96, (300 - (buttons.length - 1) * 6) / Math.max(1, buttons.length)), gap = 6, x0 = 160 - (buttons.length * w + (buttons.length - 1) * gap) / 2;
  return buttons.map((b, i) => ({ ...b, b: { x: x0 + i * (w + gap), y: BTN_Y, w, h: BTN_H } }));
}
export function screenItems(ui) {
  const it = builds[ui.screen](ui);
  const rows = it.rows.map((r, i) => ({ ...r, b: { x: PANEL.x, y: ROW_Y - 6 + (i - ui.scroll) * ROW_H, w: PANEL.w, h: ROW_H } }));
  return { ...it, rows, buttons: buttonBoxes(it.buttons || []) };
}
const say = (ui, m) => { ui.msg = { text: m, t: 4 }; };
export function listScreen(name, build) {
  builds[name] = build;
  ownScreen(name, {
    update(S2, k, dt) {
      const ui = S2.ui, inp = k.input;
      if (ui.msg && (ui.msg.t -= dt) <= 0) ui.msg = null;
      ui.say = (m) => say(ui, m);
      const it = screenItems(ui), n = it.rows.length, btns = it.buttons, total = n + btns.length;
      const close = () => { S2.ui = null; ui.onClose?.(); };
      const p = k.ui.menuPoint(inp.pointer());
      if (p.pressed) ui.touch = { x0: p.x, y0: p.y, s0: ui.scroll, moved: false };
      const t = ui.touch;
      if (t) {
        if (Math.hypot(p.x - t.x0, p.y - t.y0) > 6) t.moved = true;
        if (t.moved && p.down) ui.scroll = Math.max(0, Math.min(Math.max(0, n - ROWS), Math.round(t.s0 - (p.y - t.y0) / ROW_H)));
        if (p.released) {
          ui.touch = null;
          if (!t.moved) {
            if (inBox(p, CLOSE) || !inBox(p, { x: 0, y: 38, w: 320, h: 187 })) { close(); return false; }
            const bi = btns.findIndex((b) => inBox(p, b.b));
            if (bi >= 0) { ui.cursor = n + bi; if (!btns[bi].off) { btns[bi].go(); k.sound?.play?.('select'); } return !!S2.ui; }
            const ri = it.rows.findIndex((r, i) => i >= ui.scroll && i < ui.scroll + ROWS && inBox(p, r.b));
            if (ri >= 0) {
              ui.cursor = ri;
              const r = it.rows[ri];
              if (r.lr && p.x < 150 && p.x > 110) r.lr(-1); else if (r.lr && p.x >= 250) r.lr(1); else if (r.go) r.go(); else if (r.lr) r.lr(1);
              k.sound?.play?.('select');
            }
          }
        }
        if (!p.down && !p.released) ui.touch = null;
      }
      if (inp.pressed('b')) { close(); return false; }
      const dir = inp.pressed('down') ? 1 : inp.pressed('up') ? -1 : 0;
      if (dir && total) {
        ui.cursor = (ui.cursor + dir + total) % total;
        if (ui.cursor < n) { if (ui.cursor < ui.scroll) ui.scroll = ui.cursor; if (ui.cursor >= ui.scroll + ROWS) ui.scroll = ui.cursor - ROWS + 1; }
      }
      const lr = inp.pressed('right') ? 1 : inp.pressed('left') ? -1 : 0;
      if (lr) {
        if (ui.cursor < n && it.rows[ui.cursor].lr) it.rows[ui.cursor].lr(lr);
        else if (ui.cursor >= n) ui.cursor = n + Math.max(0, Math.min(btns.length - 1, ui.cursor - n + lr));
        else if (btns.length && lr > 0) ui.cursor = n;
      }
      if (inp.pressed('a')) {
        if (ui.cursor < n) { const r = it.rows[ui.cursor]; if (r.go) r.go(); else if (r.lr) r.lr(1); }
        else { const b = btns[ui.cursor - n]; if (b && !b.off) b.go(); }
        k.sound?.play?.('select');
      }
      return !!S2.ui;
    },
    draw(ctx, S2) {
      const ui = S2.ui, it = screenItems(ui), n = it.rows.length;
      ctx.fillStyle = '#000000a0'; ctx.fillRect(-320, -225, 960, 675);
      text(ctx, it.title, 12, 48.5, { size: 8.5, color: '#ffe28a' });
      if (it.sub) text(ctx, it.sub, 276, 48.5, { size: 6.5, align: 'right', color: '#9aa3b5' });
      ctx.fillStyle = '#3a2228'; ctx.fillRect(CLOSE.x, CLOSE.y + 1, CLOSE.w, CLOSE.h - 2);
      text(ctx, '✕ B', CLOSE.x + CLOSE.w / 2, CLOSE.y + 7.5, { size: 7, align: 'center', color: '#ffb0b0' });
      ctx.fillStyle = '#10141ce8'; ctx.fillRect(PANEL.x, PANEL.y, PANEL.w, PANEL.h);
      ctx.strokeStyle = '#ffffff22'; ctx.lineWidth = 1; ctx.strokeRect(PANEL.x + 0.5, PANEL.y + 0.5, PANEL.w - 1, PANEL.h - 1);
      for (let r = 0; r < ROWS; r++) {
        const i = ui.scroll + r, row = it.rows[i];
        if (!row) break;
        const y = ROW_Y + r * ROW_H, on = ui.cursor === i;
        if (on) { ctx.fillStyle = '#2b3550'; ctx.fillRect(PANEL.x + 2, y - 6, PANEL.w - 4, ROW_H - 1); }
        text(ctx, row.label, 14, y, { size: 6.5, weight: row.head ? 'bold' : 'normal', color: row.color || (on ? '#ffe28a' : row.head ? '#ffd08a' : '#dfe4ee') });
        if (row.bar != null) {
          ctx.fillStyle = '#2a3040'; ctx.fillRect(150, y - 3, 90, 5);
          ctx.fillStyle = row.barColor || (row.bar >= 0.66 ? '#7ad070' : row.bar >= 0.33 ? '#e0c060' : '#e07060'); ctx.fillRect(150, y - 3, Math.round(90 * Math.max(0, Math.min(1, row.bar))), 5);
        }
        if (row.value != null) {
          if (row.lr) { text(ctx, '◀', 130, y, { size: 6.5, align: 'center', color: '#7d879a' }); text(ctx, '▶', 300, y, { size: 6.5, align: 'center', color: '#7d879a' }); }
          text(ctx, String(row.value), row.bar != null ? 300 : row.lr ? 215 : 304, y, { size: 6.5, align: row.lr ? 'center' : 'right', weight: 'normal', color: '#b8c0d0' });
        }
      }
      if (ui.scroll > 0) text(ctx, '▲', 160, 60, { size: 5.5, align: 'center', color: '#6a7388' });
      if (ui.scroll + ROWS < n) text(ctx, '▼', 160, 183, { size: 5.5, align: 'center', color: '#6a7388' });
      it.extra?.(ctx, ui);
      it.buttons.forEach((b, i) => {
        const on = ui.cursor === n + i;
        ctx.fillStyle = b.off ? '#161b26' : b.main ? (on ? '#3d6a3a' : '#2c4a2a') : on ? '#2b3550' : '#1c2230';
        ctx.fillRect(b.b.x, b.b.y, b.b.w, b.b.h);
        if (on) { ctx.strokeStyle = '#ffe28a'; ctx.strokeRect(b.b.x + 0.5, b.b.y + 0.5, b.b.w - 1, b.b.h - 1); }
        text(ctx, b.label, b.b.x + b.b.w / 2, b.b.y + b.b.h / 2, { size: 6.5, align: 'center', color: b.off ? '#6a7388' : '#e8ecf2' });
      });
      text(ctx, ui.msg?.text || it.hint || '▲▼ pick · A choose · ◀▶ change · B close', 160, 213, { size: 6, align: 'center', weight: 'normal', color: ui.msg ? '#ffd08a' : '#7d879a' });
    },
  });
}
export const isOpen = (name) => S?.ui?.screen === name;
void kk;
