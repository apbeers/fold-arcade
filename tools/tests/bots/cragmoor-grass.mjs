// Cragmoor checks, in plain Node: grass growing back over bare dirt, only where turf touches it, slowly
// (most of a bare patch is green again after a couple of in-game days), and remembered with the world.
// Shared helpers: tools/tests/lib/cragmoor.mjs. All Cragmoor bots: tools/tests/run.sh cragmoor
//
//   node tools/tests/bots/cragmoor-grass.mjs

import { loadGame, check, done } from '../lib/kit-stub.mjs';
import { B } from '../../../games/cragmoor/defs.js';
import { DAY } from '../../../games/cragmoor/state.js';
import { SEED, startGame, run, flatSpot, LAND } from '../lib/cragmoor.mjs';

const g = await startGame();
const d = g.debug, S = d.S, w = d.world;
S.setMode('peaceful');
const [fx, fy, fz] = flatSpot(d);
run(g, 0.5);

// a bare 9 x 9 patch of dirt in the meadow (turf all round it), dug the way a player would
const px = fx + 6, pz = fz - 6, N = 9;
for (let dz = -6; dz <= N + 5; dz++) for (let dx = -6; dx <= N + 5; dx++) {
  w.set(px + dx, fy, pz + dz, dx >= 0 && dx < N && dz >= 0 && dz < N ? B.dirt : B.turf, 0);
  w.set(px + dx, fy - 1, pz + dz, B.dirt, 0);      // dirt under it (where the land dips, not more turf touching it from below)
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
// with a seeded random, so the odds come out the same every run (by pure chance, about one run in 200
// would otherwise see no edge block turn in the first minute)
let seed = 7;
const rand = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const tick = (secs) => { const r = Math.random; Math.random = rand; try { for (let i = 0; i < secs; i++) d.tickSoil(1); } finally { Math.random = r; } };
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
g2.debug.reset(g2.k, SEED, LAND);
g2.game.load(data, g2.k);
check('the dirt grass is creeping onto is saved with the world', !!g2.debug.S.sprout[`${px + 30},${fy},${pz}`]);
// an old save without it still loads
delete data.sprout;
const g3 = await loadGame('cragmoor');
g3.debug.reset(g3.k, SEED, LAND);
g3.game.load(data, g3.k);
check('older saves without it still load', g3.debug.S.phase === 'play' && typeof g3.debug.S.sprout === 'object');

done();
