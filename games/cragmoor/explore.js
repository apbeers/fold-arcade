// The fourth batch of places to discover (sites.js plans and builds them with these), from the seed alone and
// pure, like everything in sites.js (it runs in the world worker too):
//
//   Big places, in regions of 8 x 8 chunks the older places left empty (sites.js bigSite), deep under ground:
//     - buried cities: streets of ruined stone houses, pillars and a plaza with a fountain round a hall of
//       records, lit by their own glowing lamp stones; a spiral stair in a tower climbs to a ruined arch on
//       the surface (and caves often cut into them)
//     - mushroom caverns: a huge cave of giant toadstools, glowcaps on the floor and hanging from the roof,
//       mossy ground, a pool and a forager's camp; a tunnel climbs to the surface
//   Small places, one chunk each (sites.js smallSite, rolls 0.75 up, every other chunk each way so two of them
//   never touch):
//     - ancient temples: a mossy stepped temple in the forests, a sandstone pyramid in the deserts, with a
//       puzzle guarding the vault (temples.js): three levers to set as the carvings over them show, or a lever
//       hidden behind a bookshelf; and a pit of water to fall into
//     - witch huts on stilts at the water's edge: a bubbling cauldron, herbs, a cat, a chest of brews
//     - hot springs in the snow and the highlands: a steaming pool that heals and warms (brews.js)
//     - an island hermit's hut on an island in a lake, with a pier; the hermit trades rare things
//     - sky islands far above the ground: grass, a tree, a waterfall over the edge and a chest; an old
//       pillar with a ladder below shows the way up (the rest you build)
//     - hidden falls: water pouring down a cliff, a little room behind it with a chest
//     - wizards' towers: a spiral stair past a library to the Enchanting Table at the top
//
// Small places are built in a turned frame (landmarks.js frame()) where they have a front.

import { hash2, rng } from './noise.js';
import { CHUNK, HEIGHT, SEA, B, DIRS, GLOW, CARVING, BED0, MEMORIAL, LEAVES } from './defs.js';
import { KINDS } from './furniture.js';
import { CURIOS } from './collect.js';
import { col, flatEnough, placeName, groundUnder } from './sites.js';
import { frame } from './landmarks.js';
import { K } from './land2.js';

const MEADOW = 0, FOREST = 1, DESERT = 2, TUNDRA = 3, HIGH = 4, SHORE = 5, LAKE = 6;
export const EXPLORE_SMALL = ['temple', 'witch', 'spring', 'hermit', 'skyisle', 'falls', 'wizard'];
export const EXPLORE_DEEP = ['city', 'caverns'];

// A piece of furniture or a curio as [block, meta] facing world direction f (furniture.js: meta = kind << 2 | facing).
const piece = (key, f) => { const k = KINDS.find((q) => q.key === key); return [k.blockId, (k.index << 2) | f]; };
const curio = (key, f) => { const c = CURIOS.find((q) => q.key === key); return [c.blockId, (c.index << 2) | f]; };
// Writing through a frame.
function local(w, F) {
  return {
    set(a, y, b, id, m = 0) { const [x, z] = F.R(a, b); w.set(x, y, z, id, m); },
    get(a, y, b) { const [x, z] = F.R(a, b); return w.get(x, y, z); },
  };
}
const boundsOf = (F, a0, b0, a1, b1) => {
  const pts = [F.R(a0, b0), F.R(a1, b0), F.R(a0, b1), F.R(a1, b1)];
  return { x0: Math.min(...pts.map((p) => p[0])), x1: Math.max(...pts.map((p) => p[0])), z0: Math.min(...pts.map((p) => p[1])), z1: Math.max(...pts.map((p) => p[1])) };
};
// Fill under (x, z) from y - 1 down to solid ground (at most `deep` blocks).
function foundation(w, x, y, z, id = B.stone, deep = 40) {
  for (let yy = y - 1; yy > 1 && yy > y - deep; yy--) {
    const b = w.get(x, yy, z);
    if (b !== 0 && b !== B.water && b !== B.tuft && !LEAVES.has(b) && b !== B.snow) break;
    w.set(x, yy, z, id);
  }
}
// The cells round a square of radius rr, in order, starting at (0, -rr) (local north) and going round.
function ringCells(rr) {
  const out = [];
  for (let a = 0; a < rr; a++) out.push([a, -rr]);
  for (let b = -rr; b < rr; b++) out.push([rr, b]);
  for (let a = rr; a > -rr; a--) out.push([a, rr]);
  for (let b = rr; b > -rr; b--) out.push([-rr, b]);
  for (let a = -rr; a < 0; a++) out.push([a, -rr]);
  return out;
}
// A spiral stair round a square: each step half a block above the last (a slab, then a whole block), so it is
// walked up without jumping, and each round climbs 4 * rr blocks, well above your head. set(a, y, b, id).
// Returns the steps' standing heights by cell, for what goes round it.
function spiral(set, rr, yBase, yTop, mat = B.stonebrick, slab = B.stoneslab, start = 0) {
  const ring = ringCells(rr);
  for (let t = 0; t < 4000; t++) {
    const s = t / 2, k = Math.floor(s), half = s !== k;
    const [a, b] = ring[(t + start) % ring.length];
    if (half) set(a, yBase + 1 + k, b, slab); else set(a, yBase + k, b, mat);
    const c0 = half ? yBase + 2 + k : yBase + 1 + k;
    for (let yy = c0; yy < c0 + 3; yy++) set(a, yy, b, 0);
    if (yBase + 1 + s >= yTop) return;
  }
}

// ================================================================ big places, deep down
// A buried city or a mushroom cavern for a region nothing else took, or null.
export function planDeep(seed, rx, rz, REGION) {
  const roll = hash2(seed + 331, rx, rz);
  if (roll < 0.22) return planCity(seed, rx, rz, REGION);
  if (roll < 0.7) return planCaverns(seed, rx, rz, REGION);
  return null;
}
// Somewhere in the region with deep ground everywhere round it (no lake or sea over it).
function deepSpot(seed, rx, rz, REGION, rad, need, salt) {
  for (let t = 0; t < 4; t++) {
    const span = REGION * CHUNK;
    const x = rx * span + 40 + Math.floor(hash2(seed + salt + t * 5, rx, rz) * (span - 80));
    const z = rz * span + 40 + Math.floor(hash2(seed + salt + 1 + t * 5, rx, rz) * (span - 80));
    let lo = Infinity, ok = true;
    for (const [dx, dz] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const c = col(seed, x + dx * rad, z + dz * rad);
      if (c.biome === LAKE || c.biome === SHORE || c.h <= SEA) { ok = false; break; }
      lo = Math.min(lo, c.h);
    }
    if (ok && lo >= need) return { x, z, lo };
  }
  return null;
}

// ---- a buried city
const CITY_R = 26;
function planCity(seed, rx, rz, REGION) {
  const r = rng((seed ^ Math.imul(rx, 3301) ^ Math.imul(rz, 7121) ^ 0xc17e) | 0);
  const y0 = 18 + Math.floor(r() * 5);
  const at = deepSpot(seed, rx, rz, REGION, CITY_R, y0 + 22, 341);
  if (!at) return null;
  const { x, z } = at;
  // houses in the blocks between the streets (not the plaza, the hall or the stair tower)
  const houses = [];
  for (const a of [-17, -8, 8, 17]) for (const b of [-17, -8, 8, 17]) {
    if (Math.hypot(a, b) > 21) continue;
    houses.push({ x: x + a, z: z + b, chest: r() < 0.55, fall: r(), door: Math.abs(a) > Math.abs(b) ? (a > 0 ? 3 : 1) : (b > 0 ? 0 : 2) });
  }
  const stair = { x, z: z + 21 };
  const top = col(seed, stair.x, stair.z).h;
  if (top <= SEA + 1) return null;
  return {
    kind: 'city', key: `city:${rx},${rz}`, name: placeName(seed, 'city', x, z), x, z, y: y0 + 1, floor: y0, r: 22, deep: true,
    x0: x - CITY_R - 1, z0: z - CITY_R - 1, x1: x + CITY_R + 1, z1: z + CITY_R + 1, houses, stair, top,
    hall: { x0: x - 4, z0: z - 22, x1: x + 4, z1: z - 14 }, seed2: Math.floor(r() * 1e9),
  };
}
// The roof of the city's cave over (dx, dz) from its middle: a low dome.
const cityRoof = (s, dx, dz) => { const d = Math.hypot(dx, dz) / CITY_R; return d >= 1 ? -1 : s.floor + 5 + Math.round(5 * Math.sqrt(1 - d * d)); };

export function buildCity(w, s) {
  const { x: X, z: Z, floor: y0 } = s;
  const hv = (x, z, k) => hash2(s.seed2 + k, x, z);
  const xa = Math.max(s.x0, w.X0), xb = Math.min(s.x1, w.X0 + 15), za = Math.max(s.z0, w.Z0), zb = Math.min(s.z1, w.Z0 + 15);
  if (xa > xb || za > zb) return;
  const street = (dx, dz) => Math.abs(dx) <= 1 || Math.abs(dz) <= 1 || (Math.abs(Math.hypot(dx, dz) - 12.5) < 1.2);
  // the cave: a dome over a paved floor, sealed with stone wherever a cave or water would break in
  for (let x = xa; x <= xb; x++) for (let z = za; z <= zb; z++) {
    const dx = x - X, dz = z - Z, top = cityRoof(s, dx, dz);
    if (top < 0) continue;
    for (let y = y0 - 3; y < y0; y++) { const b = w.get(x, y, z); if (b === 0 || b === B.water || b === B.magma) w.set(x, y, z, B.stone); }
    const v = hv(x, z, 1);
    w.set(x, y0, z, street(dx, dz) ? (v < 0.2 ? B.mossrubble : v < 0.3 ? B.rubble : B.stonebrick) : v < 0.5 ? B.mossrubble : v < 0.75 ? B.gravel : B.stone);
    for (let y = y0 + 1; y <= top; y++) w.set(x, y, z, 0);
    for (let y = top + 1; y <= top + 2; y++) { const b = w.get(x, y, z); if (b === 0 || b === B.water || b === B.magma || b === B.sand || b === B.gravel) w.set(x, y, z, B.stone); }
    // hanging moss and the odd glowcap in the roof
    if (v > 0.985) w.set(x, top, z, B.glowcap, GLOW.cap);
  }
  // pillars along the streets, up to the roof, each with a lamp stone
  for (let t = -20; t <= 20; t += 5) for (const o of [-3, 3]) for (const [px, pz] of [[X + t, Z + o], [X + o, Z + t]]) {
    if (!w.inside(px, pz) || Math.abs(t) < 7) continue;
    const top = cityRoof(s, px - X, pz - Z);
    if (top < 0) continue;
    const broken = hv(px, pz, 2) < 0.3 ? 2 + Math.floor(hv(px, pz, 3) * 3) : 99;
    for (let y = y0 + 1; y <= top && y - y0 <= broken; y++) w.set(px, y, pz, y === y0 + 4 ? B.glowcap : hv(px, pz, y) < 0.25 ? B.mossrubble : B.stonebrick, y === y0 + 4 ? GLOW.lamp : 0);
    if (broken < 99) { w.set(px, y0 + 1, pz + 1, B.rubble); w.set(px, y0 + 1, pz, B.glowcap, GLOW.lamp); }
  }
  // the plaza: a patterned floor, a fountain, four lamps
  if (w.touches(X - 6, Z - 6, X + 6, Z + 6)) {
    for (let dx = -5; dx <= 5; dx++) for (let dz = -5; dz <= 5; dz++) w.set(X + dx, y0, Z + dz, (dx + dz) % 2 ? B.sandstone : B.stonebrick);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      if (!dx && !dz) { for (let y = y0 + 1; y <= y0 + 3; y++) w.set(X, y, Z, B.stonebrick); w.set(X, y0 + 4, Z, B.glowcap, GLOW.lamp); continue; }
      w.set(X + dx, y0, Z + dz, B.water); w.set(X + dx, y0 - 1, Z + dz, B.stonebrick);
    }
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) if (Math.max(Math.abs(dx), Math.abs(dz)) === 2) w.set(X + dx, y0 + 1, Z + dz, B.stoneslab);
    for (const [dx, dz] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) { w.set(X + dx, y0 + 1, Z + dz, B.stonebrick); w.set(X + dx, y0 + 2, Z + dz, B.stonebrick); w.set(X + dx, y0 + 3, Z + dz, B.glowcap, GLOW.lamp); }
    w.set(X, y0 + 1, Z + 3, B.memorial, MEMORIAL.city);
  }
  // ruined houses: broken walls, a doorway to the street, a lamp and sometimes a chest
  for (const h of s.houses) {
    if (!w.touches(h.x - 3, h.z - 3, h.x + 3, h.z + 3)) continue;
    const [ddx, ddz] = DIRS[h.door];
    for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
      const x = h.x + dx, z = h.z + dz;
      if (!w.inside(x, z)) continue;
      const edge = Math.max(Math.abs(dx), Math.abs(dz)) === 3;
      w.set(x, y0, z, edge ? B.stonebrick : hv(x, z, 4) < 0.3 ? B.mossrubble : B.oldplanks);
      if (!edge) continue;
      const door = (dx === ddx * 3 && dz === 0 && ddx) || (dz === ddz * 3 && dx === 0 && ddz);
      const tall = 1 + Math.floor(hv(x, z, 5) * (h.fall < 0.4 ? 3 : 5));
      for (let y = y0 + 1; y <= y0 + Math.min(4, tall); y++) {
        if (door && y <= y0 + 2) continue;
        const win = y === y0 + 2 && (Math.abs(dx) === 1 || Math.abs(dz) === 1) && !door;
        w.set(x, y, z, win ? 0 : hv(x, z, y + 6) < 0.3 ? B.mossrubble : B.stonebrick);
      }
    }
    if (h.fall > 0.5) for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) if (hv(h.x + dx, h.z + dz, 9) < 0.6) w.set(h.x + dx, y0 + 5, h.z + dz, B.stoneslab, 1);   // a roof, partly
    w.set(h.x - ddx * 2 + ddz, y0 + 1, h.z - ddz * 2 + ddx, B.glowcap, GLOW.lamp);
    if (h.chest) w.set(h.x - ddx * 2 - ddz, y0 + 1, h.z - ddz * 2 - ddx, B.chest);
    if (hv(h.x, h.z, 10) < 0.5) w.set(h.x + ddz * 2, y0 + 1, h.z + ddx * 2, B.cobweb);
    else w.set(h.x + ddz * 2, y0 + 1, h.z + ddx * 2, B.barrel);
  }
  // the hall of records at the north end: columns, a whole roof, the best chests
  const H = s.hall;
  if (w.touches(H.x0 - 1, H.z0 - 1, H.x1 + 1, H.z1 + 1)) {
    for (let x = H.x0; x <= H.x1; x++) for (let z = H.z0; z <= H.z1; z++) {
      const edge = x === H.x0 || x === H.x1 || z === H.z0 || z === H.z1;
      w.set(x, y0, z, (x + z) % 2 ? B.sandstone : B.stonebrick);
      for (let y = y0 + 1; y <= y0 + 5; y++) {
        if (!edge) { w.set(x, y, z, 0); continue; }
        if (z === H.z1 && Math.abs(x - X) <= 1 && y <= y0 + 3) { w.set(x, y, z, 0); continue; }      // the doors
        w.set(x, y, z, (x === H.x0 || x === H.x1) && (z === H.z0 || z === H.z1) ? B.sandstone : y === y0 + 3 && (x - X) % 3 === 0 ? B.carving : B.stonebrick, y === y0 + 3 && (x - X) % 3 === 0 ? CARVING.sun : 0);
      }
      w.set(x, y0 + 6, z, edge ? B.stonebrick : B.stoneslab);
    }
    for (const dx of [-2, 2]) for (const z of [H.z0 + 2, H.z0 + 5]) { for (let y = y0 + 1; y <= y0 + 5; y++) w.set(X + dx, y, z, B.sandstone); w.set(X + dx, y0 + 3, z, B.glowcap, GLOW.lamp); }
    w.set(X - 1, y0 + 1, H.z0 + 1, B.chest); w.set(X + 1, y0 + 1, H.z0 + 1, B.chest);
    w.set(X, y0 + 1, H.z0 + 1, ...piece('pedestal', 2));
    for (const dx of [-3, 3]) w.set(X + dx, y0 + 1, H.z0 + 1, ...piece('bookshelf', 2));
    w.set(X, y0 + 6, (H.z0 + H.z1) >> 1, B.glowcap, GLOW.lamp);
  }
  // the stair tower in the south: a spiral stair round a pillar, up to a ruined arch on the surface
  const st = s.stair;
  if (w.touches(st.x - 4, st.z - 4, st.x + 4, st.z + 4)) {
    const set = (a, y, b, id, m = 0) => w.set(st.x + a, y, st.z + b, id, m);
    const top = s.top;
    for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) {
      const m = Math.max(Math.abs(a), Math.abs(b));
      for (let y = y0 + 1; y <= top + 3; y++) {
        if (m === 3) { if (!(b === -3 && a === 0 && y <= y0 + 2) && y <= top) set(a, y, b, hv(st.x + a, st.z + b, y) < 0.2 ? B.mossrubble : B.stonebrick); else if (y > top) set(a, y, b, 0); }
        else if (m <= 1) set(a, y, b, y <= top + 1 ? ((y - y0) % 6 === 3 && m === 1 && (a === 0 || b === 0) ? B.glowcap : B.stonebrick) : 0, (y - y0) % 6 === 3 ? GLOW.lamp : 0);
        else set(a, y, b, 0);
      }
      if (m <= 3) set(a, y0, b, B.stonebrick);
    }
    set(0, top + 2, 0, B.glowcap, GLOW.lamp);
    spiral(set, 2, y0, top + 1, B.stonebrick, B.stoneslab, 0);
    // the arch over the top: four mossy pillars with lamps, a broken lintel
    for (const [a, b] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) {
      for (let y = top + 1; y <= top + 4; y++) set(a, y, b, B.mossrubble);
      set(a, top + 5, b, B.glowcap, GLOW.lamp);
      foundation({ get: (x, y, z) => w.get(x, y, z), set: (x, y, z, id) => w.set(x, y, z, id) }, st.x + a, top + 1, st.z + b, B.stone, 8);
    }
    for (let a = -3; a <= 0; a++) set(a, top + 5, -4, B.stonebrick);
    for (let b = 1; b <= 4; b++) set(4, top + 5, b, B.mossrubble);
  }
}

// ---- mushroom caverns
function planCaverns(seed, rx, rz, REGION) {
  const r = rng((seed ^ Math.imul(rx, 6113) ^ Math.imul(rz, 2477) ^ 0x5b0c) | 0);
  const y0 = 16 + Math.floor(r() * 10), R = 17 + Math.floor(r() * 6);
  const at = deepSpot(seed, rx, rz, REGION, R, y0 + 26, 351);
  if (!at) return null;
  const { x, z } = at;
  const mush = [];
  for (let i = 0; i < 9; i++) {
    const a = r() * Math.PI * 2, d = (0.15 + r() * 0.55) * R;
    mush.push({ x: Math.round(x + Math.cos(a) * d), z: Math.round(z + Math.sin(a) * d), h: 5 + Math.floor(r() * 5), rad: 2 + Math.floor(r() * 3), glow: r() < 0.4 });
  }
  const d = Math.floor(r() * 4), [ddx, ddz] = DIRS[d];
  // the way up: a tunnel climbing a block a step from the cave's edge to the surface
  const tunnel = [];
  for (let t = 0; t < 120; t++) {
    const px = x + ddx * (R - 3 + t), pz = z + ddz * (R - 3 + t), py = y0 + 1 + t;
    tunnel.push([px, py, pz]);
    if (py > col(seed, px, pz).h + 1) break;
  }
  const last = tunnel[tunnel.length - 1];
  const camp = { x: Math.round(x - ddx * R * 0.5), z: Math.round(z - ddz * R * 0.5) };
  const pool = { x: Math.round(x + ddz * R * 0.45), z: Math.round(z + ddx * R * 0.45) };
  return {
    kind: 'caverns', key: `caverns:${rx},${rz}`, name: placeName(seed, 'caverns', x, z), x, z, y: y0 + 1, floor: y0, R, r: R, deep: true,
    x0: Math.min(x - R - 3, last[0] - 2), z0: Math.min(z - R - 3, last[2] - 2), x1: Math.max(x + R + 3, last[0] + 2), z1: Math.max(z + R + 3, last[2] + 2),
    mush, tunnel, dir: d, camp, pool, ph: r() * 6, seed2: Math.floor(r() * 1e9),
  };
}
// How far the cave reaches out at (dx, dz) from its middle (lobed, not round), and its roof there.
const caveRad = (s, dx, dz) => s.R * (1 + 0.14 * Math.sin(Math.atan2(dz, dx) * 3 + s.ph) + 0.08 * Math.sin(Math.atan2(dz, dx) * 5 + s.ph * 2));
const caveRoof = (s, dx, dz) => { const d = Math.hypot(dx, dz) / caveRad(s, dx, dz); return d >= 1 ? -1 : s.floor + 2 + Math.round(12 * Math.sqrt(1 - d * d)); };

export function buildCaverns(w, s) {
  const { x: X, z: Z, floor: y0 } = s;
  const hv = (x, z, k) => hash2(s.seed2 + k, x, z);
  if (w.touches(X - s.R - 3, Z - s.R - 3, X + s.R + 3, Z + s.R + 3)) {
    for (let x = Math.max(w.X0, X - s.R - 3); x <= Math.min(w.X0 + 15, X + s.R + 3); x++) for (let z = Math.max(w.Z0, Z - s.R - 3); z <= Math.min(w.Z0 + 15, Z + s.R + 3); z++) {
      const dx = x - X, dz = z - Z, top = caveRoof(s, dx, dz);
      if (top < 0) continue;
      const bump = Math.round(hv(x >> 2, z >> 2, 1) * 1.6);
      for (let y = y0 - 2; y < y0 + bump; y++) { const b = w.get(x, y, z); if (b === 0 || b === B.water || b === B.magma) w.set(x, y, z, B.stone); }
      const v = hv(x, z, 2);
      w.set(x, y0 + bump, z, v < 0.55 ? B.turf : v < 0.8 ? B.mossrubble : B.dirt);
      for (let y = y0 + bump + 1; y <= top; y++) w.set(x, y, z, 0);
      for (let y = top + 1; y <= top + 2; y++) { const b = w.get(x, y, z); if (b === 0 || b === B.water || b === B.sand || b === B.gravel) w.set(x, y, z, B.stone); }
      // glowcaps and tufts on the floor, glowcaps hanging from the roof
      const g = hv(x, z, 3);
      if (g < 0.035) w.set(x, y0 + bump + 1, z, B.glowcap, GLOW.cap);
      else if (g < 0.2 && w.get(x, y0 + bump, z) === B.turf) w.set(x, y0 + bump + 1, z, B.tuft);
      else if (g > 0.975 && top > y0 + 6) { w.set(x, top, z, B.glowcap, GLOW.cap); if (g > 0.99) w.set(x, top - 1, z, B.glowcap, GLOW.cap); }
    }
    // the pool
    const p = s.pool;
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
      if (Math.hypot(dx, dz) > 2.3 || caveRoof(s, p.x + dx - X, p.z + dz - Z) < 0) continue;
      w.set(p.x + dx, y0, p.z + dz, B.water); w.set(p.x + dx, y0 - 1, p.z + dz, B.water); w.set(p.x + dx, y0 - 2, p.z + dz, B.clay);
      w.set(p.x + dx, y0 + 1, p.z + dz, 0); w.set(p.x + dx, y0 + 2, p.z + dz, 0);
    }
    // giant toadstools: a stem, a broad cap (some glowing), glowcaps round the foot
    for (const m of s.mush) {
      const top = Math.min(caveRoof(s, m.x - X, m.z - Z) - 2, y0 + 1 + m.h);
      if (top < y0 + 4) continue;
      for (let y = y0; y <= top; y++) w.set(m.x, y, m.z, B.mushstem);
      if (m.rad >= 3) for (const [ox, oz] of [[1, 0], [0, 1], [1, 1]]) for (let y = y0; y <= top - 1; y++) w.set(m.x + ox, y, m.z + oz, B.mushstem);
      const cap = m.glow ? B.glowcap : B.mushcap;
      for (let dx = -m.rad; dx <= m.rad + (m.rad >= 3 ? 1 : 0); dx++) for (let dz = -m.rad; dz <= m.rad + (m.rad >= 3 ? 1 : 0); dz++) {
        const ex = m.rad >= 3 ? dx - 0.5 : dx, ez = m.rad >= 3 ? dz - 0.5 : dz;
        const d = Math.hypot(ex, ez);
        if (d > m.rad + 0.5) continue;
        w.set(m.x + dx, top + 1, m.z + dz, cap, GLOW.cap);
        if (d > m.rad - 0.6) w.set(m.x + dx, top, m.z + dz, cap, GLOW.cap);
      }
      if (!m.glow) for (const [ox, oz] of [[-m.rad, 0], [m.rad, 0], [0, -m.rad], [0, m.rad]]) w.set(m.x + ox, top - 1, m.z + oz, B.glowcap, GLOW.cap);
      for (const [ox, oz] of [[2, 1], [-1, 2], [-2, -1]]) if (w.get(m.x + ox, y0 + 1, m.z + oz) === 0 || w.get(m.x + ox, y0 + 1, m.z + oz) === B.tuft) w.set(m.x + ox, y0 + 1, m.z + oz, hv(m.x + ox, m.z + oz, 4) < 0.5 ? B.glowcap : B.redbloom, GLOW.cap);
    }
    // a forager's camp: a bedroll, a chest, a barrel, a lantern
    const c = s.camp;
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) { w.set(c.x + dx, y0, c.z + dz, B.oldplanks); for (let y = y0 + 1; y <= y0 + 3; y++) w.set(c.x + dx, y, c.z + dz, 0); }
    w.set(c.x - 1, y0 + 1, c.z, B.bedroll); w.set(c.x + 1, y0 + 1, c.z - 1, B.chest); w.set(c.x + 1, y0 + 1, c.z + 1, B.barrel); w.set(c.x, y0 + 1, c.z + 1, B.lantern);
    w.set(c.x + 2, y0 + 1, c.z, B.memorial, MEMORIAL.caverns);
  }
  // the tunnel up
  for (const [px, py, pz] of s.tunnel) {
    const [ddx, ddz] = DIRS[s.dir];
    for (const o of [0, 1]) {
      const qx = px + (ddz ? o : 0), qz = pz + (ddx ? o : 0);
      if (!w.inside(qx, qz)) continue;
      for (let y = py; y <= py + 2; y++) w.set(qx, y, qz, 0);
      const b = w.get(qx, py - 1, qz);
      if (b === 0 || b === B.water || b === B.sand || b === B.gravel) w.set(qx, py - 1, qz, B.stone);
      if (hash2(s.seed2 + 7, qx, qz) < 0.06 && o === 0) w.set(qx, py + 2, qz, B.glowcap, GLOW.cap);
    }
  }
}

export function buildDeep(w, s) {
  if (s.kind === 'city') buildCity(w, s);
  else buildCaverns(w, s);
}

// ================================================================ small places
// The new small place for chunk (cx, cz), if any: h is the middle column, roll its roll (sites.js), site() makes it.
export function smallExplore(seed, cx, cz, h, roll, site) {
  if (roll < 0.75 || (cx & 1) || (cz & 1)) return null;
  const x = cx * CHUNK + 8, z = cz * CHUNK + 8;
  const d = Math.floor(hash2(seed + 341, cx, cz) * 4);
  if (roll < 0.79) {
    if (h.biome === FOREST && (h.kind === FOREST || h.kind === K.JUNGLE || h.kind === K.GLOAM) && h.h > SEA + 2 && h.h < HEIGHT - 30 && flatEnough(seed, x - 8, z - 8, x + 8, z + 8, 4)) return templePlan(seed, cx, cz, site('temple', { r: 10, variant: 'jungle', kindName: 'Jungle temple', name: placeName(seed, 'jungle', x, z) }), d, 'jungle');
    if (h.biome === DESERT && h.h > SEA + 1 && h.h < HEIGHT - 30 && flatEnough(seed, x - 9, z - 9, x + 9, z + 9, 4)) return templePlan(seed, cx, cz, site('temple', { r: 11, variant: 'desert', kindName: 'Desert pyramid', name: placeName(seed, 'pyramid', x, z) }), d, 'desert');
    return null;
  }
  if (roll < 0.83) {
    if ((![MEADOW, FOREST, SHORE].includes(h.biome) && h.kind !== K.SWAMP) || h.h < SEA || h.h > SEA + 4) return null;
    const wet = DIRS.findIndex(([dx, dz]) => col(seed, x + dx * 7, z + dz * 7).h < SEA - 1 && col(seed, x + dx * 4, z + dz * 4).h < SEA + 2);
    if (wet < 0) return null;
    return site('witch', { dir: wet, r: 9 });
  }
  if (roll < 0.86) {
    if ((h.biome !== TUNDRA && h.biome !== HIGH && h.h < SEA + 30) || h.h < SEA + 6 || h.h > HEIGHT - 16 || !flatEnough(seed, x - 6, z - 5, x + 6, z + 5, 3)) return null;
    return site('spring', { r: 7 });
  }
  if (roll < 0.9) {
    if (h.biome !== LAKE || h.h > SEA - 4) return null;
    for (let a = 0; a < 8; a++) if (col(seed, x + Math.round(Math.cos(a * Math.PI / 4) * 12), z + Math.round(Math.sin(a * Math.PI / 4) * 12)).h >= SEA - 1) return null;
    return site('hermit', { y: SEA + 1, r: 9, dir: d });
  }
  if (roll < 0.93) {
    if (![MEADOW, FOREST, TUNDRA].includes(h.biome) || h.h < SEA + 2 || h.h > SEA + 40 || hash2(seed ^ 0x5a3c1, cz * 3 + 1, cx * 7 - 2) > 0.35) return null;
    const Y = Math.min(HEIGHT - 16, Math.max(h.h + 34, 92));
    const pillar = col(seed, x + 8, z);
    if (pillar.h <= SEA || Y - pillar.h < 14) return null;
    return site('skyisle', { y: Y, r: 8, ground: h.h, dir: d });
  }
  if (roll < 0.96) {
    // a cliff: the ground drops 6 or more within two blocks; the water pours over its edge
    if (![MEADOW, FOREST, HIGH, TUNDRA].includes(h.biome) || h.h < SEA + 8 || h.h > HEIGHT - 12) return null;
    for (let k = 0; k < 4; k++) {
      const dd = (d + k) % 4, [dx, dz] = DIRS[dd];
      for (let t = 1; t <= 7; t++) {
        const hi = col(seed, x + dx * t, z + dz * t).h, lo = col(seed, x + dx * (t + 2), z + dz * (t + 2)).h;
        if (hi < h.h - 3) break;
        if (hi - lo >= 6 && lo >= SEA && col(seed, x + dx * (t + 3), z + dz * (t + 3)).h <= lo + 1) {
          const fx = x + dx * t, fz = z + dz * t;
          return { ...site('falls', { r: 4, dir: dd, face: [fx, fz], hi, lo }), x: fx - dx * 3, z: fz - dz * 3, y: lo + 1 };
        }
      }
    }
    return null;
  }
  if (![MEADOW, FOREST, TUNDRA].includes(h.biome) || h.h < SEA + 2 || h.h > HEIGHT - 42 || hash2(seed + 344, cx, cz) > 0.5 || !flatEnough(seed, x - 5, z - 5, x + 5, z + 5, 3)) return null;
  return site('wizard', { r: 8, dir: d });
}

// ---- temples: where the levers, the vault door and the vault are (temples.js reads them)
function templePlan(seed, cx, cz, s, d, variant) {
  const F = frame(s.x, s.z, d), y = s.y;
  const at = (a, yy, b) => { const [x, z] = F.R(a, b); return [x, yy, z]; };
  const r = rng((seed ^ Math.imul(cx, 4513) ^ Math.imul(cz, 8821) ^ 0x7e3) | 0);
  if (variant === 'jungle') {
    let pattern;
    do pattern = [0, 1, 2].map(() => (r() < 0.5 ? 1 : 0)); while (!pattern.some(Boolean));
    return { ...s, d, pattern, levers: [5, 3, 1].map((b) => at(-5, y + 2, b)), door: at(0, y + 1, -1), vault: { ...boundsOf(F, -6, -6, 6, -2), y0: y + 1, y1: y + 3 } };
  }
  const shelf = Math.floor(r() * 5) - 2;
  return { ...s, d, shelf, pattern: [1], levers: [at(-5, y + 1, shelf)], door: at(0, y + 1, -5), vault: { ...boundsOf(F, -2, -7, 2, -6), y0: y + 1, y1: y + 2 } };
}

export const SMALL_EXPLORE = {
  temple(w, s, r) {
    if (s.variant === 'desert') pyramid(w, s, r); else jungleTemple(w, s, r);
  },
  witch(w, s, r, colAt) {
    const [dx, dz] = DIRS[s.dir];
    const hx = s.x + dx * 5, hz = s.z + dz * 5, fy = SEA + 2;
    const F = frame(hx, hz, s.dir), L = local(w, F);
    // the hut on stilts: local +b toward the water, the door toward the land
    for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) for (let yy = fy; yy <= fy + 9; yy++) L.set(a, yy, b, 0);
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
      const m = Math.max(Math.abs(a), Math.abs(b)), corner = Math.abs(a) === 2 && Math.abs(b) === 2;
      L.set(a, fy, b, B.oldplanks);
      if (corner) { const [x, z] = F.R(a, b); foundation(w, x, fy, z, B.pinelog, 20); }
      if (m === 2) for (let yy = fy + 1; yy <= fy + 3; yy++) {
        if (a === 0 && b === -2 && yy <= fy + 2) continue;
        L.set(a, yy, b, corner ? B.pinelog : yy === fy + 2 && (a === 0 || b === 0) ? B.glass : B.oldplanks);
      }
    }
    L.set(0, fy + 1, -2, B.doorlo, F.dir(0)); L.set(0, fy + 2, -2, B.doorhi, F.dir(0));
    // a pointed roof, like a hat
    for (let k = 0; k <= 4; k++) for (let a = -3 + k; a <= 3 - k; a++) for (let b = -3 + k; b <= 3 - k; b++) {
      const edge = Math.max(Math.abs(a), Math.abs(b)) === 3 - k;
      if (edge || k === 4) L.set(a, fy + 4 + k, b, k >= 3 ? B.wool_purple : r() < 0.15 ? B.mossrubble : B.wool_charcoal);
    }
    // a walkway to the shore
    for (let b = -3; b >= -8; b--) {
      const [x, z] = F.R(0, b), c = colAt(x, z);
      if (c.h >= fy) break;
      L.set(0, fy, b, B.oldplanks); for (let yy = fy + 1; yy <= fy + 3; yy++) L.set(0, yy, b, 0);
      if (b % 3 === 0) foundation(w, x, fy, z, B.pinelog, 20);
    }
    // inside: the cauldron, herbs hanging over the back wall, a chest, the cat's basket, a pot, a potted fern
    L.set(0, fy + 1, 0, ...curio('cauldron', F.dir(0)));
    L.set(-1, fy + 3, 1, ...curio('herbs', F.dir(0))); L.set(1, fy + 3, 1, ...curio('herbs', F.dir(0)));
    L.set(-1, fy + 1, 1, B.chest);
    L.set(1, fy + 1, 1, B.pot);
    L.set(-1, fy + 1, -1, ...curio('catbasket', F.dir(1)));
    L.set(1, fy + 1, -1, ...piece('potfern', F.dir(3)));
    L.set(1, fy + 1, 0, ...piece('stool', F.dir(3)));
  },
  spring(w, s, r, colAt) {
    const { x, z, y } = s;
    for (let dx = -7; dx <= 7; dx++) for (let dz = -6; dz <= 6; dz++) {
      const e = (dx / 4.6) ** 2 + (dz / 3.4) ** 2;
      if (e > 2) continue;
      const px = x + dx, pz = z + dz;
      if (!w.inside(px, pz)) continue;
      for (let yy = y + 1; yy <= y + 6; yy++) { const b = w.get(px, yy, pz); if (b !== B.ashlog && b !== B.pinelog) w.set(px, yy, pz, 0); }
      for (let yy = y - 3; yy < y; yy++) { const b = w.get(px, yy, pz); if (b === 0 || b === B.water) w.set(px, yy, pz, B.stone); }
      if (e <= 1) { w.set(px, y, pz, B.water); w.set(px, y - 1, pz, B.water); w.set(px, y - 2, pz, e < 0.4 ? B.clay : B.gravel); }
      else {
        const v = hash2(s.cx * 7 + s.cz, px, pz);
        w.set(px, y, pz, v < 0.35 ? B.stone : v < 0.6 ? B.gravel : v < 0.8 ? B.mossrubble : colAt(px, pz).biome === HIGH ? B.stone : B.snowturf);
        if (e > 1.15 && v > 0.93) { w.set(px, y + 1, pz, B.stone); if (v > 0.97) w.set(px, y + 2, pz, B.stone); }
        else if (e > 1.3 && v < 0.05) w.set(px, y + 1, pz, B.frostbell);
      }
    }
    // a stone bench and a lantern on a post
    for (const o of [-1, 0, 1]) w.set(x + o, y + 1, z + 5, B.stoneslab);
    w.set(x - 6, y + 1, z + 1, B.fence); w.set(x - 6, y + 2, z + 1, B.lantern);
    void r;
  },
  hermit(w, s, r, colAt) {
    const { x, z } = s, top = SEA;
    // the island: sand round the edge, turf in the middle, a tree
    for (let dx = -8; dx <= 8; dx++) for (let dz = -8; dz <= 8; dz++) {
      const d = Math.hypot(dx, dz) + hash2(s.cx + 3, x + dx, z + dz) * 0.8;
      if (d > 7.8) continue;
      const px = x + dx, pz = z + dz;
      if (!w.inside(px, pz)) continue;
      const h = top + Math.max(0, Math.round(2.2 * (1 - (d / 7.8) ** 1.6)));
      const bottom = Math.min(colAt(px, pz).h, top - 1);
      for (let yy = bottom; yy <= h; yy++) w.set(px, yy, pz, yy < h - 2 ? B.sand : d > 5.6 ? B.sand : yy === h ? B.turf : B.dirt);
      for (let yy = h + 1; yy <= h + 8; yy++) w.set(px, yy, pz, 0);
      if (d < 5 && hash2(s.cx + 4, px, pz) < 0.15) w.set(px, h + 1, pz, B.tuft);
    }
    const F = frame(x, z, s.dir), L = local(w, F), fy = top + 2;
    // the hut: weathered planks under thatch, the door toward the pier
    for (let a = -2; a <= 2; a++) for (let b = -3; b <= 1; b++) {
      const m = Math.max(Math.abs(a), Math.abs(b + 1)), corner = Math.abs(a) === 2 && (b === -3 || b === 1);
      L.set(a, fy, b, B.oldplanks);
      for (let yy = fy + 1; yy <= fy + 3; yy++) L.set(a, yy, b, m === 2 && !(a === 0 && b === 1 && yy <= fy + 2) ? (corner ? B.ashlog : yy === fy + 2 && a === 0 ? B.glass : B.oldplanks) : 0);
    }
    for (let k = 0; k <= 2; k++) for (let a = -3 + k; a <= 3 - k; a++) for (let b = -4; b <= 2; b++) {
      const gable = (b === -3 || b === 1) && Math.abs(a) < 3 - k;     // the ends under the roof
      L.set(a, fy + 4 + k, b, Math.abs(a) === 3 - k || k === 2 ? B.thatch : gable ? B.oldplanks : 0);
    }
    L.set(0, fy + 1, 1, B.doorlo, F.dir(2)); L.set(0, fy + 2, 1, B.doorhi, F.dir(2));
    L.set(-1, fy + 1, -2, BED0 + 8); L.set(1, fy + 1, -2, B.chest); L.set(1, fy + 1, -1, B.barrel); L.set(-1, fy + 1, 0, ...piece('bookshelf', F.dir(1)));
    L.set(1, fy + 3, 0, B.lantern, 0);
    L.set(1, fy + 2, 0, B.fence);
    // a pier out over the water, and a palm-like ash on the far side
    for (let b = 2; b <= 11; b++) {
      for (const a of [0, 1]) { const [px, pz] = F.R(a, b); if (w.get(px, top + 1, pz) === B.sand || w.get(px, top + 1, pz) === B.turf || w.get(px, top + 1, pz) === B.dirt) continue; L.set(a, top + 1, b, B.oldplanks); if (b % 3 === 0) foundation(w, px, top + 1, pz, B.pinelog, 20); }
    }
    L.set(1, top + 2, 11, B.fence); L.set(1, top + 3, 11, B.lantern);
    const [tx, tz] = F.R(-4, -5), ty = top + 2;
    for (let yy = ty; yy < ty + 6; yy++) w.set(tx, yy, tz, B.ashlog);
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) if (Math.abs(dx) + Math.abs(dz) <= 3) { w.set(tx + dx, ty + 6, tz + dz, B.ashleaves); if (Math.abs(dx) + Math.abs(dz) === 3) w.set(tx + dx, ty + 5, tz + dz, B.ashleaves); }
    w.set(tx, ty + 7, tz, B.ashleaves);
    void r;
  },
  skyisle(w, s, r) {
    const { x, z, y: Y } = s, R = 6.6;
    for (let dx = -8; dx <= 8; dx++) for (let dz = -8; dz <= 8; dz++) {
      const d = Math.hypot(dx, dz) + hash2(s.cx + 11, x + dx, z + dz) * 0.7;
      if (d > R) continue;
      const depth = 1 + Math.round((1 - d / R) * 7 + hash2(s.cx + 12, x + dx, z + dz) * 1.5);
      for (let k = 0; k <= depth; k++) w.set(x + dx, Y - k, z + dz, k === 0 ? B.turf : k <= 2 ? B.dirt : hash2(s.cx + 13, x + dx, Y - k) < 0.12 ? B.coalore : B.stone);
      const p = hash2(s.cx + 14, x + dx, z + dz);
      if (d < R - 1 && p < 0.2) w.set(x + dx, Y + 1, z + dz, p < 0.03 ? B.redbloom : p < 0.06 ? B.goldbloom : B.tuft);
    }
    // a little pool at the edge, spilling over in a waterfall all the way down
    const [ddx, ddz] = DIRS[s.dir];
    for (const k of [3, 4, 5, 6]) for (const o of [0, 1]) {
      const px = x + ddx * k + ddz * o, pz = z + ddz * k + ddx * o;
      w.set(px, Y, pz, B.water); w.set(px, Y - 1, pz, B.clay); w.set(px, Y + 1, pz, 0);
      if (k === 6) w.set(px, Y - 2, pz, B.stone);
    }
    for (const o of [0, 1]) {
      const fx = x + ddx * 7 + ddz * o, fz = z + ddz * 7 + ddx * o;
      for (let yy = Y; yy > Y - 60 && yy > 1; yy--) { const b = w.get(fx, yy, fz); if (b !== 0 && b !== B.water && b !== B.tuft) break; w.set(fx, yy, fz, B.water, 8); }
    }
    // a tree and a chest under it
    const tx = x - ddx * 2 + ddz * 2, tz = z - ddz * 2 + ddx * 2;
    for (let yy = Y + 1; yy <= Y + 5; yy++) w.set(tx, yy, tz, B.ashlog);
    for (let dy = -2; dy <= 1; dy++) for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
      if (Math.hypot(dx, dz) > (dy >= 0 ? 1.5 : 2.4) || (!dx && !dz && dy < 1)) continue;
      w.set(tx + dx, Y + 5 + dy, tz + dz, B.ashleaves);
    }
    w.set(x - ddz, Y + 1, z - ddx, B.chest);
    // the way up: an old pillar with a ladder, broken off short of the island
    const px = x + 8, pz = z;
    const base = (() => { for (let yy = Y - 20; yy > 1; yy--) { const b = w.get(px, yy, pz); if (b > 0 && b !== B.water && !LEAVES.has(b) && b !== B.tuft) return yy; } return -1; })();
    if (base > 0 && w.inside(px, pz)) {
      const top = Y - 7;
      for (let yy = base + 1; yy <= top; yy++) w.set(px, yy, pz, hash2(s.cx + 15, px, yy) < 0.3 ? B.mossrubble : B.stonebrick);
      if (w.inside(px + 1, pz)) for (let yy = base + 1; yy <= top; yy++) { if (w.get(px + 1, yy, pz) > 0 && yy <= base + 1) w.set(px + 1, yy, pz, 0); w.set(px + 1, yy, pz, B.ladder, 3); }
    }
    void r;
  },
  falls(w, s, r) {
    const [dx, dz] = DIRS[s.dir], [fx, fz] = s.face, px = -dz, pz = dx;
    const lo = s.lo, hi = s.hi;
    // the room behind the face: a floor, a chest, glowcaps
    for (let k = 1; k <= 4; k++) for (let o = -2; o <= 2; o++) {
      const x = fx - dx * k + px * o, z = fz - dz * k + pz * o;
      w.set(x, lo, z, hash2(s.cx + 21, x, z) < 0.4 ? B.mossrubble : B.stone);
      const edge = Math.abs(o) === 2 || k === 4;
      for (let yy = lo + 1; yy <= lo + 3; yy++) w.set(x, yy, z, edge ? (hash2(s.cx + 22, x, z + yy) < 0.3 ? B.mossrubble : B.stone) : 0);
      w.set(x, lo + 4, z, B.stone);
    }
    w.set(fx, lo + 1, fz, 0); w.set(fx, lo + 2, fz, 0); w.set(fx, lo, fz, B.mossrubble);
    w.set(fx - dx * 3, lo + 1, fz - dz * 3, B.chest);
    w.set(fx - dx * 3 + px, lo + 1, fz - dz * 3 + pz, B.barrel);
    w.set(fx - dx * 4 + px * -1, lo + 2, fz - dz * 4 + pz * -1, B.glowcap, GLOW.cap);
    w.set(fx - dx * 2 + px * 2, lo + 2, fz - dz * 2 + pz * 2, B.glowcap, GLOW.cap);
    w.set(fx - dx * 2 - px * 2, lo + 3, fz - dz * 2 - pz * 2, B.glowcap, GLOW.cap);
    // the water: a pool on top, a curtain down the face (cutting into the slope), a plunge pool at the foot
    for (const o of [-1, 0, 1]) {
      const tx = fx + px * o, tz = fz + pz * o;
      w.set(tx - dx, hi, tz - dz, B.water); w.set(tx - dx * 2, hi, tz - dz * 2, B.water);
      for (let yy = hi + 1; yy <= hi + 3; yy++) { w.set(tx - dx, yy, tz - dz, 0); w.set(tx - dx * 2, yy, tz - dz * 2, 0); }
      w.set(tx - dx * 3, hi, tz - dz * 3, B.mossrubble);
      w.set(tx, hi, tz, B.water, 8);
      for (let yy = hi + 1; yy <= hi + 3; yy++) w.set(tx, yy, tz, 0);
      for (const k of [1, 2]) {
        const cx = fx + dx * k + px * o, cz = fz + dz * k + pz * o;
        for (let yy = hi + 2; yy > lo; yy--) w.set(cx, yy, cz, k === 1 && yy <= hi ? B.water : 0, 8);
        w.set(cx, lo, cz, B.water); w.set(cx, lo - 1, cz, B.water); w.set(cx, lo - 2, cz, B.gravel);
      }
    }
    // the face round the doorway stays rock, so the room is hidden behind the curtain
    for (let yy = lo + 1; yy <= hi - 1; yy++) for (const o of [-2, -1, 0, 1, 2]) {
      if (Math.abs(o) <= 0 && yy <= lo + 2) continue;
      const x = fx + px * o, z = fz + pz * o;
      if (w.get(x, yy, z) === 0) w.set(x, yy, z, B.stone);
    }
    void r;
  },
  wizard(w, s, r) {
    const F = frame(s.x, s.z, s.dir), L = local(w, F), y = s.y, TOP = y + 24;
    groundUnder(w, s.x - 5, s.z - 5, s.x + 5, s.z + 5, y, B.stonebrick, 3);
    for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) {
      const m = Math.max(Math.abs(a), Math.abs(b)), corner = Math.abs(a) === 4 && Math.abs(b) === 4;
      if (m > 4 || corner) { if (m <= 5 && !(Math.abs(a) >= 4 && Math.abs(b) >= 4)) L.set(a, y, b, B.path); continue; }
      L.set(a, y, b, m <= 3 && (a + b) % 2 ? B.stoneslab : B.stonebrick);
      for (let yy = y + 1; yy <= TOP + 4; yy++) {
        if (m === 4) {
          if (b === 4 && a === 0 && yy <= y + 2) { L.set(a, yy, b, 0); continue; }
          const win = (yy - y) % 8 === 5 && (a === 0 || b === 0);
          L.set(a, yy, b, win ? B.glass : (yy - y) % 8 === 3 && (Math.abs(a) === 3 || Math.abs(b) === 3) ? B.glowcap : hash2(s.cx + 31, a * 7 + b, yy) < 0.12 ? B.mossrubble : B.stonebrick, (yy - y) % 8 === 3 ? GLOW.lamp : 0);
        } else L.set(a, yy, b, 0);
      }
    }
    L.set(0, y + 1, 4, B.doorlo, F.dir(2)); L.set(0, y + 2, 4, B.doorhi, F.dir(2));
    // floors over the middle (5 x 5) at three levels; the stair winds round them
    for (const f of [y + 8, y + 16, TOP]) for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) L.set(a, f, b, f === TOP ? B.stonebrick : B.pineplanks);
    spiral((a, yy, b, id, m) => L.set(a, yy, b, id, m), 3, y, TOP + 1, B.stonebrick, B.stoneslab, 9);
    // the roof: a tall pointed hat of purple wool, with a lamp at the tip
    for (let k = 0; k <= 7; k++) {
      const rr = Math.max(0, 5 - Math.round(k * 0.75));
      for (let a = -rr; a <= rr; a++) for (let b = -rr; b <= rr; b++) {
        if (Math.max(Math.abs(a), Math.abs(b)) === rr || k === 0) L.set(a, TOP + 5 + k, b, k === 0 && Math.max(Math.abs(a), Math.abs(b)) < 4 ? B.stonebrick : B.wool_purple);
      }
    }
    L.set(0, TOP + 13, 0, B.glowcap, GLOW.lamp);
    // the ground floor: a bed, a chest, a lantern
    L.set(-1, y + 1, -1, BED0 + 10); L.set(1, y + 1, -1, B.chest); L.set(0, y + 1, 0, B.lantern); L.set(1, y + 1, 1, B.barrel);
    // the library
    for (const [a, b, f] of [[-1, -1, 0], [1, -1, 0], [-1, 1, 2], [1, 1, 2]]) L.set(a, y + 9, b, ...piece('bookshelf', F.dir(f)));
    L.set(0, y + 9, 0, ...piece('lamp', F.dir(2)));
    L.set(0, y + 9, -1, ...piece('chair', F.dir(2)));
    // the study
    L.set(0, y + 17, 0, ...curio('orrery', F.dir(2)));
    L.set(-1, y + 17, -1, B.chest); L.set(1, y + 17, -1, ...piece('paperlantern', F.dir(2)));
    // the top: the Enchanting Table, a seeing crystal, a chest of the wizard's things
    L.set(0, TOP + 1, 0, B.enchanter);
    L.set(0, TOP + 1, -2, ...curio('crystalball', F.dir(2)));
    L.set(-2, TOP + 1, -2, B.chest);
    L.set(2, TOP + 1, -2, ...piece('bookshelf', F.dir(2)));
    L.set(-2, TOP + 1, 2, ...piece('lamp', F.dir(0))); L.set(2, TOP + 1, 2, ...piece('lamp', F.dir(0)));
    void r;
  },
};

// ---- an ancient temple in the forest: mossy stone in three steps, a stair up the front to a shrine on top,
// and inside a hall with three levers (the carvings over them say how to set them), a pit of water, and the
// vault behind its door
function jungleTemple(w, s, r) {
  const F = frame(s.x, s.z, s.d), L = local(w, F), y = s.y;
  groundUnder(w, s.x - 9, s.z - 9, s.x + 9, s.z + 9, y, B.mossrubble, 16);
  const stone = () => { const v = r(); return v < 0.42 ? B.mossrubble : v < 0.52 ? B.rubble : B.stonebrick; };
  for (let a = -7; a <= 7; a++) for (let b = -7; b <= 7; b++) {
    const m = Math.max(Math.abs(a), Math.abs(b));
    L.set(a, y, b, stone());
    for (let yy = y + 1; yy <= y + 5; yy++) L.set(a, yy, b, m === 7 ? stone() : 0);
    L.set(a, y + 6, b, stone());
    if (m <= 5) { for (let yy = y + 7; yy <= y + 9; yy++) L.set(a, yy, b, m === 5 ? stone() : 0); L.set(a, y + 10, b, stone()); }
    if (m <= 2) { for (let yy = y + 11; yy <= y + 12; yy++) L.set(a, yy, b, m === 2 && !(a === 0 && b === 2) ? stone() : 0); L.set(a, y + 13, b, B.stoneslab); }
    // leaves spilling over the edges of the roofs
    if ((m === 7 || m === 6) && r() < 0.3) L.set(a, y + 7, b, B.ashleaves);
    if ((m === 5 || m === 4) && r() < 0.25) L.set(a, y + 11, b, B.ashleaves);
    if (m === 7 && r() < 0.18 && !(b === 7 && Math.abs(a) <= 3)) L.set(a, y + 1 + Math.floor(r() * 4), b, B.ashleaves);
  }
  // the doorway, the stairs up the outside to the shrine
  for (let a = -1; a <= 1; a++) for (let yy = y + 1; yy <= y + 3; yy++) L.set(a, yy, 7, 0);
  L.set(-2, y + 3, 7, B.carving, CARVING.sun); L.set(2, y + 3, 7, B.carving, CARVING.moon);
  for (let i = 0; i <= 5; i++) { L.set(3 + i, y + 1 + i, 8, B.mossrubble); for (let k = 0; k < i; k++) L.set(3 + i, y + 1 + k, 8, B.stonebrick); }
  for (let i = 0; i <= 3; i++) L.set(2 + i, y + 7 + i, 6, B.mossrubble);
  L.set(0, y + 11, 0, B.chest); L.set(-1, y + 11, -1, B.carving, CARVING.sun); L.set(1, y + 11, -1, B.carving, CARVING.moon);
  L.set(0, y + 12, -1, B.glowcap, GLOW.lamp);
  // inside: the wall between the hall and the vault, and the vault door
  for (let a = -6; a <= 6; a++) for (let yy = y + 1; yy <= y + 5; yy++) L.set(a, yy, -1, stone());
  L.set(0, y + 1, -1, B.doorlo, F.dir(2)); L.set(0, y + 2, -1, B.doorhi, F.dir(2));
  L.set(0, y + 3, -1, B.carving, CARVING.sun);
  // the levers on the west wall, a carving over each: the sun means up, the moon down
  s.pattern.forEach((p, i) => {
    const b = [5, 3, 1][i];
    L.set(-5, y + 2, b, B.lever, F.dir(3) + 1);
    L.set(-6, y + 3, b, B.carving, p ? CARVING.sun : CARVING.moon);
    L.set(-6, y + 2, b, B.stonebrick);
  });
  // lamps in the east wall, torches by the door
  for (const b of [5, 2]) L.set(6, y + 3, b, B.glowcap, GLOW.lamp);
  L.set(-2, y + 1, 6, B.torch); L.set(2, y + 1, 6, B.torch);
  // the pit: the floor gives way to water three blocks down, a ladder to climb out
  for (let a = -2; a <= 2; a++) for (const b of [2, 3]) {
    L.set(a, y, b, 0); L.set(a, y - 1, b, 0); L.set(a, y - 2, b, B.water); L.set(a, y - 3, b, B.water); L.set(a, y - 4, b, B.mossrubble);
  }
  for (let yy = y - 3; yy <= y; yy++) L.set(0, yy, 2, B.ladder, F.dir(0));
  // the vault: two chests, sunstone in the walls, a lamp
  L.set(-3, y + 1, -5, B.chest); L.set(3, y + 1, -5, B.chest);
  L.set(-1, y + 3, -7, B.sunore); L.set(1, y + 3, -7, B.sunore);
  L.set(0, y + 4, -5, B.glowcap, GLOW.lamp);
  L.set(0, y + 1, -5, ...piece('pedestal', F.dir(2)));
}

// ---- a pyramid in the desert: sandstone in steps, a corridor with a pit, a pillared hall lined with
// bookshelves, one hiding a lever (a sun carved over it), and the vault behind its door
function pyramid(w, s, r) {
  const F = frame(s.x, s.z, s.d), L = local(w, F), y = s.y;
  groundUnder(w, s.x - 10, s.z - 10, s.x + 10, s.z + 10, y, B.sandstone, 14);
  for (let a = -9; a <= 9; a++) for (let b = -9; b <= 9; b++) {
    const m = Math.max(Math.abs(a), Math.abs(b)), top = y + 10 - m;
    for (let yy = y; yy <= top; yy++) L.set(a, yy, b, B.sandstone);
  }
  L.set(0, y + 11, 0, B.carving, CARVING.sandSun);
  // the corridor in from the south face, a pit across it
  for (let a = -1; a <= 1; a++) for (let b = 5; b <= 9; b++) for (let yy = y + 1; yy <= y + 3; yy++) L.set(a, yy, b, 0);
  for (let a = -1; a <= 1; a++) for (const b of [6, 7]) { L.set(a, y, b, 0); L.set(a, y - 1, b, 0); L.set(a, y - 2, b, B.water); L.set(a, y - 3, b, B.water); L.set(a, y - 4, b, B.sandstone); }
  for (let yy = y - 3; yy <= y; yy++) L.set(0, yy, 6, B.ladder, F.dir(0));
  L.set(-2, y + 2, 9, B.carving, CARVING.sandMoon); L.set(2, y + 2, 9, B.carving, CARVING.sandMoon);
  // the hall
  for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) {
    L.set(a, y, b, (a + b) % 2 ? B.sandstone : B.stonebrick);
    for (let yy = y + 1; yy <= y + 5; yy++) L.set(a, yy, b, 0);
  }
  for (const [a, b] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) for (let yy = y + 1; yy <= y + 5; yy++) L.set(a, yy, b, yy === y + 3 ? B.carving : B.sandstone, yy === y + 3 ? CARVING.sandMoon : 0);
  // bookshelves along the west wall; behind one, a lever in a hidden nook, with a sun over it
  for (let b = -2; b <= 2; b++) {
    L.set(-4, y + 1, b, ...piece('bookshelf', F.dir(1)));
    if (b === s.shelf) { L.set(-5, y + 1, b, B.lever, F.dir(3) + 1); L.set(-5, y + 3, b, B.carving, CARVING.sandSun); }
  }
  for (const b of [-2, 2]) L.set(5, y + 3, b, B.glowcap, GLOW.lamp);
  L.set(-4, y + 1, -4, B.torch); L.set(4, y + 1, -4, B.torch); L.set(-4, y + 1, 4, B.torch); L.set(4, y + 1, 4, B.torch);
  // the vault door in the north wall, the vault behind it
  L.set(0, y + 1, -5, B.doorlo, F.dir(2)); L.set(0, y + 2, -5, B.doorhi, F.dir(2));
  L.set(0, y + 3, -5, B.carving, CARVING.sandSun);
  for (let a = -2; a <= 2; a++) for (const b of [-6, -7]) for (let yy = y + 1; yy <= y + 2; yy++) L.set(a, yy, b, 0);
  L.set(-2, y + 1, -7, B.chest); L.set(2, y + 1, -7, B.chest);
  L.set(0, y + 2, -8, B.glowcap, GLOW.lamp);
  L.set(0, y + 1, -7, ...piece('vase', F.dir(2)));
  void r;
}

// What kind of chest is at (x, y, z) in one of these places, or null.
export function exploreChestKind(s, x, y, z) {
  if (s.kind === 'temple') {
    const v = s.vault;
    if (x >= v.x0 && x <= v.x1 && z >= v.z0 && z <= v.z1 && y >= v.y0 && y <= v.y1) return 'temple_vault';
    return Math.abs(y - s.y) < 16 ? 'temple' : null;
  }
  if (s.kind === 'city') {
    if (x < s.x0 || x > s.x1 || z < s.z0 || z > s.z1 || Math.abs(y - s.floor) > 8) return null;
    const H = s.hall;
    return x >= H.x0 && x <= H.x1 && z >= H.z0 && z <= H.z1 ? 'city_vault' : 'city';
  }
  if (s.kind === 'caverns') return x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1 && Math.abs(y - s.floor) < 6 ? 'caverns' : null;
  if (s.kind === 'wizard') return Math.abs(y - s.y) < 30 ? 'wizard' : null;
  if (s.kind === 'falls') return Math.abs(y - s.y) < 4 ? 'falls' : null;
  return Math.abs(y - s.y) < 8 ? s.kind : null;
}
// Trees stay off these places.
export const exploreClear = (s, x, z) => (s.kind === 'temple' || s.kind === 'witch' || s.kind === 'spring' || s.kind === 'wizard')
  || (s.kind === 'city' && Math.abs(x - s.stair.x) <= 6 && Math.abs(z - s.stair.z) <= 6);
