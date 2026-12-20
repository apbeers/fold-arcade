// k.db: a game's bulk storage, for data too big for localStorage (a voxel world's
// edited chunks, recordings). IndexedDB underneath, so values can be anything
// structured-clonable: typed arrays, objects, strings. Every call returns a promise.
//
//   await k.db.set('chunk:3,4', { blocks })     await k.db.get('chunk:3,4')
//   await k.db.keys('chunk:')                    await k.db.del(key)    await k.db.clear()
//
// One database for the arcade ("fold-arcade"), keys "<game id>:<key>". Settings →
// clearing a game clears its keys too (clearGameDB). Unavailable (private mode, Node):
// k.db is null, so check before using it.

import { storageFailed, storageOk, isReadOnly } from './health.js';

const NAME = 'fold-arcade';
const STORE = 'kv';
let opening = null;

// The connection is opened once and kept. iOS can close it under the page (after the app was in the
// background, or restored from the back-forward cache): then the next call opens a fresh one, so
// k.db never stays broken for the rest of the session.
function open() {
  opening ||= new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => {
      const db = req.result;
      const drop = () => { if (opening === mine) opening = null; };
      db.onclose = drop;
      db.onversionchange = () => { drop(); try { db.close(); } catch { /* gone */ } };
      resolve(db);
    };
    req.onerror = () => { if (opening === mine) opening = null; reject(req.error); };
  });
  const mine = opening;
  return opening;
}

// A read that never answers (iOS can leave a connection hanging after the app was in the background, so a
// world never opens and nothing says why): get(key, { timeout: ms }) gives up on it after that long, tries
// once more on a fresh connection, and if that hangs too fails with name 'StorageTimeout', so the game can
// say so. Only for reads a player is waiting on: writes are never timed out (a slow one must still land).
function once(db, mode, fn, wait = 0) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);      // throws (InvalidStateError) if the connection closed
    const req = fn(tx.objectStore(STORE));
    let timer = 0;
    const end = (f, v) => { clearTimeout(timer); f(v); };
    tx.oncomplete = () => end(resolve, req?.result);
    tx.onerror = () => end(reject, tx.error);
    tx.onabort = () => end(reject, tx.error || hung());
    if (wait) timer = setTimeout(() => {
      try { tx.abort(); } catch { return; }       // already finishing: its own answer is on the way
      reject(hung());
    }, wait);
  });
}
function hung() { const e = new Error('The phone’s storage isn’t answering'); e.name = 'StorageTimeout'; return e; }
// A connection that never opens is given up on the same way.
function opened(wait) {
  if (!wait) return open();
  const p = open();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { if (opening === p) opening = null; reject(hung()); }, wait);
    p.then((db) => { clearTimeout(timer); resolve(db); }, (e) => { clearTimeout(timer); reject(e); });
  });
}

async function run(mode, fn, wait = 0) {
  let db;
  try {
    db = await opened(wait);
    return await once(db, mode, fn, wait);
  } catch (e) {
    // a lost connection ("Connection to Indexed Database server lost", InvalidStateError) or one that
    // stopped answering: open a fresh one and try once more
    if (!/InvalidState|UnknownError|lost|closing|closed|StorageTimeout/i.test(`${e?.name} ${e?.message}`)) throw e;
    // (a stuck one is left as it is, for any write still on it; the next calls use the fresh one)
    if (db && opening) { const was = await opening.catch(() => null); if (was === db) opening = null; }
    return once(await opened(wait), mode, fn, wait);
  }
}

const range = (prefix) => IDBKeyRange.bound(prefix, prefix + '\uffff');

// Writes still on their way (idle() waits for them: a tab handing the game to another window, locks.js).
let inFlight = 0, idleWaiters = [];
function tracked(game, key, p) {
  inFlight++;
  const end = () => { if (--inFlight === 0) { const w = idleWaiters; idleWaiters = []; w.forEach((f) => f()); } };
  return p.then((v) => { end(); storageOk(game, key); return v; }, (e) => { end(); storageFailed(game, key, e); throw e; });
}
export const idle = () => (inFlight ? new Promise((r) => idleWaiters.push(r)) : Promise.resolve());

// Every failed write is reported (health.js: a notice, and a note for Copy report) and still rejects, so the
// game keeps the data and tries again. While another tab or window is the one writing this game (locks.js),
// writes are skipped and resolve.
export function makeDB(id) {
  if (typeof indexedDB === 'undefined') return null;
  const p = `${id}:`;
  return {
    get: (key, o) => run('readonly', (s) => s.get(p + key), o?.timeout || 0),
    set: (key, value) => (isReadOnly(id) ? Promise.resolve() : tracked(id, key, run('readwrite', (s) => s.put(value, p + key)))),
    del: (key) => (isReadOnly(id) ? Promise.resolve() : tracked(id, key, run('readwrite', (s) => s.delete(p + key)))),
    keys: async (prefix = '') => (await run('readonly', (s) => s.getAllKeys(range(p + prefix)))).map((k) => k.slice(p.length)),
    clear: () => clearGameDB(id),
  };
}

// The kit's own records for a game, outside the game's keys (saves.js): "@save/<id>/…" (the save slot) and
// "@store/<id>/…" (big k.store values). Not reported here: saves.js reports and retries itself.
export const kitDB = {
  ok: () => typeof indexedDB !== 'undefined',
  get: (key, timeout = 0) => run('readonly', (s) => s.get(key), timeout),
  put: (key, value) => run('readwrite', (s) => s.put(value, key)),
  del: (key) => run('readwrite', (s) => s.delete(key)),
  delPrefix: (prefix) => run('readwrite', (s) => s.delete(range(prefix))),
  keys: (prefix) => run('readonly', (s) => s.getAllKeys(range(prefix))),
  count: (prefix) => run('readonly', (s) => s.count(prefix ? range(prefix) : undefined)),
  // up to n records after the key `after` (null: from the start), for going through a big world a batch at a time
  page: async (prefix, after, n) => {
    const r = after == null ? (prefix ? range(prefix) : undefined) : IDBKeyRange.bound(after, prefix + '\uffff', true);
    // keys and values in one transaction, so they always match
    const [keys, values] = await run('readonly', (s) => { const a = s.getAllKeys(r, n), b = s.getAll(r, n); return { get result() { return [a.result, b.result]; } }; });
    return keys.map((k, i) => [k, values[i]]);
  },
  putMany: (entries) => run('readwrite', (s) => { let last; for (const [k, v] of entries) last = s.put(v, k); return last; }),
  // roughly how many bytes are kept under a prefix, read a batch at a time
  bytes: async (prefix) => {
    let n = 0, after = null;
    for (;;) {
      const rows = await kitDB.page(prefix, after, 64);
      if (!rows.length) return n;
      for (const [k, v] of rows) { n += k.length + sizeOf(v); after = k; }
    }
  },
  entries: async (prefix, timeout = 0) => {
    const [keys, values] = await run('readonly', (s) => { const a = s.getAllKeys(range(prefix)), b = s.getAll(range(prefix)); return { get result() { return [a.result, b.result]; } }; }, timeout);
    return keys.map((k, i) => [k, values[i]]);
  },
};

export function clearGameDB(id) {
  if (typeof indexedDB === 'undefined') return Promise.resolve();
  return run('readwrite', (s) => { s.delete(range(`@save/${id}/`)); s.delete(range(`@store/${id}/`)); return s.delete(range(`${id}:`)); }).catch(() => {});
}

export function clearAllDB() {
  if (typeof indexedDB === 'undefined') return Promise.resolve();
  return run('readwrite', (s) => s.clear()).catch(() => {});
}

// How many keys a game has (Settings shows whether there is anything to clear).
export function countGameDB(id) {
  if (typeof indexedDB === 'undefined') return Promise.resolve(0);
  return run('readonly', (s) => s.count(range(`${id}:`))).then(async (n) => n + await run('readonly', (s) => s.count(range(`@save/${id}/`)))).catch(() => 0);
}

// Every key and value (Settings → back up), and putting them back (restore).
export async function dumpDB() {
  if (typeof indexedDB === 'undefined') return [];
  const keys = await run('readonly', (s) => s.getAllKeys());
  const values = await run('readonly', (s) => s.getAll());
  return keys.map((k, i) => [k, values[i]]);
}
export async function putDB(entries) {
  if (typeof indexedDB === 'undefined' || !entries.length) return;
  await run('readwrite', (s) => { let last; for (const [k, v] of entries) last = s.put(v, k); return last; });
}

// Roughly how many bytes a game keeps in IndexedDB (Settings → storage per game), a batch at a time.
export function sizeOf(v) {
  if (v == null) return 0;
  if (ArrayBuffer.isView(v)) return v.byteLength;
  if (v instanceof ArrayBuffer) return v.byteLength;
  if (typeof v === 'string') return v.length;
  if (typeof v !== 'object') return 8;
  let n = 0;
  for (const [k, x] of Object.entries(v)) n += k.length + sizeOf(x);
  return n;
}
export async function gameDBBytes(id) {
  if (typeof indexedDB === 'undefined') return 0;
  try {
    let n = 0;
    for (const p of [`${id}:`, `@save/${id}/`, `@store/${id}/`]) n += await kitDB.bytes(p);
    return n;
  } catch { return 0; }
}
