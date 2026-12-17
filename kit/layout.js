// Screen layout: decides where the game and the controller go.
//
//   split    portrait touch screen: game on top, controller below, divided at the fold
//   overlay  landscape touch screen: game fills the screen, controls float on the sides
//   desktop  no touch screen: game only, play with keyboard or a real controller
//
// Override for testing with ?layout=split|overlay|desktop in the URL.

// v2: fractions are of the full layout height (see layoutHeight), not innerHeight.
export const CREASE_KEY = 'fold-arcade.crease.v2';
// v3: where the controller starts, set with Adjust controller (fraction of layout height).
const SPLIT_KEY = 'fold-arcade.split.v3';

// Foldables measured with the Fold Probe. iOS reports the closed outer screen in
// screen.width/height even when the phone is open, which identifies the model.
// creaseFromBottom: CSS px from the bottom edge of the inner panel to the crease,
// with the phone upright (portrait). Pages fill the panel down to its bottom edge,
// in the installed app and in a Safari tab, so the crease is layoutHeight - this.
const DEVICES = [
  // Crease marked 467px down the 951px panel in the probe (2026-12-17).
  { name: 'iPhone Duo', outer: [466, 678], dpr: 3, panel: [669, 951], creaseFromBottom: 951 - 467 },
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
// out against the real screen height: the known panel height for a measured device,
// otherwise 100lvh. The kit stretches the page to match (see kit.js relayout).
export function layoutHeight() {
  const h = innerHeight;
  if (!isStandalone()) return h;
  const device = knownDevice();
  const full = device ? devicePanel(device)[1] : measurer().lvh.getBoundingClientRect().height;
  return full > h + 1 ? Math.round(full) : h;
}

export function sizeKey() {
  return `${innerWidth >= innerHeight ? 'landscape' : 'portrait'}-${innerWidth}x${innerHeight}`;
}

export function loadCreases() {
  try { return JSON.parse(localStorage.getItem(SPLIT_KEY)) || {}; } catch { return {}; }
}

export function saveCrease(frac) {
  const all = loadCreases();
  all[sizeKey()] = { axis: 'horizontal', frac: Math.round(frac * 10000) / 10000 };
  localStorage.setItem(SPLIT_KEY, JSON.stringify(all));
}

export function clearCrease() {
  const all = loadCreases();
  delete all[sizeKey()];
  localStorage.setItem(SPLIT_KEY, JSON.stringify(all));
}

// Where is the fold? Returns { y, gap, source } in CSS px from the top of the screen,
// or null when there is no fold to avoid (a regular phone, or a foldable that's closed).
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

// Size of the d-pad / button cluster for a controller strip this wide, and the strip's
// height without the bottom safe area: cluster + margins + the SELECT/☰/START row.
// pad.js uses the same numbers.
export function padControlSize(uw) { return Math.min(uw * 0.38, 165); }
export function padHeight(uw) { return Math.round(padControlSize(uw) + 72); }

function chooseMode() {
  const forced = new URLSearchParams(location.search).get('layout');
  if (['split', 'overlay', 'desktop'].includes(forced)) return forced;
  const touch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  if (!touch) return 'desktop';
  return innerHeight > innerWidth ? 'split' : 'overlay';
}

// Returns the full layout: mode, split info, and the game and pad rectangles in CSS px.
// `aspect` is the game's width / height, used to size the game when there's no fold.
export function computeLayout(aspect = 16 / 9) {
  const safe = readSafeArea();
  const w = innerWidth, h = layoutHeight();
  const mode = chooseMode();
  const full = { x: safe.left, y: safe.top, w: w - safe.left - safe.right, h: h - safe.top - safe.bottom };

  if (mode === 'split') {
    // Game on top, a compact controller strip at the bottom. On the open iPhone Duo the
    // game runs across the fold onto the bottom screen. The user can move the line
    // with Adjust controller (saved per screen size).
    const saved = loadCreases()[sizeKey()];
    const padH = saved ? h - saved.frac * h : Math.min(h * 0.45, padHeight(full.w) + safe.bottom);
    const gap = 6;
    const padTop = Math.round(h - padH);
    const gameBottom = padTop - gap;
    const crease = { y: padTop - gap / 2, gap, source: saved ? 'adjusted' : 'compact' };
    return {
      mode, crease, safe, width: w, height: h,
      // Full bleed: the game runs to the top edge, under the status bar. insetTop says
      // how much of it the status bar covers, so games can keep their HUD below it.
      game: { x: full.x, y: 0, w: full.w, h: Math.max(40, gameBottom), insetTop: safe.top },
      hinge: { x: 0, y: gameBottom, w, h: gap },
      // The pad's background runs to the screen edges; its controls stay inside the safe area.
      pad: { x: 0, y: padTop, w, h: h - padTop, inset: { top: 0, right: safe.right, bottom: safe.bottom, left: safe.left } },
    };
  }
  if (mode === 'overlay') {
    return { mode, safe, width: w, height: h, game: full, pad: { x: 0, y: 0, w, h, inset: safe } };
  }
  const m = 16;
  return { mode, safe, width: w, height: h, game: { x: full.x + m, y: full.y + m, w: full.w - 2 * m, h: full.h - 2 * m }, pad: null };
}
