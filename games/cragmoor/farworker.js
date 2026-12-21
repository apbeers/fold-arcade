// Cragmoor's far-land worker: builds the big-block tiles of distant land off the main thread (farsample.js), keeps the
// ones it built (a tile comes back in many batches as you move), and joins each batch's tiles into one mesh
// for farland.js, which asks.
//   { op: 'world' }                                  another world: forget everything built and known
//   { op: 'palette', palette }                       the blocks' colours (once, and when the texture pack changes)
//   { op: 'known', list: [[x, z, y], ...] }          real heights where players changed the land
//   { op: 'batch', job, seed, bx, bz, at, tiles: [{ x0, z0, size, flags }] }
//     -> { job, pos, col, quads, parts, ymin, ymax, ms, built }   (pos Int16 x y z w in eighths from (bx, bz), col rgba;
//        the tiles in order round `at`, where you are, each one's quads in parts: farsample.js joinTiles)

import { sampleTile, joinTiles } from './farsample.js';

const KEEP = 240;                    // tiles kept built
let palette = {};
const known = new Map();
const cache = new Map();             // "x0,z0,size,flags" -> mesh (oldest first)

self.onmessage = (e) => {
  const d = e.data;
  try {
    if (d.op === 'world') { cache.clear(); known.clear(); } else if (d.op === 'palette') { palette = d.palette || {}; cache.clear(); } else if (d.op === 'known') {
      for (const [x, z, y] of d.list) {
        known.set(x + ',' + z, y);
        for (const key of [...cache.keys()]) {
          const [x0, z0, size] = key.split(',').map(Number), m = size / 16 + 8;     // (and the ring round it: its walls)
          if (x >= x0 - m && x <= x0 + size + m && z >= z0 - m && z <= z0 + size + m) cache.delete(key);
        }
      }
    } else if (d.op === 'batch') {
      const t0 = performance.now();
      let built = 0;
      const list = d.tiles.map((t) => {
        const key = `${t.x0},${t.z0},${t.size},${t.flags}`;
        let m = cache.get(key);
        if (m) cache.delete(key);
        else { m = sampleTile(d.seed, t.x0, t.z0, t.size, palette, known, t.flags); built++; }
        cache.set(key, m);
        return { m, x0: t.x0, z0: t.z0, size: t.size };
      });
      while (cache.size > KEEP) cache.delete(cache.keys().next().value);
      const r = joinTiles(list, d.bx, d.bz, d.at);
      self.postMessage({ job: d.job, ...r, ms: performance.now() - t0, built }, [r.pos.buffer, r.col.buffer, r.parts.buffer]);
    }
  } catch (err) {
    self.postMessage({ job: d.job, error: String(err && err.stack || err) });
  }
};
