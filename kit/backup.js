// Back up and restore everything the arcade saved on this phone (Settings → Backup): the
// localStorage keys (fold-arcade.*: saves, scores, stats, settings) and the IndexedDB data
// (Cragmoor's worlds). One JSON file; typed arrays are stored as base64. This is the version 1 file, kept so
// old backups still open (and for online.js's encode/decode); Settings now writes archive.js's streaming files.
//
//   const text = await exportBackup()          a JSON string
//   const r = await importBackup(text)         { keys, records } put back (overwrites the same keys)
//   encode(value) / decode(json)               typed arrays <-> { $ta, d: base64 } (also used by online.js)

import { dumpDB, putDB } from './db.js';
import { restoreSave } from './saves.js';

const SAVE_KEY = /^fold-arcade\.([\w-]+)\.save(\.(kept|backup)\.v\d+)?$/;
const INTERNAL = /^fold-arcade\.[\w-]+\.(save\.idb|save\.moved|writer)$/;

const ROOT = 'fold-arcade.';
const MAGIC = 'fold-arcade-backup';

const b64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0));

export function encode(v) {
  if (ArrayBuffer.isView(v)) return { $ta: v.constructor.name, d: b64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) };
  if (v instanceof ArrayBuffer) return { $ta: 'ArrayBuffer', d: b64(new Uint8Array(v)) };
  if (Array.isArray(v)) return v.map(encode);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encode(x)]));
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
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, decode(x)]));
  }
  return v;
}

export async function exportBackup() {
  const local = {};
  for (const k of Object.keys(localStorage)) if (k.startsWith(ROOT)) local[k] = localStorage.getItem(k);
  let db = [];
  try { db = await dumpDB(); } catch { /* no IndexedDB */ }
  return JSON.stringify({ kind: MAGIC, version: 1, at: new Date().toISOString(), local, db: encode(db) });
}

export async function importBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('That file isn’t a Fold Arcade backup'); }
  if (data?.kind !== MAGIC || typeof data.local !== 'object') throw new Error('That file isn’t a Fold Arcade backup');
  let keys = 0, saves = 0;
  for (const [k, v] of Object.entries(data.local)) {
    if (!k.startsWith(ROOT) || typeof v !== 'string' || INTERNAL.test(k)) continue;
    const m = SAVE_KEY.exec(k);
    if (m) { await restoreSave(m[1], k, v); saves++; } else localStorage.setItem(k, v);    // saves go where the phone keeps them now (saves.js)
    keys++;
  }
  const db = Array.isArray(data.db) ? decode(data.db).filter((e) => Array.isArray(e) && typeof e[0] === 'string') : [];
  await putDB(db);
  return { keys, saves, records: db.length };
}

// What a backup holds, for the confirm question.
export function describeBackup(text) {
  try {
    const d = JSON.parse(text);
    if (d?.kind !== MAGIC) return null;
    return { at: d.at, keys: Object.keys(d.local || {}).length, records: (d.db || []).length };
  } catch { return null; }
}
