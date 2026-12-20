// Cragmoor weather: what the wind does to the snow on the ground (the host, round each player: 'drifts').
// While it snows in the wind, snow piles up in the lee of whatever stands upwind (a house, a wall, a cliff):
// extra Snow Layers there, and in a strong wind the layers pack into Snow blocks, a drift you can dig. Only what
// the weather made melts again in the warmth (S.drifted, like seasons.js's S.snowed).

import { S, world, T } from '../state.js';
import { system } from '../sched.js';
import { saved } from '../saved.js';
import { B, OPAQUE, SOLID } from '../defs.js';
import { climateHere, windNow } from '../weather.js';
import { formAt, LOOK } from '../climate.js';
import { wxRandom } from './sky.js';

const MAX = 2000;
const keys = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).filter((k) => /^-?\d+,\d+,-?\d+$/.test(k)).slice(0, MAX).map((k) => [k, 1])) : {});
saved('drifted', { fresh: () => ({}), clean: (v) => keys(v) });

const G = { t: 0 };
const sky = (x, y, z) => world.light(x, y, z).sky >= 15;

function driftAround(p) {
  const c = climateHere(p.x, p.z, p.y), w = S.weather;
  const form = formAt(w?.kind || 'clear', c.temp, c);
  const D = (S.drifted ||= {});
  const [wx, wz, ws] = windNow();
  const snowing = (w?.amt || 0) > 0.4 && LOOK[form]?.form === 'snow' && c.temp <= 0;
  if (snowing && ws > 0.35) {
    for (let i = 0; i < 10; i++) {
      const x = Math.floor(p.x + (wxRandom() - 0.5) * 40), z = Math.floor(p.z + (wxRandom() - 0.5) * 40);
      const y = world.surface(x, z);
      if (y <= 0) continue;
      // something stands upwind (1 to 3 blocks), at least two blocks higher: this is its lee
      let lee = false;
      for (let s = 1; s <= 3 && !lee; s++) lee = world.surface(Math.round(x - wx * s), Math.round(z - wz * s)) >= y + 2;
      if (!lee) continue;
      const b = world.get(x, y, z), above = world.get(x, y + 1, z);
      if (above === B.snowlayer && ws > 0.6 && Object.keys(D).length < MAX && sky(x, y + 2, z)) {
        if (world.set(x, y + 1, z, B.snow, 0)) { D[`${x},${y + 1},${z}`] = 1; delete S.snowed?.[`${x},${y + 1},${z}`]; }
      } else if (OPAQUE[b] && SOLID[b] && b !== B.ice && above === 0 && sky(x, y + 1, z) && Object.keys(S.snowed || {}).length < 6000) {
        if (world.set(x, y + 1, z, B.snowlayer, 0)) (S.snowed ||= {})[`${x},${y + 1},${z}`] = 1;
      }
    }
  }
  // drifts melt back in the warmth (to nothing: the snow was the weather's)
  if (c.temp >= 1.5) {
    let n = 0;
    for (const key of Object.keys(D)) {
      const [x, y, z] = key.split(',').map(Number);
      if (Math.abs(x - p.x) > 64 || Math.abs(z - p.z) > 64) continue;
      const id = world.get(x, y, z);
      if (id < 0) continue;
      delete D[key];
      if (id === B.snow) world.set(x, y, z, 0, 0);
      if (++n >= 4) break;
    }
  }
}

export function tickDrifts(dt) {
  if ((G.t -= dt) > 0 || !world) return;
  G.t = 0.5;
  const at = T?.dedicated ? (S.others || []).filter((f) => !f.dead) : [S.player, ...(T?.active ? (S.others || []).filter((f) => !f.dead) : [])];
  for (const p of at.slice(0, 8)) driftAround(p);
}
export const driftCount = () => Object.keys(S.drifted || {}).length;

system('drifts', { eco: 'slower', order: 212, budget: 0.3, defer: true, tick: (dt) => tickDrifts(dt) });
