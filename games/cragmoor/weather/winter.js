// Cragmoor weather: winter fun (the recipe's skies.winter, on by default).
//   - Snowballs: dig a Snow Layer and you may get one (four pack into a Snow block); X throws one (farm.js
//     throwEgg): it bowls a creature back and bursts in a puff.
//   - A snowman: a snowball used on the top of two Snow blocks stacked builds one (mobs/snowman.js): it stays
//     where you built it, and melts in the warmth, leaving snowballs.
//   - Ice skating: on ice you glide (you speed up and slow down slowly, and go faster).
//   - Sledding: hold a Sled on snow and you slide, faster downhill.

import { S, world, T, toast, R } from '../state.js';
import { system } from '../sched.js';
import { B, I, ITEMS } from '../defs.js';
import { skiesOf } from './sky.js';
import { climateHere } from '../weather.js';
import { spawnMob } from '../mobs.js';
import { removeItem } from '../inventory.js';
import { dropLoose } from '../farm.js';
import { feat } from '../goals.js';

export const winterOn = () => skiesOf(S?.recipe).winter !== false;
const ICE = new Set([B.ice, B.packedice, B.blueice]);
const SNOWY = new Set([B.snow, B.snowturf, B.snowlayer]);

// What the ground under the player does to walking: { speed, accel } (times the usual).
const FEEL = { speed: 1, accel: 1 };
export const GO = { skating: false, sledding: false };     // (this phone's player, now: the bots, the achievements)
export function groundFeel(P, wx = 0, wz = 0, dt = 0) {
  FEEL.speed = 1; FEEL.accel = 1; GO.skating = GO.sledding = false;
  if (!winterOn() || !world || P.flying || P.inWater || !P.onGround) return FEEL;
  const x = Math.floor(P.x), y = Math.floor(P.y - 0.05), z = Math.floor(P.z);
  const under = world.get(x, y, z), at = world.get(x, y + 1, z);
  if (ICE.has(under)) { FEEL.speed = 1.45; FEEL.accel = 0.16; GO.skating = true; return FEEL; }
  GO.skating = false;
  const held = P.inv?.[P.hand]?.id;
  if (held === I.sled && (SNOWY.has(under) || at === B.snowlayer)) {
    FEEL.speed = 1.7; FEEL.accel = 0.3;
    // downhill: the ground ahead lower, the sled runs on
    const v = Math.hypot(P.vx, P.vz);
    if (v > 0.5 && dt > 0) {
      const ax = Math.floor(P.x + (P.vx / v) * 1.2), az = Math.floor(P.z + (P.vz / v) * 1.2);
      if (world.surface(ax, az) < y) { P.vx += (P.vx / v) * 9 * dt; P.vz += (P.vz / v) * 9 * dt; FEEL.speed = 2.4; }
    }
    GO.sledding = true;
    return FEEL;
  }
  GO.sledding = false;
  return FEEL;
}

// A thrown snowball lands (farm.js updateEggs): a creature it hits is bowled back.
export function snowballHit(e, mob) {
  if (mob) {
    const v = Math.hypot(e.vx, e.vz) || 1;
    mob.vx = (mob.vx || 0) + (e.vx / v) * 4; mob.vz = (mob.vz || 0) + (e.vz / v) * 4; mob.vy = Math.max(mob.vy || 0, 3);
    S.stats.snowballs = (S.stats.snowballs || 0) + 1;
  }
}

// A snowball used on the top Snow block of two stacked: they become a snowman. True when one was built.
export function buildSnowman(hit, k) {
  if (!winterOn() || !hit || hit.id !== B.snow) return false;
  const { x, y, z } = hit;
  let top = y;
  if (world.get(x, y + 1, z) === B.snow) top = y + 1;
  if (world.get(x, top - 1, z) !== B.snow || world.get(x, top + 1, z) !== 0) return false;
  if (T?.guest) { toast('Only the host can build a snowman so far', '#ffd0a0'); return true; }
  world.set(x, top, z, 0, 0); world.set(x, top - 1, z, 0, 0);
  const m = spawnMob('snowman', x + 0.5, top - 1, z + 0.5, { kept: true });
  const P = S.player;
  m.yaw = Math.atan2(P.x - m.x, P.z - m.z);
  S.mobs.push(m);
  if (!S.creative) removeItem(P.inv, I.snowball, 1);
  S.stats.snowmen = (S.stats.snowmen || 0) + 1;
  R?.burst?.(x + 0.5, top, z + 0.5, ITEMS[I.snowball].icon, 10, 2);
  toast('You built a snowman!', '#e8f4ff');
  k?.sound?.tone?.({ freq: 700, to: 1100, dur: 0.12, type: 'triangle', vol: 0.05 });
  return true;
}

// The host: snowmen melt in the warmth (a minute of it), leaving snowballs.
const Wt = { t: 0 };
export function tickWinter(dt) {
  if ((Wt.t -= dt) > 0 || !S || !world) return;
  Wt.t = 2;
  for (const m of S.mobs) {
    if (m.type !== 'snowman' || m.hp <= 0) continue;
    const c = climateHere(m.x, m.z, m.y);
    m.melt = c.temp > 4 ? (m.melt || 0) + 2 : Math.max(0, (m.melt || 0) - 2);
    if (m.melt >= 60) {
      m.hp = 0; m.gone = true;
      dropLoose(I.snowball, m.x, m.y + 0.5, m.z, 3, { spread: 0.6 });
      if (Math.hypot(m.x - S.player.x, m.z - S.player.z) < 32) toast('A snowman melted away', '#cfe4ff');
    }
  }
  if (S.mobs.some((m) => m.gone)) S.mobs = S.mobs.filter((m) => !m.gone);
}
system('winter', { eco: 'slower', order: 215, budget: 0.05, defer: true, tick: (dt) => tickWinter(dt) });

feat('snowman', () => (S.stats.snowmen || 0) > 0);
feat('sledding', () => GO.sledding);
