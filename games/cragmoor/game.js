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
import { ITEMS, B, I, HEIGHT, CHUNK, isLog, isLeaves } from './defs.js';
import { column, BIOMES, generateChunk, biomeName, landOf, setGen, genOf } from './gen.js';
import { KINDS as LAND_KINDS } from './land2.js';
import { newWorldGen } from './worldgen.js';
import { realmAt, CELL as REALM_CELL } from './gen/realms.js';
import { setTiers } from './sim/tiers.js';
import { MOBS, setFarTiers, trySpawn, spawnMob, packAnimals, unpackAnimals, everyonePeaceful, playerMode, damageMob } from './mobs.js';
import { drawHUD, drawScreen, updateScreen, closeScreen, openScreen, optionY, text, cellsFor } from './screens.js';
import { Renderer } from './render.js';
import { FarLand } from './farland.js';
import { createTogether } from './together.js';
import { DAY, dayLength, EYE, viewRadius, viewDistance, S, world, R, kk, T, setS, setR, setKk, setT, setQuietDrops, newState, give, toast, heldSlot } from './state.js';
import { findSpawn, startWorld, worldName, worldList, listWorld, stashWorld, switchWorld, deleteWorld, markChest, copyOf, applyMerge, enterShared, playerState, applyMode, stopWorld, parkWorld, vault, adoptWorlds } from './worlds.js';
import { F } from './formats.js';
import { SAVED, saveFields, loadFields, keepUnknown } from './saved.js';
import { openYaw, hurtPlayer, harmPlayer, respawn, nearStations, updatePlayer } from './player.js';
import { breakBlock, interact, place } from './actions.js';
import { fishView } from './fishing.js';
import { updateAmbient } from './ambient.js';
import { tickVaults, bossInView } from './vault.js';
import { tradeWith, offersOf, tradeRows, talk } from './villagers.js';
import { drawBanner, noteBiome, resetLands, found as foundPlace, LAND_GAP } from './places.js';
import { tickGoals } from './goals.js';
import { openMap, updateMap, drawMap, drawHeldMap } from './mapview.js';
import { nearestStructure } from './structures.js';
import { tickWeather, weatherView, wetness, cycleWeather, setWeather, seasonNow, climateHere, weatherHere, weatherName, showRainbow, settleWeatherView, windNow, localClimate } from './weather.js';
import * as wx from './weather/index.js';   // the weather's parts (weather/): their systems, and the bots' _debug.wx
import { tickSeasons, seasonView, cropSeason, seasonLabel, groundState, settleSeasonView } from './seasons.js';   // seasons: leaves, snow and ice (seasons.js)
import { arrowsView } from './combat.js';
import { drawBurning, fireDebug, fireSpreads, fireCount } from './fire.js';
import { drawWeather } from './weather/index.js';   // the weather on you, the barometer
import { plantGrower, logGone, throwEgg, growTree, tickSoil, dropLoose, trample, soilWet, moisten, GRASS_TIME } from './farm.js';
import { EAT_TIME } from './actions.js';
import { feedAnimal, hearts, mount, dismount, placeBoat, mobHooks } from './creatures.js';
import { registerWorldChat } from './chatmaker.js';
import { setMode, creativeAllowed, drawTitle, titleInput, homePage, homeState, savedWorlds, takePendingHost, setReseed, multiRows, landLabel, createFromRecipe, addRecipe, titlePage } from './title.js';
import { DEFAULT_OPTS } from './state.js';
import { openOnline, onlineRows, onlineHelp, joinFromLink } from './online.js';
import { tickDedicated } from './dedicated.js';
import { holdSeat, displayBits, setDisplay, guestDisplay } from './decor.js';
import { modelOf, slotName, addBlock, addItem } from './defs.js';
import { tickBook, cleanBook, noteFound, checkSets, setCount, foundCount } from './book.js';
import { tickBugs, bugsView, addBug, bugList, clearBugs, swingNet, bugInReach } from './bugs.js';
import { tickGeysers, resetGeysers, noteWonder, wondersNear, geyserPhase } from './geysers.js';
import { wonderAt } from './wonders.js';
import { tickShore, openBottle, rollShell, dugGround } from './beach.js';
import { useCase, donate, donateAll, identify, museumAt, casesOf, shownCount, tickMuseums, museumWay, museumRows } from './museum.js';
import { daily, shakeTree, rateHome, announceRating, greet, birthday, birthdayText, sellerOffers, sellerDay, tickTraveller, tickRating, decoratorRows } from './daily.js';
import { museumCases, bigSite } from './sites.js';
import { questRows, cleanQuests, makeQuest, finishQuest, questReady, questText } from './quests.js';
import { enchantRows, enchant, canEnchant, openEnchanting } from './enchant.js';
import { tickBrews, drinkBrew, springAt, fxLine } from './brews.js';
import { templeAt, templeSolved, templeDoor } from './switches.js';
import { storyRows, talkStory, storyMessages, storyNewWorld, storyDebug, storyEvent, ST, startKit, recipeIntro } from './story.js';
import * as recipes from './recipe.js';
import { tickSiege, siegeMessages, wakeAt, warBell, siegeDebug } from './siege.js';
import { tickAftermath, aftermathDebug } from './aftermath.js';
import { emberholdPlan, emberholdNear, EMBER } from './emberhold.js';
import { updateReader, drawReader } from './reader.js';
import { BOOKS, bookByN } from './books.js';
import { STORIES } from './stories/index.js';
import * as photo from './photo.js';
import * as pets from './pets.js';   // pets: names, collars, commands, digging (pets.js)
import * as share from './share.js';   // sharing worlds as files and codes (title.js's Share… and Import…)
import * as sched from './sched.js';
import { ecoOn, effOpts, setEco } from './eco.js';   // battery saver: this phone's side does less (eco.js)
import { sharePerfReport } from './perfreport.js';
import { noteFrameMs, renderScale as renderScaleFor } from './dynres.js';
import { beginFrame, runSystems, noteFrame, tier } from './sched.js';
import './systems.js';   // the game's systems, in order (last: every module they use is loaded by now)
import * as talkMod from './talk/index.js';   // villagers' talk: events, gossip, barks, conversations (talk/)
import { townsDebug } from './towns/index.js';   // living towns: villagers' days, repairs, growth, commissions (towns/)
import { KEYS as DESKTOP_KEYS, desktopKeys, escapeKey, wantsMouse } from './desktop.js';   // keyboard and mouse
import { photoMenu, updatePhoto, photoFrame, photoAfter, drawPhoto, updateAlbum, drawAlbum } from './photo.js';   // photo mode and the album
import * as edits from './edit/index.js';   // changing a world already made: the screen, the chat, playing together
import * as pastimes from './pastimes/index.js';   // travel, noticeboards, cooking and orchards, skills (pastimes/)
import * as community from './community/index.js';   // your own town, town projects, party roles, adding to the world (community/)
export * as dedicated from './dedicated.js';   // the server's headless host (server/world/cragmoor.mjs)
export * as recipes from './recipe.js';       // world recipes (recipe.js): the server makes worlds from them too

// Villagers' talk from the museum and the daily things (villagers.js doesn't import them).
Object.assign(talk, { greet, offers: (m) => sellerOffers(m.day ?? S.day), rows: (m) => [...storyRows(m), ...museumRows(m), ...decoratorRows(m), ...questRows(m)], note: birthdayText, enchant: enchantRows, story: talkStory,
  rebuilt: () => storyEvent({ type: 'rebuild' }), warBell });

// What together.js gets to use.
const G = {
  get S() { return S; }, get world() { return world; }, get k() { return kk; }, get R() { return R; },
  give: (id, n, dmg, ench) => give(id, n, dmg || 0, ench || null), toast: (t, c) => toast(t, c),
  dropLoose: (id, x, y, z, n, o) => dropLoose(id, x, y, z, n, o),
  hurtPlayer: (dmg, from, o) => hurtPlayer(dmg, from, kk, o),
  copyOf: (id) => copyOf(id), enterShared: (w, m, copy, from) => enterShared(w, m, copy, from), applyMerge: (m) => applyMerge(m),
  markChest: (key) => markChest(key), listWorld: () => listWorld(),
  worlds: () => worldList(), switchWorld: (id) => switchWorld(id), deleteWorld: (id) => deleteWorld(id),
  playerState: () => playerState(), applyMode: (m) => applyMode(m),
  closeMenu: () => closeScreen(S),
  toTitle: () => { closeScreen(S); kk.newGameMode = null; game.init(kk); homePage('single'); },   // the world stays on the phone
  openOnline: () => openOnline(), mobHooks: () => mobHooks(kk),
  plantGrower: (x, y, z) => plantGrower(x, y, z), hearts: (m) => hearts(m), logGone: (x, y, z) => logGone(x, y, z),
  guestDisplay: (d) => guestDisplay(d),
  set quietDrops(v) { setQuietDrops(v); },
};

// Hooks the screens use, set on every new S.
export function wire() {
  S.setMode = setMode;
  S.creativeAllowed = creativeAllowed;
  S.isGuest = () => !!T?.guest;
  S.wakeAt = wakeAt;                  // during the siege of Emberhold you wake at the camp (siege.js)
  S.isHosting = () => !!T?.host;
  S.togetherRows = () => T.rows();
  S.togetherHelp = () => T.help();
  S.playingTogether = () => !!T?.s;
  S.toTitle = () => { if (T?.s) T.end('Left'); G.toTitle(); };
  if (kk?.online) { S.onlineRows = onlineRows; S.onlineHelp = onlineHelp; S.openOnline = openOnline; }
}


// Rendered frames per second (draw() runs once per frame the browser paints), averaged over
// half a second, plus the slowest frame in that window.
const fpsMeter = { last: 0, n: 0, t0: 0, worst: 0 };
// The nearest open ground within a few blocks of a tree that someone arrived inside: free for two blocks,
// on something solid that isn't the tree or water, about as high as where they were.
function besideTree(x0, y0, z0, tree) {
  for (let r = 1; r <= 6; r++) {
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      const x = x0 + dx, z = z0 + dz;
      for (const dy of [0, 1, -1, 2, -2, 3, -3]) {
        const y = y0 + dy, below = world.get(x, y - 1, z);
        if (y > 1 && world.get(x, y, z) === 0 && world.get(x, y + 1, z) === 0 && world.isSolid(x, y - 1, z) && !tree(below) && below !== B.water) return [x, y, z];
      }
    }
  }
  return null;
}

function countFrame() {
  const now = performance.now(), m = fpsMeter;
  if (now - m.last > 1000) { m.n = 0; m.t0 = 0; m.worst = 0; }   // back from the pause menu
  else m.worst = Math.max(m.worst, now - m.last);
  if (now - m.last <= 1000) { noteFrame(now - m.last); if (S.phase === 'play' && !S.photo) noteFrameMs(now - m.last, now, kk?.desktop); }   // slow frames: a lower tier (sched.js), a little less sharpness (dynres.js)
  m.last = now; m.n++;
  if (!m.t0) m.t0 = now;
  else if (now - m.t0 >= 500) {
    S.fps = { fps: m.n * 1000 / (now - m.t0), worst: m.worst };
    m.n = 0; m.t0 = now; m.worst = 0;
  }
}

// What the stats overlay and the Performance report count (k.perf, a few times a second is plenty)
let countT = 0;
function countEntities(k) {
  if (!k.perf || (countT = (countT + 1) % 15)) return;
  k.perf.count('mobs', S.mobs.length);
  k.perf.count('chunks', world.chunks.size);
  k.perf.count('loose', S.loose.length);
  k.perf.count('fires', fireCount());
  const pool = world.backend;   // the world workers: busy of all, and jobs waiting for one
  if (pool?.workers) k.perf.count('workers', `${pool.workers.length - pool.free.length}/${pool.workers.length} busy, ${pool.queue.length} waiting`);
  k.perf.note('tier', tier());
  k.perf.publish(k.store);
}

// ---------------------------------------------------------------- the game
// Fast forward (Options): the host runs the world this many times a frame. Not saved.
const fastBy = () => (T?.guest ? 1 : S.fast || 1);
let titleSpin = 0, lastOpts = '', lastStored = '', openChest = null;

function sunDir(t) {
  const a = t * Math.PI * 2;
  const v = [Math.cos(a), Math.sin(a), 0.3];
  const l = Math.hypot(...v);
  return { x: v[0] / l, y: v[1] / l, z: v[2] / l };
}

function applyOpts(k) {
  // what this phone draws with: the player's options, with battery saver's caps over them (eco.js); the
  // player's own options are what's kept
  const o = effOpts(S.opts), key = JSON.stringify(o);
  if (key === lastOpts) return;
  const prev = lastOpts ? JSON.parse(lastOpts) : null;
  lastOpts = key;
  if (JSON.stringify(S.opts) !== lastStored) { lastStored = JSON.stringify(S.opts); k.store.set('opts', S.opts); }
  if (R && (!prev || prev.shadows !== o.shadows)) R.setShadows(o.shadows);
  if (R && (!prev || prev.shaders !== o.shaders)) R.setRich(o.shaders);
  if (R && (!prev || prev.textures !== o.textures)) R.setTextures(o.textures);   // painted the first time it's picked
  R?.farland?.setLevel(o.farLand ?? 2);
  if (world) world.radius = viewRadius(o);
}

function reset(k, seed, gen = null) {   // gen: a new world's land settings (worldgen.js; default: the defaults)
  setKk(k);
  stopWorld();
  resetLands();
  if (k.three && !R) {
    setR(new Renderer(k.three, { shadows: (k.store.get('opts', {}) || {}).shadows !== false }));
    k.three.render = () => { R.render(); photoAfter(); };   // (the shutter keeps the frame just drawn)
    R.farland = new FarLand(R);
  }
  if (!T) { setT(createTogether(G)); storyMessages(T); siegeMessages(T); pets.petMessages(T); edits.editMessages(T); }
  setS(newState(seed));
  wire();
  const stored = k.store.get('opts', {}) || {};
  // options from before v2 lose Invert look, and from before v3 Auto jump: both go back to
  // their defaults (off, on) unless you change them yourself
  if (!(stored.v >= 2)) delete stored.invert;
  if (!(stored.v >= 3)) delete stored.autoJump;
  // v4: Show position and Show FPS became one Debug info option, off
  delete stored.coords; delete stored.fps;
  // v5: Resolution on a computer gained Auto (dynres.js), the new default: 100% was the old default
  if (!(stored.v >= 5) && (stored.render == null || stored.render === 1)) stored.render = 'auto';
  stored.v = 5;
  S.opts = { ...DEFAULT_OPTS, ...stored };
  lastOpts = ''; lastStored = '';
  S.gen = gen || newWorldGen();          // (the default recipe's land: recipe.js)
  startWorld(k);
  const P = S.player;
  [P.x, P.y, P.z] = S.spawn;
  if (k.online) adoptWorlds();         // worlds that came back from the cloud
}

export const game = {
  title: 'Cragmoor',
  pad: 'fps',
  padLabels: { a: 'JUMP', b: 'MINE', x: 'USE', y: 'BAG', l: '◀ ITEM', r: 'ITEM ▶' },
  renderer: 'three',
  mouseLook: true,
  keys: DESKTOP_KEYS,           // a computer's keys and mouse (desktop.js); Controls in the pause menu changes them
  wideView: true,               // on a computer the world fills the window round the 320 x 225 HUD
  escape: () => escapeKey(),    // Esc closes the bag, a book, the map... before the pause menu
  music: true,                  // k.music, chosen by ambient.js
  resumePlaying: true,          // no pause menu: opening the app shows the main menu (load, how.opening), switching back keeps playing
  inMenu: () => S?.phase === 'title',   // on the main menu the kit never pauses by itself: coming back finds that menu
  background: '#0b0f18',
  // Saves that survive updates: formats.js holds the version and every conversion (see AGENTS.md → Saves)
  saveVersion: F.save,
  saveMigrations: F.saveSteps,

  // menu → New game asks Survival or Creative; the title screen can still switch it
  newGameModes: [['Survival', 'survival'], ['Peaceful', 'peaceful'], ['Creative', 'creative']],
  menuItems: () => [...photoMenu(), ...edits.editMenu(), ...community.communityMenu(), ...pastimes.pastimesMenu(), ...(S?.phase === 'play' ? [['Performance report', () => sharePerfReport()]] : [])],   // pause menu: Photo mode, Photo album (photo.js), the Performance report (perfreport.js)
  init(k) {
    T?.end();
    if (S) stashWorld();             // the world you were in stays on the phone (Together → worlds)
    reset(k, Math.floor(Math.random() * 2 ** 31));
    setMode(k.newGameMode || 'survival');
    homePage(k.newGameMode ? 'create' : 'main');   // menu → New game: straight to Create a new world
    setReseed((seed, gen) => reset(k, seed, gen));
    registerWorldChat();             // the helper chat's Make a world tab, on the title (chatmaker.js)
    edits.registerChangeChat();      // and its Change world tab (edit/chat.js)
    community.registerAddChat();     // and its Add to world tab, in play (community/addchat.js)
  },

  update(dt, k) {
    if (!world) return;
    beginFrame();                    // the frame's main-thread budget starts now (sched.js)
    applyOpts(k);
    T.update(dt);
    if (!world) return;
    const P = S.player;
    // a world that can't be opened yet (it needs a conversion): kept as it is, back to the title
    if (world.failed) { parkWorld(world.failed); return; }
    world.writeEvery = kk.autosaveSecs;   // the kit's save interval (shorter in tests)
    if (k.chat) k.chat.menus = S.phase === 'title';   // the chat's size is kept apart for the menus
    world.update(P.x, P.z, dt);
    if (S.notice && (S.notice.t -= dt) <= 0) S.notice = null;
    // played a while since it opened: a world converted from an older format drops its old copies
    if (S.phase === 'play' && !P.frozen && !S.confirmed && (S.playT = (S.playT || 0) + dt) > 30) { S.confirmed = true; world.confirm(); }
    updateAmbient(dt, k);
    if (S.toast) S.toast.t -= dt;
    // a start press on the title is kept even while the ground is still loading
    const ptr = k.input.pointer();
    const tapped = ptr.released;
    if (S.phase === 'title') {
      // pick a world (new, or one on this phone) and the new one's mode; anything else starts
      if (!S.linkChecked) { S.linkChecked = true; joinFromLink(); }   // opened from a server's link
      if (S.ui) updateScreen(S, k, dt);       // Online servers, over the title
      else {
        const go = titleInput(k);
        if (go === 'start') S.startQueued = true;
        else if (go === 'online') openOnline();
        else if (go) { switchWorld(go); return; }
      }
    }
    k.mouseLook = !wantsMouse();   // (a computer: the mouse is free on the menus and our screens)
    // the 3D view's sharpness: the player's Resolution, or Auto (phones always): lower while frames are slow (dynres.js)
    if (k.renderScale !== undefined) { const rs = renderScaleFor(k.desktop ? S.opts.render : 'auto'); if (k.renderScale !== rs) k.renderScale = rs; }

    // A new world on its way (title.js shows it): how much of the ground round the start is made and lit
    if (S.phase === 'title' && S.startQueued) {
      const cx = Math.floor(P.x / CHUNK), cz = Math.floor(P.z / CHUNK);
      let n = 0, m = 0;
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { n += 2; const ch = world.chunks.get(`${cx + a},${cz + b}`); if (ch?.blocks) m++; if (ch?.blocks && (!R || ch.light)) m++; }
      S.making = { p: Math.max(S.making?.p || 0, m / n) };
    } else if (S.making) S.making = null;
    // Wait for the ground under the player before letting physics run.
    const c = world.chunkAt(P.x, P.z);
    const ready = c && c.blocks && (!R || c.light);
    if (P.frozen) {
      if (ready) {
        // stand on the first free spot at or above where we are
        let y = Math.max(1, Math.floor(P.y));
        while (y < HEIGHT - 2 && (world.isSolid(P.x, y, P.z) || world.isSolid(P.x, y + 1, P.z))) y++;
        // not up a tree, though (a spawn or a guest's arrival inside a trunk or a crown): the ground beside it
        const y0 = Math.max(1, Math.floor(P.y)), tree = (id) => isLog(id) || isLeaves(id);
        if (y - y0 > 1 && (tree(world.get(P.x, y0, P.z)) || tree(world.get(P.x, y0 + 1, P.z)))) {
          const at = besideTree(Math.floor(P.x), y0, Math.floor(P.z), tree);
          if (at) { P.x = at[0] + 0.5; P.z = at[2] + 0.5; y = at[1]; }
        }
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
        else { startKit(); toast('Punch a tree for wood (hold B)'); }
        storyNewWorld();             // a story's first letter in your pocket (story.js)
        recipeIntro();               // the recipe's words for a new world (recipe.js world.intro)
      }
      return;
    }
    if (S.phase === 'play' && takePendingHost()) T.invite();   // Multiplayer → Host a world: show its code
    if (S.phase === 'dead') {
      S.deadT += dt;
      if (S.deadT > 1 && (k.input.pressed('a') || k.input.pressed('zl') || k.input.pressed('zr') || tapped)) respawn();
      return;
    }

    // time of day (fast forward runs the whole world several times a frame)
    if (S.sleepT) {
      S.sleepT += dt;
      if (S.sleepT > 1.6) { S.time = 0.02; S.day++; S.sleepT = 0; toast('Good morning'); if (T.host) T.morning(); S.mobs = S.mobs.filter((m) => !MOBS[m.type].hostile); }
    } else {
      const before = S.time;
      if (!(S.creative && S.timeLock)) S.time = (S.time + dt * fastBy() / dayLength()) % 1;
      if (S.time < before) S.day++;
    }
    const sd = sunDir(S.time);
    S.daylight = Math.max(0, Math.min(1, (sd.y + 0.12) / 0.32));

    // a chest you closed with something moved: a change to share with the other copies
    if (openChest && S.ui?.chest !== openChest) { if (JSON.stringify(openChest.slots) !== openChest.orig) markChest(openChest.key); openChest = null; }
    if (S.ui?.chest?.key) openChest = S.ui.chest;
    if ((S.photo || S.album) && !S.ui) {
      if (S.album) updateAlbum(dt, k); else updatePhoto(dt, k);   // photo mode or the album (photo.js): you stand still
      P.vx *= 0.8; P.vz *= 0.8; P.vy -= GRAVITY * dt; P.vy = Math.max(P.vy, -50);
      if (!holdSeat()) step(world, P, dt);
    } else if (S.reader && !S.ui) {
      updateReader(k, dt);           // a book, the journal, a sign, someone talking (reader.js)
      P.vx *= 0.8; P.vz *= 0.8; P.vy -= GRAVITY * dt; P.vy = Math.max(P.vy, -50);
      if (!holdSeat()) step(world, P, dt);
    } else if (S.mapView && !S.ui) {
      updateMap(k, dt);
      P.vx *= 0.8; P.vz *= 0.8; P.vy -= GRAVITY * dt; P.vy = Math.max(P.vy, -50);
      if (!holdSeat()) step(world, P, dt);
    } else if (S.ui) {
      if (S.ui.screen === 'craft' || S.ui.screen === 'bag') { S.stationT = (S.stationT || 0) - dt; if (S.stationT <= 0) { S.stationT = 0.5; S.stations = nearStations(P); } }
      updateScreen(S, k, dt);
      if (S.optsChanged) { S.optsChanged = false; applyOpts(k); }
      // the world keeps going while the bag is open
      P.vx *= 0.8; P.vz *= 0.8; P.vy -= GRAVITY * dt; P.vy = Math.max(P.vy, -50);
      if (!holdSeat()) step(world, P, dt);
    } else if (T.dedicated) tickDedicated();     // an online server's host: no player of its own
    else { if (k.desktop) desktopKeys(k); if (!S.ui && !S.reader && !S.mapView) updatePlayer(dt, k); }
    // every phone's systems, then the host's world step per fast-forward step (systems.js, run and timed by sched.js)
    runSystems('frame', dt, k);
    P.held = heldSlot()?.id ?? -1;      // animals follow the food they eat
    // a guest's creatures, spit and plants belong to the host (together.js brings them)
    if (!T.guest) for (let i = fastBy(); i > 0; i--) runSystems('host', dt, k);
    countEntities(k);
    const here = column(S.seed, Math.floor(P.x), Math.floor(P.z));
    S.biome = BIOMES[here.biome];                    // the family (fishing, bugs... go by it)
    S.biomeName = biomeName(here);                   // land 2's own kinds (land2.js)
    S.biomeKind = here.kind;
    if (landOf(S.seed) >= 2) noteBiome(here.kind, S.biomeName, dt);
    S.boss = bossInView();
    tickGoals(dt);
    if (S.opts.debug) {
      const lv = world.light(Math.floor(P.x), Math.floor(P.y + 1.5), Math.floor(P.z));
      S.debugInfo = `Light: sky ${lv.sky}, block ${lv.blk}  ${world.chunks.size} chunks  ${S.mobs.length} mobs${T.active ? `  ${T.s.count} players` : ''}  ${weatherName()}, ${seasonLabel()} ${Math.round(localClimate()?.temp ?? 0)}°, wind ${windNow()[2].toFixed(1)}`;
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
      r.frame(photoFrame({
        dt: 1 / 60, player: P, eye: { x: P.x, y: eyeY, z: P.z }, yaw: P.yaw, pitch: P.pitch,
        time: S.time, daylight: S.daylight, sunDir: sd, mobs: T.active ? [...S.mobs, ...T.figures()] : S.mobs, spits: S.spits,
        bits: [...S.loose.map((l) => ({ id: l.id, item: modelOf(l.item, l.dmg), x: l.x, y: l.y + 0.05 + Math.sin(kk.time * 2.4 + l.id * 9) * 0.07, z: l.z, spin: kk.time * 1.6 + l.id * 9 })), ...S.eggs.map((e) => ({ id: e.id, item: e.item || I.egg, egg: true, x: e.x, y: e.y - 0.15, z: e.z, spin: e.life * 9 })), ...displayBits(1 / 60, kk.time)],
        target: S.phase === 'play' && !S.ui ? S.target : null, crack: P.mine?.progress || 0,
        hand: S.phase === 'play' ? (held ? modelOf(held.id, held.dmg) : -1) : -2, handTorch: hid === B.torch || hid === B.lantern || hid === B.glowgel || hid === I.glowgill,
        fish: fishView(), arrows: arrowsView(), bugs: bugsView(), ...weatherView(), ...seasonView(),
        underwater: world.get(P.x, P.y + EYE, P.z) === B.water,
        nightSight: (P.fx?.sight || 0) > 0,
        biomeFog: S.recipe?.theme?.fog && S.recipe.theme.haze > 0 ? [S.recipe.theme.fog, S.recipe.theme.haze] : landOf(S.seed) >= 2 ? LAND_KINDS[S.biomeKind]?.fog || null : null,   // (a recipe's own air: recipe.js theme)
        eco: ecoOn(), view: k.view, viewDist: viewDistance(effOpts(S.opts)), bob: P.bob, fov: P.sprinting ? 78 : 70, eating: P.eating ? P.eating.t / EAT_TIME : 0,
      }), world);
      r.hand.visible = S.phase === 'play' && !S.photo && !S.hideHud;
    }
    const icons = r ? r.icons : null;

    if (S.phase === 'title') { drawTitle(ctx, k, !!S.ui); if (S.ui) k.ui.fitMenu(ctx, () => drawScreen(ctx, S, icons)); return; }
    if (P.frozen) { ctx.fillStyle = '#0b0f18'; ctx.fillRect(-320, -225, 960, 675); text(ctx, 'Exploring the world…', 160, 132, { size: 10, align: 'center' }); return; }
    // underwater tint and hurt flash
    if (world && world.get(P.x, P.y + EYE, P.z) === B.water) { ctx.fillStyle = '#0a3a7a55'; ctx.fillRect(-320, -225, 960, 675); }
    drawBurning(ctx, k);
    drawWeather(ctx, text);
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
    if (S.album && !S.ui) k.ui.fitMenu(ctx, () => drawAlbum(ctx));
    else if (S.photo && !S.ui) drawPhoto(ctx);
    else if (S.ui) k.ui.fitMenu(ctx, () => drawScreen(ctx, S, icons));   // beside the outer screen's status bar
    else if (S.reader) k.ui.fitMenu(ctx, () => drawReader(ctx));
    else if (S.mapView) k.ui.fitMenu(ctx, () => drawMap(ctx));
    else if (!S.hideHud) { T.drawNames(ctx); pets.drawPetNames(ctx); talkMod.drawBarks(ctx); drawHUD(ctx, S, icons, k); drawHeldMap(ctx, k, 1 / 60); drawBanner(ctx); pastimes.drawPastimes(ctx); }   // (F1 on a computer hides it)
    if (S.sleepT) { ctx.fillStyle = `rgba(0,0,0,${Math.min(1, S.sleepT)})`; ctx.fillRect(-320, -225, 960, 675); }
  },

  save() {
    if (!S || S.phase === 'title' || !world) return null;
    world.flush(kk?.saveReason === 'auto');   // timed save: chunks trickle out over the next frames
    listWorld();
    const P = S.player;
    const d = {
      ...S.unknown,                  // what a newer Cragmoor saved that this one doesn't know: kept as it was
      name: S.name, shared: !!S.shared, chestChanged: S.chestChanged || {},
      seed: S.seed, worldId: S.worldId, time: S.time, day: S.day, spawn: S.spawn, bed: S.bed || null,
      chests: S.chests, growers: S.growers, stats: S.stats, guests: S.guests || {},
      animals: packAnimals(S.mobs), loose: S.loose.map((l) => [l.item, l.n, Math.round(l.x * 100) / 100, Math.round(l.y * 100) / 100, Math.round(l.z * 100) / 100, Math.round(l.age), l.dmg || 0, l.keep ? 1 : 0, l.ench || 0]),
      sprout: Object.keys(S.sprout || {}).slice(0, 5000),
      player: { ...S.unknownPlayer, x: P.x, y: P.y, z: P.z, yaw: P.yaw, pitch: P.pitch, hp: P.hp, food: P.food, exhaust: P.exhaust, air: P.air, inv: P.inv, armor: P.armor, hand: P.hand, fx: P.fx || {} },
      ...saveFields(S),              // every feature's own saved data (book, quests, weather, ...: saved.js)
      dead: S.phase === 'dead', creative: S.creative, peaceful: S.peaceful, timeLock: S.timeLock, flying: !!P.flying,
      savedAt: Date.now(), sv: F.save,
    };
    // a copy with the world's other data too, once it has opened: if the kit's copy ever can't be
    // loaded, the world is still on the phone (Worlds list) for a later update to open
    if (world.ready && !world.failed && !P.frozen) vault.set(`save:${S.worldId}`, d).catch?.(() => {});
    return d;
  },

  // Cloud saves (kit/online.js): the world being played, from k.db, goes to the account too.
  cloudWorld() {
    if (!S || S.phase === 'title' || !world || world.failed || T?.dedicated) return null;
    return { id: S.worldId, prefixes: [`${S.worldId}:`, `save:${S.worldId}`] };
  },

  load(d, k, how) {
    if (!d || typeof d.seed !== 'number' || !d.player || !Array.isArray(d.player.inv)) throw new Error('bad save');
    stopWorld();
    const opts = S.opts;
    if (!T) { setT(createTogether(G)); storyMessages(T); siegeMessages(T); pets.petMessages(T); edits.editMessages(T); }
    setS(newState(d.seed));
    wire();
    S.opts = opts;
    Object.assign(S, { name: d.name || worldName(d.seed), shared: !!d.shared, chestChanged: d.chestChanged || {}, worldId: d.worldId, time: d.time, day: d.day, spawn: d.spawn, bed: d.bed, chests: d.chests || {}, growers: d.growers || {}, stats: d.stats || S.stats, guests: d.guests || {} });
    Object.assign(S.player, d.player, { frozen: true, vx: 0, vy: 0, vz: 0, flying: !!d.flying && !!d.creative });
    S.creative = !!d.creative; S.peaceful = !!d.peaceful; S.timeLock = !!d.timeLock;
    // every feature's own saved data, each from its file (saved.js); older saves have less of it
    loadFields(S, d);
    S.unknown = keepUnknown(d, SAVE_KEYS);
    S.unknownPlayer = keepUnknown(d.player, PLAYER_KEYS);
    S.player.fx = cleanFx(S.player.fx);
    clearBugs();
    resetGeysers();
    resetLands();
    S.mobs = unpackAnimals(d.animals);
    // Grow while away: crops, saplings and bushes count the time the game was closed (up to a day)
    if (S.opts.growAway && d.savedAt > 0) {
      const away = Math.min(86400, Math.max(0, (Date.now() - d.savedAt) / 1000));
      for (const key of Object.keys(S.growers)) S.growers[key] -= away;
    }
    S.loose = (Array.isArray(d.loose) ? d.loose : []).filter((l) => Array.isArray(l) && ITEMS[l[0]] && [l[2], l[3], l[4]].every(Number.isFinite)).map(([item, n, x, y, z, age, dmg, keep, ench]) => ({ id: Math.random(), item, n: n || 1, x, y, z, age: age || 0, dmg: dmg || 0, keep: !!keep, ...(typeof ench === 'string' ? { ench } : {}) }));
    S.sprout = Object.fromEntries((Array.isArray(d.sprout) ? d.sprout : []).filter((k) => typeof k === 'string').map((k) => [k, 1]));
    S.phase = d.dead ? 'dead' : 'play';
    S.deadT = 2;
    startWorld(k);
    // opening the app: the main menu first (Continue is its top button), not straight into the world
    if (how?.opening) { G.toTitle(); homePage('main'); }
  },
};
export default game;

// The keys save() writes itself (the features' own are in saved.js); any other key is kept as it came.
const SAVE_KEYS = ['name', 'shared', 'chestChanged', 'seed', 'worldId', 'time', 'day', 'spawn', 'bed', 'chests', 'growers', 'stats', 'guests',
  'animals', 'loose', 'sprout', 'player', 'dead', 'creative', 'peaceful', 'timeLock', 'flying', 'savedAt', 'sv'];
const PLAYER_KEYS = ['x', 'y', 'z', 'yaw', 'pitch', 'hp', 'food', 'exhaust', 'air', 'inv', 'armor', 'hand', 'fx'];

// For the tests (tools/tests/bots/cragmoor.mjs).
// Brew effects as saved: { sight, swift, warm: seconds left }.
export function cleanFx(fx) {
  const out = {};
  if (fx && typeof fx === 'object') for (const k of ['sight', 'swift', 'warm']) if (Number.isFinite(fx[k]) && fx[k] > 0) out[k] = Math.min(600, fx[k]);
  return out;
}

export const _debug = {
  wx,
  sched,                           // the frame scheduler: systems, budgets, tiers (sched.js)
  eco: { ecoOn, effOpts, setEco }, // battery saver (eco.js): setEco(true) in tests
  get kk() { return kk; },         // the kit's k (k.perf: the systems' times)
  setFarTiers,                     // creatures far from everyone think less often (mobs.js; on in a browser)
  setTiers,                        // crops and fires far from everyone counted in bigger steps (sim/tiers.js; on in a browser)
  lands: { noteBiome, resetLands, found: foundPlace, LAND_GAP },   // "You enter" banners (places.js)
  photo,                                   // photo mode and the album (photo.js)
  share,                                   // world files and codes (share.js)
  edits,                                   // changing a made world (edit/: .parts for the tests)
  pastimes: pastimes.debug,                // travel, boards, cooking, orchards, skills (pastimes/)
  pets,                                    // pets (pets.js)
  genOf, landOf, setGen, landLabel,        // the land settings of a seed (worldgen.js)
  get k() { return kk; },                  // the kit's k (its online.ui's files, for the browser tests)
  recipes, addRecipe, dayLength, DAY,                      // world recipes (recipe.js; title.js: one kept on the phone)
  // a new world from a recipe, as Create New World makes it (bots load the game without init: the menu's
  // world behind is remade by reset here)
  createFromRecipe(r, opts) { setReseed((seed, gen) => reset(kk, seed, gen)); return createFromRecipe(r, opts); },
  column,
  // Stand somewhere of a kind of land (land2.js KINDS name, e.g. 'Jungle'), for screenshots: high above it
  // looking down (up > 0) or on the ground looking out. Returns where, or null.
  goToLand(name, up = 0, from = 0) {
    const kind = LAND_KINDS.findIndex((k) => k.name === name);
    const P = S.player;
    for (let r = from; r < 6000; r += 24) for (let a = 0; a < 32; a++) {
      const x = Math.round(P.x + Math.cos(a * 0.196) * r), z = Math.round(P.z + Math.sin(a * 0.196) * r);
      if ([[0, 0], [20, 0], [-20, 0], [0, 20], [0, -20]].every(([dx, dz]) => column(S.seed, x + dx, z + dz).kind === kind)) {
        const c = column(S.seed, x, z);
        Object.assign(P, { x: x + 0.5, z: z + 0.5, y: Math.max(c.h, c.wl ?? 0) + 1 + up, vx: 0, vy: 0, vz: 0, flying: true, frozen: false, pitch: up > 0 ? -0.75 : -0.05 });
        return [x, c.h, z];
      }
    }
    return null;
  },
  // Land 3's wonders and caves, for bots and screenshots: stand back from the nearest wonder of a kind (wonders.js;
  // 'volcano' and 'crater' are kinds of land), or by the nearest block of a cave kind's own (glowvine,
  // stalactite, crystalbud, basalt in a lava tube, lava deep down, water in an underground lake). Returns where, or null.
  goToWonder(kind, back = 14, up = 6) {
    const P = S.player, pcx = Math.floor(P.x / CHUNK), pcz = Math.floor(P.z / CHUNK);
    for (let r = 0; r < 90; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      const w = wonderAt(S.seed, pcx + dx, pcz + dz);
      if (!w || w.kind !== kind) continue;
      // the side with the clearest view: the fewest columns in the way between the eye and the wonder
      const top = Math.max(w.y, w.tall || 0, w.deck || 0);
      let best = null;
      for (let i = 0; i < 12; i++) {
        const a = (w.dir || 0) * Math.PI / 2 + 0.6 + i * Math.PI / 6, px = w.x + Math.cos(a) * back, pz = w.z + Math.sin(a) * back;
        const eye = Math.max(top, column(S.seed, Math.floor(px), Math.floor(pz)).h) + up;
        let blocked = 0;
        for (let t = 0.1; t < 0.85; t += 0.05) { const c = column(S.seed, Math.floor(px + (w.x - px) * t), Math.floor(pz + (w.z - pz) * t)); if (c.h >= eye + (w.y + 1 - eye) * t) blocked++; }
        if (!best || blocked < best.blocked || (blocked === best.blocked && eye < best.eye)) best = { px, pz, eye, blocked };
      }
      const { px, pz, eye } = best;
      Object.assign(P, { x: px, z: pz, y: eye, vx: 0, vy: 0, vz: 0, flying: true, frozen: false,
        yaw: Math.atan2(-(w.x - px), -(w.z - pz)), pitch: -Math.atan2(eye - w.y - 1, back) });
      return [w.x, w.y, w.z];
    }
    return null;
  },
  // Looking at the nearest giant build of a kind (gen/giants.js), from `back` blocks off and `up` above its base,
  // in a world whose recipe has them. Returns the site, or null.
  goToGiant(kind = null, back = null, up = null, turn = 0.7) {
    const P = S.player, rx0 = Math.floor(P.x / (8 * CHUNK)), rz0 = Math.floor(P.z / (8 * CHUNK));
    for (let r = 0; r < 12; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      const g = bigSite(S.seed, rx0 + dx, rz0 + dz);
      if (!g?.giant || (kind && g.giant !== kind)) continue;
      const span = Math.max(g.x1 - g.x0, g.z1 - g.z0), b = back ?? span * 0.75, u = up ?? span * 0.3;
      const px = g.x + Math.cos(turn) * b, pz = g.z + Math.sin(turn) * b, eye = Math.min(HEIGHT - 2, g.y + u);
      Object.assign(P, { x: px, z: pz, y: eye, vx: 0, vy: 0, vz: 0, flying: true, frozen: false,
        yaw: Math.atan2(-(g.x - px), -(g.z - pz)), pitch: -Math.atan2(eye - g.y - span * 0.08, b) });
      return { name: g.name, kindName: g.kindName, x: g.x, y: g.y, z: g.z, span };
    }
    return null;
  },
  // Over the nearest land of a kind, on a grid out to `far` blocks (big and rare kinds: a volcano, a crater),
  // looking down at it from `up` above. Returns where, or null.
  goToKind(name, up = 30, far = 4000) {
    const kind = LAND_KINDS.findIndex((k) => k.name === name), P = S.player;
    for (let r = 0; r <= far; r += 32) for (let a = 0, n = Math.max(1, Math.round(r / 24)); a < n; a++) {
      const x = Math.round(P.x + Math.cos(a / n * 6.283) * r), z = Math.round(P.z + Math.sin(a / n * 6.283) * r);
      if (column(S.seed, x, z).kind !== kind) continue;
      // the middle of it: walk up the slope (a volcano's peak) or down (a crater's bowl) a little way
      let bx = x, bz = z, bh = column(S.seed, x, z).h;
      const better = kind === 30 ? (h) => h > bh : (h) => h < bh;
      for (let i = 0; i < 40; i++) {
        let moved = false;
        for (const [dx, dz] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) { const c = column(S.seed, bx + dx, bz + dz); if (c.kind === kind && better(c.h)) { bx += dx; bz += dz; bh = c.h; moved = true; break; } }
        if (!moved) break;
      }
      const back = up * 1.2;
      Object.assign(P, { x: bx - back + 0.5, z: bz + 0.5, y: bh + up, vx: 0, vy: 0, vz: 0, flying: true, frozen: false, yaw: Math.atan2(-back, 0), pitch: -Math.atan2(up, back) });
      return [bx, bh, bz];
    }
    return null;
  },
  goToCave(kind) {
    const want = { lush: [B.glowvine], drip: [B.stalactite], crystal: [B.crystalbud], tube: [B.basalt], lavapool: [B.lava], cavelake: [B.water] }[kind];
    const P = S.player, pcx = Math.floor(P.x / CHUNK), pcz = Math.floor(P.z / CHUNK);
    for (let r = 0; r < 40; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r || (r > 4 && (dx + dz) % 3)) continue;
      const cx = pcx + dx, cz = pcz + dz, ch = generateChunk(S.seed, cx, cz), b = ch.blocks;
      const at = (x, y, z) => (x < 0 || z < 0 || x > 15 || z > 15 || y < 1 || y > 126 ? -1 : b[x + z * 16 + y * 256]);
      for (let y = 5; y < 60; y++) for (let z = 2; z < 14; z++) for (let x = 2; x < 14; x++) {
        if (!want.includes(at(x, y, z))) continue;
        if (kind === 'tube' && !(y > 13 && y < 35 && at(x, y + 1, z) === 0 && at(x, y + 2, z) === 0 && at(x, y + 3, z) === 0)) continue;
        if (kind === 'lavapool' && (y > 12 || at(x, y + 1, z) !== 0)) continue;
        if (kind === 'cavelake' && (y > 30 || at(x, y + 1, z) !== 0 || at(x, y + 2, z) !== 0)) continue;
        // a spot in the open nearby, a few blocks off, to look from
        for (const [ox, oz] of [[5, 0], [-5, 0], [0, 5], [0, -5], [4, 3], [-4, -3], [3, -4], [-3, 4], [3, 0], [-3, 0], [0, 3], [0, -3]]) for (const oy of [1, 2, 0, 3, -1]) {
          const X = x + ox, Y = y + oy, Z = z + oz;
          if (at(X, Y, Z) !== 0 || at(X, Y + 1, Z) !== 0) continue;
          // a clear line from the eye to it
          let clear = true;
          for (let t = 0.15; t < 0.85 && clear; t += 0.1) { const q = at(Math.round(X + (x - X) * t), Math.round(Y + 1.6 + (y - Y - 1.1) * t), Math.round(Z + (z - Z) * t)); if (q !== 0 && q !== B.water && !want.includes(q)) clear = false; }
          if (!clear) continue;
          const wx = cx * 16 + X, wz = cz * 16 + Z;
          Object.assign(P, { x: wx + 0.5, y: Y, z: wz + 0.5, vx: 0, vy: 0, vz: 0, flying: true, frozen: false,
            yaw: Math.atan2(ox, oz), pitch: -Math.atan2(oy + 1.1, Math.hypot(ox, oz)) });
          P.fx = { ...(P.fx || {}), sight: 600 };          // Glowsight, to see the cave
          return [cx * 16 + x, y, cz * 16 + z];
        }
      }
    }
    return null;
  },
  // Land 5's deep realms (gen/realms.js), for bots and screenshots: the nearest realm of a kind ('miners',
  // 'mushroom', 'crystal', 'forge', 'ruined', or any), and a view of it: 'above' (high in its great cavern,
  // looking down), 'walkway' (on the first ledge), 'home' (inside a wall home), 'heart' (on the square) or
  // 'gate' (over its way in). Returns the realm, or null.
  realmNear(kind, far = 3000) {
    const G = genOf(S.seed), P = S.player, gx0 = Math.floor(P.x / REALM_CELL), gz0 = Math.floor(P.z / REALM_CELL), R = Math.ceil(far / REALM_CELL);
    let best = null, bd = Infinity;
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const s = realmAt(S.seed, gx0 + dx, gz0 + dz, G);
      if (!s || (kind && kind !== 'any' && s.variant !== kind)) continue;
      const d = Math.hypot(s.x - P.x, s.z - P.z);
      if (d < bd) { best = s; bd = d; }
    }
    return best;
  },
  goToRealm(kind, view = 'heart') {
    const s = _debug.realmNear(kind);
    if (!s) return null;
    const P = S.player, c = s.caverns[0], look = (x, y, z, ex, ey, ez) => Object.assign(P, { x: ex, y: ey, z: ez, vx: 0, vy: 0, vz: 0, flying: true, frozen: false,
      yaw: Math.atan2(-(x - ex), -(z - ez)), pitch: Math.atan2(y - ey - 1.6, Math.hypot(x - ex, z - ez)) });
    const a = c.a + 0.4;
    if (view === 'above') look(c.x, c.floor, c.z, c.x + Math.cos(a) * c.r * 0.75, c.floor + c.h - 4, c.z + Math.sin(a) * c.r * 0.75);
    else if (view === 'walkway') look(c.x, c.floor + 4, c.z, c.x + Math.cos(a) * (c.r - 2.5), c.floor + 7, c.z + Math.sin(a) * (c.r - 2.5));
    else if (view === 'home') {
      const h = s.houses.find((q) => q.y > c.floor) || s.houses[0];
      if (!h) return null;
      const hx = (h.x0 + h.x1) / 2 + 0.5, hz = (h.z0 + h.z1) / 2 + 0.5;
      // just inside the door, looking at the back wall (the bed, the chest, the cupboard)
      const [ux, uz] = [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([x, z]) => [x, z]).sort((p, q) => (q[0] * (h.sq[0] - hx) + q[1] * (h.sq[1] - hz)) - (p[0] * (h.sq[0] - hx) + p[1] * (h.sq[1] - hz)))[0];
      look(hx - ux * 3, h.y + 2.2, hz - uz * 3, hx + ux * 1.6, h.y + 1, hz + uz * 1.6);
    } else if (view === 'gate') {
      if (!s.gate) return null;
      // from out beyond it (away from the realm below), a little above
      const [gx, gy, gz] = s.gate, u = Math.hypot(gx - s.x, gz - s.z) || 1, ux = (gx - s.x) / u, uz = (gz - s.z) / u;
      look(gx, gy, gz, gx + ux * 11 + 0.5, gy + 5, gz + uz * 11 + 0.5);
    } else look(c.x, c.floor + 3, c.z, c.x + Math.cos(a) * 13, c.floor + 1, c.z + Math.sin(a) * 13);
    return s;
  },
  wonderAt: (cx, cz) => wonderAt(S.seed, cx, cz),
  get S() { return S; },
  get world() { return world; },
  get R() { return R; },
  get T() { return T; },
  reset, give, place, breakBlock, interact, hurtPlayer, respawn, spawnMob, findSpawn, growTree, feedAnimal, throwEgg, dropLoose, trample, soilWet, moisten, tickSoil, GRASS_TIME, EAT_TIME,
  mount, dismount, placeBoat, logGone, mobHooks: () => mobHooks(kk),
  stashWorld, switchWorld, deleteWorld, worldList, savedWorlds, multiRows, homePage, get home() { return homeState(); }, titlePage, cellsFor: () => cellsFor(S), toTitle: () => G.toTitle(), copyOf, vault, F, openScreen, optionY: (label) => optionY(S, label), newGame: () => game.init(kk),
  cycleWeather, setWeather, tickWeather, weatherView, wetness, seasonNow, climateHere, weatherHere, weatherName, showRainbow, settleWeatherView, windNow, localClimate, tickSeasons, seasonView, cropSeason, seasonLabel, groundState, settleSeasonView, openMap, nearestStructure: (kind) => nearestStructure(S.seed, S.player.x, S.player.z, kind), tickVaults,
  tradeWith, setDisplay, guestDisplay, holdSeat, displayBits, offersOf,
  // collecting (bugs.js, beach.js, museum.js, daily.js, book.js)
  tickBook, cleanBook, noteFound, checkSets, setCount, foundCount, tickGeysers, noteWonder, wondersNear, geyserPhase, tickBugs, addBug, bugList, clearBugs, swingNet, bugInReach,
  tradeRows, museumRows, tickShore, openBottle, rollShell, dugGround, useCase, donate, donateAll, identify, museumAt, casesOf, shownCount, museumCases, museumWay, tickMuseums,
  daily, shakeTree, rateHome, announceRating, greet, birthday, sellerOffers, sellerDay, tickTraveller, tickRating, modelOf, slotName,
  builtHamlet: () => nearestStructure(S.seed, S.player.x, S.player.z, 'hamlet').find((h) => generateChunk(S.seed, h.cx, h.cz).blocks.includes(B.thatch)),
  // the fourth batch of places (explore.js): temples, enchanting, brews and springs, quests
  questRows, cleanQuests, makeQuest, finishQuest, questReady, questText, enchantRows, enchant, canEnchant, openEnchanting,
  tickBrews, drinkBrew, springAt, fxLine, templeAt, templeSolved, templeDoor, cleanFx,
  fire: fireDebug, fireSpreads, fireCount,   // fire (fire.js)
  addBlock, addItem,       // tests: a block or item at a high id (defs.js ids)
  savedFields: () => [...SAVED.values()].map((f) => [f.key, f.scope]),
  // each player's own mode (title.js, mobs.js, player.js)
  harmPlayer: (p, dmg, source) => harmPlayer(p, dmg, source, kk), playerMode: (p) => playerMode(S, p), everyonePeaceful: () => everyonePeaceful(S, T?.dedicated), trySpawn: (p) => trySpawn(S, world, p), creativeAllowed, playerState,
  // the story (story.js, books.js, stories/)
  talk: talkMod.talkDebug, towns: townsDebug, community: community.communityDebug,
  story: storyDebug, get ST() { return ST(); }, BOOKS, bookByN, STORIES,
  siege: siegeDebug, hitMob: (m, dmg, from = S.player) => damageMob(S, m, dmg, from, mobHooks(kk)), aftermath: aftermathDebug, emberholdPlan: () => emberholdPlan(S.seed), emberholdNear, EMBER, tickSiege: (dt) => tickSiege(dt, kk, mobHooks(kk)), tickAftermath,
  setTime: (t) => { S.time = t; S.daylight = Math.max(0, Math.min(1, (sunDir(t).y + 0.12) / 0.32)); },
};
