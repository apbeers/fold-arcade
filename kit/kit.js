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
//                                  // set k.mouseLook = false while showing a screen to click on (and
//                                  // back to true: the kit captures it again). Esc lets it go (menu).
//     keys: { a: ['Space'], bag: { keys: ['KeyE'], label: 'Bag' } },
//                                  // keyboard and mouse on a computer: a kit button's keys for this game, and
//                                  // the game's own actions (read like buttons: k.input.pressed('bag')); see
//                                  // input.js. Elsewhere (a phone with a keyboard) the kit's keys stay.
//                                  // Shown in the pause menu's Controls (computers), where players change them
//     mouseButtons: true,          // mouse buttons and wheel reach the game as keys without capturing
//                                  // the mouse (a game aimed with the mouse)
//     escape(k) {},                // Esc on a computer with the mouse free: return true if the game closed
//                                  // a screen of its own with it, or a button's name ('b') to have it
//                                  // pressed for one step (the kit then doesn't open the menu)
//     wideView: true,              // 3D on a computer: the 3D view fills the whole window (k.view says how
//                                  // far past the 320 x 225 game screen it reaches); the HUD stays 320 x 225
//     menuItems(k) {},             // extra pause menu entries after New game: [[label, fn], ...] (asked each
//                                  // time the menu opens; the menu closes before fn runs), e.g. Photo mode
//     vr: { enter(k) {}, exit(k) {} },   // a 3D game played inside a VR headset instead of on its floating
//                                  // screen: see k.xr below and xr.js (Cragmoor: vr.js)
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
//   k.desktop   true on a computer (the game fills the window; keyboard and mouse)
//   k.view      the 3D view in game pixels { x, y, w, h }: { 0, 0, 320, 225 } unless wideView reaches past it
//   k.renderScale  the 3D view's resolution, 0.25..1 of the screen's (a game's quality option); default 1
//   k.openHelp('chat' | 'manual')  opens Ask or the Manual from the game (a key for it on a computer)
//   k.xr        VR headsets (xr.js): active, supported, immersive (this game inside, with vr set), enter(), exit();
//               for a vr game each frame: place(x, y, z) (the player's feet), panel = 'hud' | 'screen', moving (0..1),
//               laser (metres); it reads aim { x, y, z, dx, dy, dz, yaw, pitch }, head { x, y, z, yaw, pitch },
//               walked { x, z } and yaw (turning). settings(), label(name), next(name): the VR settings. Every other
//               game plays on a floating screen in VR with nothing to do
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
import { createPerf } from './perf.js';
import { loadManual } from './manual-data.js';
import { createHelp } from './help.js';
import { helperApi } from './helper.js';
import { loadKeys } from './input.js';
import { createControls, keySection } from './controls.js';
import { createXR, vrLabel, nextVR, vrSettings, vrSupported, VR_MANUAL, PANEL_W, PANEL_H } from './xr.js';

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
    desktop: false,
    view: { x: 0, y: 0, w: W, h: H },
    perf: createPerf(entry.id),   // the game's own numbers for the stats overlay and Copy report (perf.js)
  };
  stats.perf = k.perf;
  k.ui = createUI(k);
  let xr = null;   // VR headsets (xr.js), made below once the menu is
  // Achievements and play stats (achievements.js): rules in games.js; k.achieve(id) for the game's own.
  let banner = null;
  const tracker = createTracker(entry.id, (a) => { banner = { a, t0: performance.now() }; sound.play('power'); });
  const submitScore = k.scores.submit.bind(k.scores);
  k.scores.submit = (score, extra) => { const r = submitScore(score, extra); tracker.score(score); return r; };
  k.achieve = (id) => tracker.achieve(id);
  k.problem = (text) => { console.warn(`${entry.id}:`, text); noteProblem(entry.id, text); };
  k.achieved = (id) => tracker.has(id);
  tracker.opened();
  const dialogs = {};   // kit screens over the game that are open (net, online): the mouse stays free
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
    onOpenChange: (open) => { dialogs.net = open; input.reset(); pad.releaseAll?.(); if (open) { releaseLock(); leaveVR(); } },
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
    onOpenChange: (open) => { dialogs.online = open; input.reset(); pad.releaseAll?.(); if (open) { releaseLock(); leaveVR(); } },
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
  // Keyboard and mouse (input.js): the kit's keys, the game's own (game.keys) and the player's.
  // (the game's own keys on a computer; phones and tablets with a keyboard keep the kit's, like a controller)
  input.setBindings(entry.id, {});
  // the mouse's speed and invert, and (a wideView game) the interface size: Controls, kept with the keys
  let uiScale = 1;
  const applyMouse = (relay = true) => {
    const st = loadKeys(); input.mouseSens = 2 ** (((+st.sens || 5) - 5) / 2.5); input.mouseInvert = !!st.invert;
    const u = Math.max(0.5, Math.min(1, +st.ui || 1));
    if (u !== uiScale) { uiScale = u; if (relay) { lastGl = ''; lastKey = ''; relayout(); } }
  };
  applyMouse(false);   // (before the first layout, which reads it)
  const pad = createPad(padEl, input, {
    layout: game.pad || 'dpad-ab', fourWay: !!game.fourWay, labels: game.padLabels || {}, onMenu: () => toggleMenu(),
    lefty: !!settings.get('lefty'), remap: input.remap,
  });

  // The game screen is a touch screen too: fingers (or the mouse) on it become input.pointer(),
  // in game pixels. Ignored while the mouse is captured for mouse look.
  const toGame = (e) => {
    const r = canvas.getBoundingClientRect(), v = k.view;
    return [(e.clientX - r.left) / r.width * v.w + v.x, (e.clientY - r.top) / r.height * v.h + v.y];
  };
  const mouseInfo = (e) => (e.pointerType === 'mouse' ? { mouse: true, button: e.button, shift: e.shiftKey, ctrl: e.ctrlKey } : null);
  gameBox.addEventListener('pointerdown', (e) => {
    if (menuOpen || document.pointerLockElement) return;
    input.pointerDown(e.pointerId, ...toGame(e), mouseInfo(e));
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
  gameBox.addEventListener('contextmenu', (e) => { if (L?.mode === 'desktop' || game.mouseLook) e.preventDefault(); });

  // Mouse buttons and the wheel as keys ('Mouse0', 'WheelUp': input.js): while the mouse is captured,
  // or over the game for a game with mouseButtons. The wheel's notches (input.wheel()) always.
  const feedMouse = () => locked() || !!game.mouseButtons;
  gameBox.addEventListener('mousedown', (e) => { if (feedMouse() && !menuOpen) { input.pressCode(`Mouse${e.button}`); if (e.button === 1) e.preventDefault(); } });
  addEventListener('mouseup', (e) => input.releaseCode(`Mouse${e.button}`));
  let wheelAcc = 0, wheelAt = 0;
  gameBox.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (menuOpen) return;
    const dy = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 400 : 1);
    // a mouse wheel's notch is one big step; a trackpad sends many small ones: add them up
    if (Math.abs(dy) >= 50) { wheelAcc = 0; input.addWheel(dy, feedMouse()); return; }
    if (e.timeStamp - wheelAt > 250 || Math.sign(dy) !== Math.sign(wheelAcc)) wheelAcc = 0;
    wheelAt = e.timeStamp; wheelAcc += dy;
    if (Math.abs(wheelAcc) >= 60) { input.addWheel(wheelAcc, feedMouse()); wheelAcc = 0; }
  }, { passive: false });

  // Desktop mouse look: click the game to capture the mouse; it moves input.look() (left button =
  // ZR, right button = ZL by default: KEYS in input.js). Esc releases it (and opens the menu).
  // A game turns capturing off while it shows a screen to click on: k.mouseLook = false; setting it
  // back to true captures the mouse again. The raw mouse (no acceleration) where the browser has it.
  let mouseLookOn = !!game.mouseLook, releasing = false;
  const locked = () => document.pointerLockElement === gameBox;
  function releaseLock() { if (document.pointerLockElement) { releasing = true; document.exitPointerLock?.(); } }
  function canLock() { return L?.mode === 'desktop' && !!game.mouseLook && mouseLookOn && started && !menuOpen && !blocked && !ownMenu() && !dialogs.net && !dialogs.online; }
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
      if (locked()) { input.reset(); return; }
      if (releasing) { releasing = false; return; }
      if (started && !menuOpen && L?.mode === 'desktop' && !ownMenu()) openMenu();
    });
  }
  // "Click to play": a computer's game with mouse look, the mouse not captured, nothing over it.
  const clickHint = h('div', { id: 'fa-click', hidden: true }, h('b', { textContent: 'Click to play' }), h('span', { textContent: 'Esc: menu' }));
  gameBox.append(clickHint);
  function showClickHint() {
    const on = canLock() && !locked() && !overlayStep && !controls.open;
    if (clickHint.hidden === on) clickHint.hidden = !on;
  }

  // Keys the kit keeps for itself on a computer: F11 full screen, F3 stats; in the menu Tab moves.
  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen?.().catch?.(() => {});
    else document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.catch?.(() => {});
  }
  document.addEventListener('fullscreenchange', () => {
    // in full screen Chrome lets the game keep Ctrl+W and friends (sprinting while moving won't close the tab)
    if (document.fullscreenElement) navigator.keyboard?.lock?.(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyT', 'KeyN', 'Tab'])?.catch?.(() => {});
    else navigator.keyboard?.unlock?.();
    if (menuOpen && !menuSub && !overlayStep) buildMenu();
  });
  input.onKey = (e) => {
    if (controls.open) return controls.key(e);
    if (e.code === 'F11' && L?.mode === 'desktop') { if (!e.repeat) toggleFullscreen(); return true; }
    if (e.code === 'F3' && !e.repeat && !overlayStep) { stats.set(!stats.on); return false; }   // (the game may use F3 too)
    if (menuOpen && !overlayStep && calib.hidden && e.code === 'Tab') {
      menuIndex = (menuIndex + (e.shiftKey ? menuItems.length - 1 : 1)) % menuItems.length; highlightMenu(); return true;
    }
    return false;
  };
  // Ctrl held (sprinting) and the window about to close: ask first (Ctrl+W by accident)
  addEventListener('beforeunload', (e) => {
    if (L?.mode === 'desktop' && started && (input.codes.has('ControlLeft') || input.codes.has('ControlRight'))) { e.preventDefault(); e.returnValue = ''; }
  });
  // The pause menu's Controls (computers): every key the game uses, and changing them.
  const controls = createControls({
    parent: document.body, input, gameId: entry.id, title: game.title || entry.title, labels: game.padLabels || {},
    area: () => menuArea(),
    onClose: () => { if (menuOpen) { buildMenu(); placeMenu(); menu.hidden = false; } input.reset(); },
    onMouse: () => applyMouse(),
    mouse: !!(game.mouseLook || game.mouseButtons), look: !!game.mouseLook, ui: !!(three && game.wideView),
  });

  input.onSystem = (what, how) => {
    if (what !== 'menu') return;
    if (controls.open) { controls.close(); return; }
    // Esc on a computer closes the game's own screen first (its bag, a book), then opens the menu
    if (how === 'escape' && !menuOpen && started && !blocked) {
      try {
        const r = game.escape?.(k);
        // true: done; a button's name: pressed for the game for one step (its own way back)
        if (r) { input.reset(); if (typeof r === 'string') input.latched.add(r); return; }
      } catch (e) { console.warn(e); }
    }
    toggleMenu();
  };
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
  let lastGl = '', renderScale = 1;
  // a game's quality option: the 3D view's resolution as a share of the screen's
  Object.defineProperty(k, 'renderScale', {
    get: () => renderScale,
    set: (v) => {
      const n = Math.max(0.25, Math.min(1, +v || 1));
      if (n === renderScale) return;
      renderScale = n;
      if (three && L?.game) { lastGl = ''; lastKey = ''; relayout(); }
    },
  });
  const BLOCK_TEXT = {
    rotate: ['Turn the phone upright', 'Hold it upright: the game on top, the controller below. Or connect a Bluetooth controller to play sideways.'],
    unsupported: ['Needs a touch screen', 'Fold Arcade plays on a phone held upright, with the controller on the bottom of the screen.'],
  };
  let blocked = false;
  let lastScreen = null;
  let lastKey = '';

  function relayout() {
    if (xr?.active) return;          // in VR the game screen is the headset's panel (xr.js); laid out again after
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
    if (k.desktop !== (L.mode === 'desktop')) { k.desktop = L.mode === 'desktop'; input.setBindings(entry.id, k.desktop ? game.keys || {} : {}); }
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
    // wideView (a 3D game on a computer): the view, and the 2D layer with it, fill the whole window;
    // the game's 320 x 225 stays in the middle and k.view says how far past it they reach. Interface size
    // (Controls) makes the 320 x 225 smaller, for a big monitor: k.view just reaches further.
    const wide = !!(three && game.wideView && L.mode === 'desktop');
    const scale = Math.min(g.w / W, g.h / H) * (wide ? uiScale : 1);
    const cw = W * scale, ch = H * scale;
    Object.assign(gameBox.style, { left: `${g.x}px`, top: `${g.y}px`, width: `${g.w}px`, height: `${g.h}px` });
    k.view = wide ? { x: -(g.w - cw) / 2 / scale, y: -(g.h - ch) / 2 / scale, w: g.w / scale, h: g.h / scale } : { x: 0, y: 0, w: W, h: H };
    Object.assign(canvas.style, wide ? { left: '0px', top: '0px', width: `${g.w}px`, height: `${g.h}px` }
      : { left: `${(g.w - cw) / 2}px`, top: `${(g.h - ch) / 2}px`, width: `${cw}px`, height: `${ch}px` });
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
    const bw = Math.round((wide ? g.w : cw) * devicePixelRatio), bh = Math.round((wide ? g.h : ch) * devicePixelRatio);
    const resized = canvas.width !== bw || canvas.height !== bh;
    if (resized) { canvas.width = bw; canvas.height = bh; }
    const glKey = three && (wide ? `w${g.w}x${g.h}` : `${canvas.style.left}${canvas.style.top}${cw}x${ch}`);
    const glResized = three && (resized || glKey !== lastGl);
    if (glResized) {
      lastGl = glKey;
      Object.assign(three.canvas.style, { left: canvas.style.left, top: canvas.style.top, width: canvas.style.width, height: canvas.style.height });
      // Full sharpness, but capped at 2x: 3x costs a lot of battery for little gain (and the game's own scale)
      three.renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * renderScale);
      three.renderer.setSize(Math.round(wide ? g.w : cw), Math.round(wide ? g.h : ch), false);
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
    if ((resized || glResized) && started) render();
  }

  // The installed app opens at one size and settles on another a moment later, and
  // folding or turning the phone fires several events through in-between sizes. Wait
  // until the size holds still for a few frames, then lay out once (and check again a
  // little later in case it moved after all).
  let relayoutTimer = 0, settling = false;
  const sizeNow = () => `${innerWidth}x${innerHeight}x${visualViewport?.width || 0}x${visualViewport?.height || 0}`;
  let rafRelayout = 0;
  function scheduleRelayout() {
    // A computer's window being dragged bigger or smaller: follow it every frame (no fold to wait for)
    if (L?.mode === 'desktop' && computeLayout().mode === 'desktop') {
      if (!rafRelayout) rafRelayout = requestAnimationFrame(() => { rafRelayout = 0; relayout(); });
      return;
    }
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
  (opts.manual !== undefined ? Promise.resolve(opts.manual) : loadManual(entry.id)).then(async (manual) => {
    // a VR headset's browser: the manual (and Ask) know how VR plays (xr.js; a game in VR has its own page)
    if (manual && !game.vr && await vrSupported()) manual = [...manual, VR_MANUAL];
    // on a computer the manual (and Ask) also know the keys: a "Keyboard and mouse" page from the bindings
    if (manual && L?.mode === 'desktop') manual = [...manual, keySection(input, game.padLabels, !!(game.mouseLook || game.mouseButtons))];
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
        leaveVR();                   // the manual and the chat are pages, not seen in a headset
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

  // A key of the game's opens Ask or the Manual (Cragmoor's T)
  k.openHelp = (which = 'chat') => {
    if (!help.has || menuOpen || blocked || xr?.active) return false;
    releaseLock();
    if (which === 'manual') help.openManual(); else help.openChat();
    return true;
  };

  let menuSub = null, newIndex = 1, vrIndex = 0;
  function buildMenu(sub = null) {
    menuSub = sub;
    if (sub === 'vr') {
      // VR options (xr.js; Settings → VR has them too): each press changes one
      const row = (name) => [vrLabel(name), () => { nextVR(name); menuIndex = menuItems.findIndex((it) => it[0].startsWith(vrLabel(name).split(':')[0])); buildMenu('vr'); }];
      menuItems = [row('turn'), ...(xrSettingsSnap() ? [row('angle')] : []), row('vignette'), row('height'), row('hand'), row('quality'),
        ['Back', () => { menuIndex = Math.max(0, vrIndex); buildMenu(); }]];
      return showMenu('VR options');
    }
    if (sub === 'new') {
      // New game with a choice of modes (game.newGameModes)
      menuItems = [...game.newGameModes.map(([label, mode]) => [`New ${label} game`, () => { closeMenu(); newGame(mode); }]),
        ['Back', () => { menuIndex = newIndex; buildMenu(); }]];
      return showMenu('New game');
    }
    const inVR = !!xr?.active;
    const items = [
      ['Resume', closeMenu],
      ...(xr?.api.supported && !inVR ? [['Enter VR', () => { closeMenu(); xr.enter(); }]] : []),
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
    if (inVR) items.push(['VR options…', () => { menuIndex = 0; buildMenu('vr'); }], ['Exit VR', () => { closeMenu(); xr.exit(); }]);
    if (!inVR) items.push([`Stats: ${stats.on ? 'On' : 'Off'}`, () => { stats.set(!stats.on); buildMenu(); }]);
    if (L.mode === 'split' && !inVR) items.push(['Adjust split', openCalibration]);
    if (L.mode === 'desktop' && !inVR) {
      items.push(['Controls', () => { menu.hidden = true; controls.show(); }, 'desk']);
      if (document.fullscreenEnabled) items.push([document.fullscreenElement ? 'Window' : 'Full screen', () => toggleFullscreen(), 'desk']);
    }
    if (help.has && !inVR) items.push(['Manual', () => help.openManual(), 'help'], ['Ask', () => help.openChat(), 'help']);
    items.push(['Home', () => { autosave(); location.href = './'; }]);
    newIndex = items.findIndex((it) => it[0] === 'New game');
    vrIndex = items.findIndex((it) => it[0] === 'VR options…');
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
    controls.close(true);
    requestLock();          // a computer: back to looking around (or "Click to play" if the browser says not yet)
  }

  function menuStep() {
    if (input.pressed('down')) { menuIndex = (menuIndex + 1) % menuItems.length; highlightMenu(); }
    if (input.pressed('up')) { menuIndex = (menuIndex - 1 + menuItems.length) % menuItems.length; highlightMenu(); }
    // Left / right between the buttons of a shared row (Manual | Ask).
    const g = menuItems[menuIndex]?.[2], d = input.pressed('right') ? 1 : input.pressed('left') ? -1 : 0;
    if (g && d && menuItems[menuIndex + d]?.[2] === g) { menuIndex += d; highlightMenu(); }
    if (input.pressed('a') || input.pressed('start') || input.keyPressed('Enter') || input.keyPressed('NumpadEnter')) menuItems[menuIndex][1]();
    else if (input.pressed('b')) { if (menuSub) { menuIndex = menuSub === 'vr' ? vrIndex : newIndex; buildMenu(); } else closeMenu(); }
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
    if (xr?.active) return;           // in VR the headset's frames run the game (xr.js → xrFrame)
    frames++;
    const w0 = stats.on ? performance.now() : 0;
    frameInner(now);
    if (stats.on && running && !blocked) stats.frame(performance.now() - w0);
  }
  function frameInner(now) {
    const dt = Math.max(0, Math.min(0.25, (now - last) / 1000));
    last = now;
    if (!running || (blocked && !xr?.active)) return;
    acc += dt;
    let steps = 0;
    while (acc >= STEP && steps < 8) {
      input.beginStep();
      if (menuOpen) { if (overlayStep) overlayStep(input); else if (calib.hidden && !controls.open) menuStep(); }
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
    if (game.mouseLook) showClickHint();
    xr?.showButton(menuOpen || ownMenu() || k.time < 10);
    render();
  }

  function render() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (three) ctx.clearRect(0, 0, canvas.width, canvas.height);
    else {
      ctx.fillStyle = game.background || '#000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    const v = k.view, sx = canvas.width / v.w, sy = canvas.height / v.h;
    let ox = 0, oy = 0;
    if (k.shakeAmount > 0.1 && !menuOpen) {
      ox = (Math.random() * 2 - 1) * k.shakeAmount;
      oy = (Math.random() * 2 - 1) * k.shakeAmount;
      k.shakeAmount *= 0.88;
    } else k.shakeAmount = 0;
    ctx.setTransform(sx, 0, 0, sy, (ox - v.x) * sx, (oy - v.y) * sy);
    game.draw(ctx, k);
    k.fx.draw(ctx);
    if (banner) drawBanner();
    if (xr?.active) {
      // VR (xr.js): the kit's menu and notices on the game screen, then the headset's frame
      ctx.setTransform(sx, 0, 0, sy, -v.x * sx, -v.y * sy);
      if (menuOpen && !overlayStep) xr.drawMenu(ctx);
      xr.drawNotice(ctx);
      xr.render();
    } else if (three) { if (three.render) three.render(); else three.renderer.render(three.scene, three.camera); }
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
    if (xr?.active && document.hidden) return;   // in VR the page behind the headset may hide: the session says when to pause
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

  // ---------------------------------------------------------------- VR headsets (xr.js)
  // Enter VR on a headset's browser: every game on a floating screen, a game with vr (Cragmoor) inside it.
  xr = createXR({
    k, game, input, canvas, W, H, three, parent: gameBox,
    frame: (now) => { frames++; frameInner(now); },
    menu: () => ({ open: menuOpen && !overlayStep && calib.hidden && !controls.open, items: menuItems, index: menuIndex, title: game.title || entry.title, note: menuNote }),
    setMenuIndex: (i) => { menuIndex = i; highlightMenu(); },
    choose: (i) => { menuIndex = i; menuItems[i]?.[1](); },
    pause: () => { if (started && !menuOpen) openMenu(); },
    note: (text) => { if (menuOpen) { menuNote = text; if (!menuSub) buildMenu(); } else openMenu(text); },
    onSupported: () => { if (menuOpen && !menuSub && !overlayStep) buildMenu(); },
    debug: () => ({ running, menuOpen, overlay: !!overlayStep, blocked, acc, last, time: k.time }),
    onChange: (on) => {
      input.reset(); pad.releaseAll();
      if (on) {
        // the game screen becomes the panel's picture: always 320 x 225, sharp enough to read in the headset
        k.view = { x: 0, y: 0, w: W, h: H };
        canvas.width = PANEL_W; canvas.height = PANEL_H;
        releaseLock();
        running = true; last = performance.now(); acc = 0;
      } else { lastKey = ''; lastGl = ''; last = performance.now(); acc = 0; relayout(); }
      if (menuOpen && !overlayStep) buildMenu();
    },
  });
  input.extraPads = () => xr.pads;
  function leaveVR() { if (xr?.active) xr.exit(); }
  const xrSettingsSnap = () => vrSettings().turn === 'snap';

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
