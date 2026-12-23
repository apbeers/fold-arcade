// Rivet Raid on the joystick: a thumb that wanders while running doesn't crouch, drop or aim; pushed there on purpose it
// does; a d-pad or keys do exactly what's pressed; and what a phone plays alone is what it sends to a friend's.
//
//   node games/rivet/tests/stick.mjs

import { loadGame, check, done } from '../../../tools/tests/lib/kit-stub.mjs';

const g = await loadGame('rivet');
g.game.init(g.k); g.tap('a');
const S = g.debug.S, sim = g.debug.sim, h = S.hero, { IN } = sim;
const run = (secs) => { for (let i = 0; i < secs * 60; i++) { S.ents = []; S.shots = []; h.inv = 9; g.game.update(1 / 60, g.k); } };
const push = (deg, far = 1) => { g.ctl.x = Math.cos(deg * Math.PI / 180) * far; g.ctl.y = Math.sin(deg * Math.PI / 180) * far; };   // (0 right, 90 down, -90 up)
run(0.5);

check('the pad is a stick with four buttons and no shoulder buttons', g.game.pad === 'stick-face');
let odd = 0, x0 = h.x;
for (let i = 0; i < 90; i++) { push(Math.sin(i / 7) * 28); run(1 / 60); if (h.crouch || h.aimY || h.vx !== 82) odd++; }
check('running with the thumb wandering 28° up and down: full speed, no crouch, no aiming', !odd && h.x > x0 + 100, `${odd} steps`);
push(45); run(0.2);
check('running with the stick on the diagonal down still doesn\'t crouch', !h.crouch && h.vx === 82);
push(80); run(0.2);
check('pulled down, it crouches in place', h.crouch && h.vx === 0);
push(50); run(0.1);
check('…and stays down while the thumb eases a little', h.crouch);
push(-45); run(0.1);
check('up on the diagonal aims diagonally, running', !h.crouch && Math.abs(h.aimX - 0.7071) < 1e-6 && h.aimY < 0 && h.vx === 82);
push(-85); run(0.1);
check('straight up aims straight up, standing', h.aimX === 0 && h.aimY === -1 && h.vx === 0);
push(0, 0.3); run(0.1);
check('a thumb resting on the stick does nothing', h.vx === 0 && !h.aimY);

// drop through a platform: only with the stick really down
const bits = (deg, hero) => { push(deg); return sim.bitsFrom(g.k.input, false, hero); };
const ground = { onGround: true }, air = { onGround: false };
check('A + down while running on the diagonal is a jump, not a drop', !(bits(45, ground) & IN.DOWN) && !!(bits(75, ground) & IN.DOWN));
check('in the air the diagonal aims down', (bits(45, air) & (IN.DOWN | IN.RIGHT)) === (IN.DOWN | IN.RIGHT) && !(bits(85, air) & IN.RIGHT));
check('the other way too', (bits(135, air) & (IN.DOWN | IN.LEFT)) === (IN.DOWN | IN.LEFT) && !(bits(150, ground) & IN.DOWN));
g.ctl.x = 1; g.ctl.y = 1;
check('a d-pad or keys: down and right together are both', sim.bitsFrom(g.k.input, false, ground) === (IN.DOWN | IN.RIGHT));
g.ctl.x = g.ctl.y = 0;
done();
