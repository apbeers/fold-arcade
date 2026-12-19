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
  const page0 = g3.debug.home.page;
  tapAt(220, 100);                                         // Create a new world: the Mode row, right half
  const c2 = g3.debug.S.creative;
  g3.tap('right');
  const p3 = g3.debug.S.peaceful && !g3.debug.S.creative;
  g3.tap('right');
  const c3 = g3.debug.S.creative, ph = g3.debug.S.phase;
  g3.tap('a'); for (let i = 0; i < 30; i++) g3.game.update(1 / 60, g3.k);
  check('New Creative game opens Create a new world, which cycles Survival / Peaceful / Creative', page0 === 'create' && c1 && !c2 && p3 && c3 && ph === 'title' && g3.debug.S.phase === 'play' && g3.debug.S.creative, `${c1} ${c2} ${p3} ${c3} ${ph}→${g3.debug.S.phase}`);
  // Peaceful: monsters go, none come at night, no hunger, health comes back
  const g4 = await loadGame('cragmoor');
  g4.k.newGameMode = 'peaceful'; g4.game.init(g4.k);
  for (let i = 0; i < 10; i++) g4.game.update(1 / 60, g4.k);
  g4.tap('a'); for (let i = 0; i < 60; i++) g4.game.update(1 / 60, g4.k);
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
  g.tap('y');
  const tx = (i) => 160 - 5 * 21 + i * 42 + 20;           // Bag, Items, Craft, Options, Guide (40 wide, 2 apart)
  const touch = (x, y) => {
    g.ctl.ptr = { x, y, down: true, pressed: true, released: false }; g.game.update(1 / 60, g.k);
    g.ctl.ptr = { x, y, down: false, pressed: false, released: true }; g.game.update(1 / 60, g.k);
    g.ctl.ptr = null;
  };
  touch(tx(1), 48);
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
  P.yaw = -Math.PI / 2; P.pitch = -0.75; run(g, 0.1);
  const t0 = performance.now(); let secs = 0;
  g.ctl.held = new Set(['b']);
  while (d.world.get(x + 1, y + 1, z) === B.stone && secs < 2) { run(g, 0.05); secs += 0.05; }
  g.ctl.held = new Set();
  check('Creative: stone breaks almost at once, with nothing dropped', d.world.get(x + 1, y + 1, z) !== B.stone && secs < 0.5 && countItem(P.inv, B.rubble) === 0, `${secs.toFixed(2)} s`);
  // time of day: set and stopped
  S.ui = null; g.tap('y');
  touch(tx(3), 48);
  const rows = ['Shaders', 'Shadows', 'View', 'Look', 'Invert', 'Auto', 'Face', 'Debug', 'Grow', 'Fast', 'Game mode', 'Time', 'Day cycle'];
  S.time = 0.25;
  touch(150, d.optionY('Time'));
  const t1 = S.time;
  touch(150, d.optionY('Day cycle'));
  const t2 = S.time;
  run(g, 3);
  check('Creative: Time steps an hour and the day cycle stops', Math.abs(t1 - (0.25 + 1 / 24)) < 1e-3 && S.timeLock && S.time === t2, `time ${t1.toFixed(4)}, then ${t2.toFixed(4)} → ${S.time.toFixed(4)}`);
  touch(150, d.optionY('Game mode'));
  check('Game mode back to Survival', S.creative === false && !P.flying && !S.timeLock && rows.length === 13);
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
  g.tap('a'); for (let i = 0; i < 30; i++) g.game.update(1 / 60, g.k);     // into the world
  const S = g.debug.S, names = [], radii = [], fog = [];
  o.view = 0;
  for (let i = 0; i < 6; i++) {
    g.debug.openScreen(S, 'options'); g.game.update(1 / 60, g.k);
    const row = g.debug.optionY('View distance');
    g.ctl.ptr = { x: 150, y: row, down: true, pressed: true, released: false }; g.game.update(1 / 60, g.k);
    g.ctl.ptr = { x: 150, y: row, down: false, pressed: false, released: true }; g.game.update(1 / 60, g.k);
    g.ctl.ptr = null; g.game.update(1 / 60, g.k);
    names.push(viewName(S)); radii.push(g.debug.world.radius); fog.push(viewDistance(S.opts));
  }
  check('View distance goes Near, Normal, Far, Very far, Extreme, Max and round again', names.join(',') === 'Normal,Far,Very far,Extreme,Max,Near', names.join(','));
  check('farther views load more of the world, and the fog sits further out', radii.slice(0, 5).every((r, i) => i === 0 || r > radii[i - 1]) && Math.max(...radii) >= 14 && Math.max(...fog) > fog[0] * 3 && fog[0] > 55, `${radii.join(' ')} chunks; fog ${fog.map(Math.round).join(' ')}`);
  o.view = 1;
}

// ---------------------------------------------------------------- the main menu: worlds on this phone
{
  const g = await startGame();
  const d = g.debug, H = d.home;
  const first = d.S.worldId, firstName = d.S.name;
  d.S.player.inv[20] = { id: I.rod, n: 1 };
  g.game.init(g.k);                                        // New game: the old world stays on the phone
  for (let i = 0; i < 20; i++) g.game.update(1 / 60, g.k);
  check('the main menu shows, with a new world behind it', d.S.phase === 'title' && H.page === 'main' && d.S.worldId !== first);
  const listed = d.savedWorlds();
  check('the world just left is listed, with its mode, day and when it was played', listed[0]?.id === first && listed[0].mode === 'survival' && listed[0].day >= 1 && Date.now() - listed[0].at < 60000, JSON.stringify(listed[0]));
  const wait = async (ok) => { for (let i = 0; i < 40 && !ok(); i++) { await new Promise((r) => setTimeout(r, 20)); g.game.update(1 / 60, g.k); } };
  // Singleplayer → the list → A plays the picked world
  g.tap('down'); g.tap('a');
  check('Singleplayer opens the list of worlds', H.page === 'single');
  g.tap('a');
  await wait(() => d.S.worldId === first);
  check('A on a world goes back into it, bag and all', d.S.worldId === first && d.S.phase === 'play' && d.S.player.inv[20]?.id === I.rod, `${d.S.worldId} ${d.S.phase}`);
  check('its name is kept', d.S.name === firstName);
  // Worlds tab → Save and go to the main menu: the Singleplayer list, the world kept
  d.toTitle();
  for (let i = 0; i < 5; i++) g.game.update(1 / 60, g.k);
  check('Worlds → Save and go to the main menu shows your worlds', d.S.phase === 'title' && H.page === 'single' && d.savedWorlds()[0]?.id === first);
  // Y: Create a new world, with a name, a mode and a seed
  g.tap('y');
  check('Y on the list opens Create a new world', H.page === 'create');
  const seed0 = d.S.seed;
  g.tap('down'); g.tap('down'); g.tap('right');           // Seed: a new one
  for (let i = 0; i < 5; i++) g.game.update(1 / 60, g.k);
  g.tap('up'); g.tap('right');                            // Mode: Peaceful
  g.tap('up'); g.tap('right');                            // Name: another
  const name = H.name, seed1 = d.S.seed;
  check('the new world can get another seed, mode and name', seed1 !== seed0 && d.S.peaceful && !!name && name !== firstName, `${seed0}→${seed1} ${name}`);
  g.tap('a');
  for (let i = 0; i < 40 && d.S.phase !== 'play'; i++) g.game.update(1 / 60, g.k);
  check('A creates it and starts playing', d.S.phase === 'play' && d.S.seed === seed1 && d.S.name === name && d.S.peaceful);
  const second = d.S.worldId;
  // the main menu's first button continues the last world played
  d.toTitle();
  for (let i = 0; i < 5; i++) g.game.update(1 / 60, g.k);
  g.tap('b');
  check('B goes back to the main menu', H.page === 'main');
  g.tap('a');
  await wait(() => d.S.worldId === second);
  check('Continue opens the world played last', d.S.worldId === second && d.S.phase === 'play');
  // deleting asks twice
  d.toTitle();
  for (let i = 0; i < 5; i++) g.game.update(1 / 60, g.k);
  const n0 = d.savedWorlds().length;
  g.tap('down'); g.tap('x');
  const asked = d.savedWorlds().length === n0;
  g.tap('x');
  await wait(() => d.savedWorlds().length < n0);
  check('X then X again deletes a world from this phone', asked && d.savedWorlds().length === n0 - 1 && !d.savedWorlds().some((w) => w.id === first), `${n0} → ${d.savedWorlds().length}`);
  // taps work too: B Back, then Multiplayer
  const tapAt = (x, y) => {
    g.ctl.ptr = { x, y, down: true, pressed: true, released: false }; g.game.update(1 / 60, g.k);
    g.ctl.ptr = { x, y, down: false, pressed: false, released: true }; g.game.update(1 / 60, g.k);
    g.ctl.ptr = null;
  };
  tapAt(262, 192);                                        // B Back (the last of four buttons)
  tapAt(160, 159);                                        // Multiplayer
  check('tapping works: Back, then Multiplayer', H.page === 'multi');
}

done();
