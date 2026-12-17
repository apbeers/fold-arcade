// Fold Arcade kit: runs a game module inside the console shell.
//
// A game is a module whose default export looks like:
//
//   export default {
//     title: 'Snake',
//     pad: 'dpad-ab',              // controller layout, see PAD_LAYOUTS in pad.js
//     width: 320, height: 180,     // the game's own resolution; the kit scales it to fit
//     maxHeight: 240,              // optional: the kit may make the game taller, up to this,
//                                  // to fill the screen. Read k.height; resize(k) is called when it changes
//     resize(k) {},                // optional: k.height or k.insetTop changed
//     init(k) {},                  // start or restart: reset ALL game state here
//     update(dt, k) {},            // fixed 60 steps per second, dt = 1/60
//     draw(ctx, k) {},             // draw in game coordinates (0..width, 0..height)
//   }
//
// `k` gives the game: k.input, k.sound, k.store, k.width, k.height, k.time, k.shake(px),
// and k.insetTop: game rows at the top hidden under the phone's status bar (keep the HUD below it).

import { GAMES } from '../games/games.js';
import { Input } from './input.js';
import { createPad } from './pad.js';
import { computeLayout, saveCrease, clearCrease } from './layout.js';
import * as sound from './sound.js';

const STEP = 1 / 60;
export const KIT_VERSION = 'kit 7';

export async function boot() {
  const id = new URLSearchParams(location.search).get('g');
  const entry = GAMES.find((g) => g.id === id);   // only ids from the registry can be loaded
  if (!entry) { location.replace('./'); return; }
  const mod = await import(`../games/${entry.id}/game.js`);
  start(mod.default, entry);
}

function makeStore(id) {
  const prefix = `fold-arcade.${id}.`;
  return {
    get(key, fallback = null) {
      try { const v = localStorage.getItem(prefix + key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; }
    },
    set(key, value) { try { localStorage.setItem(prefix + key, JSON.stringify(value)); } catch { /* storage full or blocked */ } },
  };
}

function h(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  Object.assign(n, attrs);
  n.append(...children);
  return n;
}

export function start(game, entry = { id: 'game', title: game.title }) {
  document.title = game.title || entry.title;
  // The game's background also fills the status bar strip and letterbox, so the
  // screen reads as one surface. Gameplay itself stays inside the safe area.
  document.body.style.background = game.background || '#000';
  const W = game.width || 320;
  const Hmin = game.height || 180;
  const Hmax = Math.max(Hmin, game.maxHeight || Hmin);
  let H = Hmin;

  // ---------------------------------------------------------------- shell DOM
  const gameBox = h('div', { id: 'fa-game' });
  const canvas = h('canvas');
  gameBox.append(canvas);
  const hinge = h('div', { id: 'fa-hinge' });
  const padEl = h('div', { id: 'fa-pad' });
  const menu = h('div', { id: 'fa-menu', hidden: true });
  const calib = h('div', { id: 'fa-calib', hidden: true });
  document.body.append(gameBox, hinge, padEl, menu, calib);
  const ctx = canvas.getContext('2d');

  // ---------------------------------------------------------------- game context
  const input = new Input();
  const k = {
    input,
    sound,
    store: makeStore(entry.id),
    width: W,
    height: H,
    insetTop: 0,
    time: 0,
    layout: null,
    shakeAmount: 0,
    shake(px) { k.shakeAmount = Math.max(k.shakeAmount, px); },
  };

  const pad = createPad(padEl, input, { layout: game.pad || 'dpad-ab', fourWay: !!game.fourWay, onMenu: () => toggleMenu() });
  input.onSystem = (what) => { if (what === 'menu') toggleMenu(); };
  function toggleMenu() {
    if (!calib.hidden) return;
    if (menuOpen) closeMenu(); else openMenu();
  }

  // ---------------------------------------------------------------- layout
  let L = null;
  let started = false;
  function relayout() {
    L = computeLayout(W / Hmin);
    k.layout = L;
    // Stretch the page over the dead band iOS leaves in installed apps (see layoutHeight).
    const stretch = L.height > innerHeight ? `${L.height}px` : '';
    document.documentElement.style.height = stretch;
    document.body.style.height = stretch;
    document.body.dataset.mode = L.mode;
    const g = L.game;
    // Pick the game height that fills the space best, within the game's range.
    H = Math.max(Hmin, Math.min(Hmax, Math.round(W * g.h / g.w)));
    const scale = Math.min(g.w / W, g.h / H);
    const cw = W * scale, ch = H * scale;
    const insetTop = Math.ceil(Math.max(0, (g.insetTop || 0) - (g.h - ch) / 2) / scale);
    const changed = H !== k.height || insetTop !== k.insetTop;
    k.height = H;
    k.insetTop = insetTop;
    if (changed && started) game.resize?.(k);
    Object.assign(gameBox.style, { left: `${g.x}px`, top: `${g.y}px`, width: `${g.w}px`, height: `${g.h}px` });
    Object.assign(canvas.style, { left: `${(g.w - cw) / 2}px`, top: `${(g.h - ch) / 2}px`, width: `${cw}px`, height: `${ch}px` });
    canvas.width = Math.round(cw * devicePixelRatio);
    canvas.height = Math.round(ch * devicePixelRatio);
    gameBox.style.background = game.background || '#000';
    calib.style.height = `${L.height}px`;
    if (L.hinge) {
      hinge.hidden = false;
      Object.assign(hinge.style, { top: `${L.hinge.y}px`, height: `${L.hinge.h}px` });
    } else hinge.hidden = true;
    padEl.hidden = !L.pad;
    if (L.pad) pad.layout(L.pad, L.mode);
    if (menuOpen) placeMenu();
  }

  // The installed app opens at one size and settles on another a moment later,
  // and folding/rotating fires several events: measure now and again shortly after.
  let relayoutTimer = 0;
  function scheduleRelayout() {
    requestAnimationFrame(relayout);
    clearTimeout(relayoutTimer);
    relayoutTimer = setTimeout(relayout, 300);
  }
  addEventListener('resize', scheduleRelayout);
  addEventListener('orientationchange', scheduleRelayout);
  visualViewport?.addEventListener('resize', scheduleRelayout);

  // ---------------------------------------------------------------- menu
  let menuOpen = false;
  let menuIndex = 0;
  let menuItems = [];

  function placeMenu() {
    // In split mode the menu covers only the game screen, so the pad can drive it.
    const r = L.mode === 'split' ? L.game : { x: 0, y: 0, w: L.width, h: L.height };
    Object.assign(menu.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
  }

  function buildMenu() {
    const items = [
      ['Resume', closeMenu],
      ['Restart', () => { closeMenu(); game.init(k); }],
    ];
    if (L.mode === 'split') items.push(['Adjust controller', openCalibration]);
    items.push(['Arcade', () => { location.href = './'; }]);
    menuItems = items;
    menu.innerHTML = '';
    const list = h('div', { className: 'fa-menu-list' },
      h('div', { className: 'fa-menu-title', textContent: game.title || entry.title }),
      h('div', { className: 'fa-menu-info', textContent: `${KIT_VERSION} · ${L.mode} · ${L.width}×${L.height}${L.crease ? ` · split ${Math.round(L.crease.y)} (${L.crease.source})` : ''}` }));
    items.forEach(([label, fn], i) => {
      const b = h('button', { textContent: label });
      b.addEventListener('click', fn);
      b.addEventListener('pointerenter', () => { menuIndex = i; highlightMenu(); });
      list.append(b);
    });
    menu.append(list);
    highlightMenu();
  }

  function highlightMenu() {
    menu.querySelectorAll('button').forEach((b, i) => b.classList.toggle('sel', i === menuIndex));
  }

  function openMenu() {
    if (menuOpen || !calib.hidden) return;
    menuOpen = true;
    menuIndex = 0;
    buildMenu();
    placeMenu();
    menu.hidden = false;
  }

  function closeMenu() {
    menuOpen = false;
    menu.hidden = true;
    input.reset();
    pad.releaseAll();
  }

  function menuStep() {
    if (input.pressed('down')) { menuIndex = (menuIndex + 1) % menuItems.length; highlightMenu(); }
    if (input.pressed('up')) { menuIndex = (menuIndex - 1 + menuItems.length) % menuItems.length; highlightMenu(); }
    if (input.pressed('a') || input.pressed('start')) menuItems[menuIndex][1]();
    else if (input.pressed('b')) closeMenu();
  }

  // ---------------------------------------------------------------- crease calibration
  function openCalibration() {
    closeMenu();
    menuOpen = true; // keep the game paused
    let y = L.crease.y;
    calib.innerHTML = '';
    const line = h('div', { className: 'fa-calib-line' });
    const label = h('div', { className: 'fa-calib-label' });
    const done = () => { calib.hidden = true; menuOpen = false; input.reset(); };
    const bar = h('div', { className: 'fa-calib-buttons' },
      h('button', { textContent: 'Save', onclick: () => { saveCrease(y / L.height); relayout(); done(); } }),
      h('button', { textContent: 'Reset', onclick: () => { clearCrease(); relayout(); done(); } }),
      h('button', { textContent: 'Cancel', onclick: done }));
    const help = h('div', { className: 'fa-calib-help', textContent: 'Drag the red line to where the controller should start' });
    calib.append(help, line, label, bar);
    const show = () => {
      line.style.top = `${y}px`;
      label.style.top = `${y + 8}px`;
      label.textContent = `${Math.round(y)}px · ${(y / L.height * 100).toFixed(1)}% (was: ${L.crease.source})`;
    };
    const drag = (e) => { if (e.target.closest('button')) return; y = Math.max(40, Math.min(L.height - 40, e.clientY)); show(); };
    calib.onpointerdown = (e) => { if (!e.target.closest('button')) { calib.setPointerCapture(e.pointerId); drag(e); } };
    calib.onpointermove = (e) => { if (calib.hasPointerCapture(e.pointerId)) drag(e); };
    show();
    calib.hidden = false;
  }

  // ---------------------------------------------------------------- loop
  let last = performance.now();
  let acc = 0;
  let running = true;

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    if (!running) return;
    acc += dt;
    let steps = 0;
    while (acc >= STEP && steps < 8) {
      input.beginStep();
      if (menuOpen) { if (calib.hidden) menuStep(); }
      else { game.update(STEP, k); k.time += STEP; }
      input.endStep();
      acc -= STEP;
      steps++;
    }
    if (steps === 8) acc = 0;
    render();
  }

  function render() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = game.background || '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const sx = canvas.width / W, sy = canvas.height / H;
    let ox = 0, oy = 0;
    if (k.shakeAmount > 0.1 && !menuOpen) {
      ox = (Math.random() * 2 - 1) * k.shakeAmount;
      oy = (Math.random() * 2 - 1) * k.shakeAmount;
      k.shakeAmount *= 0.88;
    } else k.shakeAmount = 0;
    ctx.setTransform(sx, 0, 0, sy, ox * sx, oy * sy);
    game.draw(ctx, k);
  }

  // ---------------------------------------------------------------- app lifecycle
  let wakeLock = null;
  async function keepAwake() {
    try { if (!wakeLock && navigator.wakeLock && !document.hidden) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch { /* not allowed */ }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      running = false;
      sound.suspend();
      input.reset();
      pad.releaseAll();
      openMenu();
    } else {
      last = performance.now();
      acc = 0;
      running = true;
      sound.resume();
      keepAwake();
    }
  });

  const firstTouch = () => { sound.unlock(); keepAwake(); };
  addEventListener('pointerdown', firstTouch);
  addEventListener('keydown', firstTouch);

  // Stop iOS from zooming, scrolling the page or showing callouts while playing.
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

  // ---------------------------------------------------------------- go
  relayout();
  game.init(k);
  started = true;
  requestAnimationFrame(frame);
  return k;
}
