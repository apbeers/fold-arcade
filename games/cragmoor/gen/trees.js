// Stage 'trees': trees by kind of land on a 5-block grid (trees.js builders), reaching over chunk edges;
// none in places (sites.js siteClear: villages, towns and cities too), on wonders or hamlets; beehives in
// some meadow trees.
import { hash2, rng } from '../noise.js';
import { CHUNK, HEIGHT, SEA, B } from '../defs.js';
import { K } from '../land2.js';
import { TREES, TREE_REACH } from '../trees.js';
import { setIn, TREE_MIX, NOT_TREES, TREE_SIZE, hamletNear } from '../gen.js';
import { siteClear, col } from '../sites.js';
import { wonderAt } from '../wonders.js';
import { IDX } from './chunk.js';
import { FIXED_LAND } from '../eras/common.js';

const ROOM = { sinkhole: 6, cenote: 6, geyser: 7, vent: 5, arch: 11, falls: 5, boulder: 4, log: 3, bridge: 9 };
function nearWonder(seed, x, z) {
  const w = wonderAt(seed, Math.floor(x / CHUNK), Math.floor(z / CHUNK));
  return !!w && Math.hypot(x - w.x, z - w.z) < (ROOM[w.kind] || 0) + (w.r || 0);
}

export default {
  name: 'trees',
  reads: ['trees'],
  chunk(ctx) {
    const { seed, G, blocks, meta, cols, x0, z0 } = ctx;
    const CELL = 5, M = TREE_REACH;
    const put = (wx, y, wz, id, leafy) => setIn(blocks, x0, z0, wx, y, wz, id, leafy);
    const tmax = 0.96 * Math.max(1, G.trees), fix = (G?.v ?? 4) >= FIXED_LAND;
    for (let gz = Math.floor((z0 - M) / CELL); gz <= Math.floor((z0 + CHUNK + M) / CELL); gz++) {
      for (let gx = Math.floor((x0 - M) / CELL); gx <= Math.floor((x0 + CHUNK + M) / CELL); gx++) {
        const roll = hash2(seed + 13, gx, gz);
        if (roll >= tmax) continue;
        const tx = gx * CELL + Math.floor(hash2(seed + 11, gx, gz) * CELL);
        const tz = gz * CELL + Math.floor(hash2(seed + 12, gx, gz) * CELL);
        const out = Math.max(x0 - tx, tx - (x0 + CHUNK - 1), z0 - tz, tz - (z0 + CHUNK - 1), 0);
        if (out > M) continue;
        const v = hash2(seed + 14, gx, gz);
        const colT = out === 0 ? cols[(tx - x0) + (tz - z0) * CHUNK] : col(seed, tx, tz);
        const mixK = TREE_MIX[colT.kind];
        if (!mixK || colT.oasis) continue;
        const kind = mixK[1](v);
        if (out > (TREE_SIZE[kind] || 3)) continue;
        if (roll >= Math.min(0.96, mixK[0] * (NOT_TREES.has(kind) ? 1 : G.trees))) continue;
        const wetOk = colT.kind === K.MANGROVE ? colT.h >= SEA - 4 : colT.kind === K.SWAMP ? colT.h >= SEA - 2 : colT.h >= colT.wl && colT.h >= SEA;
        if (!wetOk || colT.lake || colT.h > HEIGHT - 32) continue;
        if (hamletNear(seed, tx, tz) || siteClear(seed, tx, tz) || nearWonder(seed, tx, tz)) continue;
        // (from the fixed land: nor one leaning into a place, where its trunk was cut and its crown left in the air)
        if (fix && [[-3, 0], [3, 0], [0, -3], [0, 3]].some(([a, b]) => siteClear(seed, tx + a, tz + b))) continue;
        const tr = rng((seed ^ Math.imul(gx, 2654435761) ^ Math.imul(gz, 40503) ^ 0x51ee) | 0);
        TREES[kind](put, tx, colT.h + 1, tz, tr, SEA - 1);
        if (out === 0 && !NOT_TREES.has(kind) && kind !== 'mangrove' && kind !== 'swamp') put(tx, colT.h, tz, B.dirt, false);
        if ((kind === 'ash' || kind === 'birch' || kind === 'cherry') && (colT.kind === K.MEADOW || colT.kind === K.FLOWERS || colT.kind === K.CHERRY || colT.kind === K.FOREST || colT.kind === K.BIRCH) && hash2(seed + 19, gx, gz) < (colT.kind === K.FOREST || colT.kind === K.BIRCH ? 0.05 : 0.25)) {
          const hx = tx - x0 + 1, hy = colT.h + 3, hz = tz - z0;
          if (hx >= 0 && hx < CHUNK && hz >= 0 && hz < CHUNK && !blocks[IDX(hx, hy, hz)]) { blocks[IDX(hx, hy, hz)] = B.hive; meta[IDX(hx, hy, hz)] = 5; }
        }
      }
    }
  },
};
