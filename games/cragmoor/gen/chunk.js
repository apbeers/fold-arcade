// Land 4: one chunk being made, handed from stage to stage (gen/index.js). Every stage reads and writes it.
//
//   ctx = { seed, cx, cz, G, x0, z0, blocks, meta, cols, H(x, z), tops, w, colAt(x, z), at(x, y, z) }
//
// cols: the chunk's 256 columns from the land's shape (land2.js column2: height, kind of land, water level,
// temperature, features), x + z * 16. w: a writer in world coordinates (sites.js writer: anything outside
// the chunk is ignored), for stages that build things bigger than a chunk a slice at a time.

import { CHUNK, HEIGHT } from '../defs.js';
import { writer, col } from '../sites.js';

export const LAYER = CHUNK * CHUNK;
export const IDX = (x, y, z) => x + z * CHUNK + y * LAYER;

export function makeChunk(seed, cx, cz, G) {
  const blocks = new Uint16Array(LAYER * HEIGHT), meta = new Uint8Array(LAYER * HEIGHT);
  const x0 = cx * CHUNK, z0 = cz * CHUNK, cols = new Array(LAYER);     // (filled by the shape stage)
  const w = writer(cx, cz, blocks, meta);
  w.v3 = true;                                    // (sites.js: stilts go down to the ground)
  const ctx = {
    seed, cx, cz, G, x0, z0, blocks, meta, cols, w,
    tops: new Int16Array(LAYER),                  // the highest y caves may reach in each column (stage caves)
    H: (x, z) => cols[(x < 0 ? 0 : x > 15 ? 15 : x) + (z < 0 ? 0 : z > 15 ? 15 : z) * CHUNK].h,
    colAt: (x, z) => (w.inside(x, z) ? cols[(x - x0) + (z - z0) * CHUNK] : col(seed, x, z)),
  };
  return ctx;
}
