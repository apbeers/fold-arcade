// Cragmoor checks, in plain Node: getting about and everyday things: sprinting with a double flick of the
// stick, walking (and animals wandering) through an open fence gate without bouncing, eating by holding
// on the look pad, animals hurrying after food, babies' big heads, mined blocks popping out to pick up,
// and the world being written down as you play; arriving in a new world never starts with a fall.
// Shared helpers: tools/tests/lib/cragmoor.mjs. All Cragmoor bots: tools/tests/run.sh cragmoor
//
//   node tools/tests/bots/cragmoor-moves.mjs

import { check, done, loadGame } from '../lib/kit-stub.mjs';
import { MOBS, GROW_UP, LURE_SPEED, babyLook, spawnMob } from '../../../games/cragmoor/mobs.js';
import { canHop } from '../../../games/cragmoor/physics.js';
import { B, I, BLOCKS, toolId } from '../../../games/cragmoor/defs.js';
import { countItem } from '../../../games/cragmoor/inventory.js';
import { startGame, run, flatSpot, LAND } from '../lib/cragmoor.mjs';

const g = await startGame();
const d = g.debug, S = d.S, P = S.player, w = d.world;
S.setMode('peaceful');
const hold = (id, n = 1) => { d.give(id, n); P.hand = P.inv.findIndex((s) => s && s.id === id); run(g, 0.05); };
const [fx, fy, fz] = flatSpot(d);
// a long, flat strip of meadow running north (-z) from here, with open air above
const meadow = (x0, y, z0) => {
  for (let dz = -40; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
    w.set(x0 + dx, y, z0 + dz, B.turf, 0);
    for (let h = 1; h <= 4; h++) w.set(x0 + dx, y + h, z0 + dz, 0, 0);
  }
};
meadow(fx, fy, fz);
const stand = (x, z) => { Object.assign(P, { x, y: fy + 1, z, vx: 0, vy: 0, vz: 0, fallPeak: null, yaw: 0, pitch: 0 }); run(g, 0.3); };

// ---------------------------------------------------------------- sprinting
{
  stand(fx + 0.5, fz + 3.5);
  g.ctl.y = -1; run(g, 1);
  const walkSpeed = Math.hypot(P.vx, P.vz), walking = P.sprinting;
  g.ctl.y = 0; run(g, 0.5);
  stand(fx + 0.5, fz + 3.5);
  g.ctl.y = -1; run(g, 0.1); g.ctl.y = 0; run(g, 0.12); g.ctl.y = -1; run(g, 1);
  const sprintSpeed = Math.hypot(P.vx, P.vz), sprinting = P.sprinting;
  g.ctl.y = 0; run(g, 0.2);
  const stopped = !P.sprinting;
  run(g, 0.5);
  g.ctl.y = -1; run(g, 0.6);
  const notAgain = !P.sprinting;
  g.ctl.y = 0; run(g, 0.5);
  check('pushing the stick forward walks; it doesn’t sprint', !walking && walkSpeed > 3.5 && walkSpeed < 4.6, `${walkSpeed.toFixed(2)} b/s`);
  check('flicking the stick forward twice and holding it sprints', sprinting && sprintSpeed > walkSpeed * 1.2, `${sprintSpeed.toFixed(2)} b/s`);
  check('letting go stops sprinting, and a later single push only walks', stopped && notAgain);
}

// ---------------------------------------------------------------- an open fence gate
{
  // a fence line across the meadow with a gate in it (runs along x: walk through it north)
  const gz = fz - 8;
  for (let dx = -4; dx <= 4; dx++) w.set(fx + dx, fy + 1, gz, dx === 0 ? B.gate : B.fence, 0);
  d.interact({ id: B.gate, x: fx, y: fy + 1, z: gz }, g.k);
  const open = !!(w.getMeta(fx, fy + 1, gz) & 4);
  check('an open gate is nothing to hop onto (nor is a fence)', open && !canHop(w, { x: fx + 0.5, y: fy + 1, z: gz + 0.9, w: 0.3, h: 1.8 }, 0, -1) && !canHop(w, { x: fx + 1.5, y: fy + 1, z: gz + 0.9, w: 0.3, h: 1.8 }, 0, -1));
  // walk through a little off the middle, so you brush the fence beside the gate
  stand(fx + 0.72, gz + 3.5);
  S.opts.autoJump = true;
  let jumps = 0, wasGround = true;
  g.ctl.y = -1;
  for (let i = 0; i < 180; i++) { run(g, 1 / 60); if (wasGround && P.vy > 3) jumps++; wasGround = P.onGround; }
  g.ctl.y = 0; run(g, 0.3);
  check('walking through an open gate (off centre, auto jump on) never jumps, and gets through', jumps === 0 && P.z < gz - 0.8, `${jumps} jumps, z ${(P.z - gz).toFixed(2)} past the gate`);
  // an animal wandering through it, off centre too
  stand(fx + 0.5, gz + 12.5);
  const cow = spawnMob('cow', fx + 0.75, fy + 1, gz + 2.5, { kept: true });
  S.mobs = S.mobs.filter((m) => m.kept && m.type !== 'cow');
  S.mobs.push(cow);
  let cj = 0, cg = true;
  for (let i = 0; i < 60 * 8; i++) {
    cow.wx = 0; cow.wz = -1; cow.think = 9; cow.yaw = Math.PI;
    run(g, 1 / 60);
    if (cg && cow.vy > 3) cj++;
    cg = cow.onGround;
  }
  check('an animal walking through an open gate doesn’t keep jumping, and gets through', cj === 0 && cow.z < gz - 0.5, `${cj} jumps, z ${(cow.z - gz).toFixed(2)}`);
  // a closed gate is still a wall, and nobody hops it
  d.interact({ id: B.gate, x: fx, y: fy + 1, z: gz }, g.k);
  Object.assign(cow, { x: fx + 0.5, z: gz - 2.5, vx: 0, vz: 0 });
  let cj2 = 0;
  for (let i = 0; i < 60 * 4; i++) { cow.wx = 0; cow.wz = 1; cow.think = 9; run(g, 1 / 60); if (cow.vy > 3) cj2++; }
  check('a closed gate keeps animals in, without them bouncing at it', cow.z < gz && cj2 === 0, `z ${(cow.z - gz).toFixed(2)}, ${cj2} jumping frames`);
  S.mobs = S.mobs.filter((m) => m !== cow);
  for (let dx = -4; dx <= 4; dx++) w.set(fx + dx, fy + 1, gz, 0, 0);
}

// ---------------------------------------------------------------- animals hurry after food
{
  check('animals follow food a quarter faster than they amble', Math.abs(LURE_SPEED / 0.75 - 1.25) < 0.02);
  stand(fx + 0.5, fz + 2.5);
  hold(I.grain, 10);
  const cow = spawnMob('cow', fx + 0.5, fy + 1, fz - 5.5);
  S.mobs.push(cow);
  let top = 0;
  for (let i = 0; i < 120; i++) { run(g, 1 / 60); top = Math.max(top, Math.hypot(cow.vx, cow.vz)); }
  check('a cow following your grain walks faster than it wanders', top > MOBS.cow.speed * 0.75 * 1.18 && cow.kept, `${top.toFixed(2)} b/s (wanders at ${(MOBS.cow.speed * 0.5).toFixed(2)}, used to follow at ${(MOBS.cow.speed * 0.75).toFixed(2)})`);
  S.mobs = S.mobs.filter((m) => m !== cow);
}

// ---------------------------------------------------------------- babies
{
  const calf = spawnMob('cow', 0, 0, 0, { baby: true });
  const newborn = babyLook(calf);
  calf.baby = GROW_UP * 0.2;
  const older = babyLook(calf);
  calf.baby = 0;
  const grown = babyLook(calf);
  check('a newborn has a small body and a big head', newborn.body <= 0.6 && newborn.head >= 1.5 && newborn.body * newborn.head > 0.85, JSON.stringify(newborn));
  check('as it grows its body catches up with its head', older.body > newborn.body && older.head < newborn.head && grown.body === 1 && grown.head === 1);
}

// ---------------------------------------------------------------- eating by holding on the look pad
{
  stand(fx + 0.5, fz + 2.5);
  S.setMode('survival');
  P.food = 8; P.pitch = 1.4;                 // looking at the sky: nothing in reach
  hold(I.apple, 2);
  const apples = countItem(P.inv, I.apple);
  g.tap('zl'); run(g, 0.5);
  const tapNoEat = P.food === 8;
  g.ctl.held = new Set(['zr']); g.tap('zr'); run(g, d.EAT_TIME + 0.1); g.ctl.held = new Set();
  check('tapping the pad with food doesn’t eat; holding your thumb on it eats', tapNoEat && P.food === 12 && countItem(P.inv, I.apple) === apples - 1, `food ${P.food}`);
  P.pitch = 0;
  S.setMode('peaceful');
}

// ---------------------------------------------------------------- what you mine pops out to pick up
{
  stand(fx + 0.5, fz + 2.5);
  const sx = fx + 2, sy = fy + 1, sz = fz + 1;
  w.set(sx, sy, sz, B.stone, 0);
  hold(toolId('pick', 1), 1);
  const rub0 = countItem(P.inv, B.rubble);
  d.breakBlock({ x: sx, y: sy, z: sz, id: B.stone, face: [0, 1, 0] }, g.k);
  const bit = S.loose.find((l) => l.item === B.rubble);
  check('a mined block pops out as a little block on the ground', !!bit && countItem(P.inv, B.rubble) === rub0 && bit.vy > 0, bit ? `flying up at ${bit.vy.toFixed(1)}` : 'nothing');
  Object.assign(P, { x: fx + 0.5, z: fz - 6.5 });             // walk away: it stays
  run(g, 1.5);
  const stays = S.loose.includes(bit) && Math.abs(bit.y - sy) < 0.6;
  Object.assign(P, { x: sx + 2.2, z: sz + 0.5 });             // come near: it slides over and in
  run(g, 1.5);
  check('it lands, stays put, and slides into your bag when you come close', stays && !S.loose.includes(bit) && countItem(P.inv, B.rubble) === rub0 + 1);
}

// ---------------------------------------------------------------- saving as you go
{
  const cx = fx + 3, cy = fy + 1, cz = fz - 20;
  w.set(cx, cy, cz, B.ashplanks, 0);
  const key = `${Math.floor(cx / 16)},${Math.floor(cz / 16)}`;
  const has = () => w.memSaved.has(key) && w.memSaved.get(key).blocks.includes(B.ashplanks);
  run(g, 10);
  const early = has();                                          // not every few seconds (3 minutes by default): no stutter
  g.k.autosaveSecs = 3;                                         // the interval follows the kit's, so tests needn't wait 3 minutes
  run(g, 4);
  const timed = has();                                          // the timed save, a chunk a frame
  g.k.autosaveSecs = 180;
  w.set(cx, cy + 1, cz, B.ashplanks, 0);
  g.k.saveReason = 'now';                                       // pausing or leaving the app writes everything at once
  const data = g.game.save();
  check('changed ground is saved every 3 minutes, a chunk a frame, and all at once on pause or leaving', !early && timed && data && Array.isArray(data.loose) && Array.isArray(data.sprout) && data.player && !w.pendingWrites.size && !w.writeQueue.length, `after 10 s: ${early}, after the timed save: ${timed}`);
}

// ---------------------------------------------------------------- arriving
// This seed's spawn point sits over a hole carved after it was picked (21 blocks of air above the
// ground): you used to arrive in the air and lose 18 health in the fall.
{
  const g = await loadGame('cragmoor');
  g.debug.reset(g.k, 1148561195, LAND);
  for (let i = 0; i < 10; i++) g.game.update(1 / 60, g.k);
  g.tap('a'); g.tap('a');                                  // Singleplayer → Create New World → Create
  const P = g.debug.S.player;
  for (let i = 0; i < 180; i++) g.game.update(1 / 60, g.k);
  check('a new world never starts with a fall: you arrive on the ground', g.debug.S.phase === 'play' && !P.frozen && P.onGround && P.hp === 20, `y ${P.y.toFixed(1)}, health ${P.hp}`);
}

done();
