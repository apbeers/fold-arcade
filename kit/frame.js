// The menu frame on screen: draws a menu model (kit/menu.js) as one big, centred, easy-to-read panel over
// the game screen (or the whole window on a computer), the same for the pause menu and every game's menus.
// It sizes its text to the space it has (big on a computer, as large as fits on a phone), keeps every button
// clear of the outer screen's status bar pill (the panel is centred and no wider than the room left of it),
// and works by touch, mouse (hover highlights, click picks, the wheel scrolls), keyboard and controller (the
// kit calls model.step). Always closable: ✕ on the panel, B, Esc, or a tap outside it (unless the page has
// no way back: a game's own main menu). Also owns loadKitCss() (frame.css: frame, text box and notices).
//
//   const f = createFrame({ model, id: 'fa-frame', area: () => ({ x, y, w, h }), cover: () => rect | null })
//   f.sync()   each frame: draws again when the page changed;  f.place()   after the layout changed
//   f.el       the root element (hidden while the model is closed)

import { createTextBox } from './textbox.js';
import { qrCanvas } from './qr.js';
import { iconOf } from './people.js';

let cssDone = false;
// every frame's fit(): the stylesheet (and the fonts) arriving late changes the panel's size, so each frame
// fits its text again then (a cold start on a phone has the css and fonts come from the cache a moment late)
const refitters = new Set();
const refitAll = () => { for (const f of refitters) f(true); };
export function loadKitCss() {
  if (cssDone || typeof document === 'undefined') return;
  cssDone = true;
  document.fonts?.ready?.then(refitAll).catch(() => {});
  document.fonts?.addEventListener?.('loadingdone', refitAll);
  const had = document.querySelector('link[data-fa-frame]');
  if (had) { if (!had.sheet) had.addEventListener('load', refitAll); return; }
  const l = document.createElement('link');
  l.rel = 'stylesheet'; l.href = new URL('./frame.css', import.meta.url).href; l.dataset.faFrame = '1';
  l.addEventListener('load', refitAll);
  document.head.append(l);
}
const cssLoaded = () => { const l = document.querySelector('link[data-fa-frame]'); return !l || !!l.sheet; };

// ---- themes: the look of menus and notices, set once by a game (`menuTheme` in its module, or k.menu.setTheme).
// The kit keeps how menus work (menu.js, this file); a theme only changes how they look, through CSS variables
// that frame.css reads (every one has today's look as its default, so a game with no theme looks as before).
// Colours are any CSS colour; sizes any CSS length; `backdrop` any CSS background. All optional:
//   { font, text, title, muted, panel, panelLine, panelBorder, panelRadius, shadow, item, itemLine, itemRadius, borderWidth,
//     selected, selectedLine, selectedGlow, main, mainLine, mainSelected, danger, dangerLine, dangerText, dangerSelected,
//     value, close, closeLine, closeText, field, fieldLine, fieldRadius, accent, backdrop, blur, clear,
//     notice, noticeRadius, noticeShadow, sounds: { select: 'bump' } }   (sounds: the kit's sound names)
const THEME_VARS = {
  font: 'font', text: 'text', title: 'title', muted: 'muted', panel: 'panel', panelLine: 'panel-line', panelBorder: 'panel-border',
  panelRadius: 'panel-radius', shadow: 'shadow', item: 'item', itemLine: 'item-line', itemRadius: 'item-radius', borderWidth: 'border',
  selected: 'sel', selectedLine: 'sel-line', selectedGlow: 'sel-glow', main: 'main', mainLine: 'main-line', mainSelected: 'main-sel',
  danger: 'danger', dangerLine: 'danger-line', dangerText: 'danger-text', dangerSelected: 'danger-sel', value: 'value',
  close: 'close', closeLine: 'close-line', closeText: 'close-text', field: 'field', fieldLine: 'field-line', fieldRadius: 'field-radius',
  accent: 'accent', backdrop: 'backdrop', blur: 'blur', clear: 'clear', notice: 'notice', noticeRadius: 'notice-radius', noticeShadow: 'notice-shadow',
  more: 'more', moreLine: 'more-line',
};
// Put a theme on an element (the menu frame's root, the notices box); null puts the default look back.
export function applyTheme(el, theme) {
  if (!el) return;
  for (const v of Object.values(THEME_VARS)) el.style.removeProperty(`--fa-${v}`);
  for (const [key, v] of Object.entries(THEME_VARS)) if (theme?.[key] != null && theme[key] !== '') el.style.setProperty(`--fa-${v}`, String(theme[key]));
}

const h = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

export function createFrame({ model, id = 'fa-frame', parent = document.body, area, cover = () => null, z = null }) {
  loadKitCss();
  const root = h('div', 'fa-frame');
  root.id = id;
  root.hidden = true;
  if (z) root.style.zIndex = z;
  const panel = h('div', 'fa-frame-panel');
  root.append(panel);
  parent.append(root);
  for (const ev of ['touchmove', 'selectstart', 'gesturestart']) root.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
  // a tap outside the panel: back (or close)
  root.addEventListener('click', (e) => { if (e.target === root) model.back(); });

  let shownRev = -1, shownSig = '', boxes = new Map(), fitKey = '', suppress = false, themed;
  // the model's theme, put on the root when it changes
  const theming = () => { if (model.theme !== themed) { themed = model.theme; applyTheme(root, themed); shownSig = ''; fitKey = ''; } };

  function sig(p) {
    return JSON.stringify([p.look, p.title, p.text, p.warn, p.code, p.people, p.hint, p.foot, p.status, p.back === null, model.focus, model.editing,
      p.items.map((it) => [it.label, it.sub, it.value, it.off, it.danger, it.main, it.row, it.color, it.icon, it.kind, it.more?.label, it.pic ? it.pic.length : 0, it.dot])]);
  }

  function render() {
    const p = model.page();
    if (!p) return;
    const s = sig(p);
    if (s === shownSig) return;
    const focusI = model.focus, editing = model.editing;
    shownSig = s;
    const keepBoxes = new Map();
    panel.replaceChildren();
    root.dataset.confirm = p.confirm ? '1' : '';
    root.dataset.look = p.look || '';
    if (model.canBack()) {
      const x = h('button', 'fa-frame-close', '✕');
      x.setAttribute('aria-label', 'Close');
      x.addEventListener('click', (e) => { e.stopPropagation(); model.back(); });
      panel.append(x);
    }
    if (p.title) panel.append(h('div', 'fa-frame-title', p.title));
    for (const line of p.text) panel.append(h('div', 'fa-frame-text', line));
    if (p.warn) panel.append(h('div', 'fa-frame-warn', p.warn));
    const list = h('div', 'fa-frame-items');
    if (p.people) {
      const who = h('div', 'fa-frame-people');
      for (const q of p.people) { const face = h('span', 'fa-frame-face', iconOf(q.icon)); face.style.background = q.color || '#555'; const one = h('span', 'fa-frame-person'); one.append(face, h('span', null, q.you ? `${q.name} (you)` : q.name)); who.append(one); }
      list.append(who);
    }
    let rowEl = null, rowName = null;
    p.items.forEach((it, i) => {
      let el;
      if (it.kind === 'note') {
        el = h('div', 'fa-frame-note', it.label);
        rowEl = null; rowName = null; list.append(el);
        return;
      }
      if (it.kind === 'text') {
        el = h('div', 'fa-frame-item fa-frame-field');
        if (it.label) el.append(h('span', 'fa-frame-label', it.label));
        const key = `${i}:${it.label}`;
        let box = boxes.get(key);
        if (!box) {
          box = createTextBox({ placeholder: it.placeholder || '', value: it.value ?? '', max: it.max || 40, send: false, label: it.label,
            onInput: (v) => model.input(i, v), onFocus: () => { if (model.editing !== i) model.activate(i); }, onBlur: () => model.endEdit(), onSend: () => model.endEdit() });
        } else if (!box.focused && box.value !== (it.value ?? '')) box.value = it.value ?? '';
        keepBoxes.set(key, box);
        el.append(box.el);
        if (it.more) {
          const m = h('button', 'fa-frame-more', it.more.label || '⋯');
          m.type = 'button'; m.setAttribute('aria-label', it.more.name || 'More');
          m.addEventListener('click', (e) => { e.stopPropagation(); model.more(i); });
          el.append(m);
        }
      } else {
        el = h('button', 'fa-frame-item');
        el.type = 'button';
        if (it.pic) { const im = h('img', 'fa-frame-pic'); im.src = it.pic; im.alt = ''; el.append(im); }
        else if (it.icon) { const ic = h('span', 'fa-frame-icon'); ic.style.background = it.icon; el.append(ic); }
        const words = h('span', 'fa-frame-words');
        const lab = h('span', 'fa-frame-label', it.label);
        if (it.dot) { const d = h('span', 'fa-frame-livedot'); d.style.background = it.dot; d.style.color = it.dot; lab.prepend(d); }
        if (it.color && !it.value) lab.style.color = it.color;
        words.append(lab);
        if (it.sub) words.append(h('span', 'fa-frame-sub', it.sub));
        el.append(words);
        if (it.value != null && it.value !== '') {
          const v = h('span', 'fa-frame-value');
          if (it.change) v.append(h('span', 'fa-frame-arrow', '‹'));
          const vt = h('span', 'fa-frame-value-text', String(it.value));
          if (it.color) vt.style.color = it.color;
          v.append(vt);
          if (it.change) v.append(h('span', 'fa-frame-arrow', '›'));
          el.append(v);
          el.classList.add('fa-frame-setting');
        }
        if (it.more) {
          const m = h('span', 'fa-frame-more', it.more.label || '⋯');
          m.setAttribute('role', 'button'); m.setAttribute('aria-label', it.more.name || 'More');
          m.addEventListener('click', (e) => { e.stopPropagation(); model.more(i); });
          el.append(m);
        }
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          // a setting: a tap on the left half of its value (‹) steps it back, anywhere else on; a keyboard's
          // Enter on the focused button (no position) steps on
          let d = 0;
          const v = el.querySelector('.fa-frame-value');
          if (it.change && v && e.detail !== 0) {
            const r = v.getBoundingClientRect();
            d = e.clientX >= r.left - 12 && e.clientX < (r.left + r.right) / 2 ? -1 : 1;
          }
          model.activate(i, d);
        });
        el.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && model.focus !== i) model.focus = i; });
      }
      el.dataset.i = i;
      if (it.main) el.classList.add('main');
      if (it.danger) el.classList.add('danger');
      if (it.off) { el.classList.add('off'); if (el.tagName === 'BUTTON') el.setAttribute('aria-disabled', 'true'); }
      if (i === focusI) el.classList.add('sel');
      if (it.row) {
        if (rowName !== it.row || !rowEl) { rowEl = h('div', 'fa-frame-row'); rowName = it.row; list.append(rowEl); }
        rowEl.append(el);
      } else { rowEl = null; rowName = null; list.append(el); }
    });
    if (p.code) {
      const side = h('div', 'fa-frame-code'), both = h('div', 'fa-frame-beside');
      side.append(qrCanvas(p.code.link, { cls: 'fa-frame-qr' }), h('div', 'fa-frame-words4', p.code.code), h('div', 'fa-frame-note', 'Your friend scans this, or types the words'));
      both.append(side, list); panel.append(both);
    } else panel.append(list);
    if (p.status?.length) {
      // the saved / synced line (storage status): a green or red dot each
      const st = h('div', 'fa-frame-status');
      for (const s2 of p.status) { const it = h('span', 'fa-frame-stat'); const dot = h('span', 'fa-frame-dot'); dot.dataset.ok = s2.ok ? '1' : '0'; it.append(dot, h('span', null, s2.label)); st.append(it); }
      panel.append(st);
    }
    // the controller's keys, where a controller or keyboard is likely (not on a plain touch screen)
    if (p.hint && (!globalThis.matchMedia?.('(pointer: coarse)').matches || document.body.dataset.controller === '1')) panel.append(h('div', 'fa-frame-hint', p.hint));
    if (p.foot) panel.append(h('div', 'fa-frame-foot', p.foot));
    boxes = keepBoxes;
    if (editing >= 0) { const b = boxes.get(`${editing}:${p.items[editing]?.label}`); if (b && !b.focused) b.focus(); }
    const sel = list.querySelector('.sel');
    sel?.scrollIntoView?.({ block: 'nearest' });
    fit();
  }

  // Text size: as big as fits (on a computer it feels big); if the content is still taller than the room, smaller
  // first (down to MIN_FS), and only then does the panel scroll. Never fits against a hidden or unstyled panel
  // (nothing to measure: it would stay at the biggest size), and never trusts a size it measured before: place()
  // forces it after every layout change, the stylesheet / fonts arriving refit it, and sync() looks again.
  const MIN_FS = 11;
  function fit(force = false) {
    const r = area?.();
    if (!r || root.hidden || !root.offsetHeight || !cssLoaded()) { fitKey = ''; return; }
    const key = `${r.w}x${r.h}:${r.insetTop || 0}:${shownSig.length}:${panel.childElementCount}`;
    if (!force && key === fitKey) return;
    fitKey = key;
    const big = Math.max(14, Math.min(30, r.w * 0.045, r.h * 0.07));
    let size = big;
    root.style.setProperty('--fa-fs', `${size}px`);
    for (let n = 0; n < 24 && size > MIN_FS && panel.scrollHeight > panel.clientHeight + 1; n++) {
      size = Math.max(MIN_FS, size * 0.93);
      root.style.setProperty('--fa-fs', `${size}px`);
    }
    seen = `${root.clientWidth}x${root.clientHeight}:${panel.scrollHeight}:${panel.clientHeight}:${size}`;
  }
  // A look from time to time (sync): if the panel is cut off now (something changed under us: a late style,
  // a font, a size the layout didn't tell us about), fit again.
  let seen = '', looks = 0;
  function recheck() {
    if (root.hidden || !root.offsetHeight) return;
    const now = `${root.clientWidth}x${root.clientHeight}:${panel.scrollHeight}:${panel.clientHeight}:${parseFloat(root.style.getPropertyValue('--fa-fs')) || 0}`;
    if (now !== seen && panel.scrollHeight > panel.clientHeight + 1) fit(true);
    else seen = now;
  }
  refitters.add(fit);

  function place() {
    const r = area?.();
    if (!r) return;
    Object.assign(root.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    // keep every control clear of the pill: the panel, centred, ends left of it (with a margin)
    const c = cover?.();
    let maxW = r.w - 24;
    let padTop = r.insetTop || 0;
    if (c && c.x < r.x + r.w && c.x + c.w > r.x) {
      const cx = r.x + r.w / 2;
      maxW = Math.min(maxW, 2 * (c.x - cx) - 16);
      padTop = Math.max(padTop, 6);
    }
    root.style.setProperty('--fa-maxw', `${Math.max(200, maxW)}px`);
    root.style.setProperty('--fa-top', `${Math.round(padTop)}px`);
    fit(true);
  }

  return {
    el: root,
    place,
    // hidden for a moment while a kit screen opened from it is up (Share, Controls); the model stays open
    get suppress() { return suppress; },
    set suppress(v) { suppress = !!v; },
    sync() {
      theming();
      const open = model.open && !suppress;
      if (root.hidden === open) { root.hidden = !open; if (open) { place(); shownSig = ''; shownRev = -1; } }
      if (!model.open) { if (boxes.size) { for (const b of boxes.values()) b.blur(); boxes = new Map(); } return; }
      if (!open) return;
      if (model.rev !== shownRev) { shownRev = model.rev; render(); }
      if ((++looks & 7) === 0) recheck();
    },
    // every few frames: values that change by themselves (a page read from live state)
    refresh() { if (model.open && !suppress) { theming(); render(); } },
  };
}
