// Cragmoor: land 3, the ground of new worlds (worldgen.js `v: 3`). Land 2 (gen.js generateLand2) with:
//   - land2.js's land 3 shape: rivers from a pool at their head to the sea, volcanoes, star craters, salt flats
//     and basalt coasts, built here in basalt, ash, obsidian and lava, star rock and skyiron, salt crust;
//   - wonders.js's small wonders (geysers, hot vents, sinkholes and cenotes, arches, stone bridges, sea stacks
//     and arches, waterfalls, glacial boulders, fallen logs);
//   - kinds of cave by region (the `underground` setting): lush caves (moss, hanging roots, glowberry vines),
//     dripstone caves (stalagmites and stalactites), crystal caverns, lava tubes lined with basalt,
//     underground lakes and lava pools deep down;
//   - and the same caves, ores, trees, plants and places as land 2.
// It is built a little differently for speed (whole layers of stone at once), so it's never land 2's code:
// land 2 worlds keep generateLand2, byte for byte.

import { makeNoise, hash2, hash3, rng } from './noise.js';
import { CHUNK, HEIGHT, SEA, B, PLANT_GROUND } from './defs.js';
import { buildStructures, hamletRoll, ruinRoll } from './structures.js';
import { buildSites, siteClear, writer, col } from './sites.js';
import { K } from './land2.js';
import { TREES, TREE_REACH } from './trees.js';
import { wonderAt, buildWonder } from './wonders.js';
import { column, IDX, caveField, caveColumn, setIn, ruin, bandsFor, FROZEN, GRASSY, TREE_MIX, NOT_TREES, TREE_SIZE, hamletNear } from './gen.js';

const MEADOW = 0, FOREST = 1, DESERT = 2, TUNDRA = 3, HIGH = 4, LAKE = 6;
const LAYER = CHUNK * CHUNK;

// ---------------------------------------------------------------- kinds of cave
const caveNoise = new Map();
function cn(seed) {
  let N = caveNoise.get(seed);
  if (!N) {
    if (caveNoise.size > 8) caveNoise.clear();
    N = { kind: makeNoise(seed + 1501), crys: makeNoise(seed + 1502), lake: makeNoise(seed + 1503), t1: makeNoise(seed + 1504), t2: makeNoise(seed + 1505),
      lakeLevel: 15 + Math.floor(hash2(seed + 1506, 0, 0) * 8) };
    caveNoise.set(seed, N);
  }
  return N;
}
// The kind of cave round (x, z) at height y: 'lush', 'drip', 'crystal' or null (plain); u: the underground setting.
export function caveKindAt(seed, x, y, z, u = 1) {
  if (!(u > 0)) return null;
  const N = cn(seed), m = (u - 1) * 0.1;
  if (y < 38 && N.crys.n2(x / 84 + 7.1, z / 84 - 3.3) > 0.44 - m) return 'crystal';
  const v = N.kind.n2(x / 120, z / 120);
  return v > 0.3 - m ? 'lush' : v < -0.3 + m ? 'drip' : null;
}
// Is (x, z) over an underground lake? Its water's top is lakeLevel.
export function caveLakeAt(seed, x, z, u = 1) { return u > 0 && cn(seed).lake.n2(x / 72 - 11.3, z / 72 + 5.7) > 0.42 - (u - 1) * 0.12; }
export const caveLakeLevel = (seed) => cn(seed).lakeLevel;
// Lava tubes: where two noise fields both cross zero, a winding tube at the heights TUBE_LO..TUBE_HI.
const TUBE_LO = 12, TUBE_HI = 36, TY = 4;
function tubeValue(N, x, y, z, u) {
  const t1 = N.t1.n3(x / 58, y / 16, z / 58), t2 = N.t2.n3(x / 58, y / 16, z / 58);
  const fade = Math.min(1, (y - TUBE_LO) / 6, (TUBE_HI - y) / 6);
  return (0.05 + 0.025 * u) * fade - Math.sqrt(t1 * t1 + t2 * t2);
}
export function inLavaTube(seed, x, y, z, u = 1) { return u > 0 && y > TUBE_LO && y < TUBE_HI && tubeValue(cn(seed), x, y, z, u) > 0; }
// The tube field for a chunk, on a grid every 4 blocks (as the caves'): f[gx + gz * 5 + gy * 25].
function tubeField(N, cx, cz, u) {
  const ny = Math.ceil((TUBE_HI - TUBE_LO) / TY) + 1, f = new Float32Array(25 * ny);
  for (let gy = 0; gy < ny; gy++) for (let gz = 0; gz < 5; gz++) for (let gx = 0; gx < 5; gx++) f[gx + gz * 5 + gy * 25] = tubeValue(N, cx * CHUNK + gx * 4, TUBE_LO + gy * TY, cz * CHUNK + gz * 4, u);
  return { f, ny };
}

// ---------------------------------------------------------------- the chunk
// No tree on (or overhanging) a wonder: its chunk's wonder, and room round it by kind.
const ROOM = { sinkhole: 6, cenote: 6, geyser: 7, vent: 5, arch: 11, falls: 5, boulder: 4, log: 3, bridge: 9 };
function nearWonder(seed, x, z) {
  const w = wonderAt(seed, Math.floor(x / CHUNK), Math.floor(z / CHUNK));
  return !!w && Math.hypot(x - w.x, z - w.z) < (ROOM[w.kind] || 0) + (w.r || 0);
}

export function generateLand3(seed, cx, cz, G) {
  const blocks = new Uint16Array(LAYER * HEIGHT);
  const meta = new Uint8Array(LAYER * HEIGHT);
  const x0 = cx * CHUNK, z0 = cz * CHUNK;
  const cols = new Array(LAYER);
  for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) cols[x + z * CHUNK] = column(seed, x0 + x, z0 + z, G);
  const bands = bandsFor(seed);
  const H = (x, z) => cols[(x < 0 ? 0 : x > 15 ? 15 : x) + (z < 0 ? 0 : z > 15 ? 15 : z) * CHUNK].h;
  const U = G.underground;

  // ---- terrain: whole layers of stone up to the lowest column's rock, then each column from there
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
      // basalt and ash; obsidian round the crater, the lava lake in it, and the flows down the sides
      const V = feat.V;
      top = p < 0.4 ? B.ash : B.basalt; sub = B.basalt; deep = B.basalt; deepTo = 14;
      if (feat.d < V.cr) { top = B.obsidian; lavaTo = V.lava; }
      else if (feat.d < V.cr + 1.8) top = p < 0.7 ? B.obsidian : B.basalt;
      else if (feat.flow) { top = B.lava; sub = B.obsidian; }
      else if (h < wl) top = p < 0.5 ? B.basalt : B.gravel;
    }
    // cliffs: bare rock where the ground is steep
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
  // (the flows' banks: obsidian beside a lava streak)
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

  // ---- caves (never under water), lava pools at the bottom, lava tubes, underground lakes, kinds of cave
  const tops = new Int16Array(LAYER);
  if (G.caves > 0) {
    const cave = caveField(seed, cx, cz);
    const cv = new Float32Array(HEIGHT);
    const cut = G.caves >= 1 ? -(G.caves - 1) * 0.06 : (1 - G.caves) * 0.12;
    const deepFill = U > 0 ? B.lava : B.magma;
    for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) {
      const ci = x + z * CHUNK, c = cols[ci], { h } = c;
      const top = c.lake || c.feat?.lava || c.feat?.flow ? h - 6 : h <= SEA + 3 || h < c.wl ? Math.min(h - 5, SEA - 6) : h;
      tops[ci] = top;
      if (top < 3) continue;
      caveColumn(cave.grid, x, z, 3, top, cv);
      for (let y = 3; y <= top; y++) if (cv[y] > cut) blocks[ci + y * LAYER] = y <= 7 ? deepFill : 0;
      if (blocks[ci + h * LAYER] === 0 && h > 1 && blocks[ci + (h - 1) * LAYER] === B.dirt) blocks[ci + (h - 1) * LAYER] = B.turf;
    }
  } else for (let i = 0; i < LAYER; i++) { const c = cols[i]; tops[i] = c.lake || c.feat?.lava || c.feat?.flow ? c.h - 6 : c.h <= SEA + 3 || c.h < c.wl ? Math.min(c.h - 5, SEA - 6) : c.h; }
  if (U > 0) underground(seed, cx, cz, blocks, cols, tops, U);

  // ---- ores (as land 2), granite under the moors, copper in the badlands, skyiron under a star crater
  const r = rng((seed ^ Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663) ^ 0x3a3) | 0);
  const ore = (id, tries, ylo2, yhi, size, inside = B.stone) => {
    tries = Math.round(tries * G.ores);
    for (let t = 0; t < tries; t++) {
      let x = Math.floor(r() * CHUNK), y = ylo2 + Math.floor(r() * (yhi - ylo2)), z = Math.floor(r() * CHUNK);
      for (let s = 0; s < size; s++) {
        if (x >= 0 && x < CHUNK && z >= 0 && z < CHUNK && y > 0 && y < HEIGHT) {
          const i = IDX(x, y, z);
          if (blocks[i] === inside) blocks[i] = id;
        }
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
    // the fallen star: a lump of star rock at the crater's heart, skyiron in it and under it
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

  // ---- plants, on land and in the water (as land 2, and the new lands' own)
  const pl = G.plants;
  const waterBeside = (x, z) => { for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = cols[Math.max(0, Math.min(15, x + dx)) + Math.max(0, Math.min(15, z + dz)) * CHUNK]; if (n.h < n.wl) return true; } return false; };
  if (pl > 0) for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) {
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

  // ---- trees (as land 2)
  const CELL = 5, M = TREE_REACH;
  const put = (wx, y, wz, id, leafy) => setIn(blocks, x0, z0, wx, y, wz, id, leafy);
  const tmax = 0.96 * Math.max(1, G.trees);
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
      const tr = rng((seed ^ Math.imul(gx, 2654435761) ^ Math.imul(gz, 40503) ^ 0x51ee) | 0);
      TREES[kind](put, tx, colT.h + 1, tz, tr, SEA - 1);
      if (out === 0 && !NOT_TREES.has(kind) && kind !== 'mangrove' && kind !== 'swamp') put(tx, colT.h, tz, B.dirt, false);
      if ((kind === 'ash' || kind === 'birch' || kind === 'cherry') && (colT.kind === K.MEADOW || colT.kind === K.FLOWERS || colT.kind === K.CHERRY || colT.kind === K.FOREST || colT.kind === K.BIRCH) && hash2(seed + 19, gx, gz) < (colT.kind === K.FOREST || colT.kind === K.BIRCH ? 0.05 : 0.25)) {
        const hx = tx - x0 + 1, hy = colT.h + 3, hz = tz - z0;
        if (hx >= 0 && hx < CHUNK && hz >= 0 && hz < CHUNK && !blocks[IDX(hx, hy, hz)]) { blocks[IDX(hx, hy, hz)] = B.hive; meta[IDX(hx, hy, hz)] = 5; }
      }
    }
  }

  // ---- the chunk's wonder (wonders.js), then the odd ruin, hamlets, dungeons, vaults and places (as land 2)
  const w = writer(cx, cz, blocks, meta);
  const colAt = (x, z) => (w.inside(x, z) ? cols[(x - x0) + (z - z0) * CHUNK] : col(seed, x, z));
  const ws = wonderAt(seed, cx, cz);
  if (ws) buildWonder(w, ws, colAt);
  if (ruinRoll(seed, cx, cz) && !hamletRoll(seed, cx, cz)) {
    const c = cols[8 + 8 * CHUNK];
    if (c.h > SEA + 1 && c.biome !== HIGH && c.biome !== LAKE && c.h >= c.wl) ruin(blocks, meta, c.h, rng((seed + cx * 31 + cz * 17) | 0));
  }
  buildStructures(seed, cx, cz, blocks, meta, cols, { MEADOW, FOREST, DESERT, TUNDRA });
  buildSites(seed, cx, cz, blocks, meta, cols);
  return { blocks, meta };
}

// ---------------------------------------------------------------- under ground
// Lava tubes (carved, lined with basalt, a glowing magma spot now and then on the floor), underground lakes
// (cave air below the lake level filled with still water) and the kinds of cave (their floors, roofs and
// what hangs and grows in them).
export function underground(seed, cx, cz, blocks, cols, tops, U) {   // (land 4's underground stage uses it too: gen/caves.js)
  const N = cn(seed), x0 = cx * CHUNK, z0 = cz * CHUNK;
  // lava tubes
  const T = tubeField(N, cx, cz, U), tube = new Uint8Array(LAYER * (TUBE_HI - TUBE_LO + 1));
  let anyTube = false;
  for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) {
    const ci = x + z * CHUNK, top = Math.min(tops[ci] - 5, TUBE_HI - 1);
    if (top <= TUBE_LO) continue;
    const fx = x / 4, fz = z / 4, xa = fx | 0, za = fz | 0, tx = fx - xa, tz = fz - za, xb = Math.min(4, xa + 1), zb = Math.min(4, za + 1);
    const i00 = xa + za * 5, i10 = xb + za * 5, i01 = xa + zb * 5, i11 = xb + zb * 5;
    for (let y = TUBE_LO + 1; y <= top; y++) {
      const gy = ((y - TUBE_LO) / TY) | 0, ty = (y - TUBE_LO) / TY - gy, a = gy * 25, b = Math.min(gy + 1, T.ny - 1) * 25, f = T.f;
      const lo = (f[a + i00] + (f[a + i10] - f[a + i00]) * tx) * (1 - tz) + (f[a + i01] + (f[a + i11] - f[a + i01]) * tx) * tz;
      const hi = (f[b + i00] + (f[b + i10] - f[b + i00]) * tx) * (1 - tz) + (f[b + i01] + (f[b + i11] - f[b + i01]) * tx) * tz;
      if (lo + (hi - lo) * ty > 0) { blocks[ci + y * LAYER] = 0; tube[ci + (y - TUBE_LO) * LAYER] = 1; anyTube = true; }
    }
  }
  if (anyTube) for (let y = TUBE_LO + 1; y < TUBE_HI; y++) for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) {
    const ci = x + z * CHUNK, i = ci + y * LAYER;
    if (!tube[ci + (y - TUBE_LO) * LAYER]) continue;
    // the walls round it turn to basalt; a few glowing spots on its floor
    for (const d of [-1, 1, -CHUNK, CHUNK, -LAYER, LAYER]) {
      const n = i + d, nx = x + (d === 1 ? 1 : d === -1 ? -1 : 0), nz = z + (d === CHUNK ? 1 : d === -CHUNK ? -1 : 0);
      if (nx < 0 || nx > 15 || nz < 0 || nz > 15) continue;
      const b = blocks[n];
      if (b === B.stone || b === B.dirt || b === B.gravel || b === B.coalore) blocks[n] = d === -LAYER && hash3(seed + 31, x0 + x, y, z0 + z) < 0.05 ? B.magma : B.basalt;
    }
  }
  // underground lakes, then the kinds of cave
  const lakeTop = N.lakeLevel;
  for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) {
    const ci = x + z * CHUNK, c = cols[ci], wx = x0 + x, wz = z0 + z, top = Math.min(tops[ci], c.h - 5);
    if (top < 6) continue;
    if (caveLakeAt(seed, wx, wz, U)) for (let y = 8; y <= Math.min(lakeTop, top - 2); y++) { const i = ci + y * LAYER; if (blocks[i] === 0 && !(y > TUBE_LO && y < TUBE_HI && tube[ci + (y - TUBE_LO) * LAYER])) blocks[i] = B.water; }
    const v = N.kind.n2(wx / 120, wz / 120), m = (U - 1) * 0.1;
    const kind = v > 0.3 - m ? 'lush' : v < -0.3 + m ? 'drip' : null, crystal = N.crys.n2(wx / 84 + 7.1, wz / 84 - 3.3) > 0.44 - m;
    if (!kind && !crystal) continue;
    for (let y = 8; y < top; y++) {
      const i = ci + y * LAYER;
      if (blocks[i] !== 0 || (y > TUBE_LO && y < TUBE_HI && tube[ci + (y - TUBE_LO) * LAYER])) continue;
      const k = y < 38 && crystal ? 'crystal' : kind;
      if (!k) continue;
      const below = blocks[i - LAYER], above = blocks[i + LAYER], h = hash3(seed + 41, wx, y, wz);
      const floor = below === B.stone || below === B.dirt || below === B.gravel, roof = above === B.stone || above === B.dirt || above === B.gravel;
      if (k === 'lush') {
        if (floor) { blocks[i - LAYER] = B.moss; if (h < 0.22) blocks[i] = B.tuft; else if (h < 0.26) blocks[i] = B.berrybush; }
        if (roof) {
          if (h > 0.86) { for (let k2 = 0, n = 1 + ((h * 37) | 0) % 4; k2 < n && blocks[i - k2 * LAYER] === 0; k2++) blocks[i - k2 * LAYER] = B.glowvine; }
          else if (h > 0.7) blocks[i] = B.roots;
          else if (h > 0.55) blocks[i + LAYER] = B.moss;
        }
      } else if (k === 'drip') {
        if (floor) { blocks[i - LAYER] = B.dripstone; if (h < 0.14 && blocks[i + LAYER] === 0) blocks[i] = B.stalagmite; }
        if (roof) { blocks[i + LAYER] = B.dripstone; if (h > 0.84 && blocks[i] === 0 && blocks[i - LAYER] === 0) blocks[i] = B.stalactite; }
      } else if (k === 'crystal') {
        if (floor) { blocks[i - LAYER] = h < 0.6 ? B.geode : B.stone; if (h < 0.1) blocks[i] = B.crystalbud; }
        if (roof) blocks[i + LAYER] = h > 0.93 ? B.crystal : h > 0.4 ? B.geode : B.stone;
      }
    }
  }
}
