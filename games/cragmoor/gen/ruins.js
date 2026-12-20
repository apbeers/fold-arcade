// Stage 'ruins': the old things: a lone ruin now and then, ruined hamlets, cave dungeons, sunken vaults
// (structures.js).
import { rng } from '../noise.js';
import { CHUNK, SEA } from '../defs.js';
import { buildStructures, hamletRoll, ruinRoll } from '../structures.js';
import { ruin } from '../gen.js';
import { bigSitesTouching } from '../sites.js';
import { FIXED_LAND } from '../eras/common.js';

const MEADOW = 0, FOREST = 1, DESERT = 2, TUNDRA = 3, HIGH = 4, LAKE = 6;

export default {
  name: 'ruins',
  reads: ['structures'],
  chunk(ctx) {
    const { seed, cx, cz, blocks, meta, cols, G } = ctx;
    // (from the fixed land: no lone ruin or hamlet where a town is built, whose fences stood in its doorways)
    const town = (G?.v ?? 4) >= FIXED_LAND && bigSitesTouching(seed, cx, cz).length > 0;
    if (!town && ruinRoll(seed, cx, cz) && !hamletRoll(seed, cx, cz)) {
      const c = cols[8 + 8 * CHUNK];
      if (c.h > SEA + 1 && c.biome !== HIGH && c.biome !== LAKE && c.h >= c.wl) ruin(blocks, meta, c.h, rng((seed + cx * 31 + cz * 17) | 0));
    }
    buildStructures(seed, cx, cz, blocks, meta, cols, { MEADOW, FOREST, DESERT, TUNDRA }, { hamlet: !town, fix6: (G?.v ?? 4) >= 6 });
  },
};
