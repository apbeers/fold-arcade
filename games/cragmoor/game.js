// Cragmoor: an endless block world to explore, dig, build in and survive. Days are
// bright and calm; at night, and down in the caves, creatures come out of the dark.
// Mine wood and stone, craft tools and torches, build a shelter with a bedroll, find
// copper, iron and sunstone deep below, and forge armor.
//
// Controls ('fps' controller): left stick moves (flick it forward twice and hold to sprint); drag the
// look pad to look; on the pad, hold your thumb still to mine and tap to use / place.
// A jump (and swim up), B mine / attack, X use / place (hold to eat), Y bag, L / R change the
// held item, SELECT crafting, START pause.
//
// Pieces: gen.js (terrain), mesh.js (light + meshes), worker.js, world.js (chunks,
// edits, saves), physics.js, mobs.js, inventory.js, defs.js (blocks, items, recipes),
// render.js (Three.js view), textures.js (art), screens.js (HUD and menus).

import { step, GRAVITY } from './physics.js';
import { ITEMS, B, I, HEIGHT, CHUNK } from './defs.js';
import { column, BIOMES, generateChunk } from './gen.js';
import { MOBS, everyonePeaceful, updateMobs, trySpawn, spawnMob, packAnimals, unpackAnimals } from './mobs.js';
import { drawHUD, drawScreen, updateScreen, closeScreen, openScreen, optionY, optionRows, openOptions, text, cellsFor, savedBag } from './screens.js';
import { Renderer } from './render.js';
import { createTogether } from './together.js';
import { DAY, EYE, viewRadius, viewDistance, S, world, R, kk, T, setS, setR, setKk, setT, setQuietDrops, newState, give, toast, heldSlot } from './state.js';
import { findSpawn, startWorld, worldName, worldList, listWorld, stashWorld, switchWorld, deleteWorld, markChest, copyOf, applyMerge, enterShared, playerState, applyMode, stopWorld, parkWorld, worldSave, worldStore, checkWorlds } from './worlds.js';
import { F } from './formats.js';
import { openYaw, hurtPlayer, respawn, nearStations, updatePlayer, updateSurvival } from './player.js';
import { breakBlock, interact, place } from './actions.js';
import { updateFishing, fishView } from './fishing.js';
import { updateAmbient } from './ambient.js';
import { tickWool } from './wool.js';
import { tickVaults, bossInView } from './vault.js';
import { tickSwitches } from './switches.js';
import { tickBees } from './bees.js';
import { tickGoals } from './goals.js';
import { openMap, updateMap, drawMap, drawHeldMap, noteVaults } from './mapview.js';
import { nearestStructure } from './structures.js';
import { tickWeather, updateWeatherFx, weatherView, wetness, newWeather, cycleWeather, setWeather } from './weather.js';
import { updateArrows, arrowsView } from './combat.js';
import { tickGrowers, plantGrower, logGone, throwEgg, updateEggs, updateLoose, growTree, tickSoil, dropLoose, stow, trample, soilWet, moisten, GRASS_TIME } from './farm.js';
import { EAT_TIME } from './actions.js';
import { feedAnimal, hearts, mount, dismount, rideTick, placeBoat, mobHooks, updateSpits } from './creatures.js';
import { MODES, modeOf, setMode, chosenMode, peacefulIn, clearMonsters, drawTitle, titleInput, homePage, homeState, savedWorlds, takePendingHost, setReseed, titlePage } from './title.js';
import { KEYS as DESKTOP_KEYS, desktopKeys, escapeKey, wantsMouse } from './desktop.js';   // keyboard and mouse on a computer
import { quietDrops, DEFAULT_OPTS } from './state.js';
import { syncQuality, effective, inEffect, graphicsMode, resolution } from './quality.js';
import { looksView } from './looks.js';

// What together.js gets to use.
const G = {
  get S() { return S; }, get world() { return world; }, get k() { return kk; }, get R() { return R; },
  stow: (id, n, dmg, o) => stow(id, n, dmg || 0, o), toast: (t, c) => toast(t, c),
  dropLoose: (id, x, y, z, n, o) => dropLoose(id, x, y, z, n, o),
  hurtPlayer: (dmg, from, o) => hurtPlayer(dmg, from, kk, o),
  copyOf: (id) => copyOf(id), enterShared: (w, m, copy, who, o) => enterShared(w, m, copy, who, o), applyMerge: (m) => applyMerge(m),
  markChest: (key) => markChest(key), listWorld: () => listWorld(),
  worlds: () => worldList(), switchWorld: (id) => switchWorld(id), deleteWorld: (id) => deleteWorld(id),
  playerState: () => playerState(), applyMode: (m) => applyMode(m),
  closeMenu: () => closeScreen(S),
  toTitle: () => { closeScreen(S); kk.newGameMode = null; game.init(kk); homePage('single'); },   // the world stays on the phone
  mobHooks: () => mobHooks(kk),
  plantGrower: (x, y, z) => plantGrower(x, y, z), hearts: (m) => hearts(m), logGone: (x, y, z) => logGone(x, y, z),
  set quietDrops(v) { setQuietDrops(v); },
};

// Hooks the screens use, set on every new S.
export function wire() {
  S.setMode = setMode;
  S.isGuest = () => !!T?.guest;
  S.togetherRows = () => T.rows();
  S.togetherHelp = () => T.help();
  S.playingTogether = () => !!T?.s || !!S.online;    // (an online world: the tab says how to play it online)
  S.toTitle = () => { if (T?.s) T.end('Left'); G.toTitle(); };
}


// Rendered frames per second (draw() runs once per frame the browser paints), averaged over
// half a second, plus the slowest frame in that window.
const fpsMeter = { last: 0, n: 0, t0: 0, worst: 0 };
function countFrame() {
  const now = performance.now(), m = fpsMeter;
  if (now - m.last > 1000) { m.n = 0; m.t0 = 0; m.worst = 0; }   // back from the pause menu
  else m.worst = Math.max(m.worst, now - m.last);
  m.last = now; m.n++;
  if (!m.t0) m.t0 = now;
  else if (now - m.t0 >= 500) {
    S.fps = { fps: m.n * 1000 / (now - m.t0), worst: m.worst };
    m.n = 0; m.t0 = now; m.worst = 0;
  }
}


// ---------------------------------------------------------------- the game
// Fast forward (Options): the host runs the world this many times a frame. Not saved.
const fastBy = () => (T?.guest ? 1 : S.fast || 1);
let shownNotice = null, playingNow = null;
let spawnT = 0, titleSpin = 0, lastOpts = '', lastE = null, openChest = null;

function sunDir(t) {
  const a = t * Math.PI * 2;
  const v = [Math.cos(a), Math.sin(a), 0.3];
  const l = Math.hypot(...v);
  return { x: v[0] / l, y: v[1] / l, z: v[2] / l };
}

// Every frame: the player's options, capped by the graphics level in use (quality.js), put into effect when they
// or the level change. The player's own options are what's saved.
function applyOpts(k) {
  syncQuality(k, S, () => { S.optsChanged = true; });
  const key = `${JSON.stringify(S.opts)}|${k.quality?.level ?? 0}|${!!k.desktop}|${graphicsMode(k, S.opts)}|${resolution(k, S.opts)}`;
  if (key === lastOpts) return;
  const prev = lastOpts ? lastE : null, E = lastE = effective(k, S.opts);
  lastOpts = key;
  (k.deviceStore || k.store).set('opts', S.opts);       // options are per device (graphics)
  if (R && (!prev || prev.shadows !== E.shadows)) R.setShadows(E.shadows);
  if (R && (!prev || prev.shaders !== E.shaders)) R.setRich(E.shaders);
  if (R && (!prev || prev.textures !== E.textures)) R.setTextures(E.textures);   // painted the first time it's picked
  if (world) world.radius = viewRadius(E);
  // the 3D view's sharpness: the graphics level's, or on a computer Options → Resolution fixed by the player
  const res = resolution(k, S.opts);
  const scale = k.desktop && typeof res === 'number' ? res : E.scale;
  if (k.renderScale !== undefined && k.renderScale !== scale) k.renderScale = scale;
}

function reset(k, seed) {
  setKk(k);
  stopWorld();
  if (k.three && !R) {
    setR(new Renderer(k.three, { shadows: ((k.deviceStore || k.store).get('opts', {}) || {}).shadows !== false }));
    k.three.render = () => R.render();
  }
  if (!T) setT(createTogether(G));
  setS(newState(seed));
  wire();
  const stored = (k.deviceStore || k.store).get('opts', {}) || {};
  // options from before v2 lose Invert look, and from before v3 Auto jump: both go back to
  // their defaults (off, on) unless you change them yourself
  if (!(stored.v >= 2)) delete stored.invert;
  if (!(stored.v >= 3)) delete stored.autoJump;
  // v4: Show position and Show FPS became one Debug info option, off
  delete stored.coords; delete stored.fps;
  // v5: goals are off unless you turn them on (Options → Goals); Graphics and Resolution are the kit's now, kept
  // per device (brought over once)
  if (!(stored.v >= 5)) { delete stored.goalHints; k.graphics?.adopt?.({ mode: stored.graphics, resolution: stored.render }); }
  stored.v = 5;
  S.opts = { ...DEFAULT_OPTS, ...stored };
  lastOpts = '';
  startWorld(k);
  const P = S.player;
  [P.x, P.y, P.z] = S.spawn;
}

export const game = {
  title: 'Cragmoor',
  chat: true,                    // online: the kit's chat over the game
  onShare() { if (!T.s && S.phase === 'play') T.goOnline(); },    // Share world: online, so a friend can come in now
  pad: 'fps',
  padLabels: { a: 'JUMP', b: 'MINE', x: 'USE', y: 'BAG', l: '◀ ITEM', r: 'ITEM ▶' },
  renderer: 'three',
  mouseLook: true,
  keys: DESKTOP_KEYS,           // a computer's keys and mouse (desktop.js); Controls in the pause menu changes them
  wideView: true,               // on a computer the world fills the window round the 320 x 225 HUD
  escape: () => escapeKey(),    // Esc closes the bag, a chest, the map... before the pause menu
  music: true,                  // k.music, chosen by ambient.js
  resumePlaying: true,          // no pause menu: opening the app shows the main menu (load, how.opening), switching back keeps playing
  inMenu: () => S?.phase === 'title',   // on the main menu the kit never pauses by itself: coming back finds that menu
  // Cragmoor's look for its menus and notices (the kit's menu theme, kit/frame.js): earth, stone and grass,
  // square corners and a blocky face, like the world itself.
  menuTheme: {
    font: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace', text: '#f3ead8', title: '#f6d38a', muted: '#c4b496',
    panel: '#2a2118f2', panelLine: '#6b5336', panelBorder: '3px', panelRadius: '.2em', shadow: '0 .35em 0 #000a',
    item: '#40321f', itemLine: '#6b5336', itemRadius: '.15em', borderWidth: '3px', selected: '#57432a', selectedLine: '#f6d38a', selectedGlow: '#f6d38a33',
    main: '#456b2b', mainLine: '#7fa84a', mainSelected: '#54802f', danger: '#4a2218', dangerLine: '#8a3a28', dangerText: '#ffb49a', dangerSelected: '#5c2a1e',
    value: '#bfe08a', close: '#4a2218', closeLine: '#8a3a28', closeText: '#ffb49a', field: '#1d160e', fieldLine: '#6b5336', fieldRadius: '.2em', accent: '#5f8f35',
    more: '#4c3b25', moreLine: '#6b5336', backdrop: '#0d0a06c0', blur: 'blur(3px)', clear: 'linear-gradient(#0d0a0640, #0d0a06a0)',
    notice: '#2a2118f2', noticeRadius: '.2em', noticeShadow: '0 .25em 0 #000a',
  },
  background: '#0b0f18',
  // Saves that survive updates: formats.js holds the version and every conversion (see AGENTS.md → Saves)
  saveVersion: F.save,
  saveMigrations: F.saveSteps,
  dataVersions: { 'world.meta': F.save, 'world.format': F.world },   // listed in Copy report (kit/versions.js)

  graphics: { resolution: true }, // the kit's Graphics choice (and Resolution on a computer), per device: quality.js
  init(k) {
    T?.end();
    if (S) stashWorld();             // the world you were in stays on the phone (Together → worlds)
    reset(k, Math.floor(Math.random() * 2 ** 31));
    setMode(k.newGameMode || chosenMode() || 'survival');   // (your own mode, if you've picked one)
    homePage(k.newGameMode ? 'create' : 'main');   // (a mode asked for: straight to Create New World)
    setReseed((seed) => reset(k, seed));
    checkWorlds();                   // worlds from a newer Cragmoor are marked kept safe on the list
  },

  update(dt, k) {
    if (!world) return;
    applyOpts(k);
    if (!S.joining && S.ui?.screen === 'joinspot') closeScreen(S);    // the where-to-start step of a join that has ended
    T.update(dt);
    if (!world) return;
    const P = S.player;
    // a world that can't be opened yet (it needs a conversion): kept as it is, back to the title
    if (world.failed) { parkWorld(world.failed); return; }
    world.writeEvery = kk.autosaveSecs;   // the kit's save interval (shorter in tests)
    world.update(P.x, P.z, dt);
    if (S.notice && (S.notice.t -= dt) <= 0) S.notice = null;
    // played a while since it opened: a world converted from an older format drops its old copies
    if (S.phase === 'play' && !P.frozen && !S.confirmed && (S.playT = (S.playT || 0) + dt) > 30) { S.confirmed = true; world.confirm(); }
    updateAmbient(dt, k);
    if (S.itemName) S.itemName.t -= dt;
    // a start press on the title is kept even while the ground is still loading
    const ptr = k.input.pointer();
    const tapped = ptr.released;
    if (S.phase === 'title') {
      // the main menu (title.js): worlds on this phone, a new one, multiplayer; Options or Guide over it
      if (S.ui) updateScreen(S, k, dt);
      else if (titleInput(k) === 'start') S.startQueued = true;
    }
    // the world being played, for the kit (the pause menu's Share world, friends seeing where you are)
    const now = S.phase === 'play' ? `${S.worldId}\n${S.name}` : '';
    if (now !== playingNow) { playingNow = now; k.worlds?.playing?.(S.phase === 'play' ? S.worldId : null, { name: S.name }); }
    // a world that couldn't be opened, said on the menu: the kit's notice
    if (S.notice && S.notice !== shownNotice) { shownNotice = S.notice; k.notice?.(S.notice.text, { tone: 'warn', ms: (S.notice.t || 8) * 1000 }); }
    k.mouseLook = !wantsMouse();   // (a computer: the mouse is free on the menus and our screens)

    // Wait for the ground under the player before letting physics run.
    const c = world.chunkAt(P.x, P.z);
    const ready = c && c.blocks && (!R || c.light);
    if (P.frozen) {
      if (ready) {
        // stand on the first free spot at or above where we are
        let y = Math.max(1, Math.floor(P.y));
        while (y < HEIGHT - 2 && (world.isSolid(P.x, y, P.z) || world.isSolid(P.x, y + 1, P.z))) y++;
        // and never arrive over a drop that hurts (a new world's spawn can sit over a hole carved after it
        // was picked): down through open air to whatever is below
        let g = y;
        while (g > 1 && world.get(P.x, g - 1, P.z) === 0) g--;
        if (y - g > 3) y = g;
        P.y = y;
        P.frozen = false;
      } else return;
    }

    if (S.phase === 'title') {
      titleSpin += dt * 0.08;
      P.yaw = titleSpin; P.pitch = -0.12;
      S.time = (S.time + dt / DAY * 0.5) % 1;
      if (S.startQueued) {
        S.startQueued = false;
        S.phase = 'play';
        P.yaw = openYaw(P);
        k.sound.play('start');
        if (S.creative) toast('Creative: Y → Items for anything · double-tap A to fly');
        else { give(I.apple, 3); toast('Punch a tree for wood (hold B)'); }
      }
      return;
    }
    if (S.phase === 'play') { const how = takePendingHost(); if (how) T.goOnline().then((ok) => { if (ok && how !== 'online') T.share(); }); }   // Multiplayer → Host: go online and show its code
    if (S.phase === 'dead') {
      S.deadT += dt;
      if (S.deadT > 1 && (k.input.pressed('a') || k.input.pressed('zl') || k.input.pressed('zr') || tapped)) { respawn(); return; }
      if (!T.active || T.guest) return;                  // (the host fell: the world goes on for the others)
    }
    const alive = S.phase === 'play';

    // time of day (fast forward runs the whole world several times a frame)
    if (S.sleepT) {
      S.sleepT += dt;
      if (S.sleepT > 1.6) { S.time = 0.02; S.day++; S.sleepT = 0; toast('Good morning'); if (T.host) T.morning(); S.mobs = S.mobs.filter((m) => !MOBS[m.type].hostile); }
    } else {
      const before = S.time;
      if (!(S.creative && S.timeLock)) S.time = (S.time + dt * fastBy() / DAY) % 1;
      if (S.time < before) S.day++;
    }
    const sd = sunDir(S.time);
    S.daylight = Math.max(0, Math.min(1, (sd.y + 0.12) / 0.32));

    // a chest you closed with something moved: a change to share with the other copies
    if (openChest && S.ui?.chest !== openChest) { if (JSON.stringify(openChest.slots) !== openChest.orig) markChest(openChest.key); openChest = null; }
    if (S.ui?.chest?.key) openChest = S.ui.chest;
    if (!alive) { /* waiting to wake up */ } else if (S.mapView && !S.ui) {
      updateMap(k, dt);
      P.vx *= 0.8; P.vz *= 0.8; P.vy -= GRAVITY * dt; P.vy = Math.max(P.vy, -50);
      step(world, P, dt);
    } else if (S.ui) {
      if (S.ui.screen === 'craft' || S.ui.screen === 'bag') { S.stationT = (S.stationT || 0) - dt; if (S.stationT <= 0) { S.stationT = 0.5; S.stations = nearStations(P); } }
      updateScreen(S, k, dt);
      if (S.optsChanged) { S.optsChanged = false; applyOpts(k); }
      // the world keeps going while the bag is open
      P.vx *= 0.8; P.vz *= 0.8; P.vy -= GRAVITY * dt; P.vy = Math.max(P.vy, -50);
      step(world, P, dt);
    } else { if (k.desktop) desktopKeys(k); if (!S.ui && !S.mapView) updatePlayer(dt, k); }   // (a computer's own keys: desktop.js)
    if (alive) {
      updateSurvival(dt, k);
      for (let i = fastBy(); i > 0; i--) updateFishing(dt, k);
      updateArrows(dt, k);
    }
    updateWeatherFx(dt, k);
    P.held = heldSlot()?.id ?? -1;      // animals follow the food they eat
    // a guest's creatures, spit and plants belong to the host (together.js brings them)
    if (!T.guest) for (let i = fastBy(); i > 0; i--) {
      updateMobs(S, world, dt, mobHooks(k));
      updateSpits(dt, k);
      updateEggs(dt);
      updateLoose(dt, k);
      tickWool(dt);
      tickWeather(dt);
      tickVaults(dt);
      tickSwitches(dt, k);
      tickBees(dt);
      noteVaults(dt);
      tickGrowers(dt * (1 + wetness() * 0.6));        // rain helps the crops along
      tickSoil(dt);                                    // grass creeping back over bare dirt
      if (everyonePeaceful(S) && S.mobs.some((m) => MOBS[m.type].hostile)) clearMonsters();   // (only when nobody playing is Survival)
      spawnT -= dt;
      if (spawnT <= 0) { spawnT = 1; trySpawn(S, world, T.spawnAround()); }
      if (P.riding) rideTick(0, k);        // stay on your mount between the extra steps
    }
    S.biome = BIOMES[column(S.seed, Math.floor(P.x), Math.floor(P.z)).biome];
    S.boss = bossInView();
    tickGoals(dt);
    if (S.opts.debug) {
      const lv = world.light(Math.floor(P.x), Math.floor(P.y + 1.5), Math.floor(P.z));
      S.debugInfo = `Light: sky ${lv.sky}, block ${lv.blk}  ${world.chunks.size} chunks  ${S.mobs.length} mobs${T.active ? `  ${T.s.count} players` : ''}`;
    }
  },

  draw(ctx, k) {
    if (!S) return;
    countFrame();
    const P = S.player;
    const r = R;
    if (r && world) {
      const held = heldSlot();
      const hid = held ? held.id : -1;
      const sd = sunDir(S.time);
      const eyeY = P.y + EYE + (P.onGround ? Math.sin(P.bob) * 0.04 : 0) - (P.sneaking ? 0.18 : 0);
      r.frame({
        dt: 1 / 60, player: P, eye: { x: P.x, y: eyeY, z: P.z }, yaw: P.yaw, pitch: P.pitch,
        time: S.time, daylight: S.daylight, sunDir: sd, mobs: T.active ? [...S.mobs, ...T.figures()] : S.mobs, spits: S.spits,
        bits: [...S.loose.map((l) => ({ id: l.id, item: l.item, x: l.x, y: l.y + 0.05 + Math.sin(kk.time * 2.4 + l.id * 9) * 0.07, z: l.z, spin: kk.time * 1.6 + l.id * 9 })), ...S.eggs.map((e) => ({ id: e.id, item: I.egg, egg: true, x: e.x, y: e.y - 0.15, z: e.z, spin: e.life * 9 }))],
        target: S.phase === 'play' && !S.ui ? S.target : null, crack: P.mine?.progress || 0,
        hand: S.phase === 'play' ? hid : -2, handTorch: hid === B.torch || hid === B.lantern || hid === B.glowgel || hid === I.glowgill,
        fish: fishView(), arrows: arrowsView(), ...weatherView(), ...looksView(),
        underwater: world.get(P.x, P.y + EYE, P.z) === B.water,
        view: k.view, viewDist: viewDistance(inEffect(S.opts)), bob: P.bob, fov: P.sprinting ? 78 : 70, eating: P.eating ? P.eating.t / EAT_TIME : 0,
      }, world);
      r.hand.visible = S.phase === 'play' && !S.hideHud;
    }
    const icons = r ? r.icons : null;

    if (S.phase === 'title') { drawTitle(ctx, k, !!S.ui); if (S.ui) k.ui.fitMenu(ctx, () => drawScreen(ctx, S, icons)); return; }
    if (P.frozen) { ctx.fillStyle = '#0b0f18'; ctx.fillRect(-320, -225, 960, 675); text(ctx, 'Exploring the world…', 160, 132, { size: 10, align: 'center' }); return; }
    // underwater tint and hurt flash
    if (world && world.get(P.x, P.y + EYE, P.z) === B.water) { ctx.fillStyle = '#0a3a7a55'; ctx.fillRect(-320, -225, 960, 675); }
    if (P.hurtT > 0.3) { ctx.fillStyle = `rgba(200,20,30,${(P.hurtT - 0.3) * 1.2})`; ctx.fillRect(-320, -225, 960, 675); }
    if (S.phase === 'dead') {
      ctx.fillStyle = 'rgba(80,0,10,0.55)'; ctx.fillRect(-320, -225, 960, 675);
      text(ctx, 'You were overcome', 160, 112, { size: 18, align: 'center', color: '#ffd0d0' });
      const keep = S.creative || S.peaceful;
      text(ctx, `You’ll wake ${S.bed ? 'at your bedroll' : 'where you began'}${keep ? ', with all your things.' : '.'}`, 160, 136, { size: 8, align: 'center', color: '#e6c6c6' });
      if (!keep) text(ctx, 'Your things are where you fell: go back for them.', 160, 147, { size: 8, align: 'center', color: '#e6c6c6' });
      if (S.deadT > 1 && Math.floor(k.time * 2) % 2 === 0) text(ctx, 'PRESS A OR TAP', 160, 164, { size: 9, align: 'center' });
      return;
    }
    if (S.ui) k.ui.fitMenu(ctx, () => drawScreen(ctx, S, icons));   // beside the outer screen's status bar
    else if (S.mapView) k.ui.fitMenu(ctx, () => drawMap(ctx));
    else if (!S.hideHud) { drawHUD(ctx, S, icons, k); drawHeldMap(ctx, k, 1 / 60); }   // (F1 on a computer hides it)
    if (S.sleepT) { ctx.fillStyle = `rgba(0,0,0,${Math.min(1, S.sleepT)})`; ctx.fillRect(-320, -225, 960, 675); }
  },

  save() {
    if (!S || S.phase === 'title' || !world) return null;
    world.flush(kk?.saveReason === 'auto');   // timed save: chunks trickle out over the next frames
    listWorld();
    const P = S.player;
    const d = {
      name: S.name, shared: !!S.shared, online: S.online || null, chestChanged: S.chestChanged || {},
      seed: S.seed, worldId: S.worldId, time: S.time, day: S.day, spawn: S.spawn, bed: S.bed || null,
      chests: S.chests, growers: S.growers, stats: S.stats, guests: S.guests || {},
      animals: packAnimals(S.mobs), loose: S.loose.map((l) => [l.item, l.n, Math.round(l.x * 100) / 100, Math.round(l.y * 100) / 100, Math.round(l.z * 100) / 100, Math.round(l.age), l.dmg || 0, l.keep ? 1 : 0]),
      sprout: Object.keys(S.sprout || {}).slice(0, 5000),
      player: { x: P.x, y: P.y, z: P.z, yaw: P.yaw, pitch: P.pitch, hp: P.hp, food: P.food, exhaust: P.exhaust, air: P.air, inv: savedBag(S), armor: P.armor, hand: P.hand },
      goals: S.goals || {}, seen: S.seen || {}, placedKinds: S.placedKinds || {},
      weather: S.weather, vaults: S.vaults, seenVaults: S.seenVaults || [], dead: S.phase === 'dead', creative: S.creative, peaceful: S.worldPeaceful, timeLock: S.timeLock, flying: !!P.flying,
      savedAt: Date.now(), sv: F.save,
    };
    // a copy with the world's other data too, once it has opened: if the kit's copy ever can't be
    // loaded, the world is still on the phone (Worlds list) for a later update to open
    if (world.ready && !world.failed && !P.frozen) worldSave.set(S.worldId, d).catch?.(() => {});
    return d;
  },

  load(d, k, how) {
    if (!d || typeof d.seed !== 'number' || !d.player || !Array.isArray(d.player.inv)) throw new Error('bad save');
    stopWorld();
    const opts = S.opts;
    if (!T) setT(createTogether(G));
    setS(newState(d.seed));
    wire();
    S.opts = opts;
    Object.assign(S, { name: d.name || worldName(d.seed), shared: !!d.shared, online: typeof d.online === 'string' ? d.online : null, chestChanged: d.chestChanged || {}, worldId: d.worldId, time: d.time, day: d.day, spawn: d.spawn, bed: d.bed, chests: d.chests || {}, growers: d.growers || {}, stats: d.stats || S.stats, guests: d.guests || {} });
    Object.assign(S.player, d.player, { frozen: true, vx: 0, vy: 0, vz: 0, flying: !!d.flying && !!d.creative });
    S.creative = !!d.creative; S.worldPeaceful = !!d.peaceful; S.peaceful = !S.creative && peacefulIn(d.peaceful); S.timeLock = !!d.timeLock;   // (your own Survival or Peaceful beats the world's)
    S.goals = d.goals && typeof d.goals === 'object' ? { ...d.goals } : {};
    S.seen = d.seen && typeof d.seen === 'object' ? { ...d.seen } : {};
    S.placedKinds = d.placedKinds && typeof d.placedKinds === 'object' ? { ...d.placedKinds } : {};
    S.seenVaults = Array.isArray(d.seenVaults) ? d.seenVaults.filter((v) => typeof v === 'string') : [];
    S.vaults = d.vaults && typeof d.vaults === 'object' ? { ...d.vaults } : {};
    S.weather = d.weather && typeof d.weather.kind === 'string' ? { kind: d.weather.kind, t: +d.weather.t || 300, amt: +d.weather.amt || 0 } : newWeather();
    S.mobs = unpackAnimals(d.animals);
    // Grow while away: crops, saplings and bushes count the time the game was closed (up to a day)
    if (S.opts.growAway && d.savedAt > 0) {
      const away = Math.min(86400, Math.max(0, (Date.now() - d.savedAt) / 1000));
      for (const key of Object.keys(S.growers)) S.growers[key] -= away;
    }
    S.loose = (Array.isArray(d.loose) ? d.loose : []).filter((l) => Array.isArray(l) && ITEMS[l[0]] && [l[2], l[3], l[4]].every(Number.isFinite)).map(([item, n, x, y, z, age, dmg, keep]) => ({ id: Math.random(), item, n: n || 1, x, y, z, age: age || 0, dmg: dmg || 0, keep: !!keep }));
    S.sprout = Object.fromEntries((Array.isArray(d.sprout) ? d.sprout : []).filter((k) => typeof k === 'string').map((k) => [k, 1]));
    S.phase = d.dead ? 'dead' : 'play'; S.player.dead = !!d.dead;
    S.deadT = 2;
    startWorld(k);
    // opening the app: the main menu first (Continue is on it), not straight into the world
    if (how?.opening) { G.toTitle(); homePage('main'); }
  },
};
export default game;

// For the tests (tools/tests/bots/cragmoor.mjs).
export const _debug = {
  get S() { return S; },
  get world() { return world; },
  get R() { return R; },
  get T() { return T; },
  reset, give, place, breakBlock, interact, hurtPlayer, respawn, spawnMob, findSpawn, growTree, feedAnimal, throwEgg, dropLoose, trample, soilWet, moisten, tickSoil, GRASS_TIME, EAT_TIME,
  mount, dismount, placeBoat, logGone, mobHooks: () => mobHooks(kk),
  stashWorld, switchWorld, deleteWorld, worldList, savedWorlds, checkWorlds, homePage, get home() { return homeState(); }, titlePage, cellsFor: () => cellsFor(S), toTitle: () => G.toTitle(), copyOf, worldSave, worldStore, F, openScreen, optionY: (label) => optionY(S, label), newGame: () => game.init(kk),
  cycleWeather, setWeather, weatherView, wetness, openMap, nearestStructure: (kind) => nearestStructure(S.seed, S.player.x, S.player.z, kind), tickVaults,
  builtHamlet: () => nearestStructure(S.seed, S.player.x, S.player.z, 'hamlet').find((h) => generateChunk(S.seed, h.cx, h.cz).blocks.includes(B.thatch)),
  looksView, optionRows: () => optionRows(S), openOptions: (inPlay = true) => openOptions(kk, { inPlay }), get kk() { return kk; },
  setTime: (t) => { S.time = t; S.daylight = Math.max(0, Math.min(1, (sunDir(t).y + 0.12) / 0.32)); },
};
