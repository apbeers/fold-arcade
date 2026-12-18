// Cragmoor checks, in plain Node: sheep, shearing, wool growing back, dyes, coloured wool, carpets and beds.
// Shared helpers: tools/tests/lib/cragmoor.mjs. All Cragmoor bots: tools/tests/run.sh cragmoor
//
//   node tools/tests/bots/cragmoor-sheep.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { MOBS, packAnimals, unpackAnimals } from '../../../games/cragmoor/mobs.js';
import { B, I, BLOCKS, ITEMS, RECIPES, COLORS, WOOL0, CARPET0, BED0, DYE0, blockBoxes } from '../../../games/cragmoor/defs.js';
import { craft, recipeList, newBag, addItem, countItem } from '../../../games/cragmoor/inventory.js';
import { startGame, run, flatSpot } from '../lib/cragmoor.mjs';

const g = await startGame();
const d = g.debug, S = d.S, P = S.player;
S.setMode('peaceful');
const spot = flatSpot(d);
check('found flat ground', !!spot);
const [x0, y0, z0] = spot;

// ---------------------------------------------------------------- shearing
check('twelve colours of wool, carpet, bed and dye', COLORS.length === 12 && COLORS.every((_, c) => BLOCKS[WOOL0 + c] && BLOCKS[CARPET0 + c] && BLOCKS[BED0 + c]?.bed && ITEMS[DYE0 + c]?.dye === c));
const sheep = d.spawnMob('sheep', x0 + 2.5, y0 + 1, z0 + 0.5);
sheep.color = 0;
S.mobs.push(sheep);
run(g, 0.5);
P.inv.fill(null); P.inv[0] = { id: I.shears, n: 1 }; P.hand = 0;
d.feedAnimal(sheep, P.inv[0], g.k);
check('shears take a sheep’s wool', sheep.shorn && S.loose.some((l) => l.item === WOOL0), `${S.loose.map((l) => l.item)}`);
check('the shears wear a little', P.inv[0]?.dmg === 1);
const n0 = S.loose.filter((l) => l.item === WOOL0).length;
d.feedAnimal(sheep, P.inv[0], g.k);
check('a shorn sheep has no more wool', S.loose.filter((l) => l.item === WOOL0).length === n0);
sheep.woolT = 0.2; run(g, 0.5);
check('its wool grows back', !sheep.shorn);
Object.assign(P, { x: sheep.x, z: sheep.z, y: y0 + 1 });
run(g, 1.5);
check('walking over the wool picks it up', countItem(P.inv, WOOL0) >= 1, `${countItem(P.inv, WOOL0)}`);

// ---------------------------------------------------------------- dyes
const blue = DYE0 + COLORS.findIndex(([k]) => k === 'blue');
P.inv[1] = { id: blue, n: 2 }; P.hand = 1;
d.feedAnimal(sheep, P.inv[1], g.k);
check('a dye colours a sheep', COLORS[sheep.color][0] === 'blue' && P.inv[1]?.n === 1);
d.feedAnimal(sheep, P.inv[0], g.k);
const blueWool = WOOL0 + sheep.color;
check('a blue sheep gives blue wool', S.loose.some((l) => l.item === blueWool));
const back = unpackAnimals(JSON.parse(JSON.stringify(packAnimals([{ ...sheep, kept: true }]))))[0];
check('a dyed, shorn sheep is saved that way', back.color === sheep.color && back.shorn && back.woolT > 0);
check('wild sheep are mostly white', (() => { let w = 0; for (let i = 0; i < 400; i++) if (d.spawnMob('sheep', 0, 0, 0).color === 0) w++; return w > 260 && w < 380; })());

// ---------------------------------------------------------------- crafting with wool
const bag = newBag();
addItem(bag, B.redbloom, 1); addItem(bag, WOOL0, 8); addItem(bag, B.ashplanks, 3);
const red = DYE0 + COLORS.findIndex(([k]) => k === 'red');
const byOut = (id) => RECIPES.find((r) => r.out === id);
check('an ember bloom makes red dye', craft(bag, byOut(red)) && countItem(bag, red) === 2);
const redWool = WOOL0 + 4;
check('white wool and a dye make coloured wool', craft(bag, byOut(redWool)) && craft(bag, byOut(redWool)) && countItem(bag, redWool) === 2);
check('two wool make three carpets', craft(bag, byOut(CARPET0)) && countItem(bag, CARPET0) === 3);
check('every mixed dye has a recipe', COLORS.every((_, c) => RECIPES.some((r) => r.out === DYE0 + c)));
check('beds are made at a Workbench', RECIPES.filter((r) => r.out >= BED0 && r.out < BED0 + 12).every((r) => r.at === 'bench'));
check('a carpet is a thin layer you walk over', blockBoxes(CARPET0, 0)[0][4] < 0.1 && !BLOCKS[CARPET0].solid);

// ---------------------------------------------------------------- a coloured bed works like a bedroll
d.world.set(x0, y0 + 1, z0 + 3, BED0 + 9, 0);
S.bed = null;
d.interact({ x: x0, y: y0 + 1, z: z0 + 3, id: BED0 + 9, face: [0, 1, 0] }, g.k);
check('a blue bed sets where you wake', S.bed && S.bed[0] === x0 + 0.5);

// ---------------------------------------------------------------- a sheep killed with its wool drops it
const s2 = d.spawnMob('sheep', P.x + 1, P.y, P.z); s2.color = 6; S.mobs.push(s2);
d.mobHooks().died(s2);
run(g, 1.5);
check('a sheep drops its wool', countItem(P.inv, WOOL0 + 6) === 1);

done();
