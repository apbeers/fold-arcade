// A stand-in for the kit's `k`, so a game module can run in plain Node (no browser):
// the bots drive it by setting `held`, `pressed` and the stick, and call update().
//
//   const { game, debug, k, ctl } = await loadGame('trucks');
//   ctl.held = new Set(['a']); game.update(1 / 60, k);
//   const { BLOCKS } = await own('defs.js');   (the game's own copy of one of its modules)

import { fileURLToPath, pathToFileURL } from 'node:url';
import * as nodeModule from 'node:module';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createQuality } from '../../../kit/quality.js';
import { createMenu } from '../../../kit/menu.js';
import { createGoing } from '../../../kit/going.js';
import { createTogether } from '../../../kit/together.js';
import { createGraphics } from '../../../kit/graphics.js';
import { createUI } from '../../../kit/ui.js';
import { createPictures } from '../../../kit/picture.js';
import * as util from '../../../kit/util.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');

// Bots are repeatable: Math.random is a seeded generator, so a run that fails fails the same way
// again. TEST_SEED=<n> picks another sequence, TEST_SEED=random a new one each run (to hunt for
// checks that only pass by luck); a failing run prints its seed.
export const TEST_SEED = process.env.TEST_SEED === 'random' ? (Math.random() * 2 ** 32) >>> 0
  : process.env.TEST_SEED ? Number(process.env.TEST_SEED) >>> 0 : 1;
Math.random = ((a) => () => {          // mulberry32
  a = (a + 0x6d2b79f5) >>> 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
})(TEST_SEED);
globalThis.Path2D ||= class { moveTo() {} lineTo() {} closePath() {} };

// A 2D context that takes any call: everything is a no-op, gradients and measureText answer.
export function fakeCtx() {
  const grad = { addColorStop() {} };
  const fns = {
    createLinearGradient: () => grad, createRadialGradient: () => grad, createPattern: () => grad,
    measureText: (t) => ({ width: String(t).length * 5, actualBoundingBoxAscent: 6, actualBoundingBoxDescent: 2 }),
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    isPointInPath: () => false,
  };
  const props = { canvas: { width: 320, height: 225 } };
  return new Proxy(props, {
    get(t, key) {
      if (key in fns) return fns[key];
      if (key in t) return t[key];
      return () => {};
    },
    set(t, key, v) { t[key] = v; return true; },
  });
}
// canvases games make for pictures and caches
globalThis.OffscreenCanvas ||= class { constructor(w, h) { this.width = w; this.height = h; } getContext() { return this.ctx ||= fakeCtx(); } };

// Every loadGame gets its own copy of the game's modules: a resolve hook passes the entry's ?inst= query on
// to each relative import inside the game's folder, so two games in one process share no state.
let hooked = false;
// Runs in-thread with registerHooks (Node 22.15+), or on the loader thread with the older register(),
// which gets the same function's source.
function instUrl(spec, ctx, r) {
  const m = ctx.parentURL && ctx.parentURL.match(/[?&]inst=([^&]+)/);
  if (m && (spec.startsWith('./') || spec.startsWith('../')) && r.url.startsWith('file:') && !r.url.includes('?')
      && /\/games\/(?!.*\/kit\/)/.test(r.url)) return { ...r, url: r.url + '?inst=' + m[1] };
  return r;
}
function addHook() {
  if (nodeModule.registerHooks) {
    nodeModule.registerHooks({ resolve: (spec, ctx, next) => instUrl(spec, ctx, next(spec, ctx)) });
  } else {
    nodeModule.register('data:text/javascript,' + encodeURIComponent(
      `${instUrl}\nexport async function resolve(spec, ctx, next) { return instUrl(spec, ctx, await next(spec, ctx)); }`));
  }
}

export async function loadGame(id, file = 'game.js') {
  if (!hooked) { hooked = true; addHook(); }
  const inst = `${Date.now()}${Math.random().toString(36).slice(2)}`;
  const dir = [join(root, 'games', id), join(root, 'kit/tests/games', id)].find((d) => existsSync(d));   // (a real one, or one made for testing the platform)
  const mod = await import(`${pathToFileURL(join(dir, file)).href}?inst=${inst}`);
  // another of this game's modules, the very copy this game runs (not a fresh one, as a plain import is)
  const own = (f) => import(`${pathToFileURL(join(dir, f)).href}?inst=${inst}`);
  const ctl = { held: new Set(), pressed: new Set(), x: 0, y: 0 };
  const store = {}, prefs = {};
  const k = {
    autosaveSecs: 180,   // as the kit; a test may shorten it (the browser's play.html?autosave=2)
    input: {
      held: (b) => ctl.held.has(b), pressed: (b) => ctl.pressed.has(b),
      dir: () => ({ x: ctl.x, y: ctl.y }), axis: () => 0, look: () => ({ x: ctl.lookX || 0, y: ctl.lookY || 0 }),
      pointer: () => ctl.ptr || { x: 0, y: 0, down: false, pressed: false, released: false },
    },
    ask: { mark: (t) => [t], signWidth: () => 8, sign() {}, open() {} },
    corner: { button: () => ({ el: {}, show(on) { this.shown = on; }, light(on) { this.lit = on; } }) },
    soundOn: (on) => (on != null ? (k.soundIs = !!on) : k.soundIs !== false),
    sound: { tone() {}, noise() {}, play() {}, loop: () => ({ set() {}, stop() {} }) },
    music: { play() {}, set() {}, stop() {}, playing: () => false },
    store: { get: (key, d) => store[key] ?? d, set: (key, v) => { store[key] = v; } },
    prefs: { get: (key, d) => prefs[key] ?? d, set: (key, v) => { prefs[key] = v; } },
    db: null, save: { clear() {} }, fx: { burst() {}, text() {}, camera() {}, clear() {} }, shake() {},
    picture: createPictures(), paused: false,
    width: 320, height: 225, insetTop: 40, view: { x: 0, y: 0, w: 320, h: 225 }, cover: null, hudRight: 320, time: 0,
    quality: createQuality(), renderScale: 1,   // as the kit's (the bots feed it frames themselves, if at all)
    notices: [], notice(text, o) { k.notices.push([text, o?.tone || 'info']); },   // the kit's notices, recorded
    desktop: false, util,
    scores: { best: 0, list: [], submit(score, extra = {}) {      // as kit/storage.js
      if (!(score > 0)) return { rank: -1, best: false };
      const best = score > k.scores.best, entry = { score, ...extra };
      k.scores.list = [...k.scores.list, entry].sort((a, b) => b.score - a.score).slice(0, 10);
      k.scores.best = Math.max(k.scores.best, score);
      return { rank: k.scores.list.indexOf(entry), best };
    } },
    achieved: new Set(), achieve(id) { k.achieved.add(id); },
    scan() {},          // the kit's code scanner (Join a friend)
  };
  // the kit's menu frame (kit/menu.js, no DOM): while it's open it gets the buttons, as in the kit; bots pick
  // with the buttons or k.menu.choose(label)
  k.ui = createUI(k);
  k.menu = createMenu({});
  k.going = createGoing({ menu: k.menu });
  k.graphics = createGraphics(id, { opt: mod.default.graphics, quality: k.quality, desktop: () => k.desktop, scale: () => k.renderScale, menu: k.menu });
  // playing together (kit/together.js), once a test gives the phone k.online (lib/fakecloud.mjs, or the real one)
  k.together = createTogether({ k, cfg: mod.default.together, restart: () => mod.default.init(k) });
  k.input.keyPressed = () => false;
  const muted = { held: () => false, pressed: () => false, dir: () => ({ x: 0, y: 0 }), axis: () => 0, look: () => ({ x: 0, y: 0 }), keyPressed: () => false,
    pointer: () => ({ x: 0, y: 0, down: false, pressed: false, released: false }) };
  // update as the kit runs it: the menu first, then the game (which reads no input while the menu is open)
  const game = Object.create(mod.default);
  game.update = (dt, kk) => {
    k.together.step();
    if (!k.menu.open) return mod.default.update(dt, kk);
    k.menu.step(k.input);
    const real = k.input; k.input = muted;
    try { return mod.default.update(dt, kk); } finally { k.input = real; }
  };
  // Press a button for one frame.
  const tap = (b) => { ctl.pressed = new Set([b]); game.update(1 / 60, k); ctl.pressed = new Set(); };
  return { game, debug: mod._debug, k, ctl, store, prefs, tap, own };
}

// Milliseconds of this process's CPU time: speed checks time with it, not the clock, so a machine
// busy with other tests (in parallel) doesn't make the game look slow. Same work, same time. (Not
// process.threadCpuUsage: on these machines it counts in whole scheduler ticks, often 0 for a chunk.)
export const cpuMs = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
// Speed comparisons: time several kinds of work in turns, so a busy moment slows them all alike. For each
// i of n, every fns[k](i) runs `tries` times, interleaved, and keeps its fastest (noise only ever adds
// time); returns, per kind, the n times in ms. Compare the means after a warm-up: slow cases still count.
export function timeInTurns(fns, n, tries = 3) {
  const out = fns.map(() => []);
  for (let i = 0; i < n; i++) {
    const best = fns.map(() => Infinity);
    for (let r = 0; r < tries; r++) fns.forEach((fn, k) => { const t = cpuMs(); fn(i); best[k] = Math.min(best[k], cpuMs() - t); });
    best.forEach((ms, k) => out[k].push(ms));
  }
  return out;
}

// Tiny test reporting: check() records, done() (a test's last line) prints a summary and ends the process, whatever
// timers the code under test still has waiting (a retry in a minute, a request's time limit).
const results = [];
export function check(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}
export function done() {
  const failed = results.filter((r) => !r.ok).length;
  if (failed) console.log(`\n(random numbers from TEST_SEED=${TEST_SEED}: run again with it to repeat this run)`);
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
}
