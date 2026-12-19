// Cragmoor checks, in plain Node: wild hives, bees, honey and the Cooking Pot.
//
//   node tools/tests/bots/cragmoor-bees.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { B, I, RECIPES, ITEMS, CHUNK } from '../../../games/cragmoor/defs.js';
import { generateChunk } from '../../../games/cragmoor/gen.js';
import { countItem } from '../../../games/cragmoor/inventory.js';
import { startGame, run, flatSpot, SEED } from '../lib/cragmoor.mjs';

let hives = 0;
for (let cz = -4; cz < 4; cz++) for (let cx = -4; cx < 4; cx++) hives += generateChunk(SEED, cx, cz).blocks.filter((b) => b === B.hive).length;
check('wild beehives hang on trees', hives >= 2, `${hives} in 64 chunks`);
check('a glass jar, a hive and a cooking pot can be made', [I.jar, B.hive, B.pot].every((id) => RECIPES.some((r) => r.out === id)));
const potFoods = RECIPES.filter((r) => r.at === 'pot').map((r) => r.out);
// (it brews too since the fourth batch of places: brews are drinks, not dishes, so they're left out here)
check('the Cooking Pot makes four dishes', [I.honeycake, I.fishstew, I.rootstew, I.glazed].every((id) => potFoods.includes(id)) && potFoods.filter((id) => !ITEMS[id].brew).every((id) => ITEMS[id].food >= 10));
check('and brews', potFoods.includes(I.brew));

const g = await startGame();
const d = g.debug, S = d.S, P = S.player, w = d.world;
d.setTime(0.3); S.timeLock = true;
const [x, y, z] = flatSpot(d);
const Y = y + 1;
// a hive on a post, flowers around
w.set(x + 3, Y, z, B.ashlog, 0); w.set(x + 3, Y + 1, z, B.ashlog, 0); w.set(x + 3, Y + 2, z, B.hive, 0);
for (let i = -2; i <= 2; i++) for (const dz of [-2, 2]) w.set(x + 3 + i, Y, z + dz, B.redbloom, 0);
S.mobs = [];
let filled = false;
for (let i = 0; i < 400 && !filled; i++) { run(g, 1); filled = w.getMeta(x + 3, Y + 2, z) >= 5; }
check('a hive near flowers fills with honey', filled);
// (this hive's bees: the land may have wild hives of its own nearby, in a flower meadow)
const HIVE = `${x + 3},${Y + 2},${z}`, ours = (m) => m.type === 'bee' && m.home?.key === HIVE;
for (let i = 0; i < 60 && !S.mobs.some(ours); i++) run(g, 1);   // each look around the hive has a 1 in 2 chance of a bee
const bees = S.mobs.filter(ours);
check('bees come out of it by day', bees.length > 0 && bees.every((b) => b.home));
// watch every bee from the hive for 20 s (at one moment they may all be on flowers or back inside,
// and the first ones out may go home before they rise)
let far = false, flew = false;
for (let i = 0; i < 80; i++) {
  run(g, 0.25);
  for (const b of S.mobs) if (ours(b)) { far ||= Math.hypot(b.x - x - 3.5, b.z - z - 0.5) >= 12; flew ||= !b.onGround && w.get(b.x, b.y - 0.6, b.z) === 0; }   // off the ground, wherever it is
}
check('and stay near their hive', !far);
check('they fly', flew);

// taking honey: a jar gives a Honey Jar, and the bees get angry
P.inv.fill(null); P.inv[0] = { id: I.jar, n: 2 }; P.hand = 0;
Object.assign(P, { x: x + 1.5, y: Y, z: z + 0.5, vx: 0, vy: 0, vz: 0 });
// bring the bees in beside the hive first: this checks stinging, not finding the way back past the terrain
for (const b of S.mobs) if (b.type === 'bee') Object.assign(b, { x: x + 2.5, y: Y + 2.2, z: z + 0.5, vx: 0, vy: 0, vz: 0 });
d.interact({ id: B.hive, x: x + 3, y: Y + 2, z }, g.k);
check('a jar on a full hive gives honey', countItem(P.inv, I.honey) === 1 && countItem(P.inv, I.jar) === 1 && w.getMeta(x + 3, Y + 2, z) === 0);
check('taking honey makes the bees angry', S.mobs.filter((m) => m.type === 'bee').some((b) => b.angry > 0 && b.foe === P));
const hp0 = P.hp;
for (let i = 0; i < 28 && P.hp >= hp0; i++) run(g, 0.5);   // they stay angry 15 s; far ones take a while to come back
check('angry bees sting', P.hp < hp0);
d.interact({ id: B.hive, x: x + 3, y: Y + 2, z }, g.k);
check('an empty hive gives nothing', countItem(P.inv, I.honey) === 1);
// shears, with a torch nearby: honeycomb, and calm bees
for (const b of S.mobs) if (b.type === 'bee') { b.angry = 0; b.foe = null; }
w.set(x + 3, Y + 2, z, B.hive, 5);
w.set(x + 2, Y, z, B.torch, 0);
P.inv[1] = { id: I.shears, n: 1 }; P.hand = 1;
d.interact({ id: B.hive, x: x + 3, y: Y + 2, z }, g.k);
check('shears on a full hive give honeycomb', countItem(P.inv, I.comb) === 3);
check('a torch nearby keeps the bees calm', !S.mobs.some((m) => m.type === 'bee' && m.angry > 0));

// the Cooking Pot is a station
w.set(x - 1, Y, z, B.pot, 0);
S.stations = null;
g.tap('select'); run(g, 0.1);
check('a Cooking Pot nearby counts as a station', S.stations?.has('pot'));
g.tap('b'); run(g, 0.1);
// night: bees go home
S.mobs = S.mobs.filter((m) => m.type === 'bee');
for (const b of S.mobs) { b.angry = 0; b.foe = null; }   // angry bees stay out (and something may have hit one)
const n0 = S.mobs.length;
d.setTime(0.9);
for (let i = 0; i < 60 && S.mobs.filter((m) => m.type === 'bee').length >= n0 && n0; i++) run(g, 1);   // each bee: a 2 in 5 chance every 4 s
check('at night the bees go home', S.mobs.filter((m) => m.type === 'bee').length < n0 || n0 === 0);
void CHUNK;
done();
