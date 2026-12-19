// Helpers shared by the Cragmoor bots (bots/cragmoor-*.mjs).
import { loadGame } from './kit-stub.mjs';
import { B, BLOCKS, SEA } from '../../../games/cragmoor/defs.js';

export const SEED = 12345;
// The land the bots' worlds are made with (games/cragmoor/worldgen.js): 1, the land every bot here was
// written for (their spots, flat ground and places are this seed's in land 1, which every world made
// before lands still uses). bots/cragmoor-biomes.mjs plays land 2. CRAG_LAND=2 runs them all on land 2.
export const LAND = process.env.CRAG_LAND ? Number(process.env.CRAG_LAND) : 1;

export async function startGame() {
  const g = await loadGame('cragmoor');
  g.debug.reset(g.k, SEED, LAND);
  for (let i = 0; i < 10; i++) g.game.update(1 / 60, g.k);
  g.tap('a'); g.tap('a');                                  // Singleplayer (no worlds yet: Create New World), then Create
  for (let i = 0; i < 30; i++) g.game.update(1 / 60, g.k);
  return g;
}
export const run = (g, secs) => { for (let i = 0; i < secs * 60; i++) g.game.update(1 / 60, g.k); };

// Find a spot with flat, open ground near the player and stand on it.
export function flatSpot(d) {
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
    if (ok) { Object.assign(P, { x: x + 0.5, y: y + 1, z: z + 0.5, vx: 0, vy: 0, vz: 0, fallPeak: null }); return [x, y, z]; }
  }
  return null;
}

