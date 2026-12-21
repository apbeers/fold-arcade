// Back up and restore everything the arcade saved on this phone (Settings → Backup): the
// localStorage keys (fold-arcade.*: saves, scores, stats, settings) and the IndexedDB data
// (Cragmoor's worlds, and each game's save slot, saves.js). One JSON file; typed arrays are stored as base64.
// A backup from before saves moved to IndexedDB has the save slot in localStorage only: it's put back as
// the newest save (saves.js restoreSave), so the restored game is the one that opens.
//
//   const text = await exportBackup()          a JSON string
//   const r = await importBackup(text)         { keys, records } put back (overwrites the same keys)

import { dumpDB, putDB } from './db.js';
import { restoreSave } from './saves.js';

const ROOT = 'fold-arcade.';
const MAGIC = 'fold-arcade-backup';

const b64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0));

function encode(v) {
  if (ArrayBuffer.isView(v)) return { $ta: v.constructor.name, d: b64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) };
  if (v instanceof ArrayBuffer) return { $ta: 'ArrayBuffer', d: b64(new Uint8Array(v)) };
  if (Array.isArray(v)) return v.map(encode);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encode(x)]));
  return v;
}
function decode(v) {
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
  let keys = 0;
  for (const [k, v] of Object.entries(data.local)) {
    if (!k.startsWith(ROOT) || typeof v !== 'string') continue;
    localStorage.setItem(k, v); keys++;
  }
  const db = Array.isArray(data.db) ? decode(data.db).filter((e) => Array.isArray(e) && typeof e[0] === 'string') : [];
  await putDB(db);
  for (const [k, v] of Object.entries(data.local)) {
    const m = /^fold-arcade\.([^.]+)\.save$/.exec(k);
    if (!m || typeof v !== 'string' || db.some((e) => e[0].startsWith(`@save/${m[1]}/`))) continue;
    try { await restoreSave(m[1], k, v); localStorage.setItem(k, v); } catch { /* it's in localStorage, as before */ }   // (the same copy stays there too)
  }
  return { keys, records: db.length };
}

// What a backup holds, for the confirm question.
export function describeBackup(text) {
  try {
    const d = JSON.parse(text);
    if (d?.kind !== MAGIC) return null;
    return { at: d.at, keys: Object.keys(d.local || {}).length, records: (d.db || []).length };
  } catch { return null; }
}
