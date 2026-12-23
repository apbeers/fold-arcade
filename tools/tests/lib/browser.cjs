// Shared Playwright setup for the browser tests: an iPhone Duo, open, as Chromium can
// fake it (viewport 669x951, screen 466x678 at 3x, which is how the kit recognises it).
// The local server must be running: tools/test-server.sh start (run.sh starts its own and sets FOLD_BASE).
// Tests that go through every game take the list from lib/games.mjs.

const { chromium } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');

const OUT = path.join(__dirname, '..', 'out');      // screenshots (gitignored)
fs.mkdirSync(OUT, { recursive: true });
// This checkout's server: FOLD_BASE (run.sh sets it), else the one tools/test-server.sh started for this
// checkout (its port in out/test-server.port). Each git worktree has its own, on its own port.
const ROOT = path.resolve(__dirname, '..', '..', '..');
const ownPort = () => { try { return fs.readFileSync(path.join(OUT, 'test-server.port'), 'utf8').trim(); } catch { return ''; } };
const BASE = process.env.FOLD_BASE || (ownPort() ? `http://127.0.0.1:${ownPort()}/` : 'http://127.0.0.1:8765/');
// Before the first page: the server answers and serves this checkout (it writes its root's path to
// out/server-root.txt; a server serving another worktree has another path there, or none).
let served = null;
function checkServer() {
  return served ||= (async () => {
    const local = /^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(BASE);
    if (!local) return;                            // FOLD_BASE elsewhere: the caller's choice
    let text = null;
    try { const r = await fetch(BASE + 'tools/tests/out/server-root.txt'); text = r.ok ? (await r.text()).trim() : `(HTTP ${r.status})`; } catch { text = null; }
    if (text === ROOT) return;
    console.error(text === null ? `FAIL  no test server at ${BASE}: run tools/test-server.sh start (or tools/tests/run.sh)`
      : `FAIL  the server at ${BASE} serves another checkout (${text}), not ${ROOT}: run tools/test-server.sh start here`);
    process.exit(1);
  })();
}

const DUO_OPEN = { width: 669, height: 951 };

// Settings: open every section that folds up (kit/fold.js), so what is in them can be seen and tapped.
async function openFolds(p) {
  await p.waitForSelector('.fa-fold-head');
  await p.evaluate(() => { for (const b of document.querySelectorAll('.fa-fold-head[aria-expanded="false"]')) b.click(); });
  await p.waitForTimeout(300);
}

async function launch({ gl = false, args = [] } = {}) {
  await checkServer();
  // gl: software WebGL, for the 3D games (slow, but renders; 2D canvases stay off it, or a slow machine takes
  // seconds for each of their frames too; and the page is put together without it: on some of GitHub's machines that
  // alone kept a whole CPU busy, and every page crawled). args: more Chromium flags.
  return chromium.launch({ args: [...(gl ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-accelerated-2d-canvas', '--disable-gpu-rasterization', '--disable-gpu-compositing'] : []), ...args] });
}

// o: { duo, standalone, inner (fake innerHeight), desktop, sw (allow service workers), ua (user agent), dpr,
//      fast3d (Cragmoor draws without Shaders and Shadows, through its _debug.force (quality.js): software
//      WebGL draws a frame in about 1 s instead of 4, so waiting on the game takes a quarter of the time;
//      at 1x resolution, under half a second; and only every third frame is drawn.
//      Only for tests that don't check those looks.
//      It starts at Graphics Low (low, below). An object instead of true draws every frame, with just those parts set;
//      draws: 'asked' (3D games): the 3D view is drawn only when the test asks, draw3d(p) (before a screenshot or
//      a check of what is drawn). For tests of what the game does, not how it looks: software WebGL takes a
//      CPU core most of a second for each frame drawn, so a test that lets every frame draw spends its time
//      (and, side by side with others, everyone's) drawing pictures nobody looks at, and every wait on the game
//      waits on them. The game runs and lays out its frame (R.frame) as ever; draw3d(p, Infinity) draws all again.
//      low: Cragmoor starts with Graphics set to Low, as a player can (2 s less for each start here). For tests that
//      don't look at its pictures;
//      askModel: get Ask's 17 MB in the background, as a phone does (kit/ask-ahead.js); else the page says it saves data;
//      quality: let Auto graphics quality (kit/quality.js) change levels: software WebGL misses every frame,
//      so by default it measures but stays at its start, and the looks a test sets are the ones drawn) }
async function page(browser, viewport = DUO_OPEN, o = { duo: true }) {
  const ctx = await browser.newContext({
    viewport, hasTouch: !o.desktop, isMobile: !o.desktop, deviceScaleFactor: o.dpr || 1,
    ...(o.ua ? { userAgent: o.ua } : {}),
    serviceWorkers: o.sw ? 'allow' : 'block',
  });
  if (o.low || o.fast3d) for (const kind of ['phone', 'computer']) await ctx.addInitScript(([k, v]) => { try { if (!localStorage.getItem(k)) localStorage.setItem(k, v); } catch { /* no storage: as it is */ } }, smallRecord('cragmoor', 'settings', `graphics.${kind}`, { mode: 'low' }));
  await ctx.addInitScript((o) => {
    window.__FA_TEST__ = {};      // the kit puts the running game's k in it
    if (!o.quality) window.__FA_QUALITY_STILL__ = true;
    if (!o.askModel) Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true } });
    // the phone's stand-ins; each gives the browser's own value again while asComputer(p) has made the page a computer's
    const fake = (obj, name, value) => {
      const d = Object.getOwnPropertyDescriptor(obj, name) || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(obj), name);
      Object.defineProperty(obj, name, { get() { return window.__faComputer ? d?.get?.call(this) : value; }, configurable: true });
    };
    if (o.duo) { fake(screen, 'width', 466); fake(screen, 'height', 678); fake(window, 'devicePixelRatio', 3); }
    if (o.standalone) fake(navigator, 'standalone', true);
    if (o.inner) fake(window, 'innerHeight', o.inner);
    // and draws the 3D world at 1x instead of the kit's 2x (half the time again; the kit sets 2x back
    // whenever the layout changes, so keep at it)
    if (o.draws === 'asked' && /[?&]g=cragmoor\b/.test(location.search)) {
      if (!(window.__faDraws > 0)) window.__faDraws = 0;
      // (before the game makes its Renderer: its first frame, every shader compiled, takes seconds here)
      import('/games/cragmoor/render.js').then(({ Renderer: { prototype: R } }) => {
        const draw = R.render;
        R.render = function (...a) { if (window.__faDraws > 0) { window.__faDraws--; return draw.apply(this, a); } };
      }).catch(() => {});
    }
    // the other 3D games: their WebGL calls that draw (and clear) do nothing but in the frames asked for, so the
    // last picture stays up
    else if (o.draws === 'asked') {
      if (!(window.__faDraws > 0)) window.__faDraws = 0;
      const get = HTMLCanvasElement.prototype.getContext, raf = window.requestAnimationFrame.bind(window);
      let now = false, asked = false;
      HTMLCanvasElement.prototype.getContext = function (kind, ...a) {
        const gl = get.call(this, kind, ...a);
        if (gl && /^webgl/.test(kind) && !gl.faAsked) {
          gl.faAsked = true;
          for (const f of ['clear', 'drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
            const real = gl[f]?.bind(gl);
            if (real) gl[f] = (...b) => { if (now) { asked = true; real(...b); } };
          }
        }
        return gl;
      };
      window.requestAnimationFrame = (fn) => raf((t) => {
        now = window.__faDraws > 0; asked = false;
        try { fn(t); } finally { if (asked) window.__faDraws--; now = false; }
      });
    }
    if (o.fast3d && /[?&]g=cragmoor\b/.test(location.search)) setInterval(async () => {
      if (!document.querySelector('canvas.fa-gl')) return;   // the game's module is loaded by now
      const d = (await import('/games/cragmoor/game.js'))._debug, R = d?.R;
      if (d && !d.forced) { d.forced = true; Object.assign(d.force, o.fast3d === true ? { shaders: false, shadows: false } : o.fast3d); }
      if (R?.renderer && R.renderer.getPixelRatio() > 1) R.renderer.setPixelRatio(1);
      // fast3d: true also draws every third frame only (the game still runs every frame): each drawn
      // frame costs a CPU core most of a second here, and the tests run side by side
      if (R && o.fast3d === true && !R.thinned) {
        const draw = R.render; let n = 0;
        R.render = function (...a) { if (n++ % 3 === 0) return draw.apply(this, a); };
        R.thinned = true;
      }
    }, 250);
  }, o);
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  p.on('console', (m) => {
    // build.json is missing locally (the deploy writes it): that 404 is expected.
    if (m.type() === 'error' && !/build\.json|404/.test(m.text())) p.errors.push(`console: ${m.text()}${/^Failed to load/.test(m.text()) ? ` ${m.location().url}` : ''}`);
  });
  return { ctx, p };
}

// Wait until the page has drawn two more frames: the kit runs the game's steps in each frame, so a
// key pressed before this has been seen by the game. Better than a fixed wait, which a slow (busy or
// software-WebGL) frame can outlast.
const frame = (p) => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
// A page of the arcade is open and has stopped moving (kit/motion.js): before measuring where things are.
const settled = (p) => until(() => p.evaluate(() => document.readyState === 'complete' && document.body && !document.getElementById('fa-opening') && !document.getAnimations().some((a) => a.effect.target === document.body)
  && getComputedStyle(document.body).visibility === 'visible' && getComputedStyle(document.body).opacity === '1').catch(() => false), 15000, 30);
// page(..., { draws: 'asked' }): draw Cragmoor's 3D view n more times (Infinity: every frame from now on), and
// wait until they're drawn and shown (a screenshot after this shows them).
async function draw3d(p, n = 1) {
  await p.evaluate((n) => { window.__faDraws = n; }, n);
  if (n !== Infinity) await until(() => p.evaluate(() => !(window.__faDraws > 0)), 60000, 50);
  await frame(p);
}
// Turn an open page into a computer's (1440 × 900, no stand-ins for a phone, the kit's desktop layout: ?layout=desktop,
// which the kit reads at every layout) and back (on false: the viewport given, the layout the kit picks), without
// starting the game again: a test checks one game on a phone and on a computer with one start. True once it's laid out.
const COMPUTER = { width: 1440, height: 900 };
async function asComputer(p, on = true, back = DUO_OPEN) {
  await p.setViewportSize(on ? COMPUTER : back);
  await p.evaluate((on) => {
    window.__faComputer = on;
    const u = new URL(location.href);
    if (on) u.searchParams.set('layout', 'desktop'); else u.searchParams.delete('layout');
    history.replaceState(history.state, '', u.pathname + u.search + u.hash);
    dispatchEvent(new Event('resize'));
  }, on);
  return until(() => p.evaluate((on) => (document.body.dataset.mode === 'desktop') === on, on), 5000);
}
// Parts of a test that have nothing to do with each other (each a page of its own) and mostly wait: n at a time, each
// given a check of its own so its lines are printed together: await side([async (check) => { ... }, ...]).
async function side(parts, n = 4) {
  const next = parts[Symbol.iterator]();
  let threw = null;
  await Promise.all(Array.from({ length: n }, async () => {
    for (const part of next) { const said = []; try { await part((...a) => { said.push(a); return a[1]; }); } catch (e) { threw ||= e; } for (const a of said) check(...a); }
  }));
  if (threw) throw threw;
}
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
// The game's save as it landed on the phone (kit/vault.js: in IndexedDB, not still waiting in the write
// queue), as JSON text, or null. (Opens the vault's database the same way the kit does.)
const savedGame = (p, g) => p.evaluate(async (g) => {
  const db = await new Promise((res, rej) => {
    const r = indexedDB.open('fold-arcade-vault', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('pieces').createIndex('dirty', 'c'); r.result.createObjectStore('meta'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  const rec = await new Promise((res) => { const q = db.transaction('pieces').objectStore('pieces').get(`${g}/save/slot`); q.onsuccess = () => res(q.result); q.onerror = () => res(null); });
  db.close();
  return rec && !rec.x ? JSON.stringify(rec.v) : null;
}, g);
// A record the vault keeps in localStorage, for an init script to put in place: [key, text].
const smallRecord = (space, store, key, value) => [`fa:${space}/${store}/${key}`, JSON.stringify({ v: value, at: 0 })];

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

// One frame of a game's 2D layer, for menus drawn on the canvas (Cragmoor's own): every text drawn (its box in
// CSS pixels of the page), pictures drawn from data URLs, and round dots (colour and middle).
const drawn = (p) => p.evaluate(async () => {
  const canvas = document.querySelector('#fa-game canvas:not(.fa-gl)');
  if (!canvas) return { texts: [], pics: [], dots: [] };
  const P = CanvasRenderingContext2D.prototype, real = { fillText: P.fillText, drawImage: P.drawImage, arc: P.arc };
  const out = { texts: [], pics: [], dots: [] };
  const at = (g, x, y) => { const m = g.getTransform(), r = canvas.getBoundingClientRect(), s = r.width / canvas.width; return { x: r.x + (m.a * x + m.c * y + m.e) * s, y: r.y + (m.b * x + m.d * y + m.f) * s, s: m.a * s }; };
  P.fillText = function (t, x, y, ...more) {
    if (this.canvas === canvas) {
      const q = at(this, x, y), w = this.measureText(t).width * q.s, size = parseFloat(this.font.match(/([\d.]+)px/)?.[1] || 8) * q.s;
      out.texts.push({ t: String(t), x: q.x - (this.textAlign === 'center' ? w / 2 : this.textAlign === 'right' ? w : 0), y: q.y - size / 2, w, h: size });
    }
    return real.fillText.call(this, t, x, y, ...more);
  };
  P.drawImage = function (img, ...a) { if (this.canvas === canvas && String(img?.src || '').startsWith('data:image')) out.pics.push(at(this, a[0], a[1])); return real.drawImage.call(this, img, ...a); };
  P.arc = function (x, y, ...a) { if (this.canvas === canvas) out.dots.push({ ...at(this, x, y), color: this.fillStyle }); return real.arc.call(this, x, y, ...a); };
  try {
    for (let i = 0; i < 60 && !out.texts.length; i++) await new Promise((r) => requestAnimationFrame(() => r()));
    await new Promise((r) => requestAnimationFrame(() => r()));
  } finally { Object.assign(P, real); }
  // (each text is drawn over its own shadow, and more than one frame may have run: once each)
  const once = new Map(out.texts.map((q) => [`${q.t}|${Math.round(q.x / 3)}|${Math.round(q.y / 3)}`, q]));
  return { texts: [...once.values()], pics: out.pics, dots: out.dots };
});

// Join a friend's game by its code, as a player does: the game's Play together menu is up, Join a friend, the
// scanner's box: straight in. (P: a page.)
async function joinByCode(p, code) {
  await p.locator('.fa-frame button', { hasText: 'Join a friend' }).click();
  await p.waitForSelector('.fa-share:not([hidden]) .fa-textbox-input', { timeout: 8000 });
  await p.fill('.fa-share .fa-textbox-input', code);
  await p.press('.fa-share .fa-textbox-input', 'Enter');
}

module.exports = { settled, openFolds, joinByCode, drawn, BASE, OUT, DUO_OPEN, COMPUTER, launch, asComputer, page, menu, check, done, frame, draw3d, side, press, until, gameReady, savedGame, smallRecord };
