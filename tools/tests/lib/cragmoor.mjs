// Helpers shared by the Cragmoor bots (bots/cragmoor-*.mjs).
import { loadGame } from './kit-stub.mjs';
import { B, BLOCKS, SEA } from '../../../games/cragmoor/defs.js';
import { setGen } from '../../../games/cragmoor/gen.js';

export const SEED = 12345;
// The land the bots' worlds are made with (games/cragmoor/worldgen.js): 3, the land every new world gets,
// with its default settings. Land 1 (worlds made before lands) and land 2 are checked by bots/cragmoor-biomes.mjs
// (their ground, byte for byte), and bots/cragmoor-land1.mjs and cragmoor-land2.mjs run the story, places and
// exploring bots again on them. CRAG_LAND=1 (or 2) runs every bot on that land (docs/testing.md).
export const LAND = process.env.CRAG_LAND ? Number(process.env.CRAG_LAND) : 3;
// A game loaded by loadGame has modules of its own (lib/kit-stub.mjs), so the bot's own imports of
// gen.js, sites.js and the rest don't know the world's land: they're told here, as the game's World is.
setGen(SEED, LAND);

export async function startGame() {
  const g = await loadGame('cragmoor');
  g.debug.reset(g.k, SEED, LAND);
  for (let i = 0; i < 10; i++) g.game.update(1 / 60, g.k);
  g.debug.homePage('create'); g.tap('a');                  // Create New World straight from LAND (the base game: every system, no preset), then Create
  for (let i = 0; i < 30; i++) g.game.update(1 / 60, g.k);
  return g;
}
export const run = (g, secs) => { for (let i = 0; i < secs * 60; i++) g.game.update(1 / 60, g.k); };

// Find a spot with flat, open ground near the player and stand on it. clear: the plants round it (tufts,
// flowers, bushes: some lands are thick with them) are cleared that many blocks each way, for a test that
// builds or tills there (it edits the chunks, so tests that count saved chunks leave it off).
export function flatSpot(d, { clear = 0 } = {}) {
  const w = d.world, P = d.S.player;
  const open = (b) => b === 0 || (b > 0 && BLOCKS[b].shape === 'cross');
  // 16 directions first (where the bots have always stood), then 48 if none of those will do
  const tries = [];
  for (let r = 0; r < 60; r++) for (let a = 0; a < 16; a++) tries.push([Math.cos(a) * r, Math.sin(a) * r]);
  for (let r = 0; r < 60; r++) for (let a = 0; a < 48; a++) tries.push([Math.cos(a * Math.PI / 24) * r, Math.sin(a * Math.PI / 24) * r]);
  for (const [ox, oz] of tries) {
    const x = Math.floor(P.x + ox), z = Math.floor(P.z + oz);
    const y = w.surface(x, z);
    let ok = y > SEA;
    for (let dz = -3; dz <= 3 && ok; dz++) for (let dx = -3; dx <= 3 && ok; dx++) {
      if (![B.turf, B.dirt, B.sand, B.snowturf].includes(w.get(x + dx, y, z + dz))) ok = false;
      for (let h = 1; h < 4 && ok; h++) if (!open(w.get(x + dx, y + h, z + dz))) ok = false;
    }
    if (ok) {
      if (clear) clearPlants(d, [x, y, z], clear);
      Object.assign(P, { x: x + 0.5, y: y + 1, z: z + 0.5, vx: 0, vy: 0, vz: 0, fallPeak: null });
      return [x, y, z];
    }
  }
  return null;
}


// Clear the plants (grass tufts, flowers, bushes) off the ground round a flatSpot, r blocks each way: a
// test that aims at the ground there (tilling, building) meets the ground, wherever the land put flowers.
export function clearPlants(d, [x, y, z], r = 3) {
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) for (let h = 1; h < 4; h++) {
    const b = d.world.get(x + dx, y + h, z + dz);
    if (b > 0 && BLOCKS[b].shape === 'cross') d.world.set(x + dx, y + h, z + dz, 0);
  }
}

// Make a test's floor: the ground round a flatSpot r blocks each way set level (turf at y, open above),
// for tests that use more room than the 7 x 7 flatSpot finds, whatever the land is like there.
export function levelGround(d, [x, y, z], r = 8) {
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    if (![B.turf, B.dirt, B.sand, B.snowturf].includes(d.world.get(x + dx, y, z + dz))) d.world.set(x + dx, y, z + dz, B.turf, 0);
    for (let h = 1; h <= 5; h++) if (d.world.get(x + dx, y + h, z + dz) !== 0) d.world.set(x + dx, y + h, z + dz, 0, 0);
  }
}
