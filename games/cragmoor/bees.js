// Bees and honey. Wild hives hang on trees in meadows and forests (gen.js); a hive's meta is how much
// honey it holds (0-5). Near flowers it slowly fills. Bees fly about near their hive by day.
//   - X on a full hive with a Glass Jar: a Honey Jar. With shears: 3 Honeycomb.
//   - Taking honey angers the bees close by, unless a torch or lantern burns within 3 blocks (smoke calms them).
//   - Honeycomb and planks make a hive of your own, to keep bees by your farm.
// The host runs the hives and bees, looking around each player every few seconds.

import { B, I, ITEMS } from './defs.js';
import { spawnMob } from './mobs.js';
import { S, world, give, toast, heldSlot } from './state.js';
import { removeItem, wear } from './inventory.js';
import { snd } from './sounds.js';
import { tune } from './tune.js';

const FULL = 5, LOOK = 16, BEES_PER_HIVE = 2;
let scanT = 0;

const flowers = (x, y, z) => {
  let n = 0;
  for (let dy = -3; dy <= 2; dy++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
    const id = world.get(x + dx, y + dy, z + dz);
    if (id === B.redbloom || id === B.goldbloom || id === B.frostbell || id === B.berrybush) n++;
  }
  return n;
};

// Host: hives fill with honey, bees come out by day and go home at night.
export function tickBees(dt) {
  if ((scanT -= dt) > 0) return;
  scanT = 4;
  const day = S.daylight > 0.4;
  if (!day) S.mobs = S.mobs.filter((m) => m.type !== 'bee' || m.angry > 0 || Math.random() < 0.6);   // home for the night
  const seen = new Set();
  for (const p of [S.player, ...(S.others || [])]) {
    const px = Math.floor(p.x), py = Math.floor(p.y), pz = Math.floor(p.z);
    for (let y = py - 10; y <= py + 12; y++) for (let z = pz - LOOK; z <= pz + LOOK; z++) for (let x = px - LOOK; x <= px + LOOK; x++) {
      if (world.get(x, y, z) !== B.hive) continue;
      const key = `${x},${y},${z}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const m = world.getMeta(x, y, z);
      if (m < FULL && Math.random() < Math.min(0.5, flowers(x, y, z) * 0.03) * tune('nature', 'honey')) world.set(x, y, z, B.hive, m + 1);
      if (!day) continue;
      const near = S.mobs.filter((b) => b.type === 'bee' && b.home?.key === key).length;
      if (near < BEES_PER_HIVE && Math.random() < 0.5) {
        const open = [[0, -1], [1, 0], [0, 1], [-1, 0]].find(([dx, dz]) => world.get(x + dx, y, z + dz) === 0);
        if (!open) continue;
        const bee = spawnMob('bee', x + 0.5 + open[0], y + 0.2, z + 0.5 + open[1]);
        bee.home = { x: x + 0.5, y, z: z + 0.5, key };
        S.mobs.push(bee);
      }
    }
  }
}

// X on a hive.
export function useHive(x, y, z, k) {
  const m = world.getMeta(x, y, z), slot = heldSlot(), P = S.player;
  if (m < FULL) { toast(m ? 'The bees are still making honey' : 'An empty hive: bees fill it near flowers'); return true; }
  if (slot?.id === I.jar) { removeItem(P.inv, I.jar, 1); give(I.honey, 1); toast(`+1 ${ITEMS[I.honey].name}`, '#ffd27a'); }
  else if (slot && ITEMS[slot.id].tool?.kind === 'shears') { wear(P.inv, P.hand); give(I.comb, 3); toast(`+3 ${ITEMS[I.comb].name}`, '#ffd27a'); }
  else { toast('Full of honey: use a Glass Jar or Shears'); return true; }
  world.set(x, y, z, B.hive, 0);
  snd.pickup(k);
  if (!smoky(x, y, z)) {
    let angry = 0;
    for (const b of S.mobs) if (b.type === 'bee' && (b.x - x) ** 2 + (b.z - z) ** 2 < 12 * 12) { b.angry = 15; b.foe = P; angry++; }
    if (angry) toast('The bees are angry! (a torch nearby keeps them calm)', '#ffb07a');
  }
  return true;
}

function smoky(x, y, z) {
  for (let dy = -3; dy <= 1; dy++) for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
    const id = world.get(x + dx, y + dy, z + dz);
    if (id === B.torch || id === B.lantern || id === B.pot) return true;
  }
  return false;
}
