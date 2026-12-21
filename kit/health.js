// Storage that went wrong, said out loud. Every write the kit makes for a game (k.save, k.store, k.db)
// reports here when it fails and when it works again; nothing on the phone fails silently.
//
//   storageFailed(game, key, err)   a write failed: noted for Settings → Copy report (problems.js) and a
//                                   notice over the page ("Couldn't save …"); the caller keeps the data
//                                   in memory and tries again
//   storageOk(game, key)            that write landed after all: the notice goes when nothing is failing
//   failing()                       [[game, key, message], ...] still failing (tests, Settings)
//   isReadOnly(game) / setReadOnly  another tab or window is the one writing this game (locks.js): every
//                                   write for it is skipped here, by storage.js and db.js
//
// The notice is the kit's own DOM (games never touch it), shown on any page that imports the kit.

import { noteProblem } from './problems.js';

const bad = new Map();            // "game\u0000key" -> { game, key, err, at }
const noted = new Map();          // game -> last time a problem was noted (one note a minute per game)
const listeners = new Set();
const readOnly = new Set();

export const isReadOnly = (game) => readOnly.has(game);
export function setReadOnly(game, on) { if (on) readOnly.add(game); else readOnly.delete(game); }

export function whyText(err) {
  const s = `${err?.name || ''} ${err?.message || ''}`;
  if (/quota|full|space|NS_ERROR_DOM_QUOTA/i.test(s)) return 'the phone’s storage is full';
  if (/StorageTimeout|answer/i.test(s)) return 'the phone’s storage isn’t answering';
  return 'the phone’s storage is blocked';
}

export function storageFailed(game, key, err) {
  const k = `${game}\u0000${key}`;
  const first = !bad.has(k);
  if (bad.size < 500 || !first) bad.set(k, { game, key, err, at: Date.now() });
  const now = Date.now();
  if (now - (noted.get(game) || 0) > 60e3) {
    noted.set(game, now);
    noteProblem(game, `Couldn’t save (${String(key).slice(0, 60)}): ${whyText(err)} [${err?.name || 'Error'}: ${String(err?.message || err).slice(0, 120)}]`);
  }
  try { console.warn(`${game}: couldn’t save ${key}`, err); } catch { /* no console */ }
  show();
  emit();
}

export function storageOk(game, key) {
  if (!bad.size || !bad.delete(`${game}\u0000${key}`)) return;
  if (!bad.size) { show(); emit(); }
}

export function failing() { return [...bad.values()].map((b) => [b.game, b.key, whyText(b.err)]); }
export function onHealth(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit() { for (const fn of listeners) { try { fn(failing()); } catch { /* theirs */ } } }

// ---------------------------------------------------------------- the notice
let el = null, closedAt = 0, hideTimer = 0;
function show() {
  if (typeof document === 'undefined' || !document.body) return;
  clearTimeout(hideTimer);
  if (!bad.size) {
    if (!el || el.hidden) return;
    el.querySelector('.fa-note-text').textContent = 'Saving works again: everything is saved.';
    el.classList.add('ok'); el.style.background = '#123a1ff2'; el.style.borderColor = '#7affa8';
    hideTimer = setTimeout(() => { if (el) el.hidden = true; }, 3500);
    return;
  }
  if (closedAt && Date.now() - closedAt < 120e3) return;      // closed: not again for two minutes
  if (!el) el = makeNote('fa-storage-note', () => { closedAt = Date.now(); });
  const why = whyText([...bad.values()].at(-1).err);
  el.classList.remove('ok'); el.style.background = '#3a1f12f2'; el.style.borderColor = '#ffb37a';
  el.querySelector('.fa-note-text').textContent = `Couldn’t save: ${why}. Your game is still running and will keep trying; free some space, or back up in Settings.`;
  el.hidden = false;
}

// A notice bar at the top of the page (storage trouble here, another window writing in locks.js):
// text, optional buttons, and a ✕. Styled inline so it looks the same on every page.
export function makeNote(id, onClose) {
  const el = document.createElement('div');
  el.id = id;
  el.className = 'fa-note';
  el.setAttribute('role', 'alert');
  el.style.cssText = 'position:fixed;z-index:2147483000;left:50%;transform:translateX(-50%);top:max(8px,env(safe-area-inset-top));'
    + 'max-width:min(560px,94vw);display:flex;gap:10px;align-items:center;padding:9px 10px 9px 14px;border-radius:12px;'
    + 'background:#3a1f12f2;border:1px solid #ffb37a;color:#ffe9d6;font:600 13px/1.35 system-ui,-apple-system,sans-serif;box-shadow:0 6px 20px #000a';
  const text = document.createElement('span'); text.className = 'fa-note-text'; text.style.flex = '1';
  const actions = document.createElement('span'); actions.className = 'fa-note-actions'; actions.style.cssText = 'display:flex;gap:6px';
  const close = document.createElement('button'); close.className = 'fa-note-close'; close.textContent = '✕'; close.setAttribute('aria-label', 'Close');
  close.style.cssText = 'background:none;border:0;color:inherit;font-size:16px;padding:4px 6px;cursor:pointer';
  close.addEventListener('click', () => { el.hidden = true; onClose?.(); });
  el.append(text, actions, close);
  document.body.append(el);
  return el;
}
export function noteButton(label, fn) {
  const b = document.createElement('button');
  b.textContent = label;
  b.style.cssText = 'background:#ffb37a;color:#2a140a;border:0;border-radius:8px;padding:6px 10px;font:700 13px system-ui,sans-serif;cursor:pointer;white-space:nowrap';
  b.addEventListener('click', fn);
  return b;
}
