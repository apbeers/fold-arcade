// Cragmoor checks, in plain Node: the world generator, lighting and meshing, then the
// game itself driven through its controls (walking, mining, placing, crafting) and its
// survival rules (hunger, falling, drowning, creatures, water, falling sand, doors).
//
//   node tools/tests/bots/cragmoor.mjs

import { loadGame, check, done } from '../lib/kit-stub.mjs';
import { GROW_UP, MOBS, damageMob, packAnimals, unpackAnimals } from '../../../games/cragmoor/mobs.js';
import { generateChunk, column } from '../../../games/cragmoor/gen.js';
import { meshChunk, buildRegion, computeLight } from '../../../games/cragmoor/mesh.js';
import { B, I, BLOCKS, ITEMS, RECIPES, CHUNK, HEIGHT, SEA, toolId, TAGS, SOLID } from '../../../games/cragmoor/defs.js';
import { craft, countItem, recipeList, newBag, addItem } from '../../../games/cragmoor/inventory.js';

const SEED = 12345;

// ---------------------------------------------------------------- world generation
{
  const a = generateChunk(SEED, 3, -2), b = generateChunk(SEED, 3, -2), c = generateChunk(SEED + 1, 3, -2);
  check('same seed, same chunk; another seed, another chunk', a.blocks.every((v, i) => v === b.blocks[i]) && a.blocks.some((v, i) => v !== c.blocks[i]));
  const counts = new Map();
  let caveAir = 0, t = performance.now();
  for (let cx = -4; cx < 4; cx++) for (let cz = -4; cz < 4; cz++) {
    const ch = generateChunk(SEED, cx, cz);
    for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) {
      const h = column(SEED, cx * CHUNK + x, cz * CHUNK + z).h;
      for (let y = 1; y < HEIGHT; y++) {
        const v = ch.blocks[x + z * CHUNK + y * 256];
        counts.set(v, (counts.get(v) || 0) + 1);
        if (!v && y < h - 6) caveAir++;
      }
    }
  }
  const ms = (performance.now() - t) / 64;
  const n = (id) => counts.get(id) || 0;
  check('64 chunks generate quickly', ms < 25, `${ms.toFixed(1)} ms per chunk (column checks included)`);
  check('there are caves', caveAir > 20000, `${caveAir} open blocks underground`);
  check('coal, copper and iron in the rock', n(B.coalore) > 200 && n(B.copperore) > 100 && n(B.ironore) > 80, `coal ${n(B.coalore)}, copper ${n(B.copperore)}, iron ${n(B.ironore)}, sunstone ${n(B.sunore)}`);
  check('trees, plants, water and magma', n(B.ashlog) + n(B.pinelog) > 50 && n(B.tuft) > 50 && n(B.water) > 0 && n(B.magma) > 0,
    `logs ${n(B.ashlog) + n(B.pinelog)}, tufts ${n(B.tuft)}, water ${n(B.water)}, magma ${n(B.magma)}`);
}

// ---------------------------------------------------------------- light and meshes
{
  const chunks = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) chunks.push(generateChunk(SEED, dx, dz).blocks);
  const centre = chunks[4];
  // put a sealed room with a torch in the middle of the centre chunk, deep in the rock
  for (let y = 20; y < 26; y++) for (let z = 4; z < 12; z++) for (let x = 4; x < 12; x++) {
    const edge = y === 20 || y === 25 || z === 4 || z === 11 || x === 4 || x === 11;
    centre[x + z * 16 + y * 256] = edge ? B.stone : 0;
  }
  const rb = buildRegion(chunks);
  const L0 = computeLight(rb);
  const at = (x, y, z) => (x + 16) + (z + 16) * 48 + y * 48 * 48;
  check('sealed room is pitch dark', L0.sky[at(7, 22, 7)] === 0 && L0.blk[at(7, 22, 7)] === 0);
  check('open sky is full light', L0.sky[at(7, HEIGHT - 1, 7)] === 15);
  centre[6 + 6 * 16 + 21 * 256] = B.torch;
  const L1 = computeLight(buildRegion(chunks));
  check('a torch lights the room, fading with distance', L1.blk[at(6, 21, 6)] === 14 && L1.blk[at(7, 21, 6)] === 13 && L1.blk[at(10, 21, 6)] === 10,
    `at torch ${L1.blk[at(6, 21, 6)]}, 1 away ${L1.blk[at(7, 21, 6)]}, 4 away ${L1.blk[at(10, 21, 6)]}`);
  const t = performance.now();
  const m = meshChunk(chunks, new Uint8Array(256 * HEIGHT));
  const ms = performance.now() - t;
  const nan = [...m.solid.pos].some((v) => !Number.isFinite(v));
  check('chunk mesh builds with no NaN', !nan && m.solid.index.length > 1000, `${m.solid.index.length / 6} quads, ${m.water.index.length / 6} water quads, ${ms.toFixed(0)} ms`);
}

// ---------------------------------------------------------------- items
{
  const ids = new Set(ITEMS.filter(Boolean).map((it) => it.id));
  const bad = RECIPES.filter((r) => !ids.has(r.out) || r.ins.some(([w]) => (typeof w === 'number' ? !ids.has(w) : !TAGS[w])));
  check('every recipe uses real items', !bad.length, `${RECIPES.length} recipes`);
  // a start-to-iron crafting path
  const inv = newBag();
  addItem(inv, B.ashlog, 6); addItem(inv, B.rubble, 20); addItem(inv, B.ironore, 3); addItem(inv, I.coal, 6);
  const make = (out, at = []) => {
    const e = recipeList(inv, new Set(at)).find((x) => x.r.out === out && x.here && x.have);
    return !!e && craft(inv, e.r);
  };
  const path = [make(B.ashplanks), make(B.ashplanks), make(B.ashplanks), make(I.stick), make(B.workbench), make(toolId('pick', 1)),
    make(toolId('pick', 2), ['bench']), make(B.forge, ['bench']), make(I.iron, ['forge']), make(I.iron, ['forge'])];
  check('logs → planks → workbench → picks → forge → iron', path.every(Boolean) && countItem(inv, I.iron) === 2, path.map((x) => (x ? '✓' : '✗')).join(''));
}

// ---------------------------------------------------------------- the game
async function startGame() {
  const g = await loadGame('cragmoor');
  g.debug.reset(g.k, SEED);
  for (let i = 0; i < 10; i++) g.game.update(1 / 60, g.k);
  g.tap('a');                                              // leave the title screen
  for (let i = 0; i < 30; i++) g.game.update(1 / 60, g.k);
  return g;
}
const run = (g, secs) => { for (let i = 0; i < secs * 60; i++) g.game.update(1 / 60, g.k); };

// Find a spot with flat, open ground near the player and stand on it.
function flatSpot(d) {
  const w = d.world, P = d.S.player;
  const open = (b) => b === 0 || (b > 0 && BLOCKS[b].shape === 'cross');
  for (let r = 0; r < 60; r++) for (let a = 0; a < 16; a++) {
    const x = Math.floor(P.x + Math.cos(a) * r), z = Math.floor(P.z + Math.sin(a) * r);
    const y = w.surface(x, z);
    let ok = y > SEA;
    for (let dz = -3; dz <= 3 && ok; dz++) for (let dx = -3; dx <= 3 && ok; dx++) {
      if (![B.turf, B.dirt, B.sand, B.snowturf].includes(w.get(x + dx, y, z + dz))) ok = false;
      for (let h = 1; h < 4 && ok; h++) if (!open(w.get(x + dx, y + h, z + dz))) ok = false;
    }
    if (ok) { Object.assign(P, { x: x + 0.5, y: y + 1, z: z + 0.5, vx: 0, vy: 0, vz: 0, fallPeak: null }); return [x, y, z]; }
  }
  return null;
}

{
  const g = await startGame();
  const d = g.debug, P = d.S.player;
  check('game starts and the player stands on the ground', d.S.phase === 'play' && !P.frozen && P.onGround, `at ${P.x.toFixed(1)}, ${P.y.toFixed(1)}, ${P.z.toFixed(1)}`);
  const spot = flatSpot(d);
  check('found flat ground to test on', !!spot);
  run(g, 0.5);
  const y0 = P.y;
  run(g, 2);
  check('standing still stays put', Math.abs(P.y - y0) < 0.01 && P.onGround);

  // walk
  const x0 = P.x, z0 = P.z;
  g.ctl.y = -1;
  run(g, 3);
  g.ctl.y = 0;
  run(g, 0.5);
  const walked = Math.hypot(P.x - x0, P.z - z0);
  check('walking forward covers ground (auto jump over steps)', walked > 8 && Number.isFinite(P.y), `${walked.toFixed(1)} blocks in 3 s`);

  // mine: look straight down and hold B
  flatSpot(d);
  run(g, 0.3);
  P.pitch = -Math.PI / 2 + 0.01;
  const bx = Math.floor(P.x), by = Math.floor(P.y) - 1, bz = Math.floor(P.z);
  const below = d.world.get(bx, by, bz);
  d.give(toolId('shovel', 1), 1);
  P.hand = P.inv.findIndex((s) => s && s.id === toolId('shovel', 1));
  g.ctl.held = new Set(['b']);
  let secs = 0;
  while (d.world.get(bx, by, bz) === below && secs < 5) { run(g, 0.1); secs += 0.1; }
  g.ctl.held = new Set();
  const dirtId = BLOCKS[below].drop;
  check('holding B digs the block underfoot, and it goes in the bag', d.world.get(bx, by, bz) !== below && countItem(P.inv, dirtId) > 0, `${BLOCKS[below].name} in ${secs.toFixed(1)} s`);
  run(g, 1);

  // place: look at the ground ahead and press X with planks
  flatSpot(d);
  run(g, 0.3);
  d.give(B.ashplanks, 10);
  P.hand = P.inv.findIndex((s) => s && s.id === B.ashplanks);
  P.yaw = 0; P.pitch = -0.7;
  const before = countItem(P.inv, B.ashplanks);
  g.tap('x');
  run(g, 0.1);
  const placed = d.S.stats.placed;
  check('X places the held block', placed === 1 && countItem(P.inv, B.ashplanks) === before - 1);

  // fall damage
  flatSpot(d);
  P.y += 12; P.vy = 0; P.fallPeak = null; P.hp = 20;
  run(g, 3);
  check('a 12-block fall hurts', P.hp < 20 && P.hp > 5, `health ${P.hp} / 20`);

  // hunger: sprint for a while
  P.hp = 20; P.food = 20; P.exhaust = 0;
  g.ctl.y = -1; g.ctl.x = 0;
  const f0 = P.food;
  for (let i = 0; i < 20; i++) { run(g, 1); if (Math.abs(P.vx) + Math.abs(P.vz) < 0.5) P.yaw += 1; }
  g.ctl.y = 0;
  check('sprinting makes you hungry', P.food < f0, `food ${f0} → ${P.food}`);
  // eating
  P.food = 10;
  d.give(I.roast, 1);
  P.hand = P.inv.findIndex((s) => s && s.id === I.roast);
  g.tap('x');
  check('eating roast meat fills you up', P.food === 18, `food ${P.food}`);
  // starving stops at one heart
  P.food = 0; P.hp = 6;
  run(g, 30);
  check('starving hurts but never kills', P.hp === 1, `health ${P.hp}`);
  P.food = 20;
  run(g, 20);
  check('a full stomach heals', P.hp > 3, `health ${P.hp}`);
}

// ---------------------------------------------------------------- creatures
{
  const g = await startGame();
  const d = g.debug, P = d.S.player;
  flatSpot(d);
  d.setTime(0.75);       // midnight
  run(g, 0.5);
  P.hp = 20;
  const m = d.spawnMob('shambler', P.x + 6, P.y, P.z);
  d.S.mobs.push(m);
  let t = 0;
  while (P.hp === 20 && t < 15) { run(g, 0.1); t += 0.1; }
  check('a Shambler comes for you at night and hits', P.hp < 20, `hit after ${t.toFixed(1)} s`);
  // fight back with an iron sword
  d.give(toolId('sword', 4), 1);
  P.hand = P.inv.findIndex((s) => s && s.id === toolId('sword', 4));
  g.ctl.held = new Set(['b']);
  t = 0;
  while (d.S.mobs.includes(m) && m.hp > 0 && t < 15) {
    P.yaw = Math.atan2(-(m.x - P.x), -(m.z - P.z));
    P.pitch = Math.atan2(m.y + 1 - (P.y + 1.62), Math.hypot(m.x - P.x, m.z - P.z));
    run(g, 0.1); t += 0.1;
    P.hp = Math.max(P.hp, 10);
  }
  g.ctl.held = new Set();
  check('an iron sword brings it down', m.hp <= 0, `in ${t.toFixed(1)} s, kills ${d.S.stats.kills}`);
  // hit an animal and keep B held: the view follows it as it runs
  d.S.mobs.length = 0;
  d.setTime(0.25);
  P.hand = P.inv.findIndex((s) => !s);                  // bare hands: it survives the first hits
  const a = d.spawnMob('tusker', P.x, P.y, P.z - 2.2);
  a.hp = 99;
  d.S.mobs.push(a);
  P.yaw = 0; P.pitch = Math.atan2(a.y + a.h * 0.55 - (P.y + 1.62), 2.2); P.attackT = 0;
  g.ctl.held = new Set(['b']);
  run(g, 0.2);
  const hitOnce = a.hp < 99;
  // it bolts sideways (pushed here, so the test doesn't depend on how it flees)
  let worst = 0;
  for (let i = 0; i < 60; i++) {
    a.x += 0.06; a.z -= 0.02; run(g, 1 / 60);
    if (i > 20) {
      const want = Math.atan2(-(a.x - P.x), -(a.z - P.z));
      worst = Math.max(worst, Math.abs(((want - P.yaw + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI));
    }
  }
  const lockedOn = !!P.foe;
  g.ctl.held = new Set(); run(g, 0.05);
  const yawLet = P.yaw; a.x += 2; run(g, 0.5);
  check('holding B after hitting an animal keeps facing it as it runs; letting go stops', hitOnce && lockedOn && worst < 0.12 && !P.foe && P.yaw === yawLet, `hit ${hitOnce}, worst ${worst.toFixed(3)} rad, let go: ${!P.foe}`);
  d.S.opts.track = false;
  Object.assign(a, { x: P.x, y: P.y, z: P.z - 2.2, vx: 0, vy: 0, vz: 0, hp: 99, hurtT: 0, fleeT: 0 }); P.yaw = 0; P.attackT = 0;
  P.pitch = Math.atan2(a.y + a.h * 0.55 - (P.y + 1.62), 2.2);
  g.ctl.held = new Set(['b']); run(g, 0.2);
  const hit2 = a.hp < 99, foe2 = P.foe;
  g.ctl.held = new Set();
  d.S.opts.track = true;
  check('Face what you hit: Off leaves the view alone', hit2 && !foe2, `hit ${hit2}, following ${!!foe2}`);
  // spawning
  d.S.mobs.length = 0;
  run(g, 20);
  const hostile = d.S.mobs.filter((x) => ['shambler', 'skitter', 'spitter'].includes(x.type)).length;
  check('creatures spawn in the dark', hostile > 0, `${d.S.mobs.length} creatures: ${[...new Set(d.S.mobs.map((x) => x.type))].join(', ')}`);
  // dying and waking up (clear the creatures first: one may have just hit you, and a hit
  // leaves half a second when nothing else can)
  d.S.mobs.length = 0; P.hurtT = 0;
  P.hp = 2;
  d.hurtPlayer(5, null, g.k, { armor: false });
  check('running out of health ends in the wake-up screen', d.S.phase === 'dead');
  run(g, 1.5); d.S.mobs.length = 0; g.tap('a'); run(g, 0.5);
  check('pressing A wakes you, healed', d.S.phase === 'play' && P.hp === 20);
}

// ---------------------------------------------------------------- world rules
{
  const g = await startGame();
  const d = g.debug, w = d.world, P = d.S.player;
  const [x, y, z] = flatSpot(d);
  run(g, 0.3);
  // sand falls
  const sx = x + 2, sz = z + 2;
  w.set(sx, y + 1, sz, B.stone); w.set(sx, y + 2, sz, B.sand);
  w.set(sx, y + 1, sz, 0);
  check('sand falls when the block under it goes', w.get(sx, y + 1, sz) === B.sand && w.get(sx, y + 2, sz) === 0);
  // a torch on a wall drops when the wall goes
  w.set(x - 2, y + 1, z, B.stone);
  P.hand = 0; P.inv[0] = { id: B.torch, n: 4 };
  const ok = d.place({ x: x - 2, y: y + 1, z, id: B.stone, face: [1, 0, 0], hitY: 0.5 }, g.k);
  const tm = w.getMeta(x - 1, y + 1, z);
  w.set(x - 2, y + 1, z, 0);
  check('wall torch hangs on its wall and drops when it goes', ok && tm > 0 && w.get(x - 1, y + 1, z) === 0 && countItem(P.inv, B.torch) === 4);
  // doors
  P.inv[0] = { id: I.door, n: 1 };
  const placedDoor = d.place({ x: x + 2, y, z: z - 2, id: w.get(x + 2, y, z - 2), face: [0, 1, 0], hitY: 1 }, g.k);
  const lo = w.get(x + 2, y + 1, z - 2), hi = w.get(x + 2, y + 2, z - 2);
  d.interact({ x: x + 2, y: y + 1, z: z - 2, id: B.doorlo }, g.k);
  const open = (w.getMeta(x + 2, y + 1, z - 2) & 4) && (w.getMeta(x + 2, y + 2, z - 2) & 4);
  check('a door is two blocks tall and opens', placedDoor && lo === B.doorlo && hi === B.doorhi && !!open);
  // water flows into a hole next to it
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) w.set(x + i, y, z + 3 + j, 0);
  w.set(x - 1, y, z + 3, B.water, 0);
  run(g, 4);
  let wet = 0;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (w.get(x + i, y, z + 3 + j) === B.water) wet++;
  check('water flows into a hole', wet >= 5, `${wet}/9 cells wet`);
  // drowning
  const [px, py, pz] = [Math.floor(P.x), Math.floor(P.y), Math.floor(P.z)];
  for (let i = 0; i < 3; i++) w.set(px, py + i, pz, B.water, 0, { quiet: true });
  w.set(px, py + 3, pz, B.stone, 0, { quiet: true });
  Object.assign(P, { x: px + 0.5, y: py, z: pz + 0.5, vx: 0, vz: 0, hp: 20 });
  run(g, 20);
  check('underwater you run out of air, then take damage', P.hp < 20 && P.air === 0, `air ${P.air}, health ${P.hp}`);
}

// ---------------------------------------------------------------- saving
{
  const g = await startGame();
  const d = g.debug, P = d.S.player;
  flatSpot(d);
  d.give(B.torch, 7);
  P.hp = 13; P.yaw = 1.25; d.S.day = 3;
  const data = JSON.parse(JSON.stringify(g.game.save(g.k)));
  const g2 = await loadGame('cragmoor');
  g2.game.init(g2.k);
  g2.game.load(data, g2.k);
  for (let i = 0; i < 20; i++) g2.game.update(1 / 60, g2.k);
  const Q = g2.debug.S.player;
  check('save and load bring back the world, player and bag', g2.debug.S.seed === SEED && Q.hp === 13 && Q.yaw === 1.25 && countItem(Q.inv, B.torch) === 7 && g2.debug.S.day === 3 && Math.abs(Q.x - P.x) < 0.01);
  let threw = false;
  try { g2.game.load({ nonsense: 1 }, g2.k); } catch { threw = true; }
  check('a broken save is refused', threw);
}

// ---------------------------------------------------------------- touching the screen
{
  const g = await startGame();
  const d = g.debug, S = d.S, P = S.player;
  // one tap at game pixel (x, y): down on one step, up on the next
  const touch = (x, y) => {
    g.ctl.ptr = { x, y, down: true, pressed: true, released: false }; g.game.update(1 / 60, g.k);
    g.ctl.ptr = { x, y, down: false, pressed: false, released: true }; g.game.update(1 / 60, g.k);
    g.ctl.ptr = null;
  };
  touch(70 + 4 * 20 + 10, 215);
  check('tapping a hotbar slot holds it', P.hand === 4, `hand ${P.hand}`);
  touch(70 + 4 * 20 + 10, 215);
  check('tapping the held slot again opens the bag', S.ui?.screen === 'bag');
  // tabs: Bag, Craft, Options, Together (46 wide, 2 apart)
  touch(160 - 4 * 24 + 2 * 48 + 23, 48);
  check('tapping the Options tab switches to it', S.ui?.screen === 'options');
  const inv0 = S.opts.invert;
  touch(150, 64 + 4 * 11.5);
  check('tapping the Invert look row changes it', S.opts.invert === !inv0);
  touch(150, 64 + 4 * 11.5);
  touch(302, 48);
  check('tapping ✕ closes the screen', S.ui === null);
  g.tap('y'); g.tap('b');
  check('B closes the screen too', S.ui === null);
  g.tap('y'); touch(20, 200);
  check('tapping the game outside the screen closes it', S.ui === null);
  g.tap('y'); touch(150, 100);
  check('tapping inside the screen keeps it open', S.ui?.screen === 'bag');
  g.tap('b');
  // crafting by touch: tap the picked recipe (or the Craft button) to make it
  d.give(B.ashlog, 2);
  g.tap('select');
  const c0 = S.stats.crafted || 0;
  touch(90, 60 + 8);                                   // row 0 is already picked: makes it
  touch(240, 177);                                     // the Craft button
  check('tapping a recipe and the Craft button craft', S.ui?.screen === 'craft' && (S.stats.crafted || 0) === c0 + 2, `crafted ${(S.stats.crafted || 0) - c0}`);
  g.tap('b');
}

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
  tapAt(160, 176);
  const c2 = g3.debug.S.creative;
  g3.tap('right');
  const p3 = g3.debug.S.peaceful && !g3.debug.S.creative;
  g3.tap('right');
  const c3 = g3.debug.S.creative, ph = g3.debug.S.phase;
  g3.tap('a'); for (let i = 0; i < 30; i++) g3.game.update(1 / 60, g3.k);
  check('New Creative game, and the title cycles Survival / Peaceful / Creative', c1 && !c2 && p3 && c3 && ph === 'title' && g3.debug.S.phase === 'play' && g3.debug.S.creative, `${c1} ${c2} ${p3} ${c3} ${ph}→${g3.debug.S.phase}`);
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
  const tx = (i) => 160 - 5 * 21 + i * 42 + 20;           // Bag, Items, Craft, Options, Together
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
  touch(150, 64 + 11 * 10.2);       // 13 rows: they sit closer together
  const t1 = S.time;
  touch(150, 64 + 12 * 10.2);
  const t2 = S.time;
  run(g, 3);
  check('Creative: Time steps an hour and the day cycle stops', Math.abs(t1 - (0.25 + 1 / 24)) < 1e-3 && S.timeLock && S.time === t2, `time ${t1.toFixed(4)}, then ${t2.toFixed(4)} → ${S.time.toFixed(4)}`);
  touch(150, 64 + 10 * 10.2);
  check('Game mode back to Survival', S.creative === false && !P.flying && !S.timeLock && rows.length === 13);
  // saved with the world
  S.creative = true; S.timeLock = true;
  const data = g.game.save();
  const g2 = await loadGame('cragmoor');
  g2.debug.reset(g2.k, SEED);
  g2.game.load(data, g2.k);
  check('Creative mode and the stopped clock are saved with the world', g2.debug.S.creative === true && g2.debug.S.timeLock === true);
}

// ---------------------------------------------------------------- farming
{
  const g = await loadGame('cragmoor');
  g.debug.reset(g.k, SEED);
  for (let i = 0; i < 10; i++) g.game.update(1 / 60, g.k);
  g.tap('a');
  run(g, 0.5);
  const d = g.debug, S = d.S, P = S.player, w = d.world;
  S.setMode('peaceful');         // farming runs for minutes: no monsters to end it at night
  const hold = (id, n = 1) => { d.give(id, n); P.hand = P.inv.findIndex((s) => s && s.id === id); run(g, 0.05); };
  const [fx, fy, fz] = flatSpot(d);
  run(g, 0.3);
  // till the ground underfoot's neighbour and plant it
  const tx = Math.floor(P.x), tz = Math.floor(P.z) - 2;
  P.yaw = 0; P.pitch = -0.9;
  run(g, 0.05);
  const aim = S.target;
  hold(I.hoe);
  g.tap('x');
  const soil = aim && w.get(aim.x, aim.y, aim.z) === B.farmland;
  check('a hoe tills turf into soil', soil, aim ? `${BLOCKS[aim.id].name} at ${aim.x},${aim.y},${aim.z} → ${BLOCKS[w.get(aim.x, aim.y, aim.z)].name}` : 'nothing aimed at');
  hold(I.seeds, 4);
  run(g, 0.05);
  g.tap('x');
  const key = aim && `${aim.x},${aim.y + 1},${aim.z}`;
  check('seeds plant on the soil and start growing', soil && w.get(aim.x, aim.y + 1, aim.z) === B.grain0 && S.growers[key] > 0, key && `${BLOCKS[w.get(aim.x, aim.y + 1, aim.z)].name}, next stage in ${Math.round(S.growers[key])} s`);
  // let it grow: a few stages
  let t = 0;
  while (soil && w.get(aim.x, aim.y + 1, aim.z) !== B.grain3 && t < 400) { run(g, 1); t++; }
  check('grain grows ripe in a few minutes', soil && w.get(aim.x, aim.y + 1, aim.z) === B.grain3 && t > 60 && t < 300, `${t} s`);
  const grain0 = countItem(P.inv, I.grain);
  hold(B.ashplanks, 1);       // anything in hand: tapping a ripe crop picks it
  P.pitch = -0.75;
  run(g, 0.05);
  const onCrop = S.target && S.target.id === B.grain3;
  g.tap('x');
  check('tapping ripe grain picks it and plants it again', onCrop && countItem(P.inv, I.grain) > grain0 && w.get(aim.x, aim.y + 1, aim.z) === B.grain0 && S.growers[key] > 0,
    `aimed at ${S.target ? BLOCKS[S.target.id].name : '-'}; grain ${grain0} → ${countItem(P.inv, I.grain)}`);
  const seeds0 = countItem(P.inv, I.seeds);
  if (soil) d.breakBlock({ ...aim, id: B.farmland }, g.k);
  check('breaking the soil pops the crop off (its seed comes back)', soil && w.get(aim.x, aim.y + 1, aim.z) === 0 && countItem(P.inv, I.seeds) > seeds0);
  check('the crop tells you what it is', BLOCKS[B.grain3].crop.next == null && BLOCKS[B.grain0].crop.next === B.grain1);

  // a pen: a ring of fences with a gate, on flat ground
  const [cx, gy0, cz] = flatSpot(d);
  const gy = gy0 + 1;
  const ring = new Set();
  for (let i = -3; i <= 3; i++) for (const [x, z] of [[cx + i, cz - 3], [cx + i, cz + 3], [cx - 3, cz + i], [cx + 3, cz + i]]) ring.add(`${x},${z}`);
  for (const r of ring) { const [x, z] = r.split(',').map(Number); w.set(x, gy, z, x === cx && z === cz + 3 ? B.gate : B.fence, 0); }
  for (let z = cz - 2; z <= cz + 2; z++) for (let x = cx - 2; x <= cx + 2; x++) if (w.get(x, gy, z) > 0 && !SOLID[w.get(x, gy, z)]) w.set(x, gy, z, 0, 0);
  const corner = w.getMeta(cx - 3, gy, cz - 3);
  check('fences join their neighbours', w.get(cx - 3, gy, cz - 3) === B.fence && (corner & 6) === 6, `corner links ${corner.toString(2)}`);
  S.mobs = S.mobs.filter((m) => m.kept);
  const cow = d.spawnMob('cow', cx + 0.5, gy, cz + 0.5), cow2 = d.spawnMob('cow', cx + 1.5, gy, cz - 0.5), hen = d.spawnMob('hen', cx - 1.5, gy, cz + 0.5);
  for (const m of [cow, cow2, hen]) { m.kept = true; S.mobs.push(m); }
  // let them wander for two minutes, well away from the player
  Object.assign(P, { x: cx + 0.5, z: cz - 12.5, y: w.surface(cx, cz - 13) + 1, vx: 0, vz: 0 });
  for (const m of [cow, cow2, hen]) m.think = 0;
  let escaped = 0;
  for (let i = 0; i < 120; i++) { run(g, 1); for (const m of [cow, cow2, hen]) if (Math.abs(m.x - cx - 0.5) > 3.2 || Math.abs(m.z - cz - 0.5) > 3.2) escaped++; for (const m of [cow, cow2, hen]) if (Math.random() < 0.3) { m.wx = Math.sign(Math.random() - 0.5); m.wz = 0; m.think = 3; } }
  check('fenced animals stay in their pen (they can’t jump a fence)', escaped === 0 && [cow, cow2, hen].every((m) => S.mobs.includes(m)), `${escaped} seconds outside`);
  // the gate
  const gyy = w.get(cx, gy, cz + 3) === B.gate ? gy : -1, gm0 = w.getMeta(cx, gy, cz + 3);
  d.interact({ id: B.gate, x: cx, y: gyy, z: cz + 3 }, g.k);
  const open = w.getMeta(cx, gyy, cz + 3) & 4;
  d.interact({ id: B.gate, x: cx, y: gyy, z: cz + 3 }, g.k);
  check('tapping a gate opens and shuts it', gyy > 0 && open && !(w.getMeta(cx, gyy, cz + 3) & 4), `gate at y ${gyy}, meta ${gm0}`);

  // luring: hold grain near a wild cow and it follows
  const back = { x: P.x, y: P.y, z: P.z };
  P.x += 30; P.y += 20; P.vy = 0;          // away from the pen
  run(g, 2);
  flatSpot(d);
  run(g, 0.3);
  // a wild cow on dry ground a few blocks off, about level with you
  let wild = null;
  for (let a = 0; a < 16 && !wild; a++) {
    const x = Math.floor(P.x + Math.cos(a / 16 * 6.28) * 6), z = Math.floor(P.z + Math.sin(a / 16 * 6.28) * 6), y = w.surface(x, z);
    if ([B.turf, B.dirt, B.sand].includes(w.get(x, y, z)) && Math.abs(y + 1 - P.y) < 1.1) wild = d.spawnMob('cow', x + 0.5, y + 1, z + 0.5);
  }
  if (wild) S.mobs.push(wild);
  else check('found dry ground for a cow', false);
  hold(I.grain, 20);
  const d0 = Math.hypot(wild.x - P.x, wild.z - P.z);
  run(g, 8);
  const d1 = Math.hypot(wild.x - P.x, wild.z - P.z);
  check('holding grain, a cow follows you (and is kept from then on)', d1 < 3.5 && d1 < d0 && wild.kept, `${d0.toFixed(1)} → ${d1.toFixed(1)} blocks`);

  Object.assign(P, back, { vx: 0, vy: 0, vz: 0 });      // back by the pen
  run(g, 1);
  // breeding: feed two cows and they have a calf
  const slot = () => P.inv[P.hand];
  const r1 = d.feedAnimal(cow, slot(), g.k), r2 = d.feedAnimal(cow2, slot(), g.k);
  check('feeding a cow its grain puts it in the mood', r1 && r2 && cow.love > 0 && cow2.love > 0);
  hold(B.ashplanks, 1);
  let calf = null;
  for (let i = 0; i < 300 && !calf; i++) { run(g, 0.1); calf = S.mobs.find((m) => m.type === 'cow' && m.baby > 0); }
  check('two fed cows pair up and a calf is born', !!calf && calf.kept && cow.breedT > 0 && calf.h < cow.h, calf ? `calf ${calf.h.toFixed(2)} tall` : 'no calf');
  if (calf) { calf.baby = 1; run(g, 1.1); }
  check(`a calf grows up (in ${GROW_UP / 60} minutes)`, calf && calf.baby === 0 && calf.h === cow.h);
  hold(I.grain, 1);
  check('a parent isn’t hungry again straight away', d.feedAnimal(cow, slot(), g.k) && cow.love === 0);

  // eggs: a hen lays one, and walking over it picks it up
  hen.layT = 0.05;
  run(g, 0.2);
  const egg = S.loose.find((l) => l.item === I.egg);
  check('a hen lays an egg', !!egg);
  const eggs0 = countItem(P.inv, I.egg);
  if (egg) Object.assign(P, { x: egg.x, z: egg.z, y: egg.y, vx: 0, vz: 0 });
  run(g, 1);
  check('walking over an egg picks it up', countItem(P.inv, I.egg) === eggs0 + 1 && !S.loose.includes(egg));
  // throwing eggs: now and then a chick hatches
  hold(I.egg, 15);
  flatSpot(d);
  run(g, 0.3);
  P.pitch = -0.6;
  const chicks0 = S.mobs.filter((m) => m.type === 'hen' && m.baby > 0).length;
  const rnd = Math.random;
  Math.random = () => 0.05;
  try { d.throwEgg(g.k); run(g, 1.5); } finally { Math.random = rnd; }
  const chicks = S.mobs.filter((m) => m.type === 'hen' && m.baby > 0).length;
  check('a thrown egg can hatch a chick', chicks === chicks0 + 1 && !S.eggs.length, `${chicks0} → ${chicks} chicks`);

  // kept animals and eggs on the ground are saved with the world
  hen.layT = 0.05; Object.assign(P, { x: hen.x + 20, z: hen.z });
  run(g, 0.3);
  const kept = S.mobs.filter((m) => m.kept).length, loose = S.loose.length;
  const data = g.game.save();
  const g2 = await loadGame('cragmoor');
  g2.debug.reset(g2.k, SEED);
  g2.game.load(JSON.parse(JSON.stringify(data)), g2.k);
  const S2 = g2.debug.S;
  check('kept animals (babies too) and eggs lying about are saved with the world',
    kept >= 5 && S2.mobs.filter((m) => m.kept).length === kept && S2.loose.length === loose && loose > 0 && S2.mobs.some((m) => m.baby > 0),
    `${kept} animals, ${loose} eggs`);
  // recipes
  const inv = newBag();
  addItem(inv, I.grain, 5); addItem(inv, I.sweetroot, 2); addItem(inv, I.egg, 1);
  const pie = recipeList(inv, new Set(['bench'])).find((x) => x.r.out === I.pie);
  const bread = recipeList(inv, new Set(['bench'])).find((x) => x.r.out === I.bread);
  check('bread from grain, and a root pie from roots, grain and an egg', pie?.have && bread?.have);
}

// ---------------------------------------------------------------- pets, horses, boats, trees, time
{
  const g = await startGame();
  const d = g.debug, S = d.S, P = S.player, w = d.world;
  const hooks = d.mobHooks();
  flatSpot(d);
  run(g, 0.3);
  const near = (type, dx = 3) => { const m = d.spawnMob(type, P.x + dx, P.y, P.z); S.mobs.push(m); return m; };
  const hold = (id, n) => { P.inv[P.hand] = { id, n }; };
  S.mobs = S.mobs.filter((m) => !MOBS[m.type].hostile);

  // pigs
  const pig = near('pig');
  hold(I.sweetroot, 5);
  check('pigs are farm animals that eat sweetroot', d.feedAnimal(pig, P.inv[P.hand], g.k) && pig.love > 0 && pig.kept);
  S.mobs = S.mobs.filter((m) => m !== pig);

  // a wild dog leaves you alone, until you hit it
  const dog = near('dog');
  P.hp = 20;
  run(g, 3);
  check('a wild dog doesn’t hurt you', P.hp === 20);
  damageMob(S, dog, 1, P, hooks);
  let t = 0;
  while (P.hp === 20 && t < 6) { run(g, 0.1); t += 0.1; }
  check('hit a dog and it bites back', P.hp < 20 && dog.foe === P, `hp ${P.hp}`);
  S.mobs = S.mobs.filter((m) => m !== dog);
  P.hp = 20; P.hurtT = 0;

  // taming: a few bits of meat
  const pup = near('dog');
  hold(I.rawmeat, 10);
  let feeds = 0;
  while (!pup.tame && feeds < 5) { d.feedAnimal(pup, P.inv[P.hand], g.k); feeds++; }
  check('raw meat tames a dog in three feeds at most', pup.tame && feeds <= 3, `${feeds} feeds`);
  // it follows you
  hold(B.ashplanks, 1);
  const home = [P.x, P.y, P.z];
  const far = flatSpot(d);
  void far;
  const away = Math.hypot(pup.x - P.x, pup.z - P.z);
  run(g, 8);
  const close = Math.hypot(pup.x - P.x, pup.z - P.z);
  check('a tame dog follows you', close < 4.5, `${away.toFixed(1)} → ${close.toFixed(1)} blocks`);
  // and goes for whatever hurts you
  const foe = near('shambler', 2.5);
  d.hurtPlayer(2, foe, g.k);
  const hp0 = foe.hp;
  t = 0;
  while (foe.hp === hp0 && t < 5) { run(g, 0.1); t += 0.1; }
  check('a tame dog goes for what hurt you', pup.foe === foe || foe.hp < hp0, `shambler ${hp0} → ${foe.hp}`);
  S.mobs = S.mobs.filter((m) => !MOBS[m.type].hostile);
  P.hp = 20; P.hurtT = 0;
  const cat = near('cat');
  hold(I.egg, 5);
  let cfeeds = 0;
  while (!cat.tame && cfeeds < 4) { d.feedAnimal(cat, P.inv[P.hand], g.k); cfeeds++; }
  check('eggs or raw meat tame a cat', cat.tame && cfeeds <= 2);

  // horses: apples, then a saddle, then ride
  S.mobs = S.mobs.filter((m) => m.type !== 'dog' && m.type !== 'cat');
  flatSpot(d);
  run(g, 0.2);
  const horse = near('horse', 2);
  hold(I.saddle, 1);
  d.feedAnimal(horse, P.inv[P.hand], g.k);
  check('an untamed horse won’t take a saddle', !horse.saddled && P.inv[P.hand]?.id === I.saddle);
  hold(I.apple, 10);
  let hfeeds = 0;
  while (!horse.tame && hfeeds < 5) { d.feedAnimal(horse, P.inv[P.hand], g.k); hfeeds++; }
  hold(I.saddle, 1);
  d.feedAnimal(horse, P.inv[P.hand], g.k);
  check('apples tame a horse, and then it takes a saddle', horse.tame && horse.saddled && hfeeds <= 3 && !P.inv[P.hand]);
  check('X on a saddled horse: you ride it', d.mount(horse) && P.riding === horse);
  const hx = horse.x, hz = horse.z;
  P.yaw = 0; g.ctl.y = -1;
  run(g, 2.5);
  g.ctl.y = 0;
  const rode = Math.hypot(horse.x - hx, horse.z - hz);
  check('riding: the stick drives the horse, fast', rode > 8 && Math.abs(P.x - horse.x) < 0.01 && P.y > horse.y + 0.9, `${rode.toFixed(1)} blocks in 2.5 s`);
  g.tap('x');
  check('X gets you off', !P.riding && !horse.rider && !horse.ride);
  // saved: tame and saddled
  const pack = packAnimals([horse]);
  const back = unpackAnimals(JSON.parse(JSON.stringify(pack)))[0];
  check('a tame, saddled horse is saved that way', back.tame && back.saddled);

  // boats float, carry you on water, and come back as an item when broken
  // deep water (the top water block is SEA - 1), found from the terrain shape, then loaded
  let lake = null;
  for (let r = 0; r < 1500 && !lake; r += 12) for (let a = 0; a < 32 && !lake; a++) {
    const x = Math.floor(P.x + Math.cos(a / 32 * 6.28) * r), z = Math.floor(P.z + Math.sin(a / 32 * 6.28) * r);
    let ok = true;
    for (let dz = -10; dz <= 10 && ok; dz += 5) for (let dx = -10; dx <= 10 && ok; dx += 5) if (column(S.seed, x + dx, z + dz).h > SEA - 4) ok = false;
    if (ok) lake = [x, z];
  }
  check('found open water for the boat', !!lake);
  if (lake) {
    Object.assign(P, { x: lake[0] + 0.5, y: SEA + 2, z: lake[1] + 0.5, vx: 0, vy: 0, vz: 0, fallPeak: null, frozen: true });
    for (let j = 0; j < 300 && P.frozen; j++) run(g, 0.05);
    run(g, 0.5);
    const boat = d.spawnMob('boat', lake[0] + 0.5, SEA + 0.5, lake[1] + 0.5, { kept: true });
    S.mobs.push(boat);
    run(g, 3);
    check('a boat floats on the water', w.get(boat.x, SEA - 1, boat.z) === B.water && boat.y > SEA - 0.7 && boat.y < SEA + 0.6, `y ${boat.y.toFixed(2)} (water surface ${SEA})`);
    d.mount(boat);
    const bx = boat.x, bz = boat.z;
    P.yaw = 0; g.ctl.y = -1;
    run(g, 1.5);
    g.ctl.y = 0;
    const rowed = Math.hypot(boat.x - bx, boat.z - bz);
    check('in a boat the stick rows you across the water', P.riding === boat && rowed > 4 && boat.y > SEA - 0.7, `${rowed.toFixed(1)} blocks`);
    d.dismount();
    const boats0 = countItem(P.inv, I.boat);
    Object.assign(P, { x: boat.x + 1, z: boat.z });
    for (let i = 0; i < 6 && boat.hp > 0; i++) damageMob(S, boat, 1, P, hooks);
    check('break a boat and you get it back', countItem(P.inv, I.boat) === boats0 + 1);
  }
  const rb = recipeList(Object.assign(newBag(), {}), new Set(['bench']));
  void rb;
  const bag = newBag(); addItem(bag, B.ashplanks, 5); addItem(bag, I.hide, 5); addItem(bag, I.iron, 1);
  const list = recipeList(bag, new Set(['bench']));
  check('a boat from planks and a saddle from hide at the workbench', list.find((x) => x.r.out === I.boat)?.have && list.find((x) => x.r.out === I.saddle)?.have);

  // chop a tree down and its leaves wither, dropping saplings and crabapples (back on land)
  Object.assign(P, { x: home[0], y: home[1] + 1, z: home[2], vx: 0, vy: 0, vz: 0, fallPeak: null, frozen: true });
  for (let j = 0; j < 300 && P.frozen; j++) run(g, 0.05);
  const [fx, fy, fz] = flatSpot(d);
  const tx = fx + 2, tz = fz + 2;
  d.growTree(tx, fy + 1, tz, false);
  const logs = [];
  for (let y = fy + 1; y < fy + 12; y++) if (w.get(tx, y, tz) === B.ashlog) logs.push(y);
  const leaves = () => { let n = 0; for (let y = fy; y < fy + 14; y++) for (let z = tz - 4; z <= tz + 4; z++) for (let x = tx - 4; x <= tx + 4; x++) if (w.get(x, y, z) === B.ashleaves) n++; return n; };
  const l0 = leaves();
  S.loose = [];
  for (const y of logs) { w.set(tx, y, tz, 0, 0); d.logGone(tx, y, tz); }
  const rnd = Math.random;
  let i = 0;
  Math.random = () => [0.02, 0.08, 0.5][i++ % 3];
  try { run(g, 14); } finally { Math.random = rnd; }
  const items = new Set(S.loose.map((l) => l.item));
  check('cut a tree down and its leaves wither away', l0 > 10 && leaves() === 0, `${l0} → ${leaves()} leaves`);
  check('withering leaves drop saplings and crabapples', items.has(I.apple) && items.has(B.ashsapling), [...items].join(','));

  // fast forward
  S.fast = 16;
  const t0 = S.time;
  run(g, 1);
  const ff = (S.time - t0 + 1) % 1;
  S.fast = 1;
  const t1 = S.time;
  run(g, 1);
  const n1 = (S.time - t1 + 1) % 1;
  check('fast forward 16× runs the day 16 times as fast', Math.abs(ff / n1 - 16) < 0.5, `${(ff / n1).toFixed(1)}×`);

  // grow while away: off by default; on, crops count the time the game was closed
  check('Grow while away is off by default', S.opts.growAway === false);
  const [cx, cy, cz] = flatSpot(d);
  run(g, 0.2);
  const key = `${cx + 2},${cy + 1},${cz}`;
  w.set(cx + 2, cy, cz, B.farmland, 0); w.set(cx + 2, cy + 1, cz, B.grain0, 0);
  S.growers = { [key]: 60 };
  const saved = JSON.parse(JSON.stringify(g.game.save()));
  saved.savedAt = Date.now() - 3600 * 1000;
  const left = [];
  for (const on of [false, true]) {
    const g2 = await loadGame('cragmoor');
    g2.debug.reset(g2.k, SEED);
    g2.debug.S.opts.growAway = on;
    g2.game.load(JSON.parse(JSON.stringify(saved)), g2.k);
    left.push(g2.debug.S.growers[key]);
  }
  check('with it off, crops wait while the game is closed', left[0] === 60, String(left[0]));
  check('with it on, an hour closed counts against the crop', Math.abs(left[1] - (60 - 3600)) < 5, String(left[1]));
  // an overdue crop catches up several stages at once
  S.opts.growAway = true;
  S.growers[key] = -3500;
  run(g, 0.5);
  check('an overdue crop grows ripe straight away', w.get(cx + 2, cy + 1, cz) === B.grain3, BLOCKS[w.get(cx + 2, cy + 1, cz)]?.key);
  S.opts.growAway = false;
}

// ---------------------------------------------------------------- options
{
  const g = await loadGame('cragmoor');
  g.store.opts = { invert: true, autoJump: false, sens: 7, coords: true, fps: true };        // saved by an older version
  g.debug.reset(g.k, SEED);
  const o = g.debug.S.opts;
  check('Invert look off, Auto jump on and Debug info off by default, even with older saved options', o.invert === false && o.autoJump === true && o.sens === 7 && o.shaders === true && o.debug === false && !('coords' in o) && !('fps' in o));
}

done();
