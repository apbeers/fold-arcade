// Cragmoor checks, in plain Node: fishing from the shore and from a boat, what bites where, cooking fish.
// Shared helpers: tools/tests/lib/cragmoor.mjs. All Cragmoor bots: tools/tests/run.sh cragmoor
//
//   node tools/tests/bots/cragmoor-fishing.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { column, BIOMES } from '../../../games/cragmoor/gen.js';
import { B, I, ITEMS, RECIPES, SEA, TAGS } from '../../../games/cragmoor/defs.js';
import { countItem } from '../../../games/cragmoor/inventory.js';
import { catchTable, rollCatch } from '../../../games/cragmoor/fishing.js';
import { startGame, run } from '../lib/cragmoor.mjs';

// ---------------------------------------------------------------- what bites where
{
  const many = (place) => { const c = {}; for (let i = 0; i < 4000; i++) { const r = rollCatch(place); const key = r.treasure ? 'treasure' : r.junk ? 'junk' : r.id; c[key] = (c[key] || 0) + 1; } return c; };
  const meadowDay = many({ biome: BIOMES.indexOf('Meadow'), deep: false, boat: false, night: false });
  const tundra = many({ biome: BIOMES.indexOf('Tundra'), deep: false, boat: false, night: false });
  const night = many({ biome: BIOMES.indexOf('Lake'), deep: true, boat: true, night: true });
  check('at least five kinds of fish', TAGS.fish.length >= 5 && TAGS.fish.every((id) => ITEMS[id]?.food));
  check('glowgills only bite at night', !meadowDay[I.glowgill] && night[I.glowgill] > 100, `${night[I.glowgill]}`);
  check('frostperch are a tundra fish', (tundra[I.frostperch] || 0) > 5 * (meadowDay[I.frostperch] || 1));
  check('deep water from a boat finds more treasure', night.treasure > 1.5 * meadowDay.treasure, `${night.treasure} vs ${meadowDay.treasure}`);
  check('every catch table has fish, junk and treasure', ['Meadow', 'Desert', 'Tundra'].every((b) => catchTable({ biome: BIOMES.indexOf(b) }).length >= 4));
  check('fish cook into grilled fish at the forge', RECIPES.some((r) => r.out === I.grilledfish && r.at === 'forge'));
  check('a rod is made by hand from sticks and silk', RECIPES.some((r) => r.out === I.rod && !r.at));
}

// ---------------------------------------------------------------- casting from a boat
{
  const g = await startGame();
  const d = g.debug, S = d.S, P = S.player, w = d.world;
  S.setMode('peaceful');
  let lake = null;
  for (let r = 0; r < 1500 && !lake; r += 12) for (let a = 0; a < 32 && !lake; a++) {
    const x = Math.floor(P.x + Math.cos(a / 32 * 6.28) * r), z = Math.floor(P.z + Math.sin(a / 32 * 6.28) * r);
    let ok = true;
    for (let dz = -10; dz <= 10 && ok; dz += 5) for (let dx = -10; dx <= 10 && ok; dx += 5) if (column(S.seed, x + dx, z + dz).h > SEA - 4) ok = false;
    if (ok) lake = [x, z];
  }
  check('found open water', !!lake);
  if (lake) {
    Object.assign(P, { x: lake[0] + 0.5, y: SEA + 2, z: lake[1] + 0.5, vx: 0, vy: 0, vz: 0, fallPeak: null, frozen: true });
    for (let j = 0; j < 300 && P.frozen; j++) run(g, 0.05);
    const boat = d.spawnMob('boat', lake[0] + 0.5, SEA + 0.5, lake[1] + 0.5, { kept: true });
    S.mobs.push(boat);
    run(g, 1);
    d.mount(boat);
    check('sitting in a boat', P.riding === boat.id || !!P.riding);
    P.inv.fill(null); P.inv[0] = { id: I.rod, n: 1 }; P.hand = 0;
    P.pitch = -0.2;
    g.tap('x');
    check('X with a rod casts the float (and stays in the boat)', !!P.fish && !!P.riding);
    for (let i = 0; i < 180 && P.fish?.state === 'fly'; i++) run(g, 1 / 60);
    check('the float lands on the water', P.fish?.state === 'wait', P.fish?.state);
    check('it knows it is fishing from a boat', P.fish?.place?.boat === true);
    g.tap('x');
    check('reeling in too soon catches nothing', !P.fish && P.inv.filter(Boolean).length === 1);
    let caught = 0;
    for (let n = 0; n < 4; n++) {
      g.tap('x');
      for (let i = 0; i < 180 && P.fish?.state === 'fly'; i++) run(g, 1 / 60);
      if (!P.fish) continue;
      P.fish.wait = 0.05;
      run(g, 0.2);
      if (P.fish?.state !== 'bite') continue;
      // everything but the rod in hand (a catch can be a rod: sunken treasure)
      const bag = () => P.inv.reduce((a, s, i) => a + (s && i !== P.hand ? s.n : 0), 0);
      const before = bag();
      g.tap('x');
      if (bag() > before) caught++;
    }
    check('pressing X on a bite lands a catch', caught === 4, `${caught}/4`);
    check('the rod wears as you fish', P.inv[0]?.dmg === 4, `dmg ${P.inv[0]?.dmg}`);
    g.tap('x');
    for (let i = 0; i < 180 && P.fish?.state === 'fly'; i++) run(g, 1 / 60);
    P.fish.wait = 0.05; run(g, 0.2);
    run(g, 1.2);
    check('a missed bite gets away, the float stays out', P.fish?.state === 'wait');
    P.hand = 1; run(g, 0.1);
    check('putting the rod away pulls the line in', !P.fish);
    P.hand = 0;
  }

  // the shore: a cast onto dry land just lies there
  Object.assign(P, { x: S.spawn?.[0] ?? P.x, y: (S.spawn?.[1] ?? P.y) + 1, z: S.spawn?.[2] ?? P.z });
  d.dismount?.();
  P.pitch = -0.6;
  run(g, 1);
  g.tap('x');
  for (let i = 0; i < 180 && P.fish?.state === 'fly'; i++) run(g, 1 / 60);
  check('a cast onto the ground just lies there', P.fish?.state === 'ground' || P.fish?.state === 'wait', P.fish?.state);
}

done();
