// Cragmoor weather: its sounds, made by the kit's synth (no audio files). Every phone, each frame ('weatherSound').
//
//   - thunder after the flash, as late as the sound takes to come (343 blocks a second): a sharp crack close by,
//     a long low roll far off, from the side the bolt fell (stereo); distant rumbles coming nearer as a storm's
//     front rolls in, the wind rising before it, from upwind;
//   - rain in layers by what it falls on: the open hiss, drumming on a roof over you, patter on leaves, plinks on
//     water; muffled indoors with a tap on the window now and then; hail's clatter; a blizzard's howl;
//   - the calm after: drips from the eaves for a while; the music plays quieter in a storm (k.music duck).

import { S, world, kk, T } from '../state.js';
import { system } from '../sched.js';
import { B } from '../defs.js';
import { exposure, weatherView, frontNow, windNow, weatherHere } from '../weather.js';
import { LOOK } from '../climate.js';
import { isLeaves } from '../defs.js';
import { wxRandom } from './sky.js';

const A = { thunder: [], loops: null, plinkT: 1, tapT: 4, rumbleT: 6, dripT: 0, calmT: 0, last: null, water: 0, waterT: 0, duck: 1 };
const c01 = (v) => Math.max(0, Math.min(1, v));

// Where a sound from (dx, dz) sits left or right of where you look (-1 .. 1).
function panOf(dx, dz) {
  const P = S.player, d = Math.hypot(dx, dz) || 1, yaw = P?.yaw || 0;
  return c01((dx / d * Math.cos(yaw) - dz / d * Math.sin(yaw)) * 0.5 + 0.5) * 2 - 1;
}

// Thunder from a bolt d blocks away (weather.js): it arrives d / 343 seconds later.
export function thunder(d, dx = null, dz = null) {
  const P = S?.player;
  const pan = dx != null ? panOf(dx, dz) : P && kk ? (wxRandom() * 1.4 - 0.7) : 0;
  A.thunder.push({ t: 0.05 + d / 343, d, pan });
}
function playThunder(k, th) {
  const near = 1 - c01(th.d / 2200), close = th.d < 220;
  const v = 0.03 + 0.15 * near * near, roll = 1.6 + (1 - near) * 2.6, lp = 180 + 2200 * near * near;
  const muffle = exposure().indoors ? 0.55 : 1;
  if (close) { k.sound.noise({ dur: 0.35, vol: v * 1.1 * muffle, filter: 5000 * muffle, pan: th.pan }); k.sound.tone({ freq: 90, to: 40, dur: 0.6, type: 'sawtooth', vol: v * 0.4, pan: th.pan }); }
  k.sound.noise({ dur: roll, vol: v * muffle, filter: lp * muffle, pan: th.pan, attack: close ? 0.02 : 0.35, delay: close ? 0.12 : 0 });
  k.sound.tone({ freq: 48, to: 28, dur: roll + 0.6, type: 'sine', vol: v * 0.9, pan: th.pan * 0.5, attack: 0.2, delay: 0.1 });
  if (!close && wxRandom() < 0.6) k.sound.noise({ dur: roll * 0.7, vol: v * 0.6 * muffle, filter: lp * 0.6, pan: -th.pan * 0.4, attack: 0.4, delay: roll * 0.45 });
}

function loops(k) {
  return A.loops ||= {
    hiss: k.sound.loop({ noise: true, filter: 2600, vol: 0 }),      // rain in the open
    roof: k.sound.loop({ noise: true, filter: 420, vol: 0 }),       // drumming overhead, or muffled indoors
    leaf: k.sound.loop({ noise: true, filter: 4200, vol: 0 }),      // patter on leaves
    gust: k.sound.loop({ noise: true, filter: 500, vol: 0 }),       // the wind of a storm and its front, from upwind
    howl: k.sound.loop({ type: 'sine', freq: 420, vol: 0, filter: 1200 }),   // a blizzard's whistle
  };
}

export function updateWeatherSound(dt0, k) {
  // ten times a second is plenty for loops and patter (thunder is timed exactly, below)
  A.acc = (A.acc || 0) + dt0;
  for (let i = A.thunder.length - 1; i >= 0; i--) if ((A.thunder[i].t -= dt0) <= 0) { const th = A.thunder.splice(i, 1)[0]; if (S.phase === 'play' && world) playThunder(k, th); }
  if (A.acc < 0.1) return;
  const dt = A.acc; A.acc = 0;
  const L = loops(k);
  const play = S.phase === 'play' && !!world;
  if (!play) { for (const l of Object.values(L)) l.set({ vol: 0 }); return; }
  const v = weatherView(), ex = exposure(), P = S.player;
  const [wx, wz, ws] = windNow(), fr = frontNow();
  const form = v.form, amt = v.precip || 0, here = weatherHere();
  const wetFall = form === 'rain' || form === 'sleet' || form === 'hail' ? amt : 0;
  const open = ex.exposed, indoors = ex.indoors;
  const leaves = isLeaves(ex.roof) && ex.roofD < 12;
  // the rain: in the open a hiss (louder in the wind); under a roof a low drum; under trees a patter; indoors muffled
  L.hiss.set({ vol: wetFall * (open ? 0.03 + 0.012 * ws : 0.008) * (indoors ? 0.3 : 1), filter: 1800 + 1600 * open, pan: panOf(-wx, -wz) * ws * 0.5 });
  L.roof.set({ vol: wetFall * (!open || ex.roofD < 30 ? (leaves ? 0.004 : indoors ? 0.022 : 0.016) : 0), filter: indoors ? 320 : 520 });
  L.leaf.set({ vol: wetFall * (leaves ? 0.014 : 0), filter: 3800 });
  // the wind of a storm, and a front's coming: rising from upwind before it arrives
  const nextL = fr ? LOOK[fr.next] : null, rising = fr && nextL ? c01(fr.prog * ((nextL.wind?.[1] || 0.3) - ws + 0.2)) : 0;
  const blow = Math.max(0, ws - 0.35) * 1.4 + rising * 0.8;
  const g = 0.65 + 0.35 * Math.sin(kk.time * 0.6) * Math.sin(kk.time * 0.23 + 2);
  L.gust.set({ vol: blow * blow * 0.04 * g * (indoors ? 0.35 : 1), filter: 320 + 700 * blow * g, pan: panOf(-wx, -wz) * 0.7 });
  const bliz = here === 'blizzard' || (form === 'snow' && ws > 0.75) ? c01(amt) : 0;
  L.howl.set({ vol: bliz * 0.006 * g * (indoors ? 0.4 : 1), freq: 380 + 260 * g + 80 * Math.sin(kk.time * 1.7), filter: 900, pan: panOf(-wx, -wz) * 0.5 });
  // hail: a clatter of little knocks
  if (form === 'hail' && amt > 0.2) {
    const n = Math.min(6, Math.round(dt / (0.03 + (1 - amt) * 0.12)));
    for (let i = 0; i < n; i++) {
      const f = !open ? 900 + wxRandom() * 500 : 1800 + wxRandom() * 2400;
      k.sound.tone({ freq: f, to: f * 0.7, dur: 0.02, type: 'square', vol: 0.008 + (open ? 0.006 : 0.003), pan: wxRandom() * 1.6 - 0.8, delay: wxRandom() * dt });
    }
  }
  // plinks on water near by, taps on the window indoors
  if ((A.waterT -= dt) <= 0) {
    A.waterT = 1;
    let n = 0;
    for (let i = 0; i < 10; i++) if (world.get(P.x + (wxRandom() - 0.5) * 12, P.y - 1 + wxRandom() * 3, P.z + (wxRandom() - 0.5) * 12) === B.water) n++;
    A.water = n / 10;
  }
  if (wetFall > 0.2 && A.water > 0.1 && !indoors && (A.plinkT -= dt) <= 0) {
    A.plinkT = 0.05 + wxRandom() * 0.25 / (A.water * wetFall);
    const f = 1400 + wxRandom() * 1800;
    k.sound.tone({ freq: f, to: f * 1.5, dur: 0.04, type: 'sine', vol: 0.006, pan: wxRandom() * 1.6 - 0.8 });
  }
  if (wetFall > 0.3 && indoors && (A.tapT -= dt) <= 0) {
    A.tapT = 0.4 + wxRandom() * 2.5;
    k.sound.tone({ freq: 2400 + wxRandom() * 800, dur: 0.015, type: 'triangle', vol: 0.006, pan: wxRandom() * 1.6 - 0.8 });
  }
  // a storm coming: thunder far off, nearer as its front rolls in
  if (fr && (fr.next === 'storm' || fr.next === 'hail') && fr.prog > 0.15 && (A.rumbleT -= dt) <= 0) {
    A.rumbleT = 7 + wxRandom() * 12;
    const d = 2100 - 1500 * fr.prog;
    thunder(d, -wx, -wz);
  }
  // the calm after the rain: drips for a minute
  const raining = wetFall > 0.4;
  if (A.last && !raining) A.calmT = 60;
  A.last = raining;
  if ((A.calmT -= dt) > 0 && (A.dripT -= dt) <= 0) { A.dripT = 0.3 + wxRandom() * 1.6 + (60 - A.calmT) / 30; k.sound.tone({ freq: 1500 + wxRandom() * 900, to: 900, dur: 0.07, type: 'sine', vol: 0.018 * A.calmT / 60, pan: wxRandom() * 1.4 - 0.7 }); }
  // the music plays quieter in a storm (and comes back after)
  const storm = here === 'storm' || here === 'blizzard' || here === 'hail' ? amt : 0;
  const duck = 1 - 0.55 * c01(storm + rising * 0.4);
  if (Math.abs(duck - A.duck) > 0.03) { A.duck = duck; k.music.set({ duck }); }
}
// Leaving the world: quiet.
export function hushWeather() { if (A.loops) for (const l of Object.values(A.loops)) l.set({ vol: 0 }); A.thunder.length = 0; }
// The bots: what would play now.
export const weatherSoundState = () => ({ thunder: A.thunder.length, duck: A.duck, ...Object.fromEntries(Object.entries(A.loops || {}).map(([k, l]) => [k, l.vol || 0])) });

system('weatherSound', { phase: 'frame', eco: 'slower', order: 211, budget: 0.2, when: () => !!S && !T?.dedicated, tick: (dt, k) => updateWeatherSound(dt, k) });
