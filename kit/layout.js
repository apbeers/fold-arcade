// Screen layout. Fold Arcade runs on a phone held upright: the game on top and the
// controller below, and every game has the same fixed resolution (GAME_W x GAME_H). It
// was made for the iPhone Duo (a foldable), and plays on any other phone or tablet too.
//
//   split        upright: the way to play. layout.screen says which kind of screen:
//                'inner'  iPhone Duo open: split on the fold
//                'outer'  iPhone Duo closed: edge to edge, safe areas ignored; the game as
//                         tall as its width allows, at the top; the controller below
//                'phone'  any other phone or tablet: like 'outer', but the game's top rows
//                         (GAME_INSET_TOP) sit under the status bar and the controller stays
//                         above the home bar
//   rotate       a phone sideways: "Turn the phone upright"
//   unsupported  only when forced (?layout=unsupported): "Needs a touch screen"
//   desktop      a computer (no touch screen, or a mouse or trackpad held sideways, like a
//                touch-screen laptop): the game fills the window, played with the keyboard and
//                mouse (or a controller); no touch controller.
//
// Override for testing with ?layout=split|rotate|unsupported|desktop.

// The game resolution, in game pixels: the shape of the top half of the inner screen in
// the installed app (669 x 462 pt, from the top edge down to the fold), at 320 wide.
export const GAME_W = 320;
export const GAME_H = 225;
// Game rows hidden under the status bar (82 pt in the installed app). Keep text below it.
export const GAME_INSET_TOP = 40;

// The split position the player set, per screen size: this phone only ('platform/device/creases', vault.js).
// Fractions are of the full layout height (see layoutHeight), not innerHeight.
import { PLATFORM } from './vault.js';
import { makePrefs } from './prefs.js';
const CREASES = 'creases';

// Foldables measured with the Fold Probe. iOS reports the closed outer screen in
// screen.width/height even when the phone is open, which identifies the model.
// creaseFromBottom: CSS px from the bottom edge of the inner panel to the crease,
// with the phone upright (portrait). Pages fill the panel down to its bottom edge,
// in the installed app and in a Safari tab, so the crease is layoutHeight - this.
const DEVICES = [
  // The crease is the exact middle of the 951px panel (475.5px down). The probe
  // calibration (467) was a hand-drag; the hardware fold is centred.
  // outerCover: the status bar on the outer screen, a pill in the top-right corner drawn
  // over the page (measured from a screenshot): [width from the right edge, height], CSS px.
  { name: 'iPhone Duo', outer: [466, 678], dpr: 3, panel: [669, 951], creaseFromBottom: 951 / 2, outerCover: [86, 172] },
];

// The phone is closed when the window fits on the outer screen.
function isClosed(device) {
  const big = Math.max(innerWidth, innerHeight), small = Math.min(innerWidth, innerHeight);
  return big <= Math.max(...device.outer) && small <= Math.min(...device.outer);
}

// [width, height] of the screen the page is on, in the current orientation.
function devicePanel(device) {
  const [pw, ph] = isClosed(device) ? device.outer : device.panel;
  return innerWidth > innerHeight ? [ph, pw] : [pw, ph];
}

export function knownDevice() {
  const a = Math.min(screen.width, screen.height), b = Math.max(screen.width, screen.height);
  return DEVICES.find((d) => d.outer[0] === a && d.outer[1] === b && d.dpr === devicePixelRatio) || null;
}

// Space left free around the crease, in CSS px, so nothing sits in the hinge.
const HINGE_GAP = 10;

let measureEls = null;

function measurer() {
  if (measureEls) return measureEls;
  const safe = document.createElement('div');
  safe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
    'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
  const lvh = document.createElement('div');
  lvh.style.cssText = 'position:fixed;top:0;left:0;width:0;height:100lvh;visibility:hidden;pointer-events:none';
  document.body.append(safe, lvh);
  measureEls = { safe, lvh };
  return measureEls;
}

export function readSafeArea() {
  const cs = getComputedStyle(measurer().safe);
  return {
    top: parseFloat(cs.paddingTop) || 0,
    right: parseFloat(cs.paddingRight) || 0,
    bottom: parseFloat(cs.paddingBottom) || 0,
    left: parseFloat(cs.paddingLeft) || 0,
  };
}

function isStandalone() {
  return navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
}

// Height to lay out against. iOS 26+ home-screen apps report a viewport one status bar
// too short (WebKit bugs 301108 / 301994), leaving a dead band at the bottom, even when
// the status bar is on the side (iPhone Duo's outer screen). In the installed app we lay
// out against the real screen height: the known panel height for a measured device (open
// or closed), otherwise 100lvh. The kit stretches the page to match (see screen.js relayout).
// Same answer whatever the history: folding, unfolding or a cold start at the same size
// all give the same height, and the controller always reaches the bottom edge.
export function layoutHeight() {
  const h = innerHeight;
  if (!isStandalone() || !('standalone' in navigator)) return h;   // iOS only (navigator.standalone): Android is right
  const device = knownDevice();
  // (The closed outer screen too: a cold start there lays out at the full 678, folded closed from the open
  // screen iOS reports 596 and left a dark band under the controller. Both are the same screen.)
  const full = device ? devicePanel(device)[1] : measurer().lvh.getBoundingClientRect().height;
  return full > h + 1 ? Math.round(full) : h;
}

export function sizeKey() {
  return `${innerWidth >= innerHeight ? 'landscape' : 'portrait'}-${innerWidth}x${innerHeight}`;
}

export function loadCreases() {
  const c = makePrefs(PLATFORM).get(CREASES, {});
  return c && typeof c === 'object' ? c : {};
}

export function saveCrease(frac) {
  const all = loadCreases();
  all[sizeKey()] = { axis: 'horizontal', frac: Math.round(frac * 10000) / 10000 };
  makePrefs(PLATFORM).set(CREASES, all);
}

export function clearCrease() {
  const all = loadCreases();
  delete all[sizeKey()];
  makePrefs(PLATFORM).set(CREASES, all);
}

// Where is the fold? Returns { y, gap, source } in CSS px from the top of the screen,
// or null when it isn't known.
export function findCrease(h = layoutHeight()) {
  // 1. The browser reports it (Viewport Segments API, behind a flag in Safari 27).
  const segs = window.viewport?.segments;
  if (segs && segs.length === 2 && segs[0].y + segs[0].height <= segs[1].y + 0.5) {
    const top = segs[0].y + segs[0].height;
    return { y: (top + segs[1].y) / 2, gap: Math.max(HINGE_GAP, segs[1].y - top), source: 'viewport segments' };
  }

  // 2. The user calibrated this screen size.
  const saved = loadCreases()[sizeKey()];
  if (saved && saved.axis === 'horizontal') return { y: saved.frac * h, gap: HINGE_GAP, source: 'calibrated' };

  // 3. We measured this device with the probe.
  const device = knownDevice();
  if (device && !isClosed(device) && innerHeight > innerWidth) {
    const y = h - device.creaseFromBottom;
    if (y > 120 && y < h - 120) return { y, gap: HINGE_GAP, source: device.name };
  }
  return null;
}

const MODES = ['split', 'rotate', 'unsupported', 'desktop', 'controller'];

// A Bluetooth (or USB) controller is connected: the touch controller goes away and the game
// fills the screen, upright or sideways, on either of the Duo's screens (loop.js sets this).
let controllerOn = false;
export function setController(on) { controllerOn = !!on; }

function chooseMode() {
  const forced = new URLSearchParams(location.search).get('layout');
  if (MODES.includes(forced)) return forced;
  const touch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  const device = knownDevice();
  if (!device && !touch) return 'desktop';
  // a touch-screen laptop (or a tablet with a trackpad) held sideways: its mouse is the main pointer
  if (!device && innerWidth > innerHeight && matchMedia('(pointer: fine) and (hover: hover)').matches) return 'desktop';
  if (controllerOn) return 'controller';
  if (innerWidth > innerHeight) return 'rotate';
  return 'split';
}

// What should this screen do? Used by the arcade menu too.
export function screenMode() { return chooseMode(); }

// Returns the layout: mode, crease, and the game and pad rectangles in CSS px.
export function computeLayout() {
  const w = innerWidth, h = layoutHeight();
  const mode = chooseMode();
  const device = knownDevice();
  const screen = !device ? 'phone' : isClosed(device) ? 'outer' : 'inner';
  // The outer screen is used edge to edge: its safe areas are ignored.
  const safe = screen === 'outer' ? { top: 0, right: 0, bottom: 0, left: 0 } : readSafeArea();

  if (mode === 'split') {
    // Fold info from the browser, the user's calibration, or the measured device. The
    // outer screen has no fold: the game takes the height its width gives it (the same
    // shape as on the inner screen), and the controller the rest. Halfway as a last
    // resort (only reachable when forced with ?layout=split).
    const gw = w - safe.left - safe.right;
    // On a plain phone the game's top rows go under the status bar, as on the Duo: the
    // game starts that far above the safe area (never above the screen's top edge).
    const top = screen === 'phone' ? Math.max(0, safe.top - GAME_INSET_TOP * gw / GAME_W) : 0;
    const crease = findCrease(h)
      || (screen === 'outer' ? { y: Math.min(h * 0.6, gw * GAME_H / GAME_W), gap: 0, source: 'outer screen' } : null)
      || (screen === 'phone' ? { y: Math.min(h * 0.6, top + gw * GAME_H / GAME_W), gap: 0, source: 'phone' } : null)
      || { y: h / 2, gap: HINGE_GAP, source: 'middle' };
    const gameBottom = crease.y - crease.gap / 2;
    const padTop = crease.y + crease.gap / 2;
    // What the system draws over the game: the outer screen's status bar pill.
    const oc = screen === 'outer' && device?.outerCover;
    const cover = oc ? { x: w - oc[0], y: 0, w: oc[0], h: oc[1] } : null;
    return {
      mode, screen, crease, safe, cover, width: w, height: h,
      // Full bleed: the game runs from the very top edge (under the status bar) to the fold.
      game: { x: safe.left, y: top, w: w - safe.left - safe.right, h: gameBottom - top },
      hinge: padTop > gameBottom ? { x: 0, y: gameBottom, w, h: padTop - gameBottom } : null,
      // The pad's background runs to the screen edges; its controls stay inside the safe area.
      pad: { x: 0, y: padTop, w, h: h - padTop, inset: { top: 0, right: safe.right, bottom: safe.bottom, left: safe.left } },
    };
  }
  if (mode === 'controller') {
    // the whole screen inside the safe area; screen.js keeps the game's shape and centres it
    return { mode, screen, crease: null, safe, width: w, height: h, game: { x: safe.left, y: safe.top, w: w - safe.left - safe.right, h: h - safe.top - safe.bottom }, pad: null };
  }
  if (mode === 'desktop') {
    // the whole window; screen.js keeps the game's shape, centres it, and (game.wideView) lets a 3D view fill it
    return { mode, screen, crease: null, safe, width: w, height: h, game: { x: 0, y: 0, w, h }, pad: null };
  }
  return { mode, screen, crease: null, safe, width: w, height: h, game: null, pad: null };
}
