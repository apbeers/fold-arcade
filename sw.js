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

// The phone's storage can stop answering (iOS, after a long sleep): nothing here waits on it for ever.
const STORE_MS = 4000;
const within = (p, ms, why) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(why)), ms); })]).finally(() => clearTimeout(t)); };
let stuck = 0;                  // when it last didn't: the files after that one don't wait their turn to find out
const stored = async (fn) => {
  if (Date.now() - stuck < 10000) throw new Error('storage');
  try { return await within(fn(), STORE_MS, 'storage'); } catch (e) { stuck = Date.now(); throw e; }
};
// Nothing has the page: say so, rather than the browser's own error (or, in an installed app, a black screen)
const NOTHING = `<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Fold Arcade</title>
<style>html { color-scheme: light dark; } body { font: 16px/1.4 system-ui, sans-serif; text-align: center; padding: 30vh 24px 0; } a, button { font: inherit; padding: 10px 20px; margin: 6px; }</style>
<b>This page can’t be opened right now</b><p>Check the internet connection. If you’ve used it offline before, close the app all the way and open it again: your saves are safe.</p>
<button onclick="location.reload()">Try again</button> <button onclick="location.href='./'">Home</button>`;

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
  e.respondWith(page ? answer(e.request, path, page).then(unkept) : answer(e.request, path, page));
});

// A page left isn't to be kept frozen by the browser: on iOS it could hold up the next one's storage (kit/leaving.js).
function unkept(res) {
  if (res.type === 'opaqueredirect' || res.redirected) return res;
  const headers = new Headers(res.headers);
  headers.set('Cache-Control', 'no-store');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}
async function answer(request, path, page) {
  try { return await fromPhone(path) || await fromNet(request, path, page); } catch (err) {
    if (request.mode === 'navigate') return new Response(NOTHING, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    throw err;
  }
}
async function fromPhone(path) {
  try {
    await stored(() => metaReady);
    const name = meta.groups?.[groupOf(path)]?.cache;
    return name ? await stored(async () => (await caches.open(name)).match(new URL(path, scope).href)) : null;
  } catch { metaReady = loadMeta(); return null; }       // (asked anew for the next file; this one from the network)
}
async function fromNet(request, path, page) {
  const key = new URL(path, scope).href;
  // Not downloaded (yet): the network, with a copy for offline.
  try {
    const res = await Promise.race([
      fetch(request),
      new Promise((_, no) => setTimeout(() => no(new Error('timeout')), TIMEOUT_MS)),
    ]);
    if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(RUNTIME).then((c) => c.put(page ? key : request, copy)).catch(() => {}); }
    return res;
  } catch (err) {
    const old = await stored(async () => (await (await caches.open(RUNTIME)).match(page ? key : request, { ignoreSearch: page }))
      || (await caches.match(key, { ignoreSearch: page }))
      || (await caches.match(request, { ignoreSearch: page })));
    if (old) return old;
    throw err;
  }
}
