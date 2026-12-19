// Cragmoor: Emberhold, the great fortress of the Moor Chronicle's second act. One in every world, far from
// where you begin (1,500 to 2,500 blocks), placed from the seed alone (pure, like sites.js: the world worker
// builds it a chunk at a time). Much bigger than a castle:
//
//   - a moat with a stone causeway, a gatehouse with the great gate (planks that rise into the gatehouse
//     when a lever is on: one inside the gate, one on the wall walk, up a ladder from the moat's bank), and
//     round towers all along a thick outer curtain wall with a walk on top
//   - the outer ward: long barracks, an armoury and smithy, stables, a training yard, a well
//   - an inner curtain wall with four towers round the inner ward: a paved courtyard, the great hall
//     (long tables, a hearth), and the keep behind it: the throne hall where the Ashen Regent waits, the
//     quarters and the Regent's study above, turrets at its corners, red banners
//   - under the throne hall, the sealed stair: a moon-carved seal in the floor over a shaft to a crystal
//     chamber, where the young Cragmaw sleeps (siege.js cracks it)
//   - Hollin's Camp, outside: tents, a campfire, the war bell, a road to the causeway
//
// It takes the place of a region whose own plan is empty or under ground (so no village or castle moves),
// chosen near a seeded direction and distance; a hilly world gets the flattest of the places it tried.
// Everything is built in a turned frame (landmarks.js frame): local +b points to the gate, which faces
// where you began. siege.js and switches.js use the plan's lists (posts, levers, gate, seal, banners).

import { hash2 } from './noise.js';
import { CHUNK, HEIGHT, SEA, B, WOOL0, CARPET0, BED0, MEMORIAL, CARVING, GLOW, LEAVES, LOGS } from './defs.js';
import { KINDS } from './furniture.js';
import { col, REGION, bigSiteBase } from './sites.js';
import { spawnPoint } from './libraries.js';
import { frame } from './landmarks.js';
import { genOf, onGenChange } from './worldgen.js';

const LAKE = 6;
const RED = WOOL0 + 4, BLUE = WOOL0 + 9, GREEN = WOOL0 + 7;
export const EMBER = { half: 46, outer: 39, inner: 24, camp: 94, campR: 9, near: [1500, 2500] };
const piece = (key, f) => { const k = KINDS.find((q) => q.key === key); return [k.blockId, (k.index << 2) | f]; };

// The way back from world (x, z) to the frame's local (a, b).
function unframe(cx, cz, d) {
  const k = (d + 2) % 4;
  return (x, z) => { let a = x - cx, b = z - cz; for (let i = 0; i < k; i++) { const t = a; a = b; b = -t; } return [a, b]; };
}

// Round towers: [a, b, radius, top (above the ground)]
const TOWERS = [
  ...[[-39, -39], [39, -39], [-39, 39], [39, 39]].map(([a, b]) => [a, b, 4.5, 17]),
  ...[[-39, 0], [39, 0], [0, -39], [-39, -20], [39, -20], [-39, 20], [39, 20], [-20, -39], [20, -39], [-20, 39], [20, 39]].map(([a, b]) => [a, b, 3.5, 14]),
  [-6, 41, 3.2, 16], [6, 41, 3.2, 16],                                         // the gate towers
  ...[[-24, -24], [24, -24], [-24, 24], [24, 24]].map(([a, b]) => [a, b, 3.5, 18]),
  ...[[-10, -5], [10, -5], [-10, -23], [10, -23]].map(([a, b]) => [a, b, 2.2, 29]),   // the keep's turrets
];
const GATEHOUSE = { a0: -8, a1: 8, b0: 35, b1: 42, top: 13 };
const HALL = { a0: -12, a1: 12, b0: -2, b1: 13 };
const KEEP = { a0: -10, a1: 10, b0: -23, b1: -5, top: 24 };
const BARRACKS = { a0: -36, a1: -28, b0: -26, b1: 24 };
const ARMOURY = { a0: 28, a1: 36, b0: -26, b1: 0 };
const STABLES = { a0: 28, a1: 36, b0: 6, b1: 24 };
const SEAL = { a0: -1, a1: 1, b0: -15, b1: -13 };
const inRect = (r, a, b) => a >= r.a0 && a <= r.a1 && b >= r.b0 && b <= r.b1;

// ---------------------------------------------------------------- where it stands
const plans = new Map();
onGenChange((seed) => plans.delete(seed));
// Has the plan been worked out for this seed yet? (The tests check a new world's first chunks never need it.)
export const emberholdPlanned = (seed) => plans.has(seed);
// The world's one Emberhold: its plan (with region rx, rz), or null if the land has nowhere at all.
export function emberholdPlan(seed) {
  if (plans.has(seed)) return plans.get(seed);
  if (plans.size > 6) plans.clear();
  const G = genOf(seed);
  const p = G && !G.story && G.places <= 0 ? null : choose(seed);     // an empty world (worldgen.js) has none
  plans.set(seed, p);
  return p;
}
function choose(seed) {
  const [sx, , sz] = spawnPoint(seed);
  const span = REGION * CHUNK, a0 = hash2(seed + 881, 3, 7) * Math.PI * 2;
  let best = null;
  for (let i = 0; i < 72 && !(best && best.score <= 8); i++) {
    const ang = a0 + i * 2.39996, dist = 1650 + hash2(seed + 882, i, 1) * 700;
    const rx = Math.floor((sx + Math.sin(ang) * dist) / span), rz = Math.floor((sz - Math.cos(ang) * dist) / span);
    const x = rx * span + 44 + Math.floor(hash2(seed + 883, rx, rz) * 40), z = rz * span + 44 + Math.floor(hash2(seed + 884, rx, rz) * 40);
    const d = Math.hypot(x - sx, z - sz);
    if (d < EMBER.near[0] + 20 || d > EMBER.near[1] - 20) continue;
    const dx = sx - x, dz = sz - z, gate = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 1 : 3) : (dz > 0 ? 2 : 0);
    const F = frame(x, z, gate);
    const hs = [];
    let wet = 0;
    for (const a of [-40, -20, 0, 20, 40]) for (const b of [-40, -20, 0, 20, 40]) {
      const c = col(seed, ...F.R(a, b));
      hs.push(c.h);
      if (c.h <= SEA + 1 || c.biome === LAKE) wet++;
    }
    const camp = col(seed, ...F.R(0, EMBER.camp));
    hs.sort((p, q) => p - q);
    const y = Math.max(SEA + 3, Math.min(HEIGHT - 42, hs[12]));
    let score = hs[22] - hs[2] + wet * 6 + (camp.h <= SEA + 1 ? 15 : 0) + (hs[12] > HEIGHT - 42 ? 40 : 0);
    if (best && score >= best.score) continue;
    // a region nothing above ground took, with no neighbour's place reaching into its ground
    const base = bigSiteBase(seed, rx, rz);
    if (base && !base.deep) score += 60;
    const box = boxOf(F);
    for (let oz = -1; oz <= 1; oz++) for (let ox = -1; ox <= 1; ox++) {
      if (!ox && !oz) continue;
      const n = bigSiteBase(seed, rx + ox, rz + oz);
      if (n && !n.deep && n.x1 >= box.x0 && n.x0 <= box.x1 && n.z1 >= box.z0 && n.z0 <= box.z1) score += 60;
    }
    if (!best || score < best.score) best = { score, rx, rz, x, z, y, gate, camp };
  }
  return best && plan(seed, best);
}
function boxOf(F) {
  const pts = [F.R(-EMBER.half - 2, -EMBER.half - 2), F.R(EMBER.half + 2, -EMBER.half - 2), F.R(-EMBER.half - 2, EMBER.camp + EMBER.campR + 2), F.R(EMBER.half + 2, EMBER.camp + EMBER.campR + 2)];
  return { x0: Math.min(...pts.map((p) => p[0])), x1: Math.max(...pts.map((p) => p[0])), z0: Math.min(...pts.map((p) => p[1])), z1: Math.max(...pts.map((p) => p[1])) };
}
function plan(seed, { rx, rz, x, z, y, gate, camp }) {
  const F = frame(x, z, gate);
  const at = (a, yy, b) => { const [wx, wz] = F.R(a, b); return [wx, yy, wz]; };
  const cy = Math.max(SEA + 1, camp.h);
  const towerTop = (i) => [TOWERS[i][0], y + TOWERS[i][3] + 1, TOWERS[i][1]];
  // where the Regent's people stand when the siege comes: on the towers (archers), the walls, the wards
  const posts = [];
  for (const i of [15, 16, 13, 14, 2, 3, 9, 10]) { const [a, yy, b] = towerTop(i); posts.push({ at: at(a, yy, b), kind: 'archer', zone: 'outer' }); }
  for (const i of [19, 20, 17, 18]) { const [a, yy, b] = towerTop(i); posts.push({ at: at(a, yy, b), kind: 'archer', zone: 'inner' }); }
  for (const [a, b] of [[-14, 30], [14, 30], [-6, 29], [6, 29], [0, 32], [-26, 10], [26, 2], [-26, -12], [26, -12], [-18, -31], [18, -31], [0, -31], [-30, 31], [24, 33]]) posts.push({ at: at(a, y + 1, b), kind: 'guard', zone: 'outer' });
  for (const [a, b] of [[-5, 18], [5, 18], [-15, 16], [15, 16], [-17, -2], [17, -2], [-16, -14], [16, -14]]) posts.push({ at: at(a, y + 1, b), kind: 'guard', zone: 'inner' });
  for (const [a, b] of [[-4, -8], [4, -8], [-6, -19], [6, -19]]) posts.push({ at: at(a, y + 1, b), kind: 'guard', zone: 'keep' });
  const banners = [];
  for (const a of [-1, 0, 1]) for (let yy = y + 7; yy <= y + 11; yy++) banners.push(at(a, yy, GATEHOUSE.b1));
  for (const a of [-4, 4]) for (let yy = y + 12; yy <= y + 19; yy++) banners.push(at(a, yy, KEEP.b1));
  for (const a of [-2, 2]) for (let yy = y + 3; yy <= y + 8; yy++) banners.push(at(a, yy, KEEP.b0));
  for (const a of [-6, 6]) for (let yy = y + 3; yy <= y + 6; yy++) banners.push(at(a, yy, HALL.b1));
  return {
    kind: 'emberhold', key: `emberhold:${rx},${rz}`, name: 'Emberhold', kindName: 'Fortress', x, z, y, r: 44, gate, rx, rz,
    ...boxOf(F), seed2: Math.floor(hash2(seed + 885, rx, rz) * 1e9),
    // the great gate: planks across the gateway, or raised into the gatehouse; either lever on raises it
    levers: [at(3, y + 2, GATEHOUSE.b0 - 1), at(10, y + 11, 39)],
    gateShut: [-2, -1, 0, 1, 2].flatMap((a) => [1, 2, 3, 4, 5].map((dy) => at(a, y + dy, 40))),
    gateUp: [-2, -1, 0, 1, 2].flatMap((a) => [6, 7, 8, 9, 10].map((dy) => at(a, y + dy, 40))),
    gateMid: at(0, y + 1, 40),
    seal: [-1, 0, 1].flatMap((a) => [-15, -14, -13].map((b) => at(a, y, b))),
    sealUnder: at(0, y - 6, -14),
    keep: { ...boundsOf(F, KEEP.a0 + 1, KEEP.b0 + 1, KEEP.a1 - 1, KEEP.b1 - 1), y0: y + 1, y1: y + 9 },
    throne: at(0, y + 1, -18), beast: at(0, y + 1, -12), heart: at(0, y - 14, -14),
    inner: boundsOf(F, -23, -23, 23, 23), outer: boundsOf(F, -38, -38, 38, 38),
    courtyard: at(0, y + 1, 19), hall: at(0, y + 1, 5), gateIn: at(0, y + 1, 32), gateOut: at(0, y + 1, 46),
    camp: { x: F.R(0, EMBER.camp)[0], y: cy, z: F.R(0, EMBER.camp)[1], bell: at(3, cy + 2, EMBER.camp + 1), fire: at(0, cy + 1, EMBER.camp), wake: at(1, cy + 1, EMBER.camp - 2) },
    posts, banners,
    traders: [at(-3, y + 1, 18), at(3, y + 1, 18), at(-8, y + 1, 30), at(8, y + 1, 30), at(-2, y + 1, 6)],
  };
}
function boundsOf(F, a0, b0, a1, b1) {
  const pts = [F.R(a0, b0), F.R(a1, b0), F.R(a0, b1), F.R(a1, b1)];
  return { x0: Math.min(...pts.map((p) => p[0])), x1: Math.max(...pts.map((p) => p[0])), z0: Math.min(...pts.map((p) => p[1])), z1: Math.max(...pts.map((p) => p[1])) };
}
// For sites.js: this region's plan if Emberhold stands here.
export function emberholdIn(seed, rx, rz) {
  // regions nowhere near the ring it stands in never need the plan (it's only worked out when needed)
  const [sx, , sz] = spawnPoint(seed), span = REGION * CHUNK;
  const d = Math.hypot((rx + 0.5) * span - sx, (rz + 0.5) * span - sz);
  if (d < EMBER.near[0] - 200 || d > EMBER.near[1] + 200) return null;
  const p = emberholdPlan(seed);
  return p && p.rx === rx && p.rz === rz ? p : null;
}
// The plan, if (x, z) is within `r` blocks of Emberhold's middle (cheap far from the ring it stands in).
export function emberholdNear(seed, x, z, r = 140) {
  const [sx, , sz] = spawnPoint(seed), d = Math.hypot(x - sx, z - sz);
  if (d < EMBER.near[0] - 300 || d > EMBER.near[1] + 300) return null;
  const p = emberholdPlan(seed);
  return p && Math.hypot(p.x - x, p.z - z) <= r ? p : null;
}
// Places in its grounds: trees stay off them.
export function emberholdClear(s, x, z) {
  const [a, b] = unframe(s.x, s.z, s.gate)(x, z);
  return (Math.abs(a) <= EMBER.half + 1 && Math.abs(b) <= EMBER.half + 1) || (Math.abs(a) <= EMBER.campR + 1 && Math.abs(b - EMBER.camp) <= EMBER.campR + 1) || (Math.abs(a) <= 2 && b > 0 && b < EMBER.camp);
}
// What a chest there holds: the barracks and armoury, the Regent's treasury up in the keep, the camp's stores.
export function emberholdChestKind(s, x, y, z) {
  const [a, b] = unframe(s.x, s.z, s.gate)(x, z);
  if (Math.abs(a) <= EMBER.campR + 1 && Math.abs(b - EMBER.camp) <= EMBER.campR + 1) return 'warcamp';
  if (Math.abs(a) > EMBER.half || Math.abs(b) > EMBER.half) return null;
  if (inRect(KEEP, a, b) && y > s.y + 9) return 'emberhold_vault';
  return 'emberhold';
}

// ---------------------------------------------------------------- building
export function buildEmberhold(w, s, colAt) {
  if (!w.touches(s.x0, s.z0, s.x1, s.z1)) return;
  const F = frame(s.x, s.z, s.gate), back = unframe(s.x, s.z, s.gate), y = s.y;
  const hv = (x, z, k) => hash2(s.seed2 + k, x, z);
  const stone = (x, yy, z) => { const v = hv(x, z, yy * 3 + 1); return v < 0.07 ? B.mossrubble : v < 0.17 ? B.rubble : B.stonebrick; };
  for (let x = Math.max(s.x0, w.X0); x <= Math.min(s.x1, w.X0 + 15); x++) for (let z = Math.max(s.z0, w.Z0); z <= Math.min(s.z1, w.Z0 + 15); z++) {
    const [a, b] = back(x, z), c = colAt(x, z);
    if (Math.abs(a) <= EMBER.half && Math.abs(b) <= EMBER.half) fortress(w, s, x, z, a, b, c, stone, hv);
    else if (Math.abs(a) <= EMBER.campR && Math.abs(b - EMBER.camp) <= EMBER.campR) campGround(w, s, x, z, a, b, c, hv);
    else if (Math.abs(a) <= 1 && b > EMBER.half && b < EMBER.camp) {
      // the road from the causeway to the camp, over the land as it lies (planks over water)
      const h = c.h;
      if (h < SEA) { w.set(x, SEA, z, B.pineplanks); w.set(x, SEA + 1, z, 0); }
      else { w.set(x, h, z, B.path); for (let yy = h + 1; yy <= h + 3; yy++) { const id = w.get(x, yy, z); if (id === B.tuft || id === B.redbloom || id === B.goldbloom) w.set(x, yy, z, 0); } }
    }
  }
  details(w, s, F, y, hv);
}

// One column of the fortress's ground, walls, towers and buildings.
function fortress(w, s, x, z, a, b, c, stone, hv) {
  const y = s.y, rg = Math.max(Math.abs(a), Math.abs(b));
  const top = Math.min(HEIGHT - 1, Math.max(c.h + 2, y + (rg <= 41 ? 32 : 12)));
  for (let yy = y + 1; yy <= top; yy++) w.set(x, yy, z, 0);
  foundation(w, x, y, z);
  const v = hv(x, z, 1);
  // towers first: they stand over everything round them, out into the moat
  for (const [ta, tb, r, h] of TOWERS) {
    const d = Math.hypot(a - ta, b - tb);
    if (d > r + 0.5) continue;
    w.set(x, y, z, B.stonebrick);
    const edge = d > r - 0.5;
    for (let yy = y + 1; yy <= y + h; yy++) {
      if (edge) w.set(x, yy, z, stone(x, yy, z));
      else w.set(x, yy, z, (yy - y) % 6 === 0 || yy === y + h ? B.pineplanks : 0);
    }
    if (edge && Math.round(Math.atan2(a - ta, b - tb) * r) % 2 === 0) w.set(x, y + h + 1, z, stone(x, y + h + 1, z));
    return;
  }
  // the gatehouse: solid masonry round the passage and the slot the gate rises into
  if (inRect(GATEHOUSE, a, b)) {
    w.set(x, y, z, Math.abs(a) <= 2 ? B.path : B.stonebrick);
    for (let yy = y + 1; yy <= y + GATEHOUSE.top; yy++) {
      const passage = Math.abs(a) <= 2 && yy <= y + 5, slot = Math.abs(a) <= 2 && b === 40 && yy <= y + 10;
      w.set(x, yy, z, passage || slot ? 0 : stone(x, yy, z));
    }
    const edge = a === GATEHOUSE.a0 || a === GATEHOUSE.a1 || b === GATEHOUSE.b0 || b === GATEHOUSE.b1;
    if (edge && (a + b) % 2 === 0) w.set(x, y + GATEHOUSE.top + 1, z, stone(x, y + 14, z));
    return;
  }
  // the moat, the causeway over it, the bank round it
  const causeway = Math.abs(a) <= 3 && b > 0;
  if (rg >= 42 && rg <= 44 && !causeway) {
    w.set(x, y, z, 0);
    for (let yy = y - 1; yy >= y - 3; yy--) w.set(x, yy, z, B.water);
    w.set(x, y - 4, z, B.clay);
    foundation(w, x, y - 4, z);
    return;
  }
  if (rg >= 41) {
    if (causeway && rg <= 44) { w.set(x, y, z, Math.abs(a) === 3 ? B.stonebrick : B.path); if (Math.abs(a) === 3) w.set(x, y + 1, z, B.stoneslab); return; }
    w.set(x, y, z, causeway ? B.path : B.turf);
    if (!causeway && v < 0.12) w.set(x, y + 1, z, B.tuft);
    return;
  }
  // the outer curtain wall, with a walk along the top and crenellations
  if (rg >= 38) {
    w.set(x, y, z, B.stonebrick);
    for (let yy = y + 1; yy <= y + 10; yy++) w.set(x, yy, z, stone(x, yy, z));
    if (rg === 40 && (a + b) % 2 === 0) w.set(x, y + 11, z, stone(x, y + 11, z));
    return;
  }
  // the inner curtain wall: an open archway on the gate side
  if (rg >= 24 && rg <= 25) {
    w.set(x, y, z, B.stonebrick);
    const arch = b > 0 && Math.abs(a) <= 2;
    for (let yy = y + 1; yy <= y + 12; yy++) w.set(x, yy, z, arch && yy <= y + (Math.abs(a) <= 1 ? 6 : 5) ? 0 : stone(x, yy, z));
    if (rg === 25 && (a + b) % 2 === 0) w.set(x, y + 13, z, stone(x, y + 13, z));
    return;
  }
  // buildings
  if (inRect(KEEP, a, b)) return keep(w, s, x, z, a, b, stone, hv);
  if (inRect(HALL, a, b)) return hall(w, s, x, z, a, b, stone);
  for (const r of [BARRACKS, ARMOURY]) if (inRect(r, a, b)) return longhouse(w, s, x, z, a, b, r, stone);
  if (inRect(STABLES, a, b)) {
    w.set(x, y, z, v < 0.5 ? B.dirt : B.path);
    const post = (a === STABLES.a0 || a === STABLES.a1) && (b - STABLES.b0) % 6 === 0;
    if (post) for (let yy = y + 1; yy <= y + 4; yy++) w.set(x, yy, z, B.pinelog);
    w.set(x, y + 5, z, B.plankslab);
    if (a === STABLES.a1 && !post) for (let yy = y + 1; yy <= y + 4; yy++) w.set(x, yy, z, B.pineplanks);
    return;
  }
  // the ground of the wards: paved inside, gravel and paths outside
  if (rg <= 23) w.set(x, y, z, Math.abs(a) <= 2 || (rg % 6 === 0) ? B.path : (a + b) % 2 ? B.stonebrick : B.sandstone);
  else w.set(x, y, z, Math.abs(a) <= 2 || Math.abs(b - 31) <= 1 || Math.abs(a) === 31 ? B.path : v < 0.5 ? B.gravel : v < 0.8 ? B.path : B.turf);
}
function foundation(w, x, y, z, deep = 40) {
  for (let yy = y - 1; yy > 1 && yy > y - deep; yy--) {
    const id = w.get(x, yy, z);
    if (id !== 0 && id !== B.water && id !== B.tuft && !LEAVES.has(id) && id !== B.snow && !LOGS.has(id)) break;
    w.set(x, yy, z, yy > y - 3 ? B.dirt : B.stone);
  }
}
// A long hall with plank floors, stone walls, windows, a slab roof and doorways on the side facing the
// middle (the barracks, the armoury).
function longhouse(w, s, x, z, a, b, r, stone) {
  const y = s.y, edgeA = a === r.a0 || a === r.a1, edgeB = b === r.b0 || b === r.b1;
  w.set(x, y, z, B.pineplanks);
  const inward = r.a0 < 0 ? r.a1 : r.a0;
  for (let yy = y + 1; yy <= y + 6; yy++) {
    if (!edgeA && !edgeB) { w.set(x, yy, z, 0); continue; }
    const door = a === inward && (b - r.b0) % 12 === 6 && yy <= y + 3;
    const win = yy === y + 3 && !edgeB && (b - r.b0) % 4 === 2 && !door;
    w.set(x, yy, z, door ? 0 : win ? B.glass : edgeA && edgeB ? B.pinelog : stone(x, yy, z));
  }
  w.set(x, y + 7, z, edgeA || edgeB ? B.stonebrick : B.plankslab);
  if (!edgeA && !edgeB && Math.abs(a - (r.a0 + r.a1) / 2) < 1) w.set(x, y + 7, z, B.pineplanks);
}
// The great hall: a stone hall with a steep brick roof along its length, tall windows, doors at both ends.
function hall(w, s, x, z, a, b, stone) {
  const y = s.y, R = HALL, edgeA = a === R.a0 || a === R.a1, edgeB = b === R.b0 || b === R.b1;
  w.set(x, y, z, edgeA || edgeB ? B.stonebrick : (a + b) % 2 ? B.pineplanks : B.ashplanks);
  const roof = y + 8 + Math.ceil((R.a1 + 1 - Math.abs(a)) / 2);
  for (let yy = y + 1; yy <= roof; yy++) {
    if (yy === roof) { w.set(x, yy, z, B.brick); continue; }
    if (edgeB && yy > y + 8) { w.set(x, yy, z, stone(x, yy, z)); continue; }      // the gable ends
    if (!edgeA && !edgeB) { w.set(x, yy, z, 0); continue; }
    const door = edgeB && Math.abs(a) <= 1 && yy <= y + 4;
    const win = edgeA && yy >= y + 3 && yy <= y + 6 && (b - R.b0) % 4 === 2;
    w.set(x, yy, z, door ? 0 : win ? B.glass : yy <= y + 8 ? stone(x, yy, z) : 0);
  }
}
// The keep: thick walls, the throne hall below (with the seal in its floor and the shaft beneath), two
// floors above, a roof with crenellations.
function keep(w, s, x, z, a, b, stone, hv) {
  const y = s.y, R = KEEP, edge = a === R.a0 || a === R.a1 || b === R.b0 || b === R.b1;
  const seal = inRect(SEAL, a, b);
  w.set(x, y, z, edge ? B.stonebrick : seal ? B.carving : (a + b) % 2 ? B.sandstone : B.stonebrick, seal ? CARVING.moon : 0);
  for (let yy = y + 1; yy <= y + R.top; yy++) {
    if (edge) {
      const door = b === R.b1 && Math.abs(a) <= 1 && yy <= y + 4;
      const win = yy - y >= 3 && (yy - y) % 7 === 4 && ((a === R.a0 || a === R.a1) ? (b - R.b0) % 4 === 2 : Math.abs(a) % 4 === 2) && !(b === R.b1 && Math.abs(a) <= 1);
      w.set(x, yy, z, door ? 0 : win ? B.glass : stone(x, yy, z));
      continue;
    }
    w.set(x, yy, z, yy === y + 10 || yy === y + 17 ? B.pineplanks : yy === y + R.top ? B.stonebrick : 0);
  }
  if (edge && (a + b) % 2 === 0) w.set(x, y + R.top + 1, z, stone(x, y + R.top + 1, z));
  // the sealed stair: a shaft lined with stone under the seal, a chamber of crystal at the bottom
  const sa = Math.abs(a), sb = b + 14;
  if (sa <= 2 && Math.abs(sb) <= 2) for (let yy = y - 13; yy <= y - 1; yy++) w.set(x, yy, z, sa <= 1 && Math.abs(sb) <= 1 ? 0 : B.stonebrick);
  if (sa <= 4 && Math.abs(sb) <= 4) {
    for (let yy = y - 18; yy <= y - 13; yy++) {
      const shell = sa === 4 || Math.abs(sb) === 4 || yy === y - 18 || yy === y - 13;
      if (yy === y - 13 && sa <= 1 && Math.abs(sb) <= 1) continue;
      w.set(x, yy, z, shell ? (hv(x, z, yy) < 0.3 ? B.mossrubble : B.stonebrick) : 0);
    }
    if (sa <= 3 && Math.abs(sb) <= 3 && (sa === 3 || Math.abs(sb) === 3) && hv(x, z, 61) < 0.5) w.set(x, y - 17, z, B.crystal);
  }
}

// The camp's ground: levelled, trodden, a little grass.
function campGround(w, s, x, z, a, b, c, hv) {
  const y = s.camp.y;
  for (let yy = y + 1; yy <= Math.max(c.h + 1, y + 8); yy++) w.set(x, yy, z, 0);
  w.set(x, y, z, Math.abs(a) <= 1 || hv(x, z, 71) < 0.35 ? B.path : B.turf);
  foundation(w, x, y, z, 12);
}

// The pieces: doorways and ladders in the towers, the gate and its levers, the hall's tables, the keep's
// throne, banners, the barracks' beds, the courtyard, the camp.
function details(w, s, F, y, hv) {
  const L = { set(a, yy, b, id, m = 0) { const [x, z] = F.R(a, b); w.set(x, yy, z, id, m); }, get(a, yy, b) { const [x, z] = F.R(a, b); return w.get(x, yy, z); } };
  const R2 = (a0, b0, a1, b1) => { const [x0, z0] = F.R(a0, b0), [x1, z1] = F.R(a1, b1); return w.touches(Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)); };
  // towers: a doorway at the foot (toward the middle), a ladder up the inside, torches
  for (const [ta, tb, r, h] of TOWERS) {
    if (!R2(ta - 5, tb - 5, ta + 5, tb + 5)) continue;
    const ra = Math.round(r), l = Math.hypot(ta, tb) || 1, ux = -ta / l, uz = -tb / l;
    const gateTower = Math.abs(tb - 41) < 1;
    // a doorway at the foot, toward the middle (the gate towers open onto the gatehouse roof instead)
    if (h < 25 && !gateTower) for (let k = r - 1; k <= r + 1.01; k += 0.5) for (const yy of [y + 1, y + 2]) L.set(Math.round(ta + ux * k), yy, Math.round(tb + uz * k), 0);
    if (gateTower) for (const yy of [y + GATEHOUSE.top + 1, y + GATEHOUSE.top + 2]) L.set(ta - Math.sign(ta) * 3, yy, tb - 1, 0);
    // the ladder on the far side, against the wall, through the floors to the top
    const [da, db] = Math.abs(ux) >= Math.abs(uz) ? [-Math.sign(ux), 0] : [0, -Math.sign(uz)];
    const face = da ? (da > 0 ? 1 : 3) : (db > 0 ? 2 : 0);
    for (let yy = y + 1; yy <= y + h; yy++) L.set(ta + da * (ra - 1), yy, tb + db * (ra - 1), B.ladder, F.dir(face));
    L.set(ta, y + 1, tb, B.lantern);
  }
  // the keep's turrets open onto its roof
  for (const [ta, tb] of [[-10, -5], [10, -5], [-10, -23], [10, -23]]) for (const yy of [y + KEEP.top + 1, y + KEEP.top + 2]) L.set(ta - Math.sign(ta) * 2, yy, tb, 0);
  // the gate: shut (its planks across the gateway), the levers (inside the gate, and on the wall walk up the
  // sally ladder from the moat's bank)
  if (R2(-4, 33, 12, 44)) {
    for (const [x, yy, z] of s.gateShut) w.set(x, yy, z, B.pineplanks);
    L.set(3, y + 2, GATEHOUSE.b0 - 1, B.lever, F.dir(2) + 1);
    L.set(10, y + 11, 39, B.lever, 0);
    for (let yy = y + 1; yy <= y + 10; yy++) L.set(11, yy, 41, B.ladder, F.dir(0));
    for (const a of [-2, 2]) for (const b of [36, 42]) L.set(a, y + 3, b + (b === 42 ? 1 : -2), B.torch, F.dir(b === 42 ? 0 : 2) + 1);
  }
  // banners, red: over the gate, on the keep, by the hall's door
  for (const [x, yy, z] of s.banners) w.set(x, yy, z, RED);
  // the great hall: two long tables with benches, a hearth at the far end, lanterns on posts
  if (R2(HALL.a0, HALL.b0, HALL.a1, HALL.b1)) {
    for (const a of [-5, 5]) for (let b = 2; b <= 10; b++) {
      L.set(a, y + 1, b, ...piece('table', F.dir(0)));
      L.set(a - 1, y + 1, b, ...piece('chair', F.dir(1))); L.set(a + 1, y + 1, b, ...piece('chair', F.dir(3)));
    }
    for (const a of [-10, 10]) { L.set(a, y + 1, 0, B.stonebrick); L.set(a, y + 2, 0, B.campfire); }
    for (const a of [-10, 10]) for (const b of [2, 7, 12]) { L.set(a, y + 1, b, B.fence); L.set(a, y + 2, b, B.lantern); }
    for (let b = 0; b <= 12; b++) L.set(0, y + 1, b, CARPET0 + 4);
  }
  // the keep: the throne on its dais, the red carpet, pillars and braziers; beds and books above; the study
  if (R2(KEEP.a0, KEEP.b0, KEEP.a1, KEEP.b1)) {
    for (let a = -3; a <= 3; a++) for (let b = -22; b <= -20; b++) L.set(a, y + 1, b, a === 0 && b === -20 ? B.stoneslab : B.stonebrick);
    L.set(0, y + 2, -21, ...piece('chair', F.dir(2)));
    for (let b = -19; b <= -6; b++) if (b < SEAL.b0 || b > SEAL.b1) L.set(0, y + 1, b, CARPET0 + 4);
    for (const a of [-6, 6]) for (const b of [-9, -17]) for (let yy = y + 1; yy <= y + 9; yy++) L.set(a, yy, b, yy === y + 4 ? B.lantern : B.stonebrick);
    for (const a of [-3, 3]) for (const b of [-11, -18]) { L.set(a, y + 1, b, B.stonebrick); L.set(a, y + 2, b, B.campfire); }
    for (let yy = y + 1; yy <= y + KEEP.top; yy++) L.set(KEEP.a1 - 1, yy, KEEP.b0 + 2, B.ladder, F.dir(1));
    const up = y + 11;
    for (const b of [-21, -18, -15]) L.set(-8, up, b, BED0 + 4);
    for (const b of [-12, -11, -10]) L.set(-9, up, b, ...piece('bookshelf', F.dir(1)));
    L.set(4, up, -8, B.chest); L.set(2, up, -8, ...piece('table', F.dir(2)));
    const study = y + 18;
    for (const a of [-8, -7, -6, -5]) L.set(a, study, KEEP.b0 + 1, ...piece('bookshelf', F.dir(2)));
    L.set(0, study, -15, ...piece('table', F.dir(2))); L.set(0, study, -16, ...piece('chair', F.dir(2)));
    L.set(-3, study, -21, B.chest); L.set(3, study, -21, B.chest); L.set(0, study, -21, B.barrel);
    L.set(-4, study, -9, B.lantern); L.set(4, study, -9, B.lantern); L.set(0, y + 11, -15, B.lantern);
    // under the seal: the young Cragmaw's chamber, lit by its own crystal
    L.set(0, y - 17, -14, B.glowcap, GLOW.lamp);
  }
  // barracks: bedrolls along the walls, chests at the ends; the armoury: a forge, benches, racks of barrels
  if (R2(BARRACKS.a0, BARRACKS.b0, BARRACKS.a1, BARRACKS.b1)) {
    for (let b = BARRACKS.b0 + 2; b <= BARRACKS.b1 - 2; b += 3) { L.set(BARRACKS.a0 + 1, y + 1, b, B.bedroll); L.set(BARRACKS.a1 - 1, y + 1, b + 1, B.bedroll); }
    L.set(-32, y + 1, BARRACKS.b0 + 1, B.chest); L.set(-32, y + 1, BARRACKS.b1 - 1, B.chest);
    for (let b = BARRACKS.b0 + 5; b < BARRACKS.b1; b += 10) L.set(-32, y + 6, b, B.lantern);
  }
  if (R2(ARMOURY.a0, ARMOURY.b0, ARMOURY.a1, ARMOURY.b1)) {
    L.set(32, y + 1, -24, B.forge); L.set(33, y + 1, -24, B.forge); L.set(31, y + 1, -24, B.workbench);
    for (let b = -20; b <= -4; b += 4) { L.set(ARMOURY.a1 - 1, y + 1, b, B.barrel); L.set(ARMOURY.a1 - 1, y + 2, b, B.barrel); }
    L.set(30, y + 1, -2, B.chest); L.set(30, y + 1, -14, B.chest);
    L.set(32, y + 6, -13, B.lantern);
  }
  if (R2(STABLES.a0, STABLES.b0, STABLES.a1, STABLES.b1)) for (const b of [8, 9, 14, 20]) L.set(35, y + 1, b, B.hay);
  // the training yard: a fenced ring with straw targets; the well; braziers along the main road
  if (R2(-23, 26, -10, 37)) {
    for (let a = -22; a <= -11; a++) for (let b = 27; b <= 36; b++) if (a === -22 || a === -11 || b === 27 || b === 36) { if (!(b === 27 && a === -16)) L.set(a, y + 1, b, B.fence, 0); }
    for (const [a, b] of [[-19, 31], [-16, 33], [-13, 31]]) { L.set(a, y + 1, b, B.fence); L.set(a, y + 2, b, B.hay); }
  }
  if (R2(10, 27, 16, 33)) {
    for (let a = 12; a <= 14; a++) for (let b = 29; b <= 31; b++) {
      const mid = a === 13 && b === 30;
      for (let yy = y - 3; yy <= y; yy++) L.set(a, yy, b, mid ? (yy === y - 3 ? B.clay : B.water) : B.stonebrick);
      if (!mid && (a !== 13 && b !== 30)) { L.set(a, y + 1, b, B.fence); L.set(a, y + 2, b, B.fence); L.set(a, y + 3, b, B.plankslab); }
    }
  }
  for (const b of [16, 21, 28, 33]) for (const a of [-4, 4]) if (R2(a, b, a, b)) { L.set(a, y + 1, b, B.stonebrick); L.set(a, y + 2, b, B.campfire); }
  // the camp: three tents of blue and green, a campfire, the war bell on its post, stores, banners
  const C = EMBER.camp, cy = s.camp.y;
  if (R2(-EMBER.campR, C - EMBER.campR, EMBER.campR, C + EMBER.campR)) {
    const tent = (ta, tb, col) => {
      for (let i = 0; i <= 2; i++) for (let db = -2; db <= 2; db++) { L.set(ta - 2 + i, cy + 1 + i, tb + db, col); L.set(ta + 2 - i, cy + 1 + i, tb + db, col); }
      for (let db = -2; db <= 2; db++) L.set(ta, cy + 4, tb + db, col);
      L.set(ta, cy + 1, tb - 1, B.bedroll);
    };
    tent(-5, C - 4, BLUE); tent(5, C - 4, GREEN); tent(-5, C + 5, GREEN);
    L.set(0, cy + 1, C, B.campfire);
    L.set(3, cy + 1, C + 1, B.fence); L.set(3, cy + 2, C + 1, B.bell);
    L.set(5, cy + 1, C + 4, B.chest); L.set(6, cy + 1, C + 4, B.barrel); L.set(6, cy + 1, C + 5, B.barrel);
    L.set(-2, cy + 1, C + 2, B.memorial, MEMORIAL.emberhold);
    for (const [a, b, col] of [[-8, C - 8, BLUE], [8, C - 8, GREEN], [-8, C + 8, GREEN], [8, C + 8, BLUE]]) { for (let yy = cy + 1; yy <= cy + 3; yy++) L.set(a, yy, b, B.fence, 0); L.set(a, cy + 4, b, col); L.set(a, cy + 5, b, col); }
    for (const [a, b] of [[-2, C - 2], [2, C + 3]]) { L.set(a, cy + 1, b, B.fence); L.set(a, cy + 2, b, B.lantern); }
  }
}
