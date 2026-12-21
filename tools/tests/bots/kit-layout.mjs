// Contract of kit/layout.js, in plain Node with a pretend window: the open iPhone Duo splits on its fold
// (game above, controller below, a hinge gap between); closed, the outer screen puts the game at the top,
// as tall as its width allows, with the status bar pill as k.cover; a plain phone splits with the game's top
// rows under the status bar; sideways asks to turn upright; a connected controller fills the screen; a
// calibrated crease wins over the measured one; ?layout= forces a mode. Every rectangle stays on the screen.
// The browser test (browser/layout.cjs) checks the same on real pages.
//
//   node tools/tests/bots/kit-layout.mjs

import { check, done } from '../lib/kit-stub.mjs';

const store = new Map();
const env = { w: 0, h: 0, screen: [0, 0], dpr: 1, touch: true, search: '', standalone: false, safe: { top: 0, right: 0, bottom: 0, left: 0 } };
Object.defineProperties(globalThis, {
  innerWidth: { get: () => env.w, configurable: true }, innerHeight: { get: () => env.h, configurable: true },
  devicePixelRatio: { get: () => env.dpr, configurable: true },
  screen: { get: () => ({ width: env.screen[0], height: env.screen[1] }), configurable: true },
  navigator: { get: () => ({ maxTouchPoints: env.touch ? 5 : 0, ...(env.standalone ? { standalone: true } : {}) }), configurable: true },
  location: { get: () => ({ search: env.search }), configurable: true },
});
globalThis.window = globalThis;
globalThis.matchMedia = (q) => ({ matches: /coarse/.test(q) ? env.touch : /standalone/.test(q) ? env.standalone : false });
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
const el = () => ({ style: {}, getBoundingClientRect: () => ({ height: env.h }) });
globalThis.document = { createElement: el, body: { append() {} } };
globalThis.getComputedStyle = () => ({ paddingTop: `${env.safe.top}px`, paddingRight: `${env.safe.right}px`, paddingBottom: `${env.safe.bottom}px`, paddingLeft: `${env.safe.left}px` });
const L = await import('../../../kit/layout.js');

const set = (o) => Object.assign(env, { search: '', standalone: false, touch: true, safe: { top: 0, right: 0, bottom: 0, left: 0 } }, o);
const onScreen = (r) => !r || (r.x >= 0 && r.y >= 0 && r.x + r.w <= env.w + 0.5 && r.y + r.h <= env.h + 0.5);
const DUO = { screen: [466, 678], dpr: 3 };

{
  set({ ...DUO, w: 669, h: 951 });
  const l = L.computeLayout();
  check('Duo open: split on the inner screen, on the fold (halfway down the 951 px panel)', l.mode === 'split' && l.screen === 'inner' && Math.abs(l.crease.y - 475.5) < 0.01 && l.crease.source === 'iPhone Duo', JSON.stringify(l.crease));
  check('…game above the hinge, controller below it, nothing off the screen', l.game.y + l.game.h <= l.crease.y && l.pad.y >= l.crease.y && l.hinge && [l.game, l.pad, l.hinge].every(onScreen), JSON.stringify([l.game, l.pad]));
  L.saveCrease(0.4);
  const c = L.computeLayout();
  check('a calibrated crease (Adjust split) wins over the measured one', c.crease.source === 'calibrated' && Math.abs(c.crease.y - 0.4 * 951) < 0.01);
  L.clearCrease();
  check('…and clearing it goes back to the measured fold', L.computeLayout().crease.source === 'iPhone Duo');
}
{
  set({ ...DUO, w: 466, h: 678 });
  const l = L.computeLayout();
  const shape = l.game.w / l.game.h;
  check('Duo closed: the outer screen, game on top as tall as its width allows', l.screen === 'outer' && l.game.y === 0 && Math.abs(shape - L.GAME_W / L.GAME_H) < 0.01, `${l.game.w}x${l.game.h}`);
  check('…the status bar pill in the top-right corner is k.cover', l.cover && l.cover.x + l.cover.w === 466 && l.cover.y === 0 && l.cover.h > 0, JSON.stringify(l.cover));
  check('…and the controller fills the rest', l.pad.y >= l.game.y + l.game.h && l.pad.y + l.pad.h === 678 && onScreen(l.pad));
}
{
  set({ screen: [393, 852], dpr: 3, w: 393, h: 852, safe: { top: 59, right: 0, bottom: 34, left: 0 } });
  const l = L.computeLayout();
  const insetPx = L.GAME_INSET_TOP * l.game.w / L.GAME_W;
  check('a plain phone: split, the game’s top rows under the status bar', l.mode === 'split' && l.screen === 'phone' && Math.abs(l.game.y - (59 - insetPx)) < 0.01 && l.game.y >= 0, `game y ${l.game.y.toFixed(1)}`);
  check('…the game keeps its shape and the controller keeps above the home bar', Math.abs(l.game.w / l.game.h - L.GAME_W / L.GAME_H) < 0.01 && l.pad.inset.bottom === 34 && onScreen(l.pad));
  set({ screen: [393, 852], dpr: 3, w: 852, h: 393 });
  check('a phone sideways: asks to turn upright', L.computeLayout().mode === 'rotate');
  L.setController(true);
  const c = L.computeLayout();
  check('a controller connected: the game fills the screen, sideways too, no touch controller', c.mode === 'controller' && !c.pad && c.game.w === 852 && onScreen(c.game));
  L.setController(false);
}
{
  set({ screen: [393, 852], dpr: 3, w: 393, h: 852, search: '?layout=rotate' });
  check('?layout= forces a mode (for testing)', L.computeLayout().mode === 'rotate' && L.screenMode() === 'rotate');
  set({ ...DUO, w: 669, h: 951 });
  check('the Duo is recognised by its outer screen and pixel ratio, other phones are not', L.knownDevice()?.name === 'iPhone Duo' && (set({ screen: [393, 852], dpr: 3 }), L.knownDevice() === null));
}

done();
