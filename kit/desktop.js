// A computer: keyboard and mouse, for every game. The finger or mouse on the game screen as input.pointer(), mouse
// buttons and wheel as keys, mouse look (pointer lock, "Click to play"), the line of keys across the top, full screen,
// the stats key, and the Controls page. Part of the shell kit.js starts (sh: what its parts share, listed there).
//
// Gives sh: applyMouse, locked, releaseLock, requestLock, showClickHint, updateKeyBar, showKeys, clearKeys,
// toggleFullscreen, controls; and k.mouseLook.

import { loadKeys } from './input.js';
import { createControls, keyHint } from './controls.js';
import { connected, padHint } from './controller.js';

const h = (tag, attrs = {}, ...children) => { const n = Object.assign(document.createElement(tag), attrs); n.append(...children); return n; };

export function createDesktop(sh) {
  const { game, entry, k, input, gameBox, canvas, three, stats } = sh;
  // the mouse's one speed and invert (Controls, Settings → Keyboard and mouse), and (a wideView game) the
  // interface size, kept with the keys on this device
  const applyMouse = (relay = true) => {
    const st = loadKeys(); input.mouseSens = 2 ** (((+st.sens || 5) - 5) / 2.5); input.mouseInvert = !!st.invert;
    const u = Math.max(0.5, Math.min(1, +st.ui || 1));
    if (u !== sh.uiScale) { sh.uiScale = u; if (relay && sh.L) sh.relayout(true); }
  };
  applyMouse(false);   // (before the first layout, which reads it)

  // The game screen is a touch screen too: fingers (or the mouse) on it become input.pointer(),
  // in game pixels. Ignored while the mouse is captured for mouse look.
  const toGame = (e) => {
    const r = canvas.getBoundingClientRect(), v = k.view;
    return [(e.clientX - r.left) / r.width * v.w + v.x, (e.clientY - r.top) / r.height * v.h + v.y];
  };
  const mouseInfo = (e) => (e.pointerType === 'mouse' ? { mouse: true, button: e.button, shift: e.shiftKey, ctrl: e.ctrlKey } : null);
  gameBox.addEventListener('pointerdown', (e) => {
    if (sh.menuOpen || document.pointerLockElement) return;
    input.pointerDown(e.pointerId, ...toGame(e), mouseInfo(e), e.isPrimary);
    try { gameBox.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
  });
  gameBox.addEventListener('pointermove', (e) => {
    input.pointerMove(e.pointerId, ...toGame(e));
    if (e.pointerType === 'mouse' && !locked()) input.setHover(...toGame(e), true, { shift: e.shiftKey, ctrl: e.ctrlKey });
  });
  gameBox.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') input.setHover(input.hov.x, input.hov.y, false); });
  const ptrUp = (e) => input.pointerUp(e.pointerId, ...toGame(e));
  gameBox.addEventListener('pointerup', ptrUp);
  gameBox.addEventListener('pointercancel', (e) => input.pointerUp(e.pointerId));
  gameBox.addEventListener('lostpointercapture', (e) => input.pointerUp(e.pointerId));   // a finger the page lost track of is let go
  gameBox.addEventListener('contextmenu', (e) => { if (sh.L?.mode === 'desktop' || game.mouseLook) e.preventDefault(); });

  // Mouse buttons and the wheel as keys ('Mouse0', 'WheelUp': input.js): while the mouse is captured.
  // The wheel's notches (input.wheel()) always.
  gameBox.addEventListener('mousedown', (e) => { if (locked() && !sh.menuOpen) { input.pressCode(`Mouse${e.button}`); if (e.button === 1) e.preventDefault(); } });
  addEventListener('mouseup', (e) => input.releaseCode(`Mouse${e.button}`));
  let wheelAcc = 0, wheelAt = 0;
  gameBox.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (sh.menuOpen) return;
    const dy = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 400 : 1);
    // a mouse wheel's notch is one big step; a trackpad sends many small ones: add them up
    if (Math.abs(dy) >= 50) { wheelAcc = 0; input.addWheel(dy, locked()); return; }
    if (e.timeStamp - wheelAt > 250 || Math.sign(dy) !== Math.sign(wheelAcc)) wheelAcc = 0;
    wheelAt = e.timeStamp; wheelAcc += dy;
    if (Math.abs(wheelAcc) >= 60) { input.addWheel(wheelAcc, locked()); wheelAcc = 0; }
  }, { passive: false });

  // The browser's own "press Esc to show your cursor" banner can't be turned off by a page. Chrome shows it each time
  // the mouse is captured, except when the page itself let go last (tried in Chrome, December 2026): Esc is the
  // browser letting go, so it comes back after an Esc, and doesn't after our menus and screens. So P opens the menu
  // as well as Esc, and in full screen we ask for the Esc key too (Esc is then ours; held, it leaves full screen).
  // Desktop mouse look: click the game to capture the mouse; it moves input.look() (left button =
  // ZR, right button = ZL by default: KEYS in input.js). Esc releases it (and opens the menu).
  // A game turns capturing off while it shows a screen to click on: k.mouseLook = false; setting it
  // back to true captures the mouse again. The raw mouse (no acceleration) where the browser has it.
  let mouseLookOn = !!game.mouseLook, releasing = false;
  const locked = () => document.pointerLockElement === gameBox;
  function releaseLock() { if (document.pointerLockElement) { releasing = true; document.exitPointerLock?.(); } }
  function canLock() { return sh.L?.mode === 'desktop' && !!game.mouseLook && mouseLookOn && sh.started && !sh.menuOpen && !sh.blocked && !sh.ownMenu() && !k.menu.open; }
  function requestLock() {
    if (!canLock() || locked() || !gameBox.requestPointerLock) return;
    const plain = () => { try { gameBox.requestPointerLock()?.catch?.(() => {}); } catch { /* not now */ } };
    try {
      const r = gameBox.requestPointerLock({ unadjustedMovement: true });
      r?.catch?.((err) => { if (err?.name === 'NotSupportedError') plain(); });
    } catch { plain(); }
  }
  Object.defineProperty(k, 'mouseLook', {
    get: () => mouseLookOn,
    set: (on) => {
      const was = mouseLookOn;
      mouseLookOn = !!on && !!game.mouseLook;
      if (!mouseLookOn && locked()) releaseLock();
      else if (mouseLookOn && !was) requestLock();   // back from a screen of the game's: capture again
    },
  });
  if (game.mouseLook) {
    gameBox.addEventListener('click', () => { if (canLock() && !locked()) requestLock(); });
    addEventListener('mousemove', (e) => { if (locked()) input.addMouseLook(e.movementX, e.movementY); });
    document.addEventListener('pointerlockchange', () => {
      document.body.dataset.locked = locked() ? '1' : '';
      if (locked()) { releasing = false; input.reset(); return; }
      if (releasing) { releasing = false; return; }
      if (sh.started && !sh.menuOpen && sh.L?.mode === 'desktop' && !sh.ownMenu()) sh.openMenu();
    });
  }
  // "Click to play": a computer's game with mouse look, the mouse not captured, nothing over it.
  const clickHint = h('div', { id: 'fa-click', hidden: true }, h('b', { textContent: 'Click to play' }), h('span', { textContent: 'P or Esc: menu' }));
  gameBox.append(clickHint);
  function showClickHint() {
    const on = canLock() && !locked() && !sh.overlayStep && !controls.open && input.by !== 'pad';
    if (clickHint.hidden === on) clickHint.hidden = !on;
  }
  // The keys on screen (a computer, or with a real controller its buttons): a line of the game's main keys across the
  // top of the window, while the pause menu is open and for the first seconds of play (each time play starts again).
  const keyBar = h('div', { id: 'fa-keyhint', hidden: true });
  document.body.append(keyBar);
  let keyBarUntil = 0, barFor = '';
  const clearKeys = () => { keyBar.textContent = ''; };      // (written again when next shown)
  const showKeys = (secs = 10) => { keyBarUntil = performance.now() + secs * 1000; };
  function updateKeyBar() {
    const pad = (sh.L?.mode === 'controller' || input.by !== 'keys') && connected(), who = pad ? pad.family : 'keys';
    if (who !== barFor) { barFor = who; clearKeys(); if (pad) showKeys(); }      // (picked up another: what its buttons do)
    // (a phone on its side has no room for it over the menu)
    const on = (sh.L?.mode === 'desktop' || (pad && sh.L?.mode === 'controller')) && !sh.blocked && !controls.open && !sh.overlayStep && (sh.menuOpen ? innerHeight > 500 : performance.now() < keyBarUntil);
    if (on && !keyBar.textContent) {   // one piece per key, each kept on one line
      const parts = (pad ? padHint(input, game, pad.family) : keyHint(input, game.padLabels, !!game.mouseLook)).split('   ·   ');
      keyBar.replaceChildren(...parts.flatMap((t, i) => [...(i ? [' · '] : []), h('span', { textContent: t })]));
    }
    keyBar.classList.toggle('fade', on && !sh.menuOpen && keyBarUntil - performance.now() < 1500);
    if (keyBar.hidden === on) keyBar.hidden = !on;
  }

  // Keys the kit keeps for itself on a computer: P the menu, F11 full screen, F3 stats (P and F3 unless the game has them); in the menu Tab moves.
  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen?.().catch?.(() => {});
    else document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.catch?.(() => {});
  }
  document.addEventListener('fullscreenchange', () => {
    // in full screen Chrome lets the game keep Ctrl+W and friends (sprinting while moving won't close the tab)
    if (document.fullscreenElement) navigator.keyboard?.lock?.(['Escape', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyT', 'KeyN', 'Tab'])?.catch?.(() => {});
    else navigator.keyboard?.unlock?.();
    if (sh.menuOpen && !sh.overlayStep) sh.pause.refresh();
  });
  input.onKey = (e) => {
    if (controls.open) return controls.key(e);
    if (e.code === 'F11' && sh.L?.mode === 'desktop') { if (!e.repeat) toggleFullscreen(); return true; }
    if (e.code === 'KeyP' && sh.L?.mode === 'desktop' && !sh.overlayStep && !e.ctrlKey && !input.byCode.has('KeyP')) { if (!e.repeat) input.onSystem?.('menu', 'escape'); return true; }
    if (sh.ask?.key(e)) return true;
    if (e.code === 'F3' && !e.repeat && !sh.overlayStep && !input.byCode.has('F3')) { stats.set(!stats.on); return true; }   // (unless the game has its own use for F3)
    if (e.code === 'Tab' && !sh.overlayStep && (sh.menuOpen || k.menu.open)) { (sh.menuOpen ? sh.pause : k.menu).move(0, e.shiftKey ? -1 : 1); return true; }
    return false;
  };
  // Ctrl held (sprinting) and the window about to close: ask first (Ctrl+W by accident)
  addEventListener('beforeunload', (e) => {
    if (sh.L?.mode === 'desktop' && sh.started && (input.codes.has('ControlLeft') || input.codes.has('ControlRight'))) { e.preventDefault(); e.returnValue = ''; }
  });
  // The pause menu's Controls (computers): every key the game uses, and changing them.
  const controls = createControls({
    parent: document.body, input, gameId: entry.id, title: game.title || entry.title, labels: game.padLabels || {},
    area: () => sh.menuArea(),
    onClose: () => { clearKeys(); sh.pauseFrame.suppress = false; if (sh.menuOpen) { sh.pause.refresh(); sh.placeMenu(); } input.reset(); },
    onMouse: () => applyMouse(),
    mouse: !!game.mouseLook, look: !!game.mouseLook, ui: !!(three && game.wideView),
  });
  Object.assign(sh, { applyMouse, locked, releaseLock, requestLock, showClickHint, updateKeyBar, showKeys, clearKeys, toggleFullscreen, controls });
}
