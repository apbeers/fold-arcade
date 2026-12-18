// Cragmoor checks, in plain Node: the bow (drawing, shooting, arrows hitting and sticking, picking them up)
// and the shield (blocking hits from in front, not from behind).
// Shared helpers: tools/tests/lib/cragmoor.mjs. All Cragmoor bots: tools/tests/run.sh cragmoor
//
//   node tools/tests/bots/cragmoor-combat.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { I, B, RECIPES, ITEMS } from '../../../games/cragmoor/defs.js';
import { countItem } from '../../../games/cragmoor/inventory.js';
import { MOBS } from '../../../games/cragmoor/mobs.js';
import { startGame, run, flatSpot } from '../lib/cragmoor.mjs';

const g = await startGame();
const d = g.debug, S = d.S, P = S.player, w = d.world;
d.setTime(0.3); S.timeLock = true;
const [x0, y0, z0] = flatSpot(d);
const stand = () => { Object.assign(P, { x: x0 + 0.5, y: y0 + 1, z: z0 + 0.5, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, fallPeak: null }); run(g, 0.2); };
const hold = (b, secs) => { g.ctl.held = new Set([b]); g.ctl.pressed = new Set([b]); g.game.update(1 / 60, g.k); g.ctl.pressed = new Set(); run(g, secs); g.ctl.held = new Set(); g.game.update(1 / 60, g.k); };

check('a bow, arrows and a shield can be made', [I.bow, I.arrow, I.shield].every((id) => RECIPES.some((r) => r.out === id)));
check('hens can drop feathers for arrows', MOBS.hen.drops.some(([id]) => id === I.feather));

// ---------------------------------------------------------------- the bow
stand();
P.inv.fill(null); P.inv[0] = { id: I.bow, n: 1 }; P.inv[1] = { id: I.arrow, n: 10 }; P.hand = 0;
const foe = d.spawnMob('shambler', x0 + 0.5, y0 + 1, z0 - 6.5);
foe.think = 99; S.mobs.push(foe);
run(g, 0.3);
const hp0 = foe.hp;
P.pitch = Math.atan2(foe.y + foe.h * 0.6 - (P.y + 1.52), Math.hypot(foe.x - P.x, foe.z - P.z));   // aim at its chest
hold('x', 0.95);
check('drawing and letting go shoots an arrow', countItem(P.inv, I.arrow) === 9 && S.arrows.length === 1, `${countItem(P.inv, I.arrow)} left, ${S.arrows.length} flying`);
for (let i = 0; i < 60 && S.arrows.length; i++) run(g, 1 / 60);
check('a full draw hits the monster hard', foe.hp <= hp0 - 5 || foe.hp <= 0, `hp ${hp0} -> ${foe.hp}`);
S.mobs = S.mobs.filter((m) => m !== foe);
S.arrows = [];

// an arrow into the ground sticks there, and walking over it picks it back up
stand();
P.pitch = -0.5;
hold('x', 0.5);
for (let i = 0; i < 120 && S.arrows[0] && !S.arrows[0].stuck; i++) run(g, 1 / 60);
check('an arrow sticks where it lands', S.arrows[0]?.stuck === true);
const a = S.arrows[0];
if (a) { Object.assign(P, { x: a.x, z: a.z, y: y0 + 1 }); run(g, 0.3); }
check('walking over it picks it back up', countItem(P.inv, I.arrow) === 9 && !S.arrows.length);
P.inv[1] = null;
stand();
hold('x', 0.5);
check('no arrows, no shot', S.arrows.length === 0);

// ---------------------------------------------------------------- the shield
stand();
S.creative = false; S.peaceful = false;
P.inv[2] = { id: I.shield, n: 1 }; P.hand = 2; P.hp = 20; P.hurtT = 0;
g.ctl.held = new Set(['x']); g.game.update(1 / 60, g.k);
check('holding X raises the shield', P.blocking === true);
const front = { x: P.x, z: P.z - 2, y: P.y };
d.hurtPlayer(4, front, g.k);
check('a raised shield stops a hit from in front', P.hp === 20 && P.inv[2]?.dmg === 1, `hp ${P.hp}`);
P.hurtT = 0;
d.hurtPlayer(4, { x: P.x, z: P.z + 2, y: P.y }, g.k);
check('but not one from behind', P.hp < 20);
const vx0 = Math.abs(P.vx); g.ctl.y = -1; run(g, 0.5);
const slow = Math.hypot(P.vx, P.vz);
g.ctl.held = new Set(); run(g, 0.5);
const fast = Math.hypot(P.vx, P.vz);
g.ctl.y = 0;
check('you walk slower behind a shield', slow < fast * 0.6, `${slow.toFixed(2)} vs ${fast.toFixed(2)}`);
void vx0; void B; void ITEMS;

done();
