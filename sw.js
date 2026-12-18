// Arcade service worker: makes the arcade work offline after the first visit.
// Network first (so a new deploy shows up right away; no-cache skips GitHub Pages'
// 10-minute browser caching), falling back to the cache
// when offline or when the network takes longer than a few seconds.
// The probe has its own service worker under probe/.

const CACHE = 'fold-arcade-v27';
const CORE = [
  './', 'index.html', 'play.html', 'settings.html', 'site.css', 'manifest.webmanifest',
  'kit/kit.js', 'kit/kit.css', 'kit/input.js', 'kit/pad.js', 'kit/layout.js', 'kit/sound.js', 'kit/storage.js', 'kit/fx.js', 'kit/ui.js', 'kit/util.js', 'kit/version.js', 'kit/diagnostics.js', 'kit/updates.js', 'kit/db.js', 'kit/net.js', 'kit/lockstep.js', 'kit/session.js', 'kit/vendor/qr.min.js', 'kit/vendor/three.min.js',
  'games/games.js',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];
const TIMEOUT_MS = 3000;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('fold-arcade-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Update checks (kit/updates.js) must reach the server and must not fill the cache.
  if (url.searchParams.has('check')) return;

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const network = fetch(e.request, { cache: 'no-cache' }).then((res) => {
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    });
    const timeout = new Promise((resolve) => setTimeout(resolve, TIMEOUT_MS));
    try {
      const res = await Promise.race([network, timeout]);
      if (res) return res;
    } catch { /* offline */ }
    const cached = await cache.match(e.request, { ignoreSearch: url.pathname.endsWith('play.html') });
    return cached || network;
  })());
});
