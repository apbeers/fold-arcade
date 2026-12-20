// Cragmoor weather: the sky's plan, as pure sums (no game state: the game, the bots and the online server agree).
//
//   prevailing(seed, t)            the wind's direction over the whole world (radians, the way it blows), from the
//                                  seed and the world's time: every phone works out the same
//   cellsNear(seed, x, z, t, R, o) weather systems drifting across the map with that wind (storms, rain, snow,
//                                  fog banks): born, grown, carried along and gone, from the seed and the time
//   STYLE, styleOf(kind)           what the clouds of each kind of weather look like (how much sky, how tall,
//                                  how dark, how low)
//   fieldRows(F, from, to)         the cloud field (weather/clouds.js keeps it): each cell's height, base and
//                                  darkness, from the weather here, the front coming in and the systems near
//   wxRandom()                     the weather's own stream of chance (sound jitter, gusts, falling stars, sparkles),
//                                  apart from Math.random so the weather's little effects don't shift the rest of
//                                  the game's chances (a run with a fixed seed plays the same with them or without)

import { hash2 } from '../noise.js';

let wxSeed = 0x2f6b9a1d;
export function wxRandom() {
  wxSeed = (wxSeed + 0x6d2b79f5) | 0;
  let t = Math.imul(wxSeed ^ (wxSeed >>> 15), 1 | wxSeed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const c01 = (v) => Math.max(0, Math.min(1, v));
const sm = (a, b, x) => { const t = c01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- the prevailing wind
// A direction for the world that swings slowly round over days (never a sudden turn).
export function prevailing(seed, t) {
  const a = hash2(seed, 71, 3) * Math.PI * 2, b = hash2(seed, 5, 91) * 6.28;
  return a + 0.9 * Math.sin(t / 5200 + b) + 0.45 * Math.sin(t / 1900 + b * 2.3);
}

// ---------------------------------------------------------------- weather systems
// Each slot of time (SLOT seconds) gives birth to systems on a grid (GRID blocks); a slot's systems all set
// off together and drift at its speed in the wind of their birth, grow, and die away after their life.
export const SLOT = 420, GRID = 700, LIFE = 1500;
const KINDS = ['storm', 'storm', 'rain', 'rain', 'rain', 'snow', 'fog', 'hail', 'drizzle'];
// amount: how many (0 none, 1 as designed, 3 lots: the recipe's skies.systems); kinds: weights by kind (the
// recipe's weather.frequency groups, so a world without storms has no storm systems either)
export function cellsNear(seed, x, z, t, R = 900, { amount = 1, allow = null } = {}) {
  const out = [];
  if (!(amount > 0)) return out;
  const n1 = Math.floor((t - LIFE) / SLOT), n2 = Math.floor(t / SLOT);
  for (let n = n1; n <= n2; n++) {
    const t0 = n * SLOT, age = t - t0;
    if (age < 0 || age > LIFE) continue;
    const a = prevailing(seed, t0), v = 1.6 + hash2(seed ^ 0x51ed, n, 7) * 2.2;
    const dx = Math.cos(a) * v * age, dz = Math.sin(a) * v * age;
    // where systems born then would have to start to be near (x, z) now
    const bx = x - dx, bz = z - dz, reach = R + 260;
    for (let gz = Math.floor((bz - reach) / GRID); gz <= Math.floor((bz + reach) / GRID); gz++) {
      for (let gx = Math.floor((bx - reach) / GRID); gx <= Math.floor((bx + reach) / GRID); gx++) {
        const h = hash2(seed ^ 0x2c1b3, gx * 7919 + n, gz);
        if (h > 0.34 * Math.min(3, amount)) continue;
        const kind = KINDS[Math.floor(hash2(seed ^ 0x77, gx + n * 31, gz) * KINDS.length)];
        if (allow && !allow(kind)) continue;
        const cx = (gx + 0.15 + 0.7 * hash2(seed ^ 0x13, gx, gz + n)) * GRID + dx;
        const cz = (gz + 0.15 + 0.7 * hash2(seed ^ 0x31, gx + n, gz)) * GRID + dz;
        const r = 90 + hash2(seed ^ 0x99, gx, gz * 3 + n) * 150;
        const d = Math.hypot(cx - x, cz - z);
        if (d > R + r) continue;
        const life = LIFE * (0.6 + 0.4 * hash2(seed ^ 0x5, gx, gz + n));
        if (age > life) continue;
        const env = sm(0, 0.2, age / life) * (1 - sm(0.7, 1, age / life));
        if (env <= 0.02) continue;
        out.push({ id: `${n}:${gx},${gz}`, x: cx, z: cz, r, kind, env, d, vx: Math.cos(a) * v, vz: Math.sin(a) * v });
      }
    }
  }
  return out.sort((p, q) => p.d - q.d);
}
// The first system that will be over (x, z) within `within` seconds (its kind and when), or null.
export function arriving(cells, x, z, within) {
  let best = null;
  for (const c of cells) {
    // closest approach along its drift
    const rx = x - c.x, rz = z - c.z, v2 = c.vx * c.vx + c.vz * c.vz || 1;
    const tc = Math.max(0, (rx * c.vx + rz * c.vz) / v2);
    if (tc > within) continue;
    const mx = c.x + c.vx * tc - x, mz = c.z + c.vz * tc - z;
    if (Math.hypot(mx, mz) > c.r * 0.7 || c.env < 0.4) continue;
    if (!best || tc < best.in) best = { kind: c.kind, in: tc, cell: c };
  }
  return best;
}

// ---------------------------------------------------------------- what clouds look like
// cov: how much of the sky (0..1); tall: towers (0 flat .. 1 thunderheads with anvils); dark: how grey their
// bottoms; base: how much lower the cloud base sits (blocks); layers: how thick a flat deck is; precip: rain
// curtains under it; snow: white and soft; low: a fog bank on the ground.
export const STYLE = {
  clear: { cov: 0.2, tall: 0.12, dark: 0, base: 0, layers: 1 },
  partly: { cov: 0.42, tall: 0.32, dark: 0.06, base: 0, layers: 1 },
  overcast: { cov: 1, tall: 0.04, dark: 0.38, base: -6, layers: 2 },
  fog: { cov: 0.85, tall: 0, dark: 0.12, base: -10, layers: 1, low: 1 },
  drizzle: { cov: 1, tall: 0.08, dark: 0.45, base: -8, layers: 2, precip: 0.35 },
  rain: { cov: 0.96, tall: 0.32, dark: 0.62, base: -10, layers: 2, precip: 1 },
  storm: { cov: 0.88, tall: 1, dark: 0.88, base: -16, layers: 2, precip: 1 },
  flurries: { cov: 0.9, tall: 0.08, dark: 0.2, base: -6, layers: 2, snow: 1, precip: 0.3 },
  snow: { cov: 1, tall: 0.12, dark: 0.32, base: -10, layers: 2, snow: 1, precip: 0.8 },
  blizzard: { cov: 1, tall: 0.2, dark: 0.45, base: -18, layers: 3, snow: 1, precip: 1 },
  hail: { cov: 0.88, tall: 0.9, dark: 0.8, base: -14, layers: 2, precip: 0.8 },
  sleet: { cov: 1, tall: 0.25, dark: 0.55, base: -10, layers: 2, precip: 0.8 },
  sandstorm: { cov: 0.25, tall: 0.05, dark: 0.08, base: 0, layers: 1, dust: 1 },
};
export const styleOf = (k) => STYLE[k] || STYLE.clear;
const KEYS = ['cov', 'tall', 'dark', 'base', 'layers', 'precip', 'snow', 'low', 'dust'];
// a mix of two styles (t: 0 a, 1 b)
export function mixStyle(a, b, t, out = {}) { for (const k of KEYS) out[k] = (a[k] || 0) + ((b[k] || 0) - (a[k] || 0)) * t; return out; }

// ---------------------------------------------------------------- the cloud field
// Smooth value noise for the clouds' shapes (cheap: a few multiplies a cell).
const hv = (x, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi;
  const u = fx * fx * (3 - 2 * fx), w = fz * fz * (3 - 2 * fz);
  const a = hv(xi, zi), b = hv(xi + 1, zi), c = hv(xi, zi + 1), d = hv(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w;
}
export const cloudNoise = (x, z) => vnoise(x, z) * 0.62 + vnoise(x * 2.3 + 17.3, z * 2.3 - 4.1) * 0.38;

// The field F (weather/clouds.js makes it): n x n cells of `size` blocks, cell (i, j) at cloud-space
// (ox + i, oz + j) (cloud space drifts with the wind: world = cell * size + drift). Each cell gets h (layers
// of LAYER blocks; 0 none), base (blocks below the usual cloud base), dark (0..255), rain (0..255: a
// curtain under it) and tower (1: a thunderhead's top, which carries an anvil).
export const LAYER = 6, BASE_Y = 118;
// (Speed: styles are filled out to every key once, distances compared squared, and the tower's noise only
// sampled where a cloud stands that may tower: the same field as plain sums, a phone builds it a few rows a frame.)
const full = (a) => { const o = {}; for (const k of KEYS) o[k] = a?.[k] || 0; return o; };
function mixFull(a, b, t, o) {
  o.cov = a.cov + (b.cov - a.cov) * t; o.tall = a.tall + (b.tall - a.tall) * t; o.dark = a.dark + (b.dark - a.dark) * t;
  o.base = a.base + (b.base - a.base) * t; o.layers = a.layers + (b.layers - a.layers) * t; o.precip = a.precip + (b.precip - a.precip) * t;
  o.snow = a.snow + (b.snow - a.snow) * t; o.low = a.low + (b.low - a.low) * t; o.dust = a.dust + (b.dust - a.dust) * t;
  return o;
}
export function fieldRows(F, from, to) {
  const { n, size, ox, oz, drift, px, pz, prog, wind, tallK = 1 } = F;
  const [wx, wz] = wind;
  const here = full(F.here), next = F.next ? full(F.next) : null;
  const cells = (F.cells || []).map((c) => ({ x: c.x, z: c.z, r: c.r, r2: c.r * c.r, r45: c.r * 0.45, env: c.env, look: full(c.look) }));
  const st = full(null), sc = full(null);
  // the front: the next weather's clouds, a line coming down the wind toward the player (prog 0..1: far to here)
  const reach = 760, front = next ? -reach * (1 - prog) : -1e9;
  const nextEdge = next ? next.tall + next.dark * 0.5 : 0;
  for (let j = from; j < to; j++) {
    const cz = oz + j, z = cz * size + drift[1] + size / 2, dz = z - pz;
    for (let i = 0; i < n; i++) {
      const cx = ox + i;
      const x = cx * size + drift[0] + size / 2;          // world, cell's middle
      const s = (x - px) * wx + dz * wz;                   // along the wind from the player (upwind < 0)
      let look = here, edge = 0;
      if (next) {
        const t = 1 - sm(front - 40, front + 40, s);   // upwind of the front: what's coming
        if (t > 0.001) look = mixFull(here, next, t, st);
        edge = Math.max(0, 1 - Math.abs(s - front + 30) / 90) * nextEdge;   // the shelf cloud: a wall on its leading edge
      }
      // the systems near (beyond the weather here: they fade in from 220 blocks out)
      let cl = null, cw = 0, near = -1;
      for (let q = 0; q < cells.length; q++) {
        const c = cells[q], ex = x - c.x, ez = z - c.z, d2 = ex * ex + ez * ez;
        if (d2 > c.r2) continue;
        if (near < 0) near = sm(180, 320, Math.hypot(x - px, dz));
        const k = (1 - sm(c.r45, c.r, Math.hypot(ex, ez))) * c.env * near;
        if (k > cw) { cw = k; cl = c.look; }
      }
      if (cl && cw > 0.02) look = mixFull(look, cl, cw, sc);
      const cov = look.cov;
      const o = j * n + i;
      if (cov <= 0.01) { F.h[o] = 0; F.rain[o] = 0; F.tower[o] = 0; continue; }
      const fill = cloudNoise(cx * 0.085, cz * 0.085) + cov * 1.05 - 0.98 + edge * 0.4;
      if (fill <= 0) { F.h[o] = 0; F.rain[o] = 0; F.tower[o] = 0; continue; }
      // towers: where the shape noise peaks, thunderheads climb (anvil tops where they're tallest)
      const tall = Math.min(1.6, look.tall * tallK + edge * 0.6);
      let h = Math.max(1, Math.round(look.layers * Math.min(1, fill * 3 + 0.3)));
      let tower = 0;
      if (tall > 0.05) {
        const tw = cloudNoise(cx * 0.21 + 40, cz * 0.21 - 9);
        const peak = Math.max(0, tw - 0.42) / 0.58;
        const up = peak > 0 ? Math.round(Math.pow(peak, 1.4) * tall * 22 * Math.min(1, fill * 2)) : 0;
        h += up;
        if (up >= 10 && tw > 0.8) tower = 1;
      }
      F.h[o] = Math.min(40, h > 4 ? h + (h & 1) : h);      // (towers in steps of two layers: neighbours merge into one box more often)
      F.base[o] = Math.round(Math.max(0, -look.base + (look.low ? 70 * look.low : 0)));
      F.dark[o] = Math.round(c01(look.dark * (0.75 + 0.25 * Math.min(1, h / 8)) + edge * 0.2) * 255);
      F.rain[o] = look.precip > 0.2 && fill > 0.25 ? Math.round(c01(look.precip) * 255) : 0;
      F.snow[o] = look.snow ? 1 : look.dust ? 2 : 0;
      F.tower[o] = tower;
    }
  }
}

// ---------------------------------------------------------------- the recipe's skies (recipe/sections/skies.js)
// clouds: how tall storm clouds tower (0 flat, 1 as designed, 3 towering); systems: how many weather systems
// cross the map (0 none, 3 lots); fronts: storms seen coming before they arrive; weatherMatters: weather
// affects players in Survival (cold, wet, heat, gusts, lightning); life: rain and drought on crops, animals and
// villagers; water: rivers swell, snow melts, icicles, lakes freeze; sea: storm waves; events: meteor showers,
// special moons, eclipses, waterspouts (0 none, 3 often); redMoon: the rare red moon; winter: snowballs,
// sledding, skating; microclimates: snowy peaks, misty valleys, dust devils, jungle afternoon downpours.
export const DEFAULT_SKIES = Object.freeze({ clouds: 1, systems: 1, fronts: true, weatherMatters: true, life: true, water: true, sea: true, events: 1, redMoon: true, winter: true, microclimates: true, seasonal: true });
export function skiesOf(recipe) {
  const s = recipe?.skies || {}, D = DEFAULT_SKIES, out = {};
  for (const k of Object.keys(D)) out[k] = typeof D[k] === 'boolean' ? (typeof s[k] === 'boolean' ? s[k] : D[k]) : (Number.isFinite(s[k]) ? Math.max(0, Math.min(3, s[k])) : D[k]);
  return out;
}
