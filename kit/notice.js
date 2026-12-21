// Notices: the one way the arcade says something short ("Saved", "Couldn't save", "Sam joined", "You're
// offline"). One style, one place: centred at the top, below the status bar and clear of the outer screen's
// status pill (the kit tells it where, `placeNotices`), a few seconds and then they fade. Shown on any page
// (the game, the home screen, Settings); games use `k.notice(text, opts)`.
//
//   notice('Saved')                                   info, fades after ~2.5 s
//   notice('Couldn’t save', { tone: 'bad' })          tone: 'info' | 'ok' | 'warn' | 'bad' (a coloured dot)
//   notice(text, { id: 'storage', sticky: true, action: { label: 'Play here', fn } })
//       id: one notice of that id at a time (a new one replaces its text); sticky: stays until closed (✕) or
//       dismissNotice(id); action: one button. Returns { el, close(), update(text) }
//   placeNotices({ top, left, width })   where they sit, in page pixels (the kit: over the game, below the bar)
//   notices()                            the texts showing (tests)

import { loadKitCss, applyTheme } from './frame.js';

let box = null;
const live = new Map();       // id -> handle
let place = null;
let theme = null;

function container() {
  if (typeof document === 'undefined' || !document.body) return null;
  if (box && box.isConnected) return box;
  loadKitCss();
  box = document.createElement('div');
  box.id = 'fa-notices';
  box.setAttribute('aria-live', 'polite');
  document.body.append(box);
  applyPlace();
  applyTheme(box, theme);
  return box;
}
function applyPlace() {
  if (!box) return;
  if (!place) { box.style.cssText = ''; return; }
  box.style.left = `${place.left}px`;
  box.style.top = `${place.top}px`;
  box.style.width = `${place.width}px`;
  box.style.transform = 'none';
}
// The look follows the game's menu theme (frame.js): the kit passes it once at the start.
export function setNoticeTheme(t) { theme = t || null; applyTheme(box, theme); }
export function placeNotices(rect) { place = rect || null; applyPlace(); }

export function notice(text, { tone = 'info', ms = null, id = null, sticky = false, action = null, onClose = null } = {}) {
  const c = container();
  if (!c) return { el: null, close() {}, update() {} };
  let h = id && live.get(id);
  if (!h) {
    const el = document.createElement('div');
    el.className = 'fa-notice';
    el.setAttribute('role', tone === 'bad' || tone === 'warn' ? 'alert' : 'status');
    if (id) el.id = `fa-notice-${id}`;
    const dot = document.createElement('span'); dot.className = 'fa-notice-dot';
    const t = document.createElement('span'); t.className = 'fa-notice-text';
    const acts = document.createElement('span'); acts.className = 'fa-notice-actions';
    el.append(dot, t, acts);
    let timer = 0;
    h = {
      el, id,
      update(s, opts = {}) {
        t.textContent = s;
        el.dataset.tone = opts.tone || tone;
        clearTimeout(timer);
        el.classList.remove('out');
        if (!(opts.sticky ?? sticky)) timer = setTimeout(() => h.close(), opts.ms ?? ms ?? Math.min(6000, 2200 + s.length * 40));
      },
      close() {
        clearTimeout(timer);
        if (h.closed) return;
        h.closed = true;
        if (id) live.delete(id);
        el.classList.add('out');
        setTimeout(() => el.remove(), 400);
        try { onClose?.(); } catch { /* theirs */ }
      },
    };
    // tap anywhere on a notice to dismiss it (a small ✕ is easy to miss with a thumb); one with a button keeps to its button
    if (!action) { el.style.cursor = 'pointer'; el.addEventListener('click', () => h.close()); }
    if (sticky || action) {
      const x = document.createElement('button');
      x.className = 'fa-notice-close'; x.textContent = '✕'; x.setAttribute('aria-label', 'Close');
      x.addEventListener('click', (e) => { e.stopPropagation(); h.close(); });
      el.append(x);
    }
    if (action) {
      const b = document.createElement('button');
      b.className = 'fa-notice-btn'; b.textContent = action.label;
      b.addEventListener('click', (e) => { e.stopPropagation(); action.fn?.(); });
      acts.append(b);
    }
    if (id) live.set(id, h);
    c.append(el);
    // at most four at a time: the oldest goes
    const all = c.querySelectorAll('.fa-notice:not(.out)');
    if (all.length > 4) all[0].classList.add('out'), setTimeout(() => all[0].remove(), 400);
  }
  h.update(text, { tone, sticky, ms });
  return h;
}
export function dismissNotice(id) { live.get(id)?.close(); }
export function notices() { return box ? [...box.querySelectorAll('.fa-notice:not(.out) .fa-notice-text')].map((n) => n.textContent) : []; }

// A notice that stays until it's dealt with, kept by its owner (health.js: storage trouble; locks.js: another
// tab is the one saving): the same look and place, with the classes those modules fill in
// (.fa-note-text, .fa-note-actions, .fa-note-close). Shown and hidden with el.hidden.
export function noticeElement(elId, { tone = 'bad', onClose = null } = {}) {
  const c = container();
  const el = document.createElement('div');
  el.id = elId;
  el.className = 'fa-notice fa-note';
  el.dataset.tone = tone;
  el.setAttribute('role', 'alert');
  const dot = document.createElement('span'); dot.className = 'fa-notice-dot';
  const text = document.createElement('span'); text.className = 'fa-notice-text fa-note-text';
  const actions = document.createElement('span'); actions.className = 'fa-notice-actions fa-note-actions';
  const close = document.createElement('button'); close.className = 'fa-notice-close fa-note-close'; close.textContent = '✕'; close.setAttribute('aria-label', 'Close');
  close.addEventListener('click', () => { el.hidden = true; onClose?.(); });
  el.append(dot, text, actions, close);
  (c || document.body).append(el);
  return el;
}
export function noticeButton(label, fn) {
  const b = document.createElement('button');
  b.className = 'fa-notice-btn';
  b.textContent = label;
  b.addEventListener('click', fn);
  return b;
}
