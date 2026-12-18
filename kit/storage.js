// Everything the arcade keeps on the phone, in one place: per-game key/value storage,
// the resume-where-you-left-off save, high-score tables and global settings.
// All of it lives in localStorage under "fold-arcade.*". Installed (home screen) apps
// are exempt from Safari's 7-day storage eviction; we also ask for persistent storage.

const ROOT = 'fold-arcade.';

function read(key, fallback = null) {
  try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; }
}
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; /* full or blocked */ }
}
function remove(key) { try { localStorage.removeItem(key); } catch { /* blocked */ } }

export function requestPersistence() {
  try { navigator.storage?.persist?.(); } catch { /* not supported */ }
}

// k.store: a game's own key/value data (settings, unlocks, stats).
export function makeStore(id) {
  const prefix = `${ROOT}${id}.`;
  return {
    get: (key, fallback = null) => read(prefix + key, fallback),
    set: (key, value) => write(prefix + key, value),
    remove: (key) => remove(prefix + key),
  };
}

// k.save: one save slot holding the game in progress. The game supplies the data
// through its save(k) hook; the kit writes it automatically (see kit.js), and on the
// next launch hands it back to load(data, k).
//   version: bump game.saveVersion when the saved shape changes; older saves are dropped.
export function makeSave(id, version = 1) {
  const key = `${ROOT}${id}.save`;
  return {
    read() {
      const s = read(key);
      return s && s.v === version ? s : null;
    },
    write(data) { return write(key, { v: version, at: Date.now(), data }); },
    clear() { remove(key); },
    exists() { return !!this.read(); },
  };
}

// Is there a game in progress for this id? (Arcade menu uses this without loading the game.)
export function hasSave(id) { return !!read(`${ROOT}${id}.save`); }

// k.scores: a top-10 high-score table.
//   k.scores.submit(score, { level: 3 })  -> { rank, best } rank is 0-based, -1 if it didn't place
//   k.scores.best                         -> highest score (0 when empty)
//   k.scores.list                         -> [{ score, at, ...extra }] highest first
export function makeScores(id, size = 10) {
  const key = `${ROOT}${id}.scores`;
  let list = read(key, null);
  if (!Array.isArray(list)) {
    // Games before kit 8 kept a single "best".
    const old = read(`${ROOT}${id}.best`, 0);
    list = old > 0 ? [{ score: old, at: 0 }] : [];
  }
  return {
    get list() { return list.slice(); },
    get best() { return list.length ? list[0].score : 0; },
    submit(score, extra = {}) {
      if (!(score > 0)) return { rank: -1, best: false };
      const best = score > (list[0]?.score ?? 0);
      const entry = { score, at: Date.now(), ...extra };
      list.push(entry);
      list.sort((a, b) => b.score - a.score || a.at - b.at);
      list = list.slice(0, size);
      write(key, list);
      return { rank: list.indexOf(entry), best };
    },
    reset() { list = []; write(key, list); },
  };
}

export function bestScore(id) {
  const list = read(`${ROOT}${id}.scores`, null);
  if (Array.isArray(list)) return list[0]?.score ?? 0;
  return read(`${ROOT}${id}.best`, 0) || 0;
}

// Arcade-wide settings (sound on/off, ...).
const SETTINGS = `${ROOT}settings`;
const DEFAULTS = { sound: true, music: true, lefty: false, buttons: {} };   // buttons: input.remap
export const settings = {
  get(name) { return { ...DEFAULTS, ...read(SETTINGS, {}) }[name]; },
  set(name, value) { write(SETTINGS, { ...DEFAULTS, ...read(SETTINGS, {}), [name]: value }); },
};
