// Cragmoor checks, in plain Node: farming: crops, fences, breeding, eggs.
// Shared helpers: tools/tests/lib/cragmoor.mjs. All Cragmoor bots: tools/tests/run.sh cragmoor
//
//   node tools/tests/bots/cragmoor-farm.mjs

import { loadGame, check, done } from '../lib/kit-stub.mjs';
import { GROW_UP, MOBS, damageMob, packAnimals, unpackAnimals } from '../../../games/cragmoor/mobs.js';
import { generateChunk, column } from '../../../games/cragmoor/gen.js';
import { meshChunk, buildRegion, computeLight } from '../../../games/cragmoor/mesh.js';
import { B, I, BLOCKS, ITEMS, RECIPES, CHUNK, HEIGHT, SEA, toolId, TAGS, SOLID, dropsOf } from '../../../games/cragmoor/defs.js';
import { craft, countItem, recipeList, newBag, addItem } from '../../../games/cragmoor/inventory.js';
import { SEED, startGame, run, flatSpot } from '../lib/cragmoor.mjs';

// ---------------------------------------------------------------- farming
{
  const g = await loadGame('cragmoor');
  g.debug.reset(g.k, SEED);
  for (let i = 0; i < 10; i++) g.game.update(1 / 60, g.k);
  g.tap('a'); g.tap('a');        // Singleplayer (no worlds: Create New World), then Create
  run(g, 0.5);
  const d = g.debug, S = d.S, P = S.player, w = d.world;
  S.setMode('peaceful');         // farming runs for minutes: no monsters to end it at night
  const hold = (id, n = 1) => { d.give(id, n); P.hand = P.inv.findIndex((s) => s && s.id === id); run(g, 0.05); };
  // no creature wandering in between while tending the crop: X on an animal with seeds in hand feeds it
  // instead of planting (that made the replanting check fail now and then)
  const clearWay = () => { S.mobs = S.mobs.filter((m) => m.kept || Math.hypot(m.x - P.x, m.z - P.z) > 6); run(g, 0.05); };
  const [fx, fy, fz] = flatSpot(d);
  run(g, 0.3);
  // till the ground underfoot's neighbour and plant it
  const tx = Math.floor(P.x), tz = Math.floor(P.z) - 2;
  P.yaw = 0; P.pitch = -0.9;
  run(g, 0.05);
  const aim = S.target;
  hold(I.hoe);
  clearWay();
  g.tap('x');
  const soil = aim && w.get(aim.x, aim.y, aim.z) === B.farmland;
  check('a hoe tills turf into soil', soil, aim ? `${BLOCKS[aim.id].name} at ${aim.x},${aim.y},${aim.z} → ${BLOCKS[w.get(aim.x, aim.y, aim.z)].name}` : 'nothing aimed at');
  hold(I.seeds, 4);
  clearWay();
  run(g, 0.05);
  g.tap('x');
  const key = aim && `${aim.x},${aim.y + 1},${aim.z}`;
  check('seeds plant on the soil', soil && w.get(aim.x, aim.y + 1, aim.z) === B.grain0 && S.growers[key] > 0, key && `${BLOCKS[w.get(aim.x, aim.y + 1, aim.z)].name}, next stage in ${Math.round(S.growers[key])} s`);
  // with no water near, the soil is dry (light) and the crop doesn't grow
  check('tilled soil with no water near is dry', soil && !d.soilWet(aim.x, aim.y, aim.z) && !(w.getMeta(aim.x, aim.y, aim.z) & 1));
  run(g, 150);
  check('a crop on dry soil doesn’t grow', soil && w.get(aim.x, aim.y + 1, aim.z) === B.grain0, BLOCKS[w.get(aim.x, aim.y + 1, aim.z)]?.name);
  // water two blocks off: the soil turns wet (dark) and the crop grows
  if (soil) w.set(aim.x + 2, aim.y, aim.z, B.water, 0);
  run(g, 0.1);
  check('water within 4 blocks makes the soil wet (dark)', soil && d.soilWet(aim.x, aim.y, aim.z) && (w.getMeta(aim.x, aim.y, aim.z) & 1) === 1, `meta ${aim && w.getMeta(aim.x, aim.y, aim.z)}`);
  let t = 0;
  while (soil && w.get(aim.x, aim.y + 1, aim.z) !== B.grain3 && t < 400) { run(g, 1); t++; }
  check('on wet soil, grain grows ripe in a few minutes', soil && w.get(aim.x, aim.y + 1, aim.z) === B.grain3 && t > 45 && t < 300, `${t} s`);
  const grain0 = countItem(P.inv, I.grain), seedsBefore = countItem(P.inv, I.seeds);
  hold(B.ashplanks, 1);       // anything in hand: tapping a ripe crop picks it
  clearWay();
  P.pitch = -0.75;
  run(g, 0.05);
  const onCrop = S.target && S.target.id === B.grain3;
  g.tap('x');
  const gotSeeds = countItem(P.inv, I.seeds) - seedsBefore;
  check('picking ripe grain gives grain and 1-3 seeds, and leaves bare soil to plant again', onCrop && countItem(P.inv, I.grain) > grain0 && gotSeeds >= 1 && gotSeeds <= 3 && w.get(aim.x, aim.y + 1, aim.z) === 0 && w.get(aim.x, aim.y, aim.z) === B.farmland && !S.growers[key],
    `aimed at ${S.target ? BLOCKS[S.target.id].name : '-'}; grain ${grain0} → ${countItem(P.inv, I.grain)}, +${gotSeeds} seeds`);
  let range = [9, 0];
  for (let i = 0; i < 200; i++) { const n = dropsOf(B.grain3).find(([id]) => id === I.seeds)?.[1] || 0; range = [Math.min(range[0], n), Math.max(range[1], n)]; }
  check('ripe grain always gives 1 to 3 seeds', range[0] === 1 && range[1] === 3, range.join('-'));
  // plant again, then break the soil: the crop pops off
  hold(I.seeds, 2);
  clearWay();
  P.pitch = -0.9; run(g, 0.05);
  g.tap('x');
  const replanted = w.get(aim.x, aim.y + 1, aim.z) === B.grain0;
  const seeds0 = countItem(P.inv, I.seeds);
  if (soil) d.breakBlock({ ...aim, id: B.farmland }, g.k);
  run(g, 1.5);
  check('breaking the soil pops the crop off (its seed comes back)', soil && replanted && w.get(aim.x, aim.y + 1, aim.z) === 0 && countItem(P.inv, I.seeds) > seeds0,
    `replanted ${replanted}, above the soil now ${BLOCKS[w.get(aim.x, aim.y + 1, aim.z)]?.name || 'air'}, seeds ${seeds0} → ${countItem(P.inv, I.seeds)}, loose ${JSON.stringify((S.loose || []).map((l) => [ITEMS[l.item]?.name || BLOCKS[l.item]?.name, +l.x.toFixed(1), +l.y.toFixed(1), +l.z.toFixed(1)]))}, player ${[P.x, P.y, P.z].map((v) => v.toFixed(1))}`);
  // trampling: jumping onto planted soil knocks the crop off and the soil goes back to dirt
  {
    const [jx, jy, jz] = flatSpot(d);
    run(g, 0.3);
    w.set(jx, jy, jz, B.farmland, 0); w.set(jx + 2, jy, jz, B.water, 0); w.set(jx, jy + 1, jz, B.grain1, 0);
    Object.assign(P, { x: jx + 0.5, y: jy + 1, z: jz + 0.5, vx: 0, vy: 0, vz: 0 });
    run(g, 0.5);
    const walkedOn = w.get(jx, jy, jz) === B.farmland && w.get(jx, jy + 1, jz) === B.grain1;
    g.ctl.held = new Set(['a']); g.ctl.pressed = new Set(['a']); run(g, 1 / 60); g.ctl.pressed = new Set(); run(g, 0.2); g.ctl.held = new Set();
    run(g, 1);
    check('standing on a crop leaves it; jumping on it tramples it (soil back to dirt, crop pops off)', walkedOn && w.get(jx, jy, jz) === B.dirt && w.get(jx, jy + 1, jz) === 0);
    // an animal landing on soil tramples it too
    w.set(jx + 1, jy, jz + 1, B.farmland, 0); w.set(jx + 1, jy + 1, jz + 1, B.root2, 0);
    const pig = d.spawnMob('pig', jx + 1.5, jy + 3, jz + 1.5);
    S.mobs.push(pig);
    Object.assign(P, { x: jx + 6.5, z: jz + 0.5 });
    run(g, 1.5);
    check('an animal dropping onto a crop tramples it', w.get(jx + 1, jy, jz + 1) === B.dirt && w.get(jx + 1, jy + 1, jz + 1) === 0, BLOCKS[w.get(jx + 1, jy, jz + 1)].name);
    S.mobs = S.mobs.filter((m) => m !== pig);
    // bare dry soil turns back to dirt after a while
    w.set(jx + 3, jy + 4, jz - 3, 0, 0);
    w.set(jx - 3, jy, jz - 3, B.farmland, 0);
    d.moisten(jx - 3, jy, jz - 3);
    const dryKey = `${jx - 3},${jy},${jz - 3}`, dryT = S.growers[dryKey];
    if (dryT) S.growers[dryKey] = 1;
    run(g, 1.5);
    check('bare dry soil slowly goes back to dirt', dryT > 60 && w.get(jx - 3, jy, jz - 3) === B.dirt, `after ${Math.round(dryT)} s`);
  }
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
  P.x += 30; P.y += 20;                    // away from the pen, held in the air while the land there loads
  const hy = P.y;
  for (let i = 0; i < 120; i++) { P.vy = 0; P.y = hy; P.fallPeak = null; g.game.update(1 / 60, g.k); }
  // a patch of meadow to stand on, so the land there doesn't matter
  const lx = Math.floor(P.x), lz = Math.floor(P.z), ly = Math.max(SEA + 2, w.surface(lx, lz));
  for (let dz = -4; dz <= 4; dz++) for (let dx = -10; dx <= 10; dx++) {
    w.set(lx + dx, ly, lz + dz, B.turf, 0);
    for (let h = 1; h <= 4; h++) w.set(lx + dx, ly + h, lz + dz, 0, 0);
  }
  Object.assign(P, { x: lx + 0.5, y: ly + 1, z: lz + 0.5, vx: 0, vy: 0, vz: 0, fallPeak: null });
  run(g, 0.3);
  // a wild cow on that ground a few blocks off
  const wild = d.spawnMob('cow', lx + 6.5, ly + 1, lz + 0.5);
  S.mobs.push(wild);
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
  let calf = null, kissed = 0, gap = 9;
  for (let i = 0; i < 300 && !calf; i++) {
    run(g, 0.1); calf = S.mobs.find((m) => m.type === 'cow' && m.baby > 0);
    if (!calf && cow.kissT > 0 && cow2.kissT > 0) { kissed += 0.1; gap = Math.min(gap, Math.hypot(cow.x - cow2.x, cow.z - cow2.z)); }
  }
  check('two cows in love walk together and stand nose to nose a moment before the calf comes', kissed >= 1.2 && gap < 1.6, `${kissed.toFixed(1)} s, ${gap.toFixed(2)} apart`);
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


done();
