// Land 4: building a planned settlement (gen/town.js) a chunk at a time: its roads (bridges over water,
// canals), its centre and the centre's feature, every building (eras/buildings.js, or the era's own), its
// walls, gates and towers, the harbour and ships, the street lamps. Only what touches the chunk is built:
// the plan's parts are indexed by chunk once (byChunk), so a big city costs a chunk no more than its share.

import { rng, hash2 } from '../noise.js';
import { CHUNK, SEA, B, DIRS, MEMORIAL, CHARRED, BLOCKS, LOGS } from '../defs.js';
import { mat, put, fill, clear, piece, foundation, lampPost, ship, soft, AIR, FIXED_LAND, FIX6_LAND, FIX7_LAND, stepsDown, doorCut } from '../eras/common.js';
const OPEN7 = new Set(['park', 'farm', 'pen', 'market']);
import { BUILD, pick } from '../eras/buildings.js';
import { eraOf, paletteFor } from '../eras/index.js';
import { K } from '../land2.js';

const SNOWY = new Set([K.TUNDRA, K.SNOWY, K.SPIKES, K.GLACIER]);

// The parts of a plan touching chunk (cx, cz): { roads, lots, docks, lamps, centre, wall }
function partsIn(s, cx, cz) {
  let idx = s._byChunk;
  if (!idx) {
    idx = new Map();
    const add = (x0, z0, x1, z1, list, v) => {
      for (let a = Math.floor(x0 / CHUNK); a <= Math.floor(x1 / CHUNK); a++) for (let b = Math.floor(z0 / CHUNK); b <= Math.floor(z1 / CHUNK); b++) {
        const k = a * 65536 + b; let e = idx.get(k);
        if (!e) { e = { roads: [], lots: [], docks: [], lamps: [] }; idx.set(k, e); }
        e[list].push(v);
      }
    };
    const P = s.plan;
    for (const rd of P.roads) add(Math.min(rd.a[0], rd.b[0]) - rd.w, Math.min(rd.a[1], rd.b[1]) - rd.w, Math.max(rd.a[0], rd.b[0]) + rd.w, Math.max(rd.a[1], rd.b[1]) + rd.w, 'roads', rd);
    for (const L of P.lots) add(L.x0 - 4, L.z0 - 4, L.x1 + 4, L.z1 + 4, 'lots', L);
    for (const d of P.docks) { add(d.x0 - 1, d.z0 - 1, d.x1 + 1, d.z1 + 1, 'docks', d); if (d.ship) add(d.ship.x - d.ship.len, d.ship.z - d.ship.len, d.ship.x + d.ship.len, d.ship.z + d.ship.len, 'docks', d); }
    for (const l of P.lamps) add(l[0], l[1], l[0], l[1], 'lamps', l);
    Object.defineProperty(s, '_byChunk', { value: idx, enumerable: false });
  }
  return idx.get(cx * 65536 + cz) || { roads: [], lots: [], docks: [], lamps: [] };
}

// The build context for a settlement: its era, palette by biome, detail and snow.
function contextOf(s, seed, colAt, G) {
  let C = s._ctx;
  if (!C) {
    const E = eraOf(s.era);
    C = { E, P: paletteFor(E, s.kind2 ?? s.landKind, s.coast), seed, site: s, detail: G?.detail ?? 1, crews: G?.crews || 'friendly', snow: SNOWY.has(s.landKind) || s.variant === 'snowy', ruined: s.variant === 'ruined', fix: (G?.v ?? 4) >= FIXED_LAND, fix6: (G?.v ?? 4) >= FIX6_LAND, fix7: (G?.v ?? 4) >= FIX7_LAND };
    Object.defineProperty(s, '_ctx', { value: C, enumerable: false });
  }
  return { ...C, colAt };
}

// A burned settlement: everything that burns is charred (wood to charred planks and logs, cloth, glass,
// doors and thatch gone, a roof mostly fallen in), the same in every chunk (by place, not by order).
const LOG_SET = new Set(LOGS);
function burnedWriter(w, seed, s, fix) {
  const lots = fix ? [...s.plan.lots, s.plan.centre] : s.plan.lots;      // (with fix: the centre burned as the buildings did)
  const out = Object.create(w);
  out.set = (x, y, z, id, m = 0) => {
    // (with fix: no lantern is left hanging)
    if (fix && id > 0) {
      // (each column of a building burned down to its own height, burnable or not, so nothing is left over a
      // burned-away block: the walls stand a block or two)
      const L = lots.find((q) => x >= q.x0 - 1 && x <= q.x1 + 1 && z >= q.z0 - 1 && z <= q.z1 + 1);
      if ((L && y > L.y + 1 + Math.floor(hash2(seed + 913, x, z) * 2)) || id === B.lantern) { w.set(x, y, z, 0, 0); return; }
    }
    if (id > 0 && BLOCKS[id]?.burn) {
      const h = hash2(seed + 911 + y * 7, x, z), L = lots.find((q) => x >= q.x0 - 1 && x <= q.x1 + 1 && z >= q.z0 - 1 && z <= q.z1 + 1);
      const high = L && y > L.y + 4;
      if (fix && L && y > L.y + 1 + Math.floor(hash2(seed + 913, x, z) * 2)) id = 0;
      else if (fix && L) { if (LOG_SET.has(id) || BLOCKS[id].burn.char === CHARRED.log) { id = B.charred; m = CHARRED.log; } else if (BLOCKS[id].burn.char != null) { id = B.charred; m = h < 0.15 ? CHARRED.ash : CHARRED.planks; } else if (y <= L.y) { id = B.charred; m = CHARRED.ash; } else id = 0; }
      else if (fix || (high && h < 0.7)) id = 0;      // (with fix: what burns outside the buildings is gone)
      else if (LOG_SET.has(id) || BLOCKS[id].burn.char === CHARRED.log) { id = B.charred; m = CHARRED.log; }
      else if (BLOCKS[id].burn.char != null && h < 0.75) { id = B.charred; m = h < 0.15 ? CHARRED.ash : CHARRED.planks; }
      else id = 0;
      if (id === 0) m = 0;
    } else if (id === B.glass || id === B.doorlo || id === B.doorhi || id === B.thatch || id === B.bed_white || (id >= B.wool_white && id <= B.bed_pink)) { id = 0; m = 0; }
    w.set(x, y, z, id, m);
  };
  return out;
}

export function buildSettlement(w0, s, colAt, seed, G) {
  const w = s.variant === 'burned' ? burnedWriter(w0, seed, s, (G?.v ?? 4) >= FIXED_LAND) : w0;
  const cx = Math.floor(w.X0 / CHUNK), cz = Math.floor(w.Z0 / CHUNK);
  const C = contextOf(s, seed, colAt, G), { P, E } = C, plan = s.plan;
  w.fix7 = C.fix7;              // (furnish: a room across a chunk's side furnished the same from both chunks)
  const here = partsIn(s, cx, cz);
  // roads first (buildings stand beside them, the centre over them)
  for (const rd of here.roads) road(w, rd, C);
  if (w.touches(plan.centre.x0 - 1, plan.centre.z0 - 1, plan.centre.x1 + 1, plan.centre.z1 + 1)) centre(w, s, plan.centre, C);
  for (const L of here.lots) {
    if (!w.touches(L.x0 - 3, L.z0 - 3, L.x1 + 3, L.z1 + 3)) continue;
    const f = E.build?.[L.kind] || BUILD[L.kind] || BUILD.house;
    f(w, L, C);
  }
  // (land 7: steps down from every building's door to the ground before it, whoever built it, once all are
  // built (a neighbour's foundation cuts the slope round it): an era's halls and temples had doors over drops)
  if (C.fix7 && !C.ruined) for (const L of here.lots) if (!L.ruined && L.doorAt && !OPEN7.has(L.kind) && w.touches(L.x0 - 3, L.z0 - 3, L.x1 + 3, L.z1 + 3)) { doorCut(w, L.doorAt[0], L.y, L.doorAt[1], L.door, P); stepsDown(w, L.doorAt[0], L.y, L.doorAt[1], L.door, P, colAt, 0, true); }
  if (plan.wall && touchesWall(w, plan.wall)) cityWall(w, plan.wall, C, s);
  for (const d of here.docks) dock(w, d, C, s);
  for (const [x, z] of here.lamps) {
    if (!w.inside(x, z)) continue;
    if (C.fix && inFront(plan, x, z)) continue;          // (with fix: never right in front of a door)
    const c = colAt(x, z);
    if (c.h < c.wl || w.get(x, c.h + 1, z) !== 0 && !soft(w.get(x, c.h + 1, z))) continue;
    // (with fix: on the ground as it is now, a road's cutting or a terrace lower than the land was)
    let gy = c.h;
    if (C.fix) while (gy > c.h - 8 && (w.get(x, gy, z) === 0 || soft(w.get(x, gy, z)))) gy--;
    if (C.fix && C.site.variant === 'burned') continue;       // (with fix: the street lamps burned down too)
    if (C.ruined) { put(w, x, gy + 1, z, P.lampPost || mat('fence')); continue; }
    E.build?.lamp ? E.build.lamp(w, x, gy, z, C) : lampPost(w, x, gy, z, P, 2);
  }
}

// ---- a road: the era's paving on the ground, a bridge over water, a canal
function road(w, rd, C) {
  const { P, colAt } = C, [ax, az] = rd.a, [bx, bz] = rd.b;
  const vx = bx - ax, vz = bz - az, L2 = vx * vx + vz * vz || 1, half = rd.w / 2;
  const surf = rd.kind === 'main' ? P.road || P.path : rd.kind === 'lane' ? P.lane || P.path : P.street || P.path;
  for (let x = w.X0; x < w.X0 + CHUNK; x++) for (let z = w.Z0; z < w.Z0 + CHUNK; z++) {
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / L2)), px = ax + vx * t, pz = az + vz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d > half) continue;
    const c = colAt(x, z), edge = d > half - 1;
    if (rd.kind === 'canal') {
      const y = Math.max(c.h, SEA);
      if (edge) { put(w, x, y, z, P.kerb || P.found); clear(w, x, y + 1, z, x, y + 4, z); continue; }
      put(w, x, y - 2, z, P.found); fill(w, x, y - 1, z, x, y, z, mat('water')); clear(w, x, y + 1, z, x, y + 4, z);
      continue;
    }
    if (c.h < c.wl) {
      // a bridge over water (or a causeway, built up from the bottom)
      const y = c.wl + 1;
      if (rd.kind === 'causeway' || C.E.causeways) { for (let yy = c.h + 1; yy < y; yy++) put(w, x, yy, z, P.found); put(w, x, y, z, surf); }
      else { put(w, x, y, z, P.bridge || mat('pineplanks')); if (edge) put(w, x, y + 1, z, P.rail || mat('fence')); else clear(w, x, y + 1, z, x, y + 3, z); }
      continue;
    }
    for (let yy = c.h + 1; yy <= c.h + 5; yy++) { const id = w.get(x, yy, z); if (id > 0 && (soft(id) || id === B.ashlog || id === B.pinelog)) w.set(x, yy, z, 0); }
    put(w, x, c.h, z, edge && rd.w >= 4 ? P.kerb || surf : (C.ruined && hash2(C.seed + 77, x, z) < 0.4) ? mat('turf') : surf);
    // (with fix: over a cave's mouth, the road is built up from below rather than left hanging)
    if (C.fix) for (let yy = c.h - 1; yy > c.h - 8 && (w.get(x, yy, z) === 0 || w.get(x, yy, z) === B.water || soft(w.get(x, yy, z))); yy--) put(w, x, yy, z, P.found);
  }
}

// Is (x, z) in front of a building's door (the step out and the cells beside it)?
function inFront(plan, x, z) {
  for (const L of plan.lots) {
    if (x < L.x0 - 3 || x > L.x1 + 3 || z < L.z0 - 3 || z > L.z1 + 3) continue;
    const [dx, dz] = DIRS[L.door ?? 2];
    const fx = dz ? (L.doorAt?.[0] ?? (L.x0 + L.x1) >> 1) : dx > 0 ? L.x1 + 1 : L.x0 - 1;
    const fz = dx ? (L.doorAt?.[1] ?? (L.z0 + L.z1) >> 1) : dz > 0 ? L.z1 + 1 : L.z0 - 1;
    for (const k of [0, -1]) if (Math.abs(x - fx - dx * k) <= 1 && Math.abs(z - fz - dz * k) <= 1) return true;
  }
  return false;
}

// ---- the centre: paved, with the era's feature in the middle and the bell beside it
function centre(w, s, c, C) {
  const { P, E } = C;
  foundation(w, c, c.y, P, C.colAt, { floor: P.plaza || P.path, h: 12, fix: C.fix });
  // a border and a pattern in the paving
  for (let x = c.x0; x <= c.x1; x++) for (let z = c.z0; z <= c.z1; z++) {
    if (x === c.x0 || x === c.x1 || z === c.z0 || z === c.z1) put(w, x, c.y, z, P.kerb || P.found);
    else if ((x + z) % 4 === 0 && P.plaza2) put(w, x, c.y, z, P.plaza2);
  }
  const x = s.x, z = s.z, y = c.y;
  if (E.build?.centre) E.build.centre(w, c, C, s);
  else feature(w, c.feature, x, y, z, C);
  // the bell (ring it: everyone goes home) and lights at the corners
  put(w, x + 3, y + 1, z + 3, P.found); w.set(x + 3, y + 2, z + 3, B.bell, 0);      // (with fix: no corner lamp in its place)
  if (C.ruined) return;
  for (const [a, b] of [[c.x0 + 1, c.z0 + 1], [c.x1 - 1, c.z0 + 1], [c.x0 + 1, c.z1 - 1], [c.x1 - 1, c.z1 - 1]]) if (!C.fix || a !== x + 3 || b !== z + 3) E.build?.lamp ? E.build.lamp(w, a, y, b, C) : lampPost(w, a, y, b, P, 2);
  if (s.variant === 'burned') put(w, x - 3, y + 1, z + 3, [B.memorial, MEMORIAL.burned]);
}
// The centre's feature: well, fountain, statue, obelisk, firepit, tree, pool, shrine
export function feature(w, kind, x, y, z, C) {
  const { P } = C;
  switch (kind) {
    case 'fountain': {
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const ring = Math.max(Math.abs(a), Math.abs(b)) === 2; put(w, x + a, y, z + b, ring ? P.trim || P.found : mat('water')); if (ring) put(w, x + a, y + 1, z + b, P.trim || P.found); }
      for (let k = 1; k <= 3; k++) put(w, x, y + k, z, P.column || P.found);
      put(w, x, y + 4, z, mat('water'));
      break;
    }
    case 'statue': case 'guardian': {
      fill(w, x - 1, y + 1, z - 1, x + 1, y + 1, z + 1, P.trim || P.found);
      for (let k = 2; k <= 4; k++) put(w, x, y + k, z, P.statue || P.found);
      put(w, x - 1, y + 4, z, P.statue || P.found); put(w, x + 1, y + 4, z, P.statue || P.found); put(w, x, y + 5, z, P.statue || P.found);
      break;
    }
    case 'obelisk': {
      fill(w, x - 1, y + 1, z - 1, x + 1, y + 1, z + 1, P.found);
      for (let k = 2; k <= 9; k++) put(w, x, y + k, z, P.obelisk || P.found);
      put(w, x, y + 10, z, mat('giltstone'));
      break;
    }
    case 'firepit': {
      for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]]) put(w, x + a, y + 1, z + b, P.found);
      put(w, x, y + 1, z, mat('campfire'));
      break;
    }
    case 'tree': {
      for (let k = 1; k <= 4; k++) put(w, x, y + k, z, P.treeLog || mat('cherrylog'));
      for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) for (let k = 4; k <= 6; k++) if (Math.abs(a) + Math.abs(b) + Math.abs(k - 5) * 2 < 5 && w.get(x + a, y + k, z + b) === 0) put(w, x + a, y + k, z + b, P.leaves || mat('cherryleaves'));
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if ((a || b) && w.get(x + a, y + 1, z + b) === 0) put(w, x + a, y + 1, z + b, mat('petals'));
      break;
    }
    case 'pool': {
      fill(w, x - 2, y, z - 2, x + 2, y, z + 2, mat('water')); fill(w, x - 2, y - 1, z - 2, x + 2, y - 1, z + 2, P.found);
      for (const [a, b] of [[-3, -3], [3, 3], [-3, 3], [3, -3]]) put(w, x + a, y + 1, z + b, piece('stonelantern'));
      break;
    }
    case 'head': {        // a great carved head of dark stone
      for (let k = 1; k <= 4; k++) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (!(k === 4 && Math.abs(a) + Math.abs(b) > 1)) put(w, x + a, y + k, z + b, b === 1 && k === 3 && a !== 0 ? mat('obsidian') : b === 1 && k === 2 && a === 0 ? mat('relief') : mat('basalt'));
      break;
    }
    case 'shrine': {
      fill(w, x - 1, y + 1, z - 1, x + 1, y + 1, z + 1, P.found);
      put(w, x, y + 2, z, piece('brazier'));
      break;
    }
    default: {           // a well
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const mid = !a && !b;
        for (let yy = y - 3; yy <= y; yy++) put(w, x + a, yy, z + b, mid ? (yy === y - 3 ? mat('clay') : mat('water')) : P.found);
        if (!mid) put(w, x + a, y + 1, z + b, a && b ? mat('fence') : AIR);
        put(w, x + a, y + 3, z + b, P.roof2 || mat('plankslab'));
      }
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) put(w, x + a, y + 2, z + b, mat('fence'));
    }
  }
}

// ---- walls round a town or city, with towers and gates
function touchesWall(w, W) {
  if (W.round) return w.touches(W.x - W.r - 4, W.z - W.r - 4, W.x + W.r + 4, W.z + W.r + 4) && !(w.X0 > W.x - W.r * 0.6 && w.X0 + 15 < W.x + W.r * 0.6 && w.Z0 > W.z - W.r * 0.6 && w.Z0 + 15 < W.z + W.r * 0.6);
  return w.touches(W.x0 - 4, W.z0 - 4, W.x1 + 4, W.z1 + 4) && !(w.X0 > W.x0 + 3 && w.X0 + 15 < W.x1 - 3 && w.Z0 > W.z0 + 3 && w.Z0 + 15 < W.z1 - 3);
}
function cityWall(w, W, C, s) {
  const { P, E, colAt } = C, wm = P.cityWall || P.found, H = W.h;
  const base = s.y;
  const onWall = (x, z) => (W.round ? Math.abs(Math.hypot(x - W.x, z - W.z) - W.r) <= 1 : (Math.abs(x - W.x0) <= 1 || Math.abs(x - W.x1) <= 1) && z >= W.z0 - 1 && z <= W.z1 + 1 || (Math.abs(z - W.z0) <= 1 || Math.abs(z - W.z1) <= 1) && x >= W.x0 - 1 && x <= W.x1 + 1);
  const outerEdge = (x, z) => (W.round ? Math.hypot(x - W.x, z - W.z) - W.r > 0.4 : x <= W.x0 - 1 || x >= W.x1 + 1 || z <= W.z0 - 1 || z >= W.z1 + 1);
  for (let x = w.X0; x < w.X0 + CHUNK; x++) for (let z = w.Z0; z < w.Z0 + CHUNK; z++) {
    // towers
    const tw = W.towers.find(([tx, tz]) => Math.abs(x - tx) <= 2 && Math.abs(z - tz) <= 2);
    const gate = W.gates.find(([gx, gz]) => Math.abs(x - gx) <= 2 && Math.abs(z - gz) <= 2);
    if (!tw && !onWall(x, z) && !(gate && (Math.abs(x - gate[0]) <= 3 && Math.abs(z - gate[1]) <= 3) && onWallNear(W, x, z))) continue;
    const c = colAt(x, z);
    // (land 6: a tower stands level, at its middle's ground; on a slope each column had its own floor and
    // top, and its ladder could stand higher than the wall it leaned on)
    const ct = C.fix6 && tw ? colAt(tw[0], tw[1]) : c, g = Math.max(ct.h, Math.min(ct.wl, base - 2));
    const top = Math.max(base + H, g + 3) + (tw ? 4 : 0) + (gate && !tw && (Math.abs(x - gate[0]) === 2 || Math.abs(z - gate[1]) === 2) ? 3 : 0);
    if (C.ruined && hash2(C.seed + 31, x, z) < 0.35) { for (let yy = g + 1; yy <= g + 2; yy++) put(w, x, yy, z, mat('mossrubble')); continue; }
    for (let yy = Math.min(c.h, g) - 2; yy <= top; yy++) put(w, x, yy, z, yy === top && E.wallTop ? E.wallTop : wm);
    // the walk along the top, crenellations on the outside
    if (outerEdge(x, z) || tw) { if ((x + z) % 2 === 0) put(w, x, top + 1, z, P.crenel || wm); }
    // gates: an opening through, a lantern each side
    if (gate && Math.abs(x - gate[0]) <= 1 && Math.abs(z - gate[1]) <= 1 && !tw) {
      const gy = Math.max(colAt(gate[0], gate[1]).h, base - 1);
      clear(w, x, gy + 1, z, x, gy + 4, z);
      put(w, x, gy, z, P.road || P.path);
    }
    if (tw && Math.abs(x - tw[0]) <= 1 && Math.abs(z - tw[1]) <= 1) {
      // a room in the tower with a ladder up
      for (let yy = g + 1; yy < top; yy++) put(w, x, yy, z, AIR);
      // (land 6: against the tower's own wall, in one column: the block it leaned on was in the next column,
      // which a chunk border could clear after it was set)
      if (C.fix6) { if (x === tw[0] && z === tw[1] - 1) for (let yy = g + 1; yy <= top; yy++) w.set(x, yy, z, B.ladder, 0); } else if (x === tw[0] && z === tw[1]) for (let yy = g + 1; yy <= top; yy++) w.set(x, yy, z, B.ladder, 0), w.set(x, yy, z - 1, wm[0], wm[1]);
    }
  }
  // towers' roofs (the era's) over their top
  for (const [tx, tz] of W.towers) {
    if (!w.touches(tx - 3, tz - 3, tx + 3, tz + 3) || C.ruined) continue;
    const c = colAt(tx, tz), top = Math.max(base + H, Math.max(c.h, base - 2) + 3) + 4;
    if (E.towerCap) { put(w, tx, top + 2, tz, P.light || mat('lantern')); continue; }
    put(w, tx, top + 1, tz, mat('fence')); put(w, tx, top + 2, tz, P.light || mat('lantern'));
  }
  // an era's gatehouse over each gate (a gate tower, a lacquered hall)
  if (E.build?.gate && !C.ruined) for (const [gx, gz] of W.gates) {
    if (!w.touches(gx - 4, gz - 4, gx + 4, gz + 4)) continue;
    const top = Math.max(base + H, Math.max(colAt(gx, gz).h, base - 2) + 3);
    E.build.gate(w, gx, top, gz, 0, C);
  }
}
// The host rebuilds a burned settlement's building (villagers.js rebuildHouse): its lot built again, fresh,
// straight into the live world ({ get, set } in world coordinates), a chunk's slice at a time.
export function rebuildLot(world, s, n, colAt, seed, G) {
  const L = s.plan.lots[n];
  if (!L) return false;
  const C = { ...contextOf(s, seed, colAt, G), ruined: false };
  const f = C.E.build?.[L.kind] || BUILD[L.kind] || BUILD.house;
  for (let cx = Math.floor((L.x0 - 3) / CHUNK); cx <= Math.floor((L.x1 + 3) / CHUNK); cx++) for (let cz = Math.floor((L.z0 - 3) / CHUNK); cz <= Math.floor((L.z1 + 3) / CHUNK); cz++) {
    const X0 = cx * CHUNK, Z0 = cz * CHUNK;
    const inside = (x, z) => x >= X0 && x < X0 + CHUNK && z >= Z0 && z < Z0 + CHUNK;
    const w = { X0, Z0, inside, touches: (a, b, c, d) => a <= X0 + 15 && c >= X0 && b <= Z0 + 15 && d >= Z0,
      get: (x, y, z) => (inside(x, z) ? world.get(x, y, z) : -1), set: (x, y, z, id, m = 0) => { if (inside(x, z) && y > 0) world.set(x, y, z, id, m); } };
    f(w, { ...L, ruined: false }, C);
  }
  return true;
}
// Building at run time (towns/plans.js: a town growing, a commission, settlers mending a ruin): the context
// and the builder for lot L of settlement s, for the caller to run against its own writer (which only records:
// nothing here writes to the world, and world generation never calls it, so land output is untouched).
export function lotBuilder(s, L, colAt, seed, G) {
  const C = { ...contextOf(s, seed, colAt, G), ruined: false };
  const f = C.E.build?.[L.kind] || BUILD[L.kind] || BUILD.house;
  return { C, build: (w) => f(w, { ...L, ruined: false }, C) };
}
const onWallNear = (W, x, z) => (W.round ? Math.abs(Math.hypot(x - W.x, z - W.z) - W.r) <= 2.5 : true);

// ---- a harbour: a pier on posts, crates and barrels, a lantern at its end; a ship at anchor beside it
function dock(w, d, C, s) {
  const { P, E } = C, y = d.y;
  if (w.touches(d.x0 - 1, d.z0 - 1, d.x1 + 1, d.z1 + 1)) {
    for (let x = Math.max(d.x0, w.X0); x <= Math.min(d.x1, w.X0 + 15); x++) for (let z = Math.max(d.z0, w.Z0); z <= Math.min(d.z1, w.Z0 + 15); z++) {
      put(w, x, y, z, P.deck || mat('pineplanks'));
      clear(w, x, y + 1, z, x, y + 4, z);
      if ((x + z) % 3 === 0) for (let yy = y - 1; yy > 1; yy--) { const id = w.get(x, yy, z); if (!soft(id)) break; put(w, x, yy, z, P.post || mat('pinelog')); }
      const edge = x === d.x0 || x === d.x1 || z === d.z0 || z === d.z1;
      if (edge && (x + z) % 4 === 0) put(w, x, y + 1, z, mat('fence'));
    }
    const [fx, fz] = DIRS[d.dir];
    const ex = fx > 0 ? d.x1 : fx < 0 ? d.x0 : (d.x0 + d.x1) >> 1, ez = fz > 0 ? d.z1 : fz < 0 ? d.z0 : (d.z0 + d.z1) >> 1;
    if (!C.ruined) lampPost(w, ex, y, ez, P, 1);
    const r = rng((C.seed ^ d.x0 * 31 ^ d.z0) | 0);
    for (let i = 0; i < 4; i++) { const x = d.x0 + Math.floor(r() * (d.x1 - d.x0 + 1)), z = d.z0 + Math.floor(r() * (d.z1 - d.z0 + 1)); if (w.get(x, y + 1, z) === 0) put(w, x, y + 1, z, r() < 0.5 ? mat('barrel') : piece('crate')); }
  }
  const S = d.ship;
  if (S && w.touches(S.x - S.len, S.z - S.len, S.x + S.len, S.z + S.len) && !C.ruined) ship(w, S.x, S.y, S.z, S.dir, { len: S.len, style: S.style, colors: S.colors, beam: E.ships?.beam, fix6: C.fix6 }, rng((C.seed ^ S.x * 131 ^ S.z * 71) | 0));
  void s;
}
void pick; void BUILD;
