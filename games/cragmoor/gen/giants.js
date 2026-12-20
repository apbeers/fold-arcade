// Stage 'giants' (land 4, only in worlds whose recipe asks for them: `giants`, worldgen.js): really big
// builds, from large to colossal. Each is a region's big place, planned whole once (giantRegion, called
// first by sites.js bigSiteBase and cached there and here) and built a chunk at a time (buildGiant): only
// the columns of the chunk being made are touched, straight into its arrays, so a colossal one costs a
// chunk no more than its share.
//
//   citadel  rings of curtain walls with round towers and a gatehouse round a towering keep with turrets
//   pyramid  a stepped pyramid you can climb, a gilded cap, a passage to the treasure chamber inside
//   temple   a columned temple on a stepped podium: colonnade, cella, pediments, a pitched tile roof
//   statue   a giant robed figure on a plinth, one arm raised with a lantern, a gilded crown
//   wall     a great wall across the land, following the hills, with towers and a gatehouse
//   bridge   a great arched bridge over a valley, river or strait, piers and arches, lamps on its parapet
//   ship     a huge ship at anchor in deep water: hull, decks, cabins, masts and sails
//   ruins    a vast ruined arena: tiers of seats, broken outer arches, rubble
//
// Scale (the recipe's giants.scale): 1 large, 2 huge, 3 colossal. Land builds stand on a terrace cut and
// filled from the ground round them (a slope of one block a block out to TERRACE), never floating; the wall
// and the bridge follow the land and stand on it. A world without `giants` never reaches any of this: its
// chunks are what they always were (bots/cragmoor-giants.mjs, and the land hashes in cragmoor-biomes.mjs).

import { hash2, rng } from '../noise.js';
import { CHUNK, SEA, HEIGHT, B, WOOL0 } from '../defs.js';
import { col, REGION, bigSitesTouching, placeName } from '../sites.js';
import { onGenChange } from '../worldgen.js';
import { groupOf } from '../eras/index.js';
import { cityNear } from './settlements.js';
import { spawnPoint } from '../libraries.js';
import { IDX } from './chunk.js';

export const GIANT_KINDS = ['citadel', 'pyramid', 'temple', 'statue', 'wall', 'bridge', 'ship', 'ruins'];
export const GIANT_NAMES = { citadel: 'citadel', pyramid: 'pyramid', temple: 'temple', statue: 'statue', wall: 'wall', bridge: 'bridge', ship: 'ship', ruins: 'ruined arena' };
export const GIANT_ABOUT = {
  citadel: 'a great castle: rings of walls and towers round a towering keep',
  pyramid: 'a stepped pyramid with a treasure chamber inside',
  temple: 'a columned temple on a stepped podium',
  statue: 'a giant statue on a plinth',
  wall: 'a great wall across the land, with towers and a gate',
  bridge: 'a great arched bridge over a valley or water',
  ship: 'a huge ship at anchor in deep water',
  ruins: 'a vast ruined arena',
};
export const SCALE_WORDS = ['', 'Great', 'Huge', 'Colossal'];
const SC = [0, 1, 1.45, 2];         // size by scale
const TERRACE = 10;                 // how far round a land build its ground is shaped
const span = 8 * CHUNK;              // a region (sites.js REGION), in blocks

const cells = new Map();
onGenChange((seed) => { for (const k of [...cells.keys()]) if (k.startsWith(`${seed}:`)) cells.delete(k); });

// ---------------------------------------------------------------- where they go
// Giants are planned on a grid of 3 x 3 regions, one at most in each, in its middle region; one reaches at
// most a region past its own. Never near a city or where you begin (nor Emberhold: sites.js bigSite).
function cellGiant(seed, gx, gz, G) {
  const key = `${seed}:${gx},${gz}`;
  if (cells.has(key)) return cells.get(key);
  if (cells.size > 600) cells.clear();
  let s = null;
  const gg = G.giants;
  if (gg && hash2(seed + 701, gx, gz) < Math.min(0.85, 0.28 * gg.n)) {
    const rx = gx * 3 + 1, rz = gz * 3 + 1;
    if (!cityNear(seed, rx, rz, 2, G)) {
      // the kinds by weight, in an order of their own for this cell; each tried where the land suits it
      const list = GIANT_KINDS.map((k) => [k, gg.k[k] || 0]).filter(([, w]) => w > 0);
      const r = rng((seed ^ Math.imul(gx, 48271) ^ Math.imul(gz, 69621) ^ 0x61a7) | 0);
      const order = [];
      while (list.length) {
        let t = r() * list.reduce((a, [, w]) => a + w, 0), i = 0;
        for (; i < list.length - 1; i++) if ((t -= list[i][1]) < 0) break;
        order.push(list.splice(i, 1)[0][0]);
      }
      for (const kind of order.slice(0, 3)) { s = FIND[kind](seed, rx, rz, gg.s, r, G); if (s) { s = finish(seed, rx, rz, kind, gg.s, s); break; } }
      if (s) {
        const [sx, , sz] = spawnPoint(seed);
        if (sx > s.x0 - 40 && sx < s.x1 + 40 && sz > s.z0 - 40 && sz < s.z1 + 40) s = null;
        // (Emberhold, which chooses its ground by these regions, is kept clear of it by sites.js bigSite)
      }
    }
  }
  cells.set(key, s);
  return s;
}
const cellOf = (r) => Math.floor(r / 3);
// The region's giant (its home region), or undefined.
export function giantRegion(seed, rx, rz, G) {
  if (!G?.giants) return undefined;
  const s = cellGiant(seed, cellOf(rx), cellOf(rz), G);
  return s && s.rx === rx && s.rz === rz ? s : undefined;
}
// Does a big place planned for region (rx, rz) overlap a giant from a neighbouring region? (sites.js drops it)
export function giantOverlaps(seed, rx, rz, site, G) {
  if (!G?.giants || !site || site.deep) return false;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dz) continue;
    const g = giantRegion(seed, rx + dx, rz + dz, G);
    if (g && g.x0 <= site.x1 && g.x1 >= site.x0 && g.z0 <= site.z1 && g.z1 >= site.z0) return true;
  }
  return false;
}
// Trees and plants stay off it (sites.js siteClear).
export function giantClear(g, x, z) { return x >= g.x0 && x <= g.x1 && z >= g.z0 && z <= g.z1 && (g.dist ? g.dist(x, z) <= TERRACE : true); }
// What chest is at (x, y, z) in it, if any.
export function giantChestKind(g, x, y, z) { const c = g.chests.find((q) => q[0] === x && q[1] === y && q[2] === z); return c ? c[3] : null; }

function finish(seed, rx, rz, kind, scale, s) {
  const base = placeName(seed, 'village', s.x, s.z);
  const noun = GIANT_NAMES[kind];
  const g = {
    kind: 'giant', giant: kind, scale, key: `giant:${rx},${rz}`, rx, rz,
    name: `${base} ${kind === 'ruins' ? 'Arena' : noun[0].toUpperCase() + noun.slice(1)}`, kindName: `${SCALE_WORDS[scale]} ${noun}`,
    r: Math.round(Math.max(s.x1 - s.x0, s.z1 - s.z0) / 2), ...s,
  };
  g.chests = chestsOf(g);
  return g;
}
// Its chests ([x, y, z, kind of chest]), worked out with the plan (siteChestKind asks before it's built).
function chestsOf(g) {
  const s = g.scale, { x, z, y } = g;
  switch (g.giant) {
    case 'citadel': {
      const K = Math.round(7 * SC[s]), top = Math.min(HEIGHT - 14, y + Math.round(22 * SC[s])), fl = y + 6 * Math.floor((top - 3 - y) / 6);
      return [[x + K - 2, y + 1, z - K + 2, 'castle'], [x + 1, fl + 1, z, 'castle_vault']];
    }
    case 'pyramid': { const cr = 2 + s * 2; return [[x, y + 1, z + cr - 1, 'temple_vault'], [x - 1, y + 1, z + cr - 1, 'temple'], [x + 1, y + 1, z + cr - 1, 'temple']]; }
    case 'temple': { const pod = 2 + s, py = y + pod; return [g.ax ? [x - g.H + pod + 6 + s, py + 1, z, 'temple_vault'] : [x, py + 1, z - g.Hz + pod + 6 + s, 'temple_vault']]; }
    case 'statue': { const f = g.face, b = g.p; const [a2, b2] = f === 0 ? [0, b] : f === 1 ? [-b, 0] : f === 2 ? [0, -b] : [b, 0]; return [[x + a2, y + 2, z + b2, 'temple']]; }
    case 'ship': { const cu = Math.round(-g.Ls * 0.8), deck = SEA - g.draft + g.D; return [[g.ax ? x + cu : x, deck + 1, g.ax ? z : z + cu, 'wreck']]; }
    case 'ruins': return [[x, y - 1, z, 'city_vault']];
    default: return [];
  }
}

// Land for a land build of half-size H round (x, z): dry, not too steep; its ground level (the median).
function landAt(seed, x, z, H, maxRise = 16) {
  const hs = [];
  let wet = 0;
  for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
    const c = col(seed, Math.round(x + a * H / 2), Math.round(z + b * H / 2));
    if (c.h < c.wl) wet++;
    hs.push(c.h);
  }
  hs.sort((p, q) => p - q);
  const y = hs[12];
  if (wet > 3 || hs[22] - hs[2] > maxRise || y <= SEA || y > HEIGHT - 40) return null;
  return { y, kind: col(seed, x, z).kind };
}
// a few spots round the region's middle
const spots = (seed, rx, rz, salt) => [0, 1, 2, 3].map((t) => [
  Math.round((rx + 0.5) * span + (t ? (hash2(seed + salt + t * 13, rx, rz) - 0.5) * 32 : 0)),
  Math.round((rz + 0.5) * span + (t ? (hash2(seed + salt + t * 17, rz, rx) - 0.5) * 32 : 0)),
]);
// A square (or round) land build: its bounds with the terrace, and dist(x, z): 0 inside, else how far out.
function landSite(seed, rx, rz, salt, H, maxRise, round = false, Hz = H) {
  for (const [x, z] of spots(seed, rx, rz, salt)) {
    const L = landAt(seed, x, z, Math.max(H, Hz), maxRise);
    if (!L) continue;
    const dist = round
      ? (X, Z) => { const e = Math.hypot((X - x) / H, (Z - z) / Hz); return e <= 1 ? 0 : (e - 1) * Math.min(H, Hz); }
      : (X, Z) => Math.max(0, Math.abs(X - x) - H, Math.abs(Z - z) - Hz);
    return { x, z, y: L.y, land: groupOf(L.kind), H, Hz, x0: x - H - TERRACE, z0: z - Hz - TERRACE, x1: x + H + TERRACE, z1: z + Hz + TERRACE, dist };
  }
  return null;
}

// Land 6's great wall, planned for a fraction of the cost (it was the dearest plan of all, felt as a pause when
// the first chunk near one was made): the ground along it read every WALL_STEP blocks, not every block, giving
// up as soon as too much of it is water, then smoothed and spread back over every block.
const WALL_STEP = 4;
function wall6(seed, rx, rz, Lh, t, hw, r) {
  const n = Math.ceil(2 * Lh / WALL_STEP);
  for (const [x, z] of spots(seed, rx, rz, 751)) for (const ax of r() < 0.5 ? [true, false] : [false, true]) {
    const gs = new Float64Array(n + 1);
    let wet = 0, ok = true;
    for (let k = 0; k <= n; k++) {
      const u = Math.min(Lh, -Lh + k * WALL_STEP), c = col(seed, ax ? x + u : x, ax ? z : z + u);
      gs[k] = Math.max(c.h, c.wl - 1);
      if (c.h < c.wl && ++wet > n * 0.5) { ok = false; break; }
    }
    if (!ok) continue;
    const sm = new Float64Array(n + 1);
    for (let k = 0; k <= n; k++) { let m = 0, c = 0; for (let j = Math.max(0, k - 2); j <= Math.min(n, k + 2); j++) { m += gs[j]; c++; } sm[k] = m / c; }
    const tops = [];
    for (let u = -Lh; u <= Lh; u++) { const f = (u + Lh) / WALL_STEP, k = Math.min(n - 1, Math.floor(f)), a = Math.min(1, f - k); tops.push(Math.round(sm[k] * (1 - a) + sm[k + 1] * a) + hw); }
    if (Math.max(...tops) > HEIGHT - 10) continue;
    return { x, z, y: tops[Lh] - hw, ax, Lh, t, hw, tops, x0: x - (ax ? Lh : t) - 6, x1: x + (ax ? Lh : t) + 6, z0: z - (ax ? t : Lh) - 6, z1: z + (ax ? t : Lh) + 6, dist: (X, Z) => Math.max(0, Math.abs(X - x) - (ax ? Lh : t), Math.abs(Z - z) - (ax ? t : Lh)) };
  }
  return null;
}

const FIND = {
  citadel: (seed, rx, rz, s) => { const H = Math.round(30 * SC[s]); const g = landSite(seed, rx, rz, 711, H, 14); return g && g.y + Math.round(24 * SC[s]) < HEIGHT - 4 ? g : null; },
  pyramid: (seed, rx, rz, s) => {
    let H = Math.round(26 * SC[s]);
    const g = landSite(seed, rx, rz, 721, H, 12);
    if (!g) return null;
    g.top = Math.min(H, HEIGHT - 6 - g.y);           // (a pyramid too tall for the sky is cut flat at the top)
    return g.top >= 12 ? g : null;
  },
  temple: (seed, rx, rz, s, r) => { const L = Math.round(26 * SC[s]), W = Math.round(L * 0.62), ax = r() < 0.5; const g = landSite(seed, rx, rz, 731, ax ? L : W, 12, false, ax ? W : L); if (g) g.ax = ax; return g; },
  statue: (seed, rx, rz, s, r) => {
    const p = Math.round(7 * SC[s]); const g = landSite(seed, rx, rz, 741, p + 2, 10);
    if (!g) return null;
    g.p = p; g.F = Math.min(Math.round(26 * SC[s]), HEIGHT - 8 - g.y - Math.round(5 * SC[s])); g.face = Math.floor(r() * 4);
    return g.F >= 18 ? g : null;
  },
  wall: (seed, rx, rz, s, r, G) => {
    const Lh = Math.round(80 * (1 + (s - 1) * 0.37)), t = 4 + s, hw = 6 + s * 3;
    if ((G?.v ?? 4) >= 6) return wall6(seed, rx, rz, Lh, t, hw, r);
    for (const [x, z] of spots(seed, rx, rz, 751)) for (const ax of r() < 0.5 ? [true, false] : [false, true]) {
      const tops = [], gs = [];
      let wet = 0;
      for (let u = -Lh; u <= Lh; u++) { const c = col(seed, ax ? x + u : x, ax ? z : z + u); gs.push(Math.max(c.h, c.wl - 1)); if (c.h < c.wl) wet++; }
      if (wet > Lh * 0.5) continue;
      for (let i = 0; i < gs.length; i++) { let m = 0, n = 0; for (let j = Math.max(0, i - 6); j <= Math.min(gs.length - 1, i + 6); j++) { m += gs[j]; n++; } tops.push(Math.round(m / n) + hw); }
      if (Math.max(...tops) > HEIGHT - 10) continue;
      return { x, z, y: tops[Lh] - hw, ax, Lh, t, hw, tops, x0: x - (ax ? Lh : t) - 6, x1: x + (ax ? Lh : t) + 6, z0: z - (ax ? t : Lh) - 6, z1: z + (ax ? t : Lh) + 6, dist: (X, Z) => Math.max(0, Math.abs(X - x) - (ax ? Lh : t), Math.abs(Z - z) - (ax ? t : Lh)) };
    }
    return null;
  },
  bridge: (seed, rx, rz, s, r) => {
    const Lh = Math.round(50 * SC[s]), dh = 2 + s;
    for (const [x, z] of spots(seed, rx, rz, 761)) for (const ax of r() < 0.5 ? [true, false] : [false, true]) {
      const at = (u) => col(seed, ax ? x + u : x, ax ? z : z + u);
      const a = at(-Lh), b = at(Lh);
      if (a.h < a.wl || b.h < b.wl) continue;
      const deck = Math.max(a.h, b.h, SEA + 5) + 2;
      if (Math.abs(a.h - b.h) > 8 || deck > HEIGHT - 16) continue;
      let low = 0, hi = -99, wet = 0;
      for (let u = -Lh + 10; u <= Lh - 10; u += 2) { const c = at(u); hi = Math.max(hi, c.h); if (c.h < c.wl) wet++; if (c.h < deck - 8) low++; }
      if (hi > deck - 4 || low < (Lh - 10) * 0.6 || !wet && low < Lh * 0.8) continue;
      const ground = []; for (let u = -Lh; u <= Lh; u++) ground.push(at(u).h);
      return { x, z, y: deck, ax, Lh, dh, deck, ground, land: groupOf(at(0).kind), x0: x - (ax ? Lh : dh) - 3, x1: x + (ax ? Lh : dh) + 3, z0: z - (ax ? dh : Lh) - 3, z1: z + (ax ? dh : Lh) + 3, dist: (X, Z) => Math.max(0, Math.abs(X - x) - (ax ? Lh : dh), Math.abs(Z - z) - (ax ? dh : Lh)) };
    }
    return null;
  },
  ship: (seed, rx, rz, s, r) => {
    const Ls = Math.round(30 * SC[s]), Bh = Math.round(7 * SC[s]), D = 7 + s * 3, draft = Math.round(D * 0.45);
    for (const [x, z] of spots(seed, rx, rz, 771)) {
      const ax = r() < 0.5;
      let ok = true;
      for (const [u, v] of [[0, 0], [-Ls, 0], [Ls, 0], [-Ls, Bh], [Ls, -Bh], [0, Bh], [0, -Bh], [Ls / 2, Bh], [-Ls / 2, -Bh]]) {
        const c = col(seed, Math.round(ax ? x + u : x + v), Math.round(ax ? z + v : z + u));
        if (c.wl - c.h < draft + 2 || c.wl < SEA - 1 || c.wl > SEA) { ok = false; break; }
      }
      if (!ok) continue;
      const hx = ax ? Ls : Bh, hz = ax ? Bh : Ls;
      return { x, z, y: SEA, ax, Ls, Bh, D, draft, masts: s + 1, x0: x - hx - 2, x1: x + hx + 2, z0: z - hz - 2, z1: z + hz + 2, dist: (X, Z) => Math.max(0, Math.abs(X - x) - hx, Math.abs(Z - z) - hz) };
    }
    return null;
  },
  ruins: (seed, rx, rz, s) => { const A = Math.round(30 * SC[s]); return landSite(seed, rx, rz, 781, A, 14, true, Math.round(A * 0.74)); },
};

// ---------------------------------------------------------------- building, a chunk at a time
function writerOf(ctx) {
  const { blocks, meta, x0: X0, z0: Z0 } = ctx;
  const inside = (x, z) => x >= X0 && x < X0 + CHUNK && z >= Z0 && z < Z0 + CHUNK;
  const W = {
    X0, Z0, inside,
    set(x, y, z, id, m = 0) { if (!inside(x, z) || y < 1 || y >= HEIGHT) return; const i = IDX(x - X0, y, z - Z0); blocks[i] = id; meta[i] = m; },
    get(x, y, z) { return inside(x, z) && y >= 0 && y < HEIGHT ? blocks[IDX(x - X0, y, z - Z0)] : -1; },
    col(x, z, y0, y1, id, m = 0) { if (!inside(x, z)) return; for (let y = Math.max(1, y0); y <= Math.min(HEIGHT - 1, y1); y++) { const i = IDX(x - X0, y, z - Z0); blocks[i] = id; meta[i] = m; } },
    // every column of the chunk inside a rectangle
    each(x0, z0, x1, z1, fn) { for (let x = Math.max(x0, X0); x <= Math.min(x1, X0 + 15); x++) for (let z = Math.max(z0, Z0); z <= Math.min(z1, Z0 + 15); z++) fn(x, z); },
    box(x0, y0, z0, x1, y1, z1, id, m = 0) { W.each(x0, z0, x1, z1, (x, z) => W.col(x, z, y0, y1, id, m)); },
  };
  return W;
}
const SOFT_TOP = new Set([B.sand, B.redsand, B.snowturf, B.snow, B.gravel, B.mud]);

// The ground round a land build: cut and filled to y inside, sloping back to the land's own over TERRACE.
function terrace(W, ctx, g, y) {
  W.each(g.x0, g.z0, g.x1, g.z1, (x, z) => {
    const d = Math.ceil(g.dist(x, z));
    if (d > TERRACE) return;
    const c = ctx.colAt(x, z), nat = c.h, wet = c.wl > c.h;
    const target = d === 0 ? y : Math.max(y - d, Math.min(y + d, nat));
    const was = W.get(x, nat, z);
    const top = SOFT_TOP.has(was) && !wet ? was : g.land === 'desert' ? B.sand : g.land === 'snow' ? B.snowturf : B.turf;
    if (target > nat) for (let yy = nat; yy <= target; yy++) W.set(x, yy, z, yy === target ? (target >= c.wl ? top : B.sand) : target - yy > 3 ? B.stone : B.dirt);
    else if (target < nat) { for (let yy = target + 1; yy <= nat + 14; yy++) W.set(x, yy, z, yy < c.wl ? B.water : 0); W.set(x, target, z, target >= c.wl ? top : B.sand); }
    if (d <= 1) for (let yy = target + 1; yy <= target + 14; yy++) if (yy >= c.wl) W.set(x, yy, z, 0);
    // solid under the floor (a cave beneath it)
    if (d === 0) for (let yy = target - 1; yy > target - 6 && yy > 1; yy--) { const b = W.get(x, yy, z); if (b === 0 || b === B.water) W.set(x, yy, z, B.stone); }
  });
}

// Materials by the land a build stands in.
function stoneOf(land) {
  if (land === 'desert') return { wall: B.sandstone, worn: B.sandstone, dark: B.mudbrick, trim: B.giltstone, roof: B.rooftile, floor: B.sandstone };
  if (land === 'snow') return { wall: B.stonebrick, worn: B.rubble, dark: B.granite, trim: B.marble, roof: B.slatetile, floor: B.flagstone };
  if (land === 'jungle') return { wall: B.stonebrick, worn: B.mossrubble, dark: B.mossrubble, trim: B.jade, roof: B.jadetile, floor: B.cobbles };
  return { wall: B.stonebrick, worn: B.mossrubble, dark: B.rubble, trim: B.marble, roof: B.slatetile, floor: B.cobbles };
}
const worn = (seed, M, x, y, z, p = 0.1) => (hash2(seed + 977 + y * 31, x, z) < p ? M.worn : M.wall);

// A round tower: wall ring of radius R from y0 to y1, floors every 6, crenels, a pointed roof (cone) or open.
function tower(W, seed, M, cx, cz, R, y0, y1, roof = true) {
  W.each(cx - R - 1, cz - R - 1, cx + R + 1, cz + R + 1, (x, z) => {
    const d = Math.hypot(x - cx, z - cz);
    if (d > R + 0.5) return;
    const ring = d > R - 0.9;
    for (let y = y0; y <= y1; y++) {
      if (ring) W.set(x, y, z, worn(seed, M, x, y, z));
      else W.set(x, y, z, (y - y0) % 6 === 0 || (!roof && y === y1) ? B.ashplanks : 0);   // floors; an open top's walk
    }
    // slit windows
    if (ring && (Math.abs(x - cx) < 1 || Math.abs(z - cz) < 1)) for (let y = y0 + 3; y < y1 - 2; y += 6) W.set(x, y, z, B.glass);
    if (ring) { if ((x + z) % 2 === 0) W.set(x, y1 + 1, z, M.wall); }
    if (!ring && Math.round(x - cx) === 0 && Math.round(z - cz) === -(R - 1)) for (let y = y0 + 1; y <= y1; y++) W.set(x, y, z, B.ladder, 0);
    if (roof) { const h = Math.round((R + 1 - d) * 1.6); for (let y = y1 + 2; y <= y1 + 1 + h; y++) W.set(x, y, z, M.roof); }
  });
  if (!roof) W.set(cx, y1 + 1, cz, B.torch);
  else { W.set(cx, y1 + 2 + Math.round((R + 1) * 1.6), cz, B.fence); W.set(cx, y1 + 3 + Math.round((R + 1) * 1.6), cz, WOOL0 + 4); }   // the pole on the roof's tip
}

// A straight curtain wall (rectangle ring of half-size h round (x, z)), thickness t, from ground to top.
function curtain(W, seed, M, g, x, z, h, t, top, gateSide = 2, gateW = 3) {
  W.each(x - h, z - h, x + h, z + h, (X, Z) => {
    const e = Math.max(Math.abs(X - x), Math.abs(Z - z));
    if (e > h || e <= h - t) return;
    const inner = e === h - t + 1, outer = e === h;
    // the gate: an opening through the wall on one side
    const along = gateSide === 0 || gateSide === 2 ? X - x : Z - z, side = gateSide === 0 ? Z < z - h + t : gateSide === 2 ? Z > z + h - t : gateSide === 1 ? X > x + h - t : X < x - h + t;
    const gate = side && Math.abs(along) <= gateW;
    for (let y = g.y + 1; y <= top; y++) W.set(X, y, Z, gate && y <= g.y + gateW * 2 ? 0 : worn(seed, M, X, y, Z, 0.08));
    if (gate) W.set(X, g.y, Z, M.floor);
    if (outer || inner) { if ((X + Z) % 2 === 0) W.set(X, top + 1, Z, M.wall); else if (outer && (X * 7 + Z * 3) % 12 === 0) W.set(X, top + 1, Z, B.torch); }
  });
}

const BUILD = {
  citadel(W, ctx, g) {
    const s = g.scale, M = stoneOf(g.land), seed = ctx.seed, x = g.x, z = g.z, H = g.H;
    terrace(W, ctx, g, g.y);
    const wallTop = g.y + Math.round(9 * SC[s]), t = 2 + s;
    // the courtyard
    W.each(x - H, z - H, x + H, z + H, (X, Z) => { if (hash2(seed + 991, X, Z) < 0.5) W.set(X, g.y, Z, M.floor); });
    curtain(W, seed, M, g, x, z, H, t, wallTop, 2, 2 + s);
    const R = 3 + s;
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) tower(W, seed, M, x + a * (H - 1), z + b * (H - 1), R, g.y + 1, wallTop + 5);
    // towers along the sides (huge and colossal) and flanking the gate
    if (s >= 2) for (const [a, b] of [[0, -1], [-1, 0], [1, 0]]) tower(W, seed, M, x + a * (H - 1), z + b * (H - 1), R - 1, g.y + 1, wallTop + 3);
    for (const a of [-1, 1]) tower(W, seed, M, x + a * (3 + s + R), z + H - 1, R - 1, g.y + 1, wallTop + 4, false);
    // the inner ward
    const I = Math.round(H * 0.58);
    if (s >= 2) {
      curtain(W, seed, M, g, x, z, I, t - 1, wallTop + 4, 2, 2);
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) tower(W, seed, M, x + a * (I - 1), z + b * (I - 1), R - 1, g.y + 1, wallTop + 8);
    }
    // the keep: a tall square tower with corner turrets
    const K = Math.round(7 * SC[s]), top = Math.min(HEIGHT - 14, g.y + Math.round(22 * SC[s]));
    W.each(x - K, z - K, x + K, z + K, (X, Z) => {
      const e = Math.max(Math.abs(X - x), Math.abs(Z - z)), ring = e === K, door = Z === z + K && Math.abs(X - x) <= 1;
      for (let y = g.y + 1; y <= top; y++) {
        if (ring) W.set(X, y, Z, door && y <= g.y + 3 ? 0 : (y - g.y) % 6 === 3 && (Math.abs(X - x) % 4 === 2 || Math.abs(Z - z) % 4 === 2) && e === K && Math.abs(X - x) < K && Math.abs(Z - z) < K ? B.glass : worn(seed, M, X, y, Z, 0.05));
        else W.set(X, y, Z, (y - g.y) % 6 === 0 ? B.ashplanks : 0);
      }
      if (ring && (X + Z) % 2 === 0) W.set(X, top + 1, Z, M.wall);
      if (!ring && X === x - K + 1 && Z === z) for (let y = g.y + 1; y <= top; y++) W.set(X, y, Z, B.ladder, 3);
      if (!ring && (X === x - K + 2 || X === x + K - 2) && Z === z - K + 2) for (let y = g.y + 6; y <= top; y += 6) W.set(X, y + 1, Z, B.lantern);
    });
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) tower(W, seed, M, x + a * K, z + b * K, 2, top - 6, top + 4);
    // a road from the gate to the keep, its chests
    W.each(x - 1, z + K + 1, x + 1, z + H, (X, Z) => W.set(X, g.y, Z, B.path));
    for (const c of g.chests) W.set(c[0], c[1], c[2], B.chest);
  },
  pyramid(W, ctx, g) {
    const s = g.scale, seed = ctx.seed, x = g.x, z = g.z, H = g.H, y = g.y;
    const M = g.land === 'desert' ? { a: B.sandstone, b: B.ochreplaster, cap: B.giltstone } : g.land === 'jungle' ? { a: B.mossrubble, b: B.stonebrick, cap: B.jade } : { a: B.sandstone, b: B.mudbrick, cap: B.giltstone };
    terrace(W, ctx, g, y);
    const ch = 3 + s, cr = 2 + s * 2;          // the chamber's height and half-size
    W.each(x - H, z - H, x + H, z + H, (X, Z) => {
      const d = Math.max(Math.abs(X - x), Math.abs(Z - z)), h = Math.min(H - d, g.top);
      const tunnel = Math.abs(X - x) <= 1 && Z < z;
      for (let yy = y + 1; yy <= y + h; yy++) {
        const k = yy - y;
        let id = H - k <= 3 + s ? M.cap : k % 5 === 0 ? M.b : M.a;
        if (tunnel && yy <= y + 4) id = 0;                                             // the passage in
        if (d <= cr && yy <= y + ch) id = d === cr ? B.relief : yy === y + ch ? M.cap : 0;     // the chamber
        W.set(X, yy, Z, id);
      }
      if (d < cr) W.set(X, y, Z, B.giltstone);
      if (tunnel && Math.abs(X - x) === 1 && (z - Z) % 6 === 0 && d > cr && h >= 6) W.set(X, y + 3, Z, B.torch);   // on the passage's wall
    });
    // the entrance's frame, the chamber's treasure and lamps
    W.each(x - 2, z - H - 1, x + 2, z - H + 1, (X, Z) => { if (Math.abs(X - x) === 2) for (let yy = y + 1; yy <= y + 5; yy++) W.set(X, yy, Z, B.glyphstone); });
    for (const c of g.chests) W.set(c[0], c[1], c[2], B.chest);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) W.set(x + a * (cr - 1), y + 1, z + b * (cr - 1), B.lantern);
  },
  temple(W, ctx, g) {
    const s = g.scale, seed = ctx.seed, x = g.x, z = g.z, hx = g.H, hz = g.Hz, ax = g.ax;
    const M = g.land === 'desert' ? { base: B.sandstone, col: B.column, top: B.ochreplaster, roof: B.rooftile, floor: B.marble } : g.land === 'jungle' ? { base: B.mossrubble, col: B.column, top: B.marblebrick, roof: B.jadetile, floor: B.marblebrick } : { base: B.marblebrick, col: B.column, top: B.marble, roof: B.rooftile, floor: B.marble };
    terrace(W, ctx, g, g.y);
    const pod = 2 + s, py = g.y + pod;              // the podium, stepped all round
    const colH = Math.round(9 * SC[s]), ent = py + colH + 1, ridgeUp = Math.round(Math.min(hx, hz) * 0.5);
    const top = Math.min(HEIGHT - 4, ent + 2 + ridgeUp);
    W.each(x - hx, z - hz, x + hx, z + hz, (X, Z) => {
      const ex = hx - Math.abs(X - x), ez = hz - Math.abs(Z - z), e = Math.min(ex, ez);     // how far in from the edge
      const stepTop = g.y + Math.min(pod, e + 1);
      for (let y = g.y + 1; y <= stepTop; y++) W.set(X, y, Z, y === stepTop ? M.floor : M.base);
      if (e < pod) return;
      const ie = e - pod;                                  // from the podium's edge
      // colonnade: columns every 3 along the edge, one in from it
      const along = ax ? X - x : Z - z, across = ax ? Z - z : X - x;
      const colEdge = ie === 1 && ((ex - pod === 1 ? Math.abs(across) : Math.abs(along)) % 3 === 0);
      if (colEdge) for (let y = py + 1; y <= py + colH; y++) W.set(X, y, Z, y === py + colH ? M.top : M.col);
      // the cella: walls inside the colonnade, a door on the front
      const cellaE = ie === 4 + s;
      if (cellaE) {
        const front = (ax ? X - x : Z - z) > 0 && Math.abs(across) <= 1 + (s > 1 ? 1 : 0);
        for (let y = py + 1; y <= py + colH; y++) W.set(X, y, Z, front && y <= py + 4 ? 0 : M.base);
      }
      // the entablature over everything inside the edge, and the roof: pitched along the long axis
      if (ie >= 1) {
        W.set(X, py + colH + 1, Z, M.top);
        const halfAcross = (ax ? hz : hx) - pod - 1, run = halfAcross - Math.abs(across);
        const rise = Math.round(run * ridgeUp / Math.max(1, halfAcross));
        const ends = Math.abs(along) >= (ax ? hx : hz) - pod - 1;
        for (let y = ent + 1; y <= Math.min(top, ent + 1 + rise); y++) W.set(X, y, Z, y === Math.min(top, ent + 1 + rise) || ends ? (ends ? M.top : M.roof) : 0);
      }
      if (ie > 4 + s && ie % 6 === 3 && Math.abs(across) % 6 === 3) W.set(X, py + 1, Z, B.lantern);
    });
    for (const c of g.chests) W.set(c[0], c[1], c[2], B.chest);
    W.set(x, py + 1, z, B.giltstone); W.set(x, py + 2, z, B.lantern);
  },
  statue(W, ctx, g) {
    const s = g.scale, x = g.x, z = g.z, p = g.p, F = g.F, u = F / 26;
    terrace(W, ctx, g, g.y);
    const ph = Math.round(4 * SC[s]), y0 = g.y + ph;
    // the plinth, stepped, with a carved band
    W.each(x - p, z - p, x + p, z + p, (X, Z) => {
      const e = p - Math.max(Math.abs(X - x), Math.abs(Z - z));
      const h = Math.min(ph, e + 1);
      for (let y = g.y + 1; y <= g.y + h; y++) W.set(X, y, Z, y === g.y + ph - 1 && e === ph - 1 ? B.relief : B.stonebrick);
    });
    // the figure, facing one way: the frame turns (a, b) local to world
    const f = g.face, rot = (a, b) => (f === 0 ? [a, b] : f === 1 ? [-b, a] : f === 2 ? [-a, -b] : [b, -a]);
    const R = Math.ceil(6 * u) + 2;
    W.each(x - R, z - R, x + R, z + R, (X, Z) => {
      const dx = X - x, dz = Z - z;
      // local: a across the figure, b toward its front
      const [a, b] = f === 0 ? [dx, dz] : f === 1 ? [dz, -dx] : f === 2 ? [-dx, -dz] : [-dz, dx];
      for (let k = 1; k <= F + Math.ceil(6 * u); k++) {
        const y = y0 + k, t = k / F;
        let id = 0;
        const ell = (ra, rb) => (a / ra) ** 2 + (b / rb) ** 2 <= 1;
        if (t < 0.55) { const q = t / 0.55; if (ell((4.4 - 1.4 * q) * u, (3.1 - 0.7 * q) * u)) id = (k + Math.round(a)) % 7 === 0 ? B.marble : B.marblebrick; }
        else if (t < 0.78) { if (ell(3.2 * u, 2.2 * u)) id = B.marblebrick; if (t > 0.7 && ell(4.6 * u, 2.0 * u)) id = B.marblebrick; }
        else if (t < 0.82) { if (ell(1.3 * u, 1.3 * u)) id = B.marble; }
        else if (t < 0.98) { const c = (t - 0.9) * F; if (a * a + b * b + c * c <= (2.1 * u) ** 2) id = B.marble; if (id && b > 1.5 * u && Math.abs(Math.abs(a) - 0.8 * u) < 0.6 && Math.abs(c - 0.3 * u) < 0.6) id = B.basalt; }
        // the crown: a band round the top of the head, points rising from it
        if (t >= 0.94 && t < 1.03) { const rr = Math.hypot(a, b); if (rr <= 2.2 * u && rr > 1.2 * u && (Math.round(a * 3 + b * 5) % 2 === 0 || t < 0.99)) id = B.giltstone; }
        // the right arm raised (a lantern held high), the left down by the side
        const ra = Math.hypot(a - 4.2 * u, b), la = Math.hypot(a + 3.9 * u, b);
        if (t >= 0.7 && t <= 1.12 && ra <= 1.05 * u) id = t > 1.06 ? B.giltstone : B.marblebrick;
        if (t >= 0.45 && t <= 0.76 && la <= 0.95 * u) id = B.marblebrick;
        if (id) W.set(X, y, Z, id);
      }
    });
    const [la, lb] = rot(Math.round(4.2 * u), 0);
    const lk = y0 + Math.round(1.13 * F);
    W.set(x + la, Math.min(HEIGHT - 1, lk), z + lb, B.lantern);
    // torches at the plinth's corners
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) W.set(x + a * (p - 1), g.y + Math.min(ph, 2) + 1, z + b * (p - 1), B.torch);
    for (const c of g.chests) W.set(c[0], c[1], c[2], B.chest);
  },
  wall(W, ctx, g) {
    const s = g.scale, M = stoneOf(ctx.colAt(g.x, g.z).kind != null ? groupOf(ctx.colAt(g.x, g.z).kind) : 'temperate'), seed = ctx.seed;
    const { x, z, ax, Lh, t, tops } = g, ht = t >> 1, tw = 3 + (s > 1 ? 1 : 0), every = 28;
    W.each(g.x0, g.z0, g.x1, g.z1, (X, Z) => {
      const u = ax ? X - x : Z - z, v = ax ? Z - z : X - x;
      if (Math.abs(u) > Lh) return;
      const top = tops[u + Lh], c = ctx.colAt(X, Z), ground = Math.max(1, Math.min(c.h, c.wl - 1) - 2);
      const nearT = Math.round(u / every) * every, tu = Math.abs(u - nearT) <= tw, tv = Math.abs(v) <= ht + 2;
      const towerHere = tu && tv;
      if (Math.abs(v) > ht && !towerHere) return;
      const gate = Math.abs(u) <= 2 && Math.abs(v) <= ht + 2;
      const T = towerHere ? top + 5 : top;
      for (let y = ground; y <= T; y++) W.set(X, y, Z, gate && y > top - g.hw && y <= top - g.hw + 5 ? 0 : worn(seed, M, X, y, Z, 0.07));
      if (gate) W.set(X, top - g.hw, Z, M.floor);
      const edge = towerHere ? (Math.abs(u - nearT) === tw || Math.abs(v) === ht + 2) : Math.abs(v) === ht;
      if (edge && (X + Z) % 2 === 0) W.set(X, T + 1, Z, M.wall);
      else if (!edge && towerHere && u === nearT && v === 0) W.set(X, T + 1, Z, B.torch);
      // clear the land right over the wall (no trees or hills poking through its walk)
      for (let y = T + 1 + (edge && (X + Z) % 2 === 0 ? 1 : 0); y <= T + 6; y++) if (W.get(X, y, Z) !== B.torch) W.set(X, y, Z, 0);
    });
  },
  bridge(W, ctx, g) {
    const s = g.scale, seed = ctx.seed, { x, z, ax, Lh, dh, deck } = g, M = stoneOf(g.land);
    const pierEvery = 20 + s * 4, ramp = 8;
    W.each(g.x0, g.z0, g.x1, g.z1, (X, Z) => {
      const u = ax ? X - x : Z - z, v = ax ? Z - z : X - x;
      if (Math.abs(u) > Lh || Math.abs(v) > dh + 1) return;
      const c = ctx.colAt(X, Z), bed = Math.max(1, c.h - 1);
      // the deck's height: level over the span, down to the land at each end
      const endG = g.ground[u + Lh], toEnd = Lh - Math.abs(u);
      const dy = toEnd < ramp ? Math.max(endG + 1, deck - (ramp - toEnd)) : deck;
      // piers and arches between them
      const k = Math.round(u / pierEvery), pu = k * pierEvery, inPier = Math.abs(u - pu) <= 1 + (s > 1 ? 1 : 0) && Math.abs(u) < Lh - ramp;
      const xa = (u - (Math.floor(u / pierEvery) + 0.5) * pierEvery) / (pierEvery / 2);
      const rise = Math.max(0, dy - 2 - (bed + 4));
      const soffit = inPier ? bed : Math.round(dy - 2 - Math.min(rise, pierEvery * 0.45) * (1 - Math.sqrt(Math.max(0, 1 - xa * xa))));
      for (let y = Math.max(bed, Math.min(soffit, dy)); y < dy; y++) W.set(X, y, Z, worn(seed, M, X, y, Z, 0.05));
      for (let y = Math.min(soffit, dy) - 1; y >= bed && y >= soffit - 1 && !inPier; y--) break;
      if (inPier) for (let y = bed - 2; y < dy; y++) W.set(X, y, Z, worn(seed, M, X, y, Z, 0.1));
      W.set(X, dy, Z, Math.abs(v) <= dh - 1 ? B.flagstone : M.wall);
      for (let y = dy + 1; y <= dy + 4; y++) if (Math.abs(v) <= dh) W.set(X, y, Z, 0);
      // the parapet, lamps on it
      if (Math.abs(v) === dh) { W.set(X, dy + 1, Z, M.wall); if (u % 8 === 0) { W.set(X, dy + 2, Z, B.fence); W.set(X, dy + 3, Z, B.lantern); } }
      if (Math.abs(v) === dh + 1) W.set(X, dy, Z, M.wall);
    });
  },
  ship(W, ctx, g) {
    const s = g.scale, { x, z, ax, Ls, Bh, D, draft } = g, wl = SEA, keel = wl - draft, deck = keel + D;
    const plank = [B.ashplanks, WOOD_DARK()], sail = WOOL0, trim = WOOL0 + 4;
    const halfW = (u) => { const q = u / Ls; const bow = q > 0.45 ? Math.sqrt(Math.max(0, 1 - ((q - 0.45) / 0.55) ** 2)) : 1; const stern = q < -0.85 ? 0.85 : 1; return Bh * bow * stern; };
    W.each(g.x0, g.z0, g.x1, g.z1, (X, Z) => {
      const u = ax ? X - x : Z - z, v = ax ? Z - z : X - x;
      if (Math.abs(u) > Ls) return;
      const hw0 = halfW(u);
      const cabin = u < -Ls * 0.6, fore = u > Ls * 0.62;
      const top = deck + (cabin ? 4 : fore ? 2 : 0);
      for (let y = keel; y <= top + 1; y++) {
        const q = (y - keel) / D, hw = hw0 * (0.45 + 0.55 * Math.sqrt(Math.min(1, Math.max(0, q))));
        const av = Math.abs(v);
        if (av > hw + 0.5) continue;
        const shell = av > hw - 1 || y === keel;
        let id;
        if (y === top + 1) id = shell && (u + v) % 2 === 0 ? B.fence : 0;            // the rail
        else if (shell) id = y === deck - 1 || y === keel + 1 ? WOOD_DARK() : plank[(y >> 1) & 1];
        else if (y === deck || y === keel + Math.round(D / 2)) id = B.ashplanks;   // the decks
        else if (cabin && y > deck && y < top) id = Math.abs(u + Ls * 0.6) < 0.5 || av > hw - 2 ? (y === deck + 2 && (u & 1) ? B.glass : WOOD_DARK()) : 0;
        else if (cabin && y === top) id = B.ashplanks;
        else if (fore && y > deck && y <= top) id = Math.abs(u - Ls * 0.62) < 0.5 ? WOOD_DARK() : y === top ? B.ashplanks : 0;
        else id = 0;
        W.set(X, y, Z, id);
      }
      // masts, yards and sails
      for (let m = 0; m < g.masts; m++) {
        const mu = g.masts === 1 ? 0 : Math.round(-Ls * 0.4 + m * Ls * 0.85 / (g.masts - 1));
        const mh = Math.min(HEIGHT - 3 - deck, Math.round((m === Math.floor(g.masts / 2) ? 1 : 0.85) * Ls * 0.9));
        if (u === mu && v === 0) { for (let y = deck; y <= deck + mh; y++) W.set(X, y, Z, B.pinelog); W.set(X, deck + mh + 1, Z, trim); W.set(X, deck + mh + 2, Z, trim); }
        const sw = Math.round(Bh * 1.05);
        if (Math.abs(u - mu) === 1 && Math.abs(v) <= sw) for (const [s0, s1] of [[0.3, 0.55], [0.62, 0.85]]) {
          const y0 = deck + Math.round(mh * s0), y1 = deck + Math.round(mh * s1);
          if (u - mu === 1) for (let y = y0; y <= y1; y++) W.set(X, y, Z, Math.abs(v) <= sw - Math.round((y - y0) * 0.15) ? sail : 0);
          if (u - mu === -1) W.set(X, y1 + 1, Z, B.pinelog);
        }
      }
      if (u === Math.round(-Ls * 0.7) && Math.abs(v) === Math.round(Bh * 0.5)) {
        W.set(X, deck + 3, Z, B.lantern);
        if ((ctx.G?.v ?? 4) >= 6) { W.set(X, deck + 1, Z, B.fence); W.set(X, deck + 2, Z, B.fence); }   // (land 6: on a post; it hung in the air)
      }
    });
    for (const c of g.chests) W.set(c[0], c[1], c[2], B.chest);
    void s;
  },
  ruins(W, ctx, g) {
    const s = g.scale, seed = ctx.seed, x = g.x, z = g.z, A = g.H, Bz = g.Hz, M = stoneOf(g.land);
    terrace(W, ctx, g, g.y);
    const Hs = Math.round(9 * SC[s]);
    W.each(x - A, z - Bz, x + A, z + Bz, (X, Z) => {
      const rho = Math.hypot((X - x) / A, (Z - z) / Bz);
      if (rho > 1) return;
      const ang = Math.atan2((Z - z) / Bz, (X - x) / A), sector = Math.floor((ang + Math.PI) / (Math.PI * 2) * 24);
      const broken = hash2(seed + 1201, sector, g.rx), crumble = broken < 0.35 ? 0.25 + broken : 1;
      if (rho < 0.5) { W.set(X, g.y, Z, rho < 0.03 ? B.relief : B.sand); return; }
      const tier = Math.min(1, (rho - 0.5) / 0.42);
      let h = Math.round(tier * Hs);
      if (rho > 0.95) h = Hs + 4;                                          // the outer wall
      h = Math.round(h * crumble + (crumble < 1 ? hash2(seed + 1203, X, Z) * 2 : 0));
      const arch = rho > 0.95 && crumble === 1 && Math.round((ang + Math.PI) * A * 0.8) % 8 < 3;   // (a fallen stretch has none)
      for (let y = g.y + 1; y <= g.y + h; y++) {
        const k = y - g.y;
        if (arch && k >= 1 && k <= 4) { W.set(X, y, Z, 0); continue; }      // gateways through the outer wall
        W.set(X, y, Z, hash2(seed + 1205 + y, X, Z) < 0.18 ? M.worn : rho > 0.95 ? M.wall : B.marblebrick);
      }
      // rubble where it fell
      if (crumble < 1 && rho > 0.5 && hash2(seed + 1207, X, Z) < 0.12) W.set(X, g.y + h + 1, Z, M.worn);
    });
    for (const c of g.chests) W.set(c[0], c[1], c[2], B.chest);
    void s;
  },
};
let darkId = 0;
function WOOD_DARK() { return darkId || (darkId = B.darkplanks || B.pineplanks); }

// Build every giant touching this chunk.
export function buildGiant(ctx, g) {
  const W = writerOf(ctx);
  BUILD[g.giant](W, ctx, g);
}

export default {
  name: 'giants',
  reads: ['giants'],
  plan: giantRegion,
  chunk(ctx) {
    if (!ctx.G?.giants) return;
    for (const g of bigSitesTouching(ctx.seed, ctx.cx, ctx.cz)) if (g.giant) buildGiant(ctx, g);
  },
};
void TERRACE;
