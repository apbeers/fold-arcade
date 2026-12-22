// Offline downloads and updates, group by group: the platform (kit, pages, icons) and each game.
// files.json (tools/precache.mjs) lists each group's files with sizes and content hashes; a group
// is downloaded into a new cache "fa-<group>-<hash>", and only once every file has arrived does
// the "fa-meta" record switch to it (sw.js serves from there). A download that fails halfway
// changes nothing the phone uses: it keeps its complete, working copy, and what did arrive is noted
// (`partial` in the record) so the next try fetches only the rest, even of a newer version.
//
//   const st = await offlineState()             what's on the phone: { groups: { platform, snake, ... } }
//   const m = await fetchManifest()             files.json from the server (throws offline)
//   await syncAll({ onProgress })               download whatever is missing or out of date
//   await syncGroup('snake', m, { onProgress }) one group
//   compare(m, st)                              { platform: 'current' | 'update' | 'missing', ... }
//
// Games depend on the platform, so a game is only updated once the platform is current.

const META = 'fa-meta';
const META_KEY = '__fa/meta.json';
const base = new URL('../', import.meta.url);
const metaURL = new URL(META_KEY, base).href;
const has = () => typeof caches !== 'undefined';

export async function offlineState() {
  if (!has()) return { groups: {} };
  try {
    const res = await (await caches.open(META)).match(metaURL);
    const m = res ? await res.json() : null;
    return m && m.groups ? m : { groups: {} };
  } catch { return { groups: {} }; }
}
async function writeState(st) {
  await (await caches.open(META)).put(metaURL, new Response(JSON.stringify(st), { headers: { 'content-type': 'application/json' } }));
  navigator.serviceWorker?.controller?.postMessage({ type: 'meta' });
}
// Read-change-write of the record, one at a time (groups finish together; two pages may be open).
let chain = Promise.resolve();
function updateState(fn) {
  const step = async () => { const st = await offlineState(); const r = await fn(st); await writeState(st); return r; };
  const locked = () => (navigator.locks ? navigator.locks.request('fa-meta', step) : step());
  const p = chain.then(locked, locked);
  chain = p.catch(() => {});
  return p;
}

export async function fetchManifest({ timeout = 15000 } = {}) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const res = await fetch(new URL(`files.json?check=${Date.now()}`, base), { cache: 'no-store', signal: ctl.signal });
    if (!res.ok) throw new Error(`files.json answered HTTP ${res.status}`);
    return await res.json();
  } finally { clearTimeout(t); }
}

const groupsOf = (m) => ({ platform: m.platform, ...m.games });

export function compare(m, st) {
  const out = {};
  for (const [g, info] of Object.entries(groupsOf(m))) {
    const cur = st.groups[g];
    out[g] = !cur ? 'missing' : cur.hash === info.hash ? 'current' : 'update';
  }
  return out;
}

// Downloads one group. onProgress({ group, done, total }) in bytes. Resolves to 'current' or 'updated'.
const GIVE_UP = 3;
const running = new Map();
export function syncGroup(g, m, { onProgress, concurrency = 4 } = {}) {
  if (!running.has(g)) running.set(g, doSync(g, m, { onProgress, concurrency }).finally(() => running.delete(g)));
  return running.get(g);
}
async function doSync(g, m, { onProgress, concurrency }) {
  const info = groupsOf(m)[g];
  if (!info) throw new Error(`no group ${g}`);
  const st = await offlineState();
  const cur = st.groups[g], part = st.partial?.[g];
  const name = `fa-${g}-${info.hash}`;
  if (cur?.hash === info.hash && await complete(cur.cache, info)) return 'current';
  const files = Object.fromEntries(info.files.map(([p, , h]) => [p, h]));
  // copies on the phone to take unchanged files from: the version in use, and one that didn't finish
  const from = [];
  for (const c of [cur, part]) if (c?.cache && c.cache !== name && c.files) from.push([c.files, await caches.open(c.cache)]);
  const cache = await caches.open(name);
  const total = info.size || 1;
  let done = 0, failed = null, failures = 0;
  onProgress?.({ group: g, done, total });
  // Several files at a time. One failing doesn't stop the others (whatever arrives is kept for the next try);
  // a few do: the connection is gone.
  const each = async (list, fn) => {
    let i = 0;
    await Promise.all(Array.from({ length: concurrency }, async () => {
      while (i < list.length && failures < GIVE_UP) {
        try { await fn(...list[i++]); } catch (e) { failed ||= e; failures++; }
      }
    }));
  };
  const got = (size) => { done += size; onProgress?.({ group: g, done, total }); };
  const missing = [];
  await each(info.files, async (path, size, hash) => {
    const key = new URL(path, base).href;
    if (await cache.match(key)) { got(size); return; }
    for (const [list, c] of from) {
      const res = list[path] === hash && await c.match(key);
      if (res) { await cache.put(key, res); got(size); return; }
    }
    missing.push([path, size, hash]);
  });
  await each(missing, async (path, size, hash) => {
    const res = await fetch(new URL(`${path}?check=${hash}`, base), { cache: 'no-store' });
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    await cache.put(new URL(path, base).href, res);
    got(size);
  });
  const full = failed?.name === 'QuotaExceededError';       // no room: saves need it more than half a download
  await updateState((fresh) => {
    fresh.partial ||= {};
    delete fresh.partial[g];
    if (full) return;
    if (failed) { fresh.partial[g] = { cache: name, files }; return; }   // the version in use stays; the next try carries on from here
    fresh.groups[g] = {
      hash: info.hash, cache: name, size: info.size, rev: info.rev ?? null, sha: info.sha ?? null, date: info.date ?? null, files, at: Date.now(),
    };
  });
  for (const c of failed ? [part] : [cur, part]) if (c?.cache && c.cache !== name) await caches.delete(c.cache);
  if (full) await caches.delete(name);
  if (failed) throw failed;
  return 'updated';
}
async function complete(cacheName, info) {
  try { return (await (await caches.open(cacheName)).keys()).length >= info.files.length; } catch { return false; }
}

// Everything: the platform first, then every game at once. Groups no longer listed are removed.
// Returns { platform: 'current' | 'updated' | Error, <game>: ... }.
export async function syncAll({ manifest, onProgress, only } = {}) {
  if (!has()) return {};
  const m = manifest || await fetchManifest();
  const result = {};
  const run = async (g) => { try { result[g] = await syncGroup(g, m, { onProgress }); } catch (e) { result[g] = e; } };
  await run('platform');
  if (result.platform instanceof Error) return result;
  await Promise.all(Object.keys(m.games).filter((g) => !only || only.includes(g)).map(run));
  if (!only) await cleanup(m, result);
  return result;
}

async function cleanup(m, result) {
  await updateState(async (st) => {
    for (const g of Object.keys(st.groups)) if (g !== 'platform' && !m.games[g]) { await caches.delete(st.groups[g].cache); delete st.groups[g]; }
    for (const g of Object.keys(st.partial || {})) if (g !== 'platform' && !m.games[g]) { await caches.delete(st.partial[g].cache); delete st.partial[g]; }
  });
  // once everything is here, the old single cache of earlier builds can go
  if (Object.values(result).every((r) => !(r instanceof Error))) {
    for (const k of await caches.keys()) if (k.startsWith('fold-arcade-')) await caches.delete(k);
  }
}

// Remove every downloaded copy (Settings → "Download again"); the next launch downloads afresh.
export async function resetOffline() {
  if (!has()) return;
  for (const k of await caches.keys()) if (k.startsWith('fa-') || k.startsWith('fold-arcade-')) await caches.delete(k);
  navigator.serviceWorker?.controller?.postMessage({ type: 'meta' });
}

export const formatBytes = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
