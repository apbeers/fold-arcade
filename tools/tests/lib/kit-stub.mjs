// A stand-in for the kit's `k`, so a game module can run in plain Node (no browser):
// the bots drive it by setting `held`, `pressed` and the stick, and call update().
//
//   const { game, debug, k, ctl } = await loadGame('trucks');
//   ctl.held = new Set(['a']); game.update(1 / 60, k);

import { fileURLToPath, pathToFileURL } from 'node:url';
import * as nodeModule from 'node:module';
import { join, dirname } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
globalThis.Path2D ||= class { moveTo() {} lineTo() {} closePath() {} };

// Every loadGame gets its own copy of the game's modules: a resolve hook passes the entry's ?inst= query on
// to each relative import inside the game's folder, so two games in one process share no state.
let hooked = false;
// Runs in-thread with registerHooks (Node 22.15+, the only way on Node 26), or on the loader thread with
// the older register(), which gets the same function's source.
function instUrl(spec, ctx, r) {
  const m = ctx.parentURL && ctx.parentURL.match(/[?&]inst=([^&]+)/);
  if (m && (spec.startsWith('./') || spec.startsWith('../')) && r.url.startsWith('file:') && !r.url.includes('?')
      && r.url.includes('/games/') && !r.url.includes('/kit/')) return { ...r, url: r.url + '?inst=' + m[1] };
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
  const mod = await import(`${pathToFileURL(join(root, 'games', id, file)).href}?inst=${Date.now()}${Math.random().toString(36).slice(2)}`);
  const ctl = { held: new Set(), pressed: new Set(), x: 0, y: 0 };
  const store = {};
  const k = {
    autosaveSecs: 180,   // as the kit; a test may shorten it (the browser's play.html?autosave=2)
    input: {
      held: (b) => ctl.held.has(b), pressed: (b) => ctl.pressed.has(b),
      dir: () => ({ x: ctl.x, y: ctl.y }), axis: () => 0, look: () => ({ x: ctl.lookX || 0, y: ctl.lookY || 0 }),
      pointer: () => ctl.ptr || { x: 0, y: 0, down: false, pressed: false, released: false },
    },
    sound: { tone() {}, noise() {}, play() {}, loop: () => ({ set() {}, stop() {} }) },
    music: { play() {}, set() {}, stop() {}, playing: () => false },
    store: { get: (key, d) => store[key] ?? d, set: (key, v) => { store[key] = v; } },
    db: null, save: { clear() {} }, fx: { burst() {}, text() {} }, ui: { hudY: () => 49, menuFit: () => null, fitMenu: (ctx, fn) => fn(), menuPoint: (p) => p }, shake() {},
    width: 320, height: 225, insetTop: 40, cover: null, hudRight: 320, time: 0,
  };
  // Press a button for one frame.
  const tap = (b) => { ctl.pressed = new Set([b]); mod.default.update(1 / 60, k); ctl.pressed = new Set(); };
  return { game: mod.default, debug: mod._debug, k, ctl, store, tap };
}

// Tiny test reporting: check() records, done() prints a summary and sets the exit code.
const results = [];
export function check(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}
export function done() {
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exitCode = failed ? 1 : 0;
}
