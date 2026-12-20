// Backups as files that stream (Settings → Back up): the whole arcade, one game, or one Cragmoor world, written
// a record at a time into Blob parts and gzipped by the browser (CompressionStream), so even a big world never
// becomes one giant string in memory; read back the same way, checked whole before anything is written, and
// only then put back. The old single-JSON backups (backup.js) still open.
//
// The file (.fabackup, gzip; plain text where the browser can't compress): one JSON value per line
//   { kind: 'fold-arcade-backup', version: 2, at, scope: { kind: 'all' | 'game' | 'world', game?, world?, name? } }
//   { l: [key, text] }      a localStorage entry ("fold-arcade.*"), as text
//   { s: [key, text] }      a save slot or its kept / backup copy ("fold-arcade.<id>.save…"), as text (saves.js)
//   { d: [key, value] }     an IndexedDB record (a game's "<id>:…", "@store/<id>/…"), typed arrays as { $ta, d }
//   { w: [game, listKey, entry] }   a world's line in its game's list (a world backup: put back last)
//   { end: true, l, s, d }  the counts: a file without it, or with other counts, is cut short and refused
// Records use the same shapes as the phone and as Cragmoor's shared worlds (share.js: a world's records under
// its id, typed arrays as { $ta, d }), so nothing is converted on the way in or out.
//
//   const { blob, name } = await backupFile(scope, onProgress)       scope: 'all' | { game } | { game, world }
//   const info = await readBackupFile(file, onProgress)               checks it, writes nothing: { version, at, scope, counts, worldExists }
//   await restoreBackupFile(file, onProgress)                         puts it back (ask first!)

import { kitDB, idle } from './db.js';
import { peekSave, restoreSave } from './saves.js';
import { encode, decode, importBackup, describeBackup } from './backup.js';

const ROOT = 'fold-arcade.';
const MAGIC = 'fold-arcade-backup';
const SAVE_KEY = /^fold-arcade\.([\w-]+)\.save(\.(kept|backup)\.v\d+)?$/;
const INTERNAL = /^fold-arcade\.[\w-]+\.(save\.idb|save\.moved|writer)$/;   // the phone's own bookkeeping, not backed up
const PART = 1 << 20;            // text gathered into a Blob part every ~1 MB
const BATCH = 48;                // IndexedDB records read or written at a time
const canZip = () => typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';
const tick = () => new Promise((r) => setTimeout(r, 0));
const lsKeys = () => { try { return Object.keys(localStorage).filter((k) => k.startsWith(ROOT)); } catch { return []; } };

// What a scope covers: localStorage keys, IndexedDB prefixes, save slots (game ids)
function cover(scope) {
  if (scope === 'all' || !scope) return { kind: 'all', ls: (k) => !SAVE_KEY.test(k) && !INTERNAL.test(k), db: [''], games: null };
  const g = scope.game;
  if (!scope.world) return { kind: 'game', game: g, ls: (k) => k.startsWith(`${ROOT}${g}.`) && !SAVE_KEY.test(k) && !INTERNAL.test(k), db: [`${g}:`, `@store/${g}/`], games: [g] };
  const w = scope.world;
  return { kind: 'world', game: g, world: w.id, name: w.name, ls: () => false, db: w.prefixes.map((p) => `${g}:${p}`), games: [], entry: w.entry, listKey: w.listKey };
}

// ---------------------------------------------------------------- writing
export async function backupFile(scope = 'all', onProgress = () => {}) {
  const c = cover(scope);
  const parts = [], blobs = [];
  let size = 0;
  const put = (obj) => {
    const line = JSON.stringify(obj) + '\n';
    parts.push(line); size += line.length;
    if (size >= PART) { blobs.push(new Blob(parts)); parts.length = 0; size = 0; }
  };
  await idle();                                   // writes still on their way land first
  const counts = { l: 0, s: 0, d: 0 };
  put({ kind: MAGIC, version: 2, at: new Date().toISOString(), scope: { kind: c.kind, ...(c.game ? { game: c.game } : {}), ...(c.world ? { world: c.world, name: c.name } : {}) } });
  // localStorage
  for (const k of lsKeys()) if (c.ls(k)) { const v = localStorage.getItem(k); if (v != null) { put({ l: [k, v] }); counts.l++; } }
  // save slots, from wherever the phone keeps them (saves.js)
  const games = c.games || await savedGames();
  for (const g of games) {
    const text = await peekSave(g).catch(() => null);
    if (text != null) { put({ s: [`${ROOT}${g}.save`, text] }); counts.s++; }
    for (const [k, t] of await keptCopies(g)) { put({ s: [k, t] }); counts.s++; }
  }
  // IndexedDB, a batch at a time
  const total = kitDB.ok() ? (await Promise.all(c.db.map((p) => kitDB.count(p).catch(() => 0)))).reduce((a, b) => a + b, 0) : 0;
  let done = 0;
  if (kitDB.ok()) {
    for (const prefix of c.db) {
      let after = null;
      for (;;) {
        const rows = await kitDB.page(prefix, after, BATCH);
        if (!rows.length) break;
        for (const [k, v] of rows) {
          after = k;
          if (k.startsWith('@save/')) continue;            // the save slots went above, as text
          if (c.kind === 'world' && !worldKey(k, c)) continue;
          put({ d: [k, encode(v)] }); counts.d++;
        }
        done += rows.length;
        onProgress(Math.min(0.95, done / Math.max(1, total)));
        await tick();
      }
    }
  }
  if (c.kind === 'world' && c.entry) put({ w: [c.game, c.listKey, c.entry] });
  put({ end: true, ...counts });
  if (parts.length) blobs.push(new Blob(parts));
  const plain = new Blob(blobs, { type: 'text/plain' });
  const blob = canZip() ? await new Response(plain.stream().pipeThrough(new CompressionStream('gzip'))).blob() : plain;
  onProgress(1);
  const day = new Date().toISOString().slice(0, 10);
  const label = c.kind === 'all' ? 'fold-arcade' : c.kind === 'game' ? `fold-arcade-${c.game}` : `${c.game}-${String(c.name || c.world).replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || c.world}`;
  return { blob: new Blob([blob], { type: 'application/octet-stream' }), name: `${label}-backup-${day}.fabackup`, counts };
}
// A world's records: under its prefixes ("<id>:…", "save:<id>" and its ".v<N>" copies), nothing that only starts the same
function worldKey(k, c) {
  return c.db.some((p) => k.startsWith(p) && (p.endsWith(':') || k === p || /^\.v\d+$/.test(k.slice(p.length))));
}
async function savedGames() {
  const ids = new Set();
  for (const k of lsKeys()) { const m = SAVE_KEY.exec(k) || /^fold-arcade\.([\w-]+)\.save\.idb$/.exec(k); if (m) ids.add(m[1]); }
  if (kitDB.ok()) for (const k of await kitDB.keys('@save/').catch(() => [])) ids.add(k.split('/')[1]);
  return [...ids];
}
async function keptCopies(g) {
  const out = new Map();
  for (const k of lsKeys()) if (SAVE_KEY.test(k) && k !== `${ROOT}${g}.save` && k.startsWith(`${ROOT}${g}.save.`)) out.set(k, localStorage.getItem(k));
  if (kitDB.ok()) {
    for (const [k, v] of await kitDB.entries(`@save/${g}/`).catch(() => [])) {
      const m = /\/(kept|backup)\.v(\d+)$/.exec(k);
      if (m && typeof v?.json === 'string') out.set(`${ROOT}${g}.save.${m[1]}.v${m[2]}`, v.json);
    }
  }
  return [...out];
}

// ---------------------------------------------------------------- reading
async function head(file) {
  const b = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  return b[0] === 0x1f && b[1] === 0x8b ? 'gz' : 'text';
}
// Every line of a version 2 file, one at a time (fn may be async).
async function eachLine(file, fn, onProgress) {
  let stream = file.stream();
  if (await head(file) === 'gz') {
    if (!canZip()) throw new Error('This phone can’t open compressed backups');
    stream = stream.pipeThrough(new DecompressionStream('gzip'));
  }
  const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
  let rest = '', n = 0, read = 0;
  for (;;) {
    let r;
    try { r = await reader.read(); } catch { throw new Error('That backup file is damaged'); }
    if (r.done) break;
    rest += r.value;
    read += r.value.length;
    let i;
    while ((i = rest.indexOf('\n')) >= 0) {
      const line = rest.slice(0, i); rest = rest.slice(i + 1);
      if (!line) continue;
      let obj;
      try { obj = JSON.parse(line); } catch { throw new Error('That backup file is damaged'); }
      await fn(obj, n++);
    }
    onProgress?.(read);
  }
  if (rest.trim()) { let obj; try { obj = JSON.parse(rest); } catch { throw new Error('That backup file is cut short'); } await fn(obj, n++); }
}

async function isV2(file) {
  if (await head(file) === 'gz') return true;
  const start = await file.slice(0, 4096).text();
  const nl = start.indexOf('\n');
  if (nl < 0) return false;
  try { return JSON.parse(start.slice(0, nl))?.version === 2; } catch { return false; }
}

// Check a backup file whole; nothing is written. Throws Error in words for players.
export async function readBackupFile(file, onProgress = () => {}) {
  if (!(await isV2(file))) {
    if (file.size > 256 * 1024 * 1024) throw new Error('That file is too big to be a Fold Arcade backup');
    const info = describeBackup(await file.text());
    if (!info) throw new Error('That file isn’t a Fold Arcade backup');
    return { version: 1, at: info.at, scope: { kind: 'all' }, counts: { l: info.keys, s: 0, d: info.records } };
  }
  let info = null, end = null;
  const counts = { l: 0, s: 0, d: 0 };
  await eachLine(file, (o, i) => {
    if (i === 0) {
      if (o?.kind !== MAGIC) throw new Error('That file isn’t a Fold Arcade backup');
      if (o.version > 2) throw new Error('That backup was made by a newer Fold Arcade: update first');
      info = o; return;
    }
    if (end) throw new Error('That backup file is damaged');
    if (o.end) { end = o; return; }
    if (o.l) { if (!validLS(o.l)) throw new Error('That backup file is damaged'); counts.l++; }
    else if (o.s) { if (!Array.isArray(o.s) || !SAVE_KEY.test(o.s[0]) || typeof o.s[1] !== 'string') throw new Error('That backup file is damaged'); counts.s++; }
    else if (o.d) { if (!Array.isArray(o.d) || typeof o.d[0] !== 'string' || o.d[0].startsWith('@save/')) throw new Error('That backup file is damaged'); counts.d++; }
    else if (!o.w) throw new Error('That backup file is damaged');
  }, (n) => onProgress(Math.min(0.99, n / Math.max(1, file.size * 4))));
  if (!info) throw new Error('That file isn’t a Fold Arcade backup');
  if (!end || end.l !== counts.l || end.s !== counts.s || end.d !== counts.d) throw new Error('That backup file is cut short: it can’t be put back');
  onProgress(1);
  const out = { version: 2, at: info.at, scope: info.scope || { kind: 'all' }, counts };
  if (out.scope.kind === 'world') out.worldExists = !!(await kitDB.get(`${out.scope.game}:save:${out.scope.world}`).catch(() => null));
  return out;
}
const validLS = (e) => Array.isArray(e) && typeof e[0] === 'string' && e[0].startsWith(ROOT) && typeof e[1] === 'string' && !INTERNAL.test(e[0]);

// Put a backup back (after readBackupFile and the player's yes). Resolves the counts put back.
export async function restoreBackupFile(file, onProgress = () => {}) {
  if (!(await isV2(file))) {
    const r = await importBackup(await file.text());
    onProgress(1);
    return { l: r.keys, s: r.saves || 0, d: r.records };
  }
  const info = await readBackupFile(file);           // checked whole again: nothing written from a bad file
  const total = info.counts.l + info.counts.s + info.counts.d;
  let batch = [], done = 0, world = null;
  const flush = async () => { if (batch.length) { await kitDB.putMany(batch); batch = []; } };
  await eachLine(file, async (o, i) => {
    if (i === 0 || o.end) return;
    if (o.l) { try { localStorage.setItem(o.l[0], o.l[1]); } catch (e) { throw new Error('The phone’s storage is full: the backup couldn’t all be put back'); } done++; }
    else if (o.s) { const m = SAVE_KEY.exec(o.s[0]); await restoreSave(m[1], o.s[0], o.s[1]); done++; }
    else if (o.d) { batch.push([o.d[0], decode(o.d[1])]); done++; if (batch.length >= BATCH) await flush(); }
    else if (o.w) world = o.w;
    if (done % 64 === 0) { onProgress(Math.min(0.99, done / Math.max(1, total))); await tick(); }
  });
  await flush();
  // a world's line in its game's list, last: only once its records are all in
  if (world) {
    const [, listKey, entry] = world;
    if (typeof listKey === 'string' && listKey.startsWith(ROOT) && entry?.id) {
      let list = [];
      try { list = JSON.parse(localStorage.getItem(listKey) || '[]'); } catch { list = []; }
      if (!Array.isArray(list)) list = [];
      localStorage.setItem(listKey, JSON.stringify([entry, ...list.filter((e) => e?.id !== entry.id)]));
    }
  }
  onProgress(1);
  return info.counts;
}
