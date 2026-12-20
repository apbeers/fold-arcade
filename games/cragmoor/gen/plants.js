// Stage 'plants': grass, flowers, bushes, canes by water, cactus, coral and lily pads, by kind of land.
import { hash2 } from '../noise.js';
import { CHUNK, HEIGHT, B, PLANT_GROUND } from '../defs.js';
import { K } from '../land2.js';
import { IDX, LAYER } from './chunk.js';

export default {
  name: 'plants',
  reads: ['plants'],
  chunk(ctx) {
    const { seed, G, blocks, meta, cols, x0, z0 } = ctx, pl = G.plants;
    if (!(pl > 0)) return;
    const waterBeside = (x, z) => { for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = cols[Math.max(0, Math.min(15, x + dx)) + Math.max(0, Math.min(15, z + dz)) * CHUNK]; if (n.h < n.wl) return true; } return false; };
    for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) {
      const ci = x + z * CHUNK, c = cols[ci], { h, kind, wl } = c, wx = x0 + x, wz = z0 + z;
      if (h + 3 >= HEIGHT) continue;
      const p = hash2(seed + 77, wx, wz) / pl, q = hash2(seed + 78, wx, wz);
      if (h < wl) {
        if (kind === K.REEF && p < 0.24 && h + 2 < wl) {
          blocks[IDX(x, h + 1, z)] = B.coral; meta[IDX(x, h + 1, z)] = Math.floor(q * 4);
          if (p < 0.07 && h + 3 < wl) { blocks[IDX(x, h + 2, z)] = B.coral; meta[IDX(x, h + 2, z)] = Math.floor(q * 16) & 3; }
        }
        if ((kind === K.SWAMP || kind === K.MANGROVE || kind === K.LAKE) && h >= wl - 3 && p < 0.1 && blocks[IDX(x, wl, z)] === B.water && wl + 1 < HEIGHT && !blocks[IDX(x, wl + 1, z)]) blocks[IDX(x, wl + 1, z)] = B.lilypad;
        continue;
      }
      const top = blocks[ci + h * LAYER], above = ci + (h + 1) * LAYER;
      if (blocks[above] !== 0 || !PLANT_GROUND.has(top)) continue;
      const put = (id) => { blocks[above] = id; };
      if (c.temp > -0.1 && p < (kind === K.SWAMP || kind === K.MANGROVE ? 0.04 : 0.22) && (top === B.turf || top === B.sand || top === B.mud || top === B.redsand) && waterBeside(x, z)) {
        const n = 1 + Math.floor(q * 3);
        for (let k = 1; k <= n; k++) blocks[IDX(x, h + k, z)] = B.cane;
        continue;
      }
      if (c.oasis) { if (top === B.turf) { if (p < 0.3) put(B.tallgrass); else if (p < 0.4) put(B.tuft); } continue; }
      switch (kind) {
        case K.MEADOW: if (top === B.turf) { if (p < 0.2) put(B.tuft); else if (p < 0.225) put(B.redbloom); else if (p < 0.25) put(B.goldbloom); else if (p < 0.254) put(B.berrybush); else if (p < 0.3) put(B.tallgrass); } break;
        case K.FLOWERS: if (top === B.turf) { if (p < 0.14) put(B.tuft); else if (p < 0.23) put(B.redbloom); else if (p < 0.32) put(B.goldbloom); else if (p < 0.37) put(B.frostbell); else if (p < 0.42) put(B.tallgrass); else if (p < 0.43) put(B.berrybush); } break;
        case K.FOREST: case K.BIRCH: if (top === B.turf) { if (p < 0.12) put(B.tuft); else if (p < 0.135) put(B.berrybush); else if (p < 0.142) put(B.redbloom); else if (p < 0.148) put(kind === K.BIRCH ? B.goldbloom : B.frostbell); } break;
        case K.GLOAM: if (p < 0.05) put(B.woodcap); else if (p < 0.1 && top === B.turf) put(B.tuft); break;
        case K.TAIGA: if (p < 0.04) put(B.berrybush); else if (p < 0.1) put(B.tuft); else if (p < 0.112) put(B.woodcap); break;
        case K.CHERRY: if (top === B.turf) { if (p < 0.3) put(B.petals); else if (p < 0.4) put(B.tuft); else if (p < 0.41) put(B.redbloom); } break;
        case K.JUNGLE: if (p < 0.012) put(B.melon); else if (p < 0.25) put(B.tallgrass); else if (p < 0.4) put(B.tuft); else if (p < 0.42) put(B.berrybush); break;
        case K.SAVANNA: if (p < 0.35) put(B.tallgrass); else if (p < 0.42) put(B.tuft); else if (p < 0.426) put(B.deadbush); break;
        case K.SWAMP: case K.MANGROVE: if (p < 0.15) put(B.tuft); else if (p < 0.18) put(B.woodcap); break;
        case K.MOOR: if (p < 0.4) put(B.heather); else if (p < 0.47) put(B.tuft); else if (p < 0.5) put(B.tallgrass); else if (p < 0.503) put(B.goldbloom); break;
        case K.TUNDRA: if (p < 0.03) put(B.tuft); break;
        case K.SNOWY: if (p < 0.008) put(B.tuft); break;
        case K.HIGH: if (top === B.turf && p < 0.08) put(B.tuft); else if (top === B.turf && p < 0.085) put(B.frostbell); break;
        case K.CRATER: if (top === B.dirt && p < 0.08) put(B.deadbush); break;
        case K.DESERT: case K.DUNES: case K.BADLANDS:
          if (p < (kind === K.BADLANDS ? 0.005 : 0.008) && (top === B.sand || top === B.redsand)) {
            const tall = 1 + Math.floor(q * 3);
            for (let k = 1; k <= tall; k++) blocks[IDX(x, h + k, z)] = B.cactus;
          } else if (p < 0.025) put(B.deadbush);
          break;
        default: break;
      }
    }
  },
};
