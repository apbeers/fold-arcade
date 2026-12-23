// Monkey test for every 2D game (the 3D ones, Cragmoor and Kart Rally 3D, have their own): random buttons,
// stick moves and taps on the game screen for several minutes of play each, calling update()
// and draw() every frame with a stand-in canvas. Fails on any exception, on numbers in the
// game's state going NaN, and if a game's save() can't be turned into JSON and loaded back.
// It finds the crashes that only a strange order of presses reaches.
//
//   node tools/tests/smoke/monkey.mjs            (MONKEY_SECS=600 for a longer run)

import { loadGame, check, done } from '../lib/kit-stub.mjs';
import { gameIds, is3d, screenOf } from '../lib/games.mjs';
import { createUI } from '../../../kit/ui.js';

const GAMES = gameIds().filter((id) => !is3d(id));   // (FOLD_GAMES narrows it)
const SECS = Number(process.env.MONKEY_SECS) || 240;
const BUTTONS = ['a', 'b', 'x', 'y', 'l', 'r', 'select', 'up', 'down', 'left', 'right'];

// A 2D context that takes any call: everything is a no-op, gradients and measureText answer.
function fakeCtx() {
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
// canvases games may make for sprites and caches
globalThis.OffscreenCanvas ||= class { constructor(w, h) { this.width = w; this.height = h; } getContext() { return fakeCtx(); } };
globalThis.document ||= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx() }) };

// Any NaN number anywhere in the game's state (a few levels deep is plenty).
function findNaN(o, path = 's', depth = 0, seen = new Set()) {
  if (o == null || typeof o !== 'object' || seen.has(o) || depth > 6) return null;
  seen.add(o);
  for (const [key, v] of Object.entries(o)) {
    if (typeof v === 'number' && Number.isNaN(v)) return `${path}.${key}`;
    if (typeof v === 'object' && !ArrayBuffer.isView(v)) { const r = findNaN(v, `${path}.${key}`, depth + 1, seen); if (r) return r; }
  }
  return null;
}

let rnd = Number(process.env.MONKEY_SEED) || 12345;
const rand = () => ((rnd = (rnd * 1103515245 + 12345) >>> 0) / 4294967296);

for (const id of GAMES) {
  const { game, debug, k, ctl } = await loadGame(id);
  k.ui = createUI(k);
  k.net = { Lockstep: class {} };
  k.online = { available: false };
  const ctx = fakeCtx();
  game.init(k);
  let err = null, nan = null, frame = 0, saves = 0, saveErr = null;
  let oddWords = null; const goOns = new Set();
  const frames = SECS * 60;
  // A held button for a while, sometimes a stick, sometimes a tap on the screen. Bursts of the
  // same button (A to fire, a direction to run) so games get past their menus into play.
  let hold = [], holdFor = 0;
  const seen = new Set();
  for (; frame < frames && !err; frame++) {
    if (holdFor-- <= 0) {
      hold = [BUTTONS[Math.floor(rand() * BUTTONS.length)]];
      if (rand() < 0.5) hold.push(rand() < 0.5 ? 'a' : 'right');
      holdFor = Math.floor(rand() * 40);
      ctl.x = rand() < 0.4 ? rand() * 2 - 1 : 0; ctl.y = rand() < 0.3 ? rand() * 2 - 1 : 0;
    }
    ctl.pressed = new Set(holdFor % 7 === 0 ? hold : []);
    ctl.held = new Set(hold);
    ctl.ptr = rand() < 0.01 ? { x: rand() * 320, y: 40 + rand() * 185, down: true, pressed: true, released: false }
      : { x: 0, y: 0, down: false, pressed: false, released: rand() < 0.01 };
    k.time = frame / 60;
    try {
      game.update(1 / 60, k);
      game.draw(ctx, k);
    } catch (e) { err = e; break; }
    if (frame % 60 === 0) seen.add(screenOf(debug));
    if (frame % 600 === 0) {
      const st = debug && (debug.state ?? debug.S ?? debug.s);
      nan ||= st ? findNaN(st) : null;
      // a save taken now must survive JSON and load into a fresh game
      if (game.save) {
        try {
          const data = game.save(k), says = game.continue?.(k);      // (Continue on the home screen: kit/continue.js)
          if (says != null) goOns.add([says.title, says.line].filter(Boolean).join(' · '));
          if (says != null && (typeof says.title !== 'string' || /undefined|NaN|null|\[object/.test(`${says.title} ${says.line ?? ''}`))) oddWords ||= JSON.stringify(says);
          if (game.continue && says === null && data != null) oddWords ||= 'a game in progress, and nothing to continue';
          if (data != null) {
            saves++;
            const copy = await loadGame(id);
            copy.k.ui = createUI(copy.k); copy.k.net = k.net; copy.k.online = k.online;
            copy.game.init(copy.k);
            copy.game.load(JSON.parse(JSON.stringify(data)), copy.k, { opening: false });
            copy.game.update(1 / 60, copy.k); copy.game.draw(ctx, copy.k);
          }
        } catch (e) { saveErr ||= e; }
      }
    }
  }
  check(`${id}: ${SECS}s of random presses with no errors`, !err, err ? `frame ${frame}: ${err.stack.split('\n').slice(0, 3).join(' | ')}` : '');
  check(`${id}: no NaN in the game's state`, !nan, nan || '');
  if (game.continue) check(`${id}: what Continue says of it is words a player can read`, !oddWords, oddWords || [...goOns].slice(0, 3).join(' | '));
  check(`${id}: saves made along the way load back`, !saveErr, saveErr ? saveErr.stack.split('\n').slice(0, 3).join(' | ') : `${saves} saves; screens seen: ${[...seen].join(', ')}`);
}
done();
