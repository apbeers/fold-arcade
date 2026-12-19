// More places to discover (sites.js plans and builds them with these), from the seed alone and pure, like
// everything in sites.js (it runs in the world worker too):
//
//   Big places, one per region of 8 x 8 chunks (sites.js bigSite, rolls 0.75 up):
//     - castles on hilltops: curtain walls with crenellations, corner towers, a moat, a gatehouse with a
//       drawbridge worked by levers (switches.js), a keep with a throne room and quarters, a dungeon of
//       cells below and a treasure vault behind it; intact or ruined and overgrown. Monsters come to them
//       at night (mobs.js)
//     - fishing villages on a shore: houses on stilts over the water, a boardwalk, piers and boats
//     - mountain monasteries (or a watch post on a lower peak) on the top of a peak, with a winding stair
//       cut down the mountain from their gate
//   Small places, one chunk each (sites.js smallSite, rolls 0.115 to 0.75):
//     - hill forts: a log palisade on a hilltop, a lookout tower, a campfire and a supply chest
//     - ice caves under snowy mountains: a hollow lined with ice, snow and crystal, a tunnel down to it
//     - frozen shrines on the very tallest peaks: ice pillars round a chest of rare things
//
// Big places are built in a turned frame (frame()): local +b points along DIRS[d], so a castle's gate or
// a village's shore can face any way with one plan.

import { hash2, rng } from './noise.js';
import { CHUNK, HEIGHT, SEA, B, DIRS, CARPET0, BED0, WOOL0, MEMORIAL, LEAVES } from './defs.js';
import { KINDS } from './furniture.js';
import { col, flatEnough, placeName, groundUnder, house, villageName, VILLAGE_KINDS } from './sites.js';
import { genOf } from './worldgen.js';

const MEADOW = 0, FOREST = 1, DESERT = 2, TUNDRA = 3, HIGH = 4, SHORE = 5, LAKE = 6;
export const LANDMARKS = ['castle', 'monastery', 'watchpost'];

// A piece of furniture as [block, meta] facing world direction f (furniture.js: meta = kind << 2 | facing).
const piece = (key, f) => { const k = KINDS.find((q) => q.key === key); return [k.blockId, (k.index << 2) | f]; };

// A frame turned so local +b (local "south") points along DIRS[d], centred on (cx, cz).
export function frame(cx, cz, d) {
  const k = (d + 2) % 4;
  const R = (a, b) => { let x = a, z = b; for (let i = 0; i < k; i++) { const t = x; x = -z; z = t; } return [cx + x, cz + z]; };
  return {
    R,
    dir: (ld) => (ld + k) % 4,            // a local direction (DIRS index) in the world
    across: k % 2,                        // fence gates: local a runs along world x (0) or z (1)
  };
}
// Writing through a frame.
function local(w, F) {
  return {
    set(a, y, b, id, m = 0) { const [x, z] = F.R(a, b); w.set(x, y, z, id, m); },
    get(a, y, b) { const [x, z] = F.R(a, b); return w.get(x, y, z); },
    in(a, b) { const [x, z] = F.R(a, b); return w.inside(x, z); },
  };
}
const boundsOf = (F, a0, b0, a1, b1) => {
  const pts = [F.R(a0, b0), F.R(a1, b0), F.R(a0, b1), F.R(a1, b1)];
  return { x0: Math.min(...pts.map((p) => p[0])), x1: Math.max(...pts.map((p) => p[0])), z0: Math.min(...pts.map((p) => p[1])), z1: Math.max(...pts.map((p) => p[1])) };
};
// Fill under (x, z) from y - 1 down to the ground (at most `deep` blocks): a foundation.
function foundation(w, x, y, z, id = B.stone, deep = 40) {
  for (let yy = y - 1; yy > 1 && yy > y - deep; yy--) {
    const b = w.get(x, yy, z);
    if (b !== 0 && b !== B.water && b !== B.tuft && !LEAVES.has(b) && b !== B.snow) break;
    w.set(x, yy, z, id);
  }
}
// Points of a region to look at: every `step` blocks, `margin` in from its edges.
function* regionPoints(rx, rz, REGION, step, margin) {
  const span = REGION * CHUNK, X0 = rx * span, Z0 = rz * span;
  for (let z = Z0 + margin; z <= Z0 + span - margin; z += step) for (let x = X0 + margin; x <= X0 + span - margin; x += step) yield [x, z];
}

// Trees stay off a big place: a castle's ground, a mountain place's top and stair.
export function landmarkClear(b, x, z) {
  if (b.kind === 'castle') return x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1;
  if (Math.abs(x - b.x) <= 12 && Math.abs(z - b.z) <= 12) return true;
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (b.stairAt.has((x + dx) * 65536 + (z + dz))) return true;
  return false;
}

// ================================================================ castles
export function planCastle(seed, rx, rz, REGION) {
  // the best hilltop: high, higher than the land round it, and even enough to build on
  let best = null;
  const RING = [[-19, -19], [0, -19], [19, -19], [-19, 0], [19, 0], [-19, 19], [0, 19], [19, 19], [-10, -10], [10, -10], [-10, 10], [10, 10]];
  for (const [x, z] of regionPoints(rx, rz, REGION, 8, 32)) {
    const c = col(seed, x, z);
    if (c.h <= SEA + 4 || c.h > HEIGHT - 34 || c.biome === LAKE || c.biome === SHORE) continue;
    const ring = RING.map(([dx, dz]) => col(seed, x + dx, z + dz).h);
    const lo = Math.min(...ring);
    if (lo <= SEA + 1) continue;
    const spread = Math.max(c.h, ...ring) - Math.min(c.h, lo);
    if (spread > 12) continue;
    const mean = ring.reduce((s, v) => s + v, 0) / ring.length;
    const score = c.h - spread * 0.4 + (c.h - mean) * 0.6;
    if (!best || score > best.score) best = { x, z, h: c.h, mean, score };
  }
  if (!best) return null;
  const r = rng((seed ^ Math.imul(rx, 4271) ^ Math.imul(rz, 6833) ^ 0xca57) | 0);
  const { x, z } = best, y = Math.round((best.h * 2 + best.mean) / 3);
  const gate = Math.floor(r() * 4), ruined = r() < 0.35;
  const F = frame(x, z, gate);
  const at = (a, yy, b) => { const [wx, wz] = F.R(a, b); return [wx, yy, wz]; };
  const span = [-1, 0, 1];
  return {
    kind: 'castle', key: `castle:${rx},${rz}`, name: placeName(seed, 'castle', x, z), kindName: ruined ? 'Ruined castle' : 'Castle',
    variant: ruined ? 'ruined' : 'intact', x, z, y, r: 22, x0: x - 21, z0: z - 21, x1: x + 21, z1: z + 21, gate,
    // the drawbridge: lowered across the moat, or raised against the gatehouse; any lever on lowers it
    levers: ruined ? [] : [at(0, y + 3, 11), at(2, y + 1, 19)],
    bridgeDown: span.flatMap((a) => [16, 17, 18].map((b) => at(a, y, b))),
    bridgeUp: span.flatMap((a) => [0, 1, 2].map((dy) => at(a, y + dy, 16))),
    vault: boundsOf(F, -3, -12, 3, -9),
    seed2: Math.floor(r() * 1e9),
  };
}

export function buildCastle(w, s, colAt) {
  const F = frame(s.x, s.z, s.gate), L = local(w, F), y = s.y, ruined = s.variant === 'ruined';
  const hv = (a, b, k) => { const [x, z] = F.R(a, b); return hash2(s.seed2 + k, x, z); };
  const ring = (a, b) => Math.max(Math.abs(a), Math.abs(b));
  const leaf = B.ashleaves;
  // masonry: stone brick with some rubble; a ruined castle's walls crumble more the higher they go
  const gone = (a, yy, b) => ruined && (hv(a, b, 99) < 0.07 && yy > y + 1 || hv(a, b, yy * 3 + 2) < Math.min(0.85, 0.03 + Math.max(0, yy - y - 2) * 0.085));
  const stone = (a, yy, b) => { const v = hv(a, b, yy * 3 + 1); return ruined ? (v < 0.45 ? B.mossrubble : v < 0.6 ? B.rubble : B.stonebrick) : (v < 0.08 ? B.mossrubble : v < 0.16 ? B.rubble : B.stonebrick); };
  const wall = (a, yy, b) => { if (!gone(a, yy, b)) L.set(a, yy, b, stone(a, yy, b)); };
  const solidAt = (a, yy, b) => L.get(a, yy, b) > 0;

  // ---- the ground: a level platform on a stone plinth, the moat round the walls
  for (let a = -20; a <= 20; a++) for (let b = -20; b <= 20; b++) {
    if (!L.in(a, b)) continue;
    const [x, z] = F.R(a, b), c = colAt(x, z), rg = ring(a, b);
    for (let yy = y + 1; yy <= Math.max(c.h + 1, y + 14); yy++) w.set(x, yy, z, 0);
    w.set(x, y, z, B.stone);
    foundation(w, x, y, z);
    if (rg >= 16 && rg <= 18) {                   // the moat
      w.set(x, y, z, 0);
      for (let yy = y - 1; yy >= y - 3; yy--) w.set(x, yy, z, B.water);
      w.set(x, y - 4, z, B.clay);
      foundation(w, x, y - 4, z);
      continue;
    }
    const v = hv(a, b, 1);
    if (rg <= 12) {
      if (ruined) { w.set(x, y, z, v < 0.6 ? B.turf : B.path); if (v < 0.3) w.set(x, y + 1, z, v < 0.03 ? B.berrybush : B.tuft); }
      else w.set(x, y, z, Math.abs(a) <= 1 && b > 1 ? B.path : v < 0.35 ? B.gravel : B.path);
    } else if (rg <= 15) w.set(x, y, z, B.stonebrick);
    else { w.set(x, y, z, Math.abs(a) <= 1 && b > 0 ? B.path : B.turf); if (!(Math.abs(a) <= 2 && b > 0) && v < 0.15) w.set(x, y + 1, z, B.tuft); }
    w.set(x, y - 1, z, B.dirt);
  }

  // ---- curtain walls with a walk along the top and crenellations
  for (let a = -14; a <= 14; a++) for (let b = -14; b <= 14; b++) {
    const rg = ring(a, b);
    if (rg < 13 || !L.in(a, b)) continue;
    if (Math.abs(a) >= 11 && Math.abs(b) >= 11) continue;          // a corner tower
    if (b >= 12 && Math.abs(a) <= 4) continue;                    // the gatehouse
    for (let yy = y + 1; yy <= y + 6; yy++) wall(a, yy, b);
    if (rg === 14 && (a + b) % 2 === 0) wall(a, y + 7, b);
    if (ruined && rg === 13 && hv(a, b, 5) < 0.12 && solidAt(a, y + 6, b)) L.set(a, y + 7, b, leaf);
  }

  // ---- corner towers: two rooms and a roof, a ladder, doorways to the courtyard and the wall walk
  for (const sa of [-1, 1]) for (const sb of [-1, 1]) {
    const ta = sa * 13, tb = sb * 13;
    for (let da = -2; da <= 2; da++) for (let db = -2; db <= 2; db++) {
      const a = ta + da, b = tb + db;
      if (!L.in(a, b)) continue;
      const edge = Math.abs(da) === 2 || Math.abs(db) === 2;
      for (let yy = y + 1; yy <= y + 11; yy++) {
        if (edge) wall(a, yy, b);
        else L.set(a, yy, b, yy === y + 6 || yy === y + 11 ? (ruined && hv(a, b, yy) < 0.5 ? 0 : B.stonebrick) : 0);
      }
      if (edge && (da + db) % 2 === 0) wall(a, y + 12, b);
    }
    // doorway from the courtyard, openings onto the wall walks, arrow slits
    for (const yy of [y + 1, y + 2]) L.set(sa * 11, yy, sb * 12, 0);
    for (const yy of [y + 7, y + 8]) { L.set(sa * 11, yy, sb * 13, 0); L.set(sa * 13, yy, sb * 11, 0); }
    for (const yy of [y + 3, y + 9]) { L.set(sa * 15, yy, tb, 0); L.set(ta, yy, sb * 15, 0); }
    // the ladder against the outer wall, through holes in the floors
    const la = ta + sa, lb = tb;
    for (let yy = y + 1; yy <= y + 11; yy++) if (solidAt(la + sa, yy, lb)) L.set(la, yy, lb, B.ladder, F.dir(sa > 0 ? 1 : 3));
    if (!ruined) L.set(ta - sa, y + 1, tb - sb, B.torch);
    else L.set(ta - sa, y + 5, tb, B.cobweb);
  }

  // ---- the gatehouse: two towers round a passage, gates and a lever inside, the drawbridge outside
  for (let a = -4; a <= 4; a++) for (let b = 12; b <= 15; b++) {
    if (!L.in(a, b)) continue;
    for (let yy = y + 1; yy <= y + 9; yy++) {
      if (Math.abs(a) <= 1 && yy <= y + 2) { L.set(a, yy, b, ruined && yy === y + 1 && hv(a, b, 7) < 0.2 ? B.rubble : 0); continue; }
      wall(a, yy, b);
    }
    L.set(a, y, b, Math.abs(a) <= 1 ? B.path : B.stonebrick);
    const edge = Math.abs(a) === 4 || b === 12 || b === 15;
    if (edge && (a + b) % 2 === 0) wall(a, y + 10, b);
  }
  for (const [x, yy, z] of s.bridgeDown) if (w.inside(x, z)) w.set(x, yy, z, 0);
  if (ruined) {
    // the old bridge lies rotting across the moat
    for (const [x, yy, z] of s.bridgeDown) if (w.inside(x, z) && hash2(s.seed2 + 11, x, z) > 0.12) w.set(x, yy, z, B.oldplanks);
  } else {
    for (let a = -1; a <= 1; a++) L.set(a, y + 1, 12, B.gate, F.across);
    L.set(0, y + 3, 11, B.lever, F.dir(2) + 1);                 // on the lintel over the gates
    for (const [x, yy, z] of s.bridgeUp) w.set(x, yy, z, B.pineplanks);
    L.set(2, y + 1, 19, B.lever, 0);                            // on the far bank
    L.set(-2, y + 1, 19, B.fence); L.set(-2, y + 2, 19, B.lantern);
    for (const a of [-2, 2]) L.set(a, y + 2, 11, B.torch, F.dir(2) + 1);
  }

  // ---- the keep: a throne room, the quarters above, a roof to look out from
  const K = { a0: -5, a1: 5, b0: -8, b1: 2 };
  for (let a = K.a0; a <= K.a1; a++) for (let b = K.b0; b <= K.b1; b++) {
    if (!L.in(a, b)) continue;
    const edge = a === K.a0 || a === K.a1 || b === K.b0 || b === K.b1;
    L.set(a, y, b, B.stonebrick);
    for (let yy = y + 1; yy <= y + 11; yy++) {
      if (edge) { wall(a, yy, b); continue; }
      const floor = yy === y + 6 || yy === y + 11;
      L.set(a, yy, b, floor && !(ruined && hv(a, b, yy) < (yy === y + 11 ? 0.7 : 0.25)) ? (yy === y + 6 ? B.pineplanks : B.stonebrick) : 0);
    }
    if (edge && (a + b) % 2 === 0) wall(a, y + 12, b);
    if (ruined && !edge && hv(a, b, 31) < 0.1 && L.get(a, y + 11, b) > 0) L.set(a, y + 12, b, leaf);
  }
  // door, windows, banners
  if (!ruined) { L.set(0, y + 1, 2, B.doorlo, F.dir(2)); L.set(0, y + 2, 2, B.doorhi, F.dir(2)); }
  else { L.set(0, y + 1, 2, 0); L.set(0, y + 2, 2, 0); }
  for (const b of [-6, -3, 0]) for (const a of [K.a0, K.a1]) for (const yy of [y + 3, y + 8]) if (solidAt(a, yy, b) || !ruined) L.set(a, yy, b, ruined ? 0 : B.glass);
  for (const [a, y0, y1] of [[-2, 2, 4], [2, 2, 4], [0, 3, 5]]) for (let yy = y + y0; yy <= y + y1; yy++) if (!ruined || hv(a, yy, 3) < 0.4) L.set(a, yy, K.b0, WOOL0 + 4);
  // the throne room: a red carpet to the throne, lanterns on posts, tables
  for (let b = -5; b <= 1; b++) if (!ruined || hv(0, b, 8) < 0.5) L.set(0, y + 1, b, CARPET0 + 4);
  L.set(-1, y + 1, -6, B.stonebrick); L.set(1, y + 1, -6, B.stonebrick);
  L.set(0, y + 1, -6, ...piece('chair', F.dir(2)));
  for (const a of [-3, 3]) for (const b of [-4, 0]) {
    if (ruined) { if (hv(a, b, 9) < 0.5) L.set(a, y + 1, b, B.fence); continue; }
    L.set(a, y + 1, b, B.fence); L.set(a, y + 2, b, B.lantern);
  }
  if (!ruined) { L.set(-4, y + 1, -2, ...piece('table', F.dir(1))); L.set(4, y + 1, -2, ...piece('table', F.dir(3))); }
  // the ladder up through the floors, in the back corner
  for (let yy = y + 1; yy <= y + 11; yy++) if (solidAt(5, yy, -7)) L.set(4, yy, -7, B.ladder, F.dir(1));
  // the quarters: beds, bookshelves, a chest
  const up = y + 7;
  if (!ruined) {
    L.set(-3, up, -7, BED0 + 4); L.set(-1, up, -7, BED0 + 4);
    for (const b of [-4, -3, -2]) L.set(-4, up, b, ...piece('bookshelf', F.dir(1)));
    L.set(2, up, -3, ...piece('table', F.dir(2))); L.set(2, up, -2, ...piece('chair', F.dir(0)));
    L.set(3, up, 1, B.torch); L.set(-3, up, 1, B.torch);
  } else {
    L.set(-3, up, -7, B.cobweb); L.set(3, up + 2, 0, B.cobweb);
  }
  if (L.get(2, y + 6, -7) > 0) L.set(2, up, -7, B.chest);

  // ---- the dungeon under the keep: cells either side of a corridor, the vault behind
  const yd = y - 8;
  for (let a = -5; a <= 5; a++) for (let b = -13; b <= 2; b++) {
    if (!L.in(a, b)) continue;
    const vaultPart = b < -8;
    if (vaultPart && Math.abs(a) > 4) continue;
    const edge = vaultPart ? (Math.abs(a) === 4 || b === -13 || b === -8) : (Math.abs(a) === 5 || b === -8 || b === 2);
    for (let yy = yd; yy <= y - 3; yy++) {
      if (edge || yy === yd || yy === y - 3) L.set(a, yy, b, hv(a, b, yy + 40) < (ruined ? 0.5 : 0.3) ? B.mossrubble : B.stonebrick);
      else L.set(a, yy, b, 0);
    }
    for (const yy of [y - 2, y - 1]) if (!solidAt(a, yy, b)) L.set(a, yy, b, B.stone);
  }
  // cell walls and bars
  for (const sa of [-1, 1]) {
    for (const b of [-4, 0]) for (let a = 2; a <= 4; a++) for (let yy = yd + 1; yy <= y - 4; yy++) L.set(sa * a, yy, b, B.stonebrick);
    for (const [b0, b1] of [[-7, -5], [-3, -1]]) {
      for (let b = b0; b <= b1; b++) {
        const mid = b === b0 + 1;
        const m = (1 << F.dir(0)) | (1 << F.dir(2));               // bars join along the corridor
        if (mid) { L.set(sa * 2, yd + 1, b, B.gate, 1 - F.across); L.set(sa * 2, yd + 2, b, 0); continue; }
        L.set(sa * 2, yd + 1, b, B.fence, m); L.set(sa * 2, yd + 2, b, B.fence, m);
      }
      L.set(sa * 4, yd + 3, b0, B.cobweb);
      if (hv(sa, b0, 12) < 0.5) L.set(sa * 4, yd + 1, b1, B.bedroll);
      if (hv(sa, b0, 13) < 0.6) L.set(sa * 3, yd, b0 + 1, B.mossrubble);
    }
  }
  L.set(3, yd + 1, -6, B.chest);
  L.set(0, yd + 3, -6, B.cobweb);
  // down from the keep: a ladder in the front corner
  for (let yy = yd + 1; yy <= y; yy++) { L.set(-5, yy, 1, B.stonebrick); L.set(-4, yy, 1, B.ladder, F.dir(3)); }
  L.set(-4, y + 1, 1, 0);
  // the vault: a door at the end of the corridor, chests on a glowing floor
  if (!ruined) { L.set(0, yd + 1, -8, B.doorlo, F.dir(2)); L.set(0, yd + 2, -8, B.doorhi, F.dir(2)); }
  else { L.set(0, yd + 1, -8, 0); L.set(0, yd + 2, -8, 0); }
  L.set(0, yd, -10, B.glowgel); L.set(0, yd, -11, B.glowgel);
  L.set(-2, yd + 1, -12, B.chest); L.set(2, yd + 1, -12, B.chest);
  L.set(-3, yd + 1, -12, B.barrel); L.set(3, yd + 1, -9, B.barrel);

  // ---- the courtyard: a well, a stable, a smithy, lanterns
  for (let a = -10; a <= -8; a++) for (let b = -7; b <= -5; b++) {
    const mid = a === -9 && b === -6;
    for (let yy = y - 3; yy <= y; yy++) L.set(a, yy, b, mid ? (yy === y - 3 ? B.clay : B.water) : B.stonebrick);
    if (!mid) L.set(a, y + 1, b, (a !== -9 && b !== -6) ? B.fence : 0);
    if (!ruined) L.set(a, y + 3, b, B.plankslab);
  }
  for (const [a, b] of [[-10, -7], [-8, -7], [-10, -5], [-8, -5]]) if (!ruined) L.set(a, y + 2, b, B.fence);
  // the stable: posts, a slab roof, hay
  for (let a = -11; a <= -8; a++) for (let b = 4; b <= 9; b++) {
    if ((a === -11 || a === -8) && (b === 4 || b === 9)) { L.set(a, y + 1, b, B.fence); L.set(a, y + 2, b, B.fence); }
    if (!ruined || hv(a, b, 14) < 0.4) L.set(a, y + 3, b, B.plankslab);
  }
  L.set(-11, y + 1, 6, B.hay); L.set(-11, y + 1, 7, B.hay); if (!ruined) L.set(-11, y + 2, 6, B.hay);
  // the smithy
  L.set(10, y + 1, 6, B.forge); L.set(10, y + 1, 7, B.barrel); L.set(9, y + 1, 9, B.workbench);
  if (!ruined) {
    for (const [a, b] of [[-7, 10], [7, 10], [-7, -10], [7, -10]]) { L.set(a, y + 1, b, B.fence); L.set(a, y + 2, b, B.fence); L.set(a, y + 3, b, B.lantern); }
  } else {
    // ivy and saplings in the corners
    for (let n = 0; n < 14; n++) {
      const a = Math.floor(hv(n, 0, 21) * 25) - 12, b = Math.floor(hv(n, 0, 22) * 25) - 12;
      if (Math.abs(a) <= 6 && b >= -9 && b <= 3) continue;
      if (L.get(a, y + 1, b) === 0) L.set(a, y + 1, b, leaf);
      if (L.get(a, y + 2, b) === 0 && n % 3 === 0) L.set(a, y + 2, b, leaf);
    }
  }
}

// ================================================================ fishing villages
const FISH_PROFS = ['fisher', 'fisher', 'cook', 'fisher', 'smith', 'cartographer'];
export function planFishing(seed, rx, rz, REGION) {
  let best = null;
  for (const [x, z] of regionPoints(rx, rz, REGION, 8, 36)) {
    const c = col(seed, x, z);
    if (c.h < SEA || c.h > SEA + 2) continue;
    const d = DIRS.findIndex(([dx, dz]) => [10, 16, 22].every((k) => col(seed, x + dx * k, z + dz * k).h < SEA - 1) && col(seed, x - dx * 10, z - dz * 10).h >= SEA);
    if (d < 0) continue;
    const plan = fishingPlan(seed, rx, rz, x, z, c, d);
    // the stretch of shore with the most houses over the water
    if (plan && (!best || plan.wet > best.wet)) best = plan;
  }
  return best;
}
function fishingPlan(seed, rx, rz, x, z, c, d) {
  const r = rng((seed ^ Math.imul(rx, 3301) ^ Math.imul(rz, 7121) ^ 0xf15) | 0);
  const F = frame(x, z, d);
  const houses = [];
  const plot = (a, b, door, stilts) => {
    const box = boundsOf(F, a - 3, b - 3, a + 3, b + 3), [mx, mz] = F.R(a, b);
    const pts = [[box.x0, box.z0], [box.x1, box.z0], [box.x0, box.z1], [box.x1, box.z1], [mx, mz]].map(([px, pz]) => col(seed, px, pz).h);
    if (stilts) { if (pts.some((h) => h >= SEA - 1)) return; }
    else if (!flatEnough(seed, box.x0, box.z0, box.x1, box.z1, 2) || pts[4] <= SEA) return;
    houses.push({ type: 'house', ...box, y: stilts ? SEA + 1 : pts[4], door: F.dir(door), stilts, prof: FISH_PROFS[houses.length % FISH_PROFS.length], color: Math.floor(r() * 12) });
  };
  for (const a of [-16, -6, 6, 16]) plot(a, 11, 0, true);           // over the water, doors onto the boardwalk
  for (const a of [-10, 10]) plot(a, -11, 2, false);                // on the shore behind
  const wet = houses.filter((h) => h.stilts).length;
  if (wet < 3 || houses.length < 4) return null;
  const boats = [];
  for (const [a, b] of [[2, 19], [-10, 18], [12, 18]]) {
    const [bx, bz] = F.R(a, b);
    if (col(seed, bx, bz).h < SEA - 1) boats.push([bx + 0.5, SEA, bz + 0.5]);
  }
  const box = boundsOf(F, -23, -15, 23, 22);
  const base = placeName(seed, 'village', x, z);
  return {
    kind: 'village', variant: 'fishing', key: `village:${rx},${rz}`, name: villageName(base, 'fishing'), kindName: VILLAGE_KINDS.fishing,
    x, z, y: c.h, r: 30, ...box, dir: d, biome: c.biome, wet,
    style: { wall: B.oldplanks, post: B.pinelog, floor: B.pineplanks, roof: 'gable', roofId: B.pineplanks },
    parts: [{ type: 'square', ...boundsOf(F, -3, -3, 3, 3), y: c.h }, ...houses], houses, boats, arms: [], lamps: [],
  };
}

export function buildFishing(w, s, colAt, seed) {
  const F = frame(s.x, s.z, s.dir), L = local(w, F);
  // a deck over the water on log posts, or boards laid on the shore
  const deck = (a, b, post, ashore = true) => {
    const [x, z] = F.R(a, b);
    if (!w.inside(x, z)) return;
    const c = colAt(x, z);
    if (c.h >= SEA) {
      if (!ashore) return;
      w.set(x, c.h, z, B.oldplanks);
      for (let yy = c.h + 1; yy <= c.h + 4; yy++) w.set(x, yy, z, 0);
      return;
    }
    w.set(x, SEA + 1, z, B.oldplanks);
    for (let yy = SEA + 2; yy <= SEA + 4; yy++) w.set(x, yy, z, 0);
    if (post) for (let yy = SEA; yy > c.h; yy--) w.set(x, yy, z, B.pinelog);
  };
  // the landing: boards round a bell, barrels and nets
  const y = s.y;
  if (w.touches(s.x0, s.z0, s.x1, s.z1)) {
    for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) {
      if (!L.in(a, b)) continue;
      const [x, z] = F.R(a, b);
      for (let yy = y + 1; yy <= y + 6; yy++) w.set(x, yy, z, 0);
      w.set(x, y, z, (a + b) % 2 ? B.oldplanks : B.pineplanks);
      foundation(w, x, y, z, B.dirt, 6);
    }
    L.set(2, y + 1, -2, B.stonebrick); L.set(2, y + 2, -2, B.bell);
    L.set(-2, y + 1, -2, B.barrel); L.set(-3, y + 1, -2, B.barrel); L.set(-2, y + 2, -2, B.barrel);
    for (const [a, b] of [[-3, 3], [3, 3]]) { L.set(a, y + 1, b, B.fence); L.set(a, y + 2, b, B.fence); L.set(a, y + 3, b, B.lantern); }
  }
  // the boardwalk along the shore, and down from the landing to it
  for (let a = -22; a <= 22; a++) for (let b = 4; b <= 7; b++) deck(a, b, (b === 4 || b === 7) && a % 4 === 0, Math.abs(a) <= 3);
  // piers out between the houses, lanterns at their ends
  for (const pa of [-11, 0, 11]) {
    const wide = pa === 0 ? [-1, 0, 1] : [0];
    for (let b = 8; b <= 20; b++) for (const o of wide) deck(pa + o, b, b % 4 === 0 && (o !== 0 || wide.length === 1), false);
    if (L.get(pa, SEA + 1, 20) === B.oldplanks) { L.set(pa, SEA + 2, 20, B.fence); L.set(pa, SEA + 3, 20, B.lantern); }
    if (L.get(pa, SEA + 1, 14) === B.oldplanks) L.set(pa + (pa === 0 ? 1 : 0), SEA + 2, 14, B.barrel);
  }
  for (let a = -22; a <= 22; a += 11) { const [x, z] = F.R(a, 4); if (w.inside(x, z) && w.get(x, SEA + 1, z) === B.oldplanks) { w.set(x, SEA + 2, z, B.fence); w.set(x, SEA + 3, z, B.lantern); } }
  for (const p of s.houses) {
    if (!w.touches(p.x0 - 2, p.z0 - 2, p.x1 + 2, p.z1 + 2)) continue;
    const r = rng((seed ^ Math.imul(p.x0, 31) ^ Math.imul(p.z0, 17)) | 0);
    house(w, p, s.style, r);
  }
}

// ================================================================ mountain monasteries and watch posts
export function planMountain(seed, rx, rz, REGION) {
  let best = null;
  for (const [x, z] of regionPoints(rx, rz, REGION, 8, 40)) {
    const c = col(seed, x, z);
    if (c.biome === HIGH && c.h >= SEA + 48 && (!best || c.h > best.h)) best = { x, z, h: c.h };
  }
  if (!best) return null;
  // climb to the very top
  let { x: px, z: pz, h: ph } = best;
  for (let i = 0; i < 24; i++) {
    let moved = false;
    for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2], [2, 2], [-2, 2], [2, -2], [-2, -2]]) {
      const h = col(seed, px + dx, pz + dz).h;
      if (h > ph) { px += dx; pz += dz; ph = h; moved = true; break; }
    }
    if (!moved) break;
  }
  const big = ph >= SEA + 60;
  const kind = big ? 'monastery' : 'watchpost';
  const half = big ? [7, 5] : [4, 4];
  // the top is cut down to the level of the ground round the platform's edge, so it sits in the peak
  const edge = [];
  for (const sa of [-1, 0, 1]) for (const sb of [-1, 0, 1]) if (sa || sb) edge.push(col(seed, px + sa * (half[0] + 1), pz + sb * (half[1] + 1)).h);
  const y = Math.min(HEIGHT - 24, Math.max(ph - 12, Math.round(edge.reduce((t, v) => t + v, 0) / edge.length)));
  const r = rng((seed ^ Math.imul(rx, 2909) ^ Math.imul(rz, 5381) ^ 0x7095) | 0);
  // the gate faces the gentlest way down, where the stair starts
  let d = 0, gentlest = -1;
  for (let k = 0; k < 4; k++) { const h = col(seed, px + DIRS[k][0] * 16, pz + DIRS[k][1] * 16).h; if (h > gentlest) { gentlest = h; d = k; } }
  const F = frame(px, pz, d);
  // ---- the stair: straight out of the gate, then round and down the mountain
  // s: the height of the step's top in half blocks (odd: a slab). Each step drops at most half a block,
  // so it can be walked; it cuts into the mountain where the ground is higher and stands on a footing
  // where it is lower.
  const stair = [], stairAt = new Map();
  let s = 2 * (y + 1);
  const put = (a, b, sv) => {
    const [x, z] = F.R(a, b), key = x * 65536 + z;
    if (stairAt.has(key)) return;
    stairAt.set(key, sv); stair.push([x, z, sv]);
  };
  const step = (a, b) => {
    const [x, z] = F.R(a, b), t = 2 * (col(seed, x, z).h + 1);
    s = Math.max(s - 1, Math.min(s, t));
    return t;
  };
  const r0 = Math.ceil(Math.hypot(half[0] + 1, half[1] + 1)) + 2;
  for (let b = half[1] + 1; b <= r0; b++) { put(0, b, s); put(-1, b, s); }
  const turn = r() < 0.5 ? 1 : -1;
  let th = 0, la = 0, lb = r0;
  for (let n = 0; n < 1400; n++) {
    th += 0.7 / (r0 + th * 1.1);
    const rad = r0 + th * 1.1;                             // about 7 blocks further out each time round
    const na = Math.round(Math.sin(th) * rad * turn), nb = Math.round(Math.cos(th) * rad);
    if (na === la && nb === lb) continue;
    const cells = (na !== la && nb !== lb) ? [[na, lb], [na, nb]] : [[na, nb]];
    let done = false;
    for (const [a, b] of cells) {
      const t = step(a, b);
      put(a, b, s);
      // a second column on the outside
      const oa = Math.round(Math.sin(th) * (rad + 1) * turn), ob = Math.round(Math.cos(th) * (rad + 1));
      put(oa === a && ob === b ? a + Math.sign(a) : oa, ob, s);
      const [x, z] = F.R(a, b);
      if ((t >= s && t <= 2 * (ph - 26)) || col(seed, x, z).h < SEA + 1) done = true;
    }
    la = na; lb = nb;
    if (done || rad > 46) break;
  }
  let x0 = px - 12, z0 = pz - 12, x1 = px + 12, z1 = pz + 12;
  const byChunk = new Map();
  for (const e of stair) {
    x0 = Math.min(x0, e[0] - 1); x1 = Math.max(x1, e[0] + 1); z0 = Math.min(z0, e[1] - 1); z1 = Math.max(z1, e[1] + 1);
    const k = `${Math.floor(e[0] / CHUNK)},${Math.floor(e[1] / CHUNK)}`;
    if (!byChunk.has(k)) byChunk.set(k, []);
    byChunk.get(k).push(e);
  }
  return {
    kind, key: `${kind}:${rx},${rz}`, name: placeName(seed, kind, px, pz), kindName: big ? 'Mountain monastery' : 'Mountain watch post',
    x: px, z: pz, y, r: 12, peak: ph, x0, z0, x1, z1, d, half, stair, stairAt, byChunk,
  };
}

export function buildMountain(w, s, colAt) {
  const F = frame(s.x, s.z, s.d), L = local(w, F), y = s.y, [ha, hb] = s.half;
  // ---- the stair's steps in this chunk
  for (const [x, z, sv] of s.byChunk.get(`${Math.floor(w.X0 / CHUNK)},${Math.floor(w.Z0 / CHUNK)}`) || []) {
    const half = sv % 2 === 1, top = half ? (sv - 1) / 2 : sv / 2 - 1;     // the block the step's top is in
    for (let yy = top + 1; yy <= top + 4; yy++) w.set(x, yy, z, 0);
    if (half) { w.set(x, top, z, B.stoneslab); w.set(x, top - 1, z, B.stonebrick); foundation(w, x, top - 1, z, B.stone); }
    else { w.set(x, top, z, B.stonebrick); foundation(w, x, top, z, B.stone); }
    if (hash2(s.peak + 3, x, z) < 0.04 && w.get(x, top + 1, z) === 0) w.set(x, top + 1, z, B.torch);
  }
  // ---- the top of the mountain, cut level on a stone footing
  for (let a = -ha - 1; a <= ha + 1; a++) for (let b = -hb - 1; b <= hb + 1; b++) {
    if (!L.in(a, b)) continue;
    const [x, z] = F.R(a, b), c = colAt(x, z);
    for (let yy = y + 1; yy <= Math.max(c.h, y) + 4; yy++) w.set(x, yy, z, 0);
    w.set(x, y, z, Math.abs(a) <= ha && Math.abs(b) <= hb ? B.stonebrick : B.snow);
    foundation(w, x, y, z, B.stonebrick);                         // a built footing where the peak falls away
  }
  if (s.kind === 'watchpost') return watchpost(L, F, y);
  // ---- the monastery: a cloister wall, a chapel with a snowy roof, a bell tower, a little garden
  const stone = (a, yy, b) => (hash2(s.peak + yy, ...F.R(a, b)) < 0.2 ? B.mossrubble : B.stonebrick);
  for (let a = -ha; a <= ha; a++) for (let b = -hb; b <= hb; b++) {
    if (Math.abs(a) !== ha && Math.abs(b) !== hb) continue;
    if (b === hb && Math.abs(a) <= 1) continue;                  // the gate
    L.set(a, y + 1, b, stone(a, y + 1, b)); L.set(a, y + 2, b, stone(a, y + 2, b)); L.set(a, y + 3, b, B.stoneslab);
  }
  for (const a of [-2, 2]) { L.set(a, y + 1, hb + 1, B.fence); L.set(a, y + 2, hb + 1, B.lantern); }
  // the chapel
  const C = { a0: -5, a1: 5, b0: -5, b1: 1 };
  for (let a = C.a0; a <= C.a1; a++) for (let b = C.b0; b <= C.b1; b++) {
    const edge = a === C.a0 || a === C.a1 || b === C.b0 || b === C.b1;
    for (let yy = y + 1; yy <= y + 5; yy++) L.set(a, yy, b, edge ? stone(a, yy, b) : 0);
  }
  for (let i = 0; i <= 5; i++) {
    const yy = y + 6 + i;
    for (let b = C.b0 - 1; b <= C.b1 + 1; b++) {
      for (const a of i === 5 ? [0] : [C.a0 + i, C.a1 - i]) { L.set(a, yy, b, B.pineplanks); L.set(a, yy + 1, b, B.snow); }
      if (b === C.b0 || b === C.b1) for (let a = C.a0 + i + 1; a <= C.a1 - i - 1; a++) L.set(a, yy, b, B.stonebrick);
    }
  }
  L.set(0, y + 1, C.b1, B.doorlo, F.dir(2)); L.set(0, y + 2, C.b1, B.doorhi, F.dir(2));
  for (const [a, b] of [[C.a0, -3], [C.a1, -3], [C.a0, -1], [C.a1, -1], [-2, C.b0], [2, C.b0]]) L.set(a, y + 3, b, B.glass);
  L.set(0, y + 7, C.b1, B.glass);
  // inside: an altar, benches, bookshelves, candles and a chest
  for (const a of [-1, 0, 1]) L.set(a, y + 1, -4, B.stonebrick);
  L.set(0, y + 2, -4, B.lantern);
  for (const a of [-2, 2]) for (const b of [-2, 0]) L.set(a, y + 1, b, ...piece('gardenbench', F.dir(0)));
  L.set(-4, y + 1, -4, ...piece('bookshelf', F.dir(1))); L.set(4, y + 1, -4, ...piece('bookshelf', F.dir(3)));
  L.set(-4, y + 1, -3, ...piece('bookshelf', F.dir(1)));
  L.set(4, y + 1, 0, B.chest);
  L.set(-4, y + 1, 0, B.torch); L.set(4, y + 1, -2, B.torch);
  // the bell tower
  for (let a = 4; a <= 6; a++) for (let b = 2; b <= 4; b++) {
    const corner = (a === 4 || a === 6) && (b === 2 || b === 4);
    for (let yy = y + 1; yy <= y + 6; yy++) L.set(a, yy, b, stone(a, yy, b));
    for (let yy = y + 7; yy <= y + 9; yy++) L.set(a, yy, b, corner ? B.pinelog : 0);
    L.set(a, y + 10, b, B.stonebrick); L.set(a, y + 11, b, B.snow);
  }
  L.set(5, y + 7, 3, B.bell);
  // the garden: frostbells in good soil, a hay bale
  for (let a = -6; a <= -3; a++) for (let b = 2; b <= 4; b++) { L.set(a, y, b, B.dirt); if ((a + b) % 2 === 0) L.set(a, y + 1, b, B.frostbell); }
  L.set(-6, y + 1, 4, B.hay);
  for (const b of [2, 4]) L.set(2, y + 1, b, B.bedroll);
}
function watchpost(L, F, y) {
  // a stone tower with a door toward the stair, a ladder to a fire on the roof
  for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
    const edge = Math.abs(a) === 2 || Math.abs(b) === 2;
    for (let yy = y + 1; yy <= y + 8; yy++) L.set(a, yy, b, edge ? ((a * 7 + b * 3 + yy) % 5 === 0 ? B.mossrubble : B.stonebrick) : yy === y + 8 ? B.stonebrick : 0);
    if (edge && (a + b) % 2 === 0) L.set(a, y + 9, b, B.stonebrick);
  }
  L.set(0, y + 1, 2, B.doorlo, F.dir(2)); L.set(0, y + 2, 2, B.doorhi, F.dir(2));
  for (let yy = y + 1; yy <= y + 8; yy++) L.set(0, yy, -1, B.ladder, F.dir(0));
  for (const [a, b] of [[-2, 0], [2, 0], [0, -2]]) L.set(a, y + 5, b, 0);
  L.set(-1, y + 1, 1, B.chest); L.set(1, y + 1, 1, B.barrel); L.set(1, y + 1, -1, B.bedroll);
  L.set(-1, y + 3, 0, B.torch);
  L.set(1, y + 9, 1, B.campfire);
  for (const a of [-3, 3]) { L.set(a, y + 1, 3, B.fence); L.set(a, y + 2, 3, B.lantern); }
}

// ================================================================ small places
// The new small place for chunk (cx, cz), if any: h is the middle column, roll its roll (sites.js).
export function smallLandmark(seed, cx, cz, h, roll, site) {
  if (roll < 0.115 || roll >= 0.75) return null;
  const x = cx * CHUNK + 8, z = cz * CHUNK + 8;
  if (roll < 0.135) {
    if ((h.biome === HIGH && h.h >= SEA + 46) || (h.biome === TUNDRA && h.h >= SEA + 10 && h.h < HEIGHT - 20)) {
      const y = h.h - 10;
      return site('icecave', { y, r: 8, deep: true });
    }
    return null;
  }
  if (roll < 0.2) {
    if (![MEADOW, FOREST, TUNDRA, HIGH].includes(h.biome) || h.h < SEA + 10 || h.h > HEIGHT - 20) return null;
    const ring = [[12, 0], [-12, 0], [0, 12], [0, -12], [9, 9], [-9, 9], [9, -9], [-9, -9]].map(([dx, dz]) => col(seed, x + dx, z + dz).h);
    if (Math.max(...ring) > h.h + 1 || Math.min(...ring) > h.h - 2) return null;      // the top of a hill
    if (!flatEnough(seed, x - 6, z - 6, x + 6, z + 6, 4)) return null;
    return site('hillfort', { r: 10 });
  }
  // the very tallest peaks: the highest point of the chunk, higher than everything round it
  if (h.h < SEA + 62) return null;
  let top = null;
  for (let dz = -6; dz <= 6; dz += 4) for (let dx = -6; dx <= 6; dx += 4) { const c = col(seed, x + dx, z + dz); if (!top || c.h > top.h) top = { x: x + dx, z: z + dz, h: c.h }; }
  if (top.h < SEA + 68) return null;
  for (let a = 0; a < 8; a++) if (col(seed, top.x + Math.round(Math.cos(a * Math.PI / 4) * 9), top.z + Math.round(Math.sin(a * Math.PI / 4) * 9)).h > top.h) return null;
  // land 3: two chunks can find the same peak (a glacier's flat top): only the highest top near it, or the
  // first chunk of a tie, builds, so shrines never stand in each other
  if ((genOf(seed)?.v || 1) >= 3) {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const o = peakOf(seed, cx + dx, cz + dz);
      if (o && Math.hypot(o.x - top.x, o.z - top.z) < 13 && (o.h > top.h || (o.h === top.h && (dx < 0 || (dx === 0 && dz < 0))))) return null;
    }
  }
  return { ...site('shrine', { r: 6 }), x: top.x, z: top.z, y: Math.min(top.h - 1, HEIGHT - 8) };
}
// The highest point a chunk's shrine would stand on, as above (whatever its roll), or null.
function peakOf(seed, cx, cz) {
  const x = cx * CHUNK + 8, z = cz * CHUNK + 8;
  let top = null;
  for (let dz = -6; dz <= 6; dz += 4) for (let dx = -6; dx <= 6; dx += 4) { const c = col(seed, x + dx, z + dz); if (!top || c.h > top.h) top = { x: x + dx, z: z + dz, h: c.h }; }
  return top.h >= SEA + 68 ? top : null;
}

export const SMALL_MORE = {
  hillfort(w, s, r) {
    const F = frame(s.x, s.z, Math.floor(r() * 4)), L = local(w, F), y = s.y;
    groundUnder(w, s.x - 7, s.z - 7, s.x + 7, s.z + 7, y, B.turf, 9);
    for (let a = -6; a <= 6; a++) for (let b = -6; b <= 6; b++) {
      const m = Math.max(Math.abs(a), Math.abs(b)), sum = Math.abs(a) + Math.abs(b);
      const fence = (m === 6 && sum <= 9) || (sum === 9 && m < 6);
      if (Math.abs(a) <= 1 && b === 0 || a === 0 && b > 0 && b < 6) L.set(a, y, b, B.path);
      if (!fence) continue;
      if (a === 0 && b === 6) { L.set(0, y + 1, 6, B.gate, F.across); L.set(0, y + 2, 6, 0); L.set(0, y + 3, 6, B.pinelog); continue; }
      for (let yy = y + 1; yy <= y + 3; yy++) L.set(a, yy, b, B.pinelog);
      L.set(a, y + 4, b, (a + b) % 2 ? B.fence : B.pinelog);           // sharpened tops
    }
    L.set(0, y + 1, 6 + 1, 0);
    // the lookout tower in a back corner
    for (const [a, b] of [[-5, -5], [-3, -5], [-5, -3], [-3, -3], [-4, -3]]) for (let yy = y + 1; yy <= y + 6; yy++) L.set(a, yy, b, B.pinelog);
    for (let a = -5; a <= -3; a++) for (let b = -5; b <= -3; b++) {
      L.set(a, y + 7, b, B.pineplanks);
      if ((a !== -4 || b !== -4) && !(a === -4 && b === -3)) L.set(a, y + 8, b, B.fence);
    }
    for (let yy = y + 1; yy <= y + 7; yy++) L.set(-4, yy, -2, B.ladder, F.dir(0));
    // the camp: a fire with log seats, the supply chest, bedrolls
    L.set(0, y + 1, 0, B.campfire);
    L.set(-2, y + 1, 0, B.ashlog); L.set(2, y + 1, 0, B.ashlog);
    L.set(3, y + 1, -4, B.chest); L.set(4, y + 1, -4, B.barrel); L.set(4, y + 1, -3, B.hay); L.set(4, y + 2, -4, B.hay);
    L.set(3, y + 1, 2, B.bedroll); L.set(3, y + 1, 3, B.bedroll);
    L.set(-1, y + 1, 4, B.fence); L.set(-1, y + 2, 4, B.lantern);
  },
  icecave(w, s, r, colAt) {
    const { x, z, y } = s;
    const RX = 6.5, RY = 4.2;
    for (let dx = -8; dx <= 8; dx++) for (let dz = -8; dz <= 8; dz++) {
      if (!w.inside(x + dx, z + dz)) continue;
      for (let dy = -6; dy <= 6; dy++) {
        const d = Math.hypot(dx / RX, dy / RY, dz / RX);
        if (d > 1.3) continue;
        const v = hash2(s.cx * 31 + dy, x + dx, z + dz);
        if (d < 1) w.set(x + dx, y + dy, z + dz, dy <= -3 ? B.ice : 0);
        else w.set(x + dx, y + dy, z + dz, v < 0.6 ? B.ice : v < 0.72 ? B.crystal : v < 0.86 ? B.snow : B.stone);
      }
    }
    // crystal and ice hanging from the roof, crystals growing from the floor
    for (let n = 0; n < 12; n++) {
      const dx = Math.floor(r() * 11) - 5, dz = Math.floor(r() * 11) - 5, len = 1 + Math.floor(r() * 3), id = r() < 0.5 ? B.crystal : B.ice;
      if (Math.hypot(dx / RX, dz / RX) > 0.8) continue;
      const roof = y + Math.floor(RY * Math.sqrt(Math.max(0, 1 - (dx / RX) ** 2 - (dz / RX) ** 2)));
      for (let k = 0; k < len; k++) w.set(x + dx, roof - k, z + dz, id);
      if (n % 3 === 0) w.set(x - dx, y - 2, z - dz, B.crystal);
    }
    w.set(x + 2, y - 2, z + 1, B.chest);
    w.set(x - 1, y - 2, z - 2, B.crystal);
    // the way in: a tunnel climbing to the surface
    const [dx, dz] = DIRS[Math.floor(r() * 4)];
    for (let t = 0; t <= 15; t++) {
      const px = x + dx * (5 + t), pz = z + dz * (5 + t), py = y - 2 + t;
      if (py > colAt(px, pz).h + 1) break;
      for (const o of [0, 1]) {
        const qx = px + (dz ? o : 0), qz = pz + (dx ? o : 0);
        for (let yy = py; yy <= py + 2; yy++) w.set(qx, yy, qz, 0);
        if (w.get(qx, py - 1, qz) !== 0) w.set(qx, py - 1, qz, B.snow);
      }
    }
  },
  shrine(w, s, r) {
    const { x, z, y } = s;
    for (let dx = -4; dx <= 4; dx++) for (let dz = -4; dz <= 4; dz++) {
      const d = Math.hypot(dx, dz);
      if (d > 4.2) continue;
      for (let yy = y + 1; yy <= y + 10; yy++) w.set(x + dx, yy, z + dz, 0);
      w.set(x + dx, y, z + dz, d < 1.5 ? B.ice : B.snow);
      foundation(w, x + dx, y, z + dz, B.snow, 12);
    }
    // six ice pillars topped with crystal, frostbells between them
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2, px = Math.round(x + Math.cos(a) * 3.4), pz = Math.round(z + Math.sin(a) * 3.4);
      const tall = 2 + (i % 2);
      for (let k = 1; k <= tall; k++) w.set(px, y + k, pz, B.ice);
      w.set(px, y + tall + 1, pz, B.crystal);
      const fa = a + Math.PI / 6;
      w.set(Math.round(x + Math.cos(fa) * 2.6), y + 1, Math.round(z + Math.sin(fa) * 2.6), B.frostbell);
    }
    // the altar and its chest
    w.set(x, y + 1, z, B.stonebrick);
    w.set(x, y + 2, z, B.chest);
    w.set(x + 1, y + 1, z, B.stoneslab); w.set(x - 1, y + 1, z, B.stoneslab);
    w.set(x, y + 1, z + 2, B.memorial, MEMORIAL.shrine);
    void r;
  },
};
