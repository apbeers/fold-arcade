// The main menu's input: touch (taps and drags on items and sliders, through k.ui.fitMenu and menuPoint) and
// the controller (moving the focus to the nearest item, A, B, X, Y and the page's own keys).

import { S } from '../state.js';
import { RANGE } from '../worldgen.js';
import { H, LIST_PAGES, joining, remake } from './menu.js';
import { shownGen, changeGen, setSlider, canType, cancelJoin, snap } from './land.js';
import { box, inside, LIST, CANCEL } from './layout.js';
import { pageOf } from './pages.js';

// The nearest item from `cur` in a direction (by the boxes' centres).
function nearest(items, cur, dx, dy) {
  const c = (o) => [o.b.x + o.b.w / 2, o.b.y + o.b.h / 2];
  const [ax, ay] = c(items[cur]);
  let best = -1, bestD = Infinity;
  items.forEach((o, i) => {
    if (i === cur) return;
    const [x, y] = c(o), vx = x - ax, vy = y - ay;
    const along = vx * dx + vy * dy;
    if (along <= 2) return;
    const d = along + Math.abs(vx * dy - vy * dx) * 6;     // the same row (or column) first
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}

// ◀ ▶ / ▲ ▼ / A / B / X / Y and taps. Returns 'start' (a new world) or null; playing a saved world
// happens here (switchWorld).
export function titleInput(k) {
  if (S.startQueued) return 'start';            // a world on its way: no second press
  // a keyboard's Enter picks like A (a computer)
  const base = k.input, enter = base.keyPressed?.('Enter') || base.keyPressed?.('NumpadEnter');
  const inp = enter ? Object.assign(Object.create(base), { pressed: (b) => b === 'a' || base.pressed(b) }) : base;
  const raw = k.input.pointer(), ptr = k.ui?.menuPoint ? k.ui.menuPoint(raw) : raw;
  if (ptr.pressed) { H.drag = { y: ptr.y, scroll: H.scroll }; H.dragged = false; }
  const tap = ptr.released && !H.dragged ? ptr : null;
  if (!ptr.down && !ptr.released) H.drag = null;
  const click = () => k.sound.play('select');
  const pg = pageOf(), items = pg.items, list = pg.list;
  const run = (fn) => { click(); fn?.(); };
  // the world behind the menu follows the sliders after a moment's pause (not on every step of a drag)
  if (H.pending > 0 && H.slide == null && --H.pending === 0 && !H.view) remake();

  // sliders: press on one and drag along it (read-only from Edit World: a tap says why)
  if (pg.sliders) {
    if (ptr.pressed) {
      const i = items.findIndex((o) => o.slider && inside(ptr, o.b));
      if (i >= 0) { H.focus = i; if (!pg.ro) { H.slide = i; H.dragged = true; click(); } }
    }
    if (H.slide != null) {
      const o = items[H.slide];
      if (o?.slider && (ptr.down || ptr.released)) slideTo(o, ptr.x);
      if (!ptr.down) H.slide = null;
      return null;
    }
  }

  // a mouse (a computer): what it's over is picked, the wheel scrolls a list
  const hv = base.hover?.(), hp = hv?.over && k.ui?.menuPoint ? k.ui.menuPoint(hv) : hv;
  if (hp?.over && !ptr.down && (hp.x !== H.hoverX || hp.y !== H.hoverY)) {
    H.hoverX = hp.x; H.hoverY = hp.y;
    const i = items.findIndex((o) => !o.off && o.b && inside(hp, o.b));
    if (i >= 0 && i !== H.focus) H.focus = i;
    else if (i < 0 && list) {
      const area = box(LIST.x, LIST.y, LIST.w, LIST.rowH * LIST.rows), r = H.scroll + Math.floor((hp.y - LIST.y) / LIST.rowH);
      if (inside(hp, area) && r < list.rows.length && (r !== H.sel || H.focus !== -1)) { H.sel = r; H.focus = -1; }
    }
  }
  const wheel = base.wheel?.() || 0;
  if (wheel && list) { H.sel = Math.max(0, Math.min(list.rows.length - 1, H.sel + wheel)); H.focus = -1; }

  // a join under way: B or its Cancel stops it
  if (joining() && (inp.pressed('b') || (tap && inside(tap, CANCEL)))) { run(cancelJoin); return null; }

  if (list) {
    const n = list.rows.length;
    H.sel = Math.max(0, Math.min(H.sel, n - 1));
    // drag the list to scroll it
    const area = box(LIST.x, LIST.y, LIST.w, LIST.rowH * LIST.rows);
    if (H.drag && ptr.down && inside({ x: ptr.x, y: H.drag.y }, area)) {
      const dy = ptr.y - H.drag.y;
      if (Math.abs(dy) > 4) H.dragged = true;
      if (H.dragged) H.scroll = Math.max(0, Math.min(Math.max(0, n - LIST.rows), Math.round(H.drag.scroll - dy / LIST.rowH)));
    }
    if (tap && inside(tap, area)) {
      const i = H.scroll + Math.floor((tap.y - LIST.y) / LIST.rowH);
      if (i < n) { if (i === H.sel && H.focus === -1) run(() => list.open(i)); else { H.sel = i; H.focus = -1; click(); } }
      return S.startQueued ? 'start' : null;
    }
  }
  if (tap) {
    const it = items.find((o) => inside(tap, o.b));
    if (it) {
      H.focus = items.indexOf(it);
      if (it.off) return null;
      if (it.slider) changeGen(() => {});           // (read-only: says why)
      else if (it.biome) run(() => it.set((it.wOf(shownGen()) + 1) % it.words.length));
      else if (it.row) {
        const third = it.b.w / 3, x = tap.x - it.b.x;
        if (x < third) run(() => it.change(-1));
        else if (x > third * 2 || !it.type || !canType()) run(() => it.change(1));
        else run(it.type);
      } else run(it.go);
    }
  } else {
    const f = items[H.focus];
    if (list && H.focus === -1) {
      if (inp.pressed('down')) { if (H.sel < list.rows.length - 1) H.sel++; else H.focus = 0; click(); }
      else if (inp.pressed('up') && H.sel > 0) { H.sel--; click(); }
      else if (inp.pressed('right') || inp.pressed('left')) { H.focus = 0; click(); }
      else if (inp.pressed('a') && list.rows.length) run(() => list.open(H.sel));
    } else if (pg.linear && f) {
      // the Customise pages: ▲▼ go through the rows in order, ◀▶ change the one picked
      const lr = inp.pressed('left') ? -1 : inp.pressed('right') ? 1 : 0;
      if (inp.pressed('up') && H.focus > 0) { H.focus--; click(); }
      else if (inp.pressed('down') && H.focus < items.length - 1) { H.focus++; click(); }
      else if (lr && f.slider) { if (pg.ro) changeGen(() => {}); else { setSlider(f.slider.key, shownGen()[f.slider.key] + lr * 0.1); click(); } }
      else if (lr && f.biome) run(() => f.change(lr));
      else if (lr) { const i = nearest(items, H.focus, lr, 0); if (i >= 0) { H.focus = i; click(); } }
      else if (inp.pressed('a') || inp.pressed('zl')) {
        if (f.biome) run(() => f.set((f.wOf(shownGen()) + 1) % f.words.length));
        else if (f.go && !f.off) run(f.go);
      }
    } else if (f) {
      const dir = inp.pressed('up') ? [0, -1] : inp.pressed('down') ? [0, 1] : inp.pressed('left') ? [-1, 0] : inp.pressed('right') ? [1, 0] : null;
      if (dir && f.row && dir[0]) run(() => f.change(dir[0]));
      else if (dir) {
        const i = nearest(items, H.focus, dir[0], dir[1]);
        if (i >= 0) { H.focus = i; click(); } else if (list && dir[1] < 0) { H.focus = -1; click(); }
      } else if (inp.pressed('a') || inp.pressed('zl')) {
        if (f.row && pg.keys?.a) run(pg.keys.a);
        else if (f.row) run(() => f.change(1));
        else if (!f.off) run(f.go);
      } else if (inp.pressed('x') && f.row && f.type && canType()) run(f.type);
    } else H.focus = list ? -1 : 0;
    if (!inp.pressed('a')) for (const key of ['b', 'x', 'y']) {
      if (inp.pressed(key) && pg.keys?.[key] && !(key === 'x' && f?.row && f.type && canType())) { run(pg.keys[key]); break; }
    }
  }
  // keep the picked row in view (unless the list is being dragged)
  if (LIST_PAGES.has(H.page) && !H.dragged) {
    if (H.sel < H.scroll) H.scroll = H.sel;
    if (H.sel >= H.scroll + LIST.rows) H.scroll = H.sel - LIST.rows + 1;
  }
  return S.startQueued ? 'start' : null;
}

// A slider set from where along its bar the finger is.
function slideTo(o, x) {
  const key = o.slider.key, [lo, hi] = RANGE[key], t = Math.max(0, Math.min(1, (x - o.b.x - 6) / (o.b.w - 12)));
  const v = snap(lo + t * (hi - lo), o.slider.step || 0.1, RANGE[key]);
  if (v !== shownGen()[key]) setSlider(key, v);
}
