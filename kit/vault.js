// The vault: the one place where everything the arcade keeps is stored, on the phone and (with
// vault-cloud.js) online. Every save, setting, score, stat, world and device-only setting of every game and
// of the arcade itself goes through here; no other file touches localStorage, sessionStorage or IndexedDB.
//
// Naming: every record is `<space>/<store>/<key>`. space: a game id, or `platform` (the arcade's own).
// store: what kind of data (below). key: the game's or the kit's own name for one piece.
//   settings, store, scores, stats   small, synchronous (localStorage), synced to the cloud
//   device                           small, synchronous, NEVER synced: only what is about this device itself
//                                    (its sign-in token, its log). A player's choice goes in settings (prefs.js)
//   save, db, world.<id>             big, asynchronous (IndexedDB), synced; world.<id> is a world's own store
//                                    (synced to that world's shared store on the server, piece key = key)
//   keep                             big, NEVER synced (copies kept aside on this phone)
//   archive.<id>                     big, synced: a game's saves taken out of use by Clear or Erase all (archive.js), or a
//                                    day's snapshot (days.js, archive.day<date>…); its keys
//                                    are '<store>/<key>' of what it holds, and 'entry' (when, how many). A world that was
//                                    deleted or left stays where it is; its sync state says `archived` (vault-cloud.js)
// The cloud store of a record is `<space>` (piece key `<store>/<key>`), or the world's store for world.<id>.
//
// Records: { v: value, at: ms written here, sv: the kit's format version of this kind of record (versions.js;
// none = 1), cm: the commit of the code that wrote it (versions.js; none = unknown), r: cloud revision, d: 1 not yet uploaded, x: 1 deleted (a tombstone, until the delete is uploaded),
// o: 1 from before this phone signed in as its player (vault-cloud.js) }. Big records are written through one queue, many at a time in
// one transaction; a read answers from the queue first, so nothing a game reads waits behind its own writes.
// A connection that stops answering (iOS after the app was in the background) is torn down and opened again:
// its transactions are aborted and their writes queued again, never lost. Without localStorage or IndexedDB
// (Node, some private modes) the same records live in memory.
// Writes still waiting when the page goes are put aside in localStorage, which is written at once (tuck), and the
// next page writes them first, unless the database has something newer by then.
//
//   import { vault } from './vault.js'
//   vault.get(space, store, key, fallback)  set / del / keys(space, store)       small stores, synchronous
//   await vault.read(space, store, key, { timeout })  write / remove / list / entries   big stores
//   vault.status() / onStatus(fn)   { local: { savedAt, ok, error, working }, cloud: { state, syncedAt, ... } }
//   vault.leave()                   the page is going: put what isn't written yet aside, close the storage (leaving.js)
//   vault.stay()                    it didn't go after all: open it again
//   vault.tuck() / rest()           only put it aside / close the storage while nothing needs it (in the background)
//   await vault.look()              asks the storage a few plain things: which of them answer (the debug log)
//   vault.onHeard(fn)               the phone's storage answered something: it's alive (opening.js)
//   vault.onChange(fn)              a record changed by the cloud (or another tab): { space, store, key }
//   createVault({ local, idb })     another vault (tests: two "phones" in one process)

import { storageFailed, storageOk, isReadOnly } from './health.js';
import { recordVersion, codeCommit, setCommit, stamped } from './versions.js';

export const PLATFORM = 'platform';
const SMALL = new Set(['settings', 'store', 'scores', 'stats', 'device']);
export const isSmall = (store) => SMALL.has(store);
export const isDeviceOnly = (store) => store === 'device' || store === 'keep';
export const isWorldStore = (store) => store.startsWith('world.');
export const isDayStore = (store) => store.startsWith('archive.day');      // (a daily snapshot, days.js)
export const isArchiveStore = (store) => store.startsWith('archive.') && !isDayStore(store);
export const nameOf = (space, store, key) => `${space}/${store}/${key}`;
const SPACE_RE = /^[a-z0-9][a-z0-9-]{0,39}$/, STORE_RE = /^(settings|store|scores|stats|device|save|db|keep|archive\.[a-z0-9]{1,24}|world\.[A-Za-z0-9_-]{1,64})$/;
export const isStoreName = (store) => STORE_RE.test(store);
function checkName(space, store, key) {
  if (!SPACE_RE.test(space) || !STORE_RE.test(store) || typeof key !== 'string' || !key) throw new TypeError(`not a storage name: ${space}/${store}/${key}`);
}
export function splitName(name) {
  const a = name.indexOf('/'), b = name.indexOf('/', a + 1);
  return { space: name.slice(0, a), store: name.slice(a + 1, b), key: name.slice(b + 1) };
}
// Which cloud store a record belongs to ('g:<space>' or 'w:<space>/world.<id>'), or null (this phone only).
export const cloudOf = (space, store) => (isDeviceOnly(store) ? null : isWorldStore(store) ? `w:${space}/${store}` : `g:${space}`);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// A world id the server takes: UUIDs as they are; anything else (Cragmoor's older ids) as a UUID made from it,
// the same on every device.
export function worldUUID(space, id) {
  if (UUID_RE.test(id)) return id.toLowerCase();
  const h = (seed) => {
    let a = 0x811c9dc5 ^ seed;
    for (const ch of `${space}/${id}`) { a ^= ch.charCodeAt(0); a = Math.imul(a, 0x01000193) >>> 0; }
    a ^= a >>> 13; a = Math.imul(a, 0x5bd1e995) >>> 0; a ^= a >>> 15;
    return (a >>> 0).toString(16).padStart(8, '0');
  };
  const x = h(1) + h(2) + h(3) + h(4);
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-5${x.slice(13, 16)}-${'89ab'[parseInt(x[16], 16) & 3]}${x.slice(17, 20)}-${x.slice(20, 32)}`;
}

// ---------------------------------------------------------------- values for JSON (cloud, backups)
// Typed arrays and ArrayBuffers become { $ta, d: base64 } and back.
const b64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0));
export function encode(v) {
  if (ArrayBuffer.isView(v)) return { $ta: v.constructor.name, d: b64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) };
  if (v instanceof ArrayBuffer) return { $ta: 'ArrayBuffer', d: b64(new Uint8Array(v)) };
  if (Array.isArray(v)) return v.map(encode);
  if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[k] = encode(v[k]); return o; }
  return v;
}
export function decode(v) {
  if (Array.isArray(v)) return v.map(decode);
  if (v && typeof v === 'object') {
    if (typeof v.$ta === 'string' && typeof v.d === 'string') {
      const bytes = unb64(v.d);
      if (v.$ta === 'ArrayBuffer') return bytes.buffer;
      const T = globalThis[v.$ta];
      return typeof T === 'function' && T.BYTES_PER_ELEMENT ? new T(bytes.buffer, 0, bytes.byteLength / T.BYTES_PER_ELEMENT) : bytes;
    }
    const o = {}; for (const k of Object.keys(v)) o[k] = decode(v[k]); return o;
  }
  return v;
}
export function sizeOf(v) {
  if (v == null) return 0;
  if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer) return v.byteLength;
  if (typeof v === 'string') return v.length;
  if (typeof v !== 'object') return 8;
  let n = 0;
  for (const k of Object.keys(v)) n += k.length + sizeOf(v[k]);
  return n;
}
const clone = (v) => (typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v)));

// ---------------------------------------------------------------- local backends
// A localStorage stand-in (Node, storage blocked).
export function memoryLocal() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); },
    key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; }, clear: () => m.clear(),
  };
}
function browserLocal() {
  try { const ls = globalThis.localStorage; ls.setItem('fa:probe', '1'); ls.removeItem('fa:probe'); return ls; } catch { return null; }
}
function browserSession() {
  try { const ss = globalThis.sessionStorage; ss.setItem('fa:probe', '1'); ss.removeItem('fa:probe'); return ss; } catch { return null; }
}

const hung = () => Object.assign(new Error('The phone’s storage isn’t answering'), { name: 'StorageTimeout' });
const aborted = () => Object.assign(new Error('aborted'), { name: 'AbortError' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// One record into a store, inside a write: a record marked $keepRev takes the cloud revision the record it
// replaces had (so a write never waits on a read first), and a tombstone of a record never uploaded is
// simply a delete.
const plainRec = ({ $keepRev, $ifNewer, $drop, ...r }) => r;
function putOne(s, k, rec, getOld, fail = (e) => { throw e; }) {
  if (rec == null) { s.delete(k); return; }
  if (!rec.$keepRev && !rec.$ifNewer) { s.put(rec, k); return; }
  getOld((old) => {
    try {
      if (rec.$ifNewer && old?.at >= rec.at) return;
      if (rec.$drop) { s.delete(k); return; }
      const r = plainRec(rec);
      if (r.r == null && old?.r) r.r = old.r;
      if (r.x && !r.r) s.delete(k); else s.put(r, k);
    } catch (e) { fail(e); }   // a write refused inside a callback: fail the whole batch with its own error
  });
}

// IndexedDB, with the fixes for phones: one connection, opened after Safari's IndexedDB has woken up
// (indexedDB.databases() answering: Safari can leave the first open hanging otherwise), every transaction
// tracked so a stuck connection can be torn down (its transactions given up on, so nothing waits behind them).
// Nothing asked of it waits for ever: an open that hangs is tried again beside the first, and while a
// transaction is out, the connection is asked something tiny every few seconds. If that is answered the work is
// only slow (a big world on an old phone) and goes on; if not, the connection is dead, and whoever waits is
// told at once. Seconds are counted in ticks, so a phone asleep in between isn't taken for storage that's stuck.
const OPEN_AGAIN = 3, OPEN_LIMIT = 10, QUIET = 2;
function idbBackend(factory, dbName) {
  let conn = null;
  const live = new Set();          // { t, fail }: transactions not finished
  let generation = 0;              // bumped by reset(): work on an older connection is retried
  let heard = () => {};            // told each time the database answers (createVault)
  let closed = false;              // the page is going: nothing is opened any more, unless it stays after all
  let waiting = [];
  let quiet = 0, patience = QUIET, asking = false, pulse = 0;
  const answered = () => { quiet = 0; heard(); };
  function watch() {
    pulse ||= setInterval(() => {
      if (!live.size) { clearInterval(pulse); pulse = 0; quiet = 0; return; }
      if (++quiet >= patience * 2) { patience = Math.min(30, patience * 1.5); reset(); return; }     // (a slow phone: more patient next time)
      if (quiet >= patience && !asking) probe();
    }, 1000);
    quiet = live.size > 1 ? quiet : 0;
  }
  async function probe() {
    const gen = generation;
    asking = true;
    try {
      const db = await conn;
      // (none of our transactions has had its turn: ask for `pieces` itself, which another page's unfinished write
      // holds up. Once one has, it's ours that takes long, and any answer will do.)
      const s = [...live].some((j) => j.began) ? 'meta' : 'pieces';
      const q = db.transaction(s, 'readonly').objectStore(s).count('?');
      q.onsuccess = () => { asking = false; if (gen === generation) answered(); };
      q.onerror = () => { asking = false; };
    } catch { asking = false; }
  }
  async function wake() {
    if (typeof factory.databases !== 'function') return;
    let timer;
    await Promise.race([
      new Promise((resolve) => { const poke = () => factory.databases().then(resolve, resolve); timer = setInterval(poke, 100); poke(); }),
      sleep(1500),
    ]).finally(() => clearInterval(timer));
  }
  function openOnce(mine) {
    return new Promise((resolve, reject) => {
      const req = factory.open(dbName, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('pieces')) db.createObjectStore('pieces').createIndex('dirty', 'c');
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
      };
      req.onblocked = () => { /* an older page holds it: keep waiting */ };
      req.onsuccess = () => {
        const db = req.result;
        if (mine.db || mine.over) { db.close(); return; }       // (another try was quicker, or nobody waits any more)
        mine.db = db;
        db.onversionchange = () => { try { db.close(); } catch { /* gone */ } if (conn === mine.p) conn = null; };
        db.onclose = () => { if (conn === mine.p) conn = null; };
        resolve(db);
      };
      req.onerror = () => reject(req.error);
    });
  }
  function open() {
    if (closed) return new Promise((r) => { waiting.push(r); }).then(open);
    if (conn) return conn;
    const mine = { p: null, db: null, over: false };
    mine.p = conn = wake().then(() => new Promise((resolve, reject) => {
      let secs = 0;
      const stop = () => { clearInterval(t); mine.over = true; };
      const once = () => openOnce(mine).then((db) => { stop(); resolve(db); }, (e) => { stop(); reject(e); });
      const t = setInterval(() => {
        if (++secs >= OPEN_LIMIT) { stop(); reject(hung()); } else if (secs % OPEN_AGAIN === 0) once();
      }, 1000);
      once();
    }));
    conn.catch(() => { if (conn === mine.p) conn = null; });
    return conn;
  }
  // One transaction: body(stores) runs inside it and returns a getter or a request; resolves with its result
  // when the transaction completes.
  async function tx(names, mode, body) {
    const c = open(), db = await c;
    return new Promise((resolve, reject) => {
      let t;
      try { t = db.transaction(names, mode); } catch (e) { if (conn === c) conn = null; reject(e); return; }
      const job = { t, fail: reject };
      live.add(job); watch();
      let out, why = null;
      const over = () => { if (live.delete(job)) answered(); };       // (not: given up on by reset)
      const fail = (e) => { why ||= e; try { t.abort(); } catch { /* done */ } };
      try { t.objectStore([].concat(names)[0]).count('?').onsuccess = () => { job.began = true; }; } catch { /* the body says why */ }
      try { out = body(...[].concat(names).map((n) => t.objectStore(n)), fail); } catch (e) { live.delete(job); try { t.abort(); } catch { /* done */ } reject(e); return; }
      t.oncomplete = () => { over(); resolve(typeof out === 'function' ? out() : out?.result); };
      t.onerror = () => { over(); reject(why || t.error); };
      t.onabort = () => { over(); reject(why || t.error || aborted()); };
    });
  }
  // Tear down a connection that stopped answering: abort what's on it (telling whoever waits: a dead connection
  // doesn't), close it; the next call opens anew.
  function reset() {
    generation++;
    quiet = 0; asking = false;
    const jobs = [...live];
    live.clear();
    for (const { t, fail } of jobs) { try { t.abort(); } catch { /* finished */ } fail(aborted()); }
    const was = conn;
    conn = null;
    was?.then((db) => { try { db.close(); } catch { /* gone */ } }, () => {});
  }
  function close() { closed = true; const n = live.size; reset(); return n; }
  function stay() { closed = false; for (const r of waiting.splice(0)) r(); }
  // Close the connection if nothing is using it: the next call opens it again.
  function rest() {
    if (live.size || !conn) return !conn;
    const was = conn;
    conn = null;
    was.then((db) => { try { db.close(); } catch { /* gone */ } }, () => {});
    return true;
  }
  // Which of a few plain questions the storage answers, on a connection of its own ('open yes, meta yes, pieces no')
  async function look(ms = 1500) {
    const out = [];
    const ask = (what, p) => Promise.race([p.then((v) => { out.push(`${what} yes`); return v; }, (e) => { out.push(`${what} ${e?.name || 'error'}`); }), sleep(ms).then(() => null)]).then((v) => { if (!out.some((o) => o.startsWith(what))) out.push(`${what} no`); return v; });
    if (typeof factory.databases === 'function') await ask('list', factory.databases());
    const mine = { p: null, db: null, over: false };
    const db = await ask('open', openOnce(mine));
    if (!db) mine.over = true;
    else {
      const count = (s) => new Promise((res, rej) => { const q = db.transaction(s, 'readonly').objectStore(s).count('?'); q.onsuccess = () => res(1); q.onerror = () => rej(q.error); });
      await ask('meta', count('meta')); await ask('pieces', count('pieces'));
      db.close();
    }
    return out.join(', ');
  }
  const range = (p) => IDBKeyRange.bound(p, p + '\uffff');
  return {
    kind: 'indexeddb',
    get gen() { return generation; },
    set heard(fn) { heard = fn; },
    reset, close, stay, rest, look,
    get: (name) => tx('pieces', 'readonly', (s) => s.get(name)),
    put: (entries) => tx('pieces', 'readwrite', (s, fail) => { for (const [k, rec] of entries) putOne(s, k, rec, (cb) => { const q = s.get(k); q.onsuccess = () => cb(q.result); }, fail); }),
    keys: (prefix) => tx('pieces', 'readonly', (s) => s.getAllKeys(range(prefix))),
    entries: (prefix) => tx('pieces', 'readonly', (s) => { const a = s.getAllKeys(range(prefix)), b = s.getAll(range(prefix)); return () => a.result.map((k, i) => [k, b.result[i]]); }),
    delPrefix: (prefix) => tx('pieces', 'readwrite', (s) => s.delete(range(prefix))),
    dirty: (cid) => tx('pieces', 'readonly', (s) => { const ix = s.index('dirty'), a = ix.getAllKeys(cid), b = ix.getAll(cid); return () => a.result.map((k, i) => [k, b.result[i]]); }),
    dirtyStores: () => tx('pieces', 'readonly', (s) => {
      const out = [], req = s.index('dirty').openKeyCursor(null, 'nextunique');
      req.onsuccess = () => { const c = req.result; if (c) { out.push(c.key); c.continue(); } };
      return () => out;
    }),
    metaGet: (k) => tx('meta', 'readonly', (s) => s.get(k)),
    metaPut: (k, v) => tx('meta', 'readwrite', (s) => (v == null ? s.delete(k) : s.put(v, k))),
    metaAll: () => tx('meta', 'readonly', (s) => { const a = s.getAllKeys(), b = s.getAll(); return () => a.result.map((k, i) => [k, b.result[i]]); }),
    clear: () => tx(['pieces', 'meta'], 'readwrite', (p, m) => { p.clear(); m.clear(); }),
  };
}

// The same, in memory (Node, no IndexedDB). Answers asynchronously, values copied, like IndexedDB.
export function memoryBig() {
  const m = new Map(), meta = new Map();
  const later = (fn) => new Promise((r) => setTimeout(() => r(fn()), 0));
  const inRange = (k, p) => k.startsWith(p);
  return {
    kind: 'memory', gen: 0, reset() {}, close() {}, stay() {}, rest() {}, look: async () => 'memory', map: m,
    get: (name) => later(() => (m.has(name) ? clone(m.get(name)) : undefined)),
    put: (entries) => later(() => { const s = { put: (v, k) => m.set(k, clone(v)), delete: (k) => m.delete(k) }; for (const [k, rec] of entries) putOne(s, k, rec, (cb) => cb(m.get(k))); }),
    keys: (p) => later(() => [...m.keys()].filter((k) => inRange(k, p)).sort()),
    entries: (p) => later(() => [...m].filter(([k]) => inRange(k, p)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, clone(v)])),
    delPrefix: (p) => later(() => { for (const k of [...m.keys()]) if (inRange(k, p)) m.delete(k); }),
    dirty: (cid) => later(() => [...m].filter(([, r]) => r.c === cid).map(([k, v]) => [k, clone(v)])),
    dirtyStores: () => later(() => [...new Set([...m.values()].filter((r) => r.c).map((r) => r.c))].sort()),
    metaGet: (k) => later(() => (meta.has(k) ? clone(meta.get(k)) : undefined)),
    metaPut: (k, v) => later(() => { if (v == null) meta.delete(k); else meta.set(k, clone(v)); }),
    metaAll: () => later(() => [...meta].map(([k, v]) => [k, clone(v)])),
    clear: () => later(() => { m.clear(); meta.clear(); }),
  };
}

// ---------------------------------------------------------------- the vault
export function createVault(opts = {}) {
  const P = 'fa:';
  const ls = opts.local !== undefined ? opts.local || memoryLocal() : browserLocal() || memoryLocal();
  const ss = opts.session !== undefined ? opts.session || memoryLocal() : browserSession() || memoryLocal();
  const idbFactory = opts.idb !== undefined ? opts.idb : (typeof indexedDB !== 'undefined' ? indexedDB : null);
  let big = idbFactory ? idbBackend(idbFactory, opts.dbName || 'fold-arcade-vault') : memoryBig();
  const report = opts.report !== false;
  const heardFns = new Set();
  const listen = () => { big.heard = () => { for (const fn of heardFns) fn(); }; };
  listen();
  const now = opts.now || (() => Date.now());

  // ---------------------------------------------------------------- status and listeners
  const st = {
    local: { savedAt: 0, ok: true, error: null, working: false, backend: big.kind },
    cloud: { state: 'off', syncedAt: 0, pending: 0, error: null, player: null },
  };
  const statusFns = new Set(), changeFns = new Set(), dirtyFns = new Set(), fullFns = new Set();
  let statusTimer = 0;
  function emitStatus() {
    if (statusTimer) return;
    statusTimer = setTimeout(() => {
      statusTimer = 0;
      const s = status();
      for (const fn of statusFns) { try { fn(s); } catch { /* theirs */ } }
    }, 0);
  }
  function status() { return { local: { ...st.local }, cloud: { ...st.cloud } }; }
  let savedWrite = 0;
  function saved() {
    st.local.savedAt = now();
    if (!st.local.ok) { st.local.ok = true; st.local.error = null; }
    if (st.local.savedAt - savedWrite > 2000) { savedWrite = st.local.savedAt; rawSet('platform/device/vault.saved', { v: st.local.savedAt, at: st.local.savedAt }); }
    emitStatus();
  }
  function failed(space, name, e) {
    st.local.ok = false; st.local.error = String(e?.message || e?.name || e);
    if (report) storageFailed(space, name, e);
    emitStatus();
  }
  const ok = (space, name) => { if (report) storageOk(space, name); };
  const emitChange = (c) => { for (const fn of changeFns) { try { fn(c); } catch (e) { console.warn('vault listener', e); } } };
  const emitDirty = (cid) => { for (const fn of dirtyFns) { try { fn(cid); } catch { /* theirs */ } } };

  // ---------------------------------------------------------------- small stores (localStorage)
  const smallPending = new Map();            // name -> text (or null: remove) a write that failed, retried
  let smallTimer = 0, smallWait = 2000;
  function rawGet(name) {
    if (smallPending.has(name)) { const t = smallPending.get(name); return t == null ? null : JSON.parse(t); }
    try { const t = ls.getItem(P + name); return t == null ? null : JSON.parse(t); } catch { return null; }
  }
  function rawWrite(name, text) {
    try {
      if (text == null) ls.removeItem(P + name); else ls.setItem(P + name, text);
      if (smallPending.delete(name)) ok(splitName(name).space, name);
      return true;
    } catch (e) {
      smallPending.set(name, text);
      failed(splitName(name).space, name, e);
      if (!smallTimer) smallTimer = setTimeout(retrySmall, smallWait);
      return false;
    }
  }
  const rawSet = (name, rec) => rawWrite(name, rec == null ? null : JSON.stringify(rec));
  function retrySmall() {
    smallTimer = 0;
    for (const [name, text] of [...smallPending]) {
      try { if (text == null) ls.removeItem(P + name); else ls.setItem(P + name, text); smallPending.delete(name); ok(splitName(name).space, name); } catch { /* still can't */ }
    }
    if (smallPending.size) { smallWait = Math.min(60e3, smallWait * 2); smallTimer = setTimeout(retrySmall, smallWait); } else { smallWait = 2000; saved(); }
  }
  function smallNames(prefix) {
    const out = new Set();
    try { for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (k && k.startsWith(P + prefix)) out.add(k.slice(P.length)); } } catch { /* blocked */ }
    for (const k of smallPending.keys()) if (k.startsWith(prefix)) out.add(k);
    return [...out].sort();
  }

  function get(space, store, key, fallback = null) {
    checkName(space, store, key);
    if (!isSmall(store)) throw new TypeError(`${store} is a big store: use vault.read`);
    const r = rawGet(nameOf(space, store, key));
    return r && !r.x && r.v !== undefined ? r.v : fallback;
  }
  function set(space, store, key, value) {
    checkName(space, store, key);
    if (!isSmall(store)) throw new TypeError(`${store} is a big store: use vault.write`);
    if (space !== PLATFORM && isReadOnly(space) && store !== 'device') return false;
    let json;
    try { json = JSON.stringify(value); } catch (e) { console.warn('not saved: not plain data', space, store, key, e); return false; }
    if (json === undefined) return false;
    const name = nameOf(space, store, key), cid = cloudOf(space, store), old = cid ? rawGet(name) : null;
    const tail = cid ? `${old?.r ? `,"r":${old.r}` : ''},"d":1` : '';
    const cm = stamped(store, key) ? `,"cm":"${codeCommit()}"` : '';
    const good = rawWrite(name, `{"v":${json},"at":${now()},"sv":${recordVersion(store)}${cm}${tail}}`);
    if (good) saved();
    if (cid) emitDirty(cid);
    return good;
  }
  function del(space, store, key) {
    checkName(space, store, key);
    if (space !== PLATFORM && isReadOnly(space) && store !== 'device') return;
    const name = nameOf(space, store, key), cid = cloudOf(space, store), old = rawGet(name);
    if (!old) return;
    if (cid && old.r) { rawSet(name, { x: 1, at: now(), r: old.r, d: 1 }); emitDirty(cid); } else rawSet(name, null);
    saved();
  }
  const keys = (space, store) => smallNames(`${space}/${store}/`).filter((n) => { const r = rawGet(n); return r && !r.x; }).map((n) => splitName(n).key);

  // ---------------------------------------------------------------- big stores (IndexedDB), one write queue
  const queue = new Map();         // name -> { rec (null: delete), waiters: [[resolve, reject]] }
  let inflight = new Map();        // the batch being written
  let pumping = null, bigFails = 0;
  const BATCH = 200, BATCH_BYTES = 8 << 20;
  function enqueue(name, rec) {
    return new Promise((resolve, reject) => {
      const q = queue.get(name);
      if (q) { q.rec = rec; q.waiters.push([resolve, reject]); } else queue.set(name, { rec, waiters: [[resolve, reject]] });
      if (left) { retuck ||= queueMicrotask(() => { retuck = null; tuck(); }) || true; return; }      // (the last of a save, as the page goes)
      pump();
    });
  }
  function pump() {
    if (pumping) return pumping;
    st.local.working = true; emitStatus();
    pumping = (async () => {
      while (queue.size) {
        const batch = new Map();
        let bytes = 0;
        for (const [name, q] of queue) {
          batch.set(name, q); queue.delete(name);
          bytes += name.length + sizeOf(q.rec?.v);
          if (batch.size >= BATCH || bytes >= BATCH_BYTES) break;
        }
        inflight = batch;
        try {
          await big.put([...batch].map(([name, q]) => [name, q.rec]));
          bigFails = 0;
          for (const [name, q] of batch) { ok(splitName(name).space, name); q.waiters.forEach(([res]) => res()); }
          saved();
        } catch (e) {
          // not lost: back in the queue unless newer writes replaced them, tried again with a growing wait
          for (const [name, q] of batch) {
            const newer = queue.get(name);
            if (newer) newer.waiters.unshift(...q.waiters); else queue.set(name, q);
          }
          inflight = new Map();
          bigFails++;
          if (/Quota/i.test(e?.name)) for (const fn of fullFns) { try { fn(); } catch { /* theirs */ } }      // (the write is tried again: there may be room by then)
          for (const [name, q] of batch) if (!q.rec?.$ifNewer) { failed(splitName(name).space, name, e); break; }      // (what a page before put aside waits quietly: it's still aside)
          if (bigFails === 1 || /InvalidState|lost|closing|closed|AbortError|UnknownError/i.test(`${e?.name} ${e?.message}`)) big.reset();
          // a write that keeps failing tells whoever is waiting on it (the game keeps its data and tries again)
          if (bigFails >= 3) for (const [name, q] of batch) { const w = queue.get(name); if (w) { w.waiters.forEach(([, rej]) => rej(e)); w.waiters = []; } }
          await sleep(Math.min(60e3, 1000 * 2 ** Math.min(bigFails, 6)));
        }
        inflight = new Map();
      }
      pumping = null;
      if (tucked) { tucked = false; rawSet(TUCK + me, null); }      // (all written after all)
      st.local.working = false; emitStatus();
      for (const fn of idleWaiters.splice(0)) fn();
    })();
    return pumping;
  }
  const idleWaiters = [];
  const idle = () => (pumping ? new Promise((r) => idleWaiters.push(r)) : Promise.resolve());

  // ---------------------------------------------------------------- the page is going
  // What isn't written yet, put aside in localStorage: that is written at once, where the database can't be waited
  // for. The smallest first (a save before its world's land), as much as fits. { waiting, kept, lost }
  const TUCK = 'platform/device/unfinished.', me = Math.random().toString(36).slice(2, 10), TUCK_MOST = 1.5e6;
  let left = false, tucked = false, retuck = null;
  function tuck() {
    const all = new Map([...inflight, ...queue]);
    if (!all.size) return { waiting: 0, kept: 0, lost: 0 };
    const rows = [...all].map(([name, q]) => JSON.stringify([name, encode(q.rec || { $drop: 1, x: 1, at: now() })])).sort((a, b) => a.length - b.length);
    for (let most = TUCK_MOST; most > 1000; most /= 2) {
      let n = 0, size = 0;
      while (n < rows.length && (size += rows[n].length) < most) n++;
      try { ls.setItem(P + TUCK + me, `{"v":[${rows.slice(0, n).join()}]}`); tucked = true; return { waiting: rows.length, kept: n, lost: rows.length - n }; } catch { /* no room for that much */ }
    }
    return { waiting: rows.length, kept: 0, lost: rows.length };
  }
  // What a page before put aside: written now, before anything is uploaded (hold)
  function untuck() {
    for (const n of smallNames(TUCK)) {
      const rows = rawGet(n)?.v;
      if (!Array.isArray(rows)) { rawSet(n, null); continue; }
      hold(Promise.all(rows.map(([name, rec]) => enqueue(name, { ...decode(rec), $ifNewer: 1 }))).then(() => rawSet(n, null), () => {}));
    }
  }
  function leave() {
    if (left) return null;
    left = true;
    const t = tuck();
    return { ...t, cut: big.close?.() || 0 };
  }
  function stay() { if (!left) return; left = false; big.stay?.(); if (queue.size) pump(); }
  function rest() { tuck(); idle().then(() => { if (typeof document === 'undefined' || document.hidden) big.rest?.(); }); }

  // Ask the database, patiently: a read that doesn't answer in `wait` ms tears the connection down and asks
  // a fresh one (twice), then fails with name 'StorageTimeout'. wait 0: no limit.
  async function ask(fn, wait = 0) {
    for (let attempt = 0; ; attempt++) {
      const gen = big.gen;
      try {
        if (!wait) return await fn();
        let timer;
        const r = await Promise.race([fn(), new Promise((_, rej) => { timer = setTimeout(() => rej(hung()), wait * (1 + attempt * 0.5)); })]).finally(() => clearTimeout(timer));
        return r;
      } catch (e) {
        const retry = /StorageTimeout|InvalidState|lost|closing|closed|AbortError|UnknownError/i.test(`${e?.name} ${e?.message}`);
        if (!retry || attempt >= 2) throw e;
        if (big.gen === gen) big.reset();          // (unless another call has just done it)
        if (e?.name === 'StorageTimeout') noteSlow();
      }
    }
  }
  let slowNoted = 0;
  function noteSlow() { if (now() - slowNoted > 60e3) { slowNoted = now(); st.local.working = true; emitStatus(); } }

  function pendingRec(name) {
    if (queue.has(name)) return { hit: true, rec: queue.get(name).rec };
    if (inflight.has(name)) return { hit: true, rec: inflight.get(name).rec };
    return { hit: false };
  }
  async function readRec(name, wait = 0) {
    const p = pendingRec(name);
    if (p.hit && !p.rec?.$ifNewer) return p.rec;
    const rec = await ask(() => big.get(name), wait);
    const again = pendingRec(name);       // written while we waited: that's newer
    const put = again.hit ? again.rec : p.rec;
    if (put?.$ifNewer) return rec?.at >= put.at ? rec : plainRec(put);      // (put aside by the page before: the newer of the two)
    return again.hit ? again.rec : rec || null;
  }
  async function read(space, store, key, o = {}) {
    checkName(space, store, key);
    if (isSmall(store)) return get(space, store, key, null);
    const name = nameOf(space, store, key), p = pendingRec(name);
    if (p.hit && !p.rec?.$ifNewer) return p.rec && !p.rec.x ? clone(p.rec.v) : null;
    const r = await readRec(name, o.timeout || 0);
    return r && !r.x ? r.v : null;
  }
  // A record for the queue, carrying the revision of the one it replaces (known now, or in the write).
  function queued(name, rec) {
    const p = pendingRec(name);
    if (p.hit && !p.rec?.$ifNewer) { if (p.rec?.r) rec.r = p.rec.r; else if (p.rec?.$keepRev) rec.$keepRev = 1; } else rec.$keepRev = 1;
    return rec;
  }
  function write(space, store, key, value) {
    checkName(space, store, key);
    if (isSmall(store)) return Promise.resolve(set(space, store, key, value));
    if (isReadOnly(space) && store !== 'keep') return Promise.resolve();
    const name = nameOf(space, store, key), cid = cloudOf(space, store);
    let v;
    try { v = clone(value); } catch (e) { return Promise.reject(e); }
    const sv = recordVersion(store), stamp = stamped(store, key) ? { sv, cm: codeCommit() } : { sv };
    if (!cid) return enqueue(name, { v, at: now(), ...stamp });
    const p = enqueue(name, queued(name, { v, at: now(), ...stamp, d: 1, c: cid }));
    emitDirty(cid);
    return p;
  }
  function remove(space, store, key) {
    checkName(space, store, key);
    if (isSmall(store)) { del(space, store, key); return Promise.resolve(); }
    if (isReadOnly(space)) return Promise.resolve();
    const name = nameOf(space, store, key), cid = cloudOf(space, store);
    if (!cid) return enqueue(name, null);
    const p = pendingRec(name);
    if (p.hit && !p.rec) return enqueue(name, null);
    const rec = queued(name, { x: 1, at: now(), d: 1, c: cid });
    if (!rec.r && !rec.$keepRev) return enqueue(name, null);      // never uploaded: nothing to delete there
    const done = enqueue(name, rec);
    emitDirty(cid);
    return done;
  }
  async function bigEntries(prefix, wait = 0) {
    const rows = new Map(await ask(() => big.entries(prefix), wait));
    for (const m of [inflight, queue]) for (const [name, q] of m) if (name.startsWith(prefix) && !(q.rec?.$ifNewer && rows.get(name)?.at >= q.rec.at)) { if (q.rec) rows.set(name, q.rec); else rows.delete(name); }
    return [...rows].filter(([, r]) => r && !r.x).sort(([a], [b]) => (a < b ? -1 : 1));
  }
  async function list(space, store, prefix = '') {
    if (isSmall(store)) return keys(space, store).filter((k) => k.startsWith(prefix));
    const base = `${space}/${store}/`;
    return (await bigEntries(base + prefix)).map(([n]) => n.slice(base.length));
  }
  async function entries(space, store, prefix = '', o = {}) {
    const base = `${space}/${store}/`;
    if (isSmall(store)) return keys(space, store).filter((k) => k.startsWith(prefix)).map((k) => [k, get(space, store, k)]);
    return (await bigEntries(base + prefix, o.timeout || 0)).map(([n, r]) => [n.slice(base.length), r.v]);
  }
  // Take a whole store (a world) off this phone. Only for a copy the server holds too (vault-cloud.js makeRoom):
  // deleting a world archives it (dropWorld there) and its data stays.
  async function dropStore(space, store) {
    const base = `${space}/${store}/`;
    if (isSmall(store)) { for (const n of smallNames(base)) rawSet(n, null); return; }
    for (const name of [...queue.keys()]) if (name.startsWith(base)) { const q = queue.get(name); queue.delete(name); q.waiters.forEach(([res]) => res()); }
    await idle();
    await ask(() => big.delPrefix(base));
  }

  // ---------------------------------------------------------------- whole spaces (Settings → Storage, backups)
  // Put a copy of something about to be replaced aside on this phone: keep 'sync.<store>/<key>.<time>', the
  // last few of each (3 of a save, 1 of a world's many pieces of land). Settings can put it back. False: not kept.
  async function keepCopy(space, store, key, value) {
    const pre = `sync.${store}/${key}.`, most = isWorldStore(store) && /^-?\d+,-?\d+$/.test(key) ? 1 : 3;
    try {
      await write(space, 'keep', `${pre}${Date.now()}`, value);
      for (const k of (await list(space, 'keep', pre)).sort().slice(0, -most)) await remove(space, 'keep', k);
      return true;
    } catch (e) { console.warn('vault: a copy couldn’t be kept', space, store, key, e); return false; }
  }
  async function bytes(space) {
    let n = 0;
    for (const name of smallNames(`${space}/`)) { try { n += name.length + (ls.getItem(P + name) || '').length; } catch { /* blocked */ } }
    try { for (const [name, rec] of await ask(() => big.entries(`${space}/`), 8000)) n += name.length + sizeOf(rec?.v); } catch { /* unknown */ }
    return n;
  }
  const spaces = () => [...new Set(smallNames('').map((n) => splitName(n).space))];
  // The stores a space has anything in (small and big).
  async function storesOf(space) {
    const out = new Set(smallNames(`${space}/`).map((n) => splitName(n).store));
    for (const n of await ask(() => big.keys(`${space}/`))) out.add(splitName(n).store);
    for (const m of [queue, inflight]) for (const [n, q] of m) if (q.rec && n.startsWith(`${space}/`)) out.add(splitName(n).store);
    return [...out].sort();
  }
  // Every record (backup), and putting them back (restore: uploaded again, as new changes).
  async function dump() {
    const small = smallNames('').filter((n) => !n.startsWith('platform/device/cloud') && !n.startsWith(TUCK)).map((n) => [n, rawGet(n)]).filter(([, r]) => r && !r.x);
    const bigRows = (await ask(() => big.entries(''))).filter(([n, r]) => r && !r.x && !n.includes('/keep/day.'));      // (not a device's own copies of its worlds: days.js)
    const archived = (await ask(() => big.metaAll())).filter(([, m]) => m?.archived).map(([cid, m]) => [cid, archivedMeta(m)]);
    return { small: small.map(([n, r]) => [n, r.v]), big: bigRows.map(([n, r]) => [n, encode(r.v)]), archived };
  }
  // What's remembered of an archived world, whoever is signed in.
  const archivedMeta = ({ uuid, name, role, owner, gone, archived }) => ({ uuid, name, role, owner, gone, archived });
  async function restore(d) {
    let n = 0;
    // a world this phone knows by another name (the backup is another device's, or Django's) is that world, not a second one
    const here = new Map((await ask(() => big.metaAll())).filter(([cid, m]) => m?.uuid && cid.startsWith('w:')).map(([cid, m]) => [m.uuid, cid]));
    const same = (cid) => { const x = splitName(cid.slice(2) + '/'), was = here.get(worldUUID(x.space, x.store.slice(6))); return was && ![...here.values()].includes(cid) && splitName(was.slice(2) + '/').space === x.space ? was : cid; };
    const asHere = (name) => { const x = splitName(name); return isWorldStore(x.store) ? `${same(cloudOf(x.space, x.store)).slice(2)}/${x.key}` : name; };
    d = { ...d, big: (d.big || []).map(([name, v]) => [asHere(name), v]), archived: (d.archived || []).map(([cid, m]) => [same(cid), m]) };
    // a world archived in the backup comes back archived (one in use here is left alone); one in use in it, in use
    const old = new Map(d.archived), worlds = new Set((d.big || []).map(([name]) => splitName(name)).filter((x) => isWorldStore(x.store)).map((x) => cloudOf(x.space, x.store)));
    const skip = new Set();
    for (const cid of worlds) {
      const now = await ask(() => big.metaGet(cid)), { space, store } = splitName(cid.slice(2) + '/');
      if (old.has(cid)) { if (now?.archived) continue; if ((await bigEntries(`${space}/${store}/`)).length) skip.add(cid); else await ask(() => big.metaPut(cid, old.get(cid))); }
      else if (now?.archived) { const { archived, deleted, gone, ...rest } = now; await ask(() => big.metaPut(cid, { ...rest, ...(gone || deleted ? { restore: true } : {}) })); }
    }
    for (const [name, v] of d.small || []) { const { space, store, key } = splitName(name); try { checkName(space, store, key); set(space, store, key, v); n++; } catch { /* not ours */ } }
    for (const [name, v] of d.big || []) { const { space, store, key } = splitName(name); try { checkName(space, store, key); if (skip.has(cloudOf(space, store))) continue; await write(space, store, key, decode(v)); n++; } catch { /* not ours */ } }
    await idle();
    return n;
  }
  function summary() {
    const out = {};
    let total = 0;
    for (const n of smallNames('')) {
      let t = '';
      try { t = ls.getItem(P + n) || ''; } catch { /* blocked */ }
      if (n.startsWith('platform/device/cloud')) { out[n] = '(hidden)'; continue; }
      total += n.length + t.length;
      out[n] = t.length > 80 ? `${t.length} chars` : t;
    }
    return { bytes: total, keys: out, backend: big.kind };
  }

  // ---------------------------------------------------------------- what the cloud sync needs (vault-cloud.js)
  // Pieces not yet uploaded for a cloud store: [{ name, store, key, rec }].
  async function dirtyOf(cid) {
    const out = [];
    if (cid.startsWith('g:')) {
      const space = cid.slice(2);
      for (const n of smallNames(`${space}/`)) {
        const { store, key } = splitName(n);
        if (!isSmall(store) || cloudOf(space, store) !== cid) continue;
        const rec = rawGet(n);
        if (rec?.d) out.push({ name: n, store, key, rec, small: true });
      }
    }
    const seen = new Set();
    for (const m of [queue, inflight]) for (const [name, q] of m) if (q.rec?.c === cid && !seen.has(name)) { seen.add(name); out.push({ name, ...splitName(name), rec: q.rec }); }
    for (const [name, rec] of await ask(() => big.dirty(cid))) if (!seen.has(name) && !pendingRec(name).hit) out.push({ name, ...splitName(name), rec });
    return out;
  }
  async function dirtyStores() {
    const out = new Set();
    for (const n of smallNames('')) { const { space, store } = splitName(n); if (isSmall(store) && !isDeviceOnly(store) && rawGet(n)?.d) out.add(`g:${space}`); }
    for (const m of [queue, inflight]) for (const q of m.values()) if (q.rec?.c) out.add(q.rec.c);
    for (const c of await ask(() => big.dirtyStores())) out.add(c);
    return [...out];
  }
  // The local record, as the sync sees it (tombstones included).
  async function recOf(name) { const { store } = splitName(name); return isSmall(store) ? rawGet(name) : readRec(name); }
  // Uploaded: clean (if nothing changed since `at`), with its revision.
  async function markPushed(name, at, rev) {
    const { space, store } = splitName(name);
    const rec = await recOf(name);
    if (!rec) return;
    if (rec.at !== at) { rec.r = rev; return putRec(name, rec, space, store, true); }
    if (rec.x) return isSmall(store) ? rawSet(name, null) : enqueue(name, null);
    const clean = { v: rec.v, at: rec.at, r: rev };
    if (rec.sv != null) clean.sv = rec.sv;
    if (rec.cm != null) clean.cm = rec.cm;
    return putRec(name, clean, space, store, false);
  }
  // From the cloud: the record as it should be now (null: deleted). dirty: it still needs uploading (merged).
  async function putRec(name, rec, space = splitName(name).space, store = splitName(name).store, dirty = false) {
    if (rec && !rec.x && rec.sv == null) rec.sv = recordVersion(store);
    if (rec && dirty) { rec.d = 1; if (!isSmall(store)) rec.c = cloudOf(space, store); } else if (rec) { delete rec.d; delete rec.c; }
    if (isSmall(store)) rawSet(name, rec); else await enqueue(name, rec);
  }
  async function applyCloud(name, rec, dirty = false, quiet = false) {      // quiet: the value is what it was
    const { space, store, key } = splitName(name);
    await putRec(name, rec, space, store, dirty);
    if (!quiet) emitChange({ space, store, key, from: 'cloud', deleted: !rec || !!rec.x });
  }
  // Forget every revision (another player signed in on this phone): everything uploads again. before: it's from
  // before they signed in (records get `o`, until they're written again): where they have the same online, that wins.
  async function resetRevisions({ before = false } = {}) {
    const plain = (r) => ({ v: r.v, at: r.at, ...(r.sv != null ? { sv: r.sv } : {}), ...(r.cm != null ? { cm: r.cm } : {}), d: 1, ...(before || r.o ? { o: 1 } : {}) });
    for (const n of smallNames('')) {
      const { space, store } = splitName(n);
      if (!isSmall(store) || !cloudOf(space, store)) continue;
      const r = rawGet(n);
      if (!r) continue;
      if (r.x) { rawSet(n, null); continue; }
      rawSet(n, plain(r));
    }
    const writes = [];           // (together: a big world is thousands of records)
    for (const [name, r] of await ask(() => big.entries(''))) {
      const { space, store } = splitName(name), cid = cloudOf(space, store);
      if (!cid || !r) continue;
      writes.push(enqueue(name, r.x ? null : { ...plain(r), c: cid }));
    }
    await Promise.all(writes);
    await Promise.all((await ask(() => big.metaAll())).map(([k, m]) => ask(() => big.metaPut(k, m?.archived ? archivedMeta(m) : null))));      // (an archived world stays archived)
    emitDirty('*');
  }

  // Work that must finish before anything is uploaded (the startup migrations, migrate.js): the cloud sync
  // waits on `held()` before it starts a round, so a half-imported phone is never pushed.
  const holds = new Set();
  function hold(promise) { const p = Promise.resolve(promise).catch(() => {}); holds.add(p); p.then(() => holds.delete(p)); return promise; }
  const held = async () => { while (holds.size) await Promise.all([...holds]); };
  // The kit's format version a record was written with (none stored = 1), or null if there's no such record.
  async function version(space, store, key) {
    checkName(space, store, key);
    const rec = await recOf(nameOf(space, store, key));
    return rec && !rec.x ? rec.sv ?? 1 : null;
  }
  // The commit of the code that wrote a record: a short hash, 'dev', or null (written before stamps, or no such record)
  async function writtenBy(space, store, key) {
    checkName(space, store, key);
    const rec = await recOf(nameOf(space, store, key));
    return rec && !rec.x ? rec.cm ?? null : null;
  }

  // Other tabs: a small record they changed reaches our listeners too.
  if (opts.listen !== false && typeof addEventListener === 'function' && ls === globalThis.localStorage) {
    addEventListener('storage', (e) => {
      if (!e.key?.startsWith(P)) return;
      const { space, store, key } = splitName(e.key.slice(P.length));
      emitChange({ space, store, key, from: 'tab' });
    });
  }
  st.local.savedAt = rawGet('platform/device/vault.saved')?.v || 0;
  // the last commit this phone ran, until build.json says which one runs now (migrate.js)
  if (codeCommit() === 'dev' && opts.local === undefined) setCommit(rawGet('platform/device/commit')?.v);

  untuck();

  return {
    leave, stay, tuck, rest, look: () => big.look?.() ?? Promise.resolve(''),
    get, set, del, keys,
    read, write, remove, list, entries, dropStore, idle,
    keepCopy, bytes, spaces, storesOf, dump, restore, summary, hold, held, version, writtenBy,
    // a handle on one store: { get, set, del, keys } (small) or { get, set, del, keys, entries } (big, async)
    store(space, store) {
      checkName(space, store, 'x');
      if (isSmall(store)) return { get: (k, f) => get(space, store, k, f), set: (k, v) => set(space, store, k, v), del: (k) => del(space, store, k), keys: () => keys(space, store) };
      return {
        get: (k, o) => read(space, store, k, o), set: (k, v) => write(space, store, k, v), del: (k) => remove(space, store, k),
        keys: (p) => list(space, store, p), entries: (p, o) => entries(space, store, p, o), drop: () => dropStore(space, store),
      };
    },
    // per tab, kept across a reload of the page (sessionStorage): locks.js's "take over"
    tab: {
      get: (k) => { try { return ss.getItem(P + k); } catch { return null; } },
      set: (k, v) => { try { if (v == null) ss.removeItem(P + k); else ss.setItem(P + k, String(v)); } catch { /* blocked */ } },
    },
    status, onStatus: (fn) => { statusFns.add(fn); return () => statusFns.delete(fn); },
    onChange: (fn) => { changeFns.add(fn); return () => changeFns.delete(fn); },
    onHeard: (fn) => { heardFns.add(fn); return () => heardFns.delete(fn); },
    onFull: (fn) => { fullFns.add(fn); return () => fullFns.delete(fn); },      // the phone has no room left for a write
    onDirty: (fn) => { dirtyFns.add(fn); return () => dirtyFns.delete(fn); },
    setCloudStatus(patch) { Object.assign(st.cloud, patch); emitStatus(); },
    unsaved: () => [...smallPending.keys(), ...queue.keys()],
    sync: { dirtyOf, dirtyStores, recOf, markPushed, applyCloud, resetRevisions, meta: { get: (k) => ask(() => big.metaGet(k)), put: (k, v) => ask(() => big.metaPut(k, v)), all: () => ask(() => big.metaAll()) } },
    get backend() { return big.kind; },
    // tests: swap the database (a stand-in that hangs, ...)
    _setBig(b) { big = b; listen(); },
    _big: () => big,
  };
}

export const vault = createVault();

// Ask the browser to keep the arcade's storage (installed apps are exempt from Safari's 7-day eviction anyway).
export function requestPersistence() {
  try { navigator.storage?.persist?.(); } catch { /* not supported */ }
}
