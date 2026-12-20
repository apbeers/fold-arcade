// Stage 'ruins': the old things: a lone ruin now and then, ruined hamlets, cave dungeons, sunken vaults
// (structures.js).
import { rng } from '../noise.js';
import { CHUNK, SEA } from '../defs.js';
import { buildStructures, hamletRoll, ruinRoll } from '../structures.js';
import { ruin } from '../gen.js';

const MEADOW = 0, FOREST = 1, DESERT = 2, TUNDRA = 3, HIGH = 4, LAKE = 6;

export default {
  name: 'ruins',
  reads: ['structures'],
  chunk(ctx) {
    const { seed, cx, cz, blocks, meta, cols } = ctx;
    if (ruinRoll(seed, cx, cz) && !hamletRoll(seed, cx, cz)) {
      const c = cols[8 + 8 * CHUNK];
      if (c.h > SEA + 1 && c.biome !== HIGH && c.biome !== LAKE && c.h >= c.wl) ruin(blocks, meta, c.h, rng((seed + cx * 31 + cz * 17) | 0));
    }
    buildStructures(seed, cx, cz, blocks, meta, cols, { MEADOW, FOREST, DESERT, TUNDRA });
  },
};
