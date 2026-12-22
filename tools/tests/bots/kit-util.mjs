// k.util (kit/util.js): the small helpers games lean on for movement, collisions and timers.
//
//   node tools/tests/bots/kit-util.mjs

import { check, done } from '../lib/kit-stub.mjs';
import * as u from '../../../kit/util.js';

check('clamp keeps a number inside its limits', u.clamp(5, 0, 3) === 3 && u.clamp(-5, 0, 3) === 0 && u.clamp(2, 0, 3) === 2);
check('lerp goes from one number to the other', u.lerp(10, 20, 0) === 10 && u.lerp(10, 20, 1) === 20 && u.lerp(10, 20, 0.5) === 15);
const seen = new Set(Array.from({ length: 500 }, () => u.randInt(2, 5)));
check('randInt gives whole numbers, both ends included', [...seen].sort().join() === '2,3,4,5', [...seen].sort().join());
check('pick takes one of the list', Array.from({ length: 200 }, () => u.pick(['a', 'b'])).every((x) => x === 'a' || x === 'b'));
check('chance 0 never happens, chance 1 always', Array.from({ length: 200 }, () => u.chance(1) && !u.chance(0)).every(Boolean));
check('dist is the straight line', u.dist(0, 0, 3, 4) === 5);
const r = { x: 10, y: 10, w: 10, h: 10 };
check('rectangles overlap, but not when they only touch', u.rectsOverlap(r, { x: 15, y: 15, w: 9, h: 9 }) && !u.rectsOverlap(r, { x: 20, y: 10, w: 5, h: 5 }));
check('a circle hits a rectangle from outside, inside and past a corner', u.circleRect({ x: 8, y: 15, r: 3 }, r) && u.circleRect({ x: 15, y: 15, r: 1 }, r) && !u.circleRect({ x: 7, y: 7, r: 4 }, r));
const t = u.timers();
t.set('shield', 1); t.update(0.4);
const mid = t.active('shield') && Math.abs(t.left('shield') - 0.6) < 1e-9;
t.update(5);
check('timers count down to zero and stop', mid && !t.active('shield') && t.left('shield') === 0 && t.left('never set') === 0);
const again = u.timers(JSON.parse(JSON.stringify({ jump: 2 })));
check('timers carry on from a save', again.active('jump') && again.state.jump === 2);
done();
