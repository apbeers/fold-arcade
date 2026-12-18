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
const ONLINE = /^https:\/\/fold-arcade(-[0-9a-f]+)?\.herokuapp\.com\//;   // ONLINE_URL in kit/online.js

async function launch({ gl = false, args = [] } = {}) {
  // gl: software WebGL, for the 3D game (slow, but renders). args: more Chromium flags.
  return chromium.launch({ args: [...(gl ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []), ...args] });
}

// o: { duo, standalone, inner (fake innerHeight), desktop, sw (allow service workers), ua (user agent), dpr }
async function page(browser, viewport = DUO_OPEN, o = { duo: true }) {
  const ctx = await browser.newContext({
    viewport, hasTouch: !o.desktop, isMobile: !o.desktop, deviceScaleFactor: o.dpr || 1,
    ...(o.ua ? { userAgent: o.ua } : {}),
    serviceWorkers: o.sw ? 'allow' : 'block',
  });
  await ctx.addInitScript((o) => {
    if (o.duo) {
      Object.defineProperty(screen, 'width', { get: () => 466 });
      Object.defineProperty(screen, 'height', { get: () => 678 });
      Object.defineProperty(window, 'devicePixelRatio', { get: () => 3 });
    }
    if (o.standalone) Object.defineProperty(navigator, 'standalone', { get: () => true });
    if (o.inner) Object.defineProperty(window, 'innerHeight', { get: () => o.inner });
  }, o);
  // The real online server (kit/online.js) is never reached from tests: no accounts made by test runs.
  // Tests of online play route the API themselves (browser/online.cjs).
  await ctx.route(ONLINE, (r) => r.abort());
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  p.on('console', (m) => {
    // build.json is missing locally (the deploy writes it): that 404 is expected. So is the online server, unreachable.
    if (m.type() === 'error' && !/build\.json|404/.test(m.text()) && !ONLINE.test(m.location()?.url || '')) p.errors.push('console: ' + m.text());
  });
  return { ctx, p };
}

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

module.exports = { BASE, OUT, DUO_OPEN, launch, page, menu, check, done };
