// Cragmoor: buckets. X with an empty one takes the still water you look at; X with a full one pours it where you look.
// Only still water (a source: level 0, world.js) fills a bucket, so scooping it up takes all that ran out of it too.
// A guest does the same: its block changes go to the host, whose world makes the water run.

import { BLOCKS, B, I, HEIGHT } from './defs.js';
import { EYE, REACH, S, world, R, toast, lookDir, heldSlot } from './state.js';
import { stow } from './farm.js';
import { snd } from './sounds.js';

const look = (water) => { const P = S.player; return world.raycast(P.x, P.y + EYE, P.z, ...lookDir(P), REACH, water); };
const still = (x, y, z) => world.get(x, y, z) === B.water && !(world.getMeta(x, y, z) & 15);
const splash = (k, x, y, z) => { snd.place(k, B.water); R?.burst(x + 0.5, y + 0.8, z + 0.5, BLOCKS[B.water].side, 8, 1.5); };

// One of the stack in your hand becomes `id`: in the same place if it was the last, else wherever there's room.
function swapOne(id) {
  const P = S.player, s = heldSlot();
  if (s.n > 1) { s.n--; stow(id, 1); } else P.inv[P.hand] = { id, n: 1, dmg: 0 };
}

export function fillBucket(k) {
  const t = look('still');
  if (t?.id !== B.water) {
    if (look(true)?.id !== B.water) return false;
    toast('Running water won’t fill it: go to where it starts');
    return true;
  }
  world.set(t.x, t.y, t.z, 0, 0);
  swapOne(I.waterbucket);
  splash(k, t.x, t.y, t.z);
  return true;
}

export function pourBucket(t, k) {
  if (t.id === B.farmland || BLOCKS[t.id].crop) { toast('Water washes crops away: pour it in a hole beside the soil'); return true; }
  const inPlace = BLOCKS[t.id].replace;                 // (a tuft gives way)
  const x = t.x + (inPlace ? 0 : t.face[0]), y = t.y + (inPlace ? 0 : t.face[1]), z = t.z + (inPlace ? 0 : t.face[2]);
  const here = world.get(x, y, z);
  if (here < 0 || y <= 0 || y >= HEIGHT - 1 || !(here === 0 || BLOCKS[here].replace)) return false;
  if (still(x, y, z)) { toast('There’s water here already'); return true; }
  world.set(x, y, z, B.water, 0);
  if (!S.creative) swapOne(I.bucket);
  splash(k, x, y, z);
  return true;
}
