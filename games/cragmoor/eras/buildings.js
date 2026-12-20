// The kinds of building every era has (eras/README.md), built from an era's data with the shared builders
// (eras/common.js): homes, shops by trade, workshops, taverns, temples, halls, towers, stores, baths, parks,
// farms and pens. An era changes them by its palette, roofs, walls and windows, or replaces one with its own
// builder (era.build[kind]). Each lot is built from its own seed, so no two are alike: size inside the lot,
// storeys, a wing, the roof's shape and ridge, the wall's frame, windows, a chimney, a porch, its insides,
// what stands outside and how old it looks.
//
//   BUILD[kind](w, L, C)   L: the lot (gen/town.js), C: { E, P, colAt, seed, site, detail, snow }

import { rng } from '../noise.js';
import { B, DIRS, WOOL0, CARPET0 } from '../defs.js';
import { TRADES } from './trades.js';
import { doorStep, stepsDown, mat, put, fill, clear, piece, foundation, walls, roof, doorway, furnish, props, wear, ruin, AIR, lampPost } from './common.js';

// a weighted pick: { gable: 3, hip: 1 } or ['gable', 'hip']
export function pick(r, opts) {
  if (Array.isArray(opts)) return opts[Math.floor(r() * opts.length)];
  const e = Object.entries(opts || {}), sum = e.reduce((a, [, v]) => a + v, 0);
  let t = r() * sum;
  for (const [k, v] of e) if ((t -= v) < 0) return k;
  return e[0]?.[0];
}
// The building's box inside its lot: as wide as the lot or a little less, set back from the door side by
// `back` (a front yard); the rest of the lot is its yard.
function bodyOf(L, r, { minW = 5, minD = 5, full = false } = {}) {
  const [dx, dz] = DIRS[L.door];
  const W = L.x1 - L.x0 + 1, D = L.z1 - L.z0 + 1;
  if (full) return { x0: L.x0, z0: L.z0, x1: L.x1, z1: L.z1 };
  const along = dz ? W : D, deep = dz ? D : W;
  const bw = Math.max(minW, along - Math.floor(r() * 3)), bd = Math.max(minD, deep - Math.floor(r() * 3));
  const off = Math.floor(r() * (along - bw + 1));
  // flush against the door side
  let x0, z0;
  if (dz) { x0 = L.x0 + off; z0 = dz > 0 ? L.z1 - bd + 1 : L.z0; return { x0, z0, x1: x0 + bw - 1, z1: z0 + bd - 1 }; }
  z0 = L.z0 + off; x0 = dx > 0 ? L.x1 - bd + 1 : L.x0;
  return { x0, z0, x1: x0 + bd - 1, z1: z0 + bw - 1 };
}
// where the door goes in a body: the middle of the door side, or toward the lot's door spot
function doorIn(b, dir, near) {
  const [dx, dz] = DIRS[dir];
  if (dz) return [Math.max(b.x0 + 1, Math.min(b.x1 - 1, near?.[0] ?? ((b.x0 + b.x1) >> 1))), dz > 0 ? b.z1 : b.z0];
  return [dx > 0 ? b.x1 : b.x0, Math.max(b.z0 + 1, Math.min(b.z1 - 1, near?.[1] ?? ((b.z0 + b.z1) >> 1)))];
}
const inner = (b) => ({ x0: b.x0 + 1, z0: b.z0 + 1, x1: b.x1 - 1, z1: b.z1 - 1 });

// A building with storeys: the common shape of homes, shops, workshops, taverns and the rest. o.use: what's
// inside the ground floor; upper floors are homes. Returns { body, top, door } for builders that add to it.
export function building(w, L, C, o = {}) {
  const { E, P, colAt } = C, r = rng(L.seed | 0);
  const body = o.body || bodyOf(L, r, o);
  const fh = o.fh || E.storey || 4;
  const floors = Math.max(1, o.floors ?? L.floors ?? 1);
  const frame = o.frame || pick(r, E.walls || { plain: 1 });
  const shape = o.roof || pick(r, E.roofs || { gable: 1 });
  const ruined = C.ruined || L.ruined;
  foundation(w, { x0: L.x0, z0: L.z0, x1: L.x1, z1: L.z1 }, L.y, P, colAt, { h: floors * fh + 12, floor: P.yard || P.path, stilts: P.post, fix: C.fix });
  fill(w, body.x0, L.y, body.z0, body.x1, L.y, body.z1, P.floor);
  // a wing out the back on one side, for bigger lots
  const W = body.x1 - body.x0, D = body.z1 - body.z0;
  let wing = null;
  if (!o.noWing && W >= 7 && D >= 7 && r() < 0.45) {
    const [dx, dz] = DIRS[L.door], side = r() < 0.5;
    wing = dz ? { x0: side ? body.x0 : body.x1 - (W >> 1), x1: side ? body.x0 + (W >> 1) : body.x1, z0: dz > 0 ? body.z0 : body.z1 - (D >> 1), z1: dz > 0 ? body.z0 + (D >> 1) : body.z1 }
      : { z0: side ? body.z0 : body.z1 - (D >> 1), z1: side ? body.z0 + (D >> 1) : body.z1, x0: dx > 0 ? body.x0 : body.x1 - (W >> 1), x1: dx > 0 ? body.x0 + (W >> 1) : body.x1 };
    // the main part is then the front half; the wing reaches back from it
    if (dz) { if (dz > 0) body.z0 = body.z0 + (D >> 1); else body.z1 = body.z1 - (D >> 1); } else if (dx > 0) body.x0 = body.x0 + (W >> 1); else body.x1 = body.x1 - (W >> 1);
  }
  const ladder = floors > 1 ? [body.x0 + 1, body.z0 + 1, 3] : null;
  const win = o.window || E.window || 'glass';
  const top = walls(w, body, L.y, P, r, { floors, fh, frame, window: win, every: 2 + Math.floor(r() * 2), upper: P.wall2 && r() < 0.6 ? P.wall2 : null, ladder, fix: C.fix });
  const [doorX, doorZ] = doorIn(body, L.door, L.doorAt);
  doorway(w, doorX, L.y, doorZ, L.door, P, { open: o.open ?? E.openDoors, wide: o.wide });
  if (C.fix && !ruined) doorStep(w, doorX, L.y, doorZ, L.door, P);
  if (C.fix6 && !ruined) stepsDown(w, doorX, L.y, doorZ, L.door, P, colAt);
  const snow = C.snow;
  const rshape = shape === 'dome' && Math.abs(W - D) > 3 ? 'hip' : shape;
  roof(w, body, top, rshape, P, r, { snow, holes: ruined ? 0.5 : 0, over: o.over ?? (rshape === 'flat' || rshape === 'stepped' ? 0 : 1), tip: o.tip });
  if (wing) {
    const wy = walls(w, wing, L.y, P, r, { floors: 1, fh, frame, window: win });
    fill(w, wing.x0 + 1, L.y, wing.z0 + 1, wing.x1 - 1, L.y, wing.z1 - 1, P.floor);
    // open between the wing and the main part
    for (let x = Math.max(wing.x0, body.x0) + 1; x < Math.min(wing.x1, body.x1); x++) for (let z = Math.max(wing.z0, body.z0) + 1; z < Math.min(wing.z1, body.z1); z++) for (let yy = L.y + 1; yy < L.y + fh; yy++) put(w, x, yy, z, AIR);
    roof(w, wing, wy, rshape === 'dome' || rshape === 'cone' ? 'hip' : rshape === 'tiered' ? 'hip' : rshape, P, r, { snow, over: 1 });
    // (land 6: the wing's eaves kept out of the main part's upper floors, which they cut in two)
    if (C.fix6 && floors > 1) {
      const ids = new Set([P.roof?.[0], P.roof2?.[0], B.snow].filter((v) => v != null)), I = inner(body);
      for (let f = 1; f < floors; f++) for (let yy = L.y + f * fh + 1; yy < L.y + (f + 1) * fh; yy++) for (let x = I.x0; x <= I.x1; x++) for (let z = I.z0; z <= I.z1; z++) if (ids.has(w.get(x, yy, z))) put(w, x, yy, z, AIR);
    }
  }
  // a chimney on homes, taverns and workshops (by era)
  if ((o.chimney ?? E.chimney ?? true) && (L.kind === 'house' || L.kind === 'tavern' || L.kind === 'workshop') && r() < 0.6) {
    const cx = r() < 0.5 ? body.x0 : body.x1, cz = r() < 0.5 ? body.z0 : body.z1;
    for (let yy = L.y + 1; yy <= top + Math.ceil(Math.min(W, D) / 2) + 2; yy++) put(w, cx, yy, cz, P.chimney || mat('brick'));
  }
  if (ruined) { ruin(w, body, L.y, top + 6, r, P); if (wing) ruin(w, wing, L.y, top, r, P); return { body, top, door: [doorX, doorZ], wing, r }; }
  // insides, by floor
  const trade = TRADES[L.trade];
  const light = P.inLight || piece(E.inLight || 'lamp');
  for (let f = 0; f < floors; f++) {
    const y = L.y + f * fh, use = f === 0 ? (L.library ? 'library' : o.use || 'home') : 'home';   // (a village's library: shelves of the land's books)
    // (upper floors: with fix, nothing over the ladder's hole)
    furnish(w, { ...inner(body), y }, use, r, { fix: C.fix, fix6: C.fix6 && f === 0, door: L.door, doorAt: f === 0 ? [doorX - DIRS[L.door][0], doorZ - DIRS[L.door][1]] : C.fix && ladder ? [ladder[0], ladder[1]] : [-9999, -9999], trade, bed: L.color, light, rich: C.detail > 1 || L.kind === 'hall', family: L.kind === 'house', table: E.table ? piece(E.table) : null, seat: E.seat, rug: P.rug });
  }
  if (wing) furnish(w, { ...inner(wing), y: L.y }, o.wingUse || (L.kind === 'house' ? 'home' : 'store'), r, { fix: C.fix, door: L.door, doorAt: [-9999, -9999], trade, bed: L.color + 2, light });
  // (with fix: a doorway from the main part into the wing, which shares only a wall with it, so was shut off)
  if (C.fix && wing) {
    const [dx, dz] = DIRS[L.door], line = dz ? (dz > 0 ? body.z0 : body.z1) : (dx > 0 ? body.x0 : body.x1);
    const a = dz ? Math.max(wing.x0, body.x0) + 1 : Math.max(wing.z0, body.z0) + 1, b = dz ? Math.min(wing.x1, body.x1) - 1 : Math.min(wing.z1, body.z1) - 1;
    const at = (t, k) => (dz ? [t, line + dz * k] : [line + dx * k, t]);
    const free = (t) => !ladder || [-1, 0, 1].every((k) => { const [x, z] = at(t, k); return x !== ladder[0] || z !== ladder[1]; });
    const mid = (a + b) >> 1, t = [mid, mid + 1, mid - 1, mid + 2, mid - 2].find((u) => u >= a && u <= b && free(u));
    if (t != null) for (const k of [-1, 0, 1]) { const [x, z] = at(t, k); put(w, x, L.y + 1, z, AIR); put(w, x, L.y + 2, z, AIR); }
  }
  // (land 6: a clear way in from the door to the foot of the ladder; the furniture could wall it off)
  if (C.fix6 && ladder) clearWay(w, L.y, [doorX - DIRS[L.door][0], doorZ - DIRS[L.door][1]], ladder);
  if (C.fix6) {
    openUp(w, inner(body), L.y, [doorX - DIRS[L.door][0], doorZ - DIRS[L.door][1]]);
    if (ladder && !ruined) for (let f = 1; f < floors; f++) openUp(w, inner(body), L.y + f * fh, [ladder[0], ladder[1]]);   // upstairs, from the ladder
  }
  // outside: a light by the door, then what this kind of building has, by detail
  const d = C.detail;
  const list = ['lamp', ...(o.props || E.props?.[L.kind] || E.props?.any || ['barrel', 'flowers'])];
  const n = Math.round(1 + d * 2 + r() * d * 2);
  // (with fix: round the door where it really is, so the lamp and awning stand beside it)
  props(w, C.fix ? { ...body, doorAt: [doorX, doorZ] } : body, list.slice(0, 1 + n), r, { door: L.door, y: L.y, P, colors: [L.color, (L.color + 4) % 12], fix: C.fix, colAt: C.colAt });
  // age: moss, cracks, vines
  wear(w, body, L.y, top, (E.wear ?? 0.4) * L.age * (0.5 + d * 0.5), r);
  return { body, top, door: [doorX, doorZ], wing, r };
}

// Land 6: clear the furniture off a path one wide on the floor at y, from a (inside the door) to beside b (a
// ladder's foot): along x then z, or z then x, whichever moves no chest or bed (else the one moving fewer).
function clearWay(w, y, a, b) {
  const paths = [0, 1].map((zFirst) => {
    const out = [];
    let [x, z] = a;
    const step = (axis) => { while (axis ? z !== b[1] : x !== b[0]) { out.push([x, z]); if (axis) z += Math.sign(b[1] - z); else x += Math.sign(b[0] - x); } };
    if (zFirst) { step(1); step(0); } else { step(0); step(1); }
    return out;
  });
  const keep = (id) => id === B.chest || (id >= B.bed_white && id <= B.bed_pink);
  const cost = (p) => p.filter(([x, z]) => keep(w.get(x, y + 1, z))).length;
  const best = cost(paths[0]) <= cost(paths[1]) ? paths[0] : paths[1];
  for (const [x, z] of best) for (const yy of [y + 1, y + 2]) {
    const id = w.get(x, yy, z);
    if (id > 0 && id !== B.ladder && !keep(id)) put(w, x, yy, z, AIR);
  }
}

// Land 6: no part of a floor (b, the room inside the walls, floor at y) shut off from the door by furniture:
// while some free spot can't be walked to from `from`, the furniture beside what can that walls it off goes
// (never a chest or a bed), a piece at a time.
function openUp(w, b, y, from) {
  const W = b.x1 - b.x0 + 1, D = b.z1 - b.z0 + 1, at = (x, z) => (x - b.x0) + (z - b.z0) * W;
  const inside = (x, z) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1;
  const free = (x, z) => { const id = w.get(x, y + 1, z); return (id === 0 || id === B.ladder || id === B.torch) && w.get(x, y + 2, z) <= 0; };
  const keep = (id) => id === B.chest || (id >= B.bed_white && id <= B.bed_pink) || id === B.ladder;
  const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  if (!inside(...from) || !w.inside(b.x0, b.z0) || !w.inside(b.x1, b.z1)) return;   // (whole rooms only: the chunk sees all of it)
  for (let tries = 0; tries < 8; tries++) {
    const seen = new Uint8Array(W * D), q = [from];
    if (!free(...from)) return;
    seen[at(...from)] = 1;
    while (q.length) { const [x, z] = q.pop(); for (const [dx, dz] of N4) { const X = x + dx, Z = z + dz; if (inside(X, Z) && !seen[at(X, Z)] && free(X, Z)) { seen[at(X, Z)] = 1; q.push([X, Z]); } } }
    // a free spot left out, and the furniture between it and the rest
    let cut = null;
    for (let z = b.z0; z <= b.z1 && !cut; z++) for (let x = b.x0; x <= b.x1 && !cut; x++) {
      if (seen[at(x, z)] || !free(x, z)) continue;
      // walk back toward the reached part: the first piece of furniture beside a reached spot
      const todo = [[x, z]], been = new Set([at(x, z)]);
      while (todo.length && !cut) {
        const [a, c] = todo.shift();
        for (const [dx, dz] of N4) {
          const X = a + dx, Z = c + dz;
          if (!inside(X, Z) || been.has(at(X, Z))) continue;
          been.add(at(X, Z));
          const id = w.get(X, y + 1, Z);
          if (!free(X, Z) && !keep(id) && N4.some(([ex, ez]) => inside(X + ex, Z + ez) && seen[at(X + ex, Z + ez)])) { cut = [X, Z]; break; }
          todo.push([X, Z]);
        }
      }
    }
    if (!cut) return;
    for (const yy of [y + 1, y + 2]) if (!keep(w.get(cut[0], yy, cut[1]))) put(w, cut[0], yy, cut[1], AIR);
  }
}

// ---------------------------------------------------------------- the kinds
export const BUILD = {
  house: (w, L, C) => building(w, L, C, { use: 'home' }),
  shop(w, L, C) {
    const t = TRADES[L.trade], b = building(w, L, C, { use: 'shop', props: ['awning', 'sign', ...(C.E.props?.shop || ['barrel', 'crate'])], noWing: true });
    void t; return b;
  },
  workshop: (w, L, C) => building(w, L, C, { use: 'workshop', props: ['woodpile', 'cart', 'barrel', 'crate'], open: true }),
  tavern: (w, L, C) => building(w, L, C, { use: 'tavern', floors: Math.max(2, L.floors || 1), props: ['sign', 'bench', 'barrel', 'barrel', 'flowers'] }),
  store: (w, L, C) => building(w, L, C, { use: 'store', props: ['crate', 'crate', 'barrel', 'cart'], window: 'slit' }),
  barracks: (w, L, C) => building(w, L, C, { use: 'barracks', props: ['barrel', 'crate'] }),
  hall: (w, L, C) => building(w, L, C, { use: 'hall', floors: 1, fh: 6, wide: true, noWing: true, props: ['brazier', 'brazier', 'flowers'] }),
  temple: (w, L, C) => building(w, L, C, { use: 'temple', floors: 1, fh: 7, frame: C.E.templeFrame || 'columns', roof: C.E.templeRoof || 'gable', wide: true, open: true, noWing: true, full: true, props: ['brazier', 'brazier', 'vase'] }),
  bath: (w, L, C) => building(w, L, C, { use: 'bath', floors: 1, fh: 5, roof: 'flat', noWing: true }),
  library: (w, L, C) => building(w, L, C, { use: 'library', floors: 2 }),
  tower(w, L, C) {
    const r = rng(L.seed | 0), { P } = C;
    const s = Math.min(L.x1 - L.x0, L.z1 - L.z0), cx = (L.x0 + L.x1) >> 1, cz = (L.z0 + L.z1) >> 1, h = 3 + (s >> 1);
    const body = { x0: cx - h + 1, z0: cz - h + 1, x1: cx + h - 1, z1: cz + h - 1 };
    return building(w, L, C, { body, use: 'barracks', floors: 3 + Math.floor(r() * 2), roof: C.E.towerRoof || 'hip', noWing: true, window: 'slit' });
  },
  park(w, L, C) {
    const r = rng(L.seed | 0), { P } = C;
    foundation(w, L, L.y, P, C.colAt, { floor: mat('turf'), h: 12, fix: C.fix });
    const cx = (L.x0 + L.x1) >> 1, cz = (L.z0 + L.z1) >> 1;
    for (let x = L.x0; x <= L.x1; x++) for (let z = L.z0; z <= L.z1; z++) {
      if (x === cx || z === cz) put(w, x, L.y, z, P.path);
      else if (r() < 0.18) put(w, x, L.y + 1, z, r() < 0.5 ? mat('redbloom') : r() < 0.5 ? mat('goldbloom') : mat('tuft'));
    }
    // a pool in the middle, trees in the corners, benches by the paths
    fill(w, cx - 1, L.y, cz - 1, cx + 1, L.y, cz + 1, mat('water')); put(w, cx, L.y, cz, P.found || mat('stonebrick')); put(w, cx, L.y + 1, cz, P.column || P.post);
    const leaf = P.leaves || mat('ashleaves'), log = P.treeLog || mat('ashlog');
    for (const [tx, tz] of [[L.x0 + 2, L.z0 + 2], [L.x1 - 2, L.z1 - 2], [L.x0 + 2, L.z1 - 2], [L.x1 - 2, L.z0 + 2]]) {
      const th = 3 + Math.floor(r() * 2);
      for (let k = 1; k <= th; k++) put(w, tx, L.y + k, tz, log);
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let k = th - 1; k <= th + 1; k++) if (Math.abs(a) + Math.abs(b) + Math.abs(k - th) < 4 && w.get(tx + a, L.y + k, tz + b) === 0) put(w, tx + a, L.y + k, tz + b, leaf);
    }
    for (const [bx, bz, f] of [[cx + 2, cz + 3, 0], [cx - 2, cz - 3, 2], [cx + 3, cz - 2, 3], [cx - 3, cz + 2, 1]]) put(w, bx, L.y + 1, bz, piece('gardenbench', f));
    for (const [lx, lz] of [[cx + 2, cz + 2], [cx - 2, cz - 2]]) lampPost(w, lx, L.y, lz, P);
  },
  market(w, L, C) {
    const r = rng(L.seed | 0), { P } = C;
    foundation(w, L, L.y, P, C.colAt, { floor: P.plaza || P.path, h: 10, fix: C.fix });
    // rows of stalls under cloth, crates and barrels of goods
    for (let x = L.x0 + 1; x < L.x1; x += 4) for (let z = L.z0 + 1; z < L.z1; z += 4) {
      const c = WOOL0 + [L.color, 4, 0, 11, 6][Math.floor(r() * 5)];
      for (let a = 0; a < 3; a++) { put(w, x + a, L.y + 1, z, mat('plankslab:1')); put(w, x + a, L.y + 3, z, [c, 0]); put(w, x + a, L.y + 3, z + 1, [c, 0]); }
      put(w, x, L.y + 2, z + 1, mat('fence')); put(w, x + 2, L.y + 2, z + 1, mat('fence')); put(w, x, L.y + 1, z + 1, mat('fence')); put(w, x + 2, L.y + 1, z + 1, mat('fence'));
      put(w, x + 1, L.y + 1, z + 1, r() < 0.5 ? mat('barrel') : piece('crate'));
    }
  },
  farm(w, L, C) {
    const r = rng(L.seed | 0), { P } = C;
    foundation(w, L, L.y, P, C.colAt, { floor: mat('dirt'), h: 6, fix: C.fix });
    const crop = ['grain3', 'grain2', 'root3', 'root2'][Math.floor(r() * 4)], cx = (L.x0 + L.x1) >> 1;
    for (let x = L.x0 + 1; x < L.x1; x++) for (let z = L.z0 + 1; z < L.z1; z++) {
      if (x === cx) { put(w, x, L.y, z, mat('water')); continue; }
      put(w, x, L.y, z, mat('farmland')); if (r() < 0.85) put(w, x, L.y + 1, z, mat(crop));
    }
    fenceRing(w, L, L.y + 1, L.door, P);
  },
  pen(w, L, C) {
    const r = rng(L.seed | 0), { P } = C;
    foundation(w, L, L.y, P, C.colAt, { floor: mat('turf'), h: 6, fix: C.fix });
    fenceRing(w, L, L.y + 1, L.door, P);
    put(w, L.x0 + 1, L.y + 1, L.z0 + 1, mat('hay')); if (r() < 0.5) put(w, L.x1 - 1, L.y + 1, L.z1 - 1, mat('water'));
  },
};
// a fence round a lot with a gate on its door side (fences join by their meta: sides joined)
export function fenceRing(w, L, y, door, P) {
  const ring = new Set();
  for (let x = L.x0; x <= L.x1; x++) { ring.add(`${x},${L.z0}`); ring.add(`${x},${L.z1}`); }
  for (let z = L.z0; z <= L.z1; z++) { ring.add(`${L.x0},${z}`); ring.add(`${L.x1},${z}`); }
  const [gx, gz] = door === 0 ? [(L.x0 + L.x1) >> 1, L.z0] : door === 2 ? [(L.x0 + L.x1) >> 1, L.z1] : door === 1 ? [L.x1, (L.z0 + L.z1) >> 1] : [L.x0, (L.z0 + L.z1) >> 1];
  for (const k of ring) {
    const [x, z] = k.split(',').map(Number);
    if (x === gx && z === gz) { w.set(x, y, z, B.gate, door === 0 || door === 2 ? 0 : 1); continue; }
    let m = 0;
    for (let d = 0; d < 4; d++) if (ring.has(`${x + DIRS[d][0]},${z + DIRS[d][1]}`)) m |= 1 << d;
    w.set(x, y, z, (P.fence || mat('fence'))[0], m);
  }
}
void CARPET0; void clear;
