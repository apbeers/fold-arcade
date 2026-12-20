// Cragmoor weather: life reacts to it (the recipe's skies.life, on by default). Rain waters tilled soil under
// the open sky and fills barrels standing in the open (a filled barrel waters soil within 4 blocks, like water,
// for 3 days); after a dry spell the soil dries out again (sooner in summer heat). Crops in the rain grow
// faster. Animals out in the rain go and stand under trees; villagers go home in a storm. Butterflies hide from
// the rain; fireflies like warm, still nights. (Fish already bite better in the rain: fishing.js.)
// These are rules the crop and creature ticks ask (farm.js soilWet, mobs.js goals, bugs.js), as plain sums
// on the save, so they work wherever those ticks run.

import { S, world, dayLength } from '../state.js';
import { system } from '../sched.js';
import { saved } from '../saved.js';
import { B, isLeaves } from '../defs.js';
import { skiesOf, wxRandom } from './sky.js';
import { wetness, stormy, worldSeconds, weatherHere, localClimate, windNow } from '../weather.js';
import { LOOK } from '../climate.js';
import { skyEvent } from './events.js';

// When rain last fell round the host (world seconds), and when it stops counting.
saved('rainedAt', { fresh: () => null, clean: (v) => (Number.isFinite(v) ? v : null) });

export const lifeOn = () => skiesOf(S?.recipe).life !== false;
const WATERY = new Set(['rain', 'sleet', 'hail']);
const raining = () => wetness() > 0.3 && WATERY.has(LOOK[weatherHere()]?.form);
export const rainingNow = () => lifeOn() && raining();
const hot = () => (localClimate()?.temp ?? 12) >= 24;
// Seconds soil stays wet after rain (half a day, a quarter in the heat), and a barrel's water (three days).
export const soilKeeps = () => dayLength() * (hot() ? 0.25 : 0.5);
export const barrelKeeps = () => dayLength() * 3;
const since = () => (S?.rainedAt == null ? Infinity : worldSeconds() - S.rainedAt);
const open = (x, y, z) => world.light(x, y, z).sky >= 15;

// Tilled soil at (x, y, z) wet from the rain: its own open sky, or a barrel in the open within 4 blocks.
export function rainWatered(x, y, z) {
  if (!lifeOn() || !world) return false;
  const s = since();
  if (s > barrelKeeps()) return false;
  if (s <= soilKeeps() && open(x, y + 1, z)) return true;
  for (let dy = 0; dy <= 1; dy++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
    if (world.get(x + dx, y + dy, z + dz) === B.barrel && open(x + dx, y + dy + 1, z + dz)) return true;
  }
  return false;
}
// How long a crop's next stage takes, times this: rain on it now makes it sooner.
// A harvest moon (weather/events.js) makes every crop sooner through the night.
export function growRate(x, y, z) {
  if (!world) return 1;
  const moon = skyEvent() === 'harvest' ? 0.6 : 1;
  return moon * (rainingNow() && open(x, y + 1, z) ? 0.7 : 1);
}

// An animal out in the rain heads for a spot under leaves nearby (looked for now and then), or null.
export function shelterGoal(m) {
  if (!rainingNow() || !world || m.tame) return null;
  const x = Math.floor(m.x), y = Math.floor(m.y), z = Math.floor(m.z);
  if (!open(x, y + 1, z)) return null;                                // already under something
  if (!m.shel || (m.shelT = (m.shelT || 0) - 1) <= 0) {
    m.shelT = 20; m.shel = null;
    for (let i = 0; i < 6 && !m.shel; i++) {
      const sx = x + Math.round((wxRandom() - 0.5) * 16), sz = z + Math.round((wxRandom() - 0.5) * 16);
      for (let sy = y + 2; sy <= y + 7; sy++) if (isLeaves(world.get(sx, sy, sz))) { m.shel = [sx + 0.5, sz + 0.5]; break; }
    }
  }
  return m.shel ? { x: m.shel[0], z: m.shel[1], near: 0.8 } : null;
}
// Villagers stay home through a storm.
export const stormKeepsIn = () => lifeOn() && (stormy() || wetness() > 0.75);

// How likely a bug is to come out in this weather (1 = as usual, 0 = not at all).
export function bugWeather(b) {
  if (!lifeOn()) return 1;
  const temp = localClimate()?.temp ?? 12, [, , wind] = windNow();
  if (b.when === 'rain') return 1;
  if (raining()) return b.shape === 'firefly' ? 0 : 0.2;
  if (b.shape === 'firefly') return temp < 4 ? 0 : temp > 14 && wind < 0.4 ? 2.5 : 1;
  if (b.shape === 'butterfly' && wind > 0.6) return 0.3;
  return 1;
}

const L = { t: 0 };
export function tickLife(dt) {
  if ((L.t -= dt) > 0 || !S) return;
  L.t = 2;
  if (raining()) S.rainedAt = worldSeconds();
}
system('life', { eco: 'slower', order: 213, budget: 0.05, defer: true, tick: (dt) => tickLife(dt) });
