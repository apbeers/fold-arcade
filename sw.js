// Arcade service worker: serves every page, kit file and game from the phone's own storage, so
// the whole arcade works offline (airplane mode included) once it has been downloaded.
//
// What's downloaded, and when, is decided by the page (kit/offline.js), not here: it reads
// files.json (written by tools/precache.mjs), downloads the platform and each game into a cache
// of its own ("fa-<group>-<hash>"), and records which cache holds each group in the "fa-meta"
// cache. This worker only answers requests:
//   1. the current cache of the file's group (platform, or the game whose folder it's in)
//   2. otherwise the network (and a copy kept in "fa-runtime" for next time)
//   3. offline: "fa-runtime", then any older cache that has it
// Update checks (?check=...) always go to the network. Old builds' caches ("fold-arcade-v*") are
// kept as a last resort until offline.js has finished its first full download, then removed.
//
// The probe has its own service worker under probe/.

const META = 'fa-meta';
const META_KEY = '__fa/meta.json';
const RUNTIME = 'fa-runtime';
const TIMEOUT_MS = 8000;
const scope = new URL(self.registration.scope);

let meta = null;
async function loadMeta() {
  try {
    const res = await (await caches.open(META)).match(new URL(META_KEY, scope));
    meta = res ? await res.json() : { groups: {} };
  } catch { meta = { groups: {} }; }
  return meta;
}
let metaReady = loadMeta();

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('message', (e) => { if (e.data?.type === 'meta') metaReady = loadMeta(); });

// "games/<id>/..." belongs to that game, except the home screen pictures and games.js.
function groupOf(path) {
  const m = /^games\/([^/]+)\/(.+)$/.exec(path);
  return m && m[2] !== 'thumb.png' ? m[1] : 'platform';
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  if (url.searchParams.has('check')) return;   // update checks and downloads: always the network
  let path = decodeURIComponent(url.pathname.slice(scope.pathname.length));
  if (path === '' || path.endsWith('/')) path += 'index.html';
  const page = path.endsWith('.html');
  e.respondWith(answer(e.request, path, page));
});

async function answer(request, path, page) {
  await metaReady;
  const key = new URL(path, scope).href;
  const name = meta.groups?.[groupOf(path)]?.cache;
  if (name) {
    const hit = await (await caches.open(name)).match(key);
    if (hit) return hit;
  }
  // Not downloaded (yet): the network, with a copy for offline.
  try {
    const res = await Promise.race([
      fetch(request),
      new Promise((_, no) => setTimeout(() => no(new Error('timeout')), TIMEOUT_MS)),
    ]);
    if (res.ok && res.type === 'basic') (await caches.open(RUNTIME)).put(page ? key : request, res.clone()).catch(() => {});
    return res;
  } catch (err) {
    const runtime = await caches.open(RUNTIME);
    const old = (await runtime.match(page ? key : request, { ignoreSearch: page }))
      || (await caches.match(key, { ignoreSearch: page }))
      || (await caches.match(request, { ignoreSearch: page }));
    if (old) return old;
    throw err;
  }
}
