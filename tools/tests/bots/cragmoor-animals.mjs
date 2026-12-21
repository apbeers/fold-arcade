// Cragmoor checks, in plain Node: pets, horses, boats, trees, fast forward and growing while away.
// Shared helpers: tools/tests/lib/cragmoor.mjs. All Cragmoor bots: tools/tests/run.sh cragmoor
//
//   node tools/tests/bots/cragmoor-animals.mjs

import { loadGame, check, done } from '../lib/kit-stub.mjs';
import { GROW_UP, MOBS, damageMob, packAnimals, unpackAnimals } from '../../../games/cragmoor/mobs.js';
import { generateChunk, column } from '../../../games/cragmoor/gen.js';
import { meshChunk, buildRegion, computeLight } from '../../../games/cragmoor/mesh.js';
import { B, I, BLOCKS, ITEMS, RECIPES, CHUNK, HEIGHT, SEA, toolId, TAGS, SOLID } from '../../../games/cragmoor/defs.js';
import { craft, countItem, recipeList, newBag, addItem } from '../../../games/cragmoor/inventory.js';
import { SEED, startGame, run, flatSpot } from '../lib/cragmoor.mjs';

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
    const bobbing = S.loose.find((l) => l.item === I.boat);
    run(g, 1.5);
    check('break a boat and it floats there, to pick back up', !!bobbing && bobbing.y > SEA - 1.2 && countItem(P.inv, I.boat) === boats0 + 1, bobbing ? `floating at ${bobbing.y.toFixed(2)}` : 'nothing dropped');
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
  // each withering leaf rolls its drop in turn: a crabapple, a sapling, nothing (the real drop table, fed
  // these numbers; everything else keeps its own random numbers, so they can't shift the turns)
  const leafBlock = (await g.own('defs.js')).BLOCKS[B.ashleaves], realDrop = leafBlock.drop;
  let i = 0;
  leafBlock.drop = () => realDrop(() => [0.02, 0.08, 0.5][i++ % 3]);
  try { run(g, 14); } finally { leafBlock.drop = realDrop; }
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
  w.set(cx + 2, cy, cz, B.farmland, 0); w.set(cx + 2, cy + 1, cz, B.grain0, 0); w.set(cx, cy, cz, B.water, 0);   // watered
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


done();
