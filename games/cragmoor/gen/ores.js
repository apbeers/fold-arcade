// Stage 'ores': veins of coal, copper, iron and sunstone, pockets of gravel and dirt; granite under the moors
// and highlands, more copper in the badlands, obsidian in a volcano, a fallen star's skyiron in a crater.
import { hash3, rng } from '../noise.js';
import { CHUNK, HEIGHT, B } from '../defs.js';
import { K } from '../land2.js';
import { IDX } from './chunk.js';

export default {
  name: 'ores',
  reads: ['ores'],
  chunk(ctx) {
    const { seed, cx, cz, G, blocks, cols, x0, z0 } = ctx;
    const r = rng((seed ^ Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663) ^ 0x3a3) | 0);
    const ore = (id, tries, ylo2, yhi, size, inside = B.stone) => {
      tries = Math.round(tries * G.ores);
      for (let t = 0; t < tries; t++) {
        let x = Math.floor(r() * CHUNK), y = ylo2 + Math.floor(r() * (yhi - ylo2)), z = Math.floor(r() * CHUNK);
        for (let s = 0; s < size; s++) {
          if (x >= 0 && x < CHUNK && z >= 0 && z < CHUNK && y > 0 && y < HEIGHT) { const i = IDX(x, y, z); if (blocks[i] === inside) blocks[i] = id; }
          const d = (r() * 6) | 0;
          if (d === 0) x++; else if (d === 1) x--; else if (d === 2) z++; else if (d === 3) z--; else if (d === 4) y++; else y--;
        }
      }
    };
    ore(B.coalore, 18, 8, 100, 9);
    ore(B.copperore, 10, 6, 72, 7);
    ore(B.ironore, 8, 3, 50, 6);
    ore(B.sunore, 2, 2, 18, 4);
    ore(B.gravel, 4 / Math.max(0.25, G.ores), 4, 60, 14);
    ore(B.dirt, 3 / Math.max(0.25, G.ores), 20, 70, 14);
    const mid = cols[8 + 8 * CHUNK].kind;
    if (mid === K.MOOR || mid === K.HIGH) ore(B.granite, 6 / Math.max(0.25, G.ores), 24, 110, 24);
    if (mid === K.BADLANDS) ore(B.copperore, 6, 30, 90, 7);
    if (mid === K.VOLCANO) ore(B.obsidian, 4, 10, 60, 6, B.basalt);
    for (const c of cols) {
      const C = c.feat?.type === 'crater' ? c.feat.C : null;
      if (!C || C.cx < x0 || C.cx >= x0 + CHUNK || C.cz < z0 || C.cz >= z0 + CHUNK || c.feat.d > 0.5) continue;
      const lx = C.cx - x0, lz = C.cz - z0, gy = c.h;
      for (let dy = -4; dy <= 3; dy++) for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
        const X = lx + dx, Z = lz + dz, y = gy + dy;
        if (X < 0 || X > 15 || Z < 0 || Z > 15) continue;
        const d = Math.hypot(dx, dy * (dy > 0 ? 1.3 : 0.8), dz);
        if (d > 2.9 + hash3(seed + 7, X, y, Z) * 0.5) continue;
        blocks[IDX(X, y, Z)] = d < 1.7 || hash3(seed + 8, X, y, Z) < 0.25 * G.ores ? B.skyironore : B.starrock;
      }
      break;
    }
  },
};
