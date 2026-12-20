// The save slot (k.save) and big k.store values, kept in IndexedDB instead of localStorage: no frame stall
// writing a big save, no 5 MB limit, and every write checked. storage.js keeps the save logic (versions,
// conversions, kept copies); this is where it's stored. kit.js opens it before the game starts
// (openSaves), so reads stay synchronous: everything is read into memory once, and writes go to memory at
// once and to IndexedDB in the background.
//
// Records ("@save/<id>/…" in the arcade's database, db.js kitDB):
//   a, b        the save, alternately: { n, v, at, json } or { n, v, at, gz } (gzip, over 192 KB). A write
//               goes to the slot that isn't the last good one, is read back and checked, and only then
//               becomes the good one (ptr), so an interrupted write never loses the save before it. Opening
//               takes the newest slot that reads whole.
//   ptr         { slot, n, at } the last good slot, or { cleared: true, n, at } after k.save.clear()
//   kept.v<N>, backup.v<N>   storage.js's copies ({ json })
//   broken.<a|b>, corrupt.ls  a copy that couldn't be read, kept aside, never used or dropped
//   "@store/<id>/<key>"       a k.store value over 48 KB ({ json }); localStorage holds { $idb: bytes }
// localStorage keeps a small index ("<id>.save.idb": { n, v, at, bytes } or { cleared, n, at }) for the home
// screen's "game in progress", and "<id>.save.moved" once the old localStorage save was copied in.
//
// Moving old saves: a localStorage save newer than IndexedDB's (every save from before, a session without
// IndexedDB, one brought back from the cloud) is copied in, read back, and only then marked moved. The
// localStorage copy is never deleted for that: it stays as a fallback (removed only by k.save.clear()). One
// that can't be read is copied aside. If copying fails, the game uses localStorage this session, as before.

import { kitDB } from './db.js';
import { storageFailed, storageOk } from './health.js';
import { noteProblem } from './problems.js';

const ROOT = 'fold-arcade.';
const COMPRESS_OVER = 192 * 1024;
export const BIG_STORE = 48 * 1024;
const live = new Map();          // game id -> its open backend (online.js reads the save from it)

const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, text) => { try { localStorage.setItem(k, text); return true; } catch { return false; } };
const lsDel = (k) => { try { localStorage.removeItem(k); } catch { /* blocked */ } };
const lsJSON = (k) => { try { return JSON.parse(lsGet(k) || 'null'); } catch { return null; } };
const lsKeys = (prefix) => { try { return Object.keys(localStorage).filter((k) => k.startsWith(prefix)); } catch { return []; } };

const canGzip = () => typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';
const pipe = async (data, T) => new Response(new Blob([data]).stream().pipeThrough(new T('gzip')));
const gzip = async (text) => new Uint8Array(await (await pipe(text, CompressionStream)).arrayBuffer());
const gunzip = async (bytes) => (await pipe(bytes, DecompressionStream)).text();
async function recText(rec) {
  if (!rec) return null;
  if (typeof rec.json === 'string') return rec.json;
  if (rec.gz && canGzip()) return gunzip(rec.gz);
  return null;
}
function parseSave(text) {
  try { const s = JSON.parse(text); return s && typeof s === 'object' && typeof s.v === 'number' ? s : null; } catch { return null; }
}
const verifyError = () => Object.assign(new Error('The save didn’t read back whole'), { name: 'SaveVerifyError' });

// What's saved for a game, read only (nothing written): the newest whole save from IndexedDB or
// localStorage, as text, or null. For pages without the game open (online.js, Settings).
export async function peekSave(id) {
  const key = `${ROOT}${id}.save`;
  if (live.has(id)) return live.get(id).slotText();
  let st = null;
  if (kitDB.ok()) { try { st = await readState(id); } catch { st = null; } }
  const legacy = lsGet(key), ls = legacy && parseSave(legacy);
  if (ls && (!st?.best || (ls.at || 0) > (st.best.s.at || 0)) && (ls.at || 0) > (st?.clearedAt || 0)) return legacy;
  return st?.best?.text ?? null;
}

async function readState(id) {
  const P = `@save/${id}/`;
  const rows = new Map(await kitDB.entries(P, 6000));
  const idx = lsJSON(`${ROOT}${id}.save.idb`), ptr = rows.get(P + 'ptr') || null;
  let best = null;
  const broken = [];
  for (const slot of ['a', 'b']) {
    const rec = rows.get(P + slot);
    if (!rec) continue;
    let text = null;
    try { text = await recText(rec); } catch { text = null; }
    const s = text != null && parseSave(text);
    if (!s) { broken.push([slot, rec]); continue; }
    if (!best || rec.n > best.n) best = { n: rec.n, slot, text, s };
  }
  const clearedN = Math.max(ptr?.cleared ? ptr.n : -1, idx?.cleared ? idx.n : -1);
  const clearedAt = Math.max(ptr?.cleared ? ptr.at || 0 : 0, idx?.cleared ? idx.at || 0 : 0);
  if (best && best.n <= clearedN) best = null;
  const n = Math.max(best?.n || 0, ptr?.n || 0, idx?.n || 0, clearedN);
  return { P, rows, best, broken, clearedAt, n };
}

// Open a game's saves before it starts. Resolves to the backend storage.js uses, or null to keep using
// localStorage (no IndexedDB, or it failed: noted in Copy report).
export async function openSaves(id) {
  if (!kitDB.ok()) return null;
  const key = `${ROOT}${id}.save`;
  let st;
  try { st = await readState(id); } catch (e) { noteProblem(id, `Saves read from the older place this time: ${e?.name || e}`); return null; }
  const { P, rows } = st;
  const b = makeBackend(id, { n: st.n, good: st.best?.slot || null, mem: new Map(), big: new Map() });
  for (const [slot, rec] of st.broken) if (!rows.has(`${P}broken.${slot}`)) await kitDB.put(`${P}broken.${slot}`, rec).catch(() => {});
  if (st.best) b.mem.set(key, st.best.text);
  for (const [k, rec] of rows) {
    const m = /^(kept|backup)\.v(\d+)$/.exec(k.slice(P.length));
    if (!m) continue;
    const text = await recText(rec).catch(() => null);
    if (text != null) b.mem.set(`${key}.${m[1]}.v${m[2]}`, text);
  }
  try { for (const [k, rec] of await kitDB.entries(`@store/${id}/`, 6000)) if (typeof rec?.json === 'string') b.big.set(k.slice(`@store/${id}/`.length), rec.json); } catch { /* read from localStorage stubs: fallback values */ }

  // localStorage: the save from before (or written there since), copied in when it's the newest
  const legacy = lsGet(key);
  if (legacy != null) {
    const s = parseSave(legacy);
    if (!s) {
      if (!rows.has(`${P}corrupt.ls`)) await kitDB.put(`${P}corrupt.ls`, { text: legacy, at: Date.now() }).catch(() => {});
    } else if ((!st.best || (s.at || 0) > (st.best.s.at || 0)) && (s.at || 0) > st.clearedAt) {
      if (!(await b.writeNow(legacy, s))) return null;      // couldn't copy it: localStorage stays the save, as before
      b.mem.set(key, legacy);
      lsSet(`${key}.moved`, JSON.stringify({ at: Date.now(), n: b.n }));
    }
  }
  // its kept and backup copies (the localStorage ones stay too)
  for (const k of lsKeys(`${key}.`)) {
    const m = /\.(kept|backup)\.v(\d+)$/.exec(k);
    if (!m || b.mem.has(k)) continue;
    const text = lsGet(k);
    if (text == null) continue;
    b.mem.set(k, text);
    const at = `${P}${m[1]}.v${m[2]}`;
    try { await kitDB.put(at, { json: text, at: Date.now() }); if ((await kitDB.get(at))?.json?.length !== text.length) throw verifyError(); } catch { /* still in localStorage */ }
  }
  live.set(id, b);
  return b;
}

function makeBackend(id, st) {
  const P = `@save/${id}/`, key = `${ROOT}${id}.save`;
  const sub = (k) => k.slice(key.length + 1);
  let pending = null, writing = null, fails = 0;

  async function writeSlot(job) {
    if (job.clear) {
      await kitDB.put(P + 'ptr', { cleared: true, n: job.n, at: job.at });
      await kitDB.del(P + 'a'); await kitDB.del(P + 'b');
      st.good = null;
      return;
    }
    const slot = st.good === 'a' ? 'b' : 'a';
    const rec = { n: job.n, v: job.v, at: job.at };
    // (not while the page is hidden: iOS may freeze it any moment, so the write must start at once, with no await before it)
    const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
    if (job.text.length > COMPRESS_OVER && canGzip() && !hidden) rec.gz = await gzip(job.text); else rec.json = job.text;
    await kitDB.put(P + slot, rec);
    const back = await kitDB.get(P + slot);
    if (!back || back.n !== rec.n || (rec.json != null ? back.json?.length !== rec.json.length : back.gz?.byteLength !== rec.gz.byteLength)) throw verifyError();
    st.good = slot;
    await kitDB.put(P + 'ptr', { slot, n: rec.n, at: rec.at });
  }
  function pump() {
    if (writing) return writing;
    writing = (async () => {
      while (pending) {
        const job = pending;
        pending = null;
        try {
          await writeSlot(job);
          fails = 0;
          storageOk(id, key);
          if (!job.clear) lsSet(`${key}.idb`, JSON.stringify({ n: job.n, v: job.v, at: job.at, bytes: job.text.length }));
        } catch (e) {
          fails++;
          storageFailed(id, key, e);
          if (!pending) pending = job;
          // still failing: the older place as well (localStorage, as saves were kept before); opening takes the newest
          if (fails === 3 && !job.clear) lsSet(key, job.text);
          await new Promise((r) => setTimeout(r, Math.min(60e3, 1000 * 2 ** fails)));
        }
      }
      writing = null;
    })();
    return writing;
  }
  function queue(job) {
    job.n = ++st.n;
    pending = job;
    lsSet(`${key}.idb`, JSON.stringify(job.clear ? { cleared: true, n: job.n, at: job.at } : { n: job.n, v: job.v, at: job.at, bytes: job.text.length, pending: true }));
    pump();
  }
  function plain(k, text) {
    const at = P + sub(k);
    kitDB.put(at, { json: text, at: Date.now() }).then(() => storageOk(id, k), (e) => {
      if (lsSet(k, text)) storageOk(id, k); else storageFailed(id, k, e);       // its older place will do
    });
  }

  return {
    mem: st.mem, big: st.big,
    get n() { return st.n; },
    // storage.js's view: LS-style keys, values parsed
    get(k, fallback = null) {
      const t = st.mem.get(k);
      if (t == null) return fallback;
      try { return JSON.parse(t); } catch { return fallback; }
    },
    set(k, value) {
      const text = JSON.stringify(value);
      st.mem.set(k, text);
      if (k === key) queue({ v: value?.v, at: value?.at || Date.now(), text });
      else plain(k, text);
      return true;
    },
    remove(k) {
      st.mem.delete(k);
      if (k === key) { queue({ clear: true, at: Date.now() }); lsDel(key); return; }
      kitDB.del(P + sub(k)).catch(() => {});
      lsDel(k);
    },
    keys(prefix) { return [...st.mem.keys()].filter((k) => k.startsWith(prefix)); },
    slotText: () => st.mem.get(key) ?? null,
    // Resolves once every save written so far has landed (or is being retried).
    flushed: () => writing || Promise.resolve(),
    async writeNow(text, s) {
      try { await writeSlot({ n: ++st.n, v: s.v, at: s.at || Date.now(), text }); lsSet(`${key}.idb`, JSON.stringify({ n: st.n, v: s.v, at: s.at, bytes: text.length })); return true; }
      catch (e) { noteProblem(id, `The save couldn’t be moved to the bigger storage yet (kept where it was): ${e?.name || e}`); return false; }
    },
    // big k.store values
    bigGet(k) { return st.big.get(k) ?? null; },
    bigSet(k, text) {
      st.big.set(k, text);
      return kitDB.put(`@store/${id}/${k}`, { json: text, at: Date.now() });
    },
    bigDel(k) { st.big.delete(k); kitDB.del(`@store/${id}/${k}`).catch(() => {}); },
  };
}

// Put a save back from a backup (archive.js, backup.js), replacing the one in use: written as the next copy
// (the one it replaces stays as the other), read back, then made the good one. k: the save's key or a kept /
// backup copy's ("fold-arcade.<id>.save.kept.v2"). The older localStorage copy is removed, so it can't win
// over what was put back. Throws if it can't be written.
export async function restoreSave(id, k, text) {
  const key = `${ROOT}${id}.save`;
  if (!kitDB.ok() || live.has(id)) { if (!lsSet(k, text)) throw new Error('The phone’s storage is full: the backup couldn’t all be put back'); return; }
  const P = `@save/${id}/`;
  if (k !== key) {
    const m = /\.(kept|backup)\.v(\d+)$/.exec(k);
    if (m) await kitDB.put(`${P}${m[1]}.v${m[2]}`, { json: text, at: Date.now() });
    return;
  }
  const s = parseSave(text);
  if (!s) throw new Error('That backup file is damaged');
  const st = await readState(id);
  const n = st.n + 1, slot = st.best?.slot === 'a' ? 'b' : 'a';
  await kitDB.put(P + slot, { n, v: s.v, at: s.at, json: text });
  if ((await kitDB.get(P + slot))?.json?.length !== text.length) throw verifyError();
  await kitDB.put(P + 'ptr', { slot, n, at: s.at });
  lsSet(`${key}.idb`, JSON.stringify({ n, v: s.v, at: s.at, bytes: text.length }));
  lsDel(key);
}
