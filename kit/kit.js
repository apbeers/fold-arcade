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
//     load(data, k, { opening }) {},  // restore what save() returned; throw if it doesn't fit.
//                                  // opening: true when the app has just opened (a game may show
//                                  // its own title first instead of dropping straight back in)
//     saveVersion: 1,              // bump when the saved shape changes, and add a conversion:
//     dataVersions: { 'world.format': 2 },   // optional: other versions the game owns (listed in Copy report)
//     saveMigrations: { 2: (data) => newData },   // from the version before; chained for old
//                                  // saves. A save that fails to convert or load is kept
//                                  // aside (storage.js), never deleted, and retried later.
//     renderer: 'three',           // 3D: see "3D games" below
//     padLabels: { a: 'JUMP' },    // small labels under the controller's buttons
//     graphics: true,              // the kit's graphics choice (Auto, Low … Ultra) in the pause menu, kept per
//                                  // game and per device: read k.graphics.mode; { resolution: true } adds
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
//     together: { what: 'race', ... },   // playing with friends (together.js): what the kit's lobby needs
//     chat: true,                  // online play: the chat overlay (talk.js) while in a room (k.online)
//     onShare(k, world) {},        // the owner opened Invite for the world being played: e.g. put it
//                                  // online (k.online) so the friend who scans it can come in now
//     wideView: true,              // 3D on a computer: the 3D view fills the whole window (k.view says how
//                                  // far past the 320 x 225 game screen it reaches); the HUD stays 320 x 225
//   }
//
// The Guide, every game: ship games/<id>/manual.js (export const MANUAL = [{ title, body }]); the pause menu's
// Guide shows it followed by the arcade's own pages (platform-manual.js), with one search over both; see help.js.
//
// `k` gives the game:
//   k.input     buttons and sticks (input.js)        k.sound    tone/noise/play('coin') (sound.js)
//   k.store     the game's own key/value storage (synced to the player's other devices)
//   k.deviceStore  the same, for this device only (graphics, anything about this screen)
//   k.scores    top-10 high scores        k.save   the resume slot: k.save.clear() at game over
//   k.worlds    a game's worlds, each its own store saved in pieces and synced (storage.js)
//               Everything is kept by the vault (vault.js), offline first, and synced online (vault-cloud.js)
//   k.fx        particles and floating text (fx.js)  k.ui       HUD, title/game-over panels (ui.js)
//   k.music     calm generated background music: play({ mood }), set({ mood }), stop() (music.js)
//   k.util      clamp, lerp, collisions, timers (util.js)
//   k.achieve(id)  unlock one of the game's achievements (listed in games/games.js; score, play time
//               and play-count ones unlock by themselves). k.achieved(id) says if it's unlocked.
//   k.db        big data, async (storage.js, vault.js); get(key, { timeout }) gives up on a read the phone's
//               storage never answers (after trying a fresh connection). A write that fails is reported and rejects
//   k.problem(text)  note something that went wrong for the player (Settings → Copy report)
//   k.together  playing with friends: open() shows Invite / Join, the lobby and the errors; `together: {...}` in
//               the game says what is played (together.js). `chat: true` turns on the chat overlay (talk.js)
//   k.online    what's under it: worlds and rooms on the platform server, with host swaps (online.js)
//   k.net.Lockstep  runs the same game on two phones from their button presses (lockstep.js);
//   k.net.Smooth  steadies other players' positions (smooth.js). Playing together needs the internet
//   k.menu      the menu frame for the game's own menus (menu.js; drawn by frame.js): k.menu.show(page),
//               push, back, close, confirm({ title, text, yes, go }); a page is { title, text, items, back }.
//               While it's open the kit gives it the buttons and taps (the game's update still runs, reading
//               no input). Big, centred, clear of the status bar pill, by touch, mouse, keys and controller
//   menuTheme   { colours, font, shapes, sounds }: the look of the pause menu, k.menu and notices (frame.js
//               `THEME_VARS`); the kit keeps how they work. None: the arcade's default look
//   k.notice(text, { tone })  a short message that fades ("Saved"), the arcade's one notice (notice.js)
//   k.graphics  the graphics choice (graphics.js): mode, resolution, label(), open(), onChange(fn)
//   k.worlds.playing(id, { name })  the world being played (null: none): Invite in the pause menu (its
//               owner only), what friends see, and its picture (share-game.js); k.worlds.list() every world of
//               the game this device knows, friends' shared ones too. k.launch.world: the world (its id
//               online) a link asked to open (Join on a friend, a scanned invite): open it if you can
//   k.share({ world: { id, name } })  that world's invite (its owner)
//   k.scan()    the kit's scanner (Join a friend on a game's main menu): codes of every kind
//   k.width (320), k.height (225), k.insetTop (40: rows under the status bar), k.time, k.shake(px)
//   k.desktop   true on a computer (the game fills the window; keyboard and mouse; no touch controller)
//   k.view      the 3D view in game pixels { x, y, w, h }: { 0, 0, 320, 225 } unless wideView reaches past it
//   k.openHelp('manual' | 'search')  opens the Guide from the game (search: ready to type a question)
//   k.cover     what the phone draws over the game, in game pixels ({ x, y, w, h }), or null:
//               on the outer screen, the status bar pill in the top-right corner. Keep text
//               and buttons out of it. k.hudRight is the right edge to use for the top HUD
//               (k.width, or k.cover.x). k.ui.hud already does this.
//
// Saving: the kit calls save(k) every few seconds while playing, when the menu opens and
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
// k.ui panels and k.fx. The camera's aspect ratio is fixed to the game area.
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
import { computeLayout, setController, GAME_W, GAME_H, GAME_INSET_TOP } from './layout.js';
import * as sound from './sound.js';
import * as music from './music.js';
import { makeStore, makeDeviceStore, makeSave, makeScores, makeDB, makeWorlds, openSaves, settings, requestPersistence } from './storage.js';
import { vault } from './vault.js';
import { saveStatus } from './save-status.js';
import { createFx } from './fx.js';
import { claimWriter } from './locks.js';
import { isReadOnly } from './health.js';
import { noteProblem } from './problems.js';
import { createUI } from './ui.js';
import { Lockstep } from './lockstep.js';
import { Smooth } from './smooth.js';
import { createOnline } from './online.js';
import { createTalk } from './talk.js';
import { cloud } from './vault-cloud.js';
import * as util from './util.js';
import { createTracker } from './achievements.js';
import { createStats } from './stats.js';
import { createQuality } from './quality.js';
import { loadManual } from './manual-data.js';
import { createHelp } from './help.js';
import { loadKeys } from './input.js';
import { createControls, keySection, keyHint } from './controls.js';
import { createMenu } from './menu.js';
import { createFrame } from './frame.js';
import { notice, placeNotices, setNoticeTheme } from './notice.js';
import { createGraphics } from './graphics.js';
import { PLATFORM_MANUAL } from './platform-manual.js';
import { migrate } from './migrate.js';
import { registerGame } from './versions.js';
import { createShareGame } from './share-game.js';
import { createTogether } from './together.js';
import { sendInvite } from './share.js';

const STEP = 1 / 60;
import { KIT_VERSION } from './version.js';
export { KIT_VERSION };
const AUTOSAVE_SECS = 180;   // while playing; also on pause, leaving and switching apps. Tests: play.html?g=<id>&autosave=2

export async function boot() {
  const id = new URLSearchParams(location.search).get('g');
  const entry = GAMES.find((g) => g.id === id);   // only ids from the registry can be loaded
  if (!entry) { location.replace('./'); return; }
  const opts = {};
  try { await open(entry, opts); } catch (e) {
    // it couldn't even start: the same shell, with a stand-in that says so (and never touches its save)
    document.body.replaceChildren();
    start({ title: entry.title, init() { throw e; }, update() {}, draw() {} }, entry, { manual: opts.manual });
  }
}
async function open(entry, opts) {
  // The game's manual (games/<id>/manual.js) loads alongside it, for the Guide.
  const [mod, manual] = await Promise.all([import(`../games/${entry.id}/game.js`), loadManual(entry.id)]);
  opts.manual = manual;
  registerGame(entry.id, { save: mod.default.saveVersion || 1, ...(mod.default.dataVersions || {}) });
  await migrate();      // data from older layouts is carried over first (migrate.js); never stops the game starting
  const fresh = cloud.fresh([`g:${entry.id}`]);      // played on another device? its save first, if it comes within 1.5 s
  if (mod.default.renderer === 'three') opts.THREE = await import('./vendor/three.min.js');
  // One tab or window writes a game at a time (locks.js); its save is read from the vault before it starts (storage.js).
  opts.writer = await claimWriter(entry.id).catch(() => null);
  await fresh;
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
  // Shown instead of the game when the phone isn't open and upright.
  const block = h('div', { id: 'fa-block', hidden: true });
  document.body.append(gameBox, hinge, padEl, block);
  const ctx = canvas.getContext('2d');
  const stats = createStats({ parent: document.body, three });

  // ---------------------------------------------------------------- game context
  const input = new Input();
  const k = {
    // seconds between timed saves during play (games with their own timed writes follow it too)
    autosaveSecs: Math.max(1, +new URLSearchParams(location.search).get('autosave') || AUTOSAVE_SECS),
    input,
    sound,
    music,
    store: makeStore(entry.id),
    deviceStore: makeDeviceStore(entry.id),
    save: makeSave(entry.id, game.saveVersion || 1, game.saveMigrations || {}, opts.saves || null),
    scores: makeScores(entry.id),
    db: makeDB(entry.id),
    worlds: makeWorlds(entry.id),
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
    quality: createQuality(),     // Auto graphics quality: the game's levels stepped by measured frames (quality.js)
    desktop: false,               // a computer: keyboard and mouse, the game fills the window
    view: { x: 0, y: 0, w: W, h: H },
  };
  stats.quality = k.quality;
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
  // alike; notices (notice.js); the graphics choice, per game and per device (graphics.js).
  k.menu = createMenu({ sound });
  k.notice = (text, o) => {
    // while joining or playing online, what the player was told about it goes in the debug log (never a
    // "Name: ..." line, which could be chat)
    const t = String(text);
    if ((k.online?.room || cloud.log?.joinId()) && /answer|connect|lost|left|join|host|offline|online|update|couldn|can.t|try|fail|version/i.test(t) && !/^[^:]{1,24}: /.test(t)) cloud.log?.add('notice', { shown: t });
    return notice(text, o);
  };
  k.graphics = createGraphics(entry.id, { opt: game.graphics, quality: k.quality, desktop: () => k.desktop, scale: () => k.renderScale, menu: k.menu });
  // Achievements and play stats (achievements.js): rules in games.js; k.achieve(id) for the game's own.
  const tracker = createTracker(entry.id, (a) => { notice(`🏆 Achievement: ${a.name}`, { tone: 'ok', ms: 4000 }); sound.play('power'); });
  const submitScore = k.scores.submit.bind(k.scores);
  k.scores.submit = (score, extra) => { const r = submitScore(score, extra); tracker.score(score); return r; };
  k.achieve = (id) => tracker.achieve(id);
  k.achieved = (id) => tracker.has(id);
  k.problem = (text) => { console.warn(`${entry.id}:`, text); noteProblem(entry.id, text); cloud.log?.add('game.problem', { game: entry.id, message: String(text) }, { level: 'warning' }); };
  tracker.opened();
  // Screens over the game: the game screen's box, and --fa-top (how far down the status bar
  // reaches) so their ✕ and text stay below it.
  // grow: the screen may cover the controller half too (Share, Scan, a code to join with): the whole page inside
  // its safe areas, so a tall card shows whole (it scrolls only if it still doesn't fit).
  function placeOverGame(el, { grow = false } = {}) {
    const wide = grow && L.mode === 'split';
    const r = wide ? { x: 0, y: 0, w: L.width, h: L.height } : L.mode === 'split' ? L.game : { x: 0, y: 0, w: L.width, h: L.height };
    const top = L.mode === 'split' ? (wide ? (L.safe?.top || 0) : Math.max((L.safe?.top || 0) - r.y, r.h * GAME_INSET_TOP / GAME_H)) : (L.safe?.top || 0);
    Object.assign(el.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px`, paddingTop: `${Math.round(top) + 4}px`, paddingBottom: wide ? `${Math.round((L.safe?.bottom || 0) + 4)}px` : '' });
    el.style.setProperty('--fa-top', `${Math.round(top)}px`);
  }
  // What games that play together need: k.net.Lockstep (two phones running the same game) and k.net.Smooth; and
  // the screens that get them there (together.js)
  k.net = { Lockstep, Smooth };
  k.online = createOnline({ cloud, game: entry.id });
  const talk = game.chat ? createTalk({ parent: document.body, placeOver: placeOverGame }) : null;
  if (talk) k.online.changed = () => { const r = k.online.room; if (r && r.state !== 'closed') talk.attach(r); else talk.detach(); };
  // the player's Sound choice (the pause menu's): soundOn() is it, soundOn(true or false) changes it
  k.soundOn = (on) => { if (on != null) { settings.set('sound', !!on); sound.setMuted(!on); } return !!settings.get('sound'); };
  sound.setMuted(!k.soundOn());
  requestPersistence();

  // ---------------------------------------------------------------- saving
  // Write the game in progress. save(k) returning null means "nothing to resume".
  let lastSave = 0;
  let shareGame = null;    // sharing and friends (share-game.js), made with the pause menu below
  // k.saveReason is 'auto' for the timed save during play (a game may spread heavy writes over the next
  // frames then), and 'now' when the player pauses, leaves or switches apps (write everything at once).
  function autosave(reason = 'now') {
    if (!game.save || !started || crashed || isReadOnly(entry.id) || newerWaits) return;     // (another tab or window is the one saving it; or the player is choosing between two saves)
    try {
      k.saveReason = reason;
      const data = game.save(k);
      if (data != null) k.save.write(data); else if (!k.together.busy) k.save.clear();     // (playing with a friend: your own game waits)
    } catch (e) { console.warn('save failed', e); }
    lastSave = k.time;
    tracker.flush();
    shareGame?.saved();
  }
  // Newer progress of this game from another device while it's open here: ask, and until then save nothing over
  // it. Whichever isn't chosen is put aside (Settings → Saved games). A game played in worlds is asked about the
  // world it's in ('meta'); playing online together, the room keeps everyone in step.
  let newerWaits = null;       // while asking: what "keep playing this one" does (also closing the question)
  function newerProgress(store, key, theirs) {
    if (!started || crashed || newerWaits || isReadOnly(entry.id) || k.online?.room) return;
    let mine = null;
    try { mine = game.save?.(k) ?? null; } catch { /* nothing to keep */ }
    if (mine == null && !k.worlds.current) return;      // nothing in progress here: the next start has the newer one
    if (blocked) { setTimeout(() => newerProgress(store, key, theirs), 2000); return; }      // (folded: once it's open again)
    newerWaits = () => {
      newerWaits = null;
      if (store === 'save') { autosave(); return; }       // (the slot puts theirs aside itself)
      const wid = store.slice(6);
      vault.keepCopy(entry.id, store, key, theirs);
      k.worlds.mine(wid).get().then((me) => (me == null ? null : vault.keepCopy(entry.id, store, 'player.me', me)), () => {}).then(() => autosave());
    };
    // (put aside now, not when picked: the app may be closed with the question still up)
    const kept = mine == null ? null : vault.keepCopy(entry.id, store, key, store === 'save' ? { v: game.saveVersion || 1, at: Date.now(), data: mine } : mine);
    if (!menuOpen) openMenu();
    pause.show({
      title: 'Newer progress',
      text: ['This game was saved on another of your devices while it was open here.', 'The one you don’t pick is put aside, not deleted.'],
      items: [{ label: 'Load the newer one', main: true, pick: async () => { await kept; await vault.idle(); location.reload(); } }, { label: 'Keep playing this one', pick: () => closeMenu() }],
    });
    placeMenu();
  }
  k.save.onNewer?.((s) => { if (!k.worlds.current) newerProgress('save', 'slot', s); });
  vault.onChange((c) => {
    const cur = k.worlds.current?.id;
    if (cur && c.from === 'cloud' && !c.deleted && c.space === entry.id && c.store === `world.${cur}` && c.key === 'meta') vault.read(c.space, c.store, c.key).then((d) => { if (d) newerProgress(c.store, c.key, d); }, () => {});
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
      if (!game.resumePlaying) openMenu(note);
      return true;
    } catch (e) {
      // keep it (a later update can fix and load it), then start fresh
      console.warn('save did not load, kept for later; starting fresh', e);
      k.save.keep();
      if (!guard(newGame)) crash();
      return false;
    }
  }

  input.remap = { ...settings.get('buttons') };
  // Keyboard and mouse (input.js): the kit's keys, the game's own (game.keys) and the player's.
  // (the game's own keys on a computer; phones and tablets with a keyboard keep the kit's, like a controller)
  input.setBindings(entry.id, {});
  // the mouse's one speed and invert (Controls, Settings → Keyboard and mouse), and (a wideView game) the
  // interface size, kept with the keys on this device
  let uiScale = 1;
  const applyMouse = (relay = true) => {
    const st = loadKeys(); input.mouseSens = 2 ** (((+st.sens || 5) - 5) / 2.5); input.mouseInvert = !!st.invert;
    const u = Math.max(0.5, Math.min(1, +st.ui || 1));
    if (u !== uiScale) { uiScale = u; if (relay && L) { lastKey = ''; relayout(); } }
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
  gameBox.addEventListener('contextmenu', (e) => { if (L?.mode === 'desktop' || game.mouseLook) e.preventDefault(); });

  // Mouse buttons and the wheel as keys ('Mouse0', 'WheelUp': input.js): while the mouse is captured.
  // The wheel's notches (input.wheel()) always.
  gameBox.addEventListener('mousedown', (e) => { if (locked() && !menuOpen) { input.pressCode(`Mouse${e.button}`); if (e.button === 1) e.preventDefault(); } });
  addEventListener('mouseup', (e) => input.releaseCode(`Mouse${e.button}`));
  let wheelAcc = 0, wheelAt = 0;
  gameBox.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (menuOpen) return;
    const dy = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 400 : 1);
    // a mouse wheel's notch is one big step; a trackpad sends many small ones: add them up
    if (Math.abs(dy) >= 50) { wheelAcc = 0; input.addWheel(dy, locked()); return; }
    if (e.timeStamp - wheelAt > 250 || Math.sign(dy) !== Math.sign(wheelAcc)) wheelAcc = 0;
    wheelAt = e.timeStamp; wheelAcc += dy;
    if (Math.abs(wheelAcc) >= 60) { input.addWheel(wheelAcc, locked()); wheelAcc = 0; }
  }, { passive: false });

  // Desktop mouse look: click the game to capture the mouse; it moves input.look() (left button =
  // ZR, right button = ZL by default: KEYS in input.js). Esc releases it (and opens the menu).
  // A game turns capturing off while it shows a screen to click on: k.mouseLook = false; setting it
  // back to true captures the mouse again. The raw mouse (no acceleration) where the browser has it.
  let mouseLookOn = !!game.mouseLook, releasing = false;
  const locked = () => document.pointerLockElement === gameBox;
  function releaseLock() { if (document.pointerLockElement) { releasing = true; document.exitPointerLock?.(); } }
  function canLock() { return L?.mode === 'desktop' && !!game.mouseLook && mouseLookOn && started && !menuOpen && !blocked && !ownMenu() && !k.menu.open; }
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
  // The keys on screen (computers): a line of the game's main keys across the top of the window, while the
  // pause menu is open and for the first seconds of play (each time play starts again).
  const keyBar = h('div', { id: 'fa-keyhint', hidden: true });
  document.body.append(keyBar);
  let keyBarUntil = 0;
  const showKeys = (secs = 10) => { keyBarUntil = performance.now() + secs * 1000; };
  function updateKeyBar() {
    const on = L?.mode === 'desktop' && !blocked && !controls.open && !overlayStep && (menuOpen || performance.now() < keyBarUntil);
    if (on && !keyBar.textContent) {   // one piece per key, each kept on one line
      const parts = keyHint(input, game.padLabels, !!game.mouseLook).split('   ·   ');
      keyBar.replaceChildren(...parts.flatMap((t, i) => [...(i ? [' · '] : []), h('span', { textContent: t })]));
    }
    keyBar.classList.toggle('fade', on && !menuOpen && keyBarUntil - performance.now() < 1500);
    if (keyBar.hidden === on) keyBar.hidden = !on;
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
    if (menuOpen && !overlayStep) pause.refresh();
  });
  input.onKey = (e) => {
    if (controls.open) return controls.key(e);
    if (e.code === 'F11' && L?.mode === 'desktop') { if (!e.repeat) toggleFullscreen(); return true; }
    if (e.code === 'F3' && !e.repeat && !overlayStep && !input.byCode.has('F3')) { stats.set(!stats.on); return true; }   // (unless the game has its own use for F3)
    if (e.code === 'Tab' && !overlayStep && (menuOpen || k.menu.open)) { (menuOpen ? pause : k.menu).move(0, e.shiftKey ? -1 : 1); return true; }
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
    onClose: () => { keyBar.textContent = ''; pauseFrame.suppress = false; if (menuOpen) { pause.refresh(); placeMenu(); } input.reset(); },
    onMouse: () => applyMouse(),
    mouse: !!game.mouseLook, look: !!game.mouseLook, ui: !!(three && game.wideView),
  });

  input.onSystem = (what, how) => {
    if (what !== 'menu') return;
    if (controls.open) { controls.close(); return; }
    // the game's own menu (k.menu) goes back a page first (a game's main menu has no back: the pause menu opens)
    if (!menuOpen && !overlayStep && k.menu.open && k.menu.canBack()) { k.menu.back(); input.reset(); return; }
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
    if (shareGame?.open) { shareGame.escape(); return; }
    if (overlayStep && help.escape()) return;   // START / Escape on the Guide: back to the menu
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
  let lastKey = '', lastGl = '';

  function relayout() {
    const next = computeLayout();
    // Nothing moved: leave the page alone. Every write below can blank the canvas for a
    // frame, which is what made folding and turning flicker.
    // (the window's own numbers are in the key too: a size iOS reported late is never taken for the old one)
    const key = JSON.stringify([next, innerWidth, innerHeight, visualViewport?.width, visualViewport?.height]);
    if (key === lastKey) { placeMenu(); return; }   // (menus fit their text again even so: cheap, and never stale)
    lastKey = key;
    const before = lastScreen;
    L = next;
    lastScreen = L.screen;
    k.layout = L;
    if (k.desktop !== (L.mode === 'desktop')) { k.desktop = L.mode === 'desktop'; input.setBindings(entry.id, k.desktop ? game.keys || {} : {}); keyBar.textContent = ''; }
    k.quality.desktop = L.mode === 'desktop';   // (a computer: Auto quality holds the display's own rate)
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
      if (!wasBlocked && (started || crashed)) { autosave(); help.closeAll(); closeMenu(); input.reset(); pad.releaseAll(); }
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
    if ((started || crashed) && (wasBlocked || (before && before !== L.screen))) {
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
    document.body.dataset.cover = L.cover ? [L.cover.x, L.cover.y, L.cover.w, L.cover.h].map(Math.round).join(',') : '';   // (tests: the pill, in page pixels)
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
      three.renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * renderScale);
      three.renderer.setSize(Math.round(wide ? g.w : cw), Math.round(wide ? g.h : ch), false);
    }
    gameBox.style.background = game.background || '#000';
    if (L.hinge) {
      hinge.hidden = false;
      Object.assign(hinge.style, { top: `${L.hinge.y}px`, height: `${L.hinge.h}px` });
    } else hinge.hidden = true;
    padEl.hidden = !L.pad;
    if (L.pad) pad.layout(L.pad, L.mode);
    stats.place(g.x + (g.w - cw) / 2 + 4, g.y + (g.h - ch) / 2 + GAME_INSET_TOP * scale + 2);
    placeMenu();
    help.place();
    talk?.place();
    if ((resized || glResized) && started) render();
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
    if (L?.mode === 'desktop' && computeLayout().mode === 'desktop') {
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

  // ---------------------------------------------------------------- menus (menu.js model, frame.js on screen)
  let menuOpen = false;     // the pause menu (or a kit screen from it: Guide, Controls) is up: the game waits
  let menuNote = '';

  // In split mode menus cover only the game screen, so the pad can drive them; elsewhere the window.
  const menuArea = () => (L.mode === 'split' ? L.game : { x: 0, y: 0, w: L.width, h: L.height });
  // ... and how far down the status bar reaches over it (text and buttons stay below)
  function frameArea() {
    const r = menuArea();
    const top = L.mode === 'split' ? Math.max((L.safe?.top || 0) - r.y, r.h * GAME_INSET_TOP / GAME_H) : (L.safe?.top || 0);
    return { ...r, insetTop: Math.round(top) };
  }
  const coverRect = () => L?.cover || null;
  // The pause menu: the kit's own frame (#fa-menu, over the game's). The game's own menus: k.menu (#fa-frame).
  const pause = createMenu({ sound, onClose: () => { if (menuOpen && !overlayStep) closeMenu(); } });
  // the game's look for every menu and notice, set once (frame.js lists what a theme can say); none: the default look
  k.menu.setTheme(game.menuTheme); pause.setTheme(game.menuTheme); setNoticeTheme(game.menuTheme);
  const pauseFrame = createFrame({ model: pause, id: 'fa-menu', area: () => frameArea(), cover: coverRect, z: 21 });
  const gameFrame = createFrame({ model: k.menu, id: 'fa-frame', area: () => frameArea(), cover: coverRect });
  function placeMenu() {
    pauseFrame.place(); gameFrame.place();
    // notices: across the top of the game screen, below the status bar, clear of the pill
    const r = frameArea(), c = L.cover;
    let w = Math.min(520, r.w - 20);
    if (c) w = Math.min(w, 2 * (c.x - (r.x + r.w / 2)) - 16);
    placeNotices({ top: r.y + Math.max(r.insetTop, 8) + 4, left: r.x + (r.w - w) / 2, width: Math.max(180, w) });
  }

  // ---------------------------------------------------------------- the Guide (help.js): every game
  // The game's manual, then the arcade's own pages (platform-manual.js). While it's up the game stays paused and
  // overlayStep reads the controller.
  let overlayStep = null;
  let help = createHelp({ manual: null });
  (opts.manual !== undefined ? Promise.resolve(opts.manual) : loadManual(entry.id)).then((manual) => {
    manual = [...(manual || []), ...PLATFORM_MANUAL.map((s) => ({ ...s, platform: true }))];
    // on a computer it also has the keys: a "Keyboard and mouse" page from the bindings
    if (L?.mode === 'desktop') manual.splice(manual.findIndex((s) => s.platform), 0, keySection(input, game.padLabels, !!game.mouseLook));
    help = createHelp({
      title: game.title || entry.title, manual,
      area: menuArea,
      hold: (step) => {
        if (!menuOpen) { autosave(); sound.pauseLoops(true); menuOpen = true; releaseLock(); }
        pauseFrame.suppress = true; pauseFrame.sync();
        overlayStep = step;
        input.reset(); pad.releaseAll();
      },
      toMenu: () => { overlayStep = null; if (!pause.open) pause.show(menuPage()); pauseFrame.suppress = false; placeMenu(); pauseFrame.sync(); input.reset(); },
      play: () => { overlayStep = null; pauseFrame.suppress = false; closeMenu(); },
    });
    if (menuOpen && !overlayStep) pause.refresh();
  });

  // Sharing and friends (share-game.js): the share row in the pause menu, the scanner (k.scan), a friend's ask
  // to join, what friends see, world pictures. While its screen is up the game stays paused, like the Guide's.
  let shareFromGame = false;
  shareGame = createShareGame({
    k, entry, cloud, gameTitle: (id) => GAMES.find((g) => g.id === id)?.title,
    place: (el) => placeOverGame(el, { grow: true }),
    snapSource: () => (three ? three.canvas : canvas),
    play: () => { if (menuOpen) closeMenu(); },
    onShare: (w) => game.onShare?.(k, w),
    hold: (step) => {
      shareFromGame = !menuOpen;
      if (!menuOpen) { autosave(); sound.pauseLoops(true); menuOpen = true; }
      releaseLock();
      pauseFrame.suppress = true; pauseFrame.sync();
      overlayStep = step;
      input.reset(); pad.releaseAll();
    },
    release: () => {
      overlayStep = null;
      if (shareFromGame) { pauseFrame.suppress = false; closeMenu(); return; }
      if (!pause.open) pause.show(menuPage());
      pauseFrame.suppress = false; placeMenu(); pause.refresh(); pauseFrame.sync(); input.reset();
    },
  });
  k.together = createTogether({ k, cfg: game.together, send: (inv) => sendInvite(inv, k.notice),
    restart: () => { k.fx.clear(); game.init(k); }, resume: () => started && resume('Your game is as you left it') });
  k.scan = () => { if (!menuOpen && !blocked) shareGame.scan(); };
  k.share = (o) => { if (!menuOpen && !blocked && cloud.url) shareGame.invite(o); };
  k.share.available = !!cloud.url;
  // Everything uploaded (green) or not yet (red), for a game's own list of worlds; null: no online saves
  k.syncState = () => { const c = saveStatus()[1]; return c ? { ok: c.ok && !vault.status().cloud.pending } : null; };

  // A key or button of the game's opens the Guide (Cragmoor's T: ready to search); closing it goes back to the game
  k.openHelp = (which = 'manual') => {
    if (!help.has || menuOpen || blocked) return false;
    releaseLock();
    help.open({ from: 'game', search: which !== 'manual' });
    return true;
  };

  // The pause menu: Resume, Guide, the game's Graphics, Sound | Music, Controls (computers), Home.
  // New games start from each game's own main screen; Adjust split is in Settings → Screen.
  function pausePage() {
    const on = (v) => (v ? 'On' : 'Off');
    const items = [{ label: 'Resume', main: true, pick: () => closeMenu() }];
    if (help.has) items.push({ label: 'Guide', pick: () => help.open() });
    items.push(...shareGame.items());     // Invite, Scan code (share-game.js)
    if (k.graphics.on) items.push({ label: 'Graphics', value: k.graphics.label(), pick: () => k.graphics.open(pause) });
    items.push({ label: `Sound: ${on(k.soundOn())}`, row: 'sound', pick: () => k.soundOn(!k.soundOn()) });
    if (game.music) items.push({ label: `Music: ${on(settings.get('music'))}`, row: 'sound', pick: () => settings.set('music', !settings.get('music')) });
    if (L.mode === 'desktop') {
      items.push({ label: 'Controls', row: 'desk', pick: () => { pauseFrame.suppress = true; pauseFrame.sync(); controls.show(); } });
      if (document.fullscreenEnabled) items.push({ label: document.fullscreenElement ? 'Window' : 'Full screen', row: 'desk', pick: () => toggleFullscreen() });
    }
    if (k.together.on) items.push({ label: `Leave ${k.together.host ? 'your' : 'this'} ${k.together.what}`, danger: true, pick: () => { closeMenu(); k.together.leave(); } });
    items.push({ label: 'Home', pick: () => { autosave(); location.href = './'; } });
    return {
      title: game.title || entry.title,
      text: menuNote ? [menuNote] : [],
      items,
      status: saveStatus(),
      foot: `${KIT_VERSION} · ${L.mode} · ${L.width}×${L.height}${L.crease ? ` · split ${Math.round(L.crease.y)} (${L.crease.source})` : ''}`,
      hint: '↑↓ choose · A pick · B resume',
    };
  }
  // The saved / synced line (save-status.js) in the pause menu
  vault.onStatus(() => { if (menuOpen) pause.refresh?.(); });

  // ---------------------------------------------------------------- a game that breaks
  // An error in one frame is noted and the game goes on; at start, or for about a third of a second of frames,
  // the game is stopped (it isn't updated, drawn or saved any more: its last good save stays) and this page is
  // the menu. The loop runs on, so the page works by touch, controller and keys like any other.
  let crashed = false, trouble = 0, threw = null;
  const noted = new Set();
  function gameThrew(e) {
    threw = e || new Error('stopped');
    const text = `${e?.name || 'Error'}: ${e?.message || e}`;
    if (noted.has(text) || noted.size >= 5) return;        // (the same one every frame: once)
    noted.add(text);
    console.error(e);
    const where = String(e?.stack || '').replace(text, '').trim().split('\n')[0].trim();
    k.problem(`The game hit an error. ${text}${where ? ` [${where.slice(0, 120)}]` : ''}`);
  }
  // Runs a piece of the game; false if it threw.
  function guard(fn) { try { fn(); return true; } catch (e) { gameThrew(e); return false; } }
  function crash() {
    if (crashed) return;
    crashed = threw;
    k.online.room?.background()?.catch(() => {});      // (friends playing carry on without this phone)
    help.closeAll(); controls.close(true); k.menu.close();
    overlayStep = null; menuOpen = true;
    sound.pauseLoops(true); releaseLock();
    input.enabled = true; input.reset(); pad.releaseAll();
    pause.show(crashPage);
    pauseFrame.suppress = false; placeMenu(); pauseFrame.sync();
  }
  // (a script that doesn't load is a TypeError naming the import or module, in every browser)
  const crashPage = () => ({
    title: started ? `${game.title || entry.title} stopped working` : `${game.title || entry.title} couldn’t start`,
    text: [/import|module/i.test(crashed.message) && !started ? 'Its files didn’t load. Check the internet connection and try again: once downloaded, it works offline.' : 'Something went wrong in the game. Your last save is safe.', 'If it keeps happening, Settings → Copy report says what went wrong.'],
    items: [{ label: 'Try again', main: true, pick: () => location.reload() }, { label: 'Home', pick: () => { location.href = './'; } }],
    back: null,
  });
  const menuPage = () => (crashed ? crashPage : pausePage);

  // The game is on its own menu (inMenu): nothing to pause.
  function ownMenu() { if (crashed) return false; try { return !!game.inMenu?.(k); } catch { return false; } }

  function openMenu(note = '') {
    if (menuOpen || blocked) return;
    autosave();
    menuOpen = true;
    menuNote = note;
    sound.pauseLoops(true);
    releaseLock();
    pause.show(menuPage());
    pauseFrame.suppress = false;
    placeMenu();
    pauseFrame.sync();
  }

  function closeMenu() {
    if (crashed && !blocked) return;
    menuOpen = false;
    overlayStep = null;
    if (!blocked) sound.pauseLoops(false);
    if (pause.open) pause.close();
    pauseFrame.sync();
    input.reset();
    pad.releaseAll();
    controls.close(true);
    showKeys();
    newerWaits?.();
    requestLock();          // a computer: back to looking around (or "Click to play" if the browser says not yet)
  }

  function menuStep() {
    // START closes it; Enter (START's key on a computer) picks the highlighted button, as in every menu
    if (input.pressed('start') && !input.keyPressed?.('Enter')) { closeMenu(); return; }
    pause.step(input);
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
    const q0 = performance.now();
    threw = null;
    frameInner(now);
    if (!crashed) { trouble = threw ? trouble + 2 : Math.max(0, trouble - 1); if (trouble >= 40) crash(); }
    if (running && !blocked && !menuOpen) k.quality.work(performance.now() - q0);
    if (stats.on && running && !blocked) stats.frame(performance.now() - w0);
  }
  function frameInner(now) {
    const dt = Math.min(0.25, (now - last) / 1000);
    // Auto quality measures the frames of play only (not the pause menu)
    if (running && !blocked && !menuOpen) k.quality.frame(now - last, now);
    last = now;
    if (!running || blocked) return;
    acc += dt;
    let steps = 0;
    while (acc >= STEP && steps < 8) {
      input.beginStep();
      if (!crashed) k.together.step();
      if (menuOpen) {
        if (overlayStep) overlayStep(input); else if (!controls.open) menuStep();
        // Hosting others online: their game is this phone's, so it goes on under the menu (which has the
        // buttons). Without this, showing the Share QR left a joiner waiting until they gave up.
        const room = k.online.room;
        if (menuOpen && !crashed && room?.isHost && !room.lockstep && room.state === 'in' && room.here.length > 1) {
          input.enabled = false;
          guard(() => game.update(STEP, k));
          input.enabled = true;
          k.time += STEP;
        }
      }
      else if (input.pressed('start') && !(k.menu.open && input.keyPressed?.('Enter'))) openMenu();   // (Enter picks in a game's menu)
      else {
        // the game's own menu open (k.menu): the menu has the buttons; the game runs on (a world turning
        // behind its title) but reads no input this step
        const own = k.menu.open;
        if (own) { k.menu.step(input); input.enabled = false; }
        guard(() => game.update(STEP, k));
        input.enabled = true;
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
    if (k.menu.open && locked()) releaseLock();
    pauseFrame.sync(); gameFrame.sync();
    if ((frames & 15) === 0) { if (menuOpen && !overlayStep) pauseFrame.refresh(); if (k.menu.open) gameFrame.refresh(); }   // values that change by themselves
    if (game.mouseLook) showClickHint();
    updateKeyBar();
    render();
  }

  function render() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (three) ctx.clearRect(0, 0, canvas.width, canvas.height);
    else {
      ctx.fillStyle = game.background || '#000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    if (crashed) return;
    const v = k.view, sx = canvas.width / v.w, sy = canvas.height / v.h;
    let ox = 0, oy = 0;
    if (k.shakeAmount > 0.1 && !menuOpen) {
      ox = (Math.random() * 2 - 1) * k.shakeAmount;
      oy = (Math.random() * 2 - 1) * k.shakeAmount;
      k.shakeAmount *= 0.88;
    } else k.shakeAmount = 0;
    ctx.setTransform(sx, 0, 0, sy, (ox - v.x) * sx, (oy - v.y) * sy);
    // (a draw that breaks off leaves the canvas clipped or shifted: setting its size starts it clean)
    if (guard(() => game.draw(ctx, k))) k.fx.draw(ctx); else canvas.width = canvas.width;
    if (three) guard(() => { if (three.render) three.render(); else three.renderer.render(three.scene, three.camera); });
    shareGame?.afterRender();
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
    const room = k.online.room;
    if (room) cloud.log?.add(document.hidden ? 'app.hidden' : 'app.visible', { hosting: room.isHost, here: room.here.length }, { world: room.id });
    if (document.hidden) {
      cloud.log?.flush();
      k.online.room?.background();      // hosting online: another player takes over (iOS stops us soon)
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
  addEventListener('pagehide', autosave);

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
  if (!guard(() => game.init(k))) { crash(); requestAnimationFrame(frame); return k; }
  started = true;
  showKeys();               // a computer: the game's keys across the top for its first seconds
  // A friend's game this was opened for (Join, a scanned invite), else the game in progress, if there is one.
  if (k.launch.world && k.together.available) k.together.join({ id: k.launch.world });
  else resume('Game restored');
  requestAnimationFrame(frame);
  return k;
}
