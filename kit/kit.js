// Fold Arcade kit: runs a game module inside the console shell.
//
// It runs on a phone held upright (made for the iPhone Duo, open or closed; any other phone
// or tablet works too: see layout.js). The game is on top, the controller below, and every
// game is 320 x 225 game pixels
// (GAME_W x GAME_H in layout.js). The top 40 rows sit under the status bar (k.insetTop):
// draw there freely, but keep text below it.
//
// A game is a module whose default export looks like:
//
//   export default {
//     title: 'Snake',
//     pad: 'dpad-ab',              // controller layout, see PAD_LAYOUTS in pad.js
//     background: '#0a0d12',
//     init(k) {},                  // new game: reset ALL game state here (back to the title screen)
//     update(dt, k) {},            // fixed 60 steps per second, dt = 1/60
//     draw(ctx, k) {},             // draw in game coordinates (0..320, 0..225)
//
//     // optional
//     save(k) {},                  // return plain JSON data for the game in progress, or null
//                                  // when there's nothing to resume (title, game over)
//     load(data, k) {},            // restore what save() returned; throw if it doesn't fit
//     saveVersion: 1,              // bump when the saved shape changes, and add a conversion:
//     saveMigrations: { 2: (data) => newData },   // from the version before; chained for old
//                                  // saves. A save that fails to convert or load is kept
//                                  // aside (storage.js), never deleted, and retried later.
//     handlesStart: false,         // true: the game reads START itself instead of the kit pausing
//     renderer: 'three',           // 3D: see "3D games" below
//     padLabels: { a: 'JUMP' },    // small labels under the controller's buttons
//     newGameModes: [['Survival', 'survival'], ['Creative', 'creative']],
//                                  // menu → New game asks which; init(k) reads k.newGameMode
//                                  // (null when the game starts on its own, e.g. first launch)
//     music: true,                 // the game plays k.music: adds Music On/Off to the menu
//     resumePlaying: true,         // reopening a saved game goes straight back to playing,
//                                  // not to the pause menu (and so does coming back to the app)
//     inMenu(k) {},                // true while the game shows its own menu (a title screen): the kit
//                                  // then doesn't pause by itself (folding, turning, the mouse let go);
//                                  // the player comes back to that menu. START still opens the kit's.
//     mouseLook: true,             // desktop: click the game to capture the mouse for input.look();
//                                  // set k.mouseLook = false while showing a screen to click on
//     menuItems(k) {},             // extra pause menu entries after New game: [[label, fn], ...] (asked each
//                                  // time the menu opens; the menu closes before fn runs), e.g. Photo mode
//     cloudWorld(k) {},            // a world kept in k.db to copy to the account's cloud saves too:
//                                  // return { id, prefixes: ['<id>:', 'save:<id>'] } or null (online.js)
//   }
//
// Manual and Ask: ship games/<id>/manual.js (export const MANUAL = [{ title, body }]) and the pause
// menu gets Manual (the viewer) and Ask (the offline helper chat); see help.js. Every game has one.
//
// `k` gives the game:
//   k.input     buttons and sticks (input.js)        k.sound    tone/noise/play('coin') (sound.js)
//   k.store     the game's own key/value storage     k.scores   top-10 high scores (storage.js)
//   k.save      the resume slot: k.save.clear() at game over (storage.js)
//   k.fx        particles and floating text (fx.js)  k.ui       HUD, title/game-over panels (ui.js)
//   k.music     calm generated background music: play({ mood }), set({ mood }), stop() (music.js)
//   k.util      clamp, lerp, collisions, timers (util.js)
//   k.achieve(id)  unlock one of the game's achievements (listed in games/games.js; score, play time
//               and play-count ones unlock by themselves). k.achieved(id) says if it's unlocked.
//   k.db        bulk storage in IndexedDB, async (db.js); null where unavailable. A connection iOS
//               dropped (back from the background) is opened again by itself
//   k.online    the phone's online account and always-on game servers (online.js, docs/online.md):
//               account(), name, createServer(name, settings), myServers(), session(serverId, opts) (a
//               Session to join as a guest), ui.create(defaultName, settings) / ui.show(server) / ui.join()
//               (screens over the game), ui.askName({ title, value, help, button, placeholder, inputMode })
//               (a text box over the game, for any short name; resolves to the text or null),
//               ui.askText({ title, value, help, button, placeholder, maxLength, examples, toggles }) (a bigger,
//               several-line text box with example chips and tick boxes; resolves to { text, toggles } or null),
//               ui.saveFile({ title, help, name, text, type }) (share or download a file the game made,
//               behind a Save button) and ui.openFile({ title, help, accept }) (pick a file: resolves to
//               { name, text } or null), ui.showCode({ title, help, code, qr }) (a short code as text with Copy,
//               and as a QR code), ui.scanCode({ title, help, placeholder, check }) (scan a QR code or type /
//               paste a code; resolves to the text check(text) accepts, or null), takeJoin() (a server id
//               the game was opened with). Fails gently
//               offline (the files work offline too).
//   k.helper    the on-device language model (helper.js; Qwen2.5 1.5B through WebLLM, in a worker, offline once
//               downloaded) writing JSON for the game: status() -> { state: 'ready' | 'downloading' |
//               'unavailable' | 'checking', progress, reason, model }; refresh() (a Promise of the same, checked
//               now); onStatus(fn); generate({ system, prompt, messages, schema, maxTokens, temperature,
//               onProgress, signal }) -> Promise of the parsed JSON, held to the JSON Schema while it's written
//               (rejects with name 'AbortError', 'HelperUnavailable' (.reason) or 'HelperJSONError' (.text));
//               parseJSON(text) (forgiving: fences, trailing commas, a cut-off answer). The context is 4,096
//               tokens (contextTokens): prompt and answer together. Cragmoor's world maker uses it (maker.js).
//   k.chat      the helper chat (chat.js) for the game's own uses: addMode({ id, label, title, when(), intro(api),
//               reply(text, api), placeholder }) adds a tab next to Ask (api: say(text, { title, about, rows,
//               notes, chips, buttons: [{ label, go, main }] }) -> { text(), thinking(), buttons(), remove() },
//               thinking(), send(text) (as if typed), signal (Stop), setPlaceholder, setSize, collapse, close, clear); removeMode(id);
//               refresh(); open({ mode, size: 'max' | 'full' | 'mini', question }); close(); isOpen, size, mode;
//               menus (set it true while the game shows its own menus: the size kept for them is apart from
//               play's, maximized by default). Sizes: max (the whole screen), full (the game screen), mini.
//   k.net.session(opts)  a play-together Session (session.js): s.open, and s.connected (open with
//               someone still linked: a host whose guests all left, or a guest whose link died, isn't)
//   k.width (320), k.height (225), k.insetTop (40: rows under the status bar), k.time, k.shake(px)
//   k.cover     what the phone draws over the game, in game pixels ({ x, y, w, h }), or null:
//               on the outer screen, the status bar pill in the top-right corner. Keep text
//               and buttons out of it. k.hudRight is the right edge to use for the top HUD
//               (k.width, or k.cover.x). k.ui.hud already does this.
//
// Saving: the kit calls save(k) every few seconds while playing, when the menu opens and
// when the app goes to the background. On the next launch it calls init(k), then
// load(data, k), and opens the menu paused so the player picks up where they left off.
// START pauses (opens the menu) unless the game sets handlesStart.
//
// 3D games: set renderer: 'three'. The kit loads Three.js (kit/vendor/three.min.js) and
// gives k.three = { THREE, scene, camera, renderer }. Build the scene in init (or lazily),
// move things in update/draw; the kit renders scene + camera every frame at the screen's
// full sharpness, after draw(). draw(ctx, k) still gets the 2D canvas, now transparent
// and on top of the 3D view, in the same 320 x 225 game coordinates: use it for the HUD,
// k.ui panels and k.fx. The camera's aspect ratio is fixed to the game area.
// To draw the frame yourself (render targets, post-processing), set k.three.render to a
// function: the kit calls it instead of renderer.render(scene, camera).

import { GAMES } from '../games/games.js';
import { Input } from './input.js';
import { createPad } from './pad.js';
import { computeLayout, saveCrease, clearCrease, setController, GAME_W, GAME_H, GAME_INSET_TOP } from './layout.js';
import * as sound from './sound.js';
import * as music from './music.js';
import { makeStore, makeSave, makeScores, settings, requestPersistence } from './storage.js';
import { createFx } from './fx.js';
import { makeDB, idle as dbIdle } from './db.js';
import { openSaves } from './saves.js';
import { claimWriter } from './locks.js';
import { quotaNotice } from './storage-info.js';
import { isReadOnly } from './health.js';
import { createUI } from './ui.js';
import { createNet } from './net.js';
import { Lockstep } from './lockstep.js';
import { Session, Smooth } from './session.js';
import * as online from './online.js';
import * as util from './util.js';
import { createTracker } from './achievements.js';
import { createStats } from './stats.js';
import { loadManual } from './manual-data.js';
import { createHelp } from './help.js';
import { helperApi } from './helper.js';

const STEP = 1 / 60;
import { KIT_VERSION } from './version.js';
import { noteProblem } from './problems.js';
export { KIT_VERSION };
const AUTOSAVE_SECS = 180;   // while playing; also on pause, leaving and switching apps. Tests: play.html?g=<id>&autosave=2

export async function boot() {
  const id = new URLSearchParams(location.search).get('g');
  const entry = GAMES.find((g) => g.id === id);   // only ids from the registry can be loaded
  if (!entry) { location.replace('./'); return; }
  // The game's manual (games/<id>/manual.js) loads alongside it: Manual and Ask in the menu.
  const [mod, manual] = await Promise.all([import(`../games/${entry.id}/game.js`), loadManual(entry.id)]);
  const opts = { manual };
  if (mod.default.renderer === 'three') opts.THREE = await import('./vendor/three.min.js');
  // One tab or window writes a game at a time (locks.js); its saves are read from IndexedDB before it starts (saves.js).
  opts.writer = await claimWriter(entry.id).catch(() => null);
  opts.saves = await openSaves(entry.id).catch(() => null);
  start(mod.default, entry, opts);
}

function h(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  Object.assign(n, attrs);
  n.append(...children);
  return n;
}

export function start(game, entry = { id: 'game', title: game.title }, opts = {}) {
  document.title = game.title || entry.title;
  // The game's background also fills the status bar strip and letterbox, so the
  // screen reads as one surface. Gameplay itself stays inside the safe area.
  document.body.style.background = game.background || '#000';
  const W = GAME_W, H = GAME_H;

  // ---------------------------------------------------------------- shell DOM
  const gameBox = h('div', { id: 'fa-game' });
  gameBox.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });   // no selection magnifier on the game screen
  const canvas = h('canvas');
  // 3D games draw into a WebGL canvas under the 2D one.
  const THREE = opts.THREE || null;
  let three = null;
  if (THREE) {
    const gl = h('canvas', { className: 'fa-gl' });
    gameBox.append(gl);
    const renderer = new THREE.WebGLRenderer({ canvas: gl, antialias: true, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const camera = new THREE.PerspectiveCamera(60, W / H, 0.5, 2000);
    three = { THREE, renderer, camera, scene: new THREE.Scene(), canvas: gl, render: null };
  }
  gameBox.append(canvas);
  const hinge = h('div', { id: 'fa-hinge' });
  const padEl = h('div', { id: 'fa-pad' });
  const menu = h('div', { id: 'fa-menu', hidden: true });
  const calib = h('div', { id: 'fa-calib', hidden: true });
  // Shown instead of the game when the phone isn't open and upright.
  const block = h('div', { id: 'fa-block', hidden: true });
  document.body.append(gameBox, hinge, padEl, menu, calib, block);
  const ctx = canvas.getContext('2d');
  const stats = createStats({ parent: document.body, id: entry.id, three });

  // ---------------------------------------------------------------- game context
  const input = new Input();
  const k = {
    // seconds between timed saves during play (games with their own timed writes follow it too)
    autosaveSecs: Math.max(1, +new URLSearchParams(location.search).get('autosave') || AUTOSAVE_SECS),
    input,
    sound,
    music,
    newGameMode: null,
    store: makeStore(entry.id, opts.saves || null),
    save: makeSave(entry.id, game.saveVersion || 1, game.saveMigrations || {}, opts.saves || null),
    scores: makeScores(entry.id),
    db: makeDB(entry.id),
    fx: createFx(),
    util,
    width: W,
    height: H,
    insetTop: GAME_INSET_TOP,
    cover: null,
    hudRight: W,
    time: 0,
    layout: null,
    three,
    shakeAmount: 0,
    shake(px) { k.shakeAmount = Math.max(k.shakeAmount, px); },
  };
  k.ui = createUI(k);
  // Achievements and play stats (achievements.js): rules in games.js; k.achieve(id) for the game's own.
  let banner = null;
  const tracker = createTracker(entry.id, (a) => { banner = { a, t0: performance.now() }; sound.play('power'); });
  const submitScore = k.scores.submit.bind(k.scores);
  k.scores.submit = (score, extra) => { const r = submitScore(score, extra); tracker.score(score); return r; };
  k.achieve = (id) => tracker.achieve(id);
  k.problem = (text) => { console.warn(`${entry.id}:`, text); noteProblem(entry.id, text); };
  k.achieved = (id) => tracker.has(id);
  tracker.opened();
  // Screens over the game (pairing, online): the game screen's box, and --fa-top (how far down the
  // status bar reaches) so their ✕ and text stay below it.
  function placeOverGame(el) {
    const r = L.mode === 'split' ? L.game : { x: 0, y: 0, w: L.width, h: L.height };
    const top = L.mode === 'split' ? Math.max((L.safe?.top || 0) - r.y, r.h * GAME_INSET_TOP / GAME_H) : (L.safe?.top || 0);
    Object.assign(el.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px`, paddingTop: `${Math.round(top) + 4}px` });
    el.style.setProperty('--fa-top', `${Math.round(top)}px`);
  }
  // Two phones: k.net.host() / join() pair over QR codes (see net.js); k.net.Lockstep runs a
  // deterministic game on both (see lockstep.js). The pairing screen sits over the game screen.
  k.net = createNet({
    parent: document.body,
    placeOver: (el) => {
      placeOverGame(el);
    },
    onOpenChange: (open) => { input.reset(); pad.releaseAll?.(); if (open && document.pointerLockElement) document.exitPointerLock?.(); },
  });
  k.net.Lockstep = Lockstep;
  // More than two phones, host-led (see session.js): k.net.session({ max, info }), k.net.Smooth.
  k.net.session = (opts) => new Session(k.net, opts);
  k.net.Smooth = Smooth;
  // Online (online.js): the phone's account, cloud saves and always-on servers. Screens over the game
  // for naming a server, showing its code and scanning one. All of it is optional: offline, calls fail.
  k.online = online.createOnline({
    game: entry.id, parent: document.body,
    placeOver: (el) => {
      placeOverGame(el);
    },
    onOpenChange: (open) => { input.reset(); pad.releaseAll?.(); if (open && document.pointerLockElement) document.exitPointerLock?.(); },
  });
  // The helper's model writing JSON for the game (helper.js): k.helper.status(), generate({ ... }).
  k.helper = helperApi;
  sound.setMuted(!settings.get('sound'));
  requestPersistence();

  // ---------------------------------------------------------------- saving
  // Write the game in progress. save(k) returning null means "nothing to resume".
  let lastSave = 0;
  // k.saveReason is 'auto' for the timed save during play (a game may spread heavy writes over the next
  // frames then), and 'now' when the player pauses, leaves or switches apps (write everything at once).
  function autosave(reason = 'now') {
    if (!game.save || !started || isReadOnly(entry.id)) return;     // (another tab or window is the one saving it)
    try {
      k.saveReason = reason;
      const data = game.save(k);
      if (data == null) k.save.clear(); else k.save.write(data);
      // cloud saves (online.js): throttled, only with an account and Cloud saves on
      if (data != null) online.savedGame(entry.id, reason, game.cloudWorld?.(k) || null);
    } catch (e) { console.warn('save failed', e); }
    lastSave = k.time;
    tracker.flush();
  }
  // Another tab or window takes the game over (locks.js): save everything, and let it go once written.
  if (opts.writer) opts.writer.beforeHandoff = async () => { autosave('now'); await Promise.all([k.save.flushed(), dbIdle()]); };
  function newGame(mode = null) {
    k.save.clear();
    k.fx.clear();
    k.newGameMode = mode;
    game.init(k);
  }

  input.remap = { ...settings.get('buttons') };
  const pad = createPad(padEl, input, {
    layout: game.pad || 'dpad-ab', fourWay: !!game.fourWay, labels: game.padLabels || {}, onMenu: () => toggleMenu(),
    lefty: !!settings.get('lefty'), remap: input.remap,
  });

  // The game screen is a touch screen too: fingers (or the mouse) on it become input.pointer(),
  // in game pixels. Ignored while the mouse is captured for mouse look.
  const toGame = (e) => {
    const r = canvas.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H];
  };
  gameBox.addEventListener('pointerdown', (e) => {
    if (menuOpen || document.pointerLockElement) return;
    input.pointerDown(e.pointerId, ...toGame(e));
    try { gameBox.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
  });
  gameBox.addEventListener('pointermove', (e) => input.pointerMove(e.pointerId, ...toGame(e)));
  const ptrUp = (e) => input.pointerUp(e.pointerId, ...toGame(e));
  gameBox.addEventListener('pointerup', ptrUp);
  gameBox.addEventListener('pointercancel', (e) => input.pointerUp(e.pointerId));

  // Desktop mouse look: click the game to capture the mouse; it moves input.look(),
  // left button = ZR, right button = ZL. Esc releases it (and opens the menu).
  // A game turns capturing off while it shows a screen to click on: k.mouseLook = false.
  let mouseLookOn = !!game.mouseLook, releasing = false;
  const locked = () => document.pointerLockElement === gameBox;
  Object.defineProperty(k, 'mouseLook', {
    get: () => mouseLookOn,
    set: (on) => { mouseLookOn = !!on && !!game.mouseLook; if (!mouseLookOn && locked()) { releasing = true; document.exitPointerLock(); } },
  });
  if (game.mouseLook) {
    gameBox.addEventListener('click', () => { if (L?.mode === 'desktop' && mouseLookOn && !menuOpen && !locked()) gameBox.requestPointerLock?.(); });
    addEventListener('mousemove', (e) => { if (locked()) input.addLook(e.movementX / 700, e.movementY / 700); });
    gameBox.addEventListener('mousedown', (e) => { if (locked()) input.down('keys', e.button === 2 ? 'zl' : 'zr'); });
    addEventListener('mouseup', (e) => input.up('keys', e.button === 2 ? 'zl' : 'zr'));
    gameBox.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      if (releasing) { releasing = false; return; }
      if (!locked() && started && !menuOpen && L?.mode === 'desktop' && !ownMenu()) openMenu();
    });
  }
  input.onSystem = (what) => { if (what === 'menu') toggleMenu(); };
  // Android's Back gesture or button (and a browser's Back) works like Escape: it opens or closes the
  // pause menu instead of leaving the game. Home in the menu leaves (saving first).
  history.pushState({ faGame: 1 }, '');
  addEventListener('popstate', () => { history.pushState({ faGame: 1 }, ''); input.onSystem?.('menu'); });
  function toggleMenu() {
    if (!calib.hidden) return;
    if (overlayStep && help.escape()) return;   // START / Escape on the manual or helper: back to the menu
    if (menuOpen) closeMenu(); else openMenu();
  }

  // ---------------------------------------------------------------- layout
  let L = null;
  let started = false;
  const BLOCK_TEXT = {
    rotate: ['Turn the phone upright', 'Hold it upright: the game on top, the controller below. Or connect a Bluetooth controller to play sideways.'],
    unsupported: ['Needs a touch screen', 'Fold Arcade plays on a phone held upright, with the controller on the bottom of the screen.'],
  };
  let blocked = false;
  let lastScreen = null;
  let lastKey = '';

  function relayout() {
    const next = computeLayout();
    // Nothing moved: leave the page alone. Every write below can blank the canvas for a
    // frame, which is what made folding and turning flicker.
    const key = JSON.stringify([next, innerHeight]);
    if (key === lastKey) return;
    lastKey = key;
    const before = lastScreen;
    L = next;
    lastScreen = L.screen;
    k.layout = L;
    // Stretch the page over the dead band iOS leaves in installed apps (see layoutHeight).
    const stretch = L.height > innerHeight ? `${L.height}px` : '';
    document.documentElement.style.height = stretch;
    document.body.style.height = stretch;
    document.body.dataset.mode = L.mode;

    const wasBlocked = blocked;
    blocked = !L.game;
    gameBox.hidden = blocked;
    block.hidden = !blocked;
    if (blocked) {
      if (!wasBlocked && started) { autosave(); help.closeAll(); closeMenu(); input.reset(); pad.releaseAll(); }
      sound.pauseLoops(true);
      const [title, text] = BLOCK_TEXT[L.mode];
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
    if (started && (wasBlocked || (before && before !== L.screen))) {
      if (!wasBlocked) { autosave(); input.reset(); pad.releaseAll(); }
      if (!ownMenu()) openMenu();          // (on the game's own menu: back to that menu)
    }

    const g = L.game;
    const scale = Math.min(g.w / W, g.h / H);
    const cw = W * scale, ch = H * scale;
    Object.assign(gameBox.style, { left: `${g.x}px`, top: `${g.y}px`, width: `${g.w}px`, height: `${g.h}px` });
    Object.assign(canvas.style, { left: `${(g.w - cw) / 2}px`, top: `${(g.h - ch) / 2}px`, width: `${cw}px`, height: `${ch}px` });
    // The covered corner, in game pixels.
    const c = L.cover;
    if (c) {
      const left = g.x + (g.w - cw) / 2, top = g.y + (g.h - ch) / 2;
      const x0 = Math.max(0, (c.x - left) / scale), y0 = Math.max(0, (c.y - top) / scale);
      const x1 = Math.min(W, (c.x + c.w - left) / scale), y1 = Math.min(H, (c.y + c.h - top) / scale);
      k.cover = x1 > x0 && y1 > y0 ? { x: Math.floor(x0), y: Math.floor(y0), w: Math.ceil(x1 - Math.floor(x0)), h: Math.ceil(y1 - Math.floor(y0)) } : null;
    } else k.cover = null;
    k.hudRight = k.cover && k.cover.x + k.cover.w >= W - 1 ? k.cover.x : W;
    document.body.dataset.screen = L.screen || '';
    document.body.dataset.hudRight = k.hudRight;   // for tests
    // Resizing a canvas clears it: only when the size really changed, and then draw the
    // frame again straight away so there's never an empty one on screen.
    const bw = Math.round(cw * devicePixelRatio), bh = Math.round(ch * devicePixelRatio);
    const resized = canvas.width !== bw || canvas.height !== bh;
    if (resized) { canvas.width = bw; canvas.height = bh; }
    if (three && resized) {
      Object.assign(three.canvas.style, { left: canvas.style.left, top: canvas.style.top, width: canvas.style.width, height: canvas.style.height });
      // Full sharpness, but capped at 2x: 3x costs a lot of battery for little gain.
      three.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      three.renderer.setSize(Math.round(cw), Math.round(ch), false);
    }
    gameBox.style.background = game.background || '#000';
    calib.style.height = `${L.height}px`;
    if (L.hinge) {
      hinge.hidden = false;
      Object.assign(hinge.style, { top: `${L.hinge.y}px`, height: `${L.hinge.h}px` });
    } else hinge.hidden = true;
    padEl.hidden = !L.pad;
    if (L.pad) pad.layout(L.pad, L.mode);
    stats.place(g.x + (g.w - cw) / 2 + 4, g.y + (g.h - ch) / 2 + GAME_INSET_TOP * scale + 2);
    if (menuOpen) placeMenu();
    help.place();
    if (resized && started) render();
  }

  // The installed app opens at one size and settles on another a moment later, and
  // folding or turning the phone fires several events through in-between sizes. Wait
  // until the size holds still for a few frames, then lay out once (and check again a
  // little later in case it moved after all).
  let relayoutTimer = 0, settling = false;
  const sizeNow = () => `${innerWidth}x${innerHeight}x${visualViewport?.width || 0}x${visualViewport?.height || 0}`;
  function scheduleRelayout() {
    clearTimeout(relayoutTimer);
    relayoutTimer = setTimeout(relayout, 400);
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
  visualViewport?.addEventListener('resize', scheduleRelayout);

  // ---------------------------------------------------------------- menu
  let menuOpen = false;
  let menuIndex = 0;
  let menuItems = [];
  let menuNote = '';

  // In split mode the menu covers only the game screen, so the pad can drive it.
  const menuArea = () => (L.mode === 'split' ? L.game : { x: 0, y: 0, w: L.width, h: L.height });
  function placeMenu() {
    const r = menuArea();
    Object.assign(menu.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
  }

  // ---------------------------------------------------------------- manual and helper (help.js)
  // Every game with a games/<id>/manual.js gets Manual and Ask in this menu. While the manual
  // or the full-screen helper is up the game stays paused and overlayStep reads the controller;
  // the minimized helper sits in a corner while the game runs.
  let overlayStep = null;
  let help = createHelp({ manual: null });
  // k.chat: the game's own uses of the helper chat (its modes, opening it from its own menus).
  const chatModes = [];
  k.chat = {
    menus: false,          // the game sets it true while it shows its own menus (not playing): the chat's
                           // size is kept apart for them, maximized unless the player changes it
    addMode(m) {
      if (!m?.id || m.id === 'ask') throw new Error('k.chat.addMode needs an id (not "ask")');
      const i = chatModes.findIndex((x) => x.id === m.id);
      if (i >= 0) chatModes[i] = m; else chatModes.push(m);
      help.refreshModes();
    },
    removeMode(id) { const i = chatModes.findIndex((x) => x.id === id); if (i >= 0) chatModes.splice(i, 1); help.refreshModes(); },
    // what's offered changed (a mode's when()): the tabs follow
    refresh() { help.refreshModes(); },
    // open({ mode, size: 'max' | 'full' | 'mini', question }): false when the game has no manual (no chat)
    open(o = {}) { if (!help.has || !started) return false; return help.openChat({ ...o, from: 'game' }); },
    close() { help.closeChat(); },
    get has() { return !!help.has; },
    get isOpen() { return !!help.chat?.open; },
    get size() { return help.chat?.open ? help.chat.mode : null; },
    get mode() { return help.chat?.open ? help.chat.conversation : null; },
  };
  (opts.manual !== undefined ? Promise.resolve(opts.manual) : loadManual(entry.id)).then((manual) => {
    help = createHelp({
      title: game.title || entry.title, manual,
      fullArea: menuArea,
      // the chat's normal size: the game screen and the top of the controller, down to about where the phone's
      // keyboard comes up (it fits above the keyboard while typing: chat.js), so a conversation has room to read
      chatArea: () => (L.mode === 'split' ? { ...L.game, h: Math.max(L.game.h, Math.round(L.height * 0.6) - L.game.y) } : menuArea()),
      // maximized: the whole screen inside the side safe areas (the panel keeps clear of the top and bottom ones)
      maxArea: () => ({ x: L.safe?.left || 0, y: 0, w: L.width - (L.safe?.left || 0) - (L.safe?.right || 0), h: L.height }),
      coverArea: () => L.cover || null,
      gameArea: () => L.game || menuArea(),
      modes: () => chatModes.filter((m) => { try { return !m.when || m.when(); } catch { return false; } }),
      store: k.store,
      context: () => (k.chat.menus ? 'menus' : 'play'),
      hold: (step) => {
        if (!menuOpen) { autosave(); sound.pauseLoops(true); menuOpen = true; }
        menu.hidden = true;
        overlayStep = step;
        input.reset(); pad.releaseAll();
      },
      toMenu: () => { overlayStep = null; if (!menuOpen) { menuOpen = true; sound.pauseLoops(true); } buildMenu(); placeMenu(); menu.hidden = false; input.reset(); },
      play: () => { overlayStep = null; closeMenu(); },
    });
    if (menuOpen && !overlayStep && !menu.hidden && !menuSub) buildMenu();
  });

  let menuSub = null, newIndex = 1;
  function buildMenu(sub = null) {
    menuSub = sub;
    if (sub === 'new') {
      // New game with a choice of modes (game.newGameModes)
      menuItems = [...game.newGameModes.map(([label, mode]) => [`New ${label} game`, () => { closeMenu(); newGame(mode); }]),
        ['Back', () => { menuIndex = newIndex; buildMenu(); }]];
      return showMenu('New game');
    }
    const items = [
      ['Resume', closeMenu],
      ['New game', game.newGameModes?.length ? () => { menuIndex = 0; buildMenu('new'); } : () => { closeMenu(); newGame(); }],
      // the game's own entries (game.menuItems(k) → [[label, fn]]), each closing the menu first
      ...(game.menuItems?.(k) || []).map(([label, fn]) => [label, () => { closeMenu(); fn(); }]),
      [`Sound: ${settings.get('sound') ? 'On' : 'Off'}`, () => {
        settings.set('sound', !settings.get('sound'));
        sound.setMuted(!settings.get('sound'));
        buildMenu();
      }],
    ];
    if (game.music) items.push([`Music: ${settings.get('music') ? 'On' : 'Off'}`, () => { settings.set('music', !settings.get('music')); buildMenu(); }]);
    items.push([`Stats: ${stats.on ? 'On' : 'Off'}`, () => { stats.set(!stats.on); buildMenu(); }]);
    if (L.mode === 'split') items.push(['Adjust split', openCalibration]);
    if (help.has) items.push(['Manual', () => help.openManual(), 'help'], ['Ask', () => help.openChat(), 'help']);
    items.push(['Home', () => { autosave(); location.href = './'; }]);
    newIndex = items.findIndex((it) => it[0] === 'New game');
    menuItems = items;
    showMenu();
  }

  function showMenu(heading = '') {
    const items = menuItems;
    menu.innerHTML = '';
    const list = h('div', { className: 'fa-menu-list' },
      h('div', { className: 'fa-menu-title', textContent: game.title || entry.title }),
      h('div', { className: 'fa-menu-info', textContent: `${KIT_VERSION} · ${L.mode} · ${L.width}×${L.height}${L.crease ? ` · split ${Math.round(L.crease.y)} (${L.crease.source})` : ''}` }));
    let row = null;   // items with the same third value (a group) share a row: Manual | Ask
    items.forEach(([label, fn, group], i) => {
      const b = h('button', { textContent: label });
      b.addEventListener('click', fn);
      b.addEventListener('pointerenter', () => { menuIndex = i; highlightMenu(); });
      if (group && row?.dataset.group === group) row.append(b);
      else if (group) { row = h('div', { className: 'fa-menu-row' }, b); row.dataset.group = group; list.append(row); }
      else { row = null; list.append(b); }
    });
    if (menuNote || heading) list.firstChild.after(h('div', { className: 'fa-menu-note', textContent: heading || menuNote }));
    menu.append(list);
    highlightMenu();
  }

  function highlightMenu() {
    menu.querySelectorAll('button').forEach((b, i) => b.classList.toggle('sel', i === menuIndex));
  }

  // The game is on its own menu (inMenu): nothing to pause.
  function ownMenu() { try { return !!game.inMenu?.(k); } catch { return false; } }

  function openMenu(note = '') {
    if (menuOpen || !calib.hidden || blocked) return;
    autosave();
    menuOpen = true;
    menuNote = note;
    sound.pauseLoops(true);
    menuIndex = 0;
    if (document.pointerLockElement) document.exitPointerLock?.();
    buildMenu();
    placeMenu();
    menu.hidden = false;
  }

  function closeMenu() {
    menuOpen = false;
    overlayStep = null;
    if (!blocked) sound.pauseLoops(false);
    menu.hidden = true;
    input.reset();
    pad.releaseAll();
  }

  function menuStep() {
    if (input.pressed('down')) { menuIndex = (menuIndex + 1) % menuItems.length; highlightMenu(); }
    if (input.pressed('up')) { menuIndex = (menuIndex - 1 + menuItems.length) % menuItems.length; highlightMenu(); }
    // Left / right between the buttons of a shared row (Manual | Ask).
    const g = menuItems[menuIndex]?.[2], d = input.pressed('right') ? 1 : input.pressed('left') ? -1 : 0;
    if (g && d && menuItems[menuIndex + d]?.[2] === g) { menuIndex += d; highlightMenu(); }
    if (input.pressed('a') || input.pressed('start')) menuItems[menuIndex][1]();
    else if (input.pressed('b')) { if (menuSub) { menuIndex = newIndex; buildMenu(); } else closeMenu(); }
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
    const help = h('div', { className: 'fa-calib-help', textContent: 'Drag anywhere to put the red line on the fold' });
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

  let frames = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    frames++;
    const w0 = stats.on ? performance.now() : 0;
    frameInner(now);
    if (stats.on && running && !blocked) stats.frame(performance.now() - w0);
  }
  function frameInner(now) {
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    if (!running || blocked) return;
    acc += dt;
    let steps = 0;
    while (acc >= STEP && steps < 8) {
      input.beginStep();
      if (menuOpen) { if (overlayStep) overlayStep(input); else if (calib.hidden) menuStep(); }
      else if (!game.handlesStart && input.pressed('start')) openMenu();
      else {
        game.update(STEP, k);
        k.fx.update(STEP);
        k.time += STEP;
        tracker.tick(STEP);
        if (k.time - lastSave > k.autosaveSecs) autosave('auto');
      }
      input.endStep();
      acc -= STEP;
      steps++;
    }
    if (steps === 8) acc = 0;
    render();
  }

  function render() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (three) ctx.clearRect(0, 0, canvas.width, canvas.height);
    else {
      ctx.fillStyle = game.background || '#000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    const sx = canvas.width / W, sy = canvas.height / H;
    let ox = 0, oy = 0;
    if (k.shakeAmount > 0.1 && !menuOpen) {
      ox = (Math.random() * 2 - 1) * k.shakeAmount;
      oy = (Math.random() * 2 - 1) * k.shakeAmount;
      k.shakeAmount *= 0.88;
    } else k.shakeAmount = 0;
    ctx.setTransform(sx, 0, 0, sy, ox * sx, oy * sy);
    game.draw(ctx, k);
    k.fx.draw(ctx);
    if (banner) drawBanner();
    if (three) { if (three.render) three.render(); else three.renderer.render(three.scene, three.camera); }
  }

  // An achievement banner slides down under the status bar for a few seconds.
  function drawBanner() {
    const t = (performance.now() - banner.t0) / 1000;
    if (t > 4) { banner = null; return; }
    const slide = Math.min(1, t * 4, (4 - t) * 4), w = 200, x = (Math.min(W, k.hudRight) - w) / 2;
    const y = GAME_INSET_TOP + 2 - (1 - slide) * 30;
    ctx.save();
    ctx.globalAlpha = Math.max(0, slide);
    ctx.fillStyle = '#141a26ee'; ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect?.(x, y, w, 26, 5) ?? ctx.rect(x, y, w, 26); ctx.fill(); ctx.stroke();
    k.ui.text(ctx, '🏆', x + 14, y + 13, { size: 12 });
    k.ui.text(ctx, 'Achievement!', x + 28, y + 8, { size: 7, align: 'left', color: '#ffd34d' });
    k.ui.text(ctx, banner.a.name, x + 28, y + 18, { size: 9, align: 'left' });
    ctx.restore();
  }

  // A controller connected (Safari reports it once a button is pressed): hide the touch
  // controller and let the game fill the screen in any orientation. Unplugged: back to normal.
  const padCount = () => [...(navigator.getGamepads?.() || [])].filter(Boolean).length;
  const controllerChanged = () => { const on = padCount() > 0; setController(on); document.body.dataset.controller = on ? '1' : ''; relayout(); };
  addEventListener('gamepadconnected', controllerChanged);
  addEventListener('gamepaddisconnected', controllerChanged);
  if (padCount()) controllerChanged();

  // ---------------------------------------------------------------- app lifecycle
  let wakeLock = null;
  async function keepAwake() {
    try { if (!wakeLock && navigator.wakeLock && !document.hidden) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch { /* not allowed */ }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      autosave();
      running = false;
      sound.suspend();
      input.reset();
      pad.releaseAll();
      if (!game.resumePlaying && !ownMenu()) openMenu();
    } else {
      last = performance.now();
      acc = 0;
      running = true;
      sound.resume();
      keepAwake();
      watchResume();
    }
  });
  addEventListener('pageshow', (e) => { if (e.persisted) { last = performance.now(); acc = 0; running = true; watchResume(); } });

  // Coming back from the background: iOS sometimes hands back a page that never draws again (a
  // lost 3D context, a stalled frame loop), which shows as a black screen. If no frame has been
  // drawn two seconds after coming back, or the 3D context is gone, reload in place: the game
  // saved when it went to the background, so it picks up where it was.
  let glLost = false;
  three?.renderer?.domElement?.addEventListener('webglcontextlost', (e) => { e.preventDefault(); glLost = true; });
  three?.renderer?.domElement?.addEventListener('webglcontextrestored', () => { glLost = false; });
  function watchResume() {
    const f0 = frames;
    setTimeout(() => {
      if (document.hidden) return;
      const lost = glLost || three?.renderer?.getContext?.()?.isContextLost?.();
      if (frames === f0 || lost) { autosave(); location.reload(); }
    }, 2000);
  }

  // Last chance to save when iOS closes the app.
  addEventListener('pagehide', () => { autosave('now'); online.leaving(entry.id); });

  const firstTouch = () => { sound.unlock(); keepAwake(); };
  addEventListener('pointerdown', firstTouch);
  addEventListener('keydown', firstTouch);

  // Stop iOS from zooming, scrolling the page or showing callouts while playing.
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());
  document.addEventListener('selectstart', (e) => e.preventDefault());
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

  // ---------------------------------------------------------------- go
  relayout();
  game.init(k);
  started = true;
  // Resume the game in progress, if there is one.
  const saved = game.load && k.save.read();
  if (saved) {
    try {
      game.load(saved.data, k, { opening: true });   // the app has just opened (a game may show its own title first)
      if (!game.resumePlaying) openMenu('Game restored');
    } catch (e) {
      // keep it (a later update can fix and load it), then start fresh
      console.warn('save did not load, kept for later; starting fresh', e);
      k.save.keep();
      newGame();
    }
  }
  requestAnimationFrame(frame);
  setTimeout(() => quotaNotice().catch(() => {}), 8000);   // storage nearly full: a gentle notice, once a day
  return k;
}
