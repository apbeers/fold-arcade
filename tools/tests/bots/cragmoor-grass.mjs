// Cragmoor checks, in plain Node: grass growing back over bare dirt, only where turf touches it, slowly
// (most of a bare patch is green again after a couple of in-game days), and remembered with the world.
// And the grass tufts: every bit of one you can see can be aimed at, one short tap breaks it, wherever you stand.
// Shared helpers: tools/tests/lib/cragmoor.mjs. All Cragmoor bots: tools/tests/run.sh cragmoor
//
//   node tools/tests/bots/cragmoor-grass.mjs

import { loadGame, check, done } from '../lib/kit-stub.mjs';
import { B } from '../../../games/cragmoor/defs.js';
import { EYE } from '../../../games/cragmoor/state.js';
import { DAY } from '../../../games/cragmoor/state.js';
import { SEED, startGame, run, flatSpot } from '../lib/cragmoor.mjs';

const g = await startGame();
const d = g.debug, S = d.S, w = d.world;
S.setMode('peaceful');
const [fx, fy, fz] = flatSpot(d);
run(g, 0.5);

// a bare 9 x 9 patch of dirt in the meadow (turf all round it), dug the way a player would
const px = fx + 6, pz = fz - 6, N = 9;
for (let dz = -6; dz <= N + 5; dz++) for (let dx = -6; dx <= N + 5; dx++) {
  w.set(px + dx, fy, pz + dz, dx >= 0 && dx < N && dz >= 0 && dz < N ? B.dirt : B.turf, 0);
  for (let h = 1; h <= 3; h++) w.set(px + dx, fy + h, pz + dz, 0, 0);
}
// and one lone dirt block on a stone pad, with no turf anywhere near it
const lx = fx - 8, lz = fz + 8;
for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) for (let dy = -1; dy <= 1; dy++) w.set(lx + dx, fy + dy, lz + dz, dy === 1 ? 0 : B.stone, 0);
w.set(lx, fy, lz, B.dirt, 0);
for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) w.set(lx + dx, fy + 2, lz + dz, 0, 0);
run(g, 1);

const green = () => { let n = 0; for (let dz = 0; dz < N; dz++) for (let dx = 0; dx < N; dx++) if (w.get(px + dx, fy, pz + dz) === B.turf) n++; return n / (N * N); };
const edgeOnly = () => {
  // everything that's turned green so far touches turf that was there before it, ring by ring from the edge
  let inner = 0;
  for (let dz = 3; dz < N - 3; dz++) for (let dx = 3; dx < N - 3; dx++) if (w.get(px + dx, fy, pz + dz) === B.turf) inner++;
  return inner;
};
// (the corner may already have turned green in that first second: then it was watched too)
check('dug dirt next to turf is watched for grass', (!!S.sprout[`${px},${fy},${pz}`] || w.get(px, fy, pz) === B.turf) && !S.sprout[`${px + 4},${fy},${pz + 4}`] && !S.sprout[`${lx},${fy},${lz}`]);

// time passes: call the soil tick once a second, as the game does (it runs only on the host)
const tick = (secs) => { for (let i = 0; i < secs; i++) d.tickSoil(1); };
tick(60);
const minute = green(), middleAfterMinute = edgeOnly();
check('grass doesn’t take over at once: after a minute only a little of the edge is green', minute > 0 && minute < 0.25 && middleAfterMinute === 0, `${Math.round(minute * 100)}% green`);
tick(DAY / 2 - 60);
const halfDay = green();
tick(DAY * 1.5);
const twoDays = green();
check('a bare patch fills in from its edges: mostly green after two in-game days', halfDay > minute && halfDay < 0.85 && twoDays >= 0.8, `${Math.round(halfDay * 100)}% after half a day, ${Math.round(twoDays * 100)}% after two days`);
check('dirt with no turf touching it never grows grass', w.get(lx, fy, lz) === B.dirt);

// a block of turf put down next to the lone dirt: now it can spread
w.set(lx + 1, fy, lz, B.turf, 0);
tick(DAY * 4);   // one block takes GRASS_TIME (half a day) on average; four days makes a miss ~1 in 3000
check('put turf beside bare dirt and grass spreads onto it', w.get(lx, fy, lz) === B.turf);

// under a roof, in the dark, it doesn't
for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 4; dx++) for (let dy = -1; dy <= 3; dy++) {
  const wall = dx === -3 || dx === 4 || dz === -3 || dz === 3 || dy <= 0 || dy >= 2;
  w.set(px + 20 + dx, fy + dy, pz + dz, dy === 3 ? 0 : wall ? B.stone : 0, 0);
}
w.set(px + 20, fy, pz, B.dirt, 0); w.set(px + 21, fy, pz, B.turf, 0);
run(g, 1);
const dark = w.light(px + 20, fy + 1, pz);
tick(DAY);
check('in the dark (a sealed room) grass doesn’t grow', Math.max(dark.sky, dark.blk) < 9 && w.get(px + 20, fy, pz) === B.dirt, `light ${dark.sky}/${dark.blk}`);

// the dirt being watched is saved with the world
w.set(px + 30, fy, pz, B.dirt, 0); w.set(px + 31, fy, pz, B.turf, 0); w.set(px + 30, fy + 1, pz, 0, 0);
const data = JSON.parse(JSON.stringify(g.game.save()));
const g2 = await loadGame('cragmoor');
g2.debug.reset(g2.k, SEED);
g2.game.load(data, g2.k);
check('the dirt grass is creeping onto is saved with the world', !!g2.debug.S.sprout[`${px + 30},${fy},${pz}`]);
// an old save without it still loads
delete data.sprout;
const g3 = await loadGame('cragmoor');
g3.debug.reset(g3.k, SEED);
g3.game.load(data, g3.k);
check('older saves without it still load', g3.debug.S.phase === 'play' && typeof g3.debug.S.sprout === 'object');

// ---------------------------------------------------------------- tufts: always breakable
{
  const g = await startGame(), d = g.debug, S = d.S, w = d.world, P = S.player;
  S.setMode('peaceful'); S.timeLock = true;
  const [x, y, z] = flatSpot(d);
  for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) { w.set(x + dx, y, z + dz, B.turf, 0); for (let h = 1; h <= 4; h++) w.set(x + dx, y + h, z + dz, 0, 0); }
  run(g, 0.5);
  // aim from a place at a point of the tuft as it's drawn (two crossed panes, nearly corner to corner)
  const misses = [];
  const aim = (px, pz, tx, ty, tz) => { const e = [px, y + 1 + EYE, pz], v = [tx - e[0], ty - e[1], tz - e[2]], l = Math.hypot(...v); return w.raycast(...e, v[0] / l, v[1] / l, v[2] / l, 5); };
  w.set(x, y + 1, z, B.tuft, 0);
  for (const [px, pz] of [[0.5, 0.5], [0.3, 0.8], [0.5, 2.2], [-1.4, 0.5], [2, -1], [0.05, 0.05]])
    for (const u of [0.08, 0.3, 0.5, 0.7, 0.92]) for (const h of [0.1, 0.4, 0.8]) for (const [ax, az] of [[u, u], [u, 1 - u]]) {
      const hit = aim(x + px, z + pz, x + ax, y + 1 + h, z + az);
      if (hit?.id !== B.tuft) misses.push([px, pz, ax, h]);
    }
  check('every bit of a grass tuft you can see can be aimed at, standing in it or beside it', !misses.length, `${misses.length}: ${JSON.stringify(misses.slice(0, 4))}`);
  // one press as short as a frame
  const tap = (px, pz, yaw, pitch) => {
    w.set(x, y + 1, z, B.tuft, 0);
    S.mobs = []; S.ui = null;
    Object.assign(P, { x: x + px, y: y + 1, z: z + pz, vx: 0, vy: 0, vz: 0, yaw, pitch, mine: null, foe: null });
    run(g, 0.1); g.tap('b'); run(g, 0.1);
    return w.get(x, y + 1, z);
  };
  check('one quick tap breaks grass in front of you', tap(0.5, 2, 0, -0.75) === 0);
  check('…and grass you’re standing in, looking down', tap(0.5, 0.5, 0, -1.5) === 0);
  P.inv[P.hand] = { id: B.dirt, n: 5, dmg: 0 };
  check('…and with something in your hand', tap(0.5, 2, 0, -0.75) === 0);
}

done();
