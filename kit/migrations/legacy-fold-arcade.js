// MIGRATION 'legacy-fold-arcade' (layout 0 -> 1): carries what the arcade kept before the vault existed
// (before 2026-12-21, commit 5f82746) into the vault. TEMPORARY: delete this file, its line in migrate.js
// and the one allowance for it in tools/tests/bots/storage-only.mjs (and its test, bots/kit-migrate-legacy)
// once nobody can still have data from before the vault (a release or two after real players are on it).
// This file is the only one allowed to read the old names.
//
// The old layout (git show 5f82746^:kit/storage.js, saves.js, db.js):
//   localStorage 'fold-arcade.*'
//     settings                 { sound, music, lefty, buttons, stats, statsGen, favorites }
//     keys, crease.v2          keyboard keys; the split position per screen size
//     helper.<k>               the game helper's switches (a k.store of the game 'helper')
//     <id>.<key>               a game's k.store value ({ $idb: n }: the value is in the database, below)
//     <id>.save                the save in localStorage ({ v, at, data }), <id>.save.idb its index (see below)
//     <id>.save.kept.v<N>, .backup.v<N>   copies of saves that couldn't convert / were converted
//     <id>.scores, <id>.best   high scores (a list; a single number before kit 8)
//     <id>.stats               plays, seconds, achievements;  <id>.stats-override  Show stats for this game
//     problems, updates, <id>.writer, <id>.save.moved, crease: logs and leases: not carried
//   IndexedDB 'fold-arcade', object store 'kv'
//     '<id>:<key>'             k.db (Cragmoor: 'save:<world>[.v<N>]' a world's save, '<world>:<piece>' its
//                              'format', 'changes', chunks '<cx>,<cz>', 'was<v>:…', 'bad:…')
//     '@save/<id>/a|b|ptr|kept.v<N>|backup.v<N>|broken.a|b|corrupt.ls'   the save, written alternately
//     '@store/<id>/<key>'      a big k.store value ({ json })
//
// What it does: reads everything above (never writes to it, never deletes), works out each game's newest whole
// save the way the old code did, and copies it into the vault through the vault's normal writes (so the
// cloud sync picks it up after, like any write: migrate.js holds the sync until this has finished). Values keep
// their versions (a save's `v`, a world's `sv` and format), so each game's own conversions then run when it
// opens them. It only adds: a record the vault already has is left alone (scores are merged). Each copy is read
// back and compared before the import counts as done; any failure leaves the old data as it was and the
// vault's copies in place, and the next start tries again.

const ROOT = 'fold-arcade.';
const DB_NAME = 'fold-arcade';
const ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const DEVICE_SETTINGS = new Set(['stats', 'statsGen']);       // kept per device now (storage.js)
const BATCH = 48;
const TIMEOUT = 15000;

const hung = () => Object.assign(new Error('The phone’s storage isn’t answering'), { name: 'StorageTimeout' });
const within = (p, ms, what) => { let t; return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(Object.assign(hung(), { message: `${what} isn’t answering` })), ms); })]).finally(() => clearTimeout(t)); };

// ---------------------------------------------------------------- reading the old places
function oldLocal(local) {
  const out = new Map();
  try { for (let i = 0; i < local.length; i++) { const k = local.key(i); if (k && k.startsWith(ROOT)) out.set(k.slice(ROOT.length), local.getItem(k)); } } catch { /* blocked: nothing to read */ }
  return out;
}
// The old database, opened read only and never created: null when there isn't one.
async function openOld(idb) {
  if (!idb) return null;
  if (typeof idb.databases === 'function') {
    const list = await within(idb.databases(), 4000, 'the database list').catch(() => null);
    if (list && !list.some((d) => d.name === DB_NAME)) return null;
  }
  const db = await within(new Promise((resolve, reject) => {
    const req = idb.open(DB_NAME);          // no version: the existing one, whatever it is
    let created = false;
    req.onupgradeneeded = () => { created = true; try { req.transaction.abort(); } catch { /* done */ } };   // there was none: don't make one
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => (created ? resolve(null) : reject(req.error || new Error('the old database wouldn’t open')));
    req.onblocked = () => {};
  }), TIMEOUT, 'the old database');
  if (db && !db.objectStoreNames.contains('kv')) { db.close(); return null; }
  return db;
}
function oldKeys(db) {
  return new Promise((resolve, reject) => {
    const t = db.transaction('kv', 'readonly'), r = t.objectStore('kv').getAllKeys();
    t.oncomplete = () => resolve(r.result);
    t.onerror = t.onabort = () => reject(t.error || new Error('the old database couldn’t be read'));
  });
}
// Values for keys: one transaction a batch. Missing keys come back undefined.
function oldValues(db, keys) {
  return new Promise((resolve, reject) => {
    const t = db.transaction('kv', 'readonly'), s = t.objectStore('kv');
    const reqs = keys.map((k) => s.get(k));
    t.oncomplete = () => resolve(reqs.map((r) => r.result));
    t.onerror = t.onabort = () => reject(t.error || new Error('the old database couldn’t be read'));
  });
}

// Is there anything from before the vault on this phone? (Settings asks before erasing everything.)
export async function legacyPresent({ local, idb } = {}) {
  local ??= (() => { try { return globalThis.localStorage; } catch { return null; } })();
  idb ??= typeof indexedDB === 'undefined' ? null : indexedDB;
  if (local && oldLocal(local).size) return true;
  let db = null;
  try { db = await openOld(idb); if (!db) return false; return (await oldKeys(db)).length > 0; } catch { return true; } finally { try { db?.close(); } catch { /* done */ } }
}

// ---------------------------------------------------------------- the old save slot, as the old code chose it
async function text(rec) {
  if (!rec) return null;
  if (typeof rec.json === 'string') return rec.json;
  if (rec.gz) {
    if (typeof DecompressionStream !== 'function') throw Object.assign(new Error('a compressed save can’t be read here'), { name: 'CantRead' });
    return new Response(new Blob([rec.gz]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  }
  return null;
}
const parseSave = (t) => { try { const s = JSON.parse(t); return s && typeof s === 'object' && typeof s.v === 'number' ? s : null; } catch { return null; } };
const parseJSON = (t) => { try { return { ok: true, value: JSON.parse(t) }; } catch { return { ok: false }; } };

// ---------------------------------------------------------------- Cragmoor's k.db keys
// 'save:<world>[.v<N>]' -> that world's 'meta'[.v<N>]; '<world>:<piece>' -> the piece in its world store.
function cragmoorKey(key) {
  let m = /^save:(w[0-9a-z]+)(\.v\d+)?$/.exec(key);
  if (m) return { store: `world.${m[1]}`, key: `meta${m[2] || ''}` };
  m = /^(w[0-9a-z]+):(.+)$/.exec(key);
  if (m) return { store: `world.${m[1]}`, key: m[2] };
  return { store: 'db', key };
}
const DB_MAPS = { cragmoor: cragmoorKey };
// k.store keys a game now reads from its device store instead (storage.js makeDeviceStore): copied there too
const DEVICE_KEYS = { cragmoor: ['opts', 'playerId'] };

// ---------------------------------------------------------------- the plan
// Items: { space, store, key, value | load(db) -> value, merge? }. Nothing is written while planning.
async function plan({ ls, db, keys }) {
  const items = [], aside = [], notes = [];
  const add = (space, store, key, value, extra = {}) => items.push({ space, store, key, value, ...extra });
  const keep = (space, key, value, why) => { aside.push({ space, key, why }); add(space, 'keep', key, value); };
  const lazy = (space, store, key, dbKey, map = (v) => v, extra = {}) => items.push({ space, store, key, dbKey, map, ...extra });

  // ---- arcade-wide
  const games = new Map();                       // id -> { lsSave, idx, lsKept: [[name, text]], … }
  const game = (id) => { if (!games.has(id)) games.set(id, { id, lsKept: [] }); return games.get(id); };
  const storeStubs = [];
  for (const [name, raw] of ls) {
    if (raw == null) continue;
    if (name === 'settings') {
      const p = parseJSON(raw);
      if (!p.ok || !p.value || typeof p.value !== 'object') { keep('platform', 'legacy.settings', raw, 'settings'); continue; }
      for (const [k, v] of Object.entries(p.value)) add('platform', DEVICE_SETTINGS.has(k) ? 'device' : 'settings', k, v);
      continue;
    }
    if (name === 'keys' || name === 'crease.v2') {
      const p = parseJSON(raw);
      if (!p.ok || !p.value || typeof p.value !== 'object') { keep('platform', `legacy.${name}`, raw, name); continue; }
      add('platform', 'device', name === 'keys' ? 'keys' : 'creases', p.value);
      continue;
    }
    if (['problems', 'updates', 'crease'].includes(name)) continue;           // logs and the probe's old key: not carried
    const dot = name.indexOf('.');
    if (dot < 1) continue;
    const id = name.slice(0, dot), rest = name.slice(dot + 1);
    if (id === 'helper') {                                                     // the game helper's own k.store: this phone only
      const p = parseJSON(raw);
      if (p.ok) add('platform', 'device', `helper.${rest}`, p.value); else keep('platform', `legacy.${name}`, raw, name);
      continue;
    }
    if (!ID_RE.test(id)) continue;
    const g = game(id);
    if (rest === 'save') { g.lsSave = raw; continue; }
    if (rest === 'save.idb') { const p = parseJSON(raw); g.idx = p.ok ? p.value : null; continue; }
    if (rest === 'save.moved' || rest === 'writer') continue;
    let m = /^save\.(kept|backup)\.v(\d+)$/.exec(rest);
    if (m) { g.lsKept.push([`save.${m[1]}.v${m[2]}`, raw]); continue; }
    if (rest === 'scores') { const p = parseJSON(raw); if (p.ok && Array.isArray(p.value)) g.scores = p.value; else keep(id, 'legacy.scores', raw, 'scores'); continue; }
    if (rest === 'best') { const p = parseJSON(raw); if (p.ok && p.value > 0) g.best = p.value; continue; }
    if (rest === 'stats') { const p = parseJSON(raw); if (p.ok && p.value && typeof p.value === 'object') add(id, 'stats', 'dev.legacy', p.value, { overwrite: true }); else keep(id, 'legacy.stats', raw, 'stats'); continue; }
    if (rest === 'stats-override') { const p = parseJSON(raw); if (p.ok) add(id, 'device', 'stats-override', p.value); continue; }
    // a k.store value
    const p = parseJSON(raw);
    if (!p.ok) { keep(id, `legacy.${rest}`, raw, `${id} ${rest}`); continue; }
    const v = p.value;
    if (v && typeof v === 'object' && typeof v.$idb === 'number' && Object.keys(v).length === 1) { storeStubs.push([id, rest]); continue; }
    add(id, 'store', rest, v);
    if (DEVICE_KEYS[id]?.includes(rest)) add(id, 'device', rest, v);
  }

  // ---- the database
  const bigStore = new Set(storeStubs.map(([id, k]) => `@store/${id}/${k}`));
  const saveRows = new Map();                    // id -> Map(rest -> dbKey)
  for (const dbKey of keys) {
    if (dbKey.startsWith('@save/')) {
      const m = /^@save\/([^/]+)\/(.+)$/.exec(dbKey);
      if (m && ID_RE.test(m[1])) { if (!saveRows.has(m[1])) saveRows.set(m[1], new Map()); saveRows.get(m[1]).set(m[2], dbKey); game(m[1]); }
      continue;
    }
    if (dbKey.startsWith('@store/')) continue;                                // used through the stubs below
    const i = dbKey.indexOf(':');
    if (i < 1) continue;
    const id = dbKey.slice(0, i), key = dbKey.slice(i + 1);
    if (!ID_RE.test(id) || !key) continue;
    const to = DB_MAPS[id] ? DB_MAPS[id](key) : { store: 'db', key };
    lazy(id, to.store, to.key, dbKey);
  }
  for (const [id, k] of storeStubs) {
    const dbKey = `@store/${id}/${k}`;
    if (!keys.includes(dbKey)) { notes.push(`${id} ${k}: its big value wasn’t found`); keep(id, `legacy.${k}`, ls.get(`${id}.${k}`), `${id} ${k}`); continue; }
    lazy(id, 'store', k, dbKey, (rec) => { const t = rec && typeof rec.json === 'string' ? parseJSON(rec.json) : { ok: false }; if (!t.ok) throw Object.assign(new Error(`${id} ${k}: unreadable`), { name: 'CantRead' }); return t.value; });
    if (DEVICE_KEYS[id]?.includes(k)) lazy(id, 'device', k, dbKey, (rec) => JSON.parse(rec.json));
  }

  // ---- each game's save, scores and kept copies
  for (const g of games.values()) {
    const rows = saveRows.get(g.id) || new Map();
    // the slots a and b, and the pointer, the way the old openSaves chose between them
    const dbSlot = {};
    for (const s of ['a', 'b', 'ptr']) if (rows.has(s)) dbSlot[s] = await db.get(rows.get(s));
    let best = null;
    const broken = [];
    for (const s of ['a', 'b']) {
      const rec = dbSlot[s];
      if (!rec) continue;
      let t = null;
      t = await text(rec);                                                      // (throws when it can't be read here: a failure, retried)
      const sv = t != null ? parseSave(t) : null;
      if (!sv) { broken.push([s, rec]); continue; }
      if (!best || rec.n > best.n) best = { n: rec.n, text: t, s: sv };
    }
    const ptr = dbSlot.ptr || null, idx = g.idx || null;
    const clearedN = Math.max(ptr?.cleared ? ptr.n : -1, idx?.cleared ? idx.n : -1);
    const clearedAt = Math.max(ptr?.cleared ? ptr.at || 0 : 0, idx?.cleared ? idx.at || 0 : 0);
    if (best && best.n <= clearedN) best = null;
    let chosen = best?.s || null, from = best ? 'database' : null;
    if (g.lsSave != null) {
      const ls2 = parseSave(g.lsSave);
      if (!ls2) keep(g.id, 'save.legacy.unreadable', { text: g.lsSave }, 'save in localStorage');
      else if ((!best || (ls2.at || 0) > (best.s.at || 0)) && (ls2.at || 0) > clearedAt) { chosen = ls2; from = 'localStorage'; }
    }
    for (const [s, rec] of broken) keep(g.id, `save.legacy.broken.${s}`, { rec }, 'a save slot');
    if (rows.has('corrupt.ls')) { const rec = await db.get(rows.get('corrupt.ls')); if (rec) keep(g.id, 'save.legacy.corrupt', rec, 'a save'); }
    if (chosen) {
      add(g.id, 'save', 'slot', chosen, { slot: true });
      add(g.id, 'stats', 'save', { at: chosen.at || Date.now(), v: chosen.v });
      notes.push(`${g.id}: save from ${from}`);
    }
    // kept and backup copies: the database's, then localStorage's (the same name: the database's win)
    const kept = new Map();
    for (const [rest, dbKey] of rows) { const m = /^(kept|backup)\.v(\d+)$/.exec(rest); if (m) kept.set(`save.${m[1]}.v${m[2]}`, { dbKey }); }
    for (const [k, raw] of g.lsKept) if (!kept.has(k)) { const p = parseJSON(raw); if (p.ok) kept.set(k, { value: p.value }); else keep(g.id, `legacy.${k}`, raw, k); }
    for (const [k, c] of kept) {
      if (c.dbKey) lazy(g.id, 'keep', k, c.dbKey, (rec) => { const t = rec && typeof rec.json === 'string' ? parseJSON(rec.json) : { ok: false }; if (!t.ok) throw Object.assign(new Error(`${g.id} ${k}: unreadable`), { name: 'CantRead' }); return t.value; });
      else add(g.id, 'keep', k, c.value);
    }
    // scores: the list, or the single best of long ago
    const list = g.scores || (g.best ? [{ score: g.best, at: 0 }] : null);
    if (list?.length) add(g.id, 'scores', 'list', list, { merge: 'scores' });
  }
  return { items, aside, notes };
}

// ---------------------------------------------------------------- copying
const key = (i) => `${i.space}/${i.store}/${i.key}`;
function same(a, b) {
  if (a === b) return true;
  if (ArrayBuffer.isView(a) || ArrayBuffer.isView(b)) {
    if (!ArrayBuffer.isView(a) || !ArrayBuffer.isView(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => same(a[k], b[k]));
  }
  return false;
}
const mergeScores = (a, b) => {
  const seen = new Set(), out = [];
  for (const e of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) { const k = JSON.stringify(e); if (!seen.has(k)) { seen.add(k); out.push(e); } }
  return out.sort((x, y) => (y.score || 0) - (x.score || 0) || (x.at || 0) - (y.at || 0)).slice(0, 10);
};

async function run(ctx) {
  const { vault } = ctx;
  const local = ctx.legacy?.local !== undefined ? ctx.legacy.local : (() => { try { return globalThis.localStorage; } catch { return null; } })();
  const idb = ctx.legacy?.idb !== undefined ? ctx.legacy.idb : (typeof indexedDB === 'undefined' ? null : indexedDB);
  const ls = local ? oldLocal(local) : new Map();
  let db = null;
  try {
    db = await openOld(idb);
    const keys = db ? await within(oldKeys(db), TIMEOUT, 'the old database') : [];
    if (!ls.size && !keys.length) return { result: 'nothing to carry over' };
    const reader = { get: async (k) => (await within(oldValues(db, [k]), TIMEOUT, 'the old database'))[0] };
    const { items, aside, notes } = await plan({ ls, db: reader, keys });

    // what the vault already holds, so nothing newer is written over (one listing per store)
    const have = new Map();
    const exists = async (i) => {
      const id = `${i.space}/${i.store}`;
      if (!have.has(id)) have.set(id, new Set(await vault.list(i.space, i.store)));
      return have.get(id).has(i.key);
    };
    const done = { written: 0, skipped: 0, verified: 0 };
    const games = new Set(), worlds = new Set();
    for (let at = 0; at < items.length; at += BATCH) {
      const batch = items.slice(at, at + BATCH);
      const dbKeys = batch.filter((i) => i.dbKey).map((i) => i.dbKey);
      const got = dbKeys.length ? await within(oldValues(db, dbKeys), TIMEOUT, 'the old database') : [];
      const byKey = new Map(dbKeys.map((k, n) => [k, got[n]]));
      const todo = [];
      for (const i of batch) {
        let value = i.dbKey ? i.map ? i.map(byKey.get(i.dbKey)) : byKey.get(i.dbKey) : i.value;
        if (value === undefined) { if (i.dbKey) throw Object.assign(new Error(`${key(i)}: not found in the old database`), { name: 'CantRead' }); continue; }
        const there = await exists(i);
        if (i.merge === 'scores') {
          const have = there ? await vault.read(i.space, i.store, i.key) : [];
          value = mergeScores(have, value);
          if (there && same(have, value)) { done.skipped++; continue; }
        } else if (there && i.overwrite && same(await vault.read(i.space, i.store, i.key), value)) { done.skipped++; continue; }
        else if (there && !i.overwrite) {
          done.skipped++;
          if (i.slot && !same(await vault.read(i.space, i.store, i.key), value)) {   // a game already saved since: the older one is kept aside
            const kept = await vault.read(i.space, 'keep', `save.legacy.v${value.v}.${value.at || 0}`);
            if (kept == null) todo.push({ i: { ...i, store: 'keep', key: `save.legacy.v${value.v}.${value.at || 0}` }, value });
          }
          continue;
        }
        todo.push({ i, value });
      }
      await Promise.all(todo.map(async ({ i, value }) => {
        const ok = await vault.write(i.space, i.store, i.key, value);
        if (ok === false) throw new Error(`${key(i)} couldn’t be saved`);
      }));
      await vault.idle();
      for (const { i, value } of todo) {                                          // read back what was written and compare
        const back = await vault.read(i.space, i.store, i.key);
        if (!same(back, value)) throw Object.assign(new Error(`${key(i)} didn’t read back the same`), { name: 'VerifyError' });
        done.written++; done.verified++;
        have.get(`${i.space}/${i.store}`)?.add(i.key);
        if (i.store.startsWith('world.')) worlds.add(`${i.space}/${i.store}`); else games.add(i.space);
      }
    }
    if (done.verified !== done.written) throw Object.assign(new Error('the copies weren’t all checked'), { name: 'VerifyError' });
    return { result: 'imported', ...done, games: [...games].sort(), worlds: worlds.size, setAside: aside.length, notes: notes.slice(0, 20) };
  } finally { try { db?.close(); } catch { /* done */ } }
}

export const legacyFoldArcade = {
  id: 'legacy-fold-arcade',
  title: 'Carry over what was kept before the vault (saves, worlds, scores, settings)',
  from: 0, to: 1,
  run,
  present: legacyPresent,
};
