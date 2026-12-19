// World generation: turns (seed, chunk x, chunk z) into blocks. Deterministic, so a
// world is just its seed plus the chunks the player changed. Runs in the world worker
// (and in Node for the tests).
//
// Terrain is a height field from layered 2D noise (continents, hills, mountain ridges),
// biomes from temperature and moisture noise, caves from 3D noise (big caverns plus
// long winding tunnels), then ores, magma lakes at the bottom, trees, plants and the
// odd ruin with a chest.

import { makeNoise, hash2, hash3, rng } from './noise.js';
import { CHUNK, HEIGHT, SEA, B } from './defs.js';
import { buildStructures, hamletRoll } from './structures.js';
import { buildSites, siteClear } from './sites.js';

export const BIOMES = ['Meadow', 'Forest', 'Desert', 'Tundra', 'Highlands', 'Shore', 'Lake'];
const MEADOW = 0, FOREST = 1, DESERT = 2, TUNDRA = 3, HIGH = 4, SHORE = 5, LAKE = 6;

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

// Ground height (the y of the top solid block) and biome of a world column.
export function column(seed, x, z) {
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
  return { h, biome, temp, wet };
}

const IDX = (x, y, z) => x + z * CHUNK + y * CHUNK * CHUNK;

// Cave density on a coarse grid, interpolated: carving every block with 3D noise
// directly would be several times slower.
const CS = 4, CY = 4;
function caveField(seed, cx, cz) {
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
  return (x, y, z) => {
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
}

export function generateChunk(seed, cx, cz) {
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

function setIn(blocks, x0, z0, wx, y, wz, id, onlyAir) {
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

function ruin(blocks, meta, h, r) {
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
