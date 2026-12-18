// Moving boxes through the block world: the player and every creature. An entity is a
// box standing on (x, y, z) (feet in the middle of its base), w = half its width, h its
// height. Moves one axis at a time against the shapes of solid blocks (slabs, doors and
// beds included), steps up small ledges, and reports ground, water and ladders.

import { BLOCKS, SOLID, B, blockBoxes, collisionBoxes } from './defs.js';

export const GRAVITY = 28;

function sweep(world, e, axis, d) {
  if (!d) return 0;
  const min = [e.x - e.w, e.y, e.z - e.w], max = [e.x + e.w, e.y + e.h, e.z + e.w];
  const lo = min.slice(), hi = max.slice();
  if (d > 0) hi[axis] += d; else lo[axis] += d;
  const E = 1e-4;
  for (let y = Math.floor(lo[1]) - 1; y <= Math.floor(hi[1] - E); y++) {
    for (let z = Math.floor(lo[2]); z <= Math.floor(hi[2] - E); z++) {
      for (let x = Math.floor(lo[0]); x <= Math.floor(hi[0] - E); x++) {
        const id = world.get(x, y, z);
        if (id === 0) continue;
        const boxes = id < 0 ? FULL : SOLID[id] ? collisionBoxes(id, world.getMeta(x, y, z)) : null;
        if (!boxes) continue;
        for (const b of boxes) {
          const bmin = [x + b[0], y + b[1], z + b[2]], bmax = [x + b[3], y + b[4], z + b[5]];
          let overlap = true;
          for (let a = 0; a < 3; a++) {
            if (a === axis) continue;
            if (bmax[a] <= min[a] + E || bmin[a] >= max[a] - E) { overlap = false; break; }
          }
          if (!overlap) continue;
          if (d > 0 && bmin[axis] >= max[axis] - E) d = Math.min(d, bmin[axis] - max[axis]);
          else if (d < 0 && bmax[axis] <= min[axis] + E) d = Math.max(d, bmax[axis] - min[axis]);
        }
      }
    }
  }
  return d;
}
const FULL = [[0, 0, 0, 1, 1, 1]];
const AX = ['x', 'y', 'z'];

function move(world, e, axis, d) {
  const got = sweep(world, e, axis, d);
  e[AX[axis]] += got;
  return got;
}

// Does the box overlap any solid block?
export function overlapsSolid(world, e) {
  const E = 1e-3;
  for (let y = Math.floor(e.y + E); y <= Math.floor(e.y + e.h - E); y++)
    for (let z = Math.floor(e.z - e.w + E); z <= Math.floor(e.z + e.w - E); z++)
      for (let x = Math.floor(e.x - e.w + E); x <= Math.floor(e.x + e.w - E); x++) {
        const id = world.get(x, y, z);
        if (id < 0) return true;
        if (!SOLID[id]) continue;
        for (const b of collisionBoxes(id, world.getMeta(x, y, z))) {
          if (x + b[0] < e.x + e.w - E && x + b[3] > e.x - e.w + E && y + b[1] < e.y + e.h - E && y + b[4] > e.y + E && z + b[2] < e.z + e.w - E && z + b[5] > e.z - e.w + E) return true;
        }
      }
  return false;
}

// Advance an entity by dt with its velocity. Sets onGround, hitWall, inWater, headWater, climbing.
export function step(world, e, dt, { stepUp = 0.6 } = {}) {
  const sub = Math.max(1, Math.ceil(Math.max(Math.abs(e.vx), Math.abs(e.vy), Math.abs(e.vz)) * dt / 0.35));
  const h = dt / sub;
  e.hitWall = false;
  let ground = false;
  for (let s = 0; s < sub; s++) {
    const dy = e.vy * h;
    const gy = move(world, e, 1, dy);
    if (gy !== dy) { if (dy < 0) ground = true; e.vy = 0; }
    const dx = e.vx * h, dz = e.vz * h;
    const x0 = e.x, z0 = e.z;
    const gx = move(world, e, 0, dx);
    const gz = move(world, e, 2, dz);
    if ((gx !== dx || gz !== dz) && stepUp && (ground || e.onGround)) {
      // Try stepping up onto a ledge.
      const save = { x: e.x, y: e.y, z: e.z };
      e.x = x0; e.z = z0;
      const up = move(world, e, 1, stepUp);
      const sx = move(world, e, 0, dx), sz = move(world, e, 2, dz);
      move(world, e, 1, -up);
      if (Math.abs(sx) + Math.abs(sz) > Math.abs(gx) + Math.abs(gz) + 1e-3) { ground = true; }
      else { e.x = save.x; e.y = save.y; e.z = save.z; e.hitWall = true; }
    } else if (gx !== dx || gz !== dz) e.hitWall = true;
    if (gx !== dx) e.vx = 0;
    if (gz !== dz) e.vz = 0;
  }
  e.onGround = ground;
  const feet = world.get(e.x, e.y + 0.1, e.z), mid = world.get(e.x, e.y + e.h * 0.5, e.z), eye = world.get(e.x, e.y + e.h * 0.9, e.z);
  e.inWater = feet === B.water || mid === B.water;
  e.headWater = eye === B.water;
  e.climbing = world.get(e.x, e.y + 0.2, e.z) === B.ladder || world.get(e.x, e.y + 1.2, e.z) === B.ladder;
  e.inMagma = world.get(e.x, e.y - 0.05, e.z) === B.magma || feet === B.magma;
  e.onCactus = touching(world, e, B.cactus);
}

function touching(world, e, id) {
  const m = 0.08;
  for (let y = Math.floor(e.y); y <= Math.floor(e.y + e.h); y++)
    for (let z = Math.floor(e.z - e.w - m); z <= Math.floor(e.z + e.w + m); z++)
      for (let x = Math.floor(e.x - e.w - m); x <= Math.floor(e.x + e.w + m); x++)
        if (world.get(x, y, z) === id) return true;
  return false;
}

// Would a box placed at cell (bx, by, bz) overlap this entity?
export function blockHitsEntity(bx, by, bz, id, meta, e) {
  if (!BLOCKS[id].solid) return false;
  for (const b of blockBoxes(id, meta)) {
    if (bx + b[0] < e.x + e.w && bx + b[3] > e.x - e.w && by + b[1] < e.y + e.h && by + b[4] > e.y && bz + b[2] < e.z + e.w && bz + b[5] > e.z - e.w) return true;
  }
  return false;
}
