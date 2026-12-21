// Shared Playwright setup for the browser tests: an iPhone Duo, open, as Chromium can
// fake it (viewport 669x951, screen 466x678 at 3x, which is how the kit recognises it).
// The local server must be running: tools/test-server.sh start (run.sh does this).

const { chromium } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');

const BASE = process.env.FOLD_BASE || 'http://localhost:8765/';
const OUT = path.join(__dirname, '..', 'out');      // screenshots (gitignored)
fs.mkdirSync(OUT, { recursive: true });

const DUO_OPEN = { width: 669, height: 951 };

async function launch({ gl = false, args = [] } = {}) {
  // gl: software WebGL, for the 3D game (slow, but renders). args: more Chromium flags.
  return chromium.launch({ args: [...(gl ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []), ...args] });
}

// o: { duo, standalone, inner (fake innerHeight), desktop, sw (allow service workers), ua (user agent), dpr,
//      quality (let Auto graphics quality, kit/quality.js, change levels: software WebGL misses every frame, so
//      by default it measures but keeps its level) }
async function page(browser, viewport = DUO_OPEN, o = { duo: true }) {
  const ctx = await browser.newContext({
    viewport, hasTouch: !o.desktop, isMobile: !o.desktop, deviceScaleFactor: o.dpr || 1,
    ...(o.ua ? { userAgent: o.ua } : {}),
    serviceWorkers: o.sw ? 'allow' : 'block',
  });
  await ctx.addInitScript((o) => {
    if (!o.quality) window.__FA_QUALITY_STILL__ = true;
    if (o.duo) {
      Object.defineProperty(screen, 'width', { get: () => 466 });
      Object.defineProperty(screen, 'height', { get: () => 678 });
      Object.defineProperty(window, 'devicePixelRatio', { get: () => 3 });
    }
    if (o.standalone) Object.defineProperty(navigator, 'standalone', { get: () => true });
    if (o.inner) Object.defineProperty(window, 'innerHeight', { get: () => o.inner });
  }, o);
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  p.on('console', (m) => {
    // build.json is missing locally (the deploy writes it): that 404 is expected.
    if (m.type() === 'error' && !/build\.json|404/.test(m.text())) p.errors.push('console: ' + m.text());
  });
  return { ctx, p };
}

// Wait until the page has drawn two more frames: the kit runs the game's steps in each frame, so a
// key pressed before this has been seen by the game.
const frame = (p) => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
// Press a key (n times), each press seen by the game before the next.
async function press(p, key, n = 1) { for (let i = 0; i < n; i++) { await p.keyboard.press(key); await frame(p); } }
// After opening play.html: wait until the game is running (the kit makes #fa-game's canvas once the
// game's code has loaded and started).
async function gameReady(p, ms = 20000) {
  await until(() => p.evaluate(() => !!document.querySelector('#fa-game canvas') || !!document.getElementById('fa-block')?.textContent), ms);
  await frame(p);
}
// Poll fn (async, truthy when done) until it is, or ms pass; returns its last value.
async function until(fn, ms = 10000, every = 100) {
  const end = Date.now() + ms;
  let v;
  while (!(v = await fn().catch(() => null)) && Date.now() < end) await new Promise((r) => setTimeout(r, every));
  return v;
}
// The game's save as it landed on the phone (kit/saves.js: IndexedDB, the last good slot; else the older
// localStorage save), as JSON text, or null.
const savedGame = (p, g) => p.evaluate(async (g) => {
  const { kitDB } = await import('./kit/db.js');
  const ptr = await kitDB.get(`@save/${g}/ptr`);
  const rec = ptr && !ptr.cleared ? await kitDB.get(`@save/${g}/${ptr.slot}`) : null;
  if (rec?.json) return rec.json;
  if (rec?.gz) return new Response(new Blob([rec.gz]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  return ptr?.cleared ? null : localStorage.getItem(`fold-arcade.${g}.save`);
}, g);

// The pause menu's text, or 'closed'.
const menu = (p) => p.evaluate(() => {
  const m = document.getElementById('fa-menu');
  return m.hidden ? 'closed' : m.innerText.replace(/\n+/g, ' | ');
});

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}
function done() {
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exitCode = failed ? 1 : 0;
}

module.exports = { BASE, OUT, DUO_OPEN, launch, page, menu, check, done, frame, press, until, gameReady, savedGame };
