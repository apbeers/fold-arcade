// Stage 'settlements' (land 4): the eras' villages, towns and cities (eras/). Each region of 8 x 8 chunks is
// planned once (plan: settleRegion, called by sites.js bigSiteBase and cached there): a city on a coarse grid
// of 4 x 4 regions (never two side by side), else a town or a village by the recipe's numbers, in an era
// weighed by the recipe (`eras`) and by how well it suits the land there (eras/index.js eraFit); the plan is
// gen/town.js's. Each chunk then builds its slice (gen/build.js).

import { hash2, rng } from '../noise.js';
import { CHUNK, SEA, HEIGHT, B } from '../defs.js';
import { col, flatEnough, bigSitesTouching, REGION } from '../sites.js';
import { erasOf, onGenChange, STORY_RANGE, kindWeight } from '../worldgen.js';
import { ERA, eraOf, eraFit, paletteFor, groupOf } from '../eras/index.js';
import { VILLAGE_KINDS } from '../sites.js';
import { planSettlement } from './town.js';
import { FIXED_LAND } from '../eras/common.js';
import { buildSettlement } from './build.js';
import { K } from '../land2.js';

const MEADOW = 0, FOREST = 1, DESERT = 2, TUNDRA = 3, HIGH = 4, SHORE = 5, LAKE = 6;
const SIZE_NAMES = { village: 'village', town: 'town', city: 'city' };
const cityCache = new Map();
onGenChange((seed) => { for (const k of [...cityCache.keys()]) if (k.startsWith(`${seed}:`)) cityCache.delete(k); });

// The era a settlement at (x, z) is built in: the recipe's eras weighed by the land.
function eraAt(seed, G, x, z, kind) {
  const list = erasOf(G).map(([k, wt]) => [k, wt * eraFit(eraOf(k), kind)]).filter(([k]) => ERA[k]);
  const sum = list.reduce((a, [, v]) => a + v, 0);
  if (!sum) return eraOf('frontier');
  let t = hash2(seed + 405, x, z) * sum;
  for (const [k, v] of list) if ((t -= v) < 0) return eraOf(k);
  return eraOf(list[0][0]);
}
// Is there land for a settlement of radius R round (x, z)? Mostly dry and not too steep.
function landFor(seed, x, z, R, big = false) {
  let wet = 0, n = 0, lo = 999, hi = -999;
  for (let a = 0; a < 12; a++) for (const f of [0.35, 0.75]) {
    const c = col(seed, Math.round(x + Math.cos(a * 0.5236) * R * f), Math.round(z + Math.sin(a * 0.5236) * R * f));
    n++; if (c.h < c.wl) wet++; else { lo = Math.min(lo, c.h); hi = Math.max(hi, c.h); }
  }
  return big ? wet / n < 0.36 && hi - lo < 30 : wet / n < 0.3 && hi - lo < 22;    // (big: a huge city's wider ground)
}

// A city whose home is region (rx, rz), or null.
function cityAt(seed, rx, rz, G) {
  const key = `${seed}:${rx},${rz}`;
  if (cityCache.has(key)) return cityCache.get(key);
  let s = null;
  if (G.cities > 0) {
    const gx = Math.floor(rx / 4), gz = Math.floor(rz / 4);
    const hx = gx * 4 + 1 + Math.floor(hash2(seed + 421, gx, gz) * 2), hz = gz * 4 + 1 + Math.floor(hash2(seed + 422, gx, gz) * 2);
    if (hx === rx && hz === rz && hash2(seed + 423, gx, gz) < Math.min(0.95, 0.4 * G.cities)) {
      // a few spots in the region, the flattest dry land first found (hilly regions still get their city)
      for (let t = 0; t < 6 && !s; t++) {
        const spread = t === 0 ? 24 : 56;
        const x = rx * REGION * CHUNK + 64 + Math.floor((hash2(seed + 424 + t * 11, rx, rz) - 0.5) * spread), z = rz * REGION * CHUNK + 64 + Math.floor((hash2(seed + 425 + t * 11, rx, rz) - 0.5) * spread);
        const here = col(seed, x, z);
        if (here.h > SEA && here.h < HEIGHT - 30 && here.h >= here.wl && (G.citySize > 2 ? landFor(seed, x, z, 40 + (G.citySize - 2) * 16, true) : landFor(seed, x, z, 40))) s = settlement(seed, rx, rz, x, z, here, 'city', G);
      }
    }
  }
  if (cityCache.size > 400) cityCache.clear();
  cityCache.set(key, s);
  return s;
}

// Is there a city whose home is within d regions of (rx, rz)? (gen/giants.js keeps clear of cities)
export function cityNear(seed, rx, rz, d, G) {
  if (!(G?.cities > 0)) return false;
  for (let dz = -d; dz <= d; dz++) for (let dx = -d; dx <= d; dx++) if (cityAt(seed, rx + dx, rz + dz, G)) return true;
  return false;
}

// The region's settlement: a site (kind 'village', with era, size and plan), null (none here, and nothing
// else either: a neighbouring city's ground) or undefined (none: the region's other places as usual).
export function settleRegion(seed, rx, rz, G) {
  const city = cityAt(seed, rx, rz, G);
  if (city) return (kindWeight(G, city) > 0 ? city : undefined);
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if ((dx || dz) && cityAt(seed, rx + dx, rz + dz, G)) return null;
  const near = G.story && Math.hypot((rx + 0.5) * REGION * CHUNK, (rz + 0.5) * REGION * CHUNK) < STORY_RANGE;
  // towns on every other region (never two side by side); nothing else beside one
  const townRoll = (a, b) => ((a + b) & 1) === 0 && hash2(seed + 402, a, b) < 0.14 * G.towns;
  const town = townRoll(rx, rz);
  // beside a town: a village only where it can't reach the town's walls (towns stand within 3 chunks of
  // their region's middle), and nothing else big
  const towns = [];
  if (!town) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if ((dx || dz) && townRoll(rx + dx, rz + dz)) towns.push([(rx + dx) * REGION * CHUNK + 64, (rz + dz) * REGION * CHUNK + 64]);
  const clear = towns.length ? 42 * G.citySize + 5 + 48 + 30 : 0;
  const village = !town && hash2(seed + 403, rx, rz) < Math.max(near ? 0.34 : 0, 0.22 * G.villages);
  if (!town && !village) return towns.length ? null : undefined;
  for (let t = 0; t < 4; t++) {
    const cx = rx * REGION + 2 + Math.floor(hash2(seed + 302 + t * 7, rx, rz) * 4), cz = rz * REGION + 2 + Math.floor(hash2(seed + 303 + t * 7, rx, rz) * 4);
    const x = cx * CHUNK + 8, z = cz * CHUNK + 8;
    if (towns.some(([tx, tz]) => Math.hypot(x - tx, z - tz) < clear)) continue;
    const here = col(seed, x, z);
    if (here.h <= SEA + 1 || here.h >= HEIGHT - 30 || here.biome === LAKE || here.biome === HIGH && !town) continue;
    if (!flatEnough(seed, x - 8, z - 8, x + 8, z + 8, 5)) continue;
    if (town && !landFor(seed, x, z, 28)) continue;
    const s = settlement(seed, rx, rz, x, z, here, town ? 'town' : 'village', G);
    if (s && kindWeight(G, s) > 0) return s;
  }
  return towns.length ? null : undefined;
}

// A settlement of a size at (x, z), as the region at that spot would plan it (the tests and screenshots: an
// era's town in a chosen land). Not cached and not part of any world's plan.
export function settlementAt(seed, x, z, size, G) {
  const rx = Math.floor(x / (REGION * CHUNK)), rz = Math.floor(z / (REGION * CHUNK));
  return settlement(seed, rx, rz, x, z, col(seed, x, z), size, G);
}

function settlement(seed, rx, rz, x, z, here, size, G) {
  const E = eraAt(seed, G, x, z, here.kind);
  const plan = planSettlement(seed, `village:${rx},${rz}`, x, z, here, E, size, G, 0x7e11 + (size === 'city' ? 1 : size === 'town' ? 2 : 3));
  const residents = plan.lots.filter((L) => L.prof);
  if (residents.length < (size === 'village' ? 3 : 8)) return null;
  // some villages are ruined or burned (as the classic ones)
  const vr = hash2(seed + 305, rx, rz);
  // (the Frontier's villages are the classic ones: desert and snowy ones by their land, as before)
  const group = groupOf(here.kind);
  const variant = size === 'village' && vr < 0.12 ? 'ruined' : size === 'village' && vr < 0.22 ? 'burned'
    : E.key === 'frontier' && size === 'village' && group === 'desert' ? 'desert' : E.key === 'frontier' && size === 'village' && group === 'snow' ? 'snowy' : 'plain';
  const r = rng((seed ^ Math.imul(rx, 7349) ^ Math.imul(rz, 9157) ^ 0x5eee) | 0);
  const own = G.names, A = own?.a || E.names?.a || ['Amber'], Z = own?.b || E.names?.b || ['vale'];
  const word = A[Math.floor(r() * A.length)] + Z[Math.floor(r() * Z.length)];
  const base = word[0] + word.slice(1).toLowerCase();
  const classic = E.key === 'frontier' && size === 'village';
  const kindName = classic ? VILLAGE_KINDS[variant] : `${variant === 'ruined' || variant === 'burned' ? `${variant[0].toUpperCase()}${variant.slice(1)} ` : ''}${E.name} ${SIZE_NAMES[size]}`;
  const name = variant === 'plain' ? base : `${base} (${variant} ${SIZE_NAMES[size]})`;
  // its bounds: every lot, road, wall, dock and ship
  let x0 = plan.centre.x0, z0 = plan.centre.z0, x1 = plan.centre.x1, z1 = plan.centre.z1;
  const grow = (a, b, c, d) => { x0 = Math.min(x0, a); z0 = Math.min(z0, b); x1 = Math.max(x1, c); z1 = Math.max(z1, d); };
  for (const L of plan.lots) grow(L.x0 - 2, L.z0 - 2, L.x1 + 2, L.z1 + 2);
  for (const rd of plan.roads) grow(Math.min(rd.a[0], rd.b[0]) - 3, Math.min(rd.a[1], rd.b[1]) - 3, Math.max(rd.a[0], rd.b[0]) + 3, Math.max(rd.a[1], rd.b[1]) + 3);
  for (const d of plan.docks) { grow(d.x0 - 1, d.z0 - 1, d.x1 + 1, d.z1 + 1); if (d.ship) grow(d.ship.x - d.ship.len, d.ship.z - d.ship.len, d.ship.x + d.ship.len, d.ship.z + d.ship.len); }
  // (from FIXED_LAND, room for the gate towers' roofs, which reach further out than the wall)
  const wp = (G?.v ?? 4) >= FIXED_LAND ? 7 : 3;
  if (plan.wall) { const W = plan.wall; if (W.round) grow(W.x - W.r - wp, W.z - W.r - wp, W.x + W.r + wp, W.z + W.r + wp); else grow(W.x0 - wp, W.z0 - wp, W.x1 + wp, W.z1 + wp); }
  // the people: every lot with a trade has someone; pens have animals; story places by kind
  const houses = residents.map((L) => ({ ...L, type: 'house' }));
  if (residents.length >= 4 && variant !== 'burned' && hash2(seed + 307, rx, rz) < 0.75) {
    const lib = houses.find((h) => h.kind === 'hall') || houses[Math.floor(hash2(seed + 308, rx, rz) * Math.min(6, houses.length))];
    lib.library = true;
    const L = plan.lots[lib.n]; if (L) L.library = true;
  }
  const animals = ['cow', 'hen', 'sheep', 'pig'];
  const parts = plan.lots.map((L) => (L.kind === 'pen' ? { ...L, type: 'pen', animal: animals[L.seed % 4] } : L.kind === 'farm' ? { ...L, type: 'farm' } : { ...L, type: L.prof ? 'house' : L.kind }));
  const spots = [{ kind: plan.centre.kind, name: `${plan.centre.name} of ${base}`, x, y: here.h, z, r: 8 }];
  const placeKinds = E.story?.places || {};
  for (const L of plan.lots) if (placeKinds[L.kind]) spots.push({ kind: placeKinds[L.kind], name: `${base} ${placeKinds[L.kind]}`, x: (L.x0 + L.x1) >> 1, y: L.y + 1, z: (L.z0 + L.z1) >> 1, r: Math.max(5, (L.x1 - L.x0) >> 1) });
  for (const sp of plan.spots) spots.push({ ...sp, name: sp.kind === 'ship' ? `${sp.name} of ${base}` : `${base} ${sp.name}` });
  // boats at the docks (sloops for sailors), and a pirate crew's posts (eras/pirates)
  const boats = [];
  for (const d of plan.docks) { const along = d.x1 - d.x0 > d.z1 - d.z0; boats.push([(d.x0 + d.x1) / 2 + (along ? 0 : 2.5), d.y + 0.2, (d.z0 + d.z1) / 2 + (along ? 2.5 : 0), E.boat || 'boat']); }
  const crew = plan.docks.flatMap((d) => (d.ship ? [[d.ship.x, d.y + 2, d.ship.z]] : [])).concat(plan.lots.filter((L) => L.kind === 'fort').map((L) => [(L.x0 + L.x1) >> 1, L.y + 1, (L.z0 + L.z1) >> 1]));
  const P = paletteFor(E, here.kind);
  return {
    kind: 'village', key: `village:${rx},${rz}`, era: E.key, size, name, kindName, variant, x, z, y: here.h, r: plan.R,
    x0, z0, x1, z1, biome: here.biome, landKind: here.kind,
    style: { wall: P.wall[0], post: P.post[0], floor: P.floor[0], roof: 'gable', roofId: P.roof[0] },
    parts, arms: [], lamps: plan.lamps, houses, plan, spots, boats: boats.length ? boats : undefined, crew: crew.length ? crew : undefined,
  };
}

// The stage: each chunk builds its slice of the settlements touching it.
export default {
  name: 'settlements',
  reads: ['eras', 'villages', 'towns', 'cities', 'citySize', 'walls', 'ports', 'detail', 'crews', 'names', 'kinds'],
  plan: settleRegion,
  chunk(ctx) {
    for (const s of bigSitesTouching(ctx.seed, ctx.cx, ctx.cz)) if (s.era) buildSettlement(ctx.w, s, ctx.colAt, ctx.seed, ctx.G);
  },
};
void B; void K; void MEADOW; void FOREST; void DESERT; void TUNDRA; void SHORE;
