// Arcade service worker: makes the arcade work offline after the first visit.
// Network first (so a new deploy shows up right away; no-cache skips GitHub Pages'
// 10-minute browser caching), falling back to the cache
// when offline or when the network takes longer than a few seconds.
// The probe has its own service worker under probe/.

const CACHE = 'fold-arcade-v34';
const CORE = [
  './', 'index.html', 'play.html', 'settings.html', 'site.css', 'manifest.webmanifest',
  'kit/kit.js', 'kit/kit.css', 'kit/input.js', 'kit/pad.js', 'kit/layout.js', 'kit/sound.js', 'kit/music.js', 'kit/storage.js', 'kit/fx.js', 'kit/ui.js', 'kit/util.js', 'kit/version.js', 'kit/diagnostics.js', 'kit/updates.js', 'kit/db.js', 'kit/achievements.js', 'kit/backup.js', 'kit/net.js', 'kit/lockstep.js', 'kit/session.js', 'kit/vendor/qr.min.js', 'kit/vendor/three.min.js',
  'games/games.js',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];
// Every game's files (tools/precache.mjs writes this list), cached too so all games work offline.
const GAME_FILES = [
  'games/breakout/game.js',
  'games/breakout/thumb.png',
  'games/cragmoor/actions.js',
  'games/cragmoor/ambient.js',
  'games/cragmoor/atmos.js',
  'games/cragmoor/bees.js',
  'games/cragmoor/combat.js',
  'games/cragmoor/creatures.js',
  'games/cragmoor/defs.js',
  'games/cragmoor/farm.js',
  'games/cragmoor/fishing.js',
  'games/cragmoor/game.js',
  'games/cragmoor/gen.js',
  'games/cragmoor/goals.js',
  'games/cragmoor/guide.js',
  'games/cragmoor/inventory.js',
  'games/cragmoor/mapview.js',
  'games/cragmoor/mesh.js',
  'games/cragmoor/mobs.js',
  'games/cragmoor/noise.js',
  'games/cragmoor/physics.js',
  'games/cragmoor/player.js',
  'games/cragmoor/post.js',
  'games/cragmoor/render.js',
  'games/cragmoor/screens.js',
  'games/cragmoor/sounds.js',
  'games/cragmoor/state.js',
  'games/cragmoor/structures.js',
  'games/cragmoor/switches.js',
  'games/cragmoor/textures.js',
  'games/cragmoor/thumb.png',
  'games/cragmoor/title.js',
  'games/cragmoor/together.js',
  'games/cragmoor/vault.js',
  'games/cragmoor/weather.js',
  'games/cragmoor/wool.js',
  'games/cragmoor/worker.js',
  'games/cragmoor/world.js',
  'games/cragmoor/worlds.js',
  'games/karts/game.js',
  'games/karts/race.js',
  'games/karts/thumb.png',
  'games/karts3d/game.js',
  'games/karts3d/thumb.png',
  'games/knockabout/ai.js',
  'games/knockabout/draw.js',
  'games/knockabout/fighters.js',
  'games/knockabout/game.js',
  'games/knockabout/sim.js',
  'games/knockabout/stages.js',
  'games/knockabout/thumb.png',
  'games/rivet/draw.js',
  'games/rivet/game.js',
  'games/rivet/levels.js',
  'games/rivet/scenery.js',
  'games/rivet/sim.js',
  'games/rivet/sprites.js',
  'games/rivet/thumb.png',
  'games/rivet/vfx.js',
  'games/snake/game.js',
  'games/snake/thumb.png',
  'games/strumline/chart.js',
  'games/strumline/game.js',
  'games/strumline/songs.js',
  'games/strumline/thumb.png',
  'games/trucks/game.js',
  'games/trucks/thumb.png',
];
const TIMEOUT_MS = 3000;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(CORE).then(() => Promise.all(GAME_FILES.map((f) => c.add(f).catch(() => {})))))
    .then(() => self.skipWaiting()));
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
