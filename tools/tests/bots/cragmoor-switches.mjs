// Cragmoor checks, in plain Node: levers, buttons and pressure plates opening doors and gates.
//
//   node tools/tests/bots/cragmoor-switches.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { B, RECIPES, blockBoxes } from '../../../games/cragmoor/defs.js';
import { startGame, run, flatSpot } from '../lib/cragmoor.mjs';

const g = await startGame();
const d = g.debug, S = d.S, P = S.player, w = d.world;
d.setTime(0.3); S.timeLock = true; S.peaceful = true; S.mobs = [];
const [x, y, z] = flatSpot(d);
const Y = y + 1;
const away = () => Object.assign(P, { x: x - 5.5, y: Y, z: z + 0.5, vx: 0, vy: 0, vz: 0 });
away(); run(g, 0.3);
const door = (bx, bz) => { w.set(bx, Y, bz, B.doorlo, 0); w.set(bx, Y + 1, bz, B.doorhi, 0); };
const open = (bx, bz) => !!(w.getMeta(bx, Y, bz) & 4) && !!(w.getMeta(bx, Y + 1, bz) & 4);

check('levers, buttons and pressure plates can be made', [B.lever, B.button, B.plate].every((id) => RECIPES.some((r) => r.out === id)));

// a lever beside a door
door(x + 3, z);
w.set(x + 3, Y, z + 1, B.lever, 0);
d.interact({ id: B.lever, x: x + 3, y: Y, z: z + 1 }, g.k);
check('a lever opens the door beside it', open(x + 3, z) && w.getMeta(x + 3, Y, z + 1) & 8);
run(g, 2);
check('and it stays open', open(x + 3, z));
d.interact({ id: B.lever, x: x + 3, y: Y, z: z + 1 }, g.k);
check('flip it back and the door shuts', !open(x + 3, z));
const dist = () => { door(x + 3, z + 5); w.set(x + 3, Y, z + 8, B.lever, 0); d.interact({ id: B.lever, x: x + 3, y: Y, z: z + 8 }, g.k); return open(x + 3, z + 5); };
check('a door 3 blocks away is out of reach', !dist());

// a button
w.set(x + 3, Y, z + 1, B.button, 0);
d.interact({ id: B.button, x: x + 3, y: Y, z: z + 1 }, g.k);
check('a button opens the door', open(x + 3, z));
run(g, 0.5);
check('for a moment', open(x + 3, z));
run(g, 1.5);
check('then it shuts by itself', !open(x + 3, z) && !(w.getMeta(x + 3, Y, z + 1) & 8));

// a pressure plate and a gate
w.set(x + 3, Y, z + 1, 0, 0);
w.set(x, Y, z + 2, B.gate, 0);
w.set(x, Y, z + 1, B.plate, 0);
Object.assign(P, { x: x + 0.5, y: Y, z: z + 1.5, vx: 0, vy: 0, vz: 0 }); run(g, 0.4);
check('standing on a plate opens a gate', !!(w.getMeta(x, Y, z + 2) & 4) && w.getMeta(x, Y, z + 1) & 8);
check('the plate goes down under you', blockBoxes(B.plate, w.getMeta(x, Y, z + 1))[0][4] < blockBoxes(B.plate, 0)[0][4]);
away(); run(g, 0.4);
check('step off and it shuts', !(w.getMeta(x, Y, z + 2) & 4));
const cow = d.spawnMob('cow', x + 0.5, Y, z + 1.5); cow.think = 99; S.mobs.push(cow); run(g, 0.4);
check('an animal on the plate opens it too', !!(w.getMeta(x, Y, z + 2) & 4));
S.mobs = []; run(g, 0.4);

// two switches: the door stays open while either is on
w.set(x + 2, Y, z + 2, B.lever, 0);
d.interact({ id: B.lever, x: x + 2, y: Y, z: z + 2 }, g.k);
Object.assign(P, { x: x + 0.5, y: Y, z: z + 1.5 }); run(g, 0.4);
away(); run(g, 0.4);
check('a gate stays open while any switch near it is on', !!(w.getMeta(x, Y, z + 2) & 4));
d.interact({ id: B.lever, x: x + 2, y: Y, z: z + 2 }, g.k);
check('and shuts when the last one goes off', !(w.getMeta(x, Y, z + 2) & 4));

// a lever on a wall falls off when the wall goes
w.set(x + 6, Y, z, B.stone, 0);
w.set(x + 6, Y, z + 1, B.lever, 1);                    // DIRS[0] = toward -z: the stone
check('a lever can hang on a wall', w.get(x + 6, Y, z + 1) === B.lever && w.hasSupport(x + 6, Y, z + 1, B.lever, 1));
w.set(x + 6, Y, z, 0, 0);
check('and drops when the wall is broken', w.get(x + 6, Y, z + 1) !== B.lever);
done();
