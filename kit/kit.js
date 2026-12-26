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
//     fourWay: true,               // the d-pad gives one direction at a time, never two: moving on a grid
//     init(k) {},                  // new game: reset ALL game state here (back to the title screen)
//     update(dt, k) {},            // fixed 60 steps per second, dt = 1/60
//     draw(ctx, k) {},             // draw in game coordinates (0..320, 0..225)
//
//     // optional
//     save(k) {},                  // return plain JSON data for the game in progress, or null
//                                  // when there's nothing to resume (title, game over). null clears what was
//                                  // kept: a game that can be left for its title and gone on with keeps what
//                                  // save() gave last and returns that there
//     load(data, k, { opening }) {},  // restore what save() returned; throw if it doesn't fit.
//                                  // opening: true when the app has just opened (a game may show
//                                  // its own title first instead of dropping straight back in)
//     continue(k) {},              // what Continue on the home screen says: { title: 'Level 3', line: '1,200 points' },
//                                  // null when there's nothing to go on with (continue.js). Tapped, the game
//                                  // opens with k.launch.continue: the world's id, or true. Without it, no Continue
//     saveVersion: 1,              // bump when the saved shape changes, and add a conversion:
//     dataVersions: { 'world.format': 2 },   // optional: other versions the game owns (listed in Copy report)
//     saveMigrations: { 2: (data) => newData },   // from the version before; chained for old
//                                  // saves. A save that fails to convert or load is kept
//                                  // aside (storage.js), never deleted, and retried later.
//     renderer: 'three',           // 3D: see "3D games" below
//     padLabels: { a: 'JUMP' },    // small labels under the controller's buttons
//     noticeRow: 62,               // the game row messages (k.notice, achievements, who joined) start at: below your
//                                  // score line. Without it they are over it, just under the status bar
//     graphics: true,              // the kit's graphics choice (Auto, Low … Ultra) in the pause menu, kept per
//                                  // game, for phones and computers apart: read k.graphics.mode; { resolution: true } adds
//                                  // Resolution on a computer (k.graphics.resolution). Simple games leave it out
//     music: true,                 // the game plays k.music: adds Music On/Off to the menu
//     resumePlaying: true,         // reopening a saved game goes straight back to playing,
//                                  // not to the pause menu (and so does coming back to the app)
//     inMenu(k) {},                // true while the game shows its own menu (a title screen): the kit
//                                  // then doesn't pause by itself (folding, turning, the mouse let go,
//                                  // coming back to the app); the player comes back to that menu.
//                                  // START still opens the kit's.
//     mouseLook: true,             // desktop: click the game to capture the mouse for input.look();
//                                  // set k.mouseLook = false while showing a screen to click on (and
//                                  // back to true: the kit captures it again). Esc lets it go (menu).
//     keys: { a: ['Space'], bag: { keys: ['KeyE'], label: 'Bag' }, b: { label: 'Brake' } },
//                                  // keyboard and mouse on a computer: a kit button's keys for this game, and
//                                  // the game's own actions (read like buttons: k.input.pressed('bag')); see
//                                  // input.js; a label alone names a kit button and keeps its keys. Elsewhere
//                                  // (a phone with a keyboard) the kit's keys stay. Shown in the key hint and
//                                  // the pause menu's Controls (computers), where players change them
//     escape(k) {},                // Esc on a computer with the mouse free: return true if the game closed
//                                  // a screen of its own with it, or a button's name ('b') to have it
//                                  // pressed for one step (the kit then doesn't open the menu)
//     together: { what: 'race', ... },   // playing with friends: the lobby (together.js), and what everyone
//                                  // sees, with no messages to write (shared.js)
//     chat: true,                  // online play: the chat overlay (talk.js) while in a room (k.online)
//     corner: 66,                  // game pixels free at the bottom right for the small buttons (corner.js, k.corner)
//     ask: { guide, things, picture, ... },   // questions answered from the game's guide, on the device (ask.js, k.ask)
//     onShare(k, world) {},        // a player opened Invite for the world being played: e.g. put it
//                                  // online (k.online) so the friend who scans it can come in now
//     wideView: true,              // 3D on a computer: the 3D view fills the whole window (k.view says how
//                                  // far past the 320 x 225 game screen it reaches); the HUD stays 320 x 225
//   }
//
// `k` gives the game:
//   k.input     buttons and sticks (input.js)        k.sound    tone/noise/play('coin') (sound.js)
//   k.store     the game's own key/value storage (synced to the player's other devices)
//   k.prefs     the same, one set for the player's phones and one for their computers (prefs.js)
//   k.deviceStore  the same, never synced: only what tells this device apart (each name is listed in storage-only.mjs)
//   k.scores    top-10 high scores: submit(score, { level: 3 }) gives { rank, best } (rank from 0; -1: not in it); best, list
//   k.save      the resume slot: k.save.clear() at game over
//   k.worlds    a game's worlds, each its own store saved in pieces and synced (storage.js)
//               Everything is kept by the vault (vault.js), offline first, and synced online (vault-cloud.js)
//   k.picture(name, w, h, paint)  something drawn once and kept, sharp on every screen (picture.js)
//   k.paused    the pause menu is over the game. Playing together the others go on: put it in `me` (docs/multiplayer-recipes.md)
//   k.fx        particles and floating text; camera(x, y) in a game that scrolls (fx.js)  k.ui       HUD, title/game-over panels (ui.js)
//   k.music     calm generated background music: play({ mood }), set({ mood }), stop() (music.js)
//   k.util      clamp, lerp, collisions, timers (util.js)
//   k.achieve(id)  unlock one of the game's achievements (listed in its about.json; score, play time
//               and play-count ones unlock by themselves). k.achieved(id) says if it's unlocked.
//   k.db        big data, async (storage.js, vault.js); get(key, { timeout }) gives up on a read the phone's
//               storage never answers (after trying a fresh connection). A write that fails is reported and rejects
//   k.problem(text)  note something that went wrong for the player (Settings → Copy report)
//   k.together  playing with friends: open() shows Invite / Join, the lobby and the errors; `together: {...}` in
//               the game says what is played (together.js). ask, tell, players, others, moving, runs, lobby: what
//               everyone shares (shared.js), alone too. why(error), words and reach for a game that plays
//               online by itself. `chat: true` turns on the chat overlay (talk.js)
//   k.online    what's under it: worlds and rooms on the platform server, with host swaps (online.js)
//   k.net.Lockstep  runs the same game on two phones from their button presses (lockstep.js);
//   k.net.Smooth  steadies other players' positions (smooth.js; shared.js does it for you). Playing together needs the internet
//   k.menu      the menu frame for the game's own menus (menu.js; drawn by frame.js): k.menu.show(page),
//               push, back, close, confirm({ title, text, yes, go }); a page is { title, text, items, back }.
//               While it's open the kit gives it the buttons and taps (the game's update still runs, reading
//               no input). Big, centred, clear of the status bar pill, by touch, mouse, keys and controller
//   menuTheme   { colours, font, shapes, sounds }: the look of the pause menu, k.menu and notices (names:
//               theme.js); the kit keeps how they work. None: the player's theme
//   k.notice(text, { tone })  a short message that fades ("Saved"), the arcade's one notice (notice.js)
//   k.graphics  the graphics choice (graphics.js): mode, resolution, label(), open(), onChange(fn)
//   k.worlds.playing(id, { name })  the world being played (null: none): Invite in the pause menu (for
//               anyone in it), what friends see, and its picture (share-game.js); k.worlds.list() every world of
//               the game this device knows, friends' shared ones too. k.launch.world: the world (its id
//               online) a link asked to open (Join on a friend, a scanned invite): open it if you can
//   k.share({ world: { id, name } })  that world's invite (anyone in it)
//   k.scan()    the kit's scanner (Join a friend on a game's main menu): codes of every kind
//   k.width (320), k.height (225), k.insetTop (40: rows under the status bar), k.time, k.shake(px)
//   k.desktop   true on a computer (the game fills the window; keyboard and mouse; no touch controller)
//   k.view      the 3D view in game pixels { x, y, w, h }: { 0, 0, 320, 225 } unless wideView reaches past it
//   k.cover     what the phone draws over the game, in game pixels ({ x, y, w, h }), or null:
//               on the outer screen, the status bar pill in the top-right corner. Keep text
//               and buttons out of it. k.hudRight is the right edge to use for the top HUD
//               (k.width, or k.cover.x). k.ui.hud already does this.
//
// Saving: the kit calls save(k) every 3 minutes of play, when the menu opens and
// when the app goes to the background. On the next launch it calls init(k), then
// load(data, k), and opens the menu paused so the player picks up where they left off.
// START pauses (opens the menu).
// A game that throws at start, or in every frame, is stopped: a page says so, with Try again and Home, and it's
// noted for Settings → Copy report. Its last save stays as it was.
//
// 3D games: set renderer: 'three'. The kit loads Three.js (kit/vendor/three.min.js) and
// gives k.three = { THREE, scene, camera, renderer }. Build the scene in init (or lazily),
// move things in update/draw; the kit renders scene + camera every frame at the screen's
// full sharpness, after draw(). draw(ctx, k) still gets the 2D canvas, now transparent
// and on top of the 3D view, in the same 320 x 225 game coordinates: use it for the HUD,
// k.ui panels and k.fx. renderer: 'webgpu' is the same with WebGPU (webgpu.js): realistic looks, models. The camera's aspect ratio is fixed to the game area.
// To draw the frame yourself (render targets, post-processing), set k.three.render to a
// function: the kit calls it instead of renderer.render(scene, camera).
//   k.renderScale  the 3D view's sharpness, 0.25..1 of the screen's (a game's quality level); default 1
//   k.quality   Auto graphics quality (quality.js): define(levels, { start, onChange }) a ladder best first,
//               setMode('auto' | index | name), setTarget(hz | null), hold(on), level / current / target /
//               info(); measured from the kit's frames of play (not the pause menu). Games without levels
//               can ignore it.

import { GAMES } from '../games/games.js';
import { Input } from './input.js';
import { createPad } from './pad.js';
import { createContinue } from './continue.js';
import { GAME_W, GAME_H, GAME_INSET_TOP } from './layout.js';
import { createDesktop } from './desktop.js';
import { createScreen } from './screen.js';
import { createPause } from './pause.js';
import { createLoop } from './loop.js';
import * as sound from './sound.js';
import * as music from './music.js';
import { keepDays, dropCopies } from './days.js';
import { makeStore, makeDeviceStore, makeSave, makeScores, makeDB, makeWorlds, openSaves, settings, requestPersistence } from './storage.js';
import { vault } from './vault.js';
import { saveStatus } from './save-status.js';
import { createFx } from './fx.js';
import { createPictures } from './picture.js';
import { claimWriter } from './locks.js';
import { isReadOnly, setReadOnly } from './health.js';
import { opening } from './opening.js';
import { noteProblem } from './problems.js';
import { createUI } from './ui.js';
import { Lockstep } from './lockstep.js';
import { Smooth } from './smooth.js';
import { createOnline } from './online.js';
import { createTalk } from './talk.js';
import { createCorner } from './corner.js';
import { createAsk } from './ask.js';
import { modelAhead } from './ask-ahead.js';
import { cloud } from './vault-cloud.js';
import * as util from './util.js';
import { createTracker } from './achievements.js';
import { createStats } from './stats.js';
import { createQuality } from './quality.js';
import { createMenu } from './menu.js';
import { notice } from './notice.js';
import { createGraphics } from './graphics.js';
import { makePrefs } from './prefs.js';
import { migrate } from './migrate.js';
import { registerGame } from './versions.js';
import { createTogether } from './together.js';
import { createGoing } from './going.js';
import { sendInvite } from './share.js';
import { leaving } from './leaving.js';
import { gpuFiles, openGpu } from './webgpu.js';
export { KIT_VERSION } from './version.js';

const AUTOSAVE_SECS = 180;   // while playing; also on pause, leaving and switching apps. Tests: play.html?g=<id>&autosave=2

export async function boot() {
  const id = new URLSearchParams(location.search).get('g');
  const entry = GAMES.find((g) => g.id === id);   // only ids from the registry can be loaded
  if (!entry) { location.replace('./'); return; }
  const opts = {};
  opening.title(entry.title);
  try { await open(entry, opts); opening.started(); } catch (e) {
    opening.done({ failed: e?.name });
    // it couldn't even start: the same shell, with a stand-in that says so (and never touches its save)
    document.body.replaceChildren();
    start({ title: entry.title, init() { throw e; }, update() {}, draw() {} }, entry);
  }
}
async function open(entry, opts) {
  opening.step('files');
  const mod = await import(`../games/${entry.id}/game.js`);
  registerGame(entry.id, { save: mod.default.saveVersion || 1, ...(mod.default.dataVersions || {}) });
  opening.step('data');
  await migrate({ wait: 0 });      // data from older layouts is carried over first (migrate.js)
  const fresh = cloud.fresh([`g:${entry.id}`]);      // played on another device? its save first, if it comes within 1.5 s
  opening.step('files');
  if (mod.default.renderer === 'three') opts.THREE = await import('./vendor/three.min.js');
  if (mod.default.renderer === 'webgpu') { opts.THREE = await import('./vendor/three-gpu.min.js'); opts.view = await openGpu(opts.THREE); }
  // One tab or window writes a game at a time (locks.js); its save is read from the vault before it starts (storage.js).
  opening.step('save');
  opts.writer = await claimWriter(entry.id).catch(() => null);
  await fresh;
  const unsaved = opening.unsaved(entry.id);      // (asked once: it forgets)
  // How it was left on an earlier day is kept before anything changes it (days.js); a slow device isn't waited for
  if (!unsaved) await Promise.race([keepDays(entry.id), new Promise((r) => { setTimeout(r, 1500); })]);
  if (unsaved) setReadOnly(entry.id, true); else opts.saves = await openSaves(entry.id);
  opening.step('start');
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
    const gl = opts.view?.canvas || h('canvas', { className: 'fa-gl' });
    gameBox.append(gl);
    const renderer = opts.view?.renderer || new THREE.WebGLRenderer({ canvas: gl, antialias: true, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const camera = new THREE.PerspectiveCamera(60, W / H, 0.5, 2000);
    three = { THREE, renderer, camera, scene: new THREE.Scene(), canvas: gl, render: null, gpu: !!opts.view?.gpu, ...(opts.view ? gpuFiles(THREE, renderer) : {}) };
  }
  gameBox.append(canvas);
  const hinge = h('div', { id: 'fa-hinge' });
  const padEl = h('div', { id: 'fa-pad' });
  // Shown instead of the game when the phone isn't open and upright.
  const block = h('div', { id: 'fa-block', hidden: true });
  document.body.append(gameBox, hinge, padEl, block);
  const ctx = canvas.getContext('2d');
  const stats = createStats({ parent: document.body, three });

  // ---------------------------------------------------------------- game context
  // What the shell's parts share: the page's pieces, what's going on (below), and what each part gives the others
  // (listed at the top of desktop.js, screen.js, pause.js and loop.js).
  const sh = {
    game, entry, opts, gameBox, canvas, ctx, three, hinge, padEl, block, stats,
    L: null,             // the layout now (layout.js)
    started: false,      // the game's init has run
    blocked: false,      // the game can't be shown (held sideways)
    crashed: null,       // the error that stopped the game
    menuOpen: false,     // the pause menu, or a kit page from it (Share, Controls), is up: the game waits
    overlayStep: null,   // a kit page over the menu that reads the buttons: step(input)
    newerWaits: null,    // while asking about newer progress: what "Keep playing this one" does (also closing the question)
    uiScale: 1, savedAt: 0,
  };
  const input = new Input();
  const k = {
    // seconds between timed saves during play (games with their own timed writes follow it too)
    autosaveSecs: Math.max(1, +new URLSearchParams(location.search).get('autosave') || AUTOSAVE_SECS),
    input,
    sound,
    music,
    store: makeStore(entry.id),
    deviceStore: makeDeviceStore(entry.id),
    prefs: makePrefs(entry.id),
    save: makeSave(entry.id, game.saveVersion || 1, game.saveMigrations || {}, opts.saves || null),
    scores: makeScores(entry.id),
    db: makeDB(entry.id),
    worlds: makeWorlds(entry.id),
    fx: createFx(),
    picture: createPictures(() => canvas.height / k.view.h),
    get paused() { return sh.menuOpen; },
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
    quality: createQuality(),     // Auto graphics quality: the game's levels stepped by measured frames (quality.js)
    desktop: false,               // a computer: keyboard and mouse, the game fills the window
    view: { x: 0, y: 0, w: W, h: H },
  };
  stats.quality = k.quality;
  if (window.__FA_TEST__) window.__FA_TEST__.k = k;      // (tools/tests/lib/browser.cjs: a test page's way in)
  // the 3D view's sharpness as a share of the screen's (a game's quality level): the drawing buffer follows it
  let renderScale = 1;
  Object.defineProperty(k, 'renderScale', {
    get: () => renderScale,
    set: (v) => {
      const n = Math.max(0.25, Math.min(1, +v || 1));
      if (n === renderScale) return;
      renderScale = n;
      if (three) three.renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * renderScale);
    },
  });
  k.ui = createUI(k);
  // The menu frame (menu.js, frame.js): the game's own menus (k.menu) and the kit's pause menu look and work
  // alike; notices (notice.js); the graphics choice, per game (graphics.js).
  k.menu = createMenu({ sound });
  k.going = createGoing({ menu: k.menu, log: () => cloud.log });      // joining, opening a world: one wait, with a Cancel (going.js)
  k.notice = (text, o) => {
    // while joining or playing online, what the player was told about it goes in the debug log (never a
    // "Name: ..." line, which could be chat)
    const t = String(text);
    if ((k.online?.room || cloud.log?.joinId()) && /answer|connect|lost|left|join|host|offline|online|update|couldn|can.t|try|fail|version/i.test(t) && !/^[^:]{1,24}: /.test(t)) cloud.log?.add('notice', { shown: t });
    return notice(text, o);
  };
  k.graphics = createGraphics(entry.id, { opt: game.graphics, quality: k.quality, desktop: () => k.desktop, scale: () => k.renderScale, menu: k.menu });
  // Achievements and play stats (achievements.js): rules in the game's about.json; k.achieve(id) for the game's own.
  const tracker = createTracker(entry.id, (a) => { notice(`🏆 Achievement: ${a.name}`, { tone: 'ok', ms: 4000 }); sound.play('power'); });
  const submitScore = k.scores.submit.bind(k.scores);
  k.scores.submit = (score, extra) => { const r = submitScore(score, extra); tracker.score(score); return r; };
  k.achieve = (id) => tracker.achieve(id);
  k.achieved = (id) => tracker.has(id);
  k.problem = (text) => { console.warn(`${entry.id}:`, text); noteProblem(entry.id, text); cloud.log?.add('game.problem', { game: entry.id, message: String(text) }, { level: 'warning' }); };
  tracker.opened();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) keepDays(entry.id); });      // (left open overnight)
  vault.onFull(() => { dropCopies().catch(() => {}); });
  const goOn = createContinue({ id: entry.id, game, k });      // what the home screen's Continue says (continue.js)
  // What games that play together need: k.net.Lockstep (two phones running the same game) and k.net.Smooth; and
  // the screens that get them there (together.js)
  k.net = { Lockstep, Smooth };
  k.online = createOnline({ cloud, game: entry.id });
  // the small buttons at the bottom right of the game screen: chat's, and what a game adds
  const corner = k.corner = createCorner({ parent: document.body, placeOver: (el) => sh.placeOverGame(el), free: game.corner });
  const talk = game.chat ? createTalk({ parent: document.body, corner, placeOver: (el) => sh.placeOverGame(el) }) : null;
  if (talk) k.online.changed = () => { const r = k.online.room; if (r && r.state !== 'closed') talk.attach(r); else talk.detach(); };
  // the "?" beside it: questions about the game (ask.js); null when the game has no guide for it
  sh.ask = k.ask = createAsk(sh, { k, corner, input });
  // the player's Sound choice (the pause menu's): soundOn() is it, soundOn(true or false) changes it
  k.soundOn = (on) => { if (on != null) { settings.set('sound', !!on); sound.setMuted(!on); } return !!settings.get('sound'); };
  sound.setMuted(!k.soundOn());
  requestPersistence();

  // ---------------------------------------------------------------- saving
  // Write the game in progress. save(k) returning null means "nothing to resume".
  // k.saveReason is 'auto' for the timed save during play (a game may spread heavy writes over the next
  // frames then), and 'now' when the player pauses, leaves or switches apps (write everything at once).
  const maySave = () => sh.started && !sh.crashed && !sh.gone && !isReadOnly(entry.id) && !sh.newerWaits;
  function autosave(reason = 'now') {
    if ((!game.save && !k.together.keeps) || !maySave()) return;     // (another tab or window is the one saving it; or the player is choosing between two saves)
    try {
      k.saveReason = reason;
      k.together.save();           // (a game with friends that is kept: kept.js)
      const data = game.save ? game.save(k) : null;
      if (data != null) k.save.write(data); else if (!k.together.busy) k.save.clear();     // (playing with a friend: your own game waits)
      goOn.saved(data != null);
    } catch (e) { console.warn('save failed', e); }
    sh.savedAt = k.time;
    tracker.flush();
    sh.shareGame?.saved();
  }
  // Newer progress of this game from another device while it's open here: ask, and until then save nothing over
  // it. Whichever isn't chosen is put aside (Settings → Saved games). A game played in worlds is asked about the
  // world it's in ('meta'); playing online together, the room keeps everyone in step.
  function newerProgress(store, key, theirs) {
    if (!sh.started || sh.crashed || sh.newerWaits || isReadOnly(entry.id) || k.online?.room) return;
    if (store !== 'save' && game.newer?.(k, store.slice(6))) return;      // (only just opened: the game opens the newer one itself)
    let mine = null;
    try { mine = game.save?.(k) ?? null; } catch { /* nothing to keep */ }
    if (mine == null && !k.worlds.current) return;      // nothing in progress here: the next start has the newer one
    if (sh.blocked) { setTimeout(() => newerProgress(store, key, theirs), 2000); return; }      // (folded: once it's open again)
    sh.newerWaits = () => {
      sh.newerWaits = null;
      if (store === 'save') { k.save.chosen(); autosave(); return; }       // (the slot puts theirs aside itself)
      const wid = store.slice(6);
      vault.keepCopy(entry.id, store, key, theirs);
      k.worlds.mine(wid).get().then((me) => (me == null ? null : vault.keepCopy(entry.id, store, 'player.me', me)), () => {}).then(() => autosave());
    };
    // (put aside now, not when picked: the app may be closed with the question still up)
    const kept = mine == null ? null : vault.keepCopy(entry.id, store, key, store === 'save' ? { v: game.saveVersion || 1, at: Date.now(), data: mine } : mine);
    if (!sh.menuOpen) sh.openMenu();
    sh.pause.show({
      title: 'Newer progress',
      text: ['This game was saved on another device while it was open here.', 'The one you don’t pick is put aside, not deleted.'],
      items: [{ label: 'Load the newer one', main: true, pick: async () => { await kept; sh.gone = true; leaving.go(null, 'newer'); } }, { label: 'Keep playing this one', pick: () => sh.closeMenu() }],
    });
    sh.placeMenu();
  }
  // The owner took the world being played here back to an earlier day (Settings), which this device, offline or in
  // another window, didn't know: it's played on from there, so nothing more of the old one is saved.
  function wentBack() {
    if (sh.gone || sh.wentBack) return;
    const again = () => { sh.gone = true; leaving.go(null, 'newer'); };
    sh.newerWaits = again;              // (no autosave from here on; closing the question is the same answer)
    if (sh.blocked) { setTimeout(wentBack, 2000); return; }
    sh.wentBack = true;
    if (!sh.menuOpen) sh.openMenu();
    sh.pause.show({ title: 'This world went back', text: ['It is again as it was on an earlier day.', 'It opens from there. Your own things stay with you.'], items: [{ label: 'Open it again', main: true, pick: again }] });
    sh.placeMenu();
  }
  cloud.onRewound?.((space, id) => { if (space === entry.id && k.worlds.current?.id === id) wentBack(); });
  k.save.onNewer?.((s) => { if (!k.worlds.current) newerProgress('save', 'slot', s); });
  vault.onChange((c) => {
    const cur = k.worlds.current?.id;
    if (cur && c.from === 'cloud' && !c.deleted && c.space === entry.id && c.store === `world.${cur}` && c.key === 'meta') k.worlds.basisOf(cur).then((b) => (b !== k.worlds.basis() ? wentBack() : vault.read(c.space, c.store, c.key).then((d) => { if (d) newerProgress(c.store, c.key, d); }))).catch(() => {});
  });

  // Another tab or window takes the game over (locks.js): save everything, and let it go once written.
  if (opts.writer) opts.writer.beforeHandoff = async () => { autosave('now'); await Promise.all([k.save.flushed(), vault.idle()]); };
  function newGame() {
    k.save.clear();
    k.fx.clear();
    game.init(k);
  }
  // The game in progress as it was saved, paused; false if there is none.
  function resume(note) {
    const saved = game.load && k.save.read();
    if (!saved) return false;
    try {
      game.load(saved.data, k, { opening: true });   // the app has just opened (a game may show its own title first)
      if (!game.resumePlaying) sh.openMenu(note);
      return true;
    } catch (e) {
      // keep it (a later update can fix and load it), then start fresh
      console.warn('save did not load, kept for later; starting fresh', e);
      k.save.keep();
      if (!sh.guard(newGame)) sh.crash();
      return false;
    }
  }

  input.remap = { ...settings.get('buttons') };
  // Keyboard and mouse (input.js): the kit's keys, the game's own (game.keys) and the player's.
  // (the game's own keys on a computer; phones and tablets with a keyboard keep the kit's, like a controller)
  input.setBindings(entry.id, {});
  const pad = createPad(padEl, input, {
    layout: game.pad || 'dpad-ab', fourWay: !!game.fourWay, labels: game.padLabels || {}, onMenu: () => sh.toggleMenu(),
    lefty: !!settings.get('lefty'), remap: input.remap,
  });

  // ---------------------------------------------------------------- the shell's parts
  Object.assign(sh, { k, input, pad, talk, corner, tracker, autosave, resume });
  createDesktop(sh);
  createScreen(sh);
  createPause(sh);
  createLoop(sh);
  k.together = createTogether({ k, cfg: game.together, send: (inv) => sendInvite(inv, k.notice),
    restart: () => { k.fx.clear(); game.init(k); }, resume: () => sh.started && resume('Your game is as you left it'), saving: maySave });
  k.scan = () => { if (!sh.menuOpen && !sh.blocked) sh.shareGame.scan(); };
  k.share = (o) => { if (!sh.menuOpen && !sh.blocked && cloud.url) sh.shareGame.invite(o); };
  k.share.available = !!cloud.url;
  // Everything uploaded (green) or not yet (red), for a game's own list of worlds; null: no online saves
  k.syncState = () => { const c = saveStatus()[1]; return c ? { ok: c.ok && !vault.status().cloud.pending } : null; };

  // ---------------------------------------------------------------- go
  sh.relayout();
  if (!sh.guard(() => game.init(k))) { sh.crash(); requestAnimationFrame(sh.frame); return k; }
  sh.started = true;
  sh.showKeys();               // a computer: the game's keys across the top for its first seconds
  // A friend's game this was opened for (Join, a scanned invite), else the game in progress, if there is one.
  if (k.launch.world && k.together.available) k.together.join({ id: k.launch.world });
  else if (k.together.keeps && k.together.available && typeof k.launch.continue === 'string') k.together.join({ id: k.worlds.uuid(k.launch.continue) });
  else resume('Game restored');
  requestAnimationFrame(sh.frame);
  setTimeout(() => modelAhead(() => !!k.online.room && k.online.room.state !== 'closed'), 5000);      // (past the game's own start)
  return k;
}
