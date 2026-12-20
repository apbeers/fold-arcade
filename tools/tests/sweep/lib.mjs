// The bug-hunting sweep's checks (tools/tests/sweep/README.md): worlds made headlessly from a recipe, the places
// in them found by asking the game (sites.js, gen/settlements.js, wonders.js, libraries.js), each place's
// chunks generated and scanned for the kinds of mistake a generator makes: blocks floating in the air, things
// that need support and have none, buildings with no way in, rooms and floors sealed off, ladders that lead
// nowhere, water or lava inside, towns on cliffs or in the sea, missing chests, places cut off at chunk
// borders, spawn points in rock or over a drop, villagers who spawn where they can't walk out; plus errors
// and slow chunks while generating and meshing.
//
// Pure Node (no game loop): play.mjs runs the creatures, shots.cjs takes the screenshots.

import { CHUNK, HEIGHT, SEA, B, BLOCKS, SOLID, OPAQUE, DIRS } from '../../../games/cragmoor/defs.js';
import { generateChunk } from '../../../games/cragmoor/gen.js';
import { setGen, landDefaults, cleanGen, genOf, LAND_MAX } from '../../../games/cragmoor/worldgen.js';
import { FIXED_LAND } from '../../../games/cragmoor/eras/common.js';
import { bigSite, smallSite, col, REGION, bigSitesTouching } from '../../../games/cragmoor/sites.js';
import { wonderAt } from '../../../games/cragmoor/wonders.js';
import { giantRegion } from '../../../games/cragmoor/gen/giants.js';
import { realmAt, realmTest, CELL as REALM_CELL } from '../../../games/cragmoor/gen/realms.js';
import { dungeonAt, dungeonTest } from '../../../games/cragmoor/gen/dungeons.js';
import { spawnPoint } from '../../../games/cragmoor/libraries.js';
import { World } from '../../../games/cragmoor/world.js';
import { meshChunk } from '../../../games/cragmoor/mesh.js';
import { stageList } from '../../../games/cragmoor/gen/index.js';
import { makeChunk } from '../../../games/cragmoor/gen/chunk.js';
import { buildSettlement } from '../../../games/cragmoor/gen/build.js';
import { builtinRecipe, recipeGen, repairRecipe, BUILTIN_RECIPES } from '../../../games/cragmoor/recipe.js';
import { ERA_KEYS } from '../../../games/cragmoor/eras/index.js';
import { TRADES } from '../../../games/cragmoor/eras/trades.js';
import { cpuMs } from '../lib/kit-stub.mjs';

export const RECIPE_KEYS = BUILTIN_RECIPES ? BUILTIN_RECIPES.map((r) => r.key) : [];
export { ERA_KEYS };

const name = (id) => BLOCKS[id]?.key || `#${id}`;
const LIQ = (id) => id === B.water || id === B.lava;
const CLIMB = new Uint8Array(4096), PASS = new Uint8Array(4096), STAND = new Uint8Array(4096), FLOATOK = new Uint8Array(4096);
for (const d of BLOCKS) if (d) {
  const id = d.id, shape = d.shape;
  CLIMB[id] = d.climb ? 1 : 0;
  // a walker (the player: 0.6 wide, 1.8 tall) passes air, plants, torches, doors and gates (it opens them),
  // water (it swims); never lava, fences or anything else solid
  PASS[id] = id !== B.lava && (!SOLID[id] || shape === 'door' || shape === 'gate' || shape === 'carpet' || shape === 'plate' || shape === 'rail') ? 1 : 0;
  // and stands on anything solid but fences and gates (it can't hop onto them: physics.js canHop)
  STAND[id] = SOLID[id] && shape !== 'fence' && shape !== 'gate' && shape !== 'door' ? 1 : 0;
  // fine with nothing under them: floating on water (lily pads), hanging (vines, roots, stalactites)
  FLOATOK[id] = 0;
}
for (const k of ['lilypad', 'vine', 'glowvine', 'roots', 'stalactite', 'hangroots']) if (B[k]) FLOATOK[B[k]] = 1;

// ---------------------------------------------------------------- the world
// A world's settings for a sweep: a built-in recipe's (land 4) or a recipe of one era, on land `land`.
// A recipe by key: a built-in one, or 'giants-1' to 'giants-3': the default world with every kind of giant
// build (gen/giants.js) at that scale, as many as there can be
export function recipeOf(key) {
  const m = /^giants-(\d)$/.exec(key || '');
  return m ? repairRecipe({ ...builtinRecipe('default'), name: `Sweep giants ${m[1]}`, giants: { amount: 3, scale: Number(m[1]) } }).recipe : builtinRecipe(key || 'default');
}
export function worldGen({ recipe = null, era = null, land = 4 } = {}) {
  let G;
  if (era) G = { ...landDefaults(Math.max(4, land)), eras: { [era]: 1 }, towns: 2, cities: 1.5, story: false };
  else G = recipeGen(recipeOf(recipe));
  if (land < (G.v || 4)) G = cleanGen({ ...G, v: land });
  return G;
}

// Chunks of one world, made on demand and kept; each timed, any error caught.
export class Area {
  constructor(seed, G, { fix = false } = {}) {
    this.seed = seed; this.chunks = new Map(); this.times = []; this.errors = [];
    setGen(seed, G);
    // fix: the settlements as the newest builders make them (eras/common.js FIXED_LAND), on this land's ground,
    // even before that land is one a world can have
    if (fix && (genOf(seed)?.v || 1) >= 4 && genOf(seed).v < FIXED_LAND) genOf(seed).v = FIXED_LAND;
    this.G = genOf(seed) || G;
  }
  chunk(cx, cz) {
    const key = `${cx},${cz}`;
    let c = this.chunks.get(key);
    if (c) return c;
    const t = cpuMs();
    try { c = generateChunk(this.seed, cx, cz); } catch (e) {
      this.errors.push({ kind: 'error', what: 'generating', cx, cz, x: cx * CHUNK + 8, z: cz * CHUNK + 8, msg: e.stack?.split('\n').slice(0, 3).join(' ') || String(e) });
      c = { blocks: new Uint16Array(CHUNK * CHUNK * HEIGHT), meta: new Uint8Array(CHUNK * CHUNK * HEIGHT), bad: true };
    }
    c.ms = cpuMs() - t;
    if (!c.bad) this.times.push({ cx, cz, ms: c.ms });
    if (this.chunks.size > 6000) this.chunks.clear();
    this.chunks.set(key, c);
    return c;
  }
  get(x, y, z) {
    if (y < 0 || y >= HEIGHT) return y < 0 ? B.mantle : 0;
    const c = this.chunk(Math.floor(x / CHUNK), Math.floor(z / CHUNK));
    return c.blocks[(x - Math.floor(x / CHUNK) * CHUNK) + (z - Math.floor(z / CHUNK) * CHUNK) * CHUNK + y * CHUNK * CHUNK];
  }
  getMeta(x, y, z) {
    if (y < 0 || y >= HEIGHT) return 0;
    const c = this.chunk(Math.floor(x / CHUNK), Math.floor(z / CHUNK));
    return c.meta[(x - Math.floor(x / CHUNK) * CHUNK) + (z - Math.floor(z / CHUNK) * CHUNK) * CHUNK + y * CHUNK * CHUNK];
  }
  // a chunk's mesh (its 3 x 3 neighbours generated), timed
  mesh(cx, cz) {
    const nine = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) nine.push(this.chunk(cx + dx, cz + dz).blocks);
    const t = cpuMs();
    try { meshChunk(nine, this.chunk(cx, cz).meta); } catch (e) {
      this.errors.push({ kind: 'error', what: 'meshing', cx, cz, x: cx * CHUNK + 8, z: cz * CHUNK + 8, msg: e.stack?.split('\n').slice(0, 3).join(' ') || String(e) });
    }
    return cpuMs() - t;
  }
}

// A box of the world copied out (x0..x1, z0..z1, every y), for the scans
export class Box {
  constructor(area, x0, z0, x1, z1) {
    Object.assign(this, { x0, z0, x1, z1, W: x1 - x0 + 1, D: z1 - z0 + 1 });
    this.L = this.W * this.D;
    this.b = new Uint16Array(this.L * HEIGHT); this.m = new Uint8Array(this.L * HEIGHT);
    for (let cz = Math.floor(z0 / CHUNK); cz <= Math.floor(z1 / CHUNK); cz++) for (let cx = Math.floor(x0 / CHUNK); cx <= Math.floor(x1 / CHUNK); cx++) {
      const c = area.chunk(cx, cz);
      for (let z = Math.max(z0, cz * CHUNK); z <= Math.min(z1, cz * CHUNK + 15); z++) for (let x = Math.max(x0, cx * CHUNK); x <= Math.min(x1, cx * CHUNK + 15); x++) {
        const src = (x - cx * CHUNK) + (z - cz * CHUNK) * CHUNK, dst = (x - x0) + (z - z0) * this.W;
        for (let y = 0; y < HEIGHT; y++) { this.b[dst + y * this.L] = c.blocks[src + y * 256]; this.m[dst + y * this.L] = c.meta[src + y * 256]; }
      }
    }
  }
  in(x, y, z) { return x >= this.x0 && x <= this.x1 && z >= this.z0 && z <= this.z1 && y >= 0 && y < HEIGHT; }
  i(x, y, z) { return (x - this.x0) + (z - this.z0) * this.W + y * this.L; }
  get(x, y, z) { return this.in(x, y, z) ? this.b[this.i(x, y, z)] : (y < 0 ? B.mantle : -1); }
  getMeta(x, y, z) { return this.in(x, y, z) ? this.m[this.i(x, y, z)] : 0; }
  xyz(i) { const y = Math.floor(i / this.L), r = i - y * this.L, z = Math.floor(r / this.W); return [r - z * this.W + this.x0, y, z + this.z0]; }
  // the highest block a walker could stand on in a column (from the top down), or -1
  stand(x, z, from = HEIGHT - 3) {
    for (let y = from; y > 1; y--) if (this.ok(x, y, z)) return y;
    return -1;
  }
  // can a walker's feet be at (x, y, z)? (room for its head, and something under it, or water, or a ladder)
  ok(x, y, z) {
    if (!this.in(x, y, z) || y < 1 || y >= HEIGHT - 2) return false;
    const i = this.i(x, y, z), f = this.b[i];
    if (!PASS[f] || !PASS[this.b[i + this.L]]) return false;
    const under = this.b[i - this.L];
    return !!(STAND[under] || f === B.water || CLIMB[f] || under === B.water || CLIMB[under]);
  }
}

// ---------------------------------------------------------------- the scans
// Everything a walker can reach from the starts: the feet cells, as a set of box indices (Uint8Array)
export function walk(box, starts) {
  const seen = new Uint8Array(box.b.length);
  // (a ring: a big box's walk can reach more cells than the queue holds, never more at once)
  const n = box.b.length > 4e6 ? 4e6 : box.b.length, q = new Int32Array(n);
  let h = 0, t = 0;
  const push = (x, y, z) => { const i = box.i(x, y, z); if (!seen[i]) { seen[i] = 1; if (t - h < n) q[t++ % n] = i; } };
  for (const [x, y, z] of starts) if (box.ok(x, y, z)) push(x, y, z);
  while (h < t) {
    const i = q[h++ % n];
    const [x, y, z] = box.xyz(i);
    const f = box.b[i], swim = f === B.water || CLIMB[f];
    // up and down a ladder or through water
    if (swim && box.ok(x, y + 1, z)) push(x, y + 1, z);
    if (box.ok(x, y - 1, z) && (swim || CLIMB[box.b[i - box.L]] || box.b[i - box.L] === B.water)) push(x, y - 1, z);
    for (const [dx, dz] of DIRS) {
      const X = x + dx, Z = z + dz;
      if (!box.in(X, y, Z)) continue;
      // a step up (a jump): room over our head and over theirs
      if (box.ok(X, y + 1, Z) && PASS[box.get(x, y + 2, z)]) push(X, y + 1, Z);
      if (!PASS[box.get(X, y, Z)] || !PASS[box.get(X, y + 1, Z)]) continue;
      // across, or over the edge and down to where we land (a long fall still gets there)
      for (let Y = y; Y > Math.max(1, y - 24); Y--) {
        if (box.ok(X, Y, Z)) { push(X, Y, Z); break; }
        if (!PASS[box.get(X, Y - 1, Z)]) break;
      }
    }
  }
  return seen;
}

// Blocks in the air: everything solid or standing, joined face to face, that never reaches the bottom of the
// box (or its sides, where we can't tell); edge to edge counts as joined (a tree's crooked trunk). Joined to water: floating on purpose (ships, docks), noted apart.
const N18 = [];
for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) if ((dx || dy || dz) && Math.abs(dx) + Math.abs(dy) + Math.abs(dz) <= 2) N18.push([dx, dy, dz]);
export function floating(box, ylo = 2, cells = false) {
  const n = box.b.length, seen = new Uint8Array(n), q = new Int32Array(n);
  const hard = (id) => id > 0 && !LIQ(id) && id !== B.fire;
  let h = 0, t = 0;
  for (let i = 0; i < n; i++) {
    if (!hard(box.b[i]) || seen[i]) continue;
    const [x, y, z] = box.xyz(i);
    if (y <= ylo || x === box.x0 || x === box.x1 || z === box.z0 || z === box.z1) { seen[i] = 1; q[t++] = i; }
  }
  const spread = () => {
    while (h < t) {
      const i = q[h++], [x, y, z] = box.xyz(i);
      for (const [dx, dy, dz] of N18) {
        if (!box.in(x + dx, y + dy, z + dz)) continue;
        const j = box.i(x + dx, y + dy, z + dz);
        if (!seen[j] && hard(box.b[j])) { seen[j] = 1; q[t++] = j; }
      }
    }
  };
  spread();
  const out = [];
  for (let i = 0; i < n; i++) {
    if (seen[i] || !hard(box.b[i])) continue;
    // a new piece in the air: gather it
    const first = t; seen[i] = 1; q[t++] = i; spread();
    const ids = new Map(); let wet = false, x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9, okAll = true;
    for (let k = first; k < t; k++) {
      const c = q[k], id = box.b[c], [x, y, z] = box.xyz(c);
      ids.set(id, (ids.get(id) || 0) + 1);
      if (!FLOATOK[id]) okAll = false;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z); x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z);
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) if (LIQ(box.get(x + dx, y + dy, z + dz))) wet = true;
    }
    if (okAll) continue;
    out.push({ n: t - first, wet, at: [(x0 + x1) >> 1, y0, (z0 + z1) >> 1], bounds: [x0, y0, z0, x1, y1, z1], ...(cells ? { cells: q.slice(first, t) } : {}), ids: [...ids].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id, c]) => `${name(id)}×${c}`).join(' ') });
  }
  return out;
}

// Things that need something to stand or hang on (world.js hasSupport) and have none: the game would drop
// them the moment anything beside them changed.
const hasSupport = World.prototype.hasSupport;
export function unsupported(box) {
  const out = [];
  for (let i = 0; i < box.b.length; i++) {
    const id = box.b[i];
    if (!id || !BLOCKS[id]?.needsSupport || id === B.doorhi) continue;
    const [x, y, z] = box.xyz(i);
    if (x === box.x0 || x === box.x1 || z === box.z0 || z === box.z1) continue;
    let ok = true;
    try { ok = hasSupport.call(box, x, y, z, id, box.m[i]); } catch { ok = true; }
    // things that stand on the block below only drop when that block changes, so a solid one is enough
    // (a stalagmite on stone, a flower on gravel); things on walls drop when anything beside them changes
    const onWall = (id === B.torch && box.m[i]) || id === B.ladder || ((id === B.lever || id === B.button) && (box.m[i] & 7));
    if (!ok && (id === B.cane || id === B.lilypad) && box.b[i - box.L] === B.water) ok = true;     // reeds and pads in water
    if (!ok && !onWall && !BLOCKS[id].shape.startsWith('decor') && SOLID[box.b[i - box.L]] && id !== B.decor) ok = true;
    if (!ok) out.push({ at: [x, y, z], id: name(id) });
  }
  return out;
}

// ---------------------------------------------------------------- places
const BUILDINGS = new Set(['house', 'shop', 'workshop', 'tavern', 'store', 'barracks', 'hall', 'temple', 'bath', 'library', 'tower', 'longhouse', 'meadhall', 'villa', 'pagoda', 'teahouse', 'castle', 'fort', 'keep', 'palace', 'pyramid', 'mastaba', 'granary', 'smithy', 'forge']);
const OPEN_LOTS = new Set(['farm', 'pen', 'park', 'market', 'garden', 'field', 'plaza', 'yard', 'arena', 'forum', 'pool', 'orchard', 'paddy', 'chinampa', 'shrine', 'pond', 'statue', 'obelisk', 'aqueduct', 'wall', 'gate', 'dock', 'bridge', 'canal']);
const WET_LOTS = new Set(['bath', 'park', 'pool', 'pond', 'chinampa', 'paddy', 'garden', 'fountain', 'canal']);

// The places to sweep in a world: spawn, settlements, the other big places, small places and wonders near
// spawn, nearest first, up to `n` of each kind of target.
export function placesOf(area, { settlements = 3, big = 2, small = 3, wonders = 2, giants = 2, realms = 2, dungeons = 2, radius = 5, eraOnly = null } = {}) {
  const { seed } = area, [sx, , sz] = spawnPoint(seed);
  const rx0 = Math.floor(sx / (REGION * CHUNK)), rz0 = Math.floor(sz / (REGION * CHUNK));
  const out = { spawn: spawnPoint(seed), settlements: [], big: [], small: [], wonders: [], giants: [], realms: [], dungeons: [] };
  const regions = [];
  for (let dz = -radius; dz <= radius; dz++) for (let dx = -radius; dx <= radius; dx++) regions.push([rx0 + dx, rz0 + dz]);
  regions.sort((a, b) => Math.hypot(a[0] - rx0, a[1] - rz0) - Math.hypot(b[0] - rx0, b[1] - rz0));
  const seen = new Set(), sizes = new Map();
  for (const [rx, rz] of regions) {
    const s = bigSite(seed, rx, rz);
    if (!s || seen.has(s.key)) continue;
    seen.add(s.key);
    if (s.kind === 'village' && s.plan) {
      if (eraOnly && s.era !== eraOnly) continue;
      // a spread of sizes and kinds first
      const k = `${s.size}:${s.variant}`;
      if (out.settlements.length < settlements && (sizes.get(k) || 0) < Math.max(1, settlements / 3)) { out.settlements.push(s); sizes.set(k, (sizes.get(k) || 0) + 1); }
    } else if (out.big.length < big && !s.deep) out.big.push(s);
  }
  // the giant builds (a recipe's giants): a little further out, one at most in 3 x 3 regions
  if (area.G.giants) for (let dz = -(radius + 6); dz <= radius + 4; dz++) for (let dx = -(radius + 6); dx <= radius + 4; dx++) {
    const g = giantRegion(seed, rx0 + dx, rz0 + dz, area.G);
    if (g && out.giants.length < giants) out.giants.push(g);
  }
  // the deep realms (land 5, gen/realms.js): the nearest, a spread of kinds first
  if (area.G.v >= 5 && realms > 0) {
    const gx0 = Math.floor(sx / REALM_CELL), gz0 = Math.floor(sz / REALM_CELL), all = [];
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) { const r = realmAt(seed, gx0 + dx, gz0 + dz, area.G); if (r) all.push(r); }
    all.sort((a, b) => Math.hypot(a.x - sx, a.z - sz) - Math.hypot(b.x - sx, b.z - sz));
    const kinds = new Set();
    for (const r of all) if (out.realms.length < realms && !kinds.has(r.variant)) { kinds.add(r.variant); out.realms.push(r); }
    for (const r of all) if (out.realms.length < realms && !out.realms.includes(r)) out.realms.push(r);
  }
  // the eras' dungeons (land 7, gen/dungeons.js): the nearest
  if (area.G.v >= 7 && dungeons > 0) {
    const all = [];
    for (let dz = -(radius + 3); dz <= radius + 3; dz++) for (let dx = -(radius + 3); dx <= radius + 3; dx++) { const d = dungeonAt(seed, rx0 + dx, rz0 + dz, area.G); if (d) all.push(d); }
    all.sort((a, b) => Math.hypot(a.x - sx, a.z - sz) - Math.hypot(b.x - sx, b.z - sz));
    out.dungeons.push(...all.slice(0, dungeons));
  }
  // fill up with whatever settlements there are
  if (out.settlements.length < settlements) for (const [rx, rz] of regions) {
    const s = bigSite(seed, rx, rz);
    if (s?.plan && !out.settlements.includes(s) && (!eraOnly || s.era === eraOnly) && out.settlements.length < settlements) out.settlements.push(s);
  }
  const cx0 = Math.floor(sx / CHUNK), cz0 = Math.floor(sz / CHUNK), kinds = new Set();
  for (let r = 0; r < 40 && (out.small.length < small || out.wonders.length < wonders); r++) {
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      const cx = cx0 + dx, cz = cz0 + dz;
      const s = smallSite(seed, cx, cz);
      if (s && out.small.length < small && !kinds.has(s.kind)) { kinds.add(s.kind); out.small.push({ ...s, cx, cz }); }
      const w = area.G.v >= 3 ? wonderAt(seed, cx, cz) : null;
      if (w && out.wonders.length < wonders) out.wonders.push({ ...w, cx, cz });
    }
  }
  return out;
}

const boundsOf = (s, pad = 6) => {
  if (s.x0 != null) return [s.x0 - pad, s.z0 - pad, s.x1 + pad, s.z1 + pad];
  const r = (s.r || 10) + pad;
  return [Math.floor(s.x - r), Math.floor(s.z - r), Math.floor(s.x + r), Math.floor(s.z + r)];
};

// ---------------------------------------------------------------- the checks of one place
// issues: { kind, place, at: [x, y, z], what }
export function sweepPlace(area, s, type, out) {
  const [x0, z0, x1, z1] = type === 'small' || type === 'wonder'
    ? [s.cx * CHUNK - 10, s.cz * CHUNK - 10, s.cx * CHUNK + 25, s.cz * CHUNK + 25]
    : boundsOf(s, type === 'settlement' ? 10 : 8);
  const place = `${s.name || s.kind}${s.kindName ? ` (${s.kindName})` : ` (${s.kind})`}`;
  const add = (kind, at, what, extra = {}) => out.push({ kind, place, type, at, what, ...extra });
  const box = new Box(area, x0, z0, x1, z1);
  // floating blocks: settlements and structures; land itself (wonders, small places) too
  for (const f of floating(box)) {
    if (f.wet) { if (f.n >= 2 && !/boat|plank|log|fence|slab|deck|wool/.test(f.ids)) add('afloat', f.at, `${f.n} blocks resting on water: ${f.ids}`); continue; }
    add(/leaves/.test(f.ids) && !/log|plank/.test(f.ids) ? 'floating-leaves' : 'floating', f.at, `${f.n} block${f.n > 1 ? 's' : ''} in the air: ${f.ids}`, { n: f.n });
  }
  const uns = unsupported(box), byId = new Map();
  for (const u of uns) { const g = byId.get(u.id) || []; g.push(u.at); byId.set(u.id, g); }
  for (const [id, ats] of byId) add('unsupported', ats[0], `${ats.length}× ${id} with nothing to stand or hang on`, { n: ats.length, all: ats.slice(0, 8) });
  if (type === 'settlement') sweepSettlement(area, s, box, add);
  else if (type === 'big' || type === 'small') {
    // a place's chests: there should be loot somewhere in most of them
    let chests = 0; for (let i = 0; i < box.b.length; i++) if (box.b[i] === B.chest) chests++;
    out.chestCount = (out.chestCount || 0) + chests;
  }
  return box;
}

function sweepSettlement(area, s, box, add) {
  const { seed } = area, plan = s.plan, ruinedAll = s.variant === 'ruined' || s.variant === 'burned';
  // in the sea, or on a cliff
  const c = col(seed, s.x, s.z);
  if (c.h < c.wl) add('in-water', [s.x, c.h, s.z], `its middle is under water (ground ${c.h}, water ${c.wl})`);
  // everywhere a walker gets to from the roads and the land round the edge
  const starts = [];
  for (const rd of plan.roads) {
    if (rd.kind === 'canal') continue;
    const n = Math.max(1, Math.ceil(Math.hypot(rd.b[0] - rd.a[0], rd.b[1] - rd.a[1]) / 4));
    for (let k = 0; k <= n; k++) { const X = Math.round(rd.a[0] + (rd.b[0] - rd.a[0]) * k / n), Z = Math.round(rd.a[1] + (rd.b[1] - rd.a[1]) * k / n); if (box.in(X, 1, Z)) { const y = box.stand(X, Z); if (y > 0) starts.push([X, y, Z]); } }
  }
  for (let X = box.x0 + 1; X < box.x1; X += 3) for (const Z of [box.z0 + 1, box.z1 - 1]) { const y = box.stand(X, Z); if (y > 0) starts.push([X, y, Z]); }
  for (let Z = box.z0 + 1; Z < box.z1; Z += 3) for (const X of [box.x0 + 1, box.x1 - 1]) { const y = box.stand(X, Z); if (y > 0) starts.push([X, y, Z]); }
  const seen = walk(box, starts);
  const reached = (x, y, z) => box.in(x, y, z) && seen[box.i(x, y, z)];
  const square = [Math.floor(s.x), Math.floor(s.z)];
  let chests = 0; for (let i = 0; i < box.b.length; i++) if (box.b[i] === B.chest) chests++;
  if (!ruinedAll && chests === 0 && plan.lots.some((L) => L.kind === 'shop' || L.kind === 'store')) add('no-chests', [s.x, s.y, s.z], 'not one chest in a lived-in settlement with shops');
  for (const L of plan.lots) {
    const lname = `${L.kind}${L.trade ? ` (${L.trade})` : ''} #${L.n}`;
    const mid = [(L.x0 + L.x1) >> 1, L.y + 1, (L.z0 + L.z1) >> 1];
    // the ground under it: built on a cliff or dug into one
    let lo = 999, hi = -999, wet = 0;
    for (const [X, Z] of [[L.x0, L.z0], [L.x1, L.z0], [L.x0, L.z1], [L.x1, L.z1], [mid[0], mid[2]]]) { const g = col(seed, X, Z); lo = Math.min(lo, g.h); hi = Math.max(hi, g.h); if (g.h < g.wl) wet++; }
    if (L.y - lo > 9) add('steep', mid, `${lname} stands ${L.y - lo} blocks over the ground below it`);
    if (hi - L.y > 7) add('steep', mid, `${lname} is dug ${hi - L.y} blocks into the hillside`);
    if (OPEN_LOTS.has(L.kind) || ruinedAll || L.ruined) continue;
    // inside: floor cells with a roof overhead (within 12)
    const inside = [];
    for (let X = L.x0; X <= L.x1; X++) for (let Z = L.z0; Z <= L.z1; Z++) for (let y = L.y + 1; y <= Math.min(HEIGHT - 3, L.y + 22); y++) {
      if (!box.ok(X, y, Z)) continue;
      let roof = false;
      for (let u = y + 2; u <= Math.min(HEIGHT - 1, y + 12); u++) if (OPAQUE[box.get(X, u, Z)] || SOLID[box.get(X, u, Z)]) { roof = true; break; }
      if (roof) inside.push([X, y, Z]);
    }
    if (!inside.length) continue;
    const got = inside.filter(([X, y, Z]) => reached(X, y, Z));
    const isBuilding = BUILDINGS.has(L.kind) || inside.length >= 6;
    if (!isBuilding) continue;
    // doors
    let doors = 0;
    for (let X = L.x0; X <= L.x1; X++) for (let Z = L.z0; Z <= L.z1; Z++) for (let y = L.y; y <= L.y + 3; y++) if (box.get(X, y, Z) === B.doorlo) {
      doors++;
      const m = box.getMeta(X, y, Z) & 3, [dx, dz] = DIRS[m];
      const front = [X + dx, y, Z + dz], back = [X - dx, y, Z - dz];
      const inOk = box.ok(...back) || box.ok(back[0], back[1] - 1, back[2]) || box.ok(back[0], back[1] + 1, back[2]);
      const outOk = box.ok(...front) || box.ok(front[0], front[1] - 1, front[2]) || box.ok(front[0], front[1] + 1, front[2]) || box.ok(front[0], front[1] - 2, front[2]);
      if (!outOk && !inOk) add('door-blocked', [X, y, Z], `${lname}: its door is walled in on both sides`, { lot: L.n });
      else if (!outOk) add('door-blocked', [X, y, Z], `${lname}: something stands in front of its door (${name(box.get(...front))} / ${name(box.get(front[0], y + 1, front[2]))})`, { lot: L.n });
      else if (!inOk) add('door-blocked', [X, y, Z], `${lname}: something stands right inside its door (${name(box.get(...back))})`, { lot: L.n });
    }
    if (!got.length) { add('no-entrance', mid, `${lname}: no way in from the streets (${inside.length} floor spots inside, ${doors} doors)`, { lot: L.n }); continue; }
    // rooms or floors nobody can get to
    const left = new Set(inside.filter(([X, y, Z]) => !reached(X, y, Z)).map(([X, y, Z]) => `${X},${y},${Z}`));
    const groups = [];
    while (left.size) {
      const k = left.values().next().value; left.delete(k);
      const g = [k.split(',').map(Number)], todo = [g[0]];
      while (todo.length) { const [X, y, Z] = todo.pop(); for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0], [1, 1, 0], [-1, 1, 0], [0, 1, 1], [0, 1, -1], [1, -1, 0], [-1, -1, 0], [0, -1, 1], [0, -1, -1]]) { const kk = `${X + dx},${y + dy},${Z + dz}`; if (left.has(kk)) { left.delete(kk); const p = [X + dx, y + dy, Z + dz]; g.push(p); todo.push(p); } } }
      groups.push(g);
    }
    // (the space under the roof, over the top floor's ceiling, has no way up on purpose: an attic)
    const runs = (X, y, Z) => { let n = 0, was = false; for (let u = y + 2; u < HEIGHT; u++) { const sd = !!(SOLID[box.get(X, u, Z)] || OPAQUE[box.get(X, u, Z)]); if (sd && !was) n++; was = sd; } return n; };
    // (a balcony or a roof terrace is open to the air on a side: from it you look out past the lot without
    // meeting a wall. A room is walled in: a group with most spots open like that isn't one)
    const open = (X, y, Z) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => {
      for (let k = 1; k <= 12; k++) {
        const x = X + dx * k, z = Z + dz * k;
        if (x < L.x0 - 1 || x > L.x1 + 1 || z < L.z0 - 1 || z > L.z1 + 1) return true;
        if (SOLID[box.get(x, y, z)] || OPAQUE[box.get(x, y, z)] || SOLID[box.get(x, y + 1, z)]) return false;
      }
      return true;
    });
    for (const g of groups) if (g.length >= 4 && g.filter((p) => runs(...p) <= 1).length < g.length * 0.6 && g.filter((p) => open(...p)).length < g.length * 0.5) add('sealed-room', g[0], `${lname}: ${g.length} floor spots${g[0][1] > L.y + 2 ? ` upstairs (y ${g[0][1]})` : ''} you can't get to`, { lot: L.n });
    // water or lava inside
    if (!WET_LOTS.has(L.kind)) {
      let wetIn = 0, lava = 0;
      for (const [X, y, Z] of inside) { const id = box.get(X, y, Z); if (id === B.water) wetIn++; if (id === B.lava || box.get(X, y + 1, Z) === B.lava) lava++; }
      if (wetIn >= 2) add('water-inside', inside.find(([X, y, Z]) => box.get(X, y, Z) === B.water), `${lname}: water on ${wetIn} floor spots inside`, { lot: L.n });
      if (lava) add('lava-inside', inside.find(([X, y, Z]) => box.get(X, y, Z) === B.lava || box.get(X, y + 1, Z) === B.lava), `${lname}: lava inside`, { lot: L.n });
    }
    // ladders that lead nowhere: the top of each ladder must let you off
    for (let X = L.x0; X <= L.x1; X++) for (let Z = L.z0; Z <= L.z1; Z++) for (let y = L.y; y <= L.y + 22; y++) {
      if (box.get(X, y, Z) !== B.ladder || box.get(X, y + 1, Z) === B.ladder) continue;
      const off = box.ok(X, y + 1, Z) || DIRS.some(([dx, dz]) => box.ok(X + dx, y + 1, Z + dz) || box.ok(X + dx, y, Z + dz));
      if (!off) add('ladder', [X, y, Z], `${lname}: a ladder that ends under a ceiling`, { lot: L.n });
    }
    // where its villager spawns (villagers.js populate): can they walk out to the square?
    if (L.prof && !s.variant?.match(/ruined|burned/)) {
      const hx = mid[0], hz = mid[2];
      let fy = L.y + 1;
      const free = (x, z) => [0, B.torch].includes(box.get(x, fy, z)) && box.get(x, fy + 1, z) === 0;
      let spot = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1], [2, 0], [-2, 0], [0, 2], [0, -2]].find(([a, b]) => free(hx + a, hz + b));
      for (let X = L.x0 + 1; X < L.x1 && !spot; X++) for (let Z = L.z0 + 1; Z < L.z1 && !spot; Z++) if (free(X, Z)) spot = [X - hx, Z - hz];
      for (let y = L.y + 2; y < L.y + 24 && !spot; y++) {
        if (!SOLID[box.get(hx, y - 1, hz)]) continue;
        fy = y; spot = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].find(([a, b]) => free(hx + a, hz + b));
        if (!spot) fy = L.y + 1;
      }
      if (!spot) add('villager-stuck', mid, `${lname}: no free floor for its villager to stand on, so nobody lives there`, { lot: L.n });
      else if (!reached(hx + spot[0], fy, hz + spot[1])) add('villager-stuck', [hx + spot[0], fy, hz + spot[1]], `${lname}: its villager spawns where they can't walk out`, { lot: L.n });
    }
  }
  // shops without their chest
  for (const L of plan.lots) {
    if (L.kind !== 'shop' || ruinedAll || L.ruined || !TRADES[L.trade]?.inside?.includes('chest')) continue;
    let n = 0;
    for (let X = L.x0; X <= L.x1; X++) for (let Z = L.z0; Z <= L.z1; Z++) for (let y = L.y; y <= L.y + 12; y++) if (box.get(X, y, Z) === B.chest) n++;
    if (!n) add('no-chests', [(L.x0 + L.x1) >> 1, L.y + 1, (L.z0 + L.z1) >> 1], `shop (${L.trade}) #${L.n} has no chest`);
  }
  void square;
}

// A deep realm (land 5, gen/realms.js): what any place is checked for (sweepPlace), and from its heart's floor:
// every side cavern, home and the way up reached; doors clear; ladders that let you off; where each home's
// villager spawns (villagers.js populate) free and with a way out; no water or lava in a home.
// Only what the realm made counts: the same box of the world with the realm not built is the baseline (a cave's
// stalactite or an old mine's lantern that was there before isn't the realm's, nor a town's on the land above).
export function sweepRealm(area, s, out) {
  const place = `${s.name} (${s.kindName})`;
  const add = (kind, at, what, extra = {}) => out.push({ kind, place, type: 'realm', at, what, ...extra });
  const [x0, z0, x1, z1] = boundsOf(s, 8);
  const box = new Box(area, x0, z0, x1, z1);
  const G5 = area.G;
  realmTest.noBuild = true;
  const before = new Box(new Area(area.seed, G5), x0, z0, x1, z1);
  realmTest.noBuild = false;
  setGen(area.seed, G5);
  const changed = (x, y, z) => box.get(x, y, z) !== before.get(x, y, z) || box.getMeta(x, y, z) !== before.getMeta(x, y, z);
  // (a piece counts if any of its blocks is new, or wasn't in the air with the realm not built: the realm cut it off)
  const aloft = new Set(); for (const f of floating(before, 2, true)) for (const i of f.cells) aloft.add(i);
  for (const f of floating(box, 2, true)) {
    const mine = [...f.cells].some((i) => !aloft.has(i) || changed(...box.xyz(i)));
    if (mine) add(f.wet ? 'afloat' : 'floating', f.at, `${f.n} block${f.n > 1 ? 's' : ''} in the air: ${f.ids}`, { n: f.n });
  }
  // (with nothing to hang on: only where it had something with the realm not built, or is new)
  const was = new Set(unsupported(before).map((u) => u.at.join(',')));
  for (const u of unsupported(box)) if (!was.has(u.at.join(',')) || changed(...u.at)) add('unsupported', u.at, `${u.id} with nothing to stand or hang on`);
  const heart = s.caverns[0], f = s.floor;
  const starts = [];
  for (let r = 0; r <= heart.r * 0.6; r += 3) for (let a = 0; a < 12; a++) {
    const X = Math.floor(heart.x + Math.cos(a * Math.PI / 6) * r), Z = Math.floor(heart.z + Math.sin(a * Math.PI / 6) * r);
    for (let y = f + 1; y <= f + 4; y++) if (box.ok(X, y, Z)) { starts.push([X, y, Z]); break; }
  }
  if (!starts.length) { add('no-entrance', [Math.floor(heart.x), f + 1, Math.floor(heart.z)], 'nowhere to stand on its heart’s floor'); return; }
  const seen = walk(box, starts);
  const reached = (x, y, z) => box.in(x, y, z) && !!seen[box.i(x, y, z)];
  const near = (x, y, z, r, dy = 2) => { for (let Y = y - dy; Y <= y + dy; Y++) for (let Z = z - r; Z <= z + r; Z++) for (let X = x - r; X <= x + r; X++) if (reached(X, Y, Z)) return true; return false; };
  for (const c of s.caverns.slice(1)) {
    const X = Math.floor(c.x), Z = Math.floor(c.z);
    if (!near(X, f + 2, Z, Math.floor(c.r * 0.5), 2)) add('no-entrance', [X, f + 1, Z], `its ${c.role} cavern can’t be reached from the heart`);
  }
  if (s.gate) { const [gx, gy, gz] = s.gate; if (!near(gx, gy, gz, 4, 4)) add('no-entrance', [gx, gy, gz], 'the way in from the surface doesn’t reach the heart'); }
  for (const [i, h] of s.houses.entries()) {
    const hname = `home #${i} (${h.prof})`, hx = (h.x0 + h.x1) >> 1, hz = (h.z0 + h.z1) >> 1, y = h.y + 1;
    // its door, out in the way it faces
    for (let X = h.x0 - 1; X <= h.x1 + 1; X++) for (let Z = h.z0 - 1; Z <= h.z1 + 1; Z++) if (box.get(X, y, Z) === B.doorlo) {
      const [dx, dz] = DIRS[box.getMeta(X, y, Z) & 3], front = [X + dx, y, Z + dz], back = [X - dx, y, Z - dz];
      const okAt = (p) => box.ok(...p) || box.ok(p[0], p[1] - 1, p[2]) || box.ok(p[0], p[1] + 1, p[2]);
      if (!okAt(front) && !okAt(back)) add('door-blocked', [X, y, Z], `${hname}: its door is walled in on both sides`);
      else if (!okAt(front) || !okAt(back)) add('door-blocked', [X, y, Z], `${hname}: something stands at its door (${name(box.get(...front))} / ${name(box.get(...back))})`);
    }
    // where its villager stands (villagers.js populate: the middle, else the nearest free floor inside)
    const free = (x, z) => [0, B.torch].includes(box.get(x, y, z)) && box.get(x, y + 1, z) === 0;
    let spot = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1], [2, 0], [-2, 0], [0, 2], [0, -2]].find(([a, b]) => free(hx + a, hz + b));
    for (let X = h.x0 + 1; X < h.x1 && !spot; X++) for (let Z = h.z0 + 1; Z < h.z1 && !spot; Z++) if (free(X, Z)) spot = [X - hx, Z - hz];
    if (s.variant === 'ruined') continue;
    if (!spot) add('villager-stuck', [hx, y, hz], `${hname}: no free floor for its villager, so nobody lives there`);
    else if (!reached(hx + spot[0], y, hz + spot[1])) add('villager-stuck', [hx + spot[0], y, hz + spot[1]], `${hname}: its villager spawns where they can’t walk out to the heart`);
    let wet = 0, lava = 0;
    for (let X = h.x0; X <= h.x1; X++) for (let Z = h.z0; Z <= h.z1; Z++) { const id = box.get(X, y, Z); if (id === B.water) wet++; if (id === B.lava || box.get(X, y + 1, Z) === B.lava) lava++; }
    if (wet >= 2) add('water-inside', [hx, y, hz], `${hname}: water on ${wet} floor spots inside`);
    if (lava) add('lava-inside', [hx, y, hz], `${hname}: lava inside`);
  }
  // ladders that let you off at the top (the ledges, the way up)
  for (let i = 0; i < box.b.length; i++) {
    if (box.b[i] !== B.ladder) continue;
    const [X, y, Z] = box.xyz(i);
    if (box.get(X, y + 1, Z) === B.ladder || y < f) continue;
    const off = (q) => q.ok(X, y + 1, Z) || DIRS.some(([dx, dz]) => q.ok(X + dx, y + 1, Z + dz) || q.ok(X + dx, y, Z + dz));
    if (!off(box) && (before.get(X, y, Z) !== B.ladder || before.get(X, y + 1, Z) === B.ladder || off(before))) add('ladder', [X, y, Z], 'a ladder that ends under a ceiling');
  }
}

// A dungeon (land 7, gen/dungeons.js): every room and the boss's chamber reached from the gate on the surface (a
// walker goes through its doors, the vault's too: its puzzle opens it in play), nothing it made floating or
// hanging on nothing, its chests where the plan says, its lights hung, its traps' plates and its puzzle in place.
// Like a realm, only what it made counts (the same box with the dungeon not built is the baseline).
export function sweepDungeon(area, s, out) {
  const place = `${s.name} (${s.kindName})`;
  const add = (kind, at, what, extra = {}) => out.push({ kind, place, type: 'dungeon', at, what, ...extra });
  const [x0, z0, x1, z1] = boundsOf(s, 6);
  const box = new Box(area, x0, z0, x1, z1);
  dungeonTest.noBuild = true;
  const before = new Box(new Area(area.seed, area.G), x0, z0, x1, z1);
  dungeonTest.noBuild = false;
  setGen(area.seed, area.G);
  const changed = (x, y, z) => box.get(x, y, z) !== before.get(x, y, z) || box.getMeta(x, y, z) !== before.getMeta(x, y, z);
  const aloft = new Set(); for (const f of floating(before, 2, true)) for (const i of f.cells) aloft.add(i);
  for (const f of floating(box, 2, true)) {
    if ([...f.cells].some((i) => !aloft.has(i) || changed(...box.xyz(i)))) add(f.wet ? 'afloat' : 'floating', f.at, `${f.n} block${f.n > 1 ? 's' : ''} in the air: ${f.ids}`, { n: f.n });
  }
  const was = new Set(unsupported(before).map((u) => u.at.join(',')));
  for (const u of unsupported(box)) if (!was.has(u.at.join(',')) || changed(...u.at)) add('unsupported', u.at, `${u.id} with nothing to stand or hang on`);
  // walked from the gate
  const starts = [];
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) for (let y = s.y - 2; y <= s.y + 3; y++) if (box.ok(s.x + dx, y, s.z + dz)) starts.push([s.x + dx, y, s.z + dz]);
  if (!starts.length) { add('no-entrance', [s.x, s.y + 1, s.z], 'nowhere to stand at its gate'); return; }
  const seen = walk(box, starts);
  const reached = (x, y, z) => box.in(x, y, z) && !!seen[box.i(x, y, z)];
  const roomReached = (q) => { for (let X = q.x - q.hw; X <= q.x + q.hw; X++) for (let Z = q.z - q.hw; Z <= q.z + q.hw; Z++) for (let Y = q.y - 2; Y <= q.y + 2; Y++) if (reached(X, Y, Z)) return true; return false; };
  for (const [i, q] of s.rooms.entries()) if (!roomReached(q)) add('no-entrance', [q.x, q.y + 1, q.z], `${q.kind === 'boss' ? 'the boss’s chamber' : `room #${i} (${q.kind})`} can’t be reached from the gate`);
  // the plan's things in place
  let chests = 0;
  for (const [x, y, z, kind] of s.chests) { if (box.get(x, y, z) === B.chest) chests++; else add('no-chests', [x, y, z], `its ${kind} chest isn’t there (${name(box.get(x, y, z))})`); }
  out.chestCount = (out.chestCount || 0) + chests;
  if (!s.chests.some((c) => c[3] === 'dgn_boss')) add('no-chests', s.bossAt || [s.x, s.y, s.z], 'no hoard in the boss’s chamber');
  for (const t of s.traps) for (const p of t.plates) if (box.get(...p) !== B.plate) add('trap', p, `a ${t.kind} trap’s plate isn’t there (${name(box.get(...p))})`);
  const P = s.puzzle;
  if (P) {
    if (box.get(...s.door) !== B.doorlo) add('puzzle', s.door, `the vault’s door isn’t there (${name(box.get(...s.door))})`);
    for (const l of P.levers || []) if (box.get(...l) !== B.lever) add('puzzle', l, 'a puzzle lever isn’t there');
    for (const b of P.bowls || []) if (!SOLID[box.get(b[0], b[1] - 1, b[2])] || box.get(...b) !== 0) add('puzzle', b, 'a brazier has no bowl, or something on it already');
    for (const t of P.tiles || []) if (box.get(...t) !== B.giltstone || box.get(t[0], t[1] + 1, t[2]) !== 0) add('puzzle', t, 'a weight tile isn’t clear');
  }
}

// Places cut off at chunk borders: chunks round a settlement that its builder would write to but that
// bigSitesTouching doesn't hand it (sites.js): a building with a slice missing.
export function borderCuts(area, s) {
  const out = [];
  if (!s.plan) return out;
  const [shape, ground] = stageList();
  const cx0 = Math.floor(s.x0 / CHUNK) - 2, cx1 = Math.floor(s.x1 / CHUNK) + 2, cz0 = Math.floor(s.z0 / CHUNK) - 2, cz1 = Math.floor(s.z1 / CHUNK) + 2;
  for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
    if (bigSitesTouching(area.seed, cx, cz).includes(s)) continue;
    const ctx = makeChunk(area.seed, cx, cz, area.G);
    shape.chunk(ctx); ground.chunk(ctx);
    const before = ctx.blocks.slice();
    try { buildSettlement(ctx.w, s, ctx.colAt, area.seed, area.G); } catch { continue; }
    let n = 0, at = null;
    for (let i = 0; i < before.length; i++) if (before[i] !== ctx.blocks[i]) { n++; if (!at) at = [cx * CHUNK + (i % 16), Math.floor(i / 256), cz * CHUNK + (Math.floor(i / 16) % 16)]; }
    if (n) out.push({ kind: 'border-cut', place: `${s.name} (${s.kindName})`, type: 'settlement', at, what: `${n} blocks of it belong in chunk ${cx},${cz}, which never builds it (its bounds stop short)` });
  }
  return out;
}

// Where you begin, as the game settles you there (game.js: up out of blocks, beside a tree rather than on
// it, down a drop): room to stand, ground under your feet, not in water
export function sweepSpawn(area, out) {
  const [x, y0, z] = spawnPoint(area.seed).map(Math.floor);
  const solid = (X, Y, Z) => SOLID[area.get(X, Y, Z)], tree = (id) => /log|leaves/.test(name(id));
  let X = x, Z = z, y = Math.max(1, y0);
  while (y < HEIGHT - 2 && (solid(X, y, Z) || solid(X, y + 1, Z))) y++;
  if (y - y0 > 1 && (tree(area.get(x, y0, z)) || tree(area.get(x, y0 + 1, z)))) {
    let best = null;
    for (let r = 1; r <= 6 && !best; r++) for (let dz = -r; dz <= r && !best; dz++) for (let dx = -r; dx <= r && !best; dx++) for (let dy = -3; dy <= 3 && !best; dy++) {
      const a = [x + dx, y0 + dy, z + dz];
      if (!solid(...a) && !solid(a[0], a[1] + 1, a[2]) && STAND[area.get(a[0], a[1] - 1, a[2])] && !tree(area.get(a[0], a[1] - 1, a[2]))) best = a;
    }
    if (best) [X, y, Z] = best;
  }
  let g = y; while (g > 1 && area.get(X, g - 1, Z) === 0) g--;
  if (y - g > 3) y = g;
  const under = area.get(X, y - 1, Z);
  if (tree(under) || tree(area.get(X, y, Z))) out.push({ kind: 'spawn', place: 'spawn', type: 'spawn', at: [X, y, Z], what: `you begin up a tree (${name(under)})` });
  else if (under === B.water || area.get(X, y, Z) === B.water) out.push({ kind: 'spawn', place: 'spawn', type: 'spawn', at: [X, y, Z], what: 'you begin in water' });
  else if (!STAND[under]) out.push({ kind: 'spawn', place: 'spawn', type: 'spawn', at: [X, y, Z], what: `you begin on ${name(under)}` });
}

// Slow chunks: generating far above the median
export function slowSpots(area, factor = 5, floor = 40) {
  const ms = area.times.map((t) => t.ms).sort((a, b) => a - b);
  if (ms.length < 12) return [];
  const med = ms[ms.length >> 1];
  return area.times.filter((t) => t.ms > Math.max(med * factor, med + floor)).sort((a, b) => b.ms - a.ms).slice(0, 6)
    .map((t) => ({ kind: 'slow', place: `chunk ${t.cx},${t.cz}`, type: 'chunk', at: [t.cx * CHUNK + 8, col(area.seed, t.cx * CHUNK + 8, t.cz * CHUNK + 8).h + 2, t.cz * CHUNK + 8], what: `generating took ${t.ms.toFixed(0)} ms (median ${med.toFixed(1)} ms)` }));
}

// ---------------------------------------------------------------- one world
export function sweepWorld({ recipe = null, era = null, land = 4, seed = 9001, deep = false, fix = false, realms = null, dungeons = null, log = () => {} } = {}) {
  const G = worldGen({ recipe, era, land });
  const area = new Area(seed, G, { fix });
  const label = (era ? `era ${era}` : `recipe ${recipe}`) + (fix && LAND_MAX < FIXED_LAND ? ' (fixed)' : '');
  const issues = [];
  const P = placesOf(area, deep ? { settlements: 9, big: 5, small: 8, wonders: 5, giants: 6, realms: 6, dungeons: 6, radius: 8, eraOnly: era } : { settlements: era ? 3 : 2, big: 1, small: 2, wonders: 1, realms: era ? 0 : 1, dungeons: era ? 2 : 1, radius: era ? 7 : 5, eraOnly: era, ...(realms != null ? { realms } : {}), ...(dungeons != null ? { dungeons } : {}) });
  const counts = { settlements: P.settlements.length, big: P.big.length, small: P.small.length, wonders: P.wonders.length, giants: P.giants.length, realms: P.realms.length, dungeons: P.dungeons.length };
  sweepSpawn(area, issues);
  const meshMs = [];
  const tally = (t0, what) => log(`  ${what} ${(cpuMs() - t0).toFixed(0)} ms`);
  for (const s of P.settlements) {
    const t0 = cpuMs();
    sweepPlace(area, s, 'settlement', issues);
    issues.push(...borderCuts(area, s));
    meshMs.push(area.mesh(Math.floor(s.x / CHUNK), Math.floor(s.z / CHUNK)));
    tally(t0, `${s.name} (${s.kindName}, ${s.size})`);
  }
  for (const s of P.big) { const t0 = cpuMs(); sweepPlace(area, s, 'big', issues); meshMs.push(area.mesh(Math.floor(s.x / CHUNK), Math.floor(s.z / CHUNK))); tally(t0, `${s.name || s.kind} (${s.kind})`); }
  for (const s of P.giants) { const t0 = cpuMs(); sweepPlace(area, s, 'big', issues); meshMs.push(area.mesh(Math.floor((s.x0 + s.x1) / 2 / CHUNK), Math.floor((s.z0 + s.z1) / 2 / CHUNK))); tally(t0, `${s.name} (${s.kindName})`); }
  for (const s of P.realms) { const t0 = cpuMs(); sweepRealm(area, s, issues); meshMs.push(area.mesh(Math.floor(s.x / CHUNK), Math.floor(s.z / CHUNK))); tally(t0, `${s.name} (${s.kindName})`); }
  for (const s of P.dungeons) { const t0 = cpuMs(); sweepDungeon(area, s, issues); meshMs.push(area.mesh(Math.floor(s.x / CHUNK), Math.floor(s.z / CHUNK))); tally(t0, `${s.name} (${s.kindName})`); }
  for (const s of P.small) { sweepPlace(area, s, 'small', issues); meshMs.push(area.mesh(s.cx, s.cz)); }
  for (const s of P.wonders) { sweepPlace(area, s, 'wonder', issues); meshMs.push(area.mesh(s.cx, s.cz)); }
  issues.push(...slowSpots(area), ...area.errors);
  // slow meshing
  const sorted = meshMs.slice().sort((a, b) => a - b), med = sorted[sorted.length >> 1] || 0;
  for (const it of issues) Object.assign(it, { seed, recipe, era, land, world: label });
  return { label, seed, recipe, era, land, G, issues, counts, chunks: area.times.length, genMs: area.times.reduce((a, t) => a + t.ms, 0), meshMed: med, meshMax: sorted[sorted.length - 1] || 0, places: P };
}
