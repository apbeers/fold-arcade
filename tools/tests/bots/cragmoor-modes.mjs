// Cragmoor checks, in plain Node: Creative and Peaceful modes and the options.
// Shared helpers: tools/tests/lib/cragmoor.mjs. All Cragmoor bots: tools/tests/run.sh cragmoor
//
//   node tools/tests/bots/cragmoor-modes.mjs

import { loadGame, check, done } from '../lib/kit-stub.mjs';
import { GROW_UP, MOBS, damageMob, packAnimals, unpackAnimals } from '../../../games/cragmoor/mobs.js';
import { generateChunk, column } from '../../../games/cragmoor/gen.js';
import { meshChunk, buildRegion, computeLight } from '../../../games/cragmoor/mesh.js';
import { B, I, BLOCKS, ITEMS, RECIPES, CHUNK, HEIGHT, SEA, toolId, TAGS, SOLID } from '../../../games/cragmoor/defs.js';
import { craft, countItem, recipeList, newBag, addItem } from '../../../games/cragmoor/inventory.js';
import { viewDistance, VIEW_NAMES } from '../../../games/cragmoor/state.js';
const viewName = (S) => VIEW_NAMES[S.opts.view];
import { SEED, startGame, run, flatSpot } from '../lib/cragmoor.mjs';

// ---------------------------------------------------------------- creative mode
{
  const g = await startGame();
  const d = g.debug, S = d.S, P = S.player;
  check('a new world starts in Survival', S.creative === false);
  // New game → Creative from the kit menu, and the title's switch
  const g3 = await loadGame('cragmoor');
  g3.k.newGameMode = 'creative'; g3.game.init(g3.k);
  const c1 = g3.debug.S.creative;
  for (let i = 0; i < 10; i++) g3.game.update(1 / 60, g3.k);
  const tapAt = (x, y) => {
    g3.ctl.ptr = { x, y, down: true, pressed: true, released: false }; g3.game.update(1 / 60, g3.k);
    g3.ctl.ptr = { x, y, down: false, pressed: false, released: true }; g3.game.update(1 / 60, g3.k);
    g3.ctl.ptr = null;
  };
  const page0 = g3.debug.home.page, m3 = g3.k.menu;
  m3.choose('Game mode', 1);                               // Create New World: the Game mode row, right half
  const c2 = g3.debug.S.creative;
  g3.tap('right');                                         // (the highlight stays on Game mode: ▶ steps it)
  const p3 = g3.debug.S.peaceful && !g3.debug.S.creative;
  g3.tap('right');
  const c3 = g3.debug.S.creative, ph = g3.debug.S.phase;
  m3.choose('Create New World'); for (let i = 0; i < 30; i++) g3.game.update(1 / 60, g3.k);
  check('New Creative game opens Create New World, which cycles Survival / Peaceful / Creative', page0 === 'create' && c1 && !c2 && p3 && c3 && ph === 'title' && g3.debug.S.phase === 'play' && g3.debug.S.creative, `${c1} ${c2} ${p3} ${c3} ${ph}→${g3.debug.S.phase}`);
  // Peaceful: monsters go, none come at night, no hunger, health comes back
  const g4 = await loadGame('cragmoor');
  g4.k.newGameMode = 'peaceful'; g4.game.init(g4.k);
  for (let i = 0; i < 10; i++) g4.game.update(1 / 60, g4.k);
  g4.tap('a'); for (let i = 0; i < 60; i++) g4.game.update(1 / 60, g4.k);     // (A: Create New World, highlighted)
  const S4 = g4.debug.S, P4 = S4.player;
  S4.mobs.push(g4.debug.spawnMob('shambler', P4.x + 3, P4.y, P4.z));
  g4.debug.setTime(0.75);
  P4.hp = 10; P4.food = 5;
  for (let i = 0; i < 60 * 20; i++) g4.game.update(1 / 60, g4.k);
  const hostile = S4.mobs.filter((m) => ['shambler', 'skitter', 'spitter'].includes(m.type)).length;
  check('Peaceful: no monsters even at night, no hunger, health comes back', S4.peaceful && hostile === 0 && P4.food === 20 && P4.hp === 20, `monsters ${hostile}, food ${P4.food}, hp ${P4.hp}`);
  const saved = g4.game.save();
  check('Peaceful is saved with the world', saved.peaceful === true);
  S.creative = true;
  P.hurtT = 0; d.hurtPlayer(10, g.k);
  P.food = 3; run(g, 0.2);
  check('Creative: no damage and no hunger', P.hp === 20 && P.food === 20, `hp ${P.hp} food ${P.food}`);
  // fly: double-tap A, hold A to rise
  const y0 = P.y;
  g.tap('a'); g.game.update(1 / 60, g.k); g.tap('a');
  g.ctl.held = new Set(['a']); run(g, 1); g.ctl.held = new Set();
  run(g, 0.5); const y1 = P.y; run(g, 1);
  check('Creative: double-tap A flies, A rises, and you hover', P.flying && y1 > y0 + 4 && Math.abs(P.y - y1) < 0.05, `rose ${(y1 - y0).toFixed(1)}, drift ${(P.y - y1).toFixed(2)}`);
  g.ctl.held = new Set(['select']); run(g, 0.5); g.ctl.held = new Set();
  check('Creative: SELECT sinks while flying', P.y < y1 - 2 && !S.ui, `y ${P.y.toFixed(1)}`);
  // Items tab: tap the first cell to put a full stack in the hand
  g.tap('y'); g.game.update(1 / 60, g.k);
  // the tabs (Bag, Items, Craft, Options, Guide) are buttons on the kit's menu frame; the cells are in its canvas
  // (game pixels from row 56 down)
  const touch = (x, y) => {
    const c = g.k.menu.page().custom;
    c.pointer({ type: 'down', x, y: y - 56 }); g.game.update(1 / 60, g.k);
    c.pointer({ type: 'up', x, y: y - 56 }); g.game.update(1 / 60, g.k);
  };
  g.k.menu.choose('Items'); g.game.update(1 / 60, g.k);
  const onItems = S.ui?.screen === 'items';
  touch(75 + 3 * 19 + 9, 62 + 9);                       // 4th item in the list
  const got = P.inv[P.hand];
  check('Creative: the Items tab gives a full stack in your hand', onItems && got && got.n === (ITEMS.filter(Boolean)[3].stack || 64) && got.id === ITEMS.filter(Boolean)[3].id, JSON.stringify(got));
  // place without using it up; mine instantly, with no drop
  g.tap('b');
  d.give(B.brick, 1);
  const n0 = countItem(P.inv, B.brick);
  P.flying = false;
  const spot = flatSpot(d);
  run(g, 0.5);
  const [x, y, z] = spot;
  d.world.set(x + 1, y + 1, z, B.stone, 0);
  // no creature in the way: one hit while B is held turns the view to follow it (trackFoe)
  S.mobs = []; P.foe = null;
  P.yaw = -Math.PI / 2; P.pitch = -0.75; run(g, 0.1);
  const t0 = performance.now(); let secs = 0;
  g.ctl.held = new Set(['b']);
  while (d.world.get(x + 1, y + 1, z) === B.stone && secs < 2) { run(g, 0.05); secs += 0.05; }
  g.ctl.held = new Set();
  check('Creative: stone breaks almost at once, with nothing dropped', d.world.get(x + 1, y + 1, z) !== B.stone && secs < 0.5 && countItem(P.inv, B.rubble) === 0, `${secs.toFixed(2)} s`);
  // time of day: set and stopped
  S.ui = null; g.game.update(1 / 60, g.k); g.tap('y'); g.game.update(1 / 60, g.k);
  g.k.menu.choose('Options'); g.game.update(1 / 60, g.k);   // the Options tab: the kit's menu frame
  const om = g.k.menu, labels = om.items().map((it) => it.label);
  const rows = ['Shaders', 'Shadows', 'View distance', 'Look speed', 'Invert look', 'Auto jump', 'Face what you hit', 'Debug info', 'Grow while away', 'Fast forward', 'Game mode', 'Time', 'Day cycle'];
  check('the Options tab opens Options on the kit\'s menu, with every row', om.open && om.page().title === 'Options' && rows.every((r) => labels.includes(r)), labels.join(', '));
  S.time = 0.25;
  om.choose('Time', 1);
  const t1 = S.time;
  om.choose('Day cycle', 1);
  const t2 = S.time;
  g.tap('b');
  check('B closes Options, back to playing', !om.open);
  run(g, 3);
  check('Creative: Time steps an hour and the day cycle stops', Math.abs(t1 - (0.25 + 1 / 24)) < 1e-3 && S.timeLock && S.time === t2, `time ${t1.toFixed(4)}, then ${t2.toFixed(4)} → ${S.time.toFixed(4)}`);
  d.openOptions(); om.choose('Game mode', 1); om.close();
  check('Game mode back to Survival', S.creative === false && !P.flying && !S.timeLock);
  // saved with the world
  S.creative = true; S.timeLock = true;
  const data = g.game.save();
  const g2 = await loadGame('cragmoor');
  g2.debug.reset(g2.k, SEED);
  g2.game.load(data, g2.k);
  check('Creative mode and the stopped clock are saved with the world', g2.debug.S.creative === true && g2.debug.S.timeLock === true);
}


// ---------------------------------------------------------------- options
{
  const g = await loadGame('cragmoor');
  g.store.opts = { invert: true, autoJump: false, sens: 7, coords: true, fps: true };        // saved by an older version
  g.debug.reset(g.k, SEED);
  const o = g.debug.S.opts;
  check('Invert look off, Auto jump on and Debug info off by default, even with older saved options', o.invert === false && o.autoJump === true && o.sens === 7 && o.shaders === true && o.debug === false && !('coords' in o) && !('fps' in o));
  // View distance: six steps, from Near out to Max, and the fog moves out with it
  for (let i = 0; i < 10; i++) g.game.update(1 / 60, g.k);
  g.tap('a'); g.tap('a'); for (let i = 0; i < 30; i++) g.game.update(1 / 60, g.k);     // into the world (Singleplayer → Create New World)
  const S = g.debug.S, names = [], radii = [], fog = [];
  o.view = 0;
  // (the world stops loading meanwhile: out to Max it would make some 700 chunks, seconds of work
  // that has nothing to do with these checks)
  const w = g.debug.world, load = w.update;
  w.update = () => {};
  for (let i = 0; i < 6; i++) {
    g.debug.openScreen(S, 'options'); g.game.update(1 / 60, g.k); g.tap('a');        // the Options tab: A opens its page
    g.k.menu.choose('View distance');                     // A (or a tap in its middle) steps it on
    g.tap('b'); g.game.update(1 / 60, g.k);
    names.push(viewName(S)); radii.push(g.debug.world.radius); fog.push(viewDistance(S.opts));
  }
  check('View distance goes Near, Normal, Far, Very far, Extreme, Max and round again', names.join(',') === 'Normal,Far,Very far,Extreme,Max,Near', names.join(','));
  check('farther views load more of the world, and the fog sits further out', radii.slice(0, 5).every((r, i) => i === 0 || r > radii[i - 1]) && Math.max(...radii) >= 14 && Math.max(...fog) > fog[0] * 3 && fog[0] > 55, `${radii.join(' ')} chunks; fog ${fog.map(Math.round).join(' ')}`);
  o.view = 1;
  w.update = load;
}

// ---------------------------------------------------------------- the main menu: worlds on this phone
{
  const g = await startGame();
  const d = g.debug, H = d.home;
  const first = d.S.worldId, firstName = d.S.name;
  d.S.player.inv[20] = { id: I.rod, n: 1 };
  check('the kit leaves the main menu alone (inMenu) only while it shows', g.game.inMenu() === false);
  g.game.init(g.k);                                        // New game: the old world stays on the phone
  for (let i = 0; i < 20; i++) g.game.update(1 / 60, g.k);
  check('the main menu shows, with a new world behind it', d.S.phase === 'title' && H.page === 'main' && d.S.worldId !== first && g.game.inMenu() === true);
  const listed = d.savedWorlds();
  check('the world just left is listed, with its mode, day and when it was played', listed[0]?.id === first && listed[0].mode === 'survival' && listed[0].day >= 1 && Date.now() - listed[0].at < 60000, JSON.stringify(listed[0]));
  const wait = async (ok) => { for (let i = 0; i < 60 && !ok(); i++) { await new Promise((r) => setTimeout(r, 20)); g.game.update(1 / 60, g.k); } };
  const tapAt = (x, y) => {
    g.ctl.ptr = { x, y, down: true, pressed: true, released: false }; g.game.update(1 / 60, g.k);
    g.ctl.ptr = { x, y, down: false, pressed: false, released: true }; g.game.update(1 / 60, g.k);
    g.ctl.ptr = null;
  };
  const M = g.k.menu;
  check('the main menu is the kit\'s menu frame, Continue highlighted', M.open && M.items()[M.focus]?.label === 'Continue', M.items().map((it) => it.label).join(', '));
  // Singleplayer → the list → A plays the picked world
  g.tap('down'); g.tap('a');
  check('Singleplayer opens the list of worlds', H.page === 'single');
  g.tap('a');
  await wait(() => d.S.worldId === first && d.S.phase === 'play');
  check('A on a world goes back into it, bag and all', d.S.worldId === first && d.S.phase === 'play' && d.S.player.inv[20]?.id === I.rod, `${d.S.worldId} ${d.S.phase}`);
  check('its name is kept', d.S.name === firstName);
  // Options → Main menu (X): saved, and the list of worlds
  d.openScreen(d.S, 'options'); g.game.update(1 / 60, g.k);
  g.tap('x');
  for (let i = 0; i < 5; i++) g.game.update(1 / 60, g.k);
  check('Options → Main menu (X) saves and shows your worlds', d.S.phase === 'title' && H.page === 'single' && d.savedWorlds()[0]?.id === first && (await d.worldSave.get(first))?.player.inv[20]?.id === I.rod);
  // Y: Create New World, with a name, a mode and a seed
  g.tap('y');
  check('Y on the list opens Create New World', H.page === 'create');
  const seed0 = d.S.seed;
  check('…with Create New World highlighted', M.items()[M.focus]?.label === 'Create New World');
  g.tap('up'); g.tap('right');                            // Seed: a new one
  for (let i = 0; i < 5; i++) g.game.update(1 / 60, g.k);
  g.tap('up'); g.tap('right');                            // Mode: Peaceful
  g.tap('up'); g.tap('x');                                // Name: another (🎲)
  const name = H.name, seed1 = d.S.seed;
  check('the new world can get another seed, mode and name', seed1 !== seed0 && d.S.peaceful && !!name && name !== firstName, `${seed0}→${seed1} ${name}`);
  M.choose('Name'); M.input(M.focus, 'Hollow Tarn');      // or type one
  check('typing a name works too', H.name === 'Hollow Tarn' && M.editing >= 0);
  g.tap('b');                                             // B ends typing (it doesn't leave the page)
  check('…and B ends typing first', H.page === 'create' && M.editing < 0);
  M.choose('Name'); M.input(M.focus, name); M.endEdit();
  g.tap('down'); g.tap('down'); g.tap('down'); g.tap('a');
  for (let i = 0; i < 40 && d.S.phase !== 'play'; i++) g.game.update(1 / 60, g.k);
  check('A creates it and starts playing', d.S.phase === 'play' && d.S.seed === seed1 && d.S.name === name && d.S.peaceful);
  const second = d.S.worldId;
  // the main menu's Continue opens the world played last
  d.toTitle();
  for (let i = 0; i < 5; i++) g.game.update(1 / 60, g.k);
  g.tap('b');
  check('B goes back to the main menu', H.page === 'main');
  M.choose('Continue');
  await wait(() => d.S.worldId === second && d.S.phase === 'play');
  check('Continue opens the world played last', d.S.worldId === second && d.S.phase === 'play');
  // Edit World: rename it and change its mode
  d.toTitle();
  for (let i = 0; i < 5; i++) g.game.update(1 / 60, g.k);
  g.tap('x');                                              // ⋯: the kit's page for that world
  const more = M.items().map((it) => it.label).join(', ');
  check('X on the list opens the picked world\'s page: Play, Edit, Delete, Back (Share needs the server)', M.page()?.title === d.savedWorlds()[0].name && more === 'Play, Edit, Delete, Back', `${M.page()?.title}: ${more}`);
  M.choose('Edit');
  check('…Edit opens Edit World for it', H.page === 'edit' && H.target === second);
  M.more(M.items().findIndex((it) => it.label === 'Name'));   // Name: another (🎲)
  const renamed = H.edit.name;
  M.choose('Game mode', 1);                                // Mode: Creative
  M.choose('Save');
  await wait(() => H.page === 'single');
  const edited = await d.worldSave.get(second);
  check('Edit World renames it and changes its mode, on the list and in its save', renamed !== name && d.savedWorlds()[0].name === renamed && edited.name === renamed && edited.creative === true && d.savedWorlds()[0].mode === 'creative', `${renamed} ${JSON.stringify(d.savedWorlds()[0])}`);
  // deleting asks first
  const n0 = d.savedWorlds().length;
  g.tap('down');                                           // the first world (the one played longest ago)
  const target = d.savedWorlds()[d.home.sel]?.id;
  g.tap('x');                                              // ⋯
  M.choose('Delete');
  const asked = !!M.page()?.confirm && M.items()[M.focus]?.label === 'Cancel' && d.savedWorlds().length === n0;
  M.choose('Delete');                                      // Delete, on the question
  await wait(() => d.savedWorlds().length < n0);
  check('Delete asks first, then deletes that world from this phone', asked && d.savedWorlds().length === n0 - 1 && !d.savedWorlds().some((w) => w.id === target) && !(await d.worldSave.get(target)), `${n0} → ${d.savedWorlds().length}`);
  // taps work too: Back, then Multiplayer
  M.choose('Back');
  M.choose('Multiplayer');
  check('Back, then Multiplayer', H.page === 'multi');
  g.tap('a');
  check('Host a game picks one of your worlds to host', H.page === 'single' && H.host === true);
  g.tap('b'); g.tap('b');

  // a world made by a newer Cragmoor (players may have one from a bigger version): listed, kept safe,
  // never opened wrong or deleted
  const newer = { ...(await d.worldSave.get(second)), worldId: 'wnewer1', name: 'Far Future', sv: 99, at: Date.now() };
  await d.worldSave.set('wnewer1', newer);
  g.store.worlds = [{ id: 'wnewer1', name: 'Far Future', seed: 5, mode: 'survival', at: Date.now() + 1000 }, ...g.store.worlds];
  await d.checkWorlds(true);
  const early = d.worldList().find((w) => w.id === 'wnewer1');
  check('the menu marks a newer world kept safe before anyone picks it', /newer Cragmoor/.test(early?.kept || '') && (await d.worldSave.get('wnewer1'))?.sv === 99, early?.kept);
  d.homePage('single');
  g.tap('a');
  await wait(() => !!d.S.notice);
  await d.switchWorld('wnewer1');                          // (the same open, still under way: wait for it to finish)
  const kept = d.worldList().find((w) => w.id === 'wnewer1');
  check('a world from a newer Cragmoor doesn’t open, and the menu says why', d.S.phase === 'title' && /newer Cragmoor/.test(d.S.notice?.text || '') && /kept safe/i.test(d.S.notice?.text || ''), d.S.notice?.text);
  check('…it stays on the list, marked kept safe, and its save is untouched', !!kept?.kept && d.savedWorlds().some((w) => w.id === 'wnewer1') && (await d.worldSave.get('wnewer1'))?.sv === 99);
  g.tap('x');
  const keptMore = M.items();
  check('…Edit doesn’t open on it: its page has no Edit, and Play is off', H.page !== 'edit' && !keptMore.some((it) => it.label === 'Edit') && keptMore.find((it) => it.label === 'Play')?.off === true, keptMore.map((it) => it.label).join(', '));
  M.choose('Back');

  // a two-phone game left over (its link gone while the app was away) never blocks opening a world;
  // Continue skips the kept world for one that opens
  d.T.s = { open: true, connected: false, isHost: false, close() { this.open = false; }, send() {}, poll: () => [], count: 2 };
  d.T.role = 'guest'; d.T.welcomed = true;
  d.homePage('main');
  M.choose('Continue');
  await wait(() => d.S.phase === 'play');
  check('Continue skips a kept world for the newest one that opens', d.S.phase === 'play' && d.S.worldId === second, `${d.S.worldId}`);
  check('a game left over from playing together is ended first, so the world opens', !d.T.s && !d.T.role);

  // opening the app: the main menu, with Continue for the world that was open
  const data = JSON.parse(JSON.stringify(g.game.save(g.k)));
  const g2 = await loadGame('cragmoor');
  g2.game.init(g2.k);                                      // (the kit starts a game, then loads its save)
  g2.game.load(data, g2.k, { opening: true });
  for (let i = 0; i < 5; i++) g2.game.update(1 / 60, g2.k);
  check('opening the app shows the main menu, not straight into the world', g2.debug.S.phase === 'title' && g2.debug.home.page === 'main');
  check('…with that world first in the list, for Continue', g2.debug.savedWorlds()[0]?.id === data.worldId);
}

done();
