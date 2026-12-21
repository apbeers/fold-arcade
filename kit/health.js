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
import { noticeElement, noticeButton } from './notice.js';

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
    el.dataset.tone = 'ok';
    hideTimer = setTimeout(() => { if (el) el.hidden = true; }, 3500);
    return;
  }
  if (closedAt && Date.now() - closedAt < 120e3) return;      // closed: not again for two minutes
  if (!el) el = makeNote('fa-storage-note', () => { closedAt = Date.now(); });
  const why = whyText([...bad.values()].at(-1).err);
  el.dataset.tone = 'bad';
  el.querySelector('.fa-note-text').textContent = `Couldn’t save: ${why}. Your game is still running and will keep trying; free some space, or back up in Settings.`;
  el.hidden = false;
}

// A notice that stays (storage trouble here, another window writing in locks.js): the kit's notices
// (notice.js), one look and one place on every page: text, optional buttons, and a ✕.
export function makeNote(id, onClose) { return noticeElement(id, { tone: 'bad', onClose }); }
export const noteButton = noticeButton;
