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

function once(db, mode, fn) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);      // throws (InvalidStateError) if the connection closed
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function run(mode, fn) {
  const db = await open();
  try { return await once(db, mode, fn); } catch (e) {
    // a lost connection ("Connection to Indexed Database server lost", InvalidStateError): open
    // a fresh one and try once more
    if (!/InvalidState|UnknownError|lost|closing|closed/i.test(`${e?.name} ${e?.message}`)) throw e;
    if (opening) { const was = await opening.catch(() => null); if (was === db) opening = null; }
    return once(await open(), mode, fn);
  }
}

const range = (prefix) => IDBKeyRange.bound(prefix, prefix + '\uffff');

export function makeDB(id) {
  if (typeof indexedDB === 'undefined') return null;
  const p = `${id}:`;
  return {
    get: (key) => run('readonly', (s) => s.get(p + key)),
    set: (key, value) => run('readwrite', (s) => s.put(value, p + key)),
    del: (key) => run('readwrite', (s) => s.delete(p + key)),
    keys: async (prefix = '') => (await run('readonly', (s) => s.getAllKeys(range(p + prefix)))).map((k) => k.slice(p.length)),
    clear: () => clearGameDB(id),
  };
}

export function clearGameDB(id) {
  if (typeof indexedDB === 'undefined') return Promise.resolve();
  return run('readwrite', (s) => s.delete(range(`${id}:`))).catch(() => {});
}

export function clearAllDB() {
  if (typeof indexedDB === 'undefined') return Promise.resolve();
  return run('readwrite', (s) => s.clear()).catch(() => {});
}

// How many keys a game has (Settings shows whether there is anything to clear).
export function countGameDB(id) {
  if (typeof indexedDB === 'undefined') return Promise.resolve(0);
  return run('readonly', (s) => s.count(range(`${id}:`))).catch(() => 0);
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

// Roughly how many bytes a game keeps in IndexedDB (Settings → storage per game).
export async function gameDBBytes(id) {
  if (typeof indexedDB === 'undefined') return 0;
  const size = (v) => {
    if (v == null) return 0;
    if (ArrayBuffer.isView(v)) return v.byteLength;
    if (v instanceof ArrayBuffer) return v.byteLength;
    if (typeof v === 'string') return v.length;
    if (typeof v !== 'object') return 8;
    let n = 0;
    for (const [k, x] of Object.entries(v)) n += k.length + size(x);
    return n;
  };
  try { return (await run('readonly', (s) => s.getAll(range(`${id}:`)))).reduce((n, v) => n + size(v), 0); } catch { return 0; }
}
