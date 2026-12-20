// Stage 'caves': the caves (never under water), lava (or magma) at the very bottom; ctx.tops, the highest
// a cave may reach in each column, for the stages after.
import { SEA, B, CHUNK, HEIGHT } from '../defs.js';
import { caveField, caveColumn } from '../gen.js';
import { LAYER } from './chunk.js';

export const topOf = (c) => (c.lake || c.feat?.lava || c.feat?.flow ? c.h - 6 : c.h <= SEA + 3 || c.h < c.wl ? Math.min(c.h - 5, SEA - 6) : c.h);

export const caveCut = (G) => (G.caves >= 1 ? -(G.caves - 1) * 0.06 : (1 - G.caves) * 0.12);

export default {
  name: 'caves',
  reads: ['caves', 'underground'],
  chunk(ctx) {
    const { seed, cx, cz, G, blocks, cols, tops } = ctx;
    if (!(G.caves > 0)) { for (let i = 0; i < LAYER; i++) tops[i] = topOf(cols[i]); return; }
    const cave = caveField(seed, cx, cz), cv = new Float32Array(HEIGHT);
    const cut = caveCut(G);
    const deepFill = G.underground > 0 ? B.lava : B.magma;
    for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) {
      const ci = x + z * CHUNK, c = cols[ci], { h } = c, top = topOf(c);
      tops[ci] = top;
      if (top < 3) continue;
      caveColumn(cave.grid, x, z, 3, top, cv);
      for (let y = 3; y <= top; y++) if (cv[y] > cut) blocks[ci + y * LAYER] = y <= 7 ? deepFill : 0;
      if (blocks[ci + h * LAYER] === 0 && h > 1 && blocks[ci + (h - 1) * LAYER] === B.dirt) blocks[ci + (h - 1) * LAYER] = B.turf;
    }
  },
};
