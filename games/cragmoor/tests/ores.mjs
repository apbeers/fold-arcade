// Cragmoor checks, in plain Node: every ore gives something to the pickaxe the goals and the Guide name, a weaker one is
// told what it needs before the block is gone, and in Creative nobody is.
//
//   node games/cragmoor/tests/ores.mjs

import { check, done } from '../../../tools/tests/lib/kit-stub.mjs';
import { B, BLOCKS, I, breakInfo, needsTool, toolId } from '../defs.js';
import { GOALS } from '../goals.js';
import { GUIDE } from '../guide.js';
import { startGame, run, flatSpot } from './lib/cragmoor.mjs';

const ORES = { coalore: 1, copperore: 2, ironore: 2, sunore: 4 };
const NAMES = ['', 'wooden', 'stone', 'copper', 'iron', 'sunstone'];
for (const [key, tier] of Object.entries(ORES)) {
  const least = [1, 2, 3, 4, 5].find((t) => breakInfo(B[key], toolId('pick', t)).drops);
  check(`${BLOCKS[B[key]].name}: a ${NAMES[tier]} pickaxe is the least that works`, least === tier, `tier ${least}`);
}
check('no other ore was forgotten', BLOCKS.filter((b) => /ore$/.test(b.key || '')).every((b) => ORES[b.key]));
check('the goal names the right one for iron', GOALS.find(([id]) => id === 'iron')[2].includes(`${NAMES[ORES.ironore]} pickaxe`));
const said = GUIDE.find(([t]) => t === 'Crafting')[1].match(/Coal ore needs a [^\n]*/)[0];
const inGuide = (ore) => said.split(/[,.] /).find((s) => s.toLowerCase().includes(ore))?.match(/an? (\w+) (?:pickaxe|one)/)[1];
check('the Guide names the right one for each', ['coal', 'copper', 'iron ore', 'sunstone'].map(inGuide).join() === [1, 2, 2, 4].map((t) => NAMES[t]).join(), said);
check('the words', needsTool(B.sunore, toolId('pick', 3)) === 'Needs an iron pickaxe' && needsTool(B.ironore, null) === 'Needs a stone pickaxe' && needsTool(B.ironore, toolId('pick', 2)) === null && needsTool(B.dirt, null) === null);

// in the world: hold B on it
const g = await startGame();
const d = g.debug, S = d.S, P = S.player, w = d.world;
d.setTime(0.3); S.timeLock = true;
const [x, y, z] = flatSpot(d);
const has = (id) => P.inv.reduce((n, s) => n + (s?.id === id ? s.n : 0), 0);
const mine = (block, tool) => {
  P.inv.fill(null); if (tool) d.give(tool, 1); P.hand = 0; S.mobs = [];
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) for (let up = 1; up < 4; up++) w.set(x + i, y + up, z + j, 0, 0);
  Object.assign(P, { x: x + 0.5, y: y + 1.01, z: z + 0.5, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: -0.3 });
  w.set(x, y + 2, z - 2, block, 0); w.set(x, y + 1, z - 2, block, 0);
  g.k.notices.length = 0;
  g.ctl.held = new Set(['b']); run(g, 0.5);
  const early = g.k.notices.map((n) => n[0]);
  run(g, 22); g.ctl.held = new Set();
  g.ctl.y = -1; run(g, 1.5); g.ctl.y = 0; run(g, 1);
  return early;
};
const quiet = mine(B.ironore, toolId('pick', 2));
check('a stone pickaxe gets iron ore, with nothing said', has(B.ironore) > 0 && !quiet.some((n) => /Needs/.test(n)), `${has(B.ironore)} ${quiet}`);
const told = mine(B.sunore, toolId('pick', 3));
check('a copper one on sunstone is told at the start what it needs', told.includes('Needs an iron pickaxe') && !has(I.sunstone), JSON.stringify(told));
check('…once, not at every block', g.k.notices.filter((n) => /Needs/.test(n[0])).length === 1, JSON.stringify(g.k.notices));
S.creative = true;
check('in Creative nothing is said', !mine(B.ironore, null).some((n) => /Needs/.test(n)));
done();
