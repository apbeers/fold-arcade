// Stage 'realms' (land 5): the deep realms, towns of the deep folk in huge caverns far under ground.
//
// The world is cut into cells of 3 x 3 regions (CELL blocks a side); a cell may hold one realm, by the
// recipe's `realms`. A realm is a great cavern (its heart) round something striking (a heart crystal, a lava
// forge, a toadstool grove, an underground lake with docks and boats), with homes carved into its walls on up to
// three levels, joined by ledges with railings, stairs, ladders and rope bridges; and two or three smaller
// caverns (fields of glowroot, a mine with its carts, a market) reached by lit tunnels. Most have a way in from
// the surface (a mine shaft beside a village, a gate cut into a hillside, a stairwell in a ruin), and miners'
// towns and forge holds a mine-cart line up to daylight; some have none, found only by digging.
//
// Each realm is planned once (realmAt, cached per seed): its caverns as shapes (worked out a column at a time
// as a chunk is built) and everything else as a list of boxes to fill (ops), indexed by chunk, so a chunk
// builds only its share. Kinds (REALMS): miners' town, mushroom village, crystal city, smiths' forge hold, and
// the ruined deep city (long empty: dark, broken, loot and danger). A realm takes the deep folk's own look, or
// an era's (the recipe's realmFolk).

import { hash2, rng } from '../noise.js';
import { CHUNK, HEIGHT, B, DIRS, BED0, OPAQUE, BLOCKS, PLANT_GROUND } from '../defs.js';
import { col, bigSite, smallSite, REGION } from '../sites.js';
import { wonderAt } from '../wonders.js';
import { emberholdNear } from '../emberhold.js';
import { planDeep } from '../explore.js';
import { onGenChange, erasOf, REALM_KINDS } from '../worldgen.js';
import { ERA, eraOf, paletteFor } from '../eras/index.js';
import { mat, piece } from '../eras/common.js';
import { LAYER } from './chunk.js';

export const CELL = 3 * 8 * CHUNK;                       // a realm cell: 3 x 3 regions of 8 x 8 chunks (384 blocks)
const REACH = 300;                                       // a realm stays within this of its cell's middle (x and z)
const HEART_OFF = 72;                                    // and its heart within this
// (a roll of its own for each choice: seeds a few apart give rolls that go together)
const roll = (seed, k, gx, gz) => hash2(Math.imul(seed + k, 0x9e3779b1) | 0, gx, gz);
const IDX = (x, y, z) => x + z * CHUNK + y * LAYER;
const TAU = Math.PI * 2;

// The kinds of realm: name, heart, side caverns, the trades of its people, its way in.
export const REALMS = {
  miners: { name: "Miners' town", heart: 'lake', sides: ['mine', 'farm', 'market'], trades: ['miner', 'miner', 'smith', 'guard', 'deeptrader', 'mushroomer', 'cook', 'fisher'], way: 'shaft', rails: true },
  mushroom: { name: 'Mushroom village', heart: 'grove', sides: ['farm', 'market', 'farm'], trades: ['mushroomer', 'mushroomer', 'cook', 'deeptrader', 'guard', 'miner', 'apothecary'], way: 'stair' },
  crystal: { name: 'Crystal city', heart: 'crystal', sides: ['market', 'mine', 'farm'], trades: ['jeweller', 'deeptrader', 'miner', 'guard', 'mushroomer', 'scholar', 'lampmaker'], way: 'stair' },
  forge: { name: 'Forge hold', heart: 'forge', sides: ['mine', 'market', 'farm'], trades: ['smith', 'armourer', 'miner', 'guard', 'deeptrader', 'mushroomer', 'smith'], way: 'gate', rails: true },
  ruined: { name: 'Ruined deep city', heart: 'ruin', sides: ['market', 'mine', 'farm'], trades: [], way: 'stair', ruined: true },
};
// The deep folk's names (an era's realm takes the era's).
const NA = ['Deep', 'Under', 'Gloam', 'Stone', 'Ember', 'Hollow', 'Iron', 'Lantern', 'Glimmer', 'Delve', 'Rune', 'Cinder', 'Mirk', 'Hearth'];
const NB = ['hall', 'delve', 'hold', 'home', 'hearth', 'vault', 'gard', 'burrow', 'reach', 'cairn', 'mere', 'deep'];
export const DEEP_PEOPLE = ['Brennoc', 'Dulla', 'Garrow', 'Hesta', 'Ivren', 'Korra', 'Muddock', 'Nissa', 'Orla', 'Pell', 'Rusk', 'Tova', 'Wenna', 'Bask'];

// The ops: boxes to fill, in order. FILL sets; SEAL turns water and lava to stone (so nothing floods in);
// SOLID fills only what isn't solid already (floors, footings).
const FILL = 0, SEAL = 1, SOLID = 2, REPL = 3, SHELL = 4;   // fill; water and lava to stone; fill what isn't solid rock; replace only solid rock;
// fill what isn't solid rock, outside the caverns and tunnels (a tunnel's walls, where it crosses a cave)
class Ops {
  constructor() { this.a = []; }
  box(t, x0, y0, z0, x1, y1, z1, id = 0, m = 0) {
    this.a.push(t, Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), id, m);
  }
  set(x, y, z, id, m = 0) { this.box(FILL, x, y, z, x, y, z, id, m); }
  m(x, y, z, mm) { if (mm) this.set(x, y, z, mm[0], mm[1]); }
}

// ---------------------------------------------------------------- caverns as shapes
// A cavern: centre (x, z), floor y, radius r with lobes (a, b phases), wall height wall, dome height h,
// levels (ledges at floor + 6k), floor block, gaps (railing left open where stairs and bridges land).
const radiusAt = (c, th) => c.r * (1 + 0.1 * Math.sin(3 * th + c.a) + 0.06 * Math.sin(5 * th + c.b));
const domeAt = (c, d, R) => c.wall + Math.round((c.h - c.wall) * Math.sqrt(Math.max(0, 1 - (d / R) ** 2)));
const insideCol = (c, x, z) => { const dx = x + 0.5 - c.x, dz = z + 0.5 - c.z, d = Math.hypot(dx, dz); return d < radiusAt(c, Math.atan2(dz, dx)); };
function insideAt(caverns, x, y, z) {
  for (const c of caverns) {
    const dx = x + 0.5 - c.x, dz = z + 0.5 - c.z, d = Math.hypot(dx, dz);
    if (d > c.r * 1.2) continue;
    const R = radiusAt(c, Math.atan2(dz, dx));
    if (d < R && y > c.floor && y <= c.floor + domeAt(c, d, R)) return true;
  }
  return false;
}
const inTube = (s, x, y, z) => !!s.tubes?.some(([x0, z0, x1, z1, f]) => x >= x0 && x <= x1 && z >= z0 && z <= z1 && y > f && y <= f + 5);      // (to its roof: a shaft or stair going up through it stays open)
// A point on a cavern's wall at angle th, `back` blocks in from it.
const rim = (c, th, back = 0) => { const R = radiusAt(c, th) - back; return [Math.floor(c.x + Math.cos(th) * R), Math.floor(c.z + Math.sin(th) * R)]; };
const dirOf = (ux, uz) => { let best = 0, bd = -9; for (let d = 0; d < 4; d++) { const v = DIRS[d][0] * ux + DIRS[d][1] * uz; if (v > bd) { bd = v; best = d; } } return best; };
const angDiff = (a, b) => { let d = Math.abs(((a - b) % TAU + TAU) % TAU); return d > Math.PI ? TAU - d : d; };

// ---------------------------------------------------------------- plans
const cache = new Map();
const deepCache = new Map();                             // planDeep's answers for regions (clashes)
onGenChange((seed) => { for (const m of [cache, deepCache]) for (const k of [...m.keys()]) if (k.startsWith(`${seed}:`)) m.delete(k); });
export const realmsOn = (G) => !!G && G.v >= 5 && G.realms > 0;
// Does the cell holding region (rx, rz) roll a realm? (sites.js: such regions get no buried city or mushroom
// caverns, so the realm has the deep ground to itself.)
const rolls = (seed, gx, gz, G) => hash2(seed + 941, gx, gz) < Math.min(0.95, 0.42 * G.realms);
export const realmRegion = (seed, rx, rz, G) => realmsOn(G) && rolls(seed, Math.floor(rx / 3), Math.floor(rz / 3), G);

// The realm of cell (gx, gz), or null.
export function realmAt(seed, gx, gz, G) {
  const key = `${seed}:${gx},${gz}`;
  if (cache.has(key)) return cache.get(key);
  let s = null;
  if (realmsOn(G) && rolls(seed, gx, gz, G)) {
    for (let t = 0; t < 4 && !s; t++) s = planRealm(seed, gx, gz, G, t);
  }
  if (cache.size > 200) cache.clear();
  cache.set(key, s);
  return s;
}
// Plans made ahead in the world worker (world.js planAhead): the main thread takes the worker's copy of a
// cell's plan (the same plan: it's pure from the seed) instead of spending ~30 ms making it mid-game.
export const realmPlanned = (seed, gx, gz) => cache.has(`${seed}:${gx},${gz}`);
export function putRealmPlan(seed, gx, gz, s) {
  const key = `${seed}:${gx},${gz}`;
  if (cache.has(key)) return;
  if (cache.size > 200) cache.clear();
  cache.set(key, s);
}
// A cell's plan if this thread has it (null: no realm there), else undefined (world.genJob, like dungeons')
export const knownRealm = (seed, gx, gz) => cache.get(`${seed}:${gx},${gz}`);
// The cells realmsNear(x, z, rad) looks at
export function realmCellsNear(x, z, rad = 200) {
  const g = Math.ceil((rad + HEART_OFF) / CELL), gx = Math.floor(x / CELL), gz = Math.floor(z / CELL), out = [];
  for (let dz = -g; dz <= g; dz++) for (let dx = -g; dx <= g; dx++) {
    if (near(x, gx + dx, rad + HEART_OFF) && near(z, gz + dz, rad + HEART_OFF)) out.push([gx + dx, gz + dz]);
  }
  return out;
}
// Is a cell's middle within d of v (along one axis)?
const near = (v, g, d) => Math.abs((g + 0.5) * CELL - v) <= d;
// Realms whose ground reaches chunk (cx, cz).
export function realmsTouching(seed, cx, cz, G) {
  if (!realmsOn(G)) return [];
  const x = cx * CHUNK + 8, z = cz * CHUNK + 8, gx = Math.floor(x / CELL), gz = Math.floor(z / CELL), out = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    if (!near(x, gx + dx, REACH + 8) || !near(z, gz + dz, REACH + 8)) continue;    // too far to reach this chunk
    const s = realmAt(seed, gx + dx, gz + dz, G);
    if (s && cx * CHUNK + 15 >= s.x0 && cx * CHUNK <= s.x1 && cz * CHUNK + 15 >= s.z0 && cz * CHUNK <= s.z1) out.push(s);
  }
  return out;
}
// Realms near block (x, z), within rad blocks of their heart (the places list, villagers, stories).
export function realmsNear(seed, x, z, G, rad = 200) {
  if (!realmsOn(G)) return [];
  const g = Math.ceil((rad + HEART_OFF) / CELL), gx = Math.floor(x / CELL), gz = Math.floor(z / CELL), out = [];
  for (let dz = -g; dz <= g; dz++) for (let dx = -g; dx <= g; dx++) {
    if (!near(x, gx + dx, rad + HEART_OFF) || !near(z, gz + dz, rad + HEART_OFF)) continue;   // its heart can't be that near
    const s = realmAt(seed, gx + dx, gz + dz, G);
    if (s && Math.hypot(s.x - x, s.z - z) <= rad) out.push(s);
  }
  return out;
}
// Is (x, y, z) in one of a realm's caverns or tunnels? (siteChestKind, villagers)
export const inRealm = (s, x, y, z) => x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1 && y >= s.floor - 3 && y <= s.floor + 40;

function pickKind(seed, gx, gz, G) {
  const w = REALM_KINDS.map((k) => [k, G.realmKinds?.[k] ?? 1]).filter(([, v]) => v > 0);
  const sum = w.reduce((a, [, v]) => a + v, 0);
  if (!sum) return null;
  let t = roll(seed, 943, gx, gz) * sum;
  for (const [k, v] of w) if ((t -= v) < 0) return k;
  return w[0][0];
}
// The era a realm's folk follow (null: the deep folk's own look).
function folkOf(seed, gx, gz, G) {
  const f = G.realmFolk || 'deep';
  if (ERA[f]) return f;
  const r = roll(seed, 947, gx, gz);
  if (f === 'eras' || (f === 'mixed' && r < 0.5)) {
    const list = erasOf(G).filter(([k]) => ERA[k]), sum = list.reduce((a, [, v]) => a + v, 0);
    let t = roll(seed, 948, gx, gz) * sum;
    for (const [k, v] of list) if ((t -= v) < 0) return k;
    return list[0]?.[0] || null;
  }
  return null;
}
// The lowest ground over a disc (the cavern's roof must stay well under it).
function lowestOver(seed, x, z, r) {
  let lo = 999;
  for (const f of [0, 0.5, 1]) for (let a = 0; a < (f ? 12 : 1); a++) {
    const c = col(seed, Math.round(x + Math.cos(a * 0.5236) * r * f), Math.round(z + Math.sin(a * 0.5236) * r * f));
    lo = Math.min(lo, c.h);
  }
  return lo;
}
// Big places under ground (a buried city, mushroom caverns) or Emberhold in the way: no realm there. (A mine's
// tunnels may open into a cavern's wall.)
// (Regions in a cell that rolls a realm have no deep places: sites.js bigSiteBase. Only the others are planned.)
const overlaps = (b, x, z, r) => {
  if (!b) return false;
  const bx0 = b.x0 ?? b.x - (b.r || 40), bx1 = b.x1 ?? b.x + (b.r || 40), bz0 = b.z0 ?? b.z - (b.r || 40), bz1 = b.z1 ?? b.z + (b.r || 40);
  return x + r + 8 >= bx0 && x - r - 8 <= bx1 && z + r + 8 >= bz0 && z - r - 8 <= bz1;
};
function clashes(seed, x, z, r, G) {
  if (emberholdNear(seed, x, z, r + 100)) return true;
  const span = REGION * CHUNK;
  for (let rz = Math.floor((z - r - 90) / span); rz <= Math.floor((z + r + 90) / span); rz++) for (let rx = Math.floor((x - r - 90) / span); rx <= Math.floor((x + r + 90) / span); rx++) {
    if (rolls(seed, Math.floor(rx / 3), Math.floor(rz / 3), G)) continue;
    // a deep place there would be planDeep's: if that one isn't in the way, none is (and the region's other
    // places, which cost more to plan, needn't be); if it is, it's there only if nothing else took the region
    const dk = `${seed}:${rx},${rz}`;
    if (!deepCache.has(dk)) { if (deepCache.size > 400) deepCache.clear(); deepCache.set(dk, planDeep(seed, rx, rz, REGION)); }
    if (!overlaps(deepCache.get(dk), x, z, r)) continue;
    const b = bigSite(seed, rx, rz);
    if (b?.deep && overlaps(b, x, z, r)) return true;
  }
  return false;
}

function planRealm(seed, gx, gz, G, t) {
  const kind = pickKind(seed, gx, gz, G);
  if (!kind) return null;
  const K = REALMS[kind], ruined = !!K.ruined;
  const r = rng((seed ^ Math.imul(gx, 7741) ^ Math.imul(gz, 5413) ^ (t * 977) ^ 0x7ea1) | 0);
  const size = G.realmSize ?? 1, depth = G.realmDepth ?? 1;
  const R0 = Math.round((20 + 11 * size) * (0.9 + 0.2 * r()));
  // where in the cell: of a few spots, the one under the highest ground (the tallest cavern fits there)
  let x = 0, z = 0, best = -1;
  for (let i = 0; i < 4; i++) {
    const px = Math.floor((gx + 0.5) * CELL + (r() - 0.5) * 140), pz = Math.floor((gz + 0.5) * CELL + (r() - 0.5) * 140);
    if (clashes(seed, px, pz, R0 + 60, G)) continue;
    const lo = lowestOver(seed, px, pz, R0 + 3);
    if (lo > best) { best = lo; x = px; z = pz; }
  }
  if (best < 0) return null;
  // the floor as deep as the recipe asks: at 1 (as designed) and deeper, as deep and tall as the ground over it
  // allows (6 of rock over the roof at least), from y 10 (2: from 6, down by the lava); shallower, nearer the
  // ground above it (0.5: from y 28), with a lower roof
  const low = best;
  const want = Math.round(20 + 10 * size), floorMin = Math.max(6, Math.round(10 - 4 * Math.max(0, depth - 1)));
  const target = depth >= 1 ? floorMin : Math.round(10 + (1 - depth) * 36);
  const floor = Math.max(floorMin, Math.min(target, low - 22));
  const room = low - 6 - floor;
  if (room < 16) return null;
  const h = Math.min(room, want);
  const wall = Math.min(h - 2, Math.max(11, h - 7));
  const levels = Math.min(3, 1 + Math.floor((wall - 5) / 6));
  const heart = { x: x + 0.5, z: z + 0.5, r: R0, a: r() * TAU, b: r() * TAU, floor, h, wall, levels, role: 'heart', gaps: [], floorId: kind === 'mushroom' ? B.sporeloam : ruined ? B.gravel : B.stone };
  const folk = folkOf(seed, gx, gz, G);
  const E = folk ? eraOf(folk) : null;
  const P = E ? paletteFor(E, 0) : null;
  const look = {
    wall: P?.wall || mat('cavebrick'), trim: P?.post || mat('basalt'), floor: P?.floor || mat('cavebrick'),
    light: mat('lantern'), pave: mat('cavebrick'), lining: mat('cavebrick'),
  };
  const names = E?.names || { a: NA, b: NB };
  const name = names.a[Math.floor(roll(seed, 953, gx, gz) * names.a.length)] + names.b[Math.floor(roll(seed, 954, gx, gz) * names.b.length)];
  const s = {
    kind: 'realm', variant: kind, key: `realm:${gx},${gz}`, name, kindName: K.name, gx, gz, x: Math.floor(heart.x), z: Math.floor(heart.z), y: floor + 1, floor, r: R0,
    deep: true, era: folk || undefined, folk: folk || 'deep', people: E?.names?.people || DEEP_PEOPLE, hidden: false,
    caverns: [heart], houses: [], boats: [], parts: [], spots: [], chests: [], ops: new Ops(), look,
  };
  // side caverns, each out along a way of its own (the four ways round, shuffled)
  const ways = [0, 1, 2, 3].sort(() => r() - 0.5);
  const nSides = Math.min(K.sides.length, size >= 0.9 ? 3 : 2);
  const exits = [];
  for (let i = 0; i < nSides; i++) {
    const e = ways[i], [ex, ez] = DIRS[e];
    const Rs = Math.round(11 + 4 * size + r() * 3);
    const D = Math.round(R0 * 1.16 + Rs * 1.16 + 8 + r() * 8), lat = Math.round((r() - 0.5) * Rs * 0.8);
    const sx = Math.floor(heart.x) + ex * D - ez * lat, sz = Math.floor(heart.z) + ez * D + ex * lat;
    const lowS = lowestOver(seed, sx, sz, Rs + 3), hs = Math.min(lowS - 8 - floor, Math.round(13 + 3 * size));
    if (hs < 10) continue;
    const c = { x: sx + 0.5, z: sz + 0.5, r: Rs, a: r() * TAU, b: r() * TAU, floor, h: hs, wall: Math.max(8, hs - 4), levels: 1, role: K.sides[i], gaps: [], exit: e, floorId: K.sides[i] === 'farm' || kind === 'mushroom' ? B.sporeloam : heart.floorId };
    if (clashes(seed, sx, sz, Rs + 4, G)) continue;
    s.caverns.push(c);
    exits.push(e);
  }
  if (s.caverns.length < 2) return null;
  const O = s.ops;
  s.segs = [];
  // tunnels from the heart's middle to each side cavern: out along its way, then across
  for (const c of s.caverns.slice(1)) {
    const [ex] = DIRS[c.exit], hx = Math.floor(heart.x), hz = Math.floor(heart.z), cx = Math.floor(c.x), cz = Math.floor(c.z);
    const corner = ex ? [cx, hz] : [hx, cz];
    tunnel(s, [hx, hz], corner, floor, ruined, r);
    tunnel(s, corner, [cx, cz], floor, ruined, r);
  }
  // where things stand round the heart (angles kept clear for each other): [angle, half width, level or -1]
  const keep = [];
  const exitAng = (e) => Math.atan2(DIRS[e][1], DIRS[e][0]);
  // stairs on the free ways, 0 -> 1 and 1 -> 2; ladders between them
  const free = [0, 1, 2, 3].filter((e) => !exits.includes(e));
  for (let k = 0; k < Math.min(levels - 1, free.length); k++) { stair(s, heart, free[k], k); keep.push([exitAng(free[k]), 9 / R0, -1]); }
  if (levels >= 2) for (const th of [heart.a, heart.a + Math.PI].map((a) => Math.PI / 4 + Math.round((a - Math.PI / 4) / (Math.PI / 2)) * (Math.PI / 2))) {
    if (keep.some(([a, w]) => angDiff(a, th) < w + 4 / R0)) continue;
    ladder(s, heart, th, levels - 1); keep.push([th, 5 / R0, -1]);
  }
  // the ways in (unless hidden) and the mine-cart line
  s.hidden = roll(seed, 951, gx, gz) < (G.realmHidden ?? 0.25);
  if (!s.hidden) wayIn(seed, s, K.way, r);
  if (K.rails && !s.hidden) railLine(seed, s, r);
  // rope bridges across, at the top levels
  if (levels >= 2) bridge(s, heart, levels - 1, 'x', 12 * (r() < 0.5 ? 1 : -1), ruined, r);
  if (levels >= 3) bridge(s, heart, 1, 'z', 12 * (r() < 0.5 ? 1 : -1), ruined, r);
  // the heart and its square, the side caverns' work
  heartOf(s, heart, K.heart, ruined, r);
  for (const c of s.caverns.slice(1)) sideOf(s, c, kind, ruined, r);
  // homes in the walls (clear of where tunnels come in), ledge lights and posts
  for (const c of s.caverns) {
    const kc = c === heart ? keep : [];
    for (const [ax, az, bx, bz] of s.segs) {
      const n = Math.max(Math.abs(bx - ax), Math.abs(bz - az));
      let was = null;
      for (let i = 0; i <= n; i++) {
        const x = Math.round(ax + (bx - ax) * i / n), z = Math.round(az + (bz - az) * i / n), inn = insideCol(c, x, z);
        if (was !== null && inn !== was) kc.push([Math.atan2(z + 0.5 - c.z, x + 0.5 - c.x), 6 / c.r, 0]);
        was = inn;
      }
    }
    homes(s, c, kc, K, ruined, r);
  }
  ledgeLights(s, heart, keep, ruined, r);
  // its extent
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const c of s.caverns) { const R = c.r * 1.2 + 3; x0 = Math.min(x0, c.x - R); z0 = Math.min(z0, c.z - R); x1 = Math.max(x1, c.x + R); z1 = Math.max(z1, c.z + R); }
  const a = O.a;
  for (let i = 0; i < a.length; i += 9) { x0 = Math.min(x0, a[i + 1]); z0 = Math.min(z0, a[i + 3]); x1 = Math.max(x1, a[i + 4]); z1 = Math.max(z1, a[i + 6]); }
  Object.assign(s, { x0: Math.floor(x0), z0: Math.floor(z0), x1: Math.ceil(x1), z1: Math.ceil(z1) });
  // never past REACH of its cell's middle, so a chunk need only ask the cells that near it
  const mx = (gx + 0.5) * CELL, mz = (gz + 0.5) * CELL;
  if (Math.max(mx - s.x0, s.x1 - mx, mz - s.z0, s.z1 - mz) > REACH) return null;
  s.spots = [{ kind: 'realmheart', name: `the heart of ${name}`, x: s.x, y: floor + 1, z: s.z, r: 12, deep: true }];
  if (s.gate) s.spots.push({ kind: 'realmgate', name: `the way down to ${name}`, x: s.gate[0], y: s.gate[1], z: s.gate[2], r: 6 });
  index(s);
  return s;
}

// ---------------------------------------------------------------- tunnels
// A straight tunnel along x or z at the floor, 3 wide and 4 high, paved, torches on its walls every 6 blocks
// (where its walls are rock, not a cavern).
function tunnel(s, a, b, floor, ruined, r) {
  const O = s.ops, [ax, az] = a, [bx, bz] = b;
  if (ax === bx && az === bz) return;
  s.segs.push([ax, az, bx, bz]);
  const alongX = az === bz;
  const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), z0 = Math.min(az, bz), z1 = Math.max(az, bz);
  const bx0 = alongX ? x0 : x0 - 1, bx1 = alongX ? x1 : x1 + 1, bz0 = alongX ? z0 - 1 : z0, bz1 = alongX ? z1 + 1 : z1;
  O.box(SEAL, bx0 - 1, floor - 1, bz0 - 1, bx1 + 1, floor + 5, bz1 + 1);
  (s.tubes ||= []).push([bx0, bz0, bx1, bz1, floor]);
  O.box(SHELL, bx0 - 1, floor + 1, bz0 - 1, bx1 + 1, floor + 5, bz1 + 1, B.stone);
  O.box(SOLID, bx0, floor - 2, bz0, bx1, floor - 1, bz1, B.stone);
  O.box(FILL, bx0, floor, bz0, bx1, floor, bz1, ruined ? B.gravel : s.look.pave[0], ruined ? 0 : s.look.pave[1]);
  O.box(FILL, bx0, floor + 1, bz0, bx1, floor + 4, bz1, 0);
  const n = alongX ? x1 - x0 : z1 - z0;
  for (let i = 3; i < n; i += 6) for (const side of [-2, 2]) {
    const x = alongX ? x0 + i : ax + side, z = alongX ? az + side : z0 + i;
    if (insideAt(s.caverns, x, floor + 3, z) || insideAt(s.caverns, alongX ? x : x - Math.sign(side), floor + 3, alongX ? z - Math.sign(side) : z)) continue;
    // beams across, and a torch on the wall (the wall made sure of)
    if (i % 12 === 3) { for (let y = floor + 1; y <= floor + 4; y++) O.set(x, y, z, B.darklog); }
    if (ruined) continue;
    const tx = alongX ? x : x - Math.sign(side), tz = alongX ? z - Math.sign(side) : z;
    O.set(x, floor + 3, z, s.look.lining[0], s.look.lining[1]);
    O.set(tx, floor + 3, tz, B.torch, dirOf(x - tx, z - tz) + 1);
  }
}

// ---------------------------------------------------------------- stairs, ladders, bridges
// A stair from level k to k + 1 just inside the railing on way e, running across it: half a block a step
// (slab, block, slab ...), a solid flight from the floor. The railing is left open where it lands.
function stair(s, c, e, k) {
  const O = s.ops, [ux, uz] = DIRS[e], [lx, lz] = DIRS[(e + 1) & 3];
  const cx = Math.floor(c.x), cz = Math.floor(c.z), base = c.floor + 6 * k;
  const cells = [];
  for (let i = 0; i < 12; i++) {
    const t = i - 6;
    let best = null;
    for (let d = 0; d < c.r * 1.3; d++) {
      const x = cx + ux * d + lx * t, z = cz + uz * d + lz * t;
      const dd = Math.hypot(x + 0.5 - c.x, z + 0.5 - c.z), R = radiusAt(c, Math.atan2(z + 0.5 - c.z, x + 0.5 - c.x));
      if (dd < R - 5.5) best = [x, z]; else break;
    }
    if (!best) return;
    cells.push(best);
  }
  cells.forEach(([x, z], i) => {
    const T = base + 1 + 0.5 * (i + 1);
    const full = Math.floor(T) - 1;
    O.box(FILL, x, c.floor + 1, z, x, full, z, s.look.lining[0], s.look.lining[1]);
    if (T % 1) O.set(x, Math.floor(T), z, B.stoneslab, 0);
    O.box(FILL, x, Math.ceil(T), z, x, Math.ceil(T) + 3, z, 0);
  });
  const end = cells[11], start = cells[0];
  c.gaps.push([end[0] - 2, end[1] - 2, end[0] + 2, end[1] + 2, k + 1]);
  if (k >= 1) c.gaps.push([start[0] - 2, start[1] - 2, start[0] + 2, start[1] + 2, k]);
}
// A ladder up the wall at angle th from the floor to level top, on a column of bricks.
function ladder(s, c, th, top) {
  const O = s.ops, d = dirOf(Math.cos(th), Math.sin(th)), [dx, dz] = DIRS[d];
  let [x, z] = rim(c, th, 0.5);
  for (let i = 0; i < 6 && !insideCol(c, x, z); i++) { x -= dx; z -= dz; }
  const y1 = c.floor + 6 * top;
  O.box(FILL, x + dx, c.floor + 1, z + dz, x + dx, y1 + 1, z + dz, s.look.lining[0], s.look.lining[1]);
  O.box(FILL, x, c.floor + 1, z, x, y1, z, B.ladder, d);
  O.box(FILL, x, y1 + 1, z, x, y1 + 3, z, 0);
}
// A rope bridge across the cavern at level k, along axis ax, off the middle by off: plank slabs two wide,
// rope (fence) rails each side, a lantern on the rail at the middle. A ruined one's middle has fallen.
function bridge(s, c, k, ax, off, ruined, r) {
  const O = s.ops, y = c.floor + 6 * k, cx = Math.floor(c.x), cz = Math.floor(c.z);
  const at = (t, w) => (ax === 'x' ? [cx + t, cz + off + w] : [cx + off + w, cz + t]);
  const open = (t) => [0, 1].some((w) => { const [x, z] = at(t, w); const d = Math.hypot(x + 0.5 - c.x, z + 0.5 - c.z); return d < radiusAt(c, Math.atan2(z + 0.5 - c.z, x + 0.5 - c.x)) - 4; });
  let t0 = 0, t1 = 0;
  while (open(t0 - 1) && t0 > -c.r * 1.3) t0--;
  while (open(t1 + 1) && t1 < c.r * 1.3) t1++;
  if (t1 - t0 < 8) return;
  // (a ruined one's middle has fallen: only a stub stays at each end, held by its ledge)
  const len = t1 - t0, sa = 2 + Math.floor(hash2(c.floor + 77, k, 1) * len * 0.3), sb = 2 + Math.floor(hash2(c.floor + 77, k, 2) * len * 0.3);
  for (let t = t0; t <= t1; t++) {
    const broken = ruined && t > t0 + sa && t < t1 - sb;
    // planks the width of the bridge and its railings, the railings standing on its edges
    for (const w of [-1, 0, 1, 2]) { const [x, z] = at(t, w); O.box(FILL, x, y + 1, z, x, y + 3, z, 0); if (!broken) O.set(x, y, z, B.ropeplank, 1); }
    if (broken) continue;
    for (const w of [-1, 2]) { const [x, z] = at(t, w); O.set(x, y + 1, z, B.fence, ax === 'x' ? 10 : 5); }
  }
  if (!ruined) { const [x, z] = at((t0 + t1) >> 1, -1); O.set(x, y + 2, z, B.lantern); const [x2, z2] = at((t0 + t1) >> 1, 2); O.set(x2, y + 2, z2, B.lantern); }
  for (const t of [t0, t1]) { const [xa, za] = at(t, -1), [xb, zb] = at(t, 2); c.gaps.push([Math.min(xa, xb) - 2, Math.min(za, zb) - 2, Math.max(xa, xb) + 2, Math.max(za, zb) + 2, k]); }
}

// ---------------------------------------------------------------- the heart
function lampPost(O, x, y, z, look) { O.set(x, y + 1, z, B.fence); O.set(x, y + 2, z, B.fence); O.m(x, y + 3, z, look.light); }
function heartOf(s, c, what, ruined, r) {
  const O = s.ops, cx = Math.floor(c.x), cz = Math.floor(c.z), f = c.floor;
  // the square: paved, a ring of lamp posts
  const sq = 9;
  for (let dz = -sq; dz <= sq; dz++) for (let dx = -sq; dx <= sq; dx++) {
    const d = Math.hypot(dx, dz);
    if (d > sq + 0.5) continue;
    const x = cx + dx, z = cz + dz;
    if (ruined) { if (hash2(f + 5, x, z) < 0.5) O.set(x, f, z, hash2(f + 6, x, z) < 0.5 ? B.mossrubble : B.cavebrick); continue; }
    O.set(x, f, z, d > sq - 1 ? s.look.trim[0] : what === 'grove' ? B.sporeloam : s.look.pave[0], d > sq - 1 ? s.look.trim[1] : what === 'grove' ? 0 : s.look.pave[1]);
  }
  if (!ruined) for (let a = 0; a < 8; a++) { const th = a * TAU / 8 + Math.PI / 8; lampPost(O, cx + Math.round(Math.cos(th) * (sq + 1.5)), f, cz + Math.round(Math.sin(th) * (sq + 1.5)), s.look); }
  if (what === 'crystal' || what === 'ruin') {
    // a great crystal (a ruined city's broken and dim): a tall core, lesser spires leaning out
    const H = Math.min(c.wall + 2, ruined ? 7 : 15), id = ruined ? B.crystal : B.heartcrystal;
    const spire = (bx, bz, hh, rr, lean, la) => {
      for (let y = 0; y < hh; y++) {
        const rad = rr * Math.pow(1 - y / hh, 0.7) + 0.35, ox = bx + Math.cos(la) * lean * y, oz = bz + Math.sin(la) * lean * y;
        for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) if (Math.hypot(dx, dz) <= rad) O.set(Math.round(ox + dx), f + 1 + y, Math.round(oz + dz), id);
        if (y) O.set(Math.round(ox - Math.cos(la) * lean), f + 1 + y, Math.round(oz - Math.sin(la) * lean), id);     // (over the layer below: a thin top never comes apart)
      }
    };
    spire(cx, cz, H, 2.2, 0, 0);
    for (let i = 0; i < 5; i++) { const a = i * TAU / 5 + r() * 0.6; spire(cx + Math.cos(a) * 3, cz + Math.sin(a) * 3, Math.round(H * (0.35 + r() * 0.25)), 1.1, 0.25, a); }
    if (ruined) for (let i = 0; i < 14; i++) { const a = r() * TAU, d = 4 + r() * 5; O.set(cx + Math.round(Math.cos(a) * d), f + 1, cz + Math.round(Math.sin(a) * d), r() < 0.5 ? B.crystal : B.rubble); }
  } else if (what === 'forge') {
    // a pool of lava in a brick rim, forges round it, a hood on four pillars
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      const x = cx + dx, z = cz + dz, edge = Math.abs(dx) === 3 || Math.abs(dz) === 3;
      O.set(x, f - 1, z, B.cavebrick);
      if (edge) { O.set(x, f, z, B.cavebrick); O.set(x, f + 1, z, B.cavebrick); } else O.set(x, f, z, B.lava);
    }
    for (const [dx, dz] of [[-5, -5], [5, -5], [-5, 5], [5, 5]]) { O.box(FILL, cx + dx, f + 1, cz + dz, cx + dx, f + 7, cz + dz, B.cavebrick); }
    for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) if (Math.max(Math.abs(dx), Math.abs(dz)) >= 3) O.set(cx + dx, f + 8, cz + dz, B.cavebrick);
    for (const [dx, dz] of [[0, -5], [5, 0], [0, 5], [-5, 0]]) { O.set(cx + dx, f + 1, cz + dz, B.forge); O.set(cx + dx + (dz ? 1 : 0), f + 1, cz + dz + (dx ? 1 : 0), B.chest); s.chests.push([cx + dx + (dz ? 1 : 0), f + 1, cz + dz + (dx ? 1 : 0)]); }
  } else if (what === 'grove') {
    // giant toadstools, glowing caps under them, glowcaps in the moss
    const spots = [[0, 0, 9, 4], [-6, 3, 6, 3], [5, -5, 7, 3], [4, 5, 5, 2], [-5, -5, 5, 2]];
    for (const [dx, dz, hh, cr] of spots) {
      const x = cx + dx, z = cz + dz;
      O.box(FILL, x, f + 1, z, x, f + hh, z, B.mushstem);
      if (hh >= 8) O.box(FILL, x - 1, f + 1, z, x + 1, f + 2, z, B.mushstem);
      for (let ez = -cr; ez <= cr; ez++) for (let ex = -cr; ex <= cr; ex++) {
        const d = Math.hypot(ex, ez);
        if (d > cr + 0.3) continue;
        O.set(x + ex, f + hh + 1 - (d > cr - 0.8 ? 1 : 0), z + ez, (ex + ez) % 3 === 0 && d < cr - 0.5 ? B.glowcap : B.mushcap);
      }
    }
    for (let i = 0; i < 10; i++) { const a = r() * TAU, d = 2 + r() * 6; O.set(cx + Math.round(Math.cos(a) * d), f + 1, cz + Math.round(Math.sin(a) * d), B.woodcap); }
  } else if (what === 'lake') {
    // a lake in the middle, docks out over it, boats tied up
    const lr = 7;
    for (let dz = -lr - 1; dz <= lr + 1; dz++) for (let dx = -lr - 1; dx <= lr + 1; dx++) {
      const d = Math.hypot(dx, dz), x = cx + dx, z = cz + dz;
      if (d > lr + 0.5) continue;
      const deep = d < lr - 2 ? 3 : d < lr - 0.5 ? 2 : 1;
      O.box(FILL, x, f - deep - 1, z, x, f - deep - 1, z, B.gravel);
      O.box(FILL, x, f - deep, z, x, f, z, B.water);
    }
    for (const e of [0, 2]) {
      const [dx, dz] = DIRS[e];
      for (let i = lr - 4; i <= lr + 1; i++) for (const w of [0, 1]) O.set(cx + dx * i + (dz ? 0 : w), f, cz + dz * i + (dx ? 0 : w), B.pineplanks);
      O.set(cx + dx * (lr + 1), f + 1, cz + dz * (lr + 1), B.barrel);
      s.boats.push([cx + dx * (lr - 5) + 0.5 + (dz ? 2.5 : 0), f + 0.2, cz + dz * (lr - 5) + 0.5 + (dx ? 2.5 : 0), 'boat']);
    }
  }
}

// ---------------------------------------------------------------- the side caverns
const ORES = [B.coalore, B.coalore, B.ironore, B.copperore, B.coalore, B.ironore];
function sideOf(s, c, kind, ruined, r) {
  const O = s.ops, cx = Math.floor(c.x), cz = Math.floor(c.z), f = c.floor, half = Math.floor(c.r * 0.55);
  if (c.role === 'farm') {
    // rows of glowroot on watered soil (a channel every fourth row), toadstool beds between
    for (let dz = -half; dz <= half; dz++) for (let dx = -half; dx <= half; dx++) {
      const x = cx + dx, z = cz + dz, row = ((dz % 4) + 4) % 4;
      if (row === 0) { O.set(x, f, z, B.water); O.set(x, f - 1, z, B.stone); continue; }
      if (ruined) { if (hash2(f + 9, x, z) < 0.4) O.set(x, f + 1, z, B.cobweb); continue; }
      if (kind === 'mushroom' && (dx + 50) % 6 === 0) { O.set(x, f, z, B.sporeloam); if (hash2(f + 3, x, z) < 0.5) O.set(x, f + 1, z, B.woodcap); continue; }
      O.set(x, f, z, B.farmland, 1);
      O.set(x, f + 1, z, B.glowroot0 + Math.floor(hash2(f + 4, x, z) * 4));
    }
    if (!ruined) for (const [dx, dz] of [[-half - 1, -half - 1], [half + 1, -half - 1], [-half - 1, half + 1], [half + 1, half + 1]]) lampPost(O, cx + dx, f, cz + dz, s.look);
  } else if (c.role === 'mine') {
    // ore showing in the walls, pit props, rails round, carts, a chest of the miners' things
    for (let i = 0; i < 40; i++) {
      const th = r() * TAU, y = f + 1 + Math.floor(r() * (c.wall - 1));
      if (ruined && r() < 0.5) { const [x, z] = rim(c, th, -1); O.box(REPL, x, y, z, x, y, z, B.cobweb); continue; }     // (in a hollow of the wall, so a wall holds it)
      const [x, z] = rim(c, th, -1);
      O.box(REPL, x, y, z, x, y, z, ORES[Math.floor(r() * ORES.length)]);      // (in the rock only: never hung in a cave beyond)
    }
    for (let a = 0; a < 6; a++) {
      const th = a * TAU / 6 + 0.3, [x, z] = rim(c, th, 3);
      O.box(FILL, x, f + 1, z, x, f + 4, z, B.darklog);
      const [x2, z2] = rim(c, th, 1.5);
      O.box(FILL, Math.min(x, x2), f + 5, Math.min(z, z2), Math.max(x, x2), f + 5, Math.max(z, z2), B.darklog);
      if (!ruined) O.set(x, f + 5, z, B.lantern);
    }
    // a loop of rails round the middle
    const lr = Math.max(3, half - 2);
    for (let t = -lr; t <= lr; t++) for (const [x, z, m] of [[cx + t, cz - lr, 10], [cx + t, cz + lr, 10], [cx - lr, cz + t, 5], [cx + lr, cz + t, 5]]) O.set(x, f + 1, z, B.rail, m);
    O.set(cx - lr, f + 1, cz - lr, B.rail, 6); O.set(cx + lr, f + 1, cz - lr, B.rail, 12); O.set(cx - lr, f + 1, cz + lr, B.rail, 3); O.set(cx + lr, f + 1, cz + lr, B.rail, 9);
    if (!ruined) s.boats.push([cx + 0.5, f + 1.1, cz - lr + 0.5, 'cart']);
    O.set(cx, f + 1, cz, B.chest); s.chests.push([cx, f + 1, cz, 'mine']);
    if (!ruined) lampPost(O, cx + 1, f, cz, s.look);
  } else if (c.role === 'market') {
    // stalls: a counter, posts, a cloth roof, a lantern and goods
    for (let i = 0; i < 6; i++) {
      const a = i * TAU / 6 + r() * 0.3, x = cx + Math.round(Math.cos(a) * half * 0.8), z = cz + Math.round(Math.sin(a) * half * 0.8);
      const wool = B.wool_white + [4, 2, 9, 11, 5, 10][i];
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) O.box(FILL, x + dx, f + 1, z + dz, x + dx, f + 3, z + dz, ruined ? B.darklog : B.fence);
      if (!ruined || r() < 0.4) O.box(FILL, x - 1, f + 4, z - 1, x + 1, f + 4, z + 1, ruined ? B.cobweb : wool);
      O.set(x, f + 1, z, B.plankslab, 1); O.set(x + 1, f + 1, z, ruined ? B.rubble : B.barrel);
      if (!ruined) O.set(x, f + 2, z, B.lantern);
      if (i % 2 === 0) { O.set(x - 1, f + 1, z, B.chest); s.chests.push([x - 1, f + 1, z]); }
    }
    if (!ruined) lampPost(O, cx, f, cz, s.look);
  }
  // lamps round the walls
  if (!ruined) for (let a = 0; a < 6; a++) { const th = a * TAU / 6, [x, z] = rim(c, th, 4); lampPost(O, x, f, z, s.look); }
}

// ---------------------------------------------------------------- homes in the walls
// Slots round each level, so many a level by the cavern's size: most are homes (a door, windows, torches by the
// door; a bed, a chest, a table, a lamp; the trade's things), some storerooms. Each home is a house for its
// villager (villagers.js), who keeps to the ledge in front of it, or the square below.
function homes(s, c, keep, K, ruined, r) {
  const O = s.ops, L = c.levels, n = Math.max(4, Math.floor(TAU * c.r / 11));
  for (let k = 0; k < L; k++) for (let j = 0; j < n; j++) {
    const th = c.a + (j + (k & 1 ? 0.5 : 0)) * TAU / n;
    if (keep.some(([a, w, lv]) => (lv < 0 || lv === k) && angDiff(a, th) < w + 4.5 / c.r)) continue;
    if (k >= 1 && c.gaps.some(([x0, z0, x1, z1, lv]) => { if (lv !== k) return false; const [x, z] = rim(c, th, 2); return x >= x0 - 3 && x <= x1 + 3 && z >= z0 - 3 && z <= z1 + 3; })) continue;
    home(s, c, th, k, j, K, ruined, r);
  }
}
function home(s, c, th, k, j, K, ruined, r) {
  const O = s.ops, y = c.floor + 6 * k;
  const door = dirOf(-Math.cos(th), -Math.sin(th)), [ax, az] = DIRS[(door + 2) & 3], [lx, lz] = DIRS[(door + 1) & 3];
  const [qx, qz] = rim(c, th, 0);
  // the facade: where the wall is furthest across the home's width (so no corner of it stands out over the
  // ledge in front: the walkway along the wall stays open), with a recess cut back to it where the wall is nearer
  let F = -99, Fmin = 99;
  for (let t = -3; t <= 3; t++) {
    let hit = false;
    for (let d = -10; d < 10; d++) {
      const x = qx + lx * t + ax * d, z = qz + lz * t + az * d;
      if (!insideCol(c, x, z)) { F = Math.max(F, d); Fmin = Math.min(Fmin, d); hit = true; break; }
    }
    if (!hit) return;
  }
  if (F - Fmin > 4) return;
  const at = (t, d) => [qx + lx * t + ax * (F + d), qz + lz * t + az * (F + d)];
  const fx = Math.min(at(-3, 0)[0], at(3, 6)[0]), fz = Math.min(at(-3, 0)[1], at(3, 6)[1]), gx = Math.max(at(-3, 0)[0], at(3, 6)[0]), gz = Math.max(at(-3, 0)[1], at(3, 6)[1]);
  // stay clear of the tunnels (homes on the floor beside an exit) and the heart's square
  O.box(SEAL, fx - 1, y - 1, fz - 1, gx + 1, y + 6, gz + 1);
  O.box(FILL, fx, y, fz, gx, y + 5, gz, s.look.lining[0], s.look.lining[1]);
  const [ix0, iz0] = at(-2, 1), [ix1, iz1] = at(2, 5);
  O.box(FILL, Math.min(ix0, ix1), y + 1, Math.min(iz0, iz1), Math.max(ix0, ix1), y + 4, Math.max(iz0, iz1), 0);
  O.box(FILL, Math.min(ix0, ix1), y, Math.min(iz0, iz1), Math.max(ix0, ix1), y, Math.max(iz0, iz1), s.look.floor[0], s.look.floor[1]);
  // the facade itself
  for (let t = -3; t <= 3; t++) for (let yy = y + 1; yy <= y + 4; yy++) { const [x, z] = at(t, 0); O.m(x, yy, z, Math.abs(t) === 3 || yy === y + 4 ? s.look.trim : s.look.wall); }
  // the recess in front, back to the facade where the wall came nearer
  for (let t = -3; t <= 3; t++) for (let d = Fmin - F; d < 0; d++) { const [x, z] = at(t, d); if (!insideCol(c, x, z)) { O.set(x, y, z, k ? B.cavebrick : c.floorId); O.box(FILL, x, y + 1, z, x, y + 4, z, 0); } }
  // the porch: a step of floor in front, cleared above (ledges have one already; this joins any gap)
  for (let t = -1; t <= 1; t++) for (const d of [-1, -2]) { const [x, z] = at(t, d); if (k >= 1) O.set(x, y, z, B.cavebrick); O.box(FILL, x, y + 1, z, x, y + 3, z, 0); }
  const [dx, dz] = at(0, 0);
  const prof = K.trades.length ? K.trades[(j * 3 + k * 5 + c.floor) % K.trades.length] : null;
  const store = !ruined && (j + k) % 5 === 4;
  if (ruined) {
    // long empty: the door gone, the windows broken, cobwebs, a chest left behind
    O.box(FILL, dx, y + 1, dz, dx, y + 2, dz, 0);
    for (const t of [-2, 2]) { const [x, z] = at(t, 0); if (r() < 0.6) O.set(x, y + 2, z, 0); }
    for (let i = 0; i < 3; i++) { const [x, z] = at(Math.floor(r() * 5) - 2, 1 + Math.floor(r() * 5)); O.set(x, y + (r() < 0.5 ? 1 : 4), z, B.cobweb); }
    for (let i = 0; i < 2; i++) { const [x, z] = at(Math.floor(r() * 7) - 3, Math.floor(r() * 7)); O.set(x, y + 4, z, 0); }
    if (r() < 0.6) { const [x, z] = at(-2, 5); O.set(x, y + 1, z, B.chest); s.chests.push([x, y + 1, z, 'realm_ruined']); }
    return;
  }
  O.set(dx, y + 1, dz, B.doorlo, door); O.set(dx, y + 2, dz, B.doorhi, door);
  (s.doors ||= []).push([dx, y + 1, dz]);
  for (const t of [-2, 2]) { const [x, z] = at(t, 0); O.set(x, y + 2, z, B.glass); }
  const tw = dirOf(ax, az) + 1;
  for (const t of [-1, 1]) { const [x, z] = at(t, -1); O.set(x, y + 3, z, B.torch, tw); }
  // inside: against the back wall and the sides
  const put = (t, d, m) => { const [x, z] = at(t, d); O.m(x, y + 1, z, m); return [x, z]; };
  if (store) {
    for (let t = -2; t <= 2; t++) put(t, 5, t & 1 ? mat('barrel') : mat('chest'));
    for (let t = -2; t <= 2; t += 2) { const [x, z] = at(t, 5); if (!(t & 1)) s.chests.push([x, y + 1, z]); }
    put(-2, 3, piece('crate')); put(2, 3, mat('barrel'));
    put(2, 1, piece('lamp'));
    return;
  }
  put(-2, 5, [BED0 + ((j * 7 + k) % 12), 0]);
  const [chx, chz] = put(2, 5, mat('chest')); s.chests.push([chx, y + 1, chz]);
  put(0, 5, piece('cupboard', door));
  put(-2, 2, piece('table')); put(-2, 3, piece('stool'));
  put(2, 2, piece('lamp'));
  const inside = prof && TRADES_INSIDE[prof];
  if (inside) { const [ix, iz] = put(2, 3, mat(inside)); if (inside === 'chest') s.chests.push([ix, y + 1, iz]); }
  if ((j + k) % 3 === 0) put(-2, 1, piece('potfern'));
  // its villager: the trade, home (the room), and where they spend the day (the porch, or the square below)
  const [px, pz] = at(0, -2), [hx0, hz0] = at(-1, 2), [hx1, hz1] = at(1, 4);
  if (prof) s.houses.push({ x0: Math.min(hx0, hx1), z0: Math.min(hz0, hz1), x1: Math.max(hx0, hx1), z1: Math.max(hz0, hz1), y, prof, door,
    sq: k === 0 ? [Math.floor(c.x), Math.floor(c.z)] : [px, pz], roam: k === 0 ? (c.role === 'heart' ? 12 : 7) : 4 });
}
// The trades' things inside their homes (a block key).
const TRADES_INSIDE = { miner: 'rail', smith: 'forge', armourer: 'forge', mushroomer: 'glowcap', jeweller: 'crystal', deeptrader: 'barrel', guard: 'chest', cook: 'pot', scholar: 'bookshelf', lampmaker: 'lantern', apothecary: 'pot', fisher: 'barrel' };

// Lanterns along the ledges by the wall, and posts down to the level below.
function ledgeLights(s, c, keep, ruined, r) {
  const O = s.ops, n = Math.max(6, Math.floor(TAU * c.r / 9));
  for (let k = 1; k < c.levels; k++) for (let j = 0; j < n; j++) {
    const th = c.a + (j + 0.25) * TAU / n;
    if (keep.some(([a, w, lv]) => (lv < 0 || lv === k) && angDiff(a, th) < w + 2 / c.r)) continue;
    const y = c.floor + 6 * k;
    // (never in a doorway or on its porch)
    if (!ruined) { const [x, z] = rim(c, th, 1.5); if (insideCol(c, x, z) && !(s.doors || []).some(([qx, qy, qz]) => qy === y + 1 && Math.abs(qx - x) <= 2 && Math.abs(qz - z) <= 2)) O.set(x, y + 1, z, B.lantern); }
    // a post under the railing, down to the ledge (or the floor) below
    const [px, pz] = rim(c, th, 4.6);
    if (railAt(c, k, px, pz) && (!ruined || r() < 0.5)) O.box(FILL, px, k === 1 ? c.floor + 1 : c.floor + 6 * (k - 1) + 2, pz, px, y - 1, pz, B.fence);
  }
}

// ---------------------------------------------------------------- the ledges, as shapes
const deckAt = (c, x, z) => { const dx = x + 0.5 - c.x, dz = z + 0.5 - c.z, d = Math.hypot(dx, dz), R = radiusAt(c, Math.atan2(dz, dx)); return d >= R - 4 && d < R; };
const gapAt = (c, k, x, z) => c.gaps.some(([x0, z0, x1, z1, lv]) => lv === k && x >= x0 && x <= x1 && z >= z0 && z <= z1);
function edgeAt(c, x, z) {
  const dx = x + 0.5 - c.x, dz = z + 0.5 - c.z, d = Math.hypot(dx, dz), R = radiusAt(c, Math.atan2(dz, dx));
  if (d >= R - 4 || d < R - 6.5) return false;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if ((a || b) && deckAt(c, x + a, z + b)) return true;
  return false;
}
const railAt = (c, k, x, z) => edgeAt(c, x, z) && !gapAt(c, k, x, z);

// ---------------------------------------------------------------- the ways in
// A spot on dry ground, clear of other places, near (x, z): its ground height, or null.
function dryAt(seed, x, z) {
  let hi = -1;
  for (const [a, b] of [[0, 0], [-3, -3], [3, -3], [-3, 3], [3, 3]]) {
    const c = col(seed, x + a, z + b);
    if (c.h < c.wl || c.h > HEIGHT - 20) return null;
    hi = Math.max(hi, c.h);
  }
  const lo = Math.min(...[[-3, -3], [3, -3], [-3, 3], [3, 3]].map(([a, b]) => col(seed, x + a, z + b).h));
  if (hi - lo > 6) return null;
  const span = REGION * CHUNK, b = bigSite(seed, Math.floor(x / span), Math.floor(z / span));
  if (b && !b.deep && b.x0 != null && x >= b.x0 - 6 && x <= b.x1 + 6 && z >= b.z0 - 6 && z <= b.z1 + 6) return null;
  // nor on a wonder (a sinkhole's pit under it) or a small place
  for (let cz = Math.floor((z - 6) / CHUNK); cz <= Math.floor((z + 6) / CHUNK); cz++) for (let cx = Math.floor((x - 6) / CHUNK); cx <= Math.floor((x + 6) / CHUNK); cx++) if (wonderAt(seed, cx, cz) || smallSite(seed, cx, cz)) return null;
  return hi;
}
// how near (x, z) comes to a tunnel already dug (they run along x or z)
const nearSeg = (s, x, z) => Math.min(Infinity, ...s.segs.map(([ax, az, bx, bz]) => Math.hypot(x - Math.max(Math.min(ax, bx), Math.min(Math.max(ax, bx), x)), z - Math.max(Math.min(az, bz), Math.min(Math.max(az, bz), z)))));
function wayIn(seed, s, way, r) {
  const sides = s.caverns.slice(1);
  const c = sides.find((q) => q.role === 'mine') || sides[0];
  // a mine shaft beside a village, if one is near enough; else just outside its cavern
  let spot = null;
  if (way === 'shaft') {
    const span = REGION * CHUNK, rx = Math.floor(c.x / span), rz = Math.floor(c.z / span);
    let best = null;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const v = bigSite(seed, rx + dx, rz + dz);
      if (v?.kind === 'village' && v.variant !== 'ruined' && v.x0 != null) { const d = Math.hypot(v.x - c.x, v.z - c.z); if (d < 150 && (!best || d < best.d)) best = { v, d }; }
    }
    if (best) {
      const { v } = best, d = best.d || 1, ux = (c.x - v.x) / d, uz = (c.z - v.z) / d, vr = Math.max(v.x1 - v.x0, v.z1 - v.z0) / 2;
      const x = Math.round(v.x + ux * (vr + 10)), z = Math.round(v.z + uz * (vr + 10)), h = dryAt(seed, x, z);
      if (h != null && h - s.floor > 12 && nearSeg(s, x, z) > 7) { spot = [x, z, h]; s.beside = v.key; s.foot = c; }
    }
  }
  if (way === 'gate') for (const q of [c, ...sides.filter((q) => q !== c), s.caverns[0]]) if (gate(seed, s, q, r)) return;
  // else just outside a side cavern, on dry level ground
  for (const q of [c, ...sides.filter((q) => q !== c)]) for (const far of [9, 18, 30]) for (const turn of [0, 1, 3, 2]) {
    if (spot) break;
    const [a, b] = DIRS[(q.exit + turn) & 3];
    const x = Math.floor(q.x) + a * (q.r + far), z = Math.floor(q.z) + b * (q.r + far);
    if (s.caverns.some((o) => Math.hypot(x - o.x, z - o.z) < o.r * 1.2 + 5) || nearSeg(s, x, z) < 8) continue;     // (its walls would cut a tunnel)
    const h = dryAt(seed, x, z);
    if (h != null && h - s.floor > 12) { spot = [x, z, h]; s.foot = q; }
  }
  if (!spot) return;
  const [x, z, h] = spot;
  const cx = Math.floor(s.foot.x), cz = Math.floor(s.foot.z);
  if (way === 'shaft') shaft(s, x, z, h);
  else spiral(s, x, z, h, s.variant === 'ruined', cx !== x ? (cx > x ? 1 : 3) : cz > z ? 2 : 0);
  s.gate = [x, h + 1, z];
  // its foot: a tunnel from the stairwell's edge to the cavern, along x then z
  const start = cx !== x ? [x + 2 * Math.sign(cx - x), z] : [x, z + 2 * Math.sign(cz - z)];
  tunnel(s, start, [cx, start[1]], s.floor, s.variant === 'ruined', r);
  tunnel(s, [cx, start[1]], [cx, cz], s.floor, s.variant === 'ruined', r);
}
// A shaft with a ladder down, lined with brick, and a headframe of logs over it.
function shaft(s, x, z, h) {
  const O = s.ops, f = s.floor;
  O.box(SEAL, x - 3, f, z - 3, x + 3, h, z + 3);
  O.box(FILL, x - 2, f + 1, z - 2, x + 2, h, z + 2, s.look.lining[0], s.look.lining[1]);
  O.box(FILL, x - 1, f + 1, z - 1, x + 1, h + 6, z + 1, 0);
  O.box(FILL, x - 2, h + 1, z - 2, x + 2, h + 6, z + 2, 0);
  O.box(FILL, x - 1, f + 1, z, x - 1, h, z, B.ladder, 3);
  for (const [a, b] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) O.box(FILL, x + a, h + 1, z + b, x + a, h + 5, z + b, B.darklog);
  O.box(FILL, x - 2, h + 5, z, x + 2, h + 5, z, B.darklog);
  for (const a of [-2, 2]) O.box(FILL, x + a, h + 5, z - 2, x + a, h + 5, z + 2, B.darklog);    // (the beam rests on the posts)
  O.set(x, h + 6, z, B.lantern);
  for (let t = -1; t <= 1; t++) { O.set(x + 2, h + 1, z + t, B.fence, t === -1 ? 4 : t === 1 ? 1 : 5); O.set(x + t, h + 1, z - 2, B.fence, 10); O.set(x + t, h + 1, z + 2, B.fence, 10); }
  // the foot: an opening from the shaft into its tunnel
  (s.tubes ||= []).push([x - 1, z - 1, x + 1, z + 1, f]);
  O.box(SOLID, x - 1, f - 2, z - 1, x + 1, f, z + 1, B.stone);          // (a floor under it, over any cave)
  O.box(FILL, x - 1, f + 1, z - 1, x + 1, f + 4, z + 1, 0);
  O.box(FILL, x - 1, f + 1, z, x - 1, f + 4, z, B.ladder, 3);
}
// A stairwell spiralling down round a pillar, in a ruin of old walls at the top.
const RING = [[0, 0], [1, 0], [2, 0], [3, 0], [3, 1], [3, 2], [3, 3], [2, 3], [1, 3], [0, 3], [0, 2], [0, 1]];
const CORE_DIR = [2, 2, 2, 3, 3, 3, 0, 0, 0, 1, 1, 1];        // from each ring cell, the way to the pillar (or the wall)
// The ring cell the stair ends on, beside the pillar, by the way the tunnel leaves (DIRS index): its last steps
// are on the far side
const SPIRAL_END = { 1: 1, 3: 7, 2: 4, 0: 10 };
function spiral(s, x, z, h, ruined, side) {
  const O = s.ops, f = s.floor, x0 = x - 2, z0 = z - 2;
  O.box(SEAL, x0 - 2, f, z0 - 2, x0 + 5, h, z0 + 5);
  O.box(FILL, x0 - 1, f + 1, z0 - 1, x0 + 4, h, z0 + 4, s.look.lining[0], s.look.lining[1]);
  O.box(FILL, x0 - 1, h + 1, z0 - 1, x0 + 4, h + 6, z0 + 4, 0);
  // down to a ladder on the pillar at the bottom, on the side away from the tunnel in (side: the way it leaves,
  // as DIRS), so the tunnel's mouth cuts none of the last steps
  const N = 2 * (h - f - 3), L = SPIRAL_END[side], o = ((L - (N - 1)) % 12 + 12) % 12;
  for (let i = 0; i < N; i++) {
    const [a, b] = RING[(i + o) % 12], X = x0 + a, Z = z0 + b;
    const T = h + 1 - 0.5 * (i + 1);
    if (T % 1) O.set(X, Math.floor(T), Z, B.stoneslab, 0);
    O.box(FILL, X, Math.ceil(T), Z, X, Math.min(h + 6, Math.ceil(T) + 3), Z, 0);
    if (!ruined && i % 8 === 4 && Math.ceil(T) + 2 < h) {
      // a torch on the outer wall, toward the outside of the ring (below the ground: the wall is there)
      const ow = (CORE_DIR[(i + o) % 12] + 2) & 3;
      O.set(X, Math.ceil(T) + 2, Z, B.torch, ow + 1);
    }
  }
  // the bottom: a room round the pillar, open to the tunnel, and the ladder up to the last step
  (s.tubes ||= []).push([x0, z0, x0 + 3, z0 + 3, f]);          // (a tunnel's shell never walls it off)
  O.box(SOLID, x0, f - 2, z0, x0 + 3, f, z0 + 3, B.stone);          // (a floor under it, over any cave)
  O.box(FILL, x0, f + 1, z0, x0 + 3, f + 3, z0 + 3, 0);
  O.box(FILL, x0 + 1, f + 1, z0 + 1, x0 + 2, h, z0 + 2, B.cavebrick);
  const [la, lb] = RING[L];
  O.box(FILL, x0 + la, f + 1, z0 + lb, x0 + la, f + 4, z0 + lb, B.ladder, CORE_DIR[L]);
  // the ruin round the top: broken walls, an arch
  for (let a = -3; a <= 6; a++) for (let b = -3; b <= 6; b++) {
    if (a > -3 && a < 6 && b > -3 && b < 6) continue;
    const hh = Math.floor(hash2(h * 31 + a, x0 + a, z0 + b) * 4);
    for (let y = 1; y <= hh; y++) O.set(x0 + a, h + y, z0 + b, (a + b + y) % 3 ? B.stonebrick : B.mossrubble);
    O.set(x0 + a, h, z0 + b, B.stonebrick);
    O.box(SOLID, x0 + a, h - 7, z0 + b, x0 + a, h - 1, z0 + b, B.stonebrick);      // (down to the ground, where it's lower)
  }
  O.box(FILL, x0 + 1, h + 1, z0 - 3, x0 + 2, h + 3, z0 - 3, 0);
  O.box(FILL, x0 + 1, h + 4, z0 - 3, x0 + 2, h + 4, z0 - 3, B.stonebrick);
  for (const a of [0, 3]) O.box(FILL, x0 + a, h + 1, z0 - 3, x0 + a, h + 4, z0 - 3, B.stonebrick);    // the arch's posts
  if (!ruined) { O.set(x0 - 3, h + 1, z0 - 3, B.campfire); }
}
// A gate cut into a hillside: a tunnel rising half a block a step from the cavern, out to daylight, with a
// carved gateway and lamps at its mouth.
function gate(seed, s, c, r) {
  const O = s.ops, f = s.floor;
  for (const turn of [0, 1, 3]) {
    const e = (c.exit + turn) & 3, [ux, uz] = DIRS[e], [lx, lz] = DIRS[(e + 1) & 3];
    const sx = Math.floor(c.x) + ux * Math.floor(c.r * 0.6), sz = Math.floor(c.z) + uz * Math.floor(c.r * 0.6);
    const cells = [];
    let ok = false;
    for (let i = 0; i < 160; i++) {
      const x = sx + ux * i, z = sz + uz * i, T = f + 1 + 0.5 * i;
      let wet = false, top = 0;
      for (const w of [-1, 0, 1]) { const q = col(seed, x + lx * w, z + lz * w); if (q.h < q.wl) wet = true; top = Math.max(top, q.h); }
      if (wet) break;
      cells.push([x, z, T]);
      if (T >= top + 1) { ok = true; break; }
    }
    if (!ok || cells.length < 20) continue;
    s.segs.push([sx, sz, cells.at(-1)[0], cells.at(-1)[1]]);
    O.box(SEAL, Math.min(sx, cells.at(-1)[0]) - 2, f, Math.min(sz, cells.at(-1)[1]) - 2, Math.max(sx, cells.at(-1)[0]) + 2, Math.ceil(cells.at(-1)[2]) + 5, Math.max(sz, cells.at(-1)[1]) + 2);
    // (its lamps stand on its steps, by one wall then the other: a bracket on the wall might hang in a cave it crosses)
    cells.forEach(([x, z, T], i) => {
      for (const w of [-1, 0, 1]) {
        const X = x + lx * w, Z = z + lz * w;
        O.box(SOLID, X, f - 1, Z, X, Math.floor(T) - 1, Z, B.stone);
        if (T % 1) O.set(X, Math.floor(T), Z, B.stoneslab, 0); else O.set(X, Math.floor(T) - 1, Z, s.look.pave[0], s.look.pave[1]);
        O.box(FILL, X, Math.ceil(T), Z, X, Math.ceil(T) + 3, Z, 0);
      }
      if (i % 8 === 4 && i < cells.length - 6) O.set(x + lx * (i % 16 === 4 ? 1 : -1), Math.ceil(T), z + lz * (i % 16 === 4 ? 1 : -1), B.lantern);
    });
    // the gateway at the mouth: a frame of brick and trim, lamps either side
    const [mx, mz, mT] = cells[Math.max(0, cells.length - 4)], my = Math.ceil(mT);
    for (let w = -2; w <= 2; w++) for (let y = my - 1; y <= my + 4; y++) {
      const X = mx + lx * w, Z = mz + lz * w;
      if (Math.abs(w) === 2 || y === my + 4) O.m(X, y, Z, Math.abs(w) === 2 && y < my + 4 ? s.look.trim : s.look.wall);
    }
    for (const w of [-3, 3]) { const X = mx + lx * w - ux, Z = mz + lz * w - uz; O.box(SOLID, X, my - 3, Z, X, my - 1, Z, B.stone); lampPost(O, X, my - 1, Z, s.look); }
    s.gate = [mx, my, mz];
    return true;
  }
  return false;
}
// The mine-cart line up to the surface from the mine (or the first side cavern): rails up a slope of one in
// one, steps beside them, a platform at the top with a cart waiting at the bottom.
function railLine(seed, s, r) {
  const O = s.ops, f = s.floor, c = s.caverns.find((q) => q.role === 'mine') || s.caverns[1];
  for (const turn of [1, 3, 0]) {
    const e = (c.exit + turn) & 3, [ux, uz] = DIRS[e], [lx, lz] = DIRS[(e + 1) & 3];
    const st = Math.max(3, Math.floor(c.r * 0.55) - 2) + 1, sx = Math.floor(c.x) + ux * st, sz = Math.floor(c.z) + uz * st;
    const cells = [];
    let ok = false;
    for (let i = 0; i < 120; i++) {
      const x = sx + ux * i, z = sz + uz * i, y = f + i;
      let wet = false, top = 0;
      for (const w of [-1, 0, 1]) { const q = col(seed, x + lx * w, z + lz * w); if (q.h < q.wl) wet = true; top = Math.max(top, q.h); }
      if (wet) break;
      cells.push([x, z, y]);
      if (y >= top) { ok = true; break; }
    }
    if (!ok || cells.length < 12) continue;
    const last = cells.at(-1);
    s.segs.push([sx, sz, last[0], last[1]]);
    O.box(SEAL, Math.min(sx, last[0]) - 2, f, Math.min(sz, last[1]) - 2, Math.max(sx, last[0]) + 2, last[2] + 6, Math.max(sz, last[1]) + 2);
    const along = ux ? 10 : 5;
    cells.forEach(([x, z, y]) => {
      for (const w of [-1, 0, 1]) {
        const X = x + lx * w, Z = z + lz * w;
        O.box(SOLID, X, f - 1, Z, X, y, Z, B.stone);
        if (w) O.set(X, y, Z, s.look.pave[0], s.look.pave[1]); else O.set(X, y, Z, B.darkplanks);
        O.box(FILL, X, y + 1, Z, X, y + 4, Z, 0);
      }
      O.set(x, y + 1, z, B.rail, along);
    });
    // the top: a platform, a buffer and a lamp
    const [tx, tz, ty] = last;
    for (let i = 1; i <= 3; i++) for (const w of [-1, 0, 1]) { const X = tx + ux * i + lx * w, Z = tz + uz * i + lz * w; O.box(SOLID, X, ty - 3, Z, X, ty, Z, B.stone); O.set(X, ty, Z, B.darkplanks); O.box(FILL, X, ty + 1, Z, X, ty + 4, Z, 0); }
    O.set(tx + ux, ty + 1, tz + uz, B.rail, along);
    O.set(tx + ux * 3, ty + 1, tz + uz * 3, B.fence);
    lampPost(O, tx + ux * 2 + lx * 2, ty, tz + uz * 2 + lz * 2, s.look);
    // the bottom: rails to the loop, a cart
    s.boats.push([sx + 0.5, f + 1.1, sz + 0.5, 'cart']);
    s.railTop = [tx + ux, ty + 1, tz + uz];
    return;
  }
}

// ---------------------------------------------------------------- building a chunk
// The ops by chunk (worked out once per realm).
function index(s) {
  const idx = new Map(), a = s.ops.a;
  for (let i = 0; i < a.length; i += 9) {
    for (let cx = Math.floor(a[i + 1] / CHUNK); cx <= Math.floor(a[i + 4] / CHUNK); cx++) for (let cz = Math.floor(a[i + 3] / CHUNK); cz <= Math.floor(a[i + 6] / CHUNK); cz++) {
      const k = cx * 65536 + cz; let l = idx.get(k);
      if (!l) idx.set(k, (l = []));
      l.push(i);
    }
  }
  Object.defineProperty(s, '_byChunk', { value: idx, enumerable: false });
  Object.defineProperty(s, 'ops', { value: s.ops, enumerable: false });
}

export function buildRealm(ctx, s) {
  const { blocks, meta, x0, z0, seed } = ctx;
  const ruined = s.variant === 'ruined';
  // the caverns, a column at a time
  const roofs = [], walls = [];
  for (const c of s.caverns) {
    const Rmax = c.r * 1.17 + 2;
    if (c.x + Rmax < x0 || c.x - Rmax > x0 + 15 || c.z + Rmax < z0 || c.z - Rmax > z0 + 15) continue;
    for (let lz = 0; lz < CHUNK; lz++) for (let lx = 0; lx < CHUNK; lx++) {
      const x = x0 + lx, z = z0 + lz, dx = x + 0.5 - c.x, dz = z + 0.5 - c.z, d = Math.hypot(dx, dz);
      if (d > Rmax) continue;
      const R = radiusAt(c, Math.atan2(dz, dx));
      if (d >= R + 2) continue;
      const top = c.floor + domeAt(c, Math.min(d, R - 0.01), R), ci = lx + lz * CHUNK;
      // the shell: water and lava kept out
      for (let y = c.floor - 3; y <= top + 2; y++) { const i = ci + y * LAYER, b = blocks[i]; if (b === B.water || b === B.lava) { blocks[i] = B.stone; meta[i] = 0; } }
      if (d >= R) continue;
      for (let y = Math.max(1, c.floor - 3); y < c.floor; y++) { const i = ci + y * LAYER; if (!OPAQUE[blocks[i]]) { blocks[i] = B.stone; meta[i] = 0; } }
      blocks[ci + c.floor * LAYER] = c.floorId; meta[ci + c.floor * LAYER] = 0;
      for (let y = c.floor + 1; y <= top; y++) { const i = ci + y * LAYER; blocks[i] = 0; meta[i] = 0; }
      // anything that stood on the rock carved away (a cave's stalagmites, an old mine's rails) goes with it
      { const i = ci + (top + 1) * LAYER; if (blocks[i] > 0 && (BLOCKS[blocks[i]].needsSupport || blocks[i] === B.crystalbud)) { blocks[i] = 0; meta[i] = 0; } }
      roofs.push(lx, lz, top + 1);
      if (d >= R - 1.5) walls.push(lx, lz, c.floor + 1, top);
      // the roof: glowing caps or crystals here and there in it (none in a ruin), cobwebs in a ruin
      const hh = hash2(seed + 961, x, z);
      if (hh < 0.012) {
        const i = ci + (top + 1) * LAYER;
        if (ruined) { if (OPAQUE[blocks[i]]) blocks[ci + top * LAYER] = B.cobweb; }
        else if (OPAQUE[blocks[i]]) blocks[i] = s.variant === 'crystal' ? B.crystal : s.variant === 'forge' ? B.magma : B.glowcap;
      }
      // the ledges round the wall, with railings on their open side
      for (let k = 1; k < c.levels; k++) {
        const y = c.floor + 6 * k;
        if (d >= R - 4) {
          if (!(ruined && hash2(seed + 962 + k, x, z) < 0.18)) { blocks[ci + y * LAYER] = B.cavebrick; meta[ci + y * LAYER] = 0; }
        } else if (d >= R - 6.5 && edgeAt(c, x, z)) {
          blocks[ci + y * LAYER] = B.cavebrick; meta[ci + y * LAYER] = 0;
          if (!gapAt(c, k, x, z) && !(ruined && hash2(seed + 963 + k, x, z) < 0.4)) {
            let m = 0;
            for (let dd = 0; dd < 4; dd++) if (railAt(c, k, x + DIRS[dd][0], z + DIRS[dd][1])) m |= 1 << dd;
            blocks[ci + (y + 1) * LAYER] = B.fence; meta[ci + (y + 1) * LAYER] = m;
          }
        }
      }
    }
  }
  // an old mine's ladder or torch in the rock beside the cavern, its wall carved away: the wall stays
  for (let n = 0; n < walls.length; n += 4) {
    const lx = walls[n], lz = walls[n + 1];
    for (let d = 0; d < 4; d++) {
      const nx = lx + DIRS[d][0], nz = lz + DIRS[d][1], back = (d + 2) & 3;
      if (nx < 0 || nz < 0 || nx >= CHUNK || nz >= CHUNK) continue;
      for (let y = walls[n + 2]; y <= walls[n + 3]; y++) {
        const j = IDX(nx, y, nz), b = blocks[j];
        if ((b === B.ladder && (meta[j] & 3) === back) || (b === B.torch && meta[j] === back + 1)) { blocks[IDX(lx, y, lz)] = B.stone; meta[IDX(lx, y, lz)] = 0; }
        else if (b > 0) loose.seeds.push(j);       // (a sliver of a cave's floor beside it, cut off: looked at below)
      }
    }
  }
  // everything else, in order
  const list = s._byChunk.get(ctx.cx * 65536 + ctx.cz) || [];
  const a = s.ops.a;
  for (const i of list) {
    const t = a[i], id = a[i + 7], m = a[i + 8];
    const ax = Math.max(a[i + 1], x0), bx = Math.min(a[i + 4], x0 + 15), az = Math.max(a[i + 3], z0), bz = Math.min(a[i + 6], z0 + 15);
    const ay = Math.max(1, a[i + 2]), by = Math.min(HEIGHT - 1, a[i + 5]);
    // (where to look for what's left joined to nothing, below: round what was dug out, and each block set alone)
    if (t === FILL && (id === 0 || (ax === bx && ay === by && az === bz))) {
      const S = loose.seeds;
      if (id) S.push(IDX(ax - x0, ay, az - z0));
      else for (let z = az - 1; z <= bz + 1; z++) for (let x = ax - 1; x <= bx + 1; x++) for (let y = ay - 1; y <= by + 1; y++) {
        if (x < x0 || x > x0 + 15 || z < z0 || z > z0 + 15 || y < 1 || y >= HEIGHT - 1) continue;
        if (x === ax - 1 || x === bx + 1 || z === az - 1 || z === bz + 1 || y === ay - 1 || y === by + 1) S.push(IDX(x - x0, y, z - z0));
      }
    }
    for (let z = az; z <= bz; z++) for (let x = ax; x <= bx; x++) for (let y = ay; y <= by; y++) {
      const k = IDX(x - x0, y, z - z0), b = blocks[k];
      if (t === SEAL) { if (b === B.water || b === B.lava) { blocks[k] = B.stone; meta[k] = 0; } continue; }
      if (t === REPL ? !OPAQUE[b] : t !== FILL && (OPAQUE[b] || (t === SHELL && (insideAt(s.caverns, x, y, z) || inTube(s, x, y, z))))) continue;
      blocks[k] = id; meta[k] = m;
      // an old ladder (a mine's shaft) built over: the rest of it below goes too, rather than end under a ceiling
      if (b === B.ladder && id !== B.ladder && OPAQUE[id]) for (let j = k - LAYER; j >= 0 && blocks[j] === B.ladder; j -= LAYER) { blocks[j] = 0; meta[j] = 0; }
      // a plant or crop on ground made into something else goes (a cave's grass over a tunnel's roof)
      const u = k + LAYER, up = y + 1 < HEIGHT ? blocks[u] : 0;
      if (up > 0 && ((BLOCKS[up].shape === 'cross' && !PLANT_GROUND.has(id)) || (BLOCKS[up].crop && id !== B.farmland))) { blocks[u] = 0; meta[u] = 0; }
    }
  }
  // a torch whose wall isn't there (a lamp's bracket in a cave the way up crossed) goes
  for (const i of list) {
    if (a[i] !== FILL || a[i + 7] !== B.torch || !a[i + 8] || a[i + 1] !== a[i + 4] || a[i + 3] !== a[i + 6] || a[i + 2] !== a[i + 5]) continue;
    const [dx, dz] = DIRS[a[i + 8] - 1], x = a[i + 1], y = a[i + 2], z = a[i + 3];
    if (x < x0 || x > x0 + 15 || z < z0 || z > z0 + 15 || x + dx < x0 || x + dx > x0 + 15 || z + dz < z0 || z + dz > z0 + 15) continue;
    const k = IDX(x - x0, y, z - z0);
    if (blocks[k] === B.torch && !OPAQUE[blocks[IDX(x + dx - x0, y, z + dz - z0)]]) { blocks[k] = 0; meta[k] = 0; }
  }
  // a ladder whose wall something dug out after it (a tunnel passing behind it) gets its wall back
  for (const i of list) {
    if (a[i] !== FILL || a[i + 7] !== B.ladder) continue;
    const [dx, dz] = DIRS[a[i + 8] & 3], x = a[i + 1] + dx, z = a[i + 3] + dz;
    if (a[i + 1] !== a[i + 4] || a[i + 3] !== a[i + 6] || x < x0 || x > x0 + 15 || z < z0 || z > z0 + 15) continue;
    for (let y = Math.max(1, a[i + 2]); y <= Math.min(HEIGHT - 2, a[i + 5]); y++) {
      const k = IDX(x - x0, y, z - z0);
      if (blocks[IDX(a[i + 1] - x0, y, a[i + 3] - z0)] === B.ladder && !OPAQUE[blocks[k]]) { blocks[k] = s.look.lining[0]; meta[k] = s.look.lining[1]; }
    }
  }
  dropLoose(blocks, meta, roofs, loose.seeds);
  loose.seeds.length = 0;
}

// What the realm left joined to nothing goes: where its roof broke into a cave or an old room above (a room's floor
// cut away under it, a cave's crystal buds or stalagmite on a sliver of its floor), a tree whose trunk a way in cut,
// a cobweb or a lamp's bracket set where no wall was. A piece of up to 80 blocks (18 neighbours) that never
// reaches the chunk's edge or anything bigger; looked for from the roof's first layer, round every space dug out
// and at every block set alone.
const loose = { seeds: [], state: null };
function dropLoose(blocks, meta, roofs, seeds) {
  for (let n = 0; n < roofs.length; n += 3) seeds.push(IDX(roofs[n], roofs[n + 2], roofs[n + 1]));
  if (!seeds.length) return;
  const st = loose.state && loose.state.length === blocks.length ? loose.state.fill(0) : (loose.state = new Uint8Array(blocks.length));
  const hard = (b) => b > 0 && b !== B.water && b !== B.lava;
  const bits = [];
  for (const i0 of seeds) {
    if (st[i0] || !hard(blocks[i0])) continue;
    bits.length = 0; bits.push(i0); st[i0] = 1;
    let ok = true;
    for (let h = 0; h < bits.length && ok; h++) {
      const i = bits[h], y = Math.floor(i / LAYER), lz = Math.floor((i % LAYER) / CHUNK), lx = i % CHUNK;
      if (lx === 0 || lz === 0 || lx === CHUNK - 1 || lz === CHUNK - 1 || y <= 1 || y >= HEIGHT - 1) { ok = false; break; }
      for (let dy = -1; dy <= 1 && ok; dy++) for (let dz = -1; dz <= 1 && ok; dz++) for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dy && !dz) || Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 2) continue;
        const j = i + dx + dz * CHUNK + dy * LAYER;
        if (!hard(blocks[j]) || st[j] === 1) continue;
        if (st[j] === 2 || bits.length >= 80) { ok = false; break; }      // (joined to something big)
        bits.push(j); st[j] = 1;
      }
    }
    if (ok) for (const i of bits) { blocks[i] = 0; meta[i] = 0; }
    else for (const i of bits) st[i] = 2;
  }
}

// For the bug sweep (tools/tests/sweep): the same world with the realms planned but not built, to tell what they made
export const realmTest = { noBuild: false };

export default {
  name: 'realms',
  reads: ['realms', 'realmSize', 'realmDepth', 'realmKinds', 'realmFolk', 'realmHidden'],
  plan: (seed, rx, rz, G) => realmAt(seed, Math.floor(rx / 3), Math.floor(rz / 3), G),
  chunk(ctx) {
    if (!realmsOn(ctx.G) || realmTest.noBuild) return;
    for (const s of realmsTouching(ctx.seed, ctx.cx, ctx.cz, ctx.G)) buildRealm(ctx, s);
  },
};
