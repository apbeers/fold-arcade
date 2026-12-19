// Cragmoor: the land of new worlds (land 2). Pure, like gen.js: the shape of the ground (continents and deep
// ocean, hills, mountain ranges with cliffs, plateaus, rivers winding to the sea, mountain lakes and oases)
// and the biome of every column, chosen by temperature, moisture and the shape of the land, over regions
// bigger than land 1's. gen.js builds the blocks from it (generateLand2), mesh.js colours grass, leaves and
// water by it (biomeTints), the map and the banner name it (KINDS).
//
// A world's land version is saved with it (worlds.js, `land`): worlds from before lands are land 1 and keep
// gen.js's own column() exactly, so their saved chunks still meet the ground made fresh beside them.
//
// Every tunable (how big, how varied, how much sea, mountains, rivers, which biomes) comes from the world's
// generation settings (worldgen.js), `g` below; the defaults are land 2 as designed.
//
//   column2(seed, x, z, g) -> { h, biome (the land 1 family: what places look for), kind (KINDS), temp, wet,
//                           wl (the water's top: SEA - 1, or a lake's level), river, lake (in or by
//                           one), oasis (the grass round an oasis) }

import { makeNoise, hash2 } from './noise.js';
import { HEIGHT, SEA } from './defs.js';
import { DEFAULT_GEN, biomeWeight, genKey } from './worldgen.js';

// Biome kinds. 0-6 are land 1's own (and its families); each later kind belongs to one of them, so the
// places (sites.js and the rest) pick sensible spots without knowing every kind.
export const K = {
  MEADOW: 0, FOREST: 1, DESERT: 2, TUNDRA: 3, HIGH: 4, SHORE: 5, LAKE: 6,
  BIRCH: 7, GLOAM: 8, TAIGA: 9, CHERRY: 10, JUNGLE: 11, SAVANNA: 12, BADLANDS: 13, DUNES: 14, SWAMP: 15,
  MANGROVE: 16, MOOR: 17, FLOWERS: 18, SNOWY: 19, SPIKES: 20, GLACIER: 21, DEEP: 22, REEF: 23, STONY: 24,
  RIVER: 25, SEA: 26, OASIS: 27,
};
// name, family, map colour, grass tint, leaf tint, water tint ([r, g, b] multipliers), fog [colour, amount],
// and a line for the Guide.
const k = (name, fam, map, grass, leaf, water, fog, about) => ({ name, fam, map, grass, leaf, water, fog, about });
const ONE = [1, 1, 1];
export const KINDS = [
  k('Meadow', 0, '#a0aa6e', ONE, ONE, ONE, null, 'Open grass, flowers and a few trees.'),
  k('Forest', 1, '#6e8c50', [0.92, 1, 0.9], [0.92, 1, 0.92], ONE, null, 'Ashwood and pine, berry bushes.'),
  k('Desert', 2, '#d6be8c', [1.3, 1.1, 0.7], [1.2, 1.05, 0.8], [0.8, 1.1, 1.1], ['#ead8b0', 0.2], 'Sand over sandstone, spineplants and dry bushes.'),
  k('Tundra', 3, '#e2ded0', [0.85, 0.95, 1], [0.85, 0.95, 1], [0.85, 0.92, 1.05], ['#e4ecf6', 0.25], 'Snowy turf and scattered pines.'),
  k('Highlands', 4, '#968c78', [0.95, 1, 0.95], [0.9, 1, 0.95], ONE, null, 'High rocky ground, snow on the peaks.'),
  k('Shore', 5, '#e0d0a0', ONE, ONE, ONE, null, 'Sandy beaches by the water.'),
  k('Lake', 6, '#5a88b8', ONE, ONE, [0.85, 1.05, 1.05], null, 'Still water in a bowl of the hills.'),
  k('Birch Woods', 1, '#9ab868', [1.1, 1.08, 0.88], [1.05, 1.05, 0.9], ONE, null, 'Silverbirch trees with white bark and light leaves.'),
  k('Gloamwood', 1, '#3e5a34', [0.72, 0.86, 0.68], [0.7, 0.85, 0.7], [0.75, 0.9, 0.8], ['#4a5a46', 0.35], 'Dark old woods: giant Gloamwood trees, moss and woodcaps.'),
  k('Pine Taiga', 1, '#4e6e58', [0.82, 0.96, 0.92], [0.8, 0.95, 0.95], [0.85, 0.95, 1.05], ['#b8c8cc', 0.15], 'Tall pines, moss and berries in the cold.'),
  k('Blossom Grove', 0, '#e6a8c8', [1.08, 1.06, 0.95], ONE, ONE, ['#f2cce0', 0.2], 'Blossomwood trees with pink leaves and petals on the grass.'),
  k('Jungle', 1, '#3e8a2e', [0.78, 1.18, 0.68], [0.75, 1.15, 0.7], [0.75, 1.05, 0.85], ['#a8c8a0', 0.2], 'Huge trees hung with vines, melons and canes.'),
  k('Savanna', 0, '#c0b060', [1.45, 1.12, 0.6], [1.25, 1.05, 0.7], ONE, ['#e8d8a8', 0.15], 'Dry tall grass and flat-topped Thornwood trees.'),
  k('Badlands', 2, '#c8703e', [1.4, 1.0, 0.62], [1.3, 1.0, 0.7], ONE, ['#dca478', 0.3], 'Red sand, banded clay cliffs and flat mesas.'),
  k('Dunes', 2, '#e8cc90', [1.3, 1.1, 0.7], ONE, [0.75, 1.15, 1.15], ['#ecdcb4', 0.25], 'Rolling sand, and now and then an oasis.'),
  k('Swamp', 6, '#56664a', [0.78, 0.84, 0.55], [0.75, 0.85, 0.6], [0.62, 0.78, 0.45], ['#7a8a62', 0.35], 'Murky pools, mud, lily pads and drooping trees.'),
  k('Mangrove Coast', 5, '#5a7a48', [0.85, 1.0, 0.7], [0.85, 1.0, 0.72], [0.7, 0.88, 0.62], ['#9aae8a', 0.25], 'Mangroves standing on their roots in warm shallow water.'),
  k('Heather Moor', 0, '#8a6a8a', [1.22, 0.95, 0.75], [1.1, 0.95, 0.85], [0.85, 0.9, 0.95], ['#bcb4c4', 0.25], 'Purple heather, granite tors and wide skies: the moor the land is named for.'),
  k('Flower Meadow', 0, '#b8c070', [1.04, 1.06, 0.92], ONE, ONE, null, 'Grass thick with flowers, and bees.'),
  k('Snowy Plains', 3, '#f0f2f6', [0.85, 0.95, 1], [0.85, 0.95, 1], [0.85, 0.92, 1.05], ['#e8f0f8', 0.3], 'Flat snow as far as you can see.'),
  k('Ice Spikes', 3, '#bcd8f4', [0.85, 0.95, 1], ONE, [0.85, 0.92, 1.05], ['#e0ecf8', 0.3], 'Spires of packed ice rising out of the snow.'),
  k('Glacier', 4, '#9cc4ec', ONE, ONE, [0.8, 0.95, 1.1], ['#dce8f6', 0.3], 'Packed and blue ice over the cold heights.'),
  k('Deep Ocean', 6, '#2c4e86', ONE, ONE, [0.55, 0.68, 1.0], null, 'Deep dark water far from land.'),
  k('Warm Reef', 6, '#40b0b8', ONE, ONE, [0.55, 1.25, 1.2], null, 'Clear warm shallows over coral.'),
  k('Stony Shore', 5, '#8a8c8e', ONE, ONE, [0.85, 0.95, 1.0], null, 'Rock and gravel where the land meets the sea.'),
  k('River', 6, '#4a90c8', ONE, ONE, [0.85, 1.05, 1.05], null, 'Rivers wind from the hills down to the sea.'),
  k('Sea', 6, '#3e6ea8', ONE, ONE, ONE, null, 'Open water along the coasts.'),
  k('Oasis', 6, '#4ab0a0', ONE, ONE, [0.7, 1.15, 1.15], null, 'A pool of water in the dunes, ringed with grass and canes.'),
];
const FAM = KINDS.map((d) => d.fam);

const RIVER_SCALE = 470;            // blocks across a river's bends
const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

const noiseCache = new Map();
function noise2(seed, g) {
  let N = noiseCache.get(seed);
  if (!N) {
    if (noiseCache.size > 8) noiseCache.clear();
    const n = (o) => makeNoise(seed + o);
    N = { cont: n(1101), hills: n(1102), mount: n(1103), ridge: n(1104), plat: n(1105), river: n(1106), temp: n(1107), wet: n(1108), vary: n(1109), dune: n(1110), lakes: new Map(), g: null };
    noiseCache.set(seed, N);
  }
  if (N.g !== g) {
    // other settings for this seed: the lakes worked out for the old ones don't hold
    const key = genKey(g);
    if (N.gk !== key) { N.lakes.clear(); N.gk = key; }
    N.g = g;
  }
  return N;
}

// Height from how far inland (continentalness): deep ocean, sea, coast, lowland, upland.
const CONT = [[-0.75, SEA - 30], [-0.42, SEA - 22], [-0.24, SEA - 10], [-0.1, SEA - 3], [-0.02, SEA + 1], [0.12, SEA + 5], [0.4, SEA + 13], [0.8, SEA + 22]];
function spline(c) {
  if (c <= CONT[0][0]) return CONT[0][1];
  for (let i = 1; i < CONT.length; i++) if (c < CONT[i][0]) { const [a, ha] = CONT[i - 1], [b, hb] = CONT[i]; return mix(ha, hb, (c - a) / (b - a)); }
  return CONT[CONT.length - 1][1];
}

// The ground's shape before lakes and the biomes' own touches.
function shape(N, x, z) {
  const g = N.g, sx = x / g.size, sz = z / g.size;
  const cont = N.cont.fbm2(sx / 1150, sz / 1150, 3) + 0.1 + (1 - g.ocean) * 0.22;
  let h = spline(cont);
  const inl = sm(-0.05, 0.25, cont);
  const hills = N.hills.fbm2(sx / 150, sz / 150, 3);
  const detail = N.hills.n2(x / 23, z / 23);
  h += hills * (3 + 9 * inl) + detail * 1.3;
  // mountain ranges: ridged noise where the range mask is up, stepped into cliffs higher up
  const mt = g.mountains, more = Math.max(0, mt - 1);
  const range = mt > 0 ? sm(0.08 - more * 0.16, 0.4 - more * 0.12, N.mount.fbm2(sx / 720, sz / 720, 2)) * inl * Math.min(1, mt) : 0;
  if (range > 0.001) {
    const rr = 1 - Math.abs(N.ridge.fbm2(sx / 210, sz / 210, 3));
    const m = h + range * (rr * rr * rr * 66 * (1 + more * 0.3) + 10 * range);
    const t = m / 7, f = t - Math.floor(t);
    h = mix(m, (Math.floor(t) + f * f * f * f) * 7, sm(0.2, 0.6, range) * 0.75);
  }
  // plateaus: flat tops with steep sides
  if (mt > 0) {
    const pm = N.plat.fbm2(sx / 430, sz / 430, 2), cut = 0.24 + (1 - Math.min(1, mt)) * 0.3 - more * 0.06;
    if (pm > cut && inl > 0.3) {
      const P = SEA + 24 + N.plat.n2(sx / 1300, sz / 1300) * 8 + detail * 0.6, t = sm(cut, cut + 0.06, pm) * sm(0.3, 0.6, inl);
      if (P > h) h = mix(h, P, t);
    }
  }
  // rivers: where a winding noise crosses zero, a valley down to the water, fading out in the mountains
  // (where they start) and in the sea (where they end)
  let river = false;
  if (g.rivers > 0) {
    const f = Math.sqrt(g.rivers), wide = 0.75 + 0.25 * g.rivers;
    const rv = Math.abs(N.river.fbm2(sx * f / RIVER_SCALE + hills * 0.12, sz * f / RIVER_SCALE - hills * 0.12, 2)) / wide;
    if (rv < 0.09) {
      const rs = (1 - sm(0.12, 0.42, range)) * sm(-0.34, -0.2, cont);
      const tgt = SEA - 3.6 + 11 * sm(0, 0.08, rv);
      const kk = rs * (1 - sm(0.04, 0.09, rv));
      if (h > tgt && kk > 0) h = mix(h, tgt, kk);
      river = rv < 0.07 && rs > 0.25;           // the water and its banks below the water line
    }
  }
  return { h, cont, inl, range, river, detail };
}

// The climate and the kind of land, before the biomes' own shapes (mesas, dunes, swamps).
function climate(N, x, z, h, cont) {
  const q = N.g.variety / N.g.size, sx = x * q, sz = z * q;
  const T0 = N.temp.fbm2(sx / 1500, sz / 1500, 2), W = N.wet.fbm2(sx / 1200 + 31, sz / 1200 - 17, 2), V = N.vary.fbm2(sx / 520, sz / 520, 2);
  return { T0, T: T0 - Math.max(0, h - SEA - 24) * 0.007, W, V, cont };
}

// Lakes: one cell of 112 blocks may hold a lake (in the hills a mountain lake, in the dunes an oasis), a
// round bowl filled to one level, the lowest of the ground round its rim.
const LC = 112;   // (times the world's size)
function lakeOf(seed, N, gx, gz) {
  const key = gx * 65536 + gz;
  let L = N.lakes.get(key);
  if (L !== undefined) return L;
  L = null;
  const lc = Math.round(LC * N.g.size);
  if (hash2(seed + 1201, gx, gz) < 0.4 * N.g.lakes) {
    const cx = gx * lc + 22 + Math.floor(hash2(seed + 1202, gx, gz) * (lc - 44)), cz = gz * lc + 22 + Math.floor(hash2(seed + 1203, gx, gz) * (lc - 44));
    const r = 6 + Math.floor(hash2(seed + 1204, gx, gz) * 10);
    const c = baseAt(N, cx, cz);
    const cl = climate(N, cx, cz, c.h, c.cont);
    const dunes = cl.T0 > 0.38 && cl.W < -0.05;
    if (!c.river && c.h > SEA + (dunes ? 3 : 7) && c.h < HEIGHT - 24 && c.range < 0.7) {
      let lo = Infinity;
      for (let a = 0; a < 16; a++) {
        const ang = a * Math.PI / 8;
        for (const d of [r + 1.5, r + 4]) lo = Math.min(lo, baseAt(N, Math.round(cx + Math.cos(ang) * d), Math.round(cz + Math.sin(ang) * d)).h);
      }
      const level = Math.floor(lo) - 1;
      if (level > SEA + 2 && level >= c.h - 8) L = { cx, cz, r, level, oasis: dunes, depth: 2 + Math.floor(hash2(seed + 1205, gx, gz) * 4) };
    }
  }
  if (N.lakes.size > 4000) N.lakes.clear();
  N.lakes.set(key, L);
  return L;
}
// The ground before lakes.
function baseAt(N, x, z) { const s = shape(N, x, z); return { ...s, h: biomeShape(N, x, z, s.h, climate(N, x, z, s.h, s.cont), s) }; }

// The hot, dry and wet lands reshape the ground a little: mesas in the badlands, dunes, flat swamps.
function biomeShape(N, x, z, h, c, s) {
  const g = N.g, hot = sm(0.33, 0.43, c.T0) * (1 - sm(-0.12, -0.02, c.W));
  if (hot > 0 && h > SEA + 1) {
    const bad = sm(0.12, 0.24, c.V) * (biomeWeight(g, K.BADLANDS) > 0 ? 1 : 0), dun = (1 - sm(-0.3, -0.18, c.V)) * (biomeWeight(g, K.DUNES) > 0 ? 1 : 0);
    if (bad > 0) {
      const mn = N.plat.fbm2(x / 130, z / 130, 2);
      const mesa = sm(0.04, 0.1, mn) * hot * bad;
      if (mesa > 0) h = Math.max(h, mix(h, SEA + 16 + 4 * Math.floor(Math.max(0, mn) * 9), mesa));
    }
    if (dun > 0 && bad < 1) {
      const d = 1 - Math.abs(N.dune.n2(x / 38 + N.dune.n2(z / 90, x / 90) * 0.8, z / 70));
      h += d * d * 7 * hot * dun * (1 - bad) * sm(SEA + 1, SEA + 4, h);
    }
  }
  const swamp = (biomeWeight(g, K.SWAMP) > 0 ? 1 : 0) * sm(0.28, 0.4, c.W) * sm(-0.22, -0.1, c.T0) * (1 - sm(0.32, 0.42, c.T0)) * (1 - sm(SEA + 4, SEA + 10, h)) * sm(-0.16, -0.08, c.cont) * (1 - s.range);
  if (swamp > 0) h = mix(h, SEA - 1 + N.dune.n2(x / 9, z / 9) * 1.9, swamp * 0.92);
  return h;
}

export function column2(seed, x, z, g = DEFAULT_GEN) {
  const N = noise2(seed, g);
  const s = shape(N, x, z);
  const c = climate(N, x, z, s.h, s.cont);
  let h = biomeShape(N, x, z, s.h, c, s);
  // a lake?
  let lake = null, wl = SEA - 1;
  const lc = Math.round(LC * g.size);
  const L = g.lakes > 0 ? lakeOf(seed, N, Math.floor(x / lc), Math.floor(z / lc)) : null;
  if (L) {
    const d = Math.hypot(x - L.cx, z - L.cz);
    if (d < L.r + 0.5) {
      lake = L;
      const bed = L.level - Math.max(1, Math.round(L.depth * Math.pow(1 - d / (L.r + 0.5), 0.6)));
      h = Math.min(h, bed);
      wl = L.level;
    } else if (L.oasis && d < L.r + 4) lake = L;     // the oasis's grassy ring
  }
  h = Math.max(6, Math.min(HEIGHT - 10, Math.round(h)));
  const { T, T0, W, V } = c;
  let kind;
  if (lake && h < wl) kind = lake.oasis ? K.OASIS : K.LAKE;
  else if (h < SEA) {
    if (s.river && h >= SEA - 5 && h < wl) kind = K.RIVER;
    else if (s.cont < -0.36) kind = K.DEEP;
    else if (T0 > 0.36 && W > -0.1) kind = K.REEF;
    else if (W > 0.26 && T0 > 0.14 && h >= SEA - 4) kind = K.MANGROVE;
    else if (W > 0.28 && T0 > -0.22 && T0 < 0.36 && h >= SEA - 3 && s.cont > -0.16) kind = K.SWAMP;
    else kind = K.SEA;
  } else if (lake?.oasis) kind = K.DUNES;
  else if (h <= SEA + 2 && s.cont < 0.06 && !(W > 0.28 && T0 > -0.22 && T0 < 0.36 && s.cont > -0.16)) {
    if (W > 0.26 && T0 > 0.14) kind = K.MANGROVE;
    else if (s.range > 0.05 || T < -0.38 || s.detail + V * 0.8 > 0.7) kind = K.STONY;
    else kind = K.SHORE;
  } else if (h > SEA + 50) kind = T < -0.12 || h > SEA + 66 ? K.GLACIER : K.HIGH;
  else if (h > SEA + 40 && s.range > 0.25) kind = T < -0.3 ? K.GLACIER : K.HIGH;
  else if (h > SEA + 15 && s.range < 0.35 && T0 > -0.38 && T0 < 0.2 && W < 0.22 && V > -0.15) kind = K.MOOR;
  else if (T < -0.4) {
    if (h > SEA + 30) kind = K.GLACIER;
    else if (V > 0.28) kind = K.SPIKES;
    else if (W > 0.15) kind = K.TUNDRA;
    else kind = K.SNOWY;
  } else if (T < -0.15) {
    if (W < -0.22) kind = K.MOOR;
    else if (W > 0.05 || V > 0) kind = K.TAIGA;
    else kind = K.BIRCH;
  } else if (T < 0.17) {
    if (W > 0.28) kind = h < SEA + 5 ? K.SWAMP : V > -0.05 ? K.GLOAM : K.FOREST;
    else if (W < -0.22) kind = V > 0.15 ? K.FLOWERS : K.MEADOW;
    else if (W < 0.04) kind = V > 0.3 ? K.FLOWERS : V < -0.28 ? K.BIRCH : K.MEADOW;
    else kind = V > 0.22 ? K.BIRCH : V < -0.2 && h > SEA + 6 ? K.CHERRY : K.FOREST;
  } else if (T0 < 0.36) {
    if (W < -0.18) kind = K.SAVANNA;
    else if (W < 0.12) kind = V > 0.2 ? K.CHERRY : K.MEADOW;
    else if (W < 0.32) kind = K.FOREST;
    else kind = K.JUNGLE;
  } else if (W < -0.05) kind = V > 0.18 ? K.BADLANDS : V < -0.24 ? K.DESERT : K.DUNES;
  else if (W < 0.22) kind = K.SAVANNA;
  else kind = K.JUNGLE;
  if (g.biomes && kind !== K.RIVER && kind !== K.LAKE && kind !== K.OASIS && kind !== K.SEA) for (const key in g.biomes) { kind = reweigh(N, g, kind, x, z); break; }
  return { h, biome: FAM[kind], kind, temp: T, wet: W, wl: h < wl ? wl : SEA - 1, river: kind === K.RIVER, lake: !!lake, oasis: !!lake?.oasis && kind === K.DUNES };
}

// Biome weights (worldgen.js `biomes`): a biome that's off gives its ground to its neighbours in the same
// group; one weighted over 1 spreads over its group's other biomes in patches.
const GROUPS = [
  [K.MEADOW, K.FLOWERS, K.FOREST, K.BIRCH, K.GLOAM, K.CHERRY, K.MOOR],
  [K.TAIGA, K.TUNDRA, K.SNOWY, K.SPIKES, K.GLACIER, K.HIGH],
  [K.SAVANNA, K.DESERT, K.DUNES, K.BADLANDS, K.JUNGLE],
  [K.SHORE, K.STONY, K.MANGROVE, K.SWAMP],
  [K.DEEP, K.REEF],
];
const GROUP_OF = [];
GROUPS.forEach((gr) => gr.forEach((k) => { GROUP_OF[k] = gr; }));
const WATERY = new Set([K.DEEP, K.REEF, K.SWAMP, K.MANGROVE]);
function reweigh(N, g, kind, x, z) {
  const gr = GROUP_OF[kind];
  if (!gr) return kind;
  const q = N.g.variety / N.g.size;
  // a favoured biome takes patches of its group's ground (water ones only water, land ones only land)
  for (const o of gr) {
    const w = biomeWeight(g, o);
    if (w <= 1 || o === kind || WATERY.has(o) !== WATERY.has(kind)) continue;
    const u = (N.vary.n2(x * q / 400 + o * 17.3, z * q / 400 - o * 9.1) + 1) / 2;
    if (u < (w - 1) / (w + 1.5)) return o;
  }
  if (biomeWeight(g, kind) > 0) return kind;
  // off: the group's others that are on, by weight, in patches
  const on = gr.filter((o) => biomeWeight(g, o) > 0 && WATERY.has(o) === WATERY.has(kind));
  if (!on.length) return WATERY.has(kind) ? K.SEA : kind === K.SHORE || kind === K.STONY ? K.SHORE : K.MEADOW;
  const total = on.reduce((a, o) => a + biomeWeight(g, o), 0);
  let u = ((N.vary.n2(x * q / 300 + 71.7, z * q / 300 - 13.3) + 1) / 2) * total;
  for (const o of on) { u -= biomeWeight(g, o); if (u <= 0) return o; }
  return on[on.length - 1];
}

// ---------------------------------------------------------------- colours (mesh.js)
// Each corner of the chunk's columns gets grass, leaf and water multipliers, blended from the biomes on a
// grid every 4 blocks round it, so the colours shade from one land into the next. 17 x 17 corners, 9 bytes
// each (grass rgb, leaf rgb, water rgb; 128 = as painted). Kinds on the grid are kept per seed.
const tintCache = new Map();
export function biomeTints(seed, cx, cz, g = DEFAULT_GEN) {
  const tk = seed + '/' + genKey(g);
  let C = tintCache.get(tk);
  if (!C) { if (tintCache.size > 4) tintCache.clear(); C = new Map(); tintCache.set(tk, C); }
  if (C.size > 20000) C.clear();
  const G = 4, R = 3;                       // grid step; blend radius in grid cells
  const gx0 = Math.floor(cx * 16 / G) - R, gz0 = Math.floor(cz * 16 / G) - R, n = 16 / G + 2 * R + 1;
  const kinds = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const gx = gx0 + i, gz = gz0 + j, key = gx * 65536 + gz;
    let v = C.get(key);
    if (v === undefined) { v = column2(seed, gx * G, gz * G, g).kind; C.set(key, v); }
    kinds[i + j * n] = v;
  }
  // a smoothed colour per grid point (a box of (2R+1)^2 neighbours), then bilinear to every corner
  const m = 16 / G + 1, grid = new Float32Array(m * m * 9);
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
    const o = (i + j * m) * 9;
    let cnt = 0;
    for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) {
      const d = KINDS[kinds[(i + R + di) + (j + R + dj) * n]];
      for (let c = 0; c < 3; c++) { grid[o + c] += d.grass[c]; grid[o + 3 + c] += d.leaf[c]; grid[o + 6 + c] += d.water[c]; }
      cnt++;
    }
    for (let c = 0; c < 9; c++) grid[o + c] /= cnt;
  }
  const out = new Uint8Array(17 * 17 * 9);
  for (let z = 0; z <= 16; z++) for (let x = 0; x <= 16; x++) {
    const fx = x / G, fz = z / G, i0 = Math.min(m - 2, Math.floor(fx)), j0 = Math.min(m - 2, Math.floor(fz)), tx = fx - i0, tz = fz - j0;
    for (let c = 0; c < 9; c++) {
      const g = (i, j) => grid[(i + j * m) * 9 + c];
      const v = mix(mix(g(i0, j0), g(i0 + 1, j0), tx), mix(g(i0, j0 + 1), g(i0 + 1, j0 + 1), tx), tz);
      out[(x + z * 17) * 9 + c] = Math.max(0, Math.min(255, Math.round(v * 127.5)));
    }
  }
  return out;
}
