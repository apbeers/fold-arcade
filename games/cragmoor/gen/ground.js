// Stage 'ground': rock, soil and the top of each column by its kind of land, water and ice, a volcano's ash,
// basalt and obsidian with its crater's lava and the flows down its sides, a star crater's rock. Whole layers
// of stone at once up to the lowest column's rock (as land 3).
import { hash2, hash3 } from '../noise.js';
import { CHUNK, HEIGHT, SEA, B } from '../defs.js';
import { K } from '../land2.js';
import { bandsFor, FROZEN, GRASSY } from '../gen.js';
import { LAYER } from './chunk.js';

export default {
  name: 'ground',
  reads: [],
  chunk(ctx) {
    const { seed, blocks, meta, cols, x0, z0, H } = ctx;
    const bands = bandsFor(seed);
    let ylo = HEIGHT;
    for (const c of cols) ylo = Math.min(ylo, c.h - 16);
    ylo = Math.max(2, ylo);
    if (ylo > 2) blocks.fill(B.stone, 3 * LAYER, (ylo + 1) * LAYER);
    for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) {
      const ci = x + z * CHUNK, c = cols[ci], { h, kind, wl } = c, wx = x0 + x, wz = z0 + z, feat = c.feat;
      blocks[ci] = B.mantle;
      for (let y = 1; y <= 2; y++) blocks[ci + y * LAYER] = hash3(seed, wx, y, wz) < 0.5 ? B.mantle : B.stone;
      const slope = Math.max(Math.abs(H(x + 1, z) - h), Math.abs(h - H(x - 1, z)), Math.abs(H(x, z + 1) - h), Math.abs(h - H(x, z - 1)));
      const soil = 3 + Math.floor(hash2(seed, wx, wz) * 2), p = hash2(seed + 9, wx, wz);
      const wet = h < wl;
      let top = B.turf, sub = B.dirt, topM = 0, deep = B.stone, deepTo = 0, lavaTo = 0;
      switch (kind) {
        case K.GLOAM: top = p < 0.55 ? B.moss : B.turf; break;
        case K.TAIGA: top = p < 0.2 ? B.moss : B.turf; break;
        case K.MOOR: top = p < 0.05 ? B.gravel : B.turf; break;
        case K.DESERT: top = sub = B.sand; deep = B.sandstone; deepTo = 8; break;
        case K.DUNES: if (c.oasis) break; top = sub = B.sand; deep = B.sandstone; deepTo = 10; break;
        case K.BADLANDS: top = h < SEA + 9 && slope < 3 ? B.redsand : B.bandclay; topM = top === B.bandclay ? bands[h] : 0; sub = B.bandclay; deep = B.bandclay; deepTo = 28; break;
        case K.SWAMP: top = wet || p < 0.3 ? B.mud : B.turf; sub = wet ? B.mud : B.dirt; break;
        case K.MANGROVE: top = wet || p < 0.5 ? B.mud : B.turf; sub = B.mud; break;
        case K.TUNDRA: case K.SNOWY: top = B.snowturf; break;
        case K.SPIKES: top = B.snow; break;
        case K.GLACIER: top = p < 0.3 ? B.snow : p < 0.38 ? B.blueice : B.packedice; sub = B.packedice; deep = B.packedice; deepTo = 7; break;
        case K.HIGH: top = h > SEA + 58 ? B.snow : p < 0.4 ? B.turf : B.stone; sub = B.stone; break;
        case K.SHORE: top = sub = B.sand; break;
        case K.STONY: top = p < 0.35 ? B.gravel : B.stone; sub = B.stone; break;
        case K.RIVER: top = p < 0.55 ? B.sand : B.gravel; sub = B.sand; break;
        case K.LAKE: case K.OASIS: top = h < wl - 3 ? (p < 0.4 ? B.clay : B.gravel) : B.sand; sub = B.sand; break;
        case K.SEA: top = h < SEA - 7 && p < 0.5 ? B.gravel : B.sand; sub = B.sand; break;
        case K.DEEP: top = p < 0.25 ? B.clay : B.gravel; sub = B.gravel; break;
        case K.REEF: top = sub = B.sand; break;
        case K.SALT: top = h < wl ? B.sand : B.saltcrust; sub = B.sand; deep = B.sandstone; deepTo = 6; break;
        case K.BASALT: top = p < 0.12 ? B.gravel : B.basalt; sub = B.basalt; deep = B.basalt; deepTo = 9; break;
        case K.CRATER: {
          const t = feat.d / feat.C.R;
          top = t < 0.35 ? (p < 0.6 ? B.starrock : B.gravel) : t < 0.75 ? (p < 0.5 ? B.gravel : p < 0.75 ? B.stone : B.starrock) : (p < 0.3 ? B.gravel : B.dirt);
          sub = t < 0.5 ? B.starrock : B.stone;
          break;
        }
        default: break;
      }
      if (feat?.type === 'volcano') {
        const V = feat.V;
        top = p < 0.4 ? B.ash : B.basalt; sub = B.basalt; deep = B.basalt; deepTo = 14;
        if (feat.d < V.cr) { top = B.obsidian; lavaTo = V.lava; }
        else if (feat.d < V.cr + 1.8) top = p < 0.7 ? B.obsidian : B.basalt;
        else if (feat.flow) { top = B.lava; sub = B.obsidian; }
        else if (h < wl) top = p < 0.5 ? B.basalt : B.gravel;
      }
      if (GRASSY.has(kind) && !wet && (slope >= 4 || (slope >= 3 && kind === K.HIGH))) { top = B.stone; topM = 0; if (slope >= 6) sub = B.stone; }
      if (kind === K.BADLANDS && slope >= 3) { top = B.bandclay; topM = bands[h]; }
      const frozen = FROZEN.has(kind) || c.temp < -0.38;
      const yTop = Math.max(h, wl, lavaTo);
      for (let y = ylo + 1; y <= yTop; y++) {
        let id, m = 0;
        if (y > h) id = y <= lavaTo ? B.lava : frozen && y === wl ? B.ice : B.water;
        else if (y < h - soil) {
          if (deepTo && y > h - deepTo) { id = deep; if (id === B.bandclay) m = bands[y]; else if (id === B.packedice && hash3(seed, wx, y, wz) < 0.12) id = B.blueice; }
          else id = B.stone;
        } else if (y < h) { id = sub; if (id === B.bandclay) m = bands[y]; }
        else { id = top; m = topM; }
        const i = ci + y * LAYER;
        blocks[i] = id;
        if (m) meta[i] = m;
      }
    }
    // the lava flows' banks: obsidian beside a lava streak
    for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) {
      const c = cols[x + z * CHUNK];
      if (!c.feat?.flow) continue;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X = x + dx, Z = z + dz;
        if (X < 0 || X > 15 || Z < 0 || Z > 15) continue;
        const n = cols[X + Z * CHUNK];
        if (!n.feat?.flow && n.feat?.type === 'volcano' && n.h >= n.wl) blocks[X + Z * CHUNK + n.h * LAYER] = B.obsidian;
      }
    }
  },
};
