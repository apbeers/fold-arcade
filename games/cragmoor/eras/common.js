// The eras' shared builders (eras/README.md): everything an era's buildings are made with, so an era is
// mostly data. Pure, like sites.js: no game state, runs in the world worker. Every builder writes through a
// chunk writer `w` (sites.js writer: world coordinates, anything outside the chunk is ignored), so a
// building bigger than a chunk is built a slice at a time, the same in every chunk it touches. Anything
// random comes from the building's own `r` (rng of its plan), never from the chunk.
//
//   mat('plaster') / mat('wool_red') / mat('charred:1')   -> [id, meta]
//   put(w, x, y, z, m) · fill(w, x0, y0, z0, x1, y1, z1, m) · clear(...)
//   foundation(w, box, y, m, colAt)       levelled ground or stilts under a footprint, open air above
//   walls(w, box, y, floors, style, P, r) walls with posts, timber, bands or columns; windows; floors
//   roof(w, box, y, shape, P, r, o)       gable, hip, flat, dome, tiered, turf, thatch, shed, stepped, cone
//   doorway(w, x, y, z, dir, P)           a door (or an opening) facing dir
//   furnish(w, room, use, r, o)           an inside by use: home, shop (by trade), tavern, temple, hall...
//   props(w, around, list, r, o)          barrels, crates, carts, gardens, washing lines, lamps by the door
//   wear(w, box, y0, y1, amount, r)       moss, cracks, patched roofs, vines; ruin(...) for fallen-in ones
//   ship(w, x, y, z, dir, o, r)           ships at anchor: hull, deck, cabin, hold, masts, sails, crow's nest

import { B, BED0, WOOL0, CARPET0, DIRS, CHARRED, HEIGHT, SOLID } from '../defs.js';
import { KINDS } from '../furniture.js';

// ---------------------------------------------------------------- materials
// A block by key ('plaster'), with a look ('charred:1', 'bandclay:2'), or a colour of wool, carpet or bed
// ('wool_red'); a [id, meta] pair passes through. Unknown keys are stone (an era's typo shows, never throws).
const MAT = new Map();
export function mat(spec) {
  if (Array.isArray(spec)) return spec;
  if (typeof spec === 'number') return [spec, 0];
  let m = MAT.get(spec);
  if (m) return m;
  const [k, v] = String(spec).split(':');
  m = [B[k] > 0 ? B[k] : k === 'air' ? 0 : B.stone, Number(v) || 0];
  MAT.set(spec, m);
  return m;
}
export const AIR = [0, 0];
// A piece of furniture (furniture.js KINDS) as its decor block, facing dir.
const DEC = Object.fromEntries(KINDS.map((k) => [k.key, k]));
export function piece(key, dir = 2) { const k = DEC[key]; return k ? [k.blockId, (k.index << 2) | (dir & 3)] : [0, 0]; }

export const put = (w, x, y, z, m) => { if (m) w.set(x, y, z, m[0], m[1]); };
export function fill(w, x0, y0, z0, x1, y1, z1, m) {
  const ax = Math.max(Math.min(x0, x1), w.X0), bx = Math.min(Math.max(x0, x1), w.X0 + 15), az = Math.max(Math.min(z0, z1), w.Z0), bz = Math.min(Math.max(z0, z1), w.Z0 + 15);
  for (let x = ax; x <= bx; x++) for (let z = az; z <= bz; z++) for (let y = y0; y <= y1; y++) w.set(x, y, z, m[0], m[1]);
}
export const clear = (w, x0, y0, z0, x1, y1, z1) => fill(w, x0, y0, z0, x1, y1, z1, AIR);
// is a box (x0..x1, z0..z1) in this chunk at all? builders skip what isn't
export const here = (w, b, pad = 0) => w.touches(b.x0 - pad, b.z0 - pad, b.x1 + pad, b.z1 + pad);
const SOFT = new Set([0, B.water, B.ice, B.tuft, B.tallgrass, B.redbloom, B.goldbloom, B.frostbell, B.heather, B.petals, B.deadbush, B.snowlayer, B.lilypad, B.cane, B.vine, B.berrybush, B.bush, B.snow, B.ashleaves, B.pineleaves]);
export const soft = (id) => SOFT.has(id) || id < 0;

// ---------------------------------------------------------------- fixes for newer lands
// Lands from FIXED_LAND up build their settlements with the fixes the sweep found (tools/tests/sweep):
// nothing on a ladder's hole, no window behind a ladder, lamps and awnings beside the door rather than in
// front of it, the slope in front of a door cut back whatever it is made of, burned buildings without
// charred bits hanging in the air, street lamps on the ground. Older lands keep their towns exactly as
// they shipped (bots/cragmoor-eras.mjs PINNED): players walk in them. A builder asks `C.fix` (the build
// context, gen/build.js contextOf) or is handed `fix` by one that does.
export const FIXED_LAND = 5;
// Land 6's fixes, the same way (`C.fix6`): shops always with their chest, doors never walled in or blocked, a
// way up to every floor, burned villages' trees burned with them, nothing left hanging at a chunk's edge.
export const FIX6_LAND = 6;
// Land 7's (`C.fix7`): what land 6 still left: furniture clear of a way through rooms at a chunk's edge, ladders
// on something, building lots levelled or terraced on steep ground, every workshop with a way in.
export const FIX7_LAND = 7;
// the natural ground a building's foundation cuts back round it (with fix; before: stone, dirt, turf, sand,
// snowy turf and gravel)
const GROUND = new Set(['stone', 'dirt', 'turf', 'sand', 'snowturf', 'gravel', 'sandstone', 'redsand', 'bandclay', 'granite', 'mud', 'moss',
  'heather', 'clay', 'packedice', 'ash', 'basalt', 'saltcrust', 'cactus', 'snow'].map((k) => B[k]).filter((id) => id > 0));

// ---------------------------------------------------------------- the ground
// Levelled ground under a footprint at floor level y: foundation material down to the ground (stilts over
// water or deep drops, every `step` blocks), the floor itself, and open air above (h blocks). Cut into a
// slope, the hill behind is cut back; built out over one, the base shows as a terrace wall.
export function foundation(w, b, y, P, colAt, { h = 10, floor = P.floor, stilts = P.post, step = 3, found = P.found, fix = false } = {}) {
  const pad = 1;
  for (let x = Math.max(b.x0 - pad, w.X0); x <= Math.min(b.x1 + pad, w.X0 + 15); x++) for (let z = Math.max(b.z0 - pad, w.Z0); z <= Math.min(b.z1 + pad, w.Z0 + 15); z++) {
    const inside = x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1;
    for (let yy = y + 1; yy <= y + h; yy++) { const id = w.get(x, yy, z); if (id !== 0 && (inside || soft(id) || (fix ? GROUND.has(id) : id === B.stone || id === B.dirt || id === B.turf || id === B.sand || id === B.snowturf || id === B.gravel))) w.set(x, yy, z, 0); }
    if (!inside) continue;
    const c = colAt(x, z), wet = c.h < c.wl, deep = y - c.h > 7;
    if (wet || deep) {
      // over water or a drop: posts at the corners and every `step` blocks, a floor between
      const post = (x - b.x0) % step === 0 && (z - b.z0) % step === 0 || x === b.x1 && (z - b.z0) % step === 0 || z === b.z1 && (x - b.x0) % step === 0;
      if (post) for (let yy = y - 1; yy > 1; yy--) { const id = w.get(x, yy, z); if (!soft(id)) break; put(w, x, yy, z, stilts); }
    } else for (let yy = y - 1; yy > Math.max(1, c.h - 1); yy--) put(w, x, yy, z, yy >= c.h - 1 ? found : found);
    put(w, x, y, z, floor);
  }
}
// The way out of a door (with fix): n blocks straight out from the door at (x, y+1, z) facing dir, the
// natural ground and plants cut back two blocks high and a path laid where the ground is missing, so a
// door never opens onto a bank of earth or a hole. Built things are left alone.
export function doorStep(w, x, y, z, dir, P, n = 3) {
  const [dx, dz] = DIRS[dir];
  for (let k = 1; k <= n; k++) {
    const X = x + dx * k, Z = z + dz * k;
    if (!w.inside(X, Z)) continue;
    let stop = false;
    for (let yy = y + 1; yy <= y + 3; yy++) { const id = w.get(X, yy, Z); if (id > 0 && (GROUND.has(id) || soft(id))) w.set(X, yy, Z, 0); else if (id > 0 && yy <= y + 2) stop = true; }
    if (stop) break;
    const g = w.get(X, y, Z);
    if (g === 0 || g === B.water || (g > 0 && soft(g))) put(w, X, y, Z, P.path || mat('path'));
  }
}
// Land 7: the two blocks in front of a door cut to its floor's level through the ground or a road laid higher
// (the road beside a house on a slope could pass a block over its doorstep), so the door is never walled off
const ROADISH = new Set(['path', 'flagstone', 'cobbles', 'cobble', 'stonebrick', 'gravel'].map((k) => B[k]).filter((id) => id > 0));
export function doorCut(w, x, y, z, dir, P, n = 2) {
  const [dx, dz] = DIRS[dir], road = new Set([P.road, P.lane, P.street, P.path].filter(Array.isArray).map((m) => m[0]));
  for (let k = 1; k <= n; k++) {
    const X = x + dx * k, Z = z + dz * k;
    if (!w.inside(X, Z)) continue;
    let stop = false;
    for (let yy = y + 1; yy <= y + 2; yy++) { const id = w.get(X, yy, Z); if (id > 0 && (GROUND.has(id) || soft(id) || ROADISH.has(id) || road.has(id))) w.set(X, yy, Z, 0); else if (id > 0) stop = true; }
    if (stop) break;
    const g = w.get(X, y, Z);
    if (g === 0 || g === B.water || (g > 0 && soft(g))) put(w, X, y, Z, P.path || mat('path'));
  }
}
// Land 6: past a door's step (doorStep, n long), steps down to the ground where it lies lower, so the door
// can be walked up to (a house on a slope's edge had its door over a drop).
export function stepsDown(w, x, y, z, dir, P, colAt, n = 3, under = false) {
  const [dx, dz] = DIRS[dir];
  let cur = y;                                       // the top of the last step
  for (let j = 1; j <= 12; j++) {
    const X = x + dx * (n + j), Z = z + dz * (n + j);
    // the ground there as it is now (a road may have cut it), or as the land made it beyond this chunk
    let t = Math.max(colAt(X, Z).h, colAt(X, Z).wl);
    if (w.inside(X, Z)) { t = cur - 13; for (let yy = cur; yy > cur - 13; yy--) { const id = w.get(X, yy, Z); if (id > 0 && !soft(id)) { t = yy; break; } } }
    if (t >= cur - 1) break;
    cur--;
    if (!w.inside(X, Z)) continue;
    put(w, X, cur, Z, P.path || mat('path'));
    if (under) for (let yy = cur - 1; yy > t; yy--) put(w, X, yy, Z, P.found || mat('cobble'));     // (land 7: on something, not a lone step)
    for (let yy = cur + 1; yy <= cur + 2; yy++) if (soft(w.get(X, yy, Z))) w.set(X, yy, Z, 0);
  }
}
// The ground's height at the middle of a footprint and how much it varies (for choosing a floor level).
export function groundOf(colAt, b) {
  const hs = [[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1], [(b.x0 + b.x1) >> 1, (b.z0 + b.z1) >> 1]].map(([x, z]) => colAt(x, z));
  const land = hs.filter((c) => c.h >= c.wl);
  const H = (land.length ? land : hs).map((c) => (c.h >= c.wl ? c.h : c.wl));
  return { y: Math.round(H.reduce((a, v) => a + v, 0) / H.length), lo: Math.min(...H), hi: Math.max(...H), wet: hs.filter((c) => c.h < c.wl).length };
}

// ---------------------------------------------------------------- walls
// Outer walls of a box from y+1 up, `floors` storeys of `fh` blocks each (fh: 4 by default), with:
//   style.frame  'plain' (wall, posts at the corners) | 'timber' (posts every 3 and a beam at each floor) |
//                'banded' (a trim course at each floor) | 'columns' (columns with open bays: a porch, a temple) |
//                'base' (the found material for the first storey, then the wall)
//   style.window 'glass' | 'screen' | 'open' | 'shutter' | 'slit' · style.every (window spacing)
//   style.upper  another wall for the upper storeys (P.wall2)
// Floors between storeys (with a ladder hole at `ladder`) and returns the top (y of the roof's first layer).
export function walls(w, b, y, P, r, { floors = 1, fh = 4, frame = 'plain', window = 'glass', every = 2, upper = null, ladder = null, door = null, holes = 0, fix = false } = {}) {
  const { x0, z0, x1, z1 } = b, top = y + floors * fh;
  const win = window === 'glass' ? P.window || mat('glass') : window === 'screen' ? mat('paperscreen') : window === 'shutter' ? mat('fence') : window === 'slit' ? AIR : AIR;
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
    const ex = x === x0 || x === x1, ez = z === z0 || z === z1;
    if (!ex && !ez) continue;
    const corner = ex && ez, along = ex ? z - z0 : x - x0, len = ex ? z1 - z0 : x1 - x0;
    for (let yy = y + 1; yy <= top; yy++) {
      const f = Math.floor((yy - y - 1) / fh), ly = (yy - y - 1) % fh, wall = f > 0 && upper ? upper : P.wall;
      let m = wall;
      const postHere = corner || (frame === 'timber' && along % 3 === 0) || (frame === 'columns' && along % 2 === 0);
      if (frame === 'columns' && !corner && ly < fh - 1) m = postHere ? P.column || P.post : AIR;
      else if (postHere) m = P.post;
      else if (frame === 'timber' && ly === fh - 1) m = P.beam || P.post;
      else if (frame === 'banded' && ly === fh - 1) m = P.trim || P.post;
      else if (frame === 'base' && f === 0) m = P.found;
      const winHere = !postHere && ly === 1 && along > 0 && along < len && (along % every === (every > 2 ? 1 : 1)) && len > 2;
      // (with fix: never in the wall a ladder leans on, which must be solid to hold it)
      const behindLadder = fix && ladder && x === ladder[0] + DIRS[ladder[2]][0] && z === ladder[1] + DIRS[ladder[2]][1];
      if (winHere && frame !== 'columns' && !behindLadder) m = window === 'slit' ? (along % 4 === 1 ? AIR : wall) : win;
      if (behindLadder && (m === AIR || m === win || m === P.window) && yy <= y + Math.max(1, floors - 1) * fh) m = postHere ? P.post : wall;
      if (holes && !corner && r() < holes) m = AIR;
      put(w, x, yy, z, m);
    }
  }
  // the floors between storeys, the ceiling under the roof
  for (let f = 1; f <= floors; f++) {
    const yy = y + f * fh;
    for (let x = x0 + 1; x < x1; x++) for (let z = z0 + 1; z < z1; z++) {
      if (ladder && f < floors && x === ladder[0] && z === ladder[1]) continue;
      put(w, x, yy, z, f === floors ? P.ceiling || P.floor : P.floor);
    }
  }
  if (ladder && floors > 1) for (let yy = y + 1; yy <= y + (floors - 1) * fh; yy++) w.set(ladder[0], yy, ladder[1], B.ladder, ladder[2]);
  return top + 1;
}
// A door (two blocks) in the wall at (x, y+1, z), opening toward dir; 'open' leaves a doorway (or an arch,
// three high, with arch true).
export function doorway(w, x, y, z, dir, P, { open = false, wide = false, arch = false } = {}) {
  const [dx, dz] = DIRS[dir], sx = dz ? 1 : 0, sz = dx ? 1 : 0;
  const cols = wide ? [-1, 0, 1] : [0];
  for (const o of cols) {
    const X = x + sx * o, Z = z + sz * o;
    if (open || wide) { w.set(X, y + 1, Z, 0); w.set(X, y + 2, Z, 0); if (arch) w.set(X, y + 3, Z, 0); }
    else { w.set(X, y + 1, Z, B.doorlo, dir); w.set(X, y + 2, Z, B.doorhi, dir); }
  }
  // a step down to the street if the floor stands above it
  const ox = x + dx, oz = z + dz;
  if (w.get(ox, y, oz) === 0) put(w, ox, y, oz, P.step || P.found);
}

// ---------------------------------------------------------------- roofs
// A roof over a box (the walls' outer edge), its first layer at y. o.over: overhang (1); o.axis: 'x' or 'z'
// for a gable's ridge (default: along the longer side); o.gable: the gable ends' wall (P.wall); o.snow: snow
// on top; o.curl: upturned corners (tiered roofs); o.holes: patched or fallen (0..1, ruined roofs).
export function roof(w, b, y, shape, P, r, o = {}) {
  const over = o.over ?? 1, m = o.m || P.roof, edge = o.edge || P.roof2 || m, holes = o.holes || 0;
  const x0 = b.x0 - over, z0 = b.z0 - over, x1 = b.x1 + over, z1 = b.z1 + over;
  const keep = () => !holes || r() >= holes;
  const set = (x, yy, z, mm = m) => { if (keep()) put(w, x, yy, z, mm); };
  const snow = (x, yy, z) => { if (o.snow && w.get(x, yy + 1, z) === 0 && w.get(x, yy, z) > 0) w.set(x, yy + 1, z, B.snow); };
  const W = x1 - x0, D = z1 - z0;
  // under eaves that reach out past the walls, the walls go on up to meet the roof (no gap to see through)
  const band = (alongX) => {
    const bm = o.band || P.trim || P.wall;
    for (let k = 0; k < over; k++) for (let x = b.x0; x <= b.x1; x++) for (let z = b.z0; z <= b.z1; z++) {
      const edgeX = x === b.x0 || x === b.x1, edgeZ = z === b.z0 || z === b.z1;
      if (alongX == null ? edgeX || edgeZ : alongX ? edgeZ : edgeX) put(w, x, y + k, z, bm);
    }
  };
  switch (shape) {
    case 'flat': case 'terrace': {
      for (let x = b.x0; x <= b.x1; x++) for (let z = b.z0; z <= b.z1; z++) set(x, y, z, o.deck || P.flat || P.wall);
      if (shape === 'terrace' || o.parapet !== false) for (let x = b.x0; x <= b.x1; x++) for (let z = b.z0; z <= b.z1; z++) {
        if (x !== b.x0 && x !== b.x1 && z !== b.z0 && z !== b.z1) continue;
        if (o.crenel ? (x + z) % 2 === 0 : true) set(x, y + 1, z, o.parapetM || P.trim || P.wall);
      }
      return y + 1;
    }
    case 'stepped': {         // flat, with a stepped crest along the edge (temple tops)
      for (let x = b.x0; x <= b.x1; x++) for (let z = b.z0; z <= b.z1; z++) set(x, y, z, P.flat || P.wall);
      for (let x = b.x0; x <= b.x1; x++) for (let z = b.z0; z <= b.z1; z++) if ((x === b.x0 || x === b.x1 || z === b.z0 || z === b.z1) && (x + z) % 3 !== 0) { set(x, y + 1, z, P.trim || P.wall); if ((x + z) % 3 === 1) set(x, y + 2, z, P.trim || P.wall); }
      return y + 2;
    }
    case 'shed': {            // one slope, high at the back
      const n = Math.ceil(D / 2);
      for (let z = z0; z <= z1; z++) { const yy = y + Math.floor((z - z0) / 2); for (let x = x0; x <= x1; x++) { set(x, yy, z); snow(x, yy, z); } for (const x of [b.x0, b.x1]) for (let k = y; k < yy; k++) if (z >= b.z0 && z <= b.z1) put(w, x, k, z, P.wall); }
      return y + n;
    }
    case 'dome': case 'cone': {
      const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, R = Math.max(W, D) / 2;
      const H = shape === 'cone' ? Math.ceil(R * 1.4) : Math.ceil(R);
      for (let yy = 0; yy <= H; yy++) {
        const rr = shape === 'cone' ? R * (1 - yy / (H + 1)) : Math.sqrt(Math.max(0, R * R - yy * yy));
        for (let x = Math.floor(cx - R); x <= Math.ceil(cx + R); x++) for (let z = Math.floor(cz - R); z <= Math.ceil(cz + R); z++) {
          const d = Math.hypot(x - cx, z - cz);
          if (d <= rr + 0.5 && d > rr - 1.2) set(x, y + yy, z, yy === H && o.tip ? o.tip : m);
          else if (d <= rr - 1.2 && yy === 0) set(x, y, z, P.ceiling || P.floor);
        }
      }
      return y + H + 1;
    }
    case 'hip': case 'tiered': case 'pyramid': {
      band(null);
      let i = 0;
      for (; x0 + i <= x1 - i && z0 + i <= z1 - i; i++) {
        const yy = y + i, ax = x0 + i, bx = x1 - i, az = z0 + i, bz = z1 - i;
        if (shape === 'hip' && i > 0 && (bx - ax < 1 || bz - az < 1)) { for (let x = ax; x <= bx; x++) for (let z = az; z <= bz; z++) { set(x, yy, z, edge); snow(x, yy, z); } break; }
        for (let x = ax; x <= bx; x++) for (let z = az; z <= bz; z++) {
          if (x !== ax && x !== bx && z !== az && z !== bz && !(bx - ax < 2 || bz - az < 2)) continue;
          set(x, yy, z, i === 0 ? edge : m); snow(x, yy, z);
        }
      }
      if (shape === 'tiered' || o.curl) for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) set(x, y + 1, z, edge);   // upturned corners
      if (o.tip) put(w, (b.x0 + b.x1) >> 1, y + i, (b.z0 + b.z1) >> 1, o.tip);
      return y + i;
    }
    case 'turf': case 'thatch': case 'gable': default: {
      const alongX = o.axis ? o.axis === 'x' : W >= D;
      const span = alongX ? D : W, n = Math.floor(span / 2);
      band(alongX);
      const top = shape === 'turf' ? mat('moss') : null, gable = o.gable || P.gable || P.wall;
      for (let i = 0; i <= n; i++) {
        const yy = y + i;
        for (let a = alongX ? x0 : z0; a <= (alongX ? x1 : z1); a++) for (const s of [i, span - i]) {
          const x = alongX ? a : x0 + s, z = alongX ? z0 + s : a;
          set(x, yy, z, i === n ? (P.ridge || m) : m);
          if (top && i < n) set(x, yy + 1, z, top);
          snow(x, yy, z);
        }
        // gable ends filled
        for (const g of alongX ? [b.x0, b.x1] : [b.z0, b.z1]) for (let s = i + 1; s < span - i; s++) {
          const x = alongX ? g : x0 + s, z = alongX ? z0 + s : g;
          if ((alongX ? z : x) >= (alongX ? b.z0 : b.x0) && (alongX ? z : x) <= (alongX ? b.z1 : b.x1)) put(w, x, yy, z, gable);
        }
      }
      return y + n + 1;
    }
  }
}

// ---------------------------------------------------------------- insides
// A room: { x0, z0, x1, z1, y } (inside the walls: x0..x1 are the first and last free blocks) and the door
// side `door`. use: 'home' | 'shop' | 'tavern' | 'temple' | 'hall' | 'workshop' | 'store' | 'barracks' | 'bath'
// | 'cabin' | 'library'. o.trade's `inside` (eras/trades.js) puts its tools in; o.bed: the bed's colour.
// Everything stands against the walls or in the middle, never in front of the door.
export function furnish(w, room, use, r, o = {}) {
  const { x0, z0, x1, z1, y } = room, door = o.door ?? 2;
  if (x1 - x0 < 1 || z1 - z0 < 1) return;
  const [ddx, ddz] = DIRS[door];
  const doorAt = o.doorAt || [(x0 + x1) >> 1, (z0 + z1) >> 1];
  const used = new Set();
  // (land 7, w.fix7: a spot in the next chunk (-1: not seen from here) counts as free and a wall there as a wall,
  // so both chunks a room crosses place the same things in the same spots; before, each filled its own half)
  const f7 = !!w.fix7, open = (g) => g === 0 || (f7 && g === -1);
  const free = (x, z) => x >= x0 && x <= x1 && z >= z0 && z <= z1 && !used.has(x * 4096 + z) && Math.abs(x - doorAt[0]) + Math.abs(z - doorAt[1]) > 1 && open(w.get(x, y + 1, z));
  // (land 7: nothing put where it would cut a spot of the floor, or a piece already there, off from the way in;
  // a small room filled up with a row of furniture across it before)
  const entry = doorAt[0] >= x0 && doorAt[0] <= x1 && doorAt[1] >= z0 && doorAt[1] <= z1 ? doorAt : null;
  const low = new Set();        // (a shop's counter: a slab, stepped over)
  const keepsWay = (bx, bz) => {
    if (!f7 || !entry || process.env.NOKW) return true;
    const W = x1 - x0 + 1, H = z1 - z0 + 1, seen = new Uint8Array(W * H), q = [entry];
    const shut = (x, z) => (x === bx && z === bz) || (used.has(x * 4096 + z) && !low.has(x * 4096 + z));
    let n = 0, want = 0;
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) if (!shut(x, z)) want++;
    seen[(entry[0] - x0) + (entry[1] - z0) * W] = 1;
    while (q.length) {
      const [x, z] = q.pop(); n++;
      for (const [dx, dz] of DIRS) { const X = x + dx, Z = z + dz, i = (X - x0) + (Z - z0) * W; if (X < x0 || X > x1 || Z < z0 || Z > z1 || seen[i] || shut(X, Z)) continue; seen[i] = 1; q.push([X, Z]); }
    }
    if (n < want) return false;
    // and every piece beside the way (a bed or a chest with the floor before it taken can't be reached)
    const by = (x, z) => DIRS.some(([dx, dz]) => { const X = x + dx, Z = z + dz; return X >= x0 && X <= x1 && Z >= z0 && Z <= z1 && seen[(X - x0) + (Z - z0) * W]; });
    if (!by(bx, bz)) return false;
    for (const k of used) { if (low.has(k)) continue; const x = Math.floor((k + 2048) / 4096), z = k - x * 4096; if (x >= x0 && x <= x1 && z >= z0 && z <= z1 && !by(x, z)) return false; }
    return true;
  };
  const at = (x, z, m, yy = y + 1) => { if (!free(x, z) || !keepsWay(x, z)) return false; used.add(x * 4096 + z); put(w, x, yy, z, m); return true; };
  // spots against the walls, the back wall (away from the door) first
  const ring = [];
  for (let x = x0; x <= x1; x++) { ring.push([x, ddz > 0 ? z0 : z1, ddz > 0 ? 0 : 2]); ring.push([x, ddz > 0 ? z1 : z0, ddz > 0 ? 2 : 0]); }
  for (let z = z0 + 1; z < z1; z++) { ring.push([ddx > 0 ? x0 : x1, z, ddx > 0 ? 3 : 1]); ring.push([ddx > 0 ? x1 : x0, z, ddx > 0 ? 1 : 3]); }
  if (!ddz) ring.sort((a, b) => (ddx > 0 ? a[0] - b[0] : b[0] - a[0]));
  let k = 0;
  // facing into the room: the wall it stands on is `wd`, it faces the opposite way
  // (with fix: only against a wall that is there, not a window or a doorway, where it had nothing to hang on)
  const walled = (x, z, wd) => { if (!o.fix) return true; const g = w.get(x + DIRS[wd][0], y + 1, z + DIRS[wd][1]); return !!SOLID[g] || (f7 && g === -1); };
  const wallPut = (key, mm) => { for (let t = 0; t < ring.length; t++) { const [x, z, wd] = ring[(k + t) % ring.length]; if (walled(x, z, wd) && at(x, z, mm || piece(key, (wd + 2) & 3))) { k = (k + t + 1 + Math.floor(r() * 2)) % ring.length; return [x, z, wd]; } } return null; };
  const mid = [(x0 + x1) >> 1, (z0 + z1) >> 1];
  const light = o.light || piece('lamp');
  const bed = BED0 + ((o.bed ?? Math.floor(r() * 12)) % 12);
  const T = o.trade?.inside || [];
  // (land 6: a shop's chest first, wherever there's room, so no shop is without it: a small shop's walls filled up
  // before, and a shop that is the village's library had shelves only)
  const chest6 = o.fix6 && T.includes('chest');
  const chestFirst = () => { if (!chest6 || wallPut(null, mat('chest'))) return; for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) if (at(x, z, mat('chest'))) return; };
  const rug = () => { if ((x1 - x0) >= 2 && (z1 - z0) >= 2) for (let x = mid[0] - 1; x <= mid[0]; x++) for (let z = mid[1] - 1; z <= mid[1]; z++) if (free(x, z)) put(w, x, y + 1, z, o.rug || [CARPET0 + ((o.bed ?? 3) + 5) % 12, 0]); };
  switch (use) {
    case 'shop': case 'workshop': case 'store': {
      // a counter across the front, the trade's things behind it, stock on the walls
      chestFirst();
      if (use === 'shop' && (ddz ? z1 - z0 : x1 - x0) >= 3) {
        const cz = ddz > 0 ? z1 - 2 : ddz < 0 ? z0 + 2 : null, cx = ddx > 0 ? x1 - 2 : ddx < 0 ? x0 + 2 : null;
        for (let t = (cz != null ? x0 : z0) + 1; t < (cz != null ? x1 : z1); t++) { const X = cz != null ? t : cx, Z = cz != null ? cz : t; if (free(X, Z) && Math.abs(X - doorAt[0]) + Math.abs(Z - doorAt[1]) > 2) { used.add(X * 4096 + Z); low.add(X * 4096 + Z); put(w, X, y + 1, Z, o.counter || mat('plankslab:1')); } }
      }
      for (const t of chest6 ? T.filter((t) => t !== 'chest') : T) wallPut(null, mat(t));
      for (let i = 0; i < (use === 'store' ? 8 : 3); i++) wallPut(null, r() < 0.5 ? mat('barrel') : r() < 0.5 ? piece('crate') : mat('chest'));
      if (use !== 'store') { wallPut('shelf'); if (o.rich) wallPut('stand'); }
      at(mid[0], mid[1], use === 'store' ? piece('crate') : AIR);
      wallPut(null, light);
      break;
    }
    case 'tavern': {
      for (let x = x0 + 1; x < x1; x += 3) for (let z = z0 + 1; z < z1; z += 3) { if (at(x, z, piece('table'))) { at(x + 1, z, piece('stool')); at(x - 1, z, piece('stool')); at(x, z + 1, piece('stool')); } }
      for (let i = 0; i < 4; i++) wallPut(null, mat('barrel'));
      wallPut(null, mat('pot')); wallPut(null, mat('chest'));
      for (let i = 0; i < 2; i++) wallPut(null, light);
      break;
    }
    case 'temple': {
      // an aisle of carpet to an altar at the back, lights each side
      const aisle = o.aisle || [CARPET0 + 4, 0];
      const back = [mid[0] - ddx * Math.floor((x1 - x0) / 2), mid[1] - ddz * Math.floor((z1 - z0) / 2)];
      for (let t = 0; t <= Math.max(x1 - x0, z1 - z0); t++) { const X = back[0] + ddx * t, Z = back[1] + ddz * t; if (X >= x0 && X <= x1 && Z >= z0 && Z <= z1 && w.get(X, y + 1, Z) === 0) put(w, X, y + 1, Z, aisle); }
      used.add(back[0] * 4096 + back[1]);
      put(w, back[0], y + 1, back[1], o.altar || piece('pedestal'));
      for (let i = 0; i < 4; i++) wallPut(null, o.templeLight || piece('brazier'));
      for (let i = 0; i < 2; i++) wallPut(null, o.offering || piece('vase'));
      break;
    }
    case 'hall': {
      // a long table down the middle with seats, banners and lights on the walls
      const alongX = x1 - x0 >= z1 - z0;
      for (let t = (alongX ? x0 : z0) + 1; t < (alongX ? x1 : z1); t++) {
        const X = alongX ? t : mid[0], Z = alongX ? mid[1] : t;
        if (at(X, Z, piece('table'))) { if (alongX) { at(X, Z - 1, piece('chair', 2)); at(X, Z + 1, piece('chair', 0)); } else { at(X - 1, Z, piece('chair', 1)); at(X + 1, Z, piece('chair', 3)); } }
      }
      for (let i = 0; i < 3; i++) wallPut(null, o.hallLight || piece('brazier'));
      for (let i = 0; i < 3; i++) wallPut('banner');
      wallPut(null, mat('chest'));
      break;
    }
    case 'barracks': {
      for (let i = 0; i < 4; i++) wallPut(null, [bed, 0]);
      wallPut(null, mat('chest')); wallPut(null, mat('barrel')); wallPut(null, light);
      break;
    }
    case 'library': {
      chestFirst();
      for (let i = 0; i < 6; i++) wallPut('bookshelf');
      at(mid[0], mid[1], piece('table')); at(mid[0] + 1, mid[1], piece('chair', 3));
      wallPut(null, light);
      break;
    }
    case 'cabin': {
      wallPut(null, [bed, 0]); wallPut(null, mat('chest')); at(mid[0], mid[1], piece('table')); wallPut(null, light); wallPut('painting');
      break;
    }
    case 'bath': {
      for (let x = x0 + 1; x < x1; x++) for (let z = z0 + 1; z < z1; z++) { put(w, x, y, z, mat('water')); used.add(x * 4096 + z); }
      for (let i = 0; i < 3; i++) wallPut(null, light);
      break;
    }
    default: {               // a home
      wallPut(null, [bed, 0]);
      if (o.family && r() < 0.6) wallPut(null, [BED0 + ((o.bed ?? 3) + 3) % 12, 0]);
      wallPut(null, mat('chest'));
      if (r() < 0.7) wallPut('cupboard');
      if (o.rich || r() < 0.4) wallPut('bookshelf');
      for (const t of T.slice(0, 1)) wallPut(null, mat(t));
      if (at(mid[0], mid[1], o.table || piece('table'))) { at(mid[0] + 1, mid[1], piece(o.seat || 'chair', 3)); if (r() < 0.6) at(mid[0] - 1, mid[1], piece(o.seat || 'chair', 1)); }
      else rug();
      if (r() < 0.5) wallPut(r() < 0.5 ? 'potfern' : 'potbloom');
      if (o.rich || r() < 0.5) wallPut('painting');
      wallPut(null, light);
    }
  }
}

// ---------------------------------------------------------------- outside
// Things round a building's footprint `b` (in the ring just outside it, and in front of the door `door`):
//   'lamp' (by the door), 'barrel', 'crate', 'flowers', 'cart', 'garden', 'line' (washing), 'bench',
//   'pots', 'hay', 'well', 'woodpile', 'amphora', 'awning', 'sign', 'stall'
export function props(w, b, list, r, { door = 2, y, P, colors = [4, 0], fix = false, colAt = null } = {}) {
  const [dx, dz] = DIRS[door], sx = dz ? 1 : 0, sz = dx ? 1 : 0;
  const mx = (b.x0 + b.x1) >> 1, mz = (b.z0 + b.z1) >> 1;
  const dX = dx ? (dx > 0 ? b.x1 : b.x0) : (b.doorAt?.[0] ?? mx), dZ = dz ? (dz > 0 ? b.z1 : b.z0) : (b.doorAt?.[1] ?? mz);
  const ox = dX + dx, oz = dZ + dz;          // just outside the door
  const ok = (x, z) => { const g = w.get(x, y + 1, z); return g === 0 || (g > 0 && soft(g) && g !== B.water); };
  const on = (x, z, m, yy = y + 1) => { if (w.inside(x, z) && ok(x, z) && w.get(x, y, z) > 0 && !soft(w.get(x, y, z))) { put(w, x, yy, z, m); return true; } return false; };
  // spots along the walls outside (not the door's side's middle)
  const ring = [];
  for (let x = b.x0; x <= b.x1; x++) for (const z of [b.z0 - 1, b.z1 + 1]) ring.push([x, z]);
  for (let z = b.z0; z <= b.z1; z++) for (const x of [b.x0 - 1, b.x1 + 1]) ring.push([x, z]);
  const spot = () => { for (let t = 0; t < 8; t++) { const [x, z] = ring[Math.floor(r() * ring.length)]; if (Math.abs(x - ox) + Math.abs(z - oz) > 2) return [x, z]; } return null; };
  for (const p of list) {
    switch (p) {
      case 'lamp': { const lx = ox + sx * 2, lz = oz + sz * 2; if (on(lx, lz, P.lampPost || mat('fence'))) { put(w, lx, y + 2, lz, P.lampPost || mat('fence')); put(w, lx, y + 3, lz, P.light || mat('lantern')); } break; }
      case 'sign': on(ox - sx * 2, oz - sz * 2, mat('sign')); break;
      case 'awning': {
        // (with fix: none where the ground just in front is higher than the floor: you'd hit your head on it
        // stepping down to the door)
        // (the land's height, not the blocks: the same answer in every chunk the awning reaches)
        if (fix && colAt && [-1, 0, 1].some((o) => colAt(ox + sx * o + dx * 2, oz + sz * o + dz * 2).h > y)) break;
        for (let o = -1; o <= 1; o++) for (let k = 0; k <= 1; k++) { const x = ox + sx * o + dx * k, z = oz + sz * o + dz * k; if (w.get(x, y + 3, z) === 0) w.set(x, y + 3, z, WOOL0 + colors[(o + 1) % 2], 0); }
        // (with fix: posts only on ground, never hanging over a drop)
        for (const o of [-1, 1]) for (const yy of [y + 1, y + 2]) { const x = ox + sx * o + dx, z = oz + sz * o + dz; if (ok(x, z) && (!fix || yy > y + 1 || (w.get(x, y, z) > 0 && !soft(w.get(x, y, z))))) put(w, x, yy, z, mat('fence')); else if (fix) break; }
        break;
      }
      case 'stall': {         // a market stall in front: a counter and a cloth roof on posts
        // (with fix: a step further out, so you can still walk round it to the door from either side)
        const fx = ox + dx * (fix ? 3 : 2), fz = oz + dz * (fix ? 3 : 2);
        for (let o = -1; o <= 1; o++) on(fx + sx * o, fz + sz * o, mat('plankslab:1'));
        for (const o of [-2, 2]) { on(fx + sx * o, fz + sz * o, mat('fence')); put(w, fx + sx * o, y + 2, fz + sz * o, mat('fence')); }
        for (let o = -2; o <= 2; o++) for (let k = -1; k <= 0; k++) put(w, fx + sx * o + dx * k, y + 3, fz + sz * o + dz * k, [WOOL0 + colors[(o + 4) % 2], 0]);
        break;
      }
      case 'cart': { const s = spot(); if (s) { on(s[0], s[1], mat('plankslab:1')); on(s[0] + sx, s[1] + sz, mat('hay')); } break; }
      case 'line': {          // washing between two posts
        const s = spot(); if (!s) break;
        // (with fix: along the wall the spot is by, so the far post never stands inside the building)
        const side = fix && (s[0] < b.x0 || s[0] > b.x1), ux = fix ? (side ? 0 : 1) : sx, uz = fix ? (side ? 1 : 0) : sz;
        const [ax, az] = s, bx = ax + ux * 3, bz = az + uz * 3;
        if (fix && ((bx >= b.x0 && bx <= b.x1 && bz >= b.z0 && bz <= b.z1) || Math.abs(bx - ox) + Math.abs(bz - oz) <= 2)) break;
        if (on(ax, az, mat('fence')) && on(bx, bz, mat('fence'))) { put(w, ax, y + 2, az, mat('fence')); put(w, bx, y + 2, bz, mat('fence')); for (let t = 1; t < 3; t++) if (r() < 0.8) put(w, ax + ux * t, y + 2, az + uz * t, [WOOL0 + Math.floor(r() * 12), 0]); }
        break;
      }
      case 'garden': {        // a little fenced bed of crops or flowers
        const s = spot(); if (!s) break;
        const [gx, gz] = s;
        for (let a = 0; a < 2; a++) for (let c = 0; c < 2; c++) { const x = gx + (dx ? c * Math.sign(gx - mx || 1) : a), z = gz + (dz ? c * Math.sign(gz - mz || 1) : a); if (ok(x, z) && w.inside(x, z) && w.get(x, y - 1, z) > 0 && w.get(x, y - 1, z) !== B.water) { put(w, x, y, z, mat('farmland')); put(w, x, y + 1, z, r() < 0.5 ? mat('grain3') : r() < 0.5 ? mat('redbloom') : mat('goldbloom')); } }
        break;
      }
      case 'woodpile': { const s = spot(); if (s) { on(s[0], s[1], P.post || mat('ashlog')); if (r() < 0.6) put(w, s[0], y + 2, s[1], P.post || mat('ashlog')); } break; }
      case 'well': { const s = spot(); if (s) { on(s[0], s[1], mat('stonebrick')); put(w, s[0], y + 2, s[1], mat('fence')); } break; }
      case 'bench': { const s = spot(); if (s) on(s[0], s[1], piece('gardenbench', door)); break; }
      default: {              // a single thing: barrel, crate, flowers, pots, hay, amphora
        const s = spot(); if (!s) break;
        const m = { barrel: mat('barrel'), crate: piece('crate'), flowers: piece('flowerbox', door), pots: piece(r() < 0.5 ? 'potbloom' : 'potfern'), hay: mat('hay'), amphora: piece('amphora'), cannon: piece('cannon', door), lantern: piece('stonelantern'), brazier: piece('brazier'), vase: piece('vase') }[p];
        if (m) on(s[0], s[1], m);
      }
    }
  }
}

// ---------------------------------------------------------------- age and wear
// Weathering over a box's walls from y0 to y1: moss creeping up from the ground, cracked stone, old planks,
// vines on the outside. amount 0..1. Only touches blocks that are there.
const MOSSY = new Map([[B.stonebrick, B.mossrubble], [B.rubble, B.mossrubble], [B.cobbles, B.mossrubble], [B.sandstone, B.mossrubble], [B.marblebrick, B.marble], [B.mudbrick, B.dirt], [B.plaster, B.ochreplaster]]);
export function wear(w, b, y0, y1, amount, r) {
  if (!(amount > 0)) return;
  for (let x = b.x0; x <= b.x1; x++) for (let z = b.z0; z <= b.z1; z++) {
    if (!w.inside(x, z) || (x !== b.x0 && x !== b.x1 && z !== b.z0 && z !== b.z1)) continue;
    for (let y = y0; y <= y1; y++) {
      const id = w.get(x, y, z), low = 1 - (y - y0) / Math.max(1, y1 - y0);
      if (id <= 0) continue;
      if (MOSSY.has(id) && r() < amount * (0.15 + low * 0.35)) w.set(x, y, z, MOSSY.get(id), 0);
      else if ((id === B.ashplanks || id === B.pineplanks || id === B.darkplanks) && r() < amount * 0.15) w.set(x, y, z, B.oldplanks, 0);
    }
    // vines up the outside here and there
    if (r() < amount * 0.12) {
      const ox = x === b.x0 ? x - 1 : x === b.x1 ? x + 1 : x, oz = z === b.z0 ? z - 1 : z === b.z1 ? z + 1 : z;
      for (let y = y0 + 1; y <= y0 + 1 + Math.floor(r() * (y1 - y0)); y++) if (w.get(ox, y, oz) === 0) w.set(ox, y, oz, B.vine, 0);
    }
  }
}
// A ruined building: walls broken down from the top, no door, plants and cobwebs in.
export function ruin(w, b, y, top, r, P) {
  for (let x = b.x0; x <= b.x1; x++) for (let z = b.z0; z <= b.z1; z++) {
    if (!w.inside(x, z)) continue;
    const edge = x === b.x0 || x === b.x1 || z === b.z0 || z === b.z1;
    const keep = y + 1 + Math.floor(r() * (top - y) * (edge ? 0.9 : 0.2));
    for (let yy = top + 6; yy > keep; yy--) { const id = w.get(x, yy, z); if (id > 0 && id !== B.water) w.set(x, yy, z, 0); }
    if (!edge && r() < 0.25 && w.get(x, y + 1, z) === 0) w.set(x, y + 1, z, r() < 0.5 ? B.tuft : B.cobweb);
    if (edge && r() < 0.3) { const id = w.get(x, keep, z); if (MOSSY.has(id)) w.set(x, keep, z, MOSSY.get(id), 0); }
  }
  void P;
}

// ---------------------------------------------------------------- lights
// A post with a light on top (a street lamp): P.lampPost (fence), P.light (lantern) or the era's own.
export function lampPost(w, x, y, z, P, h = 2) {
  for (let k = 1; k <= h; k++) put(w, x, y + k, z, P.lampPost || mat('fence'));
  put(w, x, y + h + 1, z, P.light || mat('lantern'));
}

// ---------------------------------------------------------------- ships
// A ship at anchor (or wrecked), bow toward dir, its keel's middle at (x, z), the waterline at y. o.len
// (13-27), o.style 'galleon' | 'sloop' | 'longship' | 'reed' | 'junk', o.wreck (broken, sunk and tilted),
// o.colors [sail, stripe]. Inside: the hold (chests and barrels), the captain's cabin at the stern (bed,
// table, chest, a map on the wall), a ladder up the main mast to the crow's nest.
// Returns spots: { cabin: [x, y, z], hold: [x, y, z], deck: [x, y, z], nest: [x, y, z] }.
export function ship(w, x, y, z, dir, o, r) {
  const style = o.style || 'galleon', L = o.len || 19, half = L >> 1;
  const [fx, fz] = DIRS[dir], sx = -fz, sz = fx;           // forward and sideways
  const at = (a, s) => [x + fx * a + sx * s, z + fz * a + sz * s];
  const beamAt = (a) => { const t = Math.abs(a) / half; return style === 'longship' || style === 'reed' ? Math.max(0, Math.round((o.beam || 3) * Math.sqrt(Math.max(0, 1 - t * t)))) : Math.max(0, Math.round((o.beam || 3) * Math.min(1, 1.6 * Math.sqrt(Math.max(0, 1 - t * t))))); };
  const hull = o.hull || (style === 'reed' ? mat('hay') : style === 'junk' ? mat('darkplanks') : style === 'longship' ? mat('pineplanks') : mat('darkplanks'));
  const deckM = o.deck || (style === 'reed' ? mat('hay') : mat('pineplanks'));
  const depth = style === 'longship' || style === 'reed' ? 2 : style === 'sloop' ? 3 : 4, deckY = y + (style === 'longship' || style === 'reed' ? 1 : 2);
  const wreck = !!o.wreck, tilt = wreck ? 1 : 0;
  const broken = (a) => wreck && (a > half - 4 || r() < 0.18);
  // the hull, layer by layer, narrower toward the keel
  for (let a = -half; a <= half; a++) {
    const bw = beamAt(a);
    for (let k = 0; k <= depth; k++) {
      const yy = deckY - k - tilt * (a < 0 ? 0 : 1), wk = Math.max(0, bw - Math.floor(k * 0.7));
      for (let s = -wk; s <= wk; s++) {
        const [X, Z] = at(a, s), shell = Math.abs(s) === wk || k === depth || Math.abs(a) === half;
        if (broken(a) && shell && r() < 0.5) continue;
        put(w, X, yy, Z, shell ? hull : k === 0 ? deckM : AIR);
        if (k === 0 && !shell) put(w, X, yy, Z, deckM);
      }
    }
    // the rail round the deck
    if (!wreck || r() < 0.4) for (const s of [-bw, bw]) { const [X, Z] = at(a, s); put(w, X, deckY + 1, Z, style === 'reed' ? mat('hay') : o.rail || mat('fence')); }
  }
  // a hold under the deck: an open hatch, chests and barrels; the stern's cabin
  const spots = {};
  if (style !== 'reed' && style !== 'longship') {
    for (let a = -2; a <= 2; a++) for (let s = -Math.max(0, beamAt(a) - 1); s <= Math.max(0, beamAt(a) - 1); s++) for (let k = 1; k < depth; k++) { const [X, Z] = at(a, s); put(w, X, deckY - k, Z, AIR); }
    const [hx, hz] = at(0, 0); put(w, hx, deckY, hz, AIR); w.set(hx, deckY - 1, hz, B.ladder, (dir + 2) & 3);
    // (land 6: the hatch's ladder reaches the hold's floor, on a post that holds it; it hung in the air)
    if (o.fix6) { const [px, pz] = at(-1, 0); for (let yy = deckY - depth + 1; yy < deckY; yy++) { put(w, px, yy, pz, o.mast || mat('darklog')); w.set(hx, yy, hz, B.ladder, (dir + 2) & 3); } }
    for (const [a, s, m] of [[-2, -1, mat('chest')], [2, 1, mat('barrel')], [2, -1, mat('barrel')], [-2, 1, piece('crate')], [1, -1, mat('barrel')]]) { const [X, Z] = at(a, s); put(w, X, deckY - depth + 1, Z, m); }
    spots.hold = [...at(0, 0)]; spots.hold.splice(1, 0, deckY - depth + 1);
    // the captain's cabin on the stern deck
    const c0 = -half + 1, c1 = -half + 5, cw = Math.max(1, beamAt(-half + 3) - 1);
    for (let a = c0; a <= c1; a++) for (let s = -cw; s <= cw; s++) for (let k = 1; k <= 3; k++) {
      const [X, Z] = at(a, s), edge = a === c0 || a === c1 || Math.abs(s) === cw;
      if (wreck && k === 3 && r() < 0.6) continue;
      put(w, X, deckY + k, Z, k === 3 ? deckM : edge ? (k === 2 && Math.abs(s) < cw && a === c1 ? AIR : hull) : AIR);
    }
    const [dx2, dz2] = at(c1, 0); w.set(dx2, deckY + 1, dz2, B.doorlo, dir); w.set(dx2, deckY + 2, dz2, B.doorhi, dir);
    if (cw >= 1) {
      const [bx, bz] = at(c0 + 1, -cw + 1); put(w, bx, deckY + 1, bz, [BED0 + 4, 0]);
      const [tx, tz] = at(c0 + 2, cw - 1); put(w, tx, deckY + 1, tz, mat('chest'));
      const [qx, qz] = at(c0 + 2, 0); put(w, qx, deckY + 1, qz, piece('table'));
      const [lx, lz] = at(c0 + 1, cw - 1); put(w, lx, deckY + 1, lz, piece('lamp'));
    }
    spots.cabin = [...at(c0 + 2, 0)]; spots.cabin.splice(1, 0, deckY + 1);
  }
  // masts, sails and the crow's nest
  const masts = style === 'galleon' ? [Math.round(half * 0.45), -1] : style === 'junk' ? [Math.round(half * 0.4), -2] : [0];
  masts.forEach((a, i) => {
    const H = i === 0 ? (style === 'galleon' ? 15 : style === 'reed' ? 6 : style === 'longship' ? 9 : 12) : 10;
    const [mx, mz] = at(a, 0);
    const lean = wreck ? 1 : 0;
    for (let k = 1; k <= (wreck ? Math.min(H, 5) : H); k++) put(w, mx + (lean && k > 3 ? sx : 0), deckY + k, mz + (lean && k > 3 ? sz : 0), o.mast || mat('darklog'));
    if (wreck) return;
    const sw = style === 'longship' || style === 'reed' ? beamAt(a) + 1 : beamAt(a) + 2;
    const sail = o.colors || [0, 4];
    const rows = style === 'reed' ? [3, 5] : style === 'longship' ? [4, 8] : [5, H - 2];
    for (let k = rows[0]; k <= rows[1]; k++) for (let s = -sw; s <= sw; s++) {
      if (s === 0) continue;
      const [X, Z] = at(a + (style === 'junk' ? 0 : 1), s);
      const stripe = style === 'longship' && (s + 100) % 2 === 0;
      if (style === 'junk' && (k - rows[0]) % 2 === 1) put(w, X, deckY + k, Z, mat('darkplanks'));
      else put(w, X, deckY + k, Z, [WOOL0 + (stripe ? sail[1] : sail[0]), 0]);
    }
    if (i === 0 && style !== 'reed') {
      // a ladder up the mast and the crow's nest
      const [lx, lz] = at(a - 1, 0);
      for (let k = 1; k <= H - 2; k++) w.set(lx, deckY + k, lz, B.ladder, dir);
      if (style === 'galleon' || style === 'sloop' || style === 'junk') {
        for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) { const X = mx + fx * p + sx * q, Z = mz + fz * p + sz * q; if (p || q) { put(w, X, deckY + H - 2, Z, deckM); put(w, X, deckY + H - 1, Z, mat('fence')); } }
        const [ax, az] = at(a - 1, 0); put(w, ax, deckY + H - 1, az, AIR); put(w, ax, deckY + H - 2, az, AIR);
        spots.nest = [mx + fx, deckY + H - 1, mz + fz];
      }
    }
  });
  // the bow's post (a longship's curls up), a lantern at the stern
  const [px, pz] = at(half, 0);
  for (let k = 1; k <= (style === 'longship' ? 4 : style === 'reed' ? 3 : 2); k++) put(w, px + (style === 'longship' && k > 2 ? fx : 0), deckY + k, pz + (style === 'longship' && k > 2 ? fz : 0), style === 'reed' ? mat('hay') : hull);
  if (!wreck && style !== 'reed') { const [sx2, sz2] = at(-half, 0); put(w, sx2, deckY + 1, sz2, mat('fence')); put(w, sx2, deckY + 2, sz2, mat('lantern')); }
  if (style === 'longship' && !wreck) for (let a = -half + 2; a <= half - 2; a += 2) for (const s of [-1, 1]) { const bw = beamAt(a); const [X, Z] = at(a, s * (bw + 1)); if (w.get(X, deckY + 1, Z) === 0) put(w, X, deckY + 1, Z, piece('banner', s > 0 ? (dir + 1) & 3 : (dir + 3) & 3)); }
  spots.deck = [...at(2, 0)]; spots.deck.splice(1, 0, deckY + 1);
  void HEIGHT; void CHARRED;
  return spots;
}
