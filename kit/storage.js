// Everything the arcade keeps on the phone, in one place: per-game key/value storage,
// the resume-where-you-left-off save, high-score tables and global settings.
// Small things live in localStorage under "fold-arcade.*"; the save slot and big k.store values in
// IndexedDB when kit.js opened them (saves.js: `where`). Installed (home screen) apps are exempt from
// Safari's 7-day storage eviction; we also ask for persistent storage.

const ROOT = 'fold-arcade.';

import { storageFailed, storageOk, isReadOnly } from './health.js';
import { BIG_STORE } from './saves.js';

// A write that fails (storage full or blocked) is never dropped: it's reported (health.js: a notice and a
// note for Copy report), kept here, read back from here, and tried again with a growing wait until it lands.
const dirty = new Map();          // key -> JSON text not yet written
let retryTimer = 0, retryWait = 2000;
const gameOf = (key) => (key.startsWith(ROOT) ? key.slice(ROOT.length).split('.')[0] : 'arcade');

function read(key, fallback = null) {
  if (dirty.has(key)) return JSON.parse(dirty.get(key));
  try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; }
}
function writeText(key, json) {
  try {
    localStorage.setItem(key, json);
    if (dirty.delete(key)) storageOk(gameOf(key), key);
    return true;
  } catch (e) {
    dirty.set(key, json);
    storageFailed(gameOf(key), key, e);
    if (!retryTimer) retryTimer = setTimeout(retryDirty, retryWait);
    return false;
  }
}
function retryDirty() {
  retryTimer = 0;
  for (const [k, json] of [...dirty]) {
    try { localStorage.setItem(k, json); dirty.delete(k); storageOk(gameOf(k), k); } catch { /* still can't */ }
  }
  if (dirty.size) { retryWait = Math.min(60e3, retryWait * 2); retryTimer = setTimeout(retryDirty, retryWait); } else retryWait = 2000;
}
function write(key, value) {
  let json;
  try { json = JSON.stringify(value); } catch (e) { console.warn('not saved: not plain data', key, e); return false; }
  return writeText(key, json);
}
function remove(key) {
  if (dirty.delete(key)) storageOk(gameOf(key), key);
  try { localStorage.removeItem(key); } catch { /* blocked */ }
}
const readLS = (k) => read(k), writeLS = (k, v) => write(k, v), removeLS = (k) => remove(k);
// Writes not yet landed (tests, Settings).
export const unsavedKeys = () => [...dirty.keys()];

export function requestPersistence() {
  try { navigator.storage?.persist?.(); } catch { /* not supported */ }
}

// k.store: a game's own key/value data (settings, unlocks, stats).
export function makeStore(id, where = null) {
  const prefix = `${ROOT}${id}.`;
  // where (saves.js): a value over BIG_STORE goes to IndexedDB, localStorage keeping { $idb: bytes } in its place
  const isStub = (v) => v && typeof v === 'object' && typeof v.$idb === 'number' && Object.keys(v).length === 1;
  return {
    get: (key, fallback = null) => {
      const v = read(prefix + key, fallback);
      if (!isStub(v)) return v;
      const t = where?.bigGet(key);
      try { return t == null ? fallback : JSON.parse(t); } catch { return fallback; }
    },
    set: (key, value) => {
      if (isReadOnly(id)) return false;
      if (where) {
        let json;
        try { json = JSON.stringify(value); } catch { return false; }
        if (json.length > BIG_STORE) {
          where.bigSet(key, json).then(() => storageOk(id, prefix + key), (e) => {
            if (where.bigGet(key) === json && !writeText(prefix + key, json)) storageFailed(id, prefix + key, e);   // its older place, then
          });
          return writeText(prefix + key, JSON.stringify({ $idb: json.length }));
        }
        if (where.bigGet(key) != null) where.bigDel(key);
        return writeText(prefix + key, json);
      }
      return write(prefix + key, value);
    },
    remove: (key) => { if (isReadOnly(id)) return; remove(prefix + key); where?.bigDel(key); },
  };
}

// k.save: one save slot holding the game in progress. The game supplies the data
// through its save(k) hook; the kit writes it automatically (see kit.js), and on the
// next launch hands it back to load(data, k).
//   version: bump game.saveVersion when the saved shape changes.
//   migrations: game.saveMigrations = { 2: (data) => newData, 3: ... }: each converts a save
//     from the version before it. A save several versions old runs them one after another.
//
// A save is never lost to an update: before converting, the original is copied to
// <id>.save.backup.v<N>; if a conversion (or the game's load) fails, the original is moved to
// <id>.save.kept.v<N> and the game starts fresh. Every launch with an empty slot tries the kept
// saves again, so shipping a fixed conversion brings them back.
export function makeSave(id, version = 1, migrations = {}, where = null) {
  const key = `${ROOT}${id}.save`;
  // where: saves.js's IndexedDB backend (kit.js opens it before the game starts), else localStorage
  const read = where ? (k) => where.get(k) : readLS, write = where ? (k, v) => where.set(k, v) : writeLS;
  const remove = where ? (k) => where.remove(k) : removeLS;
  const keptKeys = () => (where ? where.keys(`${key}.kept.v`) : Object.keys(localStorage).filter((k) => k.startsWith(`${key}.kept.v`))).sort().reverse();
  function upgrade(s) {
    if (!s || typeof s !== 'object' || typeof s.v !== 'number' || s.v > version) return null;
    if (s.v === version) return s;
    let data = JSON.parse(JSON.stringify(s.data));
    for (let v = s.v + 1; v <= version; v++) {
      if (typeof migrations[v] !== 'function') throw new Error(`no conversion to save version ${v}`);
      data = migrations[v](data);
      if (data == null) throw new Error(`conversion to version ${v} returned nothing`);
    }
    return { v: version, at: s.at, data, from: s.v };
  }
  return {
    read() {
      const s = read(key);
      if (s) {
        if (s.v === version) return s;
        try {
          const up = upgrade(s);
          if (up) { if (!isReadOnly(id)) { write(`${key}.backup.v${s.v}`, s); write(key, up); } return up; }
        } catch (e) { console.warn(`${id}: save conversion failed, kept for a later update`, e); }
        this.keep(s);
        return null;
      }
      // nothing in the slot: try saves an earlier update couldn't convert
      for (const k of keptKeys()) {
        try {
          const up = upgrade(read(k));
          if (up && up.v === version) { if (!isReadOnly(id) && write(key, up)) remove(k); return up; }
        } catch { /* still can't: leave it kept */ }
      }
      return null;
    },
    // Put a save aside (its conversion or load failed) without losing it.
    keep(s = read(key)) {
      if (!s || isReadOnly(id)) return;
      if (write(`${key}.kept.v${s.v ?? 0}`, s)) remove(key);     // (couldn't put it aside: it stays where it is)
    },
    write(data) { return isReadOnly(id) ? false : write(key, { v: version, at: Date.now(), data }); },
    clear() { if (!isReadOnly(id)) remove(key); },
    exists() { return !!read(key); },
    // Resolves once what's been written has landed (IndexedDB writes are in the background).
    flushed() { return where ? where.flushed() : Promise.resolve(); },
  };
}

// Is there a game in progress for this id? (Arcade menu uses this without loading the game.)
// Saves in IndexedDB (saves.js) leave an index in localStorage; older ones are the localStorage save itself.
export function hasSave(id) {
  const idx = read(`${ROOT}${id}.save.idb`), ls = read(`${ROOT}${id}.save`);
  if (idx && !idx.cleared) return true;
  return !!ls && !(idx?.cleared && (ls.at || 0) <= (idx.at || 0));
}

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
      if (!isReadOnly(id)) write(key, list);
      return { rank: list.indexOf(entry), best };
    },
    reset() { list = []; if (!isReadOnly(id)) write(key, list); },
  };
}

export function bestScore(id) {
  const list = read(`${ROOT}${id}.scores`, null);
  if (Array.isArray(list)) return list[0]?.score ?? 0;
  return read(`${ROOT}${id}.best`, 0) || 0;
}

// Arcade-wide settings (sound on/off, ...).
const SETTINGS = `${ROOT}settings`;
const DEFAULTS = { sound: true, music: true, lefty: false, buttons: {}, stats: false, statsGen: 0, eco: 'off', ecoGen: 0, favorites: [] };   // buttons: input.remap
// onSettingsChange(fn) hears every change (kit/online.js keeps the account's copy up to date).
const settingsListeners = new Set();
export const settings = {
  get(name) { return { ...DEFAULTS, ...read(SETTINGS, {}) }[name]; },
  set(name, value) {
    write(SETTINGS, { ...DEFAULTS, ...read(SETTINGS, {}), [name]: value });
    for (const fn of settingsListeners) { try { fn(name, value); } catch { /* a listener's problem */ } }
  },
  all() { return { ...DEFAULTS, ...read(SETTINGS, {}) }; },
  // Put back a whole settings object (an account's preferences on another phone).
  replace(obj) { if (obj && typeof obj === 'object') write(SETTINGS, { ...DEFAULTS, ...obj }); },
};
export function onSettingsChange(fn) { settingsListeners.add(fn); return () => settingsListeners.delete(fn); }
