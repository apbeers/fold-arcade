// World generation: turns (seed, chunk x, chunk z) into blocks. Deterministic, so a
// world is just its seed plus the chunks the player changed. Runs in the world worker
// (and in Node for the tests).
//
// Terrain is a height field from layered 2D noise (continents, hills, mountain ridges),
// biomes from temperature and moisture noise, caves from 3D noise (big caverns plus
// long winding tunnels), then ores, magma lakes at the bottom, trees, plants and the
// odd ruin with a chest.

import { makeNoise, hash2, hash3, rng } from './noise.js';
import { CHUNK, HEIGHT, SEA, B, PLANT_GROUND } from './defs.js';
import { buildStructures, hamletRoll, ruinRoll } from './structures.js';
import { buildSites, siteClear } from './sites.js';
import { column2, K, KINDS, biomeTints } from './land2.js';
import { landDefaults, setGen, genOf, landOf, genMap, withLocal } from './worldgen.js';
import { TREES, TREE_REACH } from './trees.js';
import { generateLand3 } from './gen3.js';
import { generateLand4 } from './gen/index.js';

export const BIOMES = ['Meadow', 'Forest', 'Desert', 'Tundra', 'Highlands', 'Shore', 'Lake'];
const MEADOW = 0, FOREST = 1, DESERT = 2, TUNDRA = 3, HIGH = 4, SHORE = 5, LAKE = 6;

// ---------------------------------------------------------------- land versions and settings
// A world's generation settings (worldgen.js; saved with it as `gen`, worlds.js) say how its ground is made.
// Worlds from before lands have none and are land 1: column() and generateChunk() below, never changed,
// so their saved chunks meet fresh ground without a seam and their places stay put. New worlds are land 2
// (land2.js) with their settings. Everything that asks the seed about the ground (sites.js and the places,
// the map, the spawn) goes through column(seed, ...), which reads the seed's settings here: setGen() when
// a world opens (worlds.js), and in the world worker with every chunk it makes (each message carries them).
export { setGen, genOf, landOf, onGenChange } from './worldgen.js';
const DEFAULT_LANDS = [null, null, landDefaults(2), landDefaults(3), landDefaults(4)];
// A biome's own name (land 2 has many more kinds than the seven families).
export const biomeName = (c) => (c.kind != null && KINDS[c.kind] ? KINDS[c.kind].name : BIOMES[c.biome]);

const noiseCache = new Map();
export function noiseFor(seed) {
  if (!noiseCache.has(seed)) {
    noiseCache.set(seed, {
      a: makeNoise(seed), b: makeNoise(seed + 101), c: makeNoise(seed + 202), d: makeNoise(seed + 303),
      cave1: makeNoise(seed + 404), cave2: makeNoise(seed + 505), cave3: makeNoise(seed + 606),
    });
  }
  return noiseCache.get(seed);
}

// Ground height (the y of the top solid block) and biome of a world column. g: the seed's own settings
// (genOf) unless given; 1 for land 1, 2 or 3 for that land's defaults.
export function column(seed, x, z, g = genMap.get(seed)) {
  if (g && g !== 1) return column2(seed, x, z, typeof g === 'number' ? DEFAULT_LANDS[g] : g);
  const N = noiseFor(seed);
  const cont = N.a.fbm2(x / 700, z / 700, 3);
  const hills = N.b.fbm2(x / 110, z / 110, 4);
  const detail = N.b.n2(x / 24, z / 24);
  const ridgeMask = Math.max(0, N.c.fbm2(x / 420, z / 420, 2) + 0.05);
  const ridge = 1 - Math.abs(N.c.fbm2(x / 160 + 50, z / 160 - 50, 3));
  let h = SEA + 5 + cont * 22 + hills * 9 + detail * 1.5;
  h += Math.pow(ridgeMask, 1.4) * ridge * ridge * 95;
  h = Math.max(6, Math.min(HEIGHT - 10, Math.round(h)));

  const temp = N.d.fbm2(x / 520 + 100, z / 520, 2);
  const wet = N.d.fbm2(x / 380 - 300, z / 380 + 70, 2);
  let biome;
  if (h < SEA - 1) biome = LAKE;
  else if (h <= SEA + 1 && temp > -0.3) biome = SHORE;
  else if (h > SEA + 42) biome = HIGH;
  else if (temp > 0.28 && wet < 0.05) biome = DESERT;
  else if (temp < -0.3) biome = TUNDRA;
  else if (wet > 0.12) biome = FOREST;
  else biome = MEADOW;
  return { h, biome, kind: biome, temp, wet };
}

export const IDX = (x, y, z) => x + z * CHUNK + y * CHUNK * CHUNK;

// Cave density on a coarse grid, interpolated: carving every block with 3D noise
// directly would be several times slower.
const CS = 4, CY = 4;
export function caveField(seed, cx, cz) {
  const N = noiseFor(seed);
  const nx = CHUNK / CS + 1, ny = HEIGHT / CY + 1;
  const f = new Float32Array(nx * nx * ny);
  for (let gy = 0; gy < ny; gy++) for (let gz = 0; gz < nx; gz++) for (let gx = 0; gx < nx; gx++) {
    const x = cx * CHUNK + gx * CS, y = gy * CY, z = cz * CHUNK + gz * CS;
    // Caverns: blobs of 3D noise, more common deep down.
    const cav = N.cave1.fbm3(x / 48, y / 26, z / 48, 2) + (y < 30 ? (30 - y) * 0.006 : 0);
    // Tunnels: where two noise fields both cross zero, a thin winding tube.
    const t1 = N.cave2.n3(x / 64, y / 40, z / 64), t2 = N.cave3.n3(x / 64, y / 40, z / 64);
    const tube = 0.09 - Math.sqrt(t1 * t1 + t2 * t2);
    f[gx + gz * nx + gy * nx * nx] = Math.max(cav - 0.52, tube * 2.2);
  }
  const sample = (x, y, z) => {
    const fx = x / CS, fy = y / CY, fz = z / CS;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), z0 = Math.floor(fz);
    const tx = fx - x0, ty = fy - y0, tz = fz - z0;
    const x1 = Math.min(x0 + 1, nx - 1), y1 = Math.min(y0 + 1, ny - 1), z1 = Math.min(z0 + 1, nx - 1);
    const g = (a, b, c) => f[a + c * nx + b * nx * nx];
    const l = (a, b, t) => a + (b - a) * t;
    return l(
      l(l(g(x0, y0, z0), g(x1, y0, z0), tx), l(g(x0, y0, z1), g(x1, y0, z1), tx), tz),
      l(l(g(x0, y1, z0), g(x1, y1, z0), tx), l(g(x0, y1, z1), g(x1, y1, z1), tx), tz), ty);
  };
  sample.grid = { f, nx, ny };
  return sample;
}

// The cave field at one block (x, y, z) in world coordinates, exactly as caveColumn gives it in the block's own
// chunk (its grid's nodes lie on world multiples of CS and CY, so any chunk's grid has the same values there):
// for land 6's trees, which keep off ground a cave has opened, even in the next chunk.
function caveNode(N, x, y, z) {
  const cav = N.cave1.fbm3(x / 48, y / 26, z / 48, 2) + (y < 30 ? (30 - y) * 0.006 : 0);
  const t1 = N.cave2.n3(x / 64, y / 40, z / 64), t2 = N.cave3.n3(x / 64, y / 40, z / 64);
  return Math.fround(Math.max(cav - 0.52, (0.09 - Math.sqrt(t1 * t1 + t2 * t2)) * 2.2));
}
export function caveAt(seed, x, y, z) {
  const N = noiseFor(seed), ny = HEIGHT / CY + 1;
  const lx = ((x % CHUNK) + CHUNK) % CHUNK, lz = ((z % CHUNK) + CHUNK) % CHUNK;
  const fx = lx / CS, fz = lz / CS, xa = Math.floor(fx), za = Math.floor(fz), tx = fx - xa, tz = fz - za;
  const X0 = x - lx + xa * CS, Z0 = z - lz + za * CS, X1 = X0 + CS, Z1 = Z0 + CS;     // (nx - 1 never caps: lx < CHUNK)
  const gy = (y / CY) | 0, Ya = gy * CY, Yb = Math.min(gy + 1, ny - 1) * CY;
  const lay = (Y) => { const f00 = caveNode(N, X0, Y, Z0), f10 = caveNode(N, X1, Y, Z0), f01 = caveNode(N, X0, Y, Z1), f11 = caveNode(N, X1, Y, Z1); return (f00 + (f10 - f00) * tx) * (1 - tz) + (f01 + (f11 - f01) * tx) * tz; };
  const lo = lay(Ya), hi = lay(Yb);
  return lo + (hi - lo) * (y / CY - gy);
}

// The same field as caveField's sampler, a column at a time from y0 to y1, into out[y] (land 2's faster loop).
export function caveColumn(grid, x, z, y0, y1, out) {
  const { f, nx } = grid, L = nx * nx;
  const fx = x / CS, fz = z / CS, xa = Math.floor(fx), za = Math.floor(fz), tx = fx - xa, tz = fz - za;
  const xb = Math.min(xa + 1, nx - 1), zb = Math.min(za + 1, nx - 1);
  const i00 = xa + za * nx, i10 = xb + za * nx, i01 = xa + zb * nx, i11 = xb + zb * nx;
  const ny = grid.ny;
  let prev = -1, lo = 0, hi = 0;
  for (let y = y0; y <= y1; y++) {
    const gy = (y / CY) | 0;
    if (gy !== prev) {
      prev = gy;
      const a = gy * L, b = Math.min(gy + 1, ny - 1) * L;
      lo = (f[a + i00] + (f[a + i10] - f[a + i00]) * tx) * (1 - tz) + (f[a + i01] + (f[a + i11] - f[a + i01]) * tx) * tz;
      hi = (f[b + i00] + (f[b + i10] - f[b + i00]) * tx) * (1 - tz) + (f[b + i01] + (f[b + i11] - f[b + i01]) * tx) * tz;
    }
    out[y] = lo + (hi - lo) * (y / CY - gy);
  }
}

// A chunk's biome colours for the mesher (land 2 only; null: everything as painted). gen as for generateChunk.
export function chunkTints(seed, cx, cz, gen) {
  if (gen !== undefined) setGen(seed, gen);
  const G = genOf(seed);
  return G && G.v >= 2 ? biomeTints(seed, cx, cz, G) : null;
}

// local: the chunk's region's own chunk-local settings (worldgen.js withLocal: a world changed for land not
// made yet, edit/history.js), or none: the world's own.
export function generateChunk(seed, cx, cz, gen, local = null) {
  if (gen !== undefined) setGen(seed, gen);
  const land = landOf(seed);
  if (land >= 4) return generateLand4(seed, cx, cz, withLocal(genOf(seed), local));     // land 4: gen/'s stages (gen/index.js)
  if (land === 3) return generateLand3(seed, cx, cz, withLocal(genOf(seed), local));
  if (land === 2) return generateLand2(seed, cx, cz, withLocal(genOf(seed), local));
  const S = CHUNK * CHUNK;
  const blocks = new Uint16Array(S * HEIGHT);    // block ids (defs.js: up to 4095)
  const meta = new Uint8Array(S * HEIGHT);
  const x0 = cx * CHUNK, z0 = cz * CHUNK;
  const cols = [];
  const cave = caveField(seed, cx, cz);

  // ---- terrain
  for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) {
    const col = column(seed, x0 + x, z0 + z);
    cols.push(col);
    const { h, biome } = col;
    const soil = 3 + Math.floor(hash2(seed, x0 + x, z0 + z) * 2);
    for (let y = 0; y <= Math.max(h, SEA - 1); y++) {
      let id;
      if (y === 0 || (y <= 2 && hash3(seed, x0 + x, y, z0 + z) < 0.5)) id = B.mantle;
      else if (y > h) id = biome === TUNDRA && y === SEA - 1 ? B.ice : B.water;
      else if (y < h - soil) id = biome === DESERT && y > h - 8 ? B.sandstone : B.stone;
      else if (y < h) {
        id = biome === DESERT || biome === SHORE ? B.sand : biome === HIGH ? B.stone : B.dirt;
        if (biome === LAKE) id = hash3(seed, x0 + x, y, z0 + z) < 0.3 ? B.clay : B.sand;
      } else {
        // the top block
        if (biome === DESERT || biome === SHORE) id = B.sand;
        else if (biome === LAKE) id = h < SEA - 6 ? B.gravel : B.sand;
        else if (biome === TUNDRA) id = B.snowturf;
        else if (biome === HIGH) id = h > SEA + 58 ? B.snow : hash2(seed + 9, x0 + x, z0 + z) < 0.4 ? B.turf : B.stone;
        else id = B.turf;
      }
      blocks[IDX(x, y, z)] = id;
    }
  }

  // ---- caves (never under lakes, so the sea doesn't hang over a hole)
  for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) {
    const { h, biome } = cols[x + z * CHUNK];
    const top = biome === LAKE || biome === SHORE ? Math.min(h - 5, SEA - 6) : h;
    for (let y = 3; y <= top; y++) {
      if (cave(x, y, z) > 0) {
        const i = IDX(x, y, z);
        blocks[i] = y <= 9 ? B.magma : 0;
      }
    }
    // a carved-out top leaves turf hanging: give it a proper surface
    if (blocks[IDX(x, h, z)] === 0 && h > 1 && blocks[IDX(x, h - 1, z)] === B.dirt) blocks[IDX(x, h - 1, z)] = B.turf;
  }
  // Magma lakes: only the floor of deep caves keeps it, open magma lower cells stay air above.
  for (let y = 10; y >= 3; y--) for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) {
    const i = IDX(x, y, z);
    if (blocks[i] === B.magma && y > 7) blocks[i] = 0;
  }

  // ---- ores: random blobs inside stone
  const r = rng((seed ^ Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) | 0);
  const ore = (id, tries, ylo, yhi, size, inside = B.stone) => {
    for (let t = 0; t < tries; t++) {
      let x = Math.floor(r() * CHUNK), y = ylo + Math.floor(r() * (yhi - ylo)), z = Math.floor(r() * CHUNK);
      for (let s = 0; s < size; s++) {
        if (x >= 0 && x < CHUNK && z >= 0 && z < CHUNK && y > 0 && y < HEIGHT) {
          const i = IDX(x, y, z);
          if (blocks[i] === inside) blocks[i] = id;
        }
        const d = Math.floor(r() * 6);
        if (d === 0) x++; else if (d === 1) x--; else if (d === 2) z++; else if (d === 3) z--; else if (d === 4) y++; else y--;
      }
    }
  };
  ore(B.coalore, 18, 8, 100, 9);
  ore(B.copperore, 10, 6, 72, 7);
  ore(B.ironore, 8, 3, 50, 6);
  ore(B.sunore, 2, 2, 18, 4);
  ore(B.gravel, 4, 4, 60, 14);
  ore(B.dirt, 3, 20, 70, 14);

  // ---- plants on the surface
  for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) {
    const { h, biome } = cols[x + z * CHUNK];
    if (h + 1 >= HEIGHT) continue;
    const top = blocks[IDX(x, h, z)], above = IDX(x, h + 1, z);
    if (blocks[above] !== 0) continue;
    const p = hash2(seed + 77, x0 + x, z0 + z);
    if (top === B.turf) {
      if (biome === MEADOW) {
        if (p < 0.2) blocks[above] = B.tuft;
        else if (p < 0.225) blocks[above] = B.redbloom;
        else if (p < 0.25) blocks[above] = B.goldbloom;
        else if (p < 0.254) blocks[above] = B.berrybush;
      } else if (biome === FOREST) {
        if (p < 0.12) blocks[above] = B.tuft;
        else if (p < 0.135) blocks[above] = B.berrybush;
        else if (p < 0.142) blocks[above] = B.redbloom;
        else if (p < 0.148) blocks[above] = B.frostbell;
      } else if (p < 0.08) blocks[above] = B.tuft;
      else if (p < 0.083) blocks[above] = B.frostbell;
    } else if (top === B.sand && biome === DESERT) {
      if (p < 0.008) {
        const tall = 1 + Math.floor(hash2(seed + 5, x0 + x, z0 + z) * 3);
        for (let k = 1; k <= tall && h + k < HEIGHT; k++) blocks[IDX(x, h + k, z)] = B.cactus;
      } else if (p < 0.02) blocks[above] = B.deadbush;
    } else if (top === B.snowturf && p < 0.03) blocks[above] = B.tuft;
  }

  // ---- trees: one candidate per 5x5 cell of the world, jittered, so neighbouring
  // chunks agree on trees that hang over the border.
  const CELL = 5;
  for (let gz = Math.floor((z0 - 3) / CELL); gz <= Math.floor((z0 + CHUNK + 3) / CELL); gz++) {
    for (let gx = Math.floor((x0 - 3) / CELL); gx <= Math.floor((x0 + CHUNK + 3) / CELL); gx++) {
      const tx = gx * CELL + Math.floor(hash2(seed + 11, gx, gz) * CELL);
      const tz = gz * CELL + Math.floor(hash2(seed + 12, gx, gz) * CELL);
      const roll = hash2(seed + 13, gx, gz);
      const hamlet = [[-2, -2], [2, -2], [-2, 2], [2, 2]].some(([ox, oz]) => hamletRoll(seed, Math.floor((tx + ox) / CHUNK), Math.floor((tz + oz) / CHUNK)));   // a hamlet's clearing
      const col = column(seed, tx, tz);
      const density = { [MEADOW]: 0.1, [FOREST]: 0.75, [TUNDRA]: 0.35, [HIGH]: 0.12, [DESERT]: 0, [SHORE]: 0, [LAKE]: 0 }[col.biome];
      if (roll >= density || hamlet || siteClear(seed, tx, tz) || col.h <= SEA || col.h > HEIGHT - 14) continue;
      const pine = col.biome === TUNDRA || col.biome === HIGH || (col.biome === FOREST && hash2(seed + 14, gx, gz) < 0.25);
      const height = (pine ? 6 : 4) + Math.floor(hash2(seed + 15, gx, gz) * 3);
      tree(blocks, x0, z0, tx, col.h + 1, tz, height, pine, hash2(seed + 16, gx, gz));
      // now and then a wild beehive hangs on the trunk, full of honey
      if (!pine && (col.biome === MEADOW || col.biome === FOREST) && hash2(seed + 19, gx, gz) < (col.biome === MEADOW ? 0.25 : 0.05)) {
        const hx = tx - x0 + 1, hy = col.h + height - 2, hz = tz - z0;   // just under the leaves
        if (hx >= 0 && hx < CHUNK && hz >= 0 && hz < CHUNK && hy < HEIGHT) { blocks[IDX(hx, hy, hz)] = B.hive; meta[IDX(hx, hy, hz)] = 5; }
      }
    }
  }

  // ---- the odd ruin: broken stone walls around a chest
  if (hash2(seed + 21, cx, cz) < 0.05 && hash2(seed + 43, cx, cz) >= 0.03) {
    const c = cols[8 + 8 * CHUNK];
    if (c.h > SEA + 1 && c.biome !== HIGH) ruin(blocks, meta, c.h, rng((seed + cx * 31 + cz * 17) | 0));
  }
  // ---- hamlets, dungeons and vaults (structures.js)
  buildStructures(seed, cx, cz, blocks, meta, cols, { MEADOW, FOREST, DESERT, TUNDRA });
  // ---- villages, mines, roads and the small places (sites.js)
  buildSites(seed, cx, cz, blocks, meta, cols);
  return { blocks, meta };
}

export function setIn(blocks, x0, z0, wx, y, wz, id, onlyAir) {
  const x = wx - x0, z = wz - z0;
  if (x < 0 || x >= CHUNK || z < 0 || z >= CHUNK || y < 0 || y >= HEIGHT) return;
  const i = IDX(x, y, z);
  if (onlyAir && blocks[i] !== 0 && blocks[i] !== B.tuft && blocks[i] !== B.snow) return;
  blocks[i] = id;
}

function tree(blocks, x0, z0, tx, ty, tz, height, pine, v) {
  const log = pine ? B.pinelog : B.ashlog, leaf = pine ? B.pineleaves : B.ashleaves;
  if (pine) {
    for (let y = 2; y <= height + 1; y++) {
      const rad = y > height ? 0 : Math.max(0, Math.round((height + 1 - y) * 0.45) - ((y & 1) ? 0 : 1));
      for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
        if (Math.abs(dx) + Math.abs(dz) > rad + 0.5) continue;
        setIn(blocks, x0, z0, tx + dx, ty + y, tz + dz, leaf, true);
      }
    }
    setIn(blocks, x0, z0, tx, ty + height + 1, tz, leaf, true);
  } else {
    const top = ty + height;
    for (let dy = -2; dy <= 1; dy++) {
      const rad = dy >= 0 ? 1.5 : 2.5;
      for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
        const d = Math.hypot(dx, dz);
        if (d > rad + (v - 0.5) * 0.6) continue;
        setIn(blocks, x0, z0, tx + dx, top + dy, tz + dz, leaf, true);
      }
    }
  }
  for (let y = 0; y < height; y++) setIn(blocks, x0, z0, tx, ty + y, tz, log, false);
  setIn(blocks, x0, z0, tx, ty - 1, tz, B.dirt, false);
}

export function ruin(blocks, meta, h, r) {
  const y0 = h + 1;
  for (let z = 4; z <= 12; z++) for (let x = 4; x <= 12; x++) {
    const edge = x === 4 || x === 12 || z === 4 || z === 12;
    blocks[IDX(x, h, z)] = r() < 0.5 ? B.mossrubble : B.stonebrick;
    for (let y = y0; y < y0 + 4; y++) blocks[IDX(x, y, z)] = 0;
    if (!edge) continue;
    const wall = Math.floor(r() * 4);
    for (let y = 0; y < wall; y++) blocks[IDX(x, y0 + y, z)] = r() < 0.35 ? B.mossrubble : B.stonebrick;
  }
  blocks[IDX(8, y0, 8)] = B.chest;
  blocks[IDX(6, y0, 6)] = B.torch;
  for (let y = h - 1; y > h - 5 && y > 0; y--) for (let z = 4; z <= 12; z++) for (let x = 4; x <= 12; x++) if (!blocks[IDX(x, y, z)]) blocks[IDX(x, y, z)] = B.stone;
}

// ================================================================ land 2
// New worlds' ground (land2.js says what goes where): the same caves, ores and places as land 1, with
// the new biomes' ground, plants and trees (trees.js) on top, all as the world's settings (G) say.
const bandCache = new Map();
// The badlands' coloured layers: banded clay's look (meta 0-3) by height, the same everywhere in a world.
export function bandsFor(seed) {
  let b = bandCache.get(seed);
  if (!b) {
    if (bandCache.size > 8) bandCache.clear();
    b = new Uint8Array(HEIGHT);
    const r = rng((seed ^ 0x6badd) | 0);
    for (let y = 0; y < HEIGHT;) { const m = Math.floor(r() * 4), len = 1 + Math.floor(r() * 3); for (let i = 0; i < len && y < HEIGHT; i++) b[y++] = m; }
    bandCache.set(seed, b);
  }
  return b;
}
export const FROZEN = new Set([K.TUNDRA, K.SNOWY, K.SPIKES, K.GLACIER]);
export const GRASSY = new Set([K.MEADOW, K.FOREST, K.BIRCH, K.GLOAM, K.TAIGA, K.CHERRY, K.JUNGLE, K.SAVANNA, K.SWAMP, K.MOOR, K.FLOWERS, K.TUNDRA, K.SNOWY, K.HIGH, K.MANGROVE]);
// Trees by biome: [chance per 5 x 5 cell, (v) -> kind (trees.js)]
export const TREE_MIX = {
  [K.MEADOW]: [0.08, () => 'ash'], [K.FLOWERS]: [0.04, (v) => (v < 0.5 ? 'ash' : 'birch')],
  [K.FOREST]: [0.75, (v) => (v < 0.25 ? 'pine' : 'ash')], [K.BIRCH]: [0.7, (v) => (v < 0.1 ? 'ash' : 'birch')],
  [K.GLOAM]: [0.85, (v) => (v < 0.22 ? 'giantdark' : v < 0.26 ? 'toadstool' : 'dark')],
  [K.TAIGA]: [0.7, (v) => (v < 0.7 ? 'spruce' : 'pine')], [K.CHERRY]: [0.32, () => 'cherry'],
  [K.JUNGLE]: [0.95, (v) => (v < 0.12 ? 'giantjungle' : v < 0.7 ? 'jungle' : 'shrub')],
  [K.SAVANNA]: [0.07, () => 'acacia'], [K.SWAMP]: [0.32, () => 'swamp'], [K.MANGROVE]: [0.55, () => 'mangrove'],
  [K.TUNDRA]: [0.28, () => 'pine'], [K.SNOWY]: [0.03, () => 'pine'], [K.SPIKES]: [0.16, () => 'icespike'],
  [K.MOOR]: [0.06, (v) => (v < 0.65 ? 'tor' : 'ash')], [K.HIGH]: [0.1, () => 'pine'],
};
export const NOT_TREES = new Set(['tor', 'icespike']);
// How far each kind reaches from its trunk (gen.js skips the far cells' small trees).
export const TREE_SIZE = { ash: 3, pine: 3, spruce: 4, birch: 2, dark: 4, giantdark: 6, toadstool: 3, cherry: 6, jungle: 5, giantjungle: 7, shrub: 2, acacia: 7, swamp: 5, mangrove: 5, tor: 2, icespike: 3 };
export const hamletNear = (seed, x, z) => hamletRoll(seed, Math.floor((x - 2) / CHUNK), Math.floor((z - 2) / CHUNK)) || hamletRoll(seed, Math.floor((x + 2) / CHUNK), Math.floor((z - 2) / CHUNK))
  || hamletRoll(seed, Math.floor((x - 2) / CHUNK), Math.floor((z + 2) / CHUNK)) || hamletRoll(seed, Math.floor((x + 2) / CHUNK), Math.floor((z + 2) / CHUNK));   // (not thinned by the trees setting, and no dirt under them)

export function generateLand2(seed, cx, cz, G) {
  const S = CHUNK * CHUNK;
  const blocks = new Uint16Array(S * HEIGHT);
  const meta = new Uint8Array(S * HEIGHT);
  const x0 = cx * CHUNK, z0 = cz * CHUNK;
  const cols = [];
  const cave = caveField(seed, cx, cz);
  const bands = bandsFor(seed);
  for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) cols.push(column(seed, x0 + x, z0 + z, G));
  const H = (x, z) => cols[Math.max(0, Math.min(15, x)) + Math.max(0, Math.min(15, z)) * CHUNK].h;

  // ---- terrain
  for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) {
    const c = cols[x + z * CHUNK], { h, kind, wl } = c, wx = x0 + x, wz = z0 + z;
    const slope = Math.max(Math.abs(H(x + 1, z) - h), Math.abs(h - H(x - 1, z)), Math.abs(H(x, z + 1) - h), Math.abs(h - H(x, z - 1)));
    const soil = 3 + Math.floor(hash2(seed, wx, wz) * 2), p = hash2(seed + 9, wx, wz);
    const wet = h < wl;
    let top = B.turf, sub = B.dirt, topM = 0, deep = B.stone, deepTo = 0;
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
      default: break;
    }
    // cliffs: bare rock where the ground is steep
    if (GRASSY.has(kind) && !wet && (slope >= 4 || (slope >= 3 && kind === K.HIGH))) { top = B.stone; topM = 0; if (slope >= 6) sub = B.stone; }
    if (kind === K.BADLANDS && slope >= 3) { top = B.bandclay; topM = bands[h]; }
    const frozen = FROZEN.has(kind) || c.temp < -0.38;
    for (let y = 0; y <= Math.max(h, wl); y++) {
      let id, m = 0;
      if (y === 0 || (y <= 2 && hash3(seed, wx, y, wz) < 0.5)) id = B.mantle;
      else if (y > h) id = frozen && y === wl ? B.ice : B.water;
      else if (y < h - soil) {
        if (deepTo && y > h - deepTo) { id = deep; if (id === B.bandclay) m = bands[y]; else if (id === B.packedice && hash3(seed, wx, y, wz) < 0.12) id = B.blueice; }
        else id = B.stone;
      } else if (y < h) { id = sub; if (id === B.bandclay) m = bands[y]; }
      else { id = top; m = topM; }
      const i = IDX(x, y, z);
      blocks[i] = id;
      if (m) meta[i] = m;
    }
  }

  // ---- caves (never under water, so the sea, rivers and lakes don't hang over a hole)
  if (G.caves > 0) {
    const cv = new Float32Array(HEIGHT);
    const cut = G.caves >= 1 ? -(G.caves - 1) * 0.06 : (1 - G.caves) * 0.12;
    for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) {
      const c = cols[x + z * CHUNK], { h } = c;
      const top = c.lake ? h - 6 : h <= SEA + 3 ? Math.min(h - 5, SEA - 6) : h;
      if (top >= 3) caveColumn(cave.grid, x, z, 3, top, cv);
      for (let y = 3; y <= top; y++) if (cv[y] > cut) blocks[IDX(x, y, z)] = y <= 9 ? B.magma : 0;
      if (blocks[IDX(x, h, z)] === 0 && h > 1 && blocks[IDX(x, h - 1, z)] === B.dirt) blocks[IDX(x, h - 1, z)] = B.turf;
    }
    for (let y = 10; y >= 3; y--) for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) {
      const i = IDX(x, y, z);
      if (blocks[i] === B.magma && y > 7) blocks[i] = 0;
    }
  }

  // ---- ores (as land 1, times the ores setting), granite under the moors, copper in the badlands
  const r = rng((seed ^ Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) | 0);
  const ore = (id, tries, ylo, yhi, size, inside = B.stone) => {
    tries = Math.round(tries * G.ores);
    for (let t = 0; t < tries; t++) {
      let x = Math.floor(r() * CHUNK), y = ylo + Math.floor(r() * (yhi - ylo)), z = Math.floor(r() * CHUNK);
      for (let s = 0; s < size; s++) {
        if (x >= 0 && x < CHUNK && z >= 0 && z < CHUNK && y > 0 && y < HEIGHT) {
          const i = IDX(x, y, z);
          if (blocks[i] === inside) blocks[i] = id;
        }
        const d = Math.floor(r() * 6);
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

  // ---- plants, on land and in the water
  const pl = G.plants;
  const waterBeside = (x, z) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => { const n = cols[Math.max(0, Math.min(15, x + dx)) + Math.max(0, Math.min(15, z + dz)) * CHUNK]; return n.h < n.wl; });
  if (pl > 0) for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) {
    const c = cols[x + z * CHUNK], { h, kind, wl } = c, wx = x0 + x, wz = z0 + z;
    if (h + 3 >= HEIGHT) continue;
    const p = hash2(seed + 77, wx, wz) / pl, q = hash2(seed + 78, wx, wz);
    if (h < wl) {
      // in the water: coral on the reefs, lily pads on still shallow water
      if (kind === K.REEF && p < 0.24 && h + 2 < wl) {
        blocks[IDX(x, h + 1, z)] = B.coral; meta[IDX(x, h + 1, z)] = Math.floor(q * 4);
        if (p < 0.07 && h + 3 < wl) { blocks[IDX(x, h + 2, z)] = B.coral; meta[IDX(x, h + 2, z)] = Math.floor(q * 16) & 3; }
      }
      if ((kind === K.SWAMP || kind === K.MANGROVE || kind === K.LAKE) && h >= wl - 3 && p < 0.1 && blocks[IDX(x, wl, z)] === B.water && wl + 1 < HEIGHT && !blocks[IDX(x, wl + 1, z)]) blocks[IDX(x, wl + 1, z)] = B.lilypad;
      continue;
    }
    const top = blocks[IDX(x, h, z)], above = IDX(x, h + 1, z);
    if (blocks[above] !== 0 || !PLANT_GROUND.has(top)) continue;
    const put = (id) => { blocks[above] = id; };
    // canes beside water, where it's warm enough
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
      case K.DESERT: case K.DUNES: case K.BADLANDS:
        if (p < (kind === K.BADLANDS ? 0.005 : 0.008) && (top === B.sand || top === B.redsand)) {
          const tall = 1 + Math.floor(q * 3);
          for (let k = 1; k <= tall; k++) blocks[IDX(x, h + k, z)] = B.cactus;
        } else if (p < 0.025) put(B.deadbush);
        break;
      default: break;
    }
  }

  // ---- trees (and tors, toadstools and ice spikes): one candidate per 5 x 5 cell, as land 1, looking
  // far enough round the chunk for the big ones that reach into it
  const CELL = 5, M = TREE_REACH;
  const put = (wx, y, wz, id, leafy) => setIn(blocks, x0, z0, wx, y, wz, id, leafy);
  const tmax = 0.96 * Math.max(1, G.trees);
  for (let gz = Math.floor((z0 - M) / CELL); gz <= Math.floor((z0 + CHUNK + M) / CELL); gz++) {
    for (let gx = Math.floor((x0 - M) / CELL); gx <= Math.floor((x0 + CHUNK + M) / CELL); gx++) {
      const roll = hash2(seed + 13, gx, gz);
      if (roll >= tmax) continue;
      const tx = gx * CELL + Math.floor(hash2(seed + 11, gx, gz) * CELL);
      const tz = gz * CELL + Math.floor(hash2(seed + 12, gx, gz) * CELL);
      // how far outside the chunk the trunk stands: only the big trees reach in from far
      const out = Math.max(x0 - tx, tx - (x0 + CHUNK - 1), z0 - tz, tz - (z0 + CHUNK - 1), 0);
      if (out > M) continue;
      const col = out === 0 ? cols[(tx - x0) + (tz - z0) * CHUNK] : column(seed, tx, tz, G);
      const mixK = TREE_MIX[col.kind];
      if (!mixK || col.oasis) continue;
      const kind = mixK[1](hash2(seed + 14, gx, gz));
      if (out > (TREE_SIZE[kind] || 3)) continue;
      if (roll >= Math.min(0.96, mixK[0] * (NOT_TREES.has(kind) ? 1 : G.trees))) continue;
      const wetOk = col.kind === K.MANGROVE ? col.h >= SEA - 4 : col.kind === K.SWAMP ? col.h >= SEA - 2 : col.h >= col.wl && col.h >= SEA;
      if (!wetOk || col.lake || col.h > HEIGHT - 32) continue;
      if (hamletNear(seed, tx, tz) || siteClear(seed, tx, tz)) continue;
      const tr = rng((seed ^ Math.imul(gx, 2654435761) ^ Math.imul(gz, 40503) ^ 0x51ee) | 0);
      TREES[kind](put, tx, col.h + 1, tz, tr, SEA - 1);
      if (out === 0 && !NOT_TREES.has(kind) && kind !== 'mangrove' && kind !== 'swamp') put(tx, col.h, tz, B.dirt, false);
      // a wild beehive now and then on a tree in the flowery lands
      if ((kind === 'ash' || kind === 'birch' || kind === 'cherry') && (col.kind === K.MEADOW || col.kind === K.FLOWERS || col.kind === K.CHERRY || col.kind === K.FOREST || col.kind === K.BIRCH) && hash2(seed + 19, gx, gz) < (col.kind === K.FOREST || col.kind === K.BIRCH ? 0.05 : 0.25)) {
        const hx = tx - x0 + 1, hy = col.h + 3, hz = tz - z0;
        if (hx >= 0 && hx < CHUNK && hz >= 0 && hz < CHUNK && !blocks[IDX(hx, hy, hz)]) { blocks[IDX(hx, hy, hz)] = B.hive; meta[IDX(hx, hy, hz)] = 5; }
      }
    }
  }

  // ---- the odd ruin, hamlets, dungeons, vaults (structures.js, by the structures setting) and the places
  if (ruinRoll(seed, cx, cz) && !hamletRoll(seed, cx, cz)) {
    const c = cols[8 + 8 * CHUNK];
    if (c.h > SEA + 1 && c.biome !== HIGH && c.biome !== LAKE && c.h >= c.wl) ruin(blocks, meta, c.h, rng((seed + cx * 31 + cz * 17) | 0));
  }
  buildStructures(seed, cx, cz, blocks, meta, cols, { MEADOW, FOREST, DESERT, TUNDRA });
  buildSites(seed, cx, cz, blocks, meta, cols);
  return { blocks, meta };
}
