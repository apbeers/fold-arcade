// Minecarts on rails. A cart is a creature (MOBS.cart in mobs.js) that only rolls: on a rail it keeps to
// the track, turning at corners, and slows to a stop where the rails end; off the rails it just sits.
// Ridden (use it with an empty hand or anything that isn't a tool): stick forward pushes it the way you
// look along the track, back slows it and then runs it the other way. X gets out.
// Rails join up by themselves (world.js `railLinks`): a rail's meta says which sides it joins.

import { B, DIRS, railLook } from './defs.js';
import { step, GRAVITY } from './physics.js';
import { tune } from './tune.js';

const MAX = 8, PUSH = 9;
// The two ways a rail leads, by its look (defs railLook): ns, ew, ne, nw, se, sw.
const EXITS = [[0, 2], [1, 3], [0, 1], [0, 3], [2, 1], [2, 3]];
export const railExits = (meta) => EXITS[railLook(meta)];
const back = (d) => (d + 2) % 4;

// The rail under a cart at (x, y, z), as its y, or null.
function railAt(world, x, y, z) {
  for (const yy of [Math.floor(y + 0.05), Math.floor(y + 0.05) - 1]) if (world.get(x, yy, z) === B.rail) return yy;
  return null;
}

// Move a cart one frame. m.dir: the way it's rolling (DIRS index), m.v its speed.
export function cartStep(world, m, dt, ride) {
  m.dir ??= 0;
  m.v ??= 0;
  const cx = Math.floor(m.x), cz = Math.floor(m.z);
  const ry = railAt(world, cx, m.y, cz);
  if (ry == null) {
    // off the rails: it slides to a stop and falls
    m.v = 0;
    m.vx *= Math.max(0, 1 - 4 * dt); m.vz *= Math.max(0, 1 - 4 * dt);
    m.vy = Math.max(m.vy - GRAVITY * dt, -30);
    step(world, m, dt);
    return;
  }
  const exits = railExits(world.getMeta(cx, ry, cz));
  // the rider pushes along the track, the way they look
  if (ride) {
    const [dx, dz] = DIRS[m.dir];
    const fx = -Math.sin(ride.look), fz = -Math.cos(ride.look);
    const along = fx * dx + fz * dz >= 0 ? 1 : -1;
    m.v += ride.fwd * along * PUSH * tune('rides', 'cartSpeed') * dt;
    if (m.v < 0) { m.v = -m.v; m.dir = back(m.dir); }
  }
  m.v *= Math.max(0, 1 - (ride ? 0.25 : 0.8) * dt);
  if (m.v < 0.05 && !ride?.fwd) m.v = 0;
  m.v = Math.min(m.v, MAX * tune('rides', 'cartSpeed'));   // (the world's: recipe.js travel)
  // keep to the track: on a straight, the dir must be one of its two ways
  if (!exits.includes(m.dir) && !exits.includes(back(m.dir))) m.dir = exits[0];
  let left = m.v * dt;
  let x = m.x, z = m.z, dir = m.dir, ccx = cx, ccz = cz, y = ry, rex = exits;
  for (let guard = 0; guard < 8 && left > 1e-6; guard++) {
    const midX = ccx + 0.5, midZ = ccz + 0.5;
    const [dx, dz] = DIRS[dir];
    const along = (x - midX) * dx + (z - midZ) * dz;   // < 0: before the middle of this rail
    if (along < -1e-6) {
      // roll to the middle, then choose the way out
      const go = Math.min(left, -along);
      x += dx * go; z += dz * go; left -= go;
      if (dx) z = midZ; else x = midX;
      if (left <= 1e-6) break;
    }
    // at or past the middle: leave by the way that isn't where we came in
    const out = rex.includes(dir) ? dir : rex.find((e) => e !== back(dir)) ?? dir;
    if (out !== dir) { x = midX; z = midZ; dir = out; }
    const [ox, oz] = DIRS[dir];
    const toEdge = 0.5 - ((x - midX) * ox + (z - midZ) * oz);
    if (left < toEdge) { x += ox * left; z += oz * left; left = 0; if (ox) z = midZ; else x = midX; break; }
    // into the next block: is there a rail?
    const nx = ccx + ox, nz = ccz + oz;
    const ny = [y, y - 1, y + 1].find((yy) => world.get(nx, yy, nz) === B.rail && (yy <= y || !world.isSolid(ccx, y + 2, ccz)));
    if (ny == null) { x = midX + ox * 0.45; z = midZ + oz * 0.45; m.v = 0; left = 0; break; }   // the end of the line
    x += ox * toEdge; z += oz * toEdge; left -= toEdge;
    ccx = nx; ccz = nz; y = ny; rex = railExits(world.getMeta(nx, ny, nz));
    if (!rex.includes(back(dir)) && !rex.includes(dir)) { m.v = 0; left = 0; break; }   // it joins the other way
  }
  m.dir = dir;
  m.vx = (x - m.x) / Math.max(dt, 1e-6); m.vz = (z - m.z) / Math.max(dt, 1e-6); m.vy = 0;
  m.x = x; m.z = z; m.y = y; m.onGround = true; m.inWater = false;
  const [fx, fz] = DIRS[dir];
  m.yaw = Math.atan2(fx, fz);
  m.walk += m.v * dt;
  m.rolled = (m.rolled || 0) + m.v * dt;
}
