// Where everything goes on the screen: lays the game, the controller and the menus out for the phone or window as it
// is now (layout.js works out the sizes), again whenever it's folded, turned or resized, and says so when the game
// can't be shown (sideways). Part of the shell kit.js starts (sh: what its parts share, listed there).
//
// Gives sh: relayout, placeOverGame; sets sh.L (the layout), sh.blocked, k.layout, k.view, k.cover, k.hudRight.

import { computeLayout, GAME_W as W, GAME_H as H, GAME_INSET_TOP } from './layout.js';
import * as sound from './sound.js';

const h = (tag, attrs = {}, ...children) => { const n = Object.assign(document.createElement(tag), attrs); n.append(...children); return n; };

export function createScreen(sh) {
  const { game, entry, k, input, pad, gameBox, canvas, three, hinge, padEl, block, stats, talk, corner } = sh;
  // Screens over the game: the game screen's box, and --fa-top (how far down the status bar
  // reaches) so their ✕ and text stay below it.
  // grow: the screen may cover the controller half too (Share, Scan, a code to join with): the whole page inside
  // its safe areas, so a tall card shows whole (it scrolls only if it still doesn't fit).
  function placeOverGame(el, { grow = false } = {}) {
    const wide = grow && sh.L.mode === 'split';
    const r = wide ? { x: 0, y: 0, w: sh.L.width, h: sh.L.height } : sh.L.mode === 'split' ? sh.L.game : { x: 0, y: 0, w: sh.L.width, h: sh.L.height };
    const top = sh.L.mode === 'split' ? (wide ? (sh.L.safe?.top || 0) : Math.max((sh.L.safe?.top || 0) - r.y, r.h * GAME_INSET_TOP / H)) : (sh.L.safe?.top || 0);
    Object.assign(el.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px`, paddingTop: `${Math.round(top) + 4}px`, paddingBottom: wide ? `${Math.round((sh.L.safe?.bottom || 0) + 4)}px` : '' });
    el.style.setProperty('--fa-top', `${Math.round(top)}px`);
  }
  const BLOCK_TEXT = {
    rotate: ['Turn the phone upright', 'Hold it upright: the game on top, the controller below. Or connect a Bluetooth controller to play sideways.'],
    unsupported: ['Needs a touch screen', 'Fold Arcade plays on a phone held upright, with the controller on the bottom of the screen.'],
  };
  let lastScreen = null;
  let lastKey = '', lastGl = '';

  // force: even if nothing moved (the interface size changed)
  function relayout(force = false) {
    const next = computeLayout();
    // Nothing moved: leave the page alone. Every write below can blank the canvas for a
    // frame, which is what made folding and turning flicker.
    // (the window's own numbers are in the key too: a size iOS reported late is never taken for the old one)
    const key = JSON.stringify([next, innerWidth, innerHeight, visualViewport?.width, visualViewport?.height]);
    if (key === lastKey && force !== true) { sh.placeMenu(); return; }   // (menus fit their text again even so: cheap, and never stale)
    lastKey = key;
    const before = lastScreen;
    sh.L = next;
    lastScreen = sh.L.screen;
    k.layout = sh.L;
    if (k.desktop !== (sh.L.mode === 'desktop')) { k.desktop = sh.L.mode === 'desktop'; input.setBindings(entry.id, k.desktop ? game.keys || {} : {}); sh.clearKeys(); }
    k.quality.desktop = sh.L.mode === 'desktop';   // (a computer: Auto quality holds the display's own rate)
    // Stretch the page over the dead band iOS leaves in installed apps (see layoutHeight).
    const stretch = sh.L.height > innerHeight ? `${sh.L.height}px` : '';
    document.documentElement.style.height = stretch;
    document.body.style.height = stretch;
    document.body.dataset.mode = sh.L.mode;

    const wasBlocked = sh.blocked;
    sh.blocked = !sh.L.game;
    gameBox.hidden = sh.blocked;
    block.hidden = !sh.blocked;
    if (sh.blocked) {
      if (!wasBlocked && (sh.started || sh.crashed)) { sh.autosave(); sh.closeMenu(); input.reset(); pad.releaseAll(); }
      sound.pauseLoops(true);
      const [title, text] = BLOCK_TEXT[sh.L.mode];
      block.innerHTML = '';
      block.append(h('div', { className: 'fa-block-box' },
        h('div', { className: 'fa-block-title', textContent: title }),
        h('div', { className: 'fa-block-text', textContent: text }),
        h('a', { href: './', textContent: '← Home' })));
      hinge.hidden = true;
      padEl.hidden = true;
      return;
    }
    // Back to playing after turning upright, or after folding or unfolding mid-game
    // (inner screen to outer or back): save, and come back paused.
    if ((sh.started || sh.crashed) && (wasBlocked || (before && before !== sh.L.screen))) {
      if (!wasBlocked) { sh.autosave(); input.reset(); pad.releaseAll(); }
      if (!sh.ownMenu()) sh.openMenu();          // (on the game's own menu: back to that menu)
    }

    const g = sh.L.game;
    // wideView (a 3D game on a computer): the view, and the 2D layer with it, fill the whole window;
    // the game's 320 x 225 stays in the middle and k.view says how far past it they reach. Interface size
    // (Controls) makes the 320 x 225 smaller, for a big monitor: k.view just reaches further.
    const wide = !!(three && game.wideView && sh.L.mode === 'desktop');
    const scale = Math.min(g.w / W, g.h / H) * (wide ? sh.uiScale : 1);
    const cw = W * scale, ch = H * scale;
    Object.assign(gameBox.style, { left: `${g.x}px`, top: `${g.y}px`, width: `${g.w}px`, height: `${g.h}px` });
    k.view = wide ? { x: -(g.w - cw) / 2 / scale, y: -(g.h - ch) / 2 / scale, w: g.w / scale, h: g.h / scale } : { x: 0, y: 0, w: W, h: H };
    Object.assign(canvas.style, wide ? { left: '0px', top: '0px', width: `${g.w}px`, height: `${g.h}px` }
      : { left: `${(g.w - cw) / 2}px`, top: `${(g.h - ch) / 2}px`, width: `${cw}px`, height: `${ch}px` });
    // The covered corner, in game pixels.
    const c = sh.L.cover;
    if (c) {
      const left = g.x + (g.w - cw) / 2, top = g.y + (g.h - ch) / 2;
      const x0 = Math.max(0, (c.x - left) / scale), y0 = Math.max(0, (c.y - top) / scale);
      const x1 = Math.min(W, (c.x + c.w - left) / scale), y1 = Math.min(H, (c.y + c.h - top) / scale);
      k.cover = x1 > x0 && y1 > y0 ? { x: Math.floor(x0), y: Math.floor(y0), w: Math.ceil(x1 - Math.floor(x0)), h: Math.ceil(y1 - Math.floor(y0)) } : null;
    } else k.cover = null;
    k.hudRight = k.cover && k.cover.x + k.cover.w >= W - 1 ? k.cover.x : W;
    document.body.dataset.screen = sh.L.screen || '';
    document.body.dataset.hudRight = k.hudRight;   // for tests
    document.body.dataset.cover = sh.L.cover ? [sh.L.cover.x, sh.L.cover.y, sh.L.cover.w, sh.L.cover.h].map(Math.round).join(',') : '';   // (tests: the pill, in page pixels)
    // Resizing a canvas clears it: only when the size really changed, and then draw the
    // frame again straight away so there's never an empty one on screen.
    const bw = Math.round((wide ? g.w : cw) * devicePixelRatio), bh = Math.round((wide ? g.h : ch) * devicePixelRatio);
    const resized = canvas.width !== bw || canvas.height !== bh;
    if (resized) { canvas.width = bw; canvas.height = bh; }
    const glKey = three && (wide ? `w${g.w}x${g.h}` : `${canvas.style.left}${canvas.style.top}${cw}x${ch}`);
    const glResized = three && (resized || glKey !== lastGl);
    if (glResized) {
      lastGl = glKey;
      Object.assign(three.canvas.style, { left: canvas.style.left, top: canvas.style.top, width: canvas.style.width, height: canvas.style.height });
      // Full sharpness, but capped at 2x: 3x costs a lot of battery for little gain.
      three.renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * k.renderScale);
      three.renderer.setSize(Math.round(wide ? g.w : cw), Math.round(wide ? g.h : ch), false);
      // (a computer's window has any shape; a game that frames its own view, setViewOffset, keeps it: Cragmoor)
      if (!three.camera.view?.enabled) { three.camera.aspect = wide ? g.w / g.h : W / H; three.camera.updateProjectionMatrix(); }
    }
    gameBox.style.background = game.background || '#000';
    if (sh.L.hinge) {
      hinge.hidden = false;
      Object.assign(hinge.style, { top: `${sh.L.hinge.y}px`, height: `${sh.L.hinge.h}px` });
    } else hinge.hidden = true;
    padEl.hidden = !sh.L.pad;
    if (sh.L.pad) pad.layout(sh.L.pad, sh.L.mode);
    stats.place(g.x + (g.w - cw) / 2 + 4, g.y + (g.h - ch) / 2 + GAME_INSET_TOP * scale + 2);
    sh.placeMenu();
    talk?.place();
    sh.ask?.place();
    corner.place(scale, (g.w - cw) / 2);
    if ((resized || glResized) && sh.started) sh.render();
  }

  // The installed app opens at one size and settles on another a moment later, and
  // folding or turning the phone fires several events through in-between sizes, with innerHeight
  // sometimes behind the screen's real size for a moment. Wait until the size holds still for a few
  // frames, then lay out once; and look again after 100 ms, 350 ms and 1 s, in case a size was
  // reported late. A layout is never trusted across a size change: every check measures afresh
  // (computeLayout) and the menus fit their text again each time.
  let relayoutTimer = 0, settling = false;
  const sizeNow = () => `${innerWidth}x${innerHeight}x${visualViewport?.width || 0}x${visualViewport?.height || 0}`;
  let rafRelayout = 0;
  let settleTimers = [];
  function scheduleRelayout() {
    // A computer's window being dragged bigger or smaller: follow it every frame (no fold to wait for)
    if (sh.L?.mode === 'desktop' && computeLayout().mode === 'desktop') {
      if (!rafRelayout) rafRelayout = requestAnimationFrame(() => { rafRelayout = 0; relayout(); });
      return;
    }
    clearTimeout(relayoutTimer);
    relayoutTimer = setTimeout(relayout, 400);
    for (const t of settleTimers) clearTimeout(t);
    settleTimers = [100, 350, 1000].map((ms) => setTimeout(relayout, ms));
    if (settling) return;
    settling = true;
    let seen = sizeNow(), still = 0, frames = 0;
    const watch = () => {
      const now = sizeNow();
      still = now === seen ? still + 1 : 0;
      seen = now;
      if (still >= 3 || ++frames > 30) { settling = false; relayout(); }
      else requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  }
  addEventListener('resize', scheduleRelayout);
  addEventListener('orientationchange', scheduleRelayout);
  addEventListener('pageshow', scheduleRelayout);
  addEventListener('focus', scheduleRelayout);
  document.addEventListener('fullscreenchange', scheduleRelayout);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) scheduleRelayout(); });
  visualViewport?.addEventListener('resize', scheduleRelayout);
  visualViewport?.addEventListener('scroll', scheduleRelayout);
  screen.orientation?.addEventListener?.('change', scheduleRelayout);
  Object.assign(sh, { relayout, placeOverGame });
}
