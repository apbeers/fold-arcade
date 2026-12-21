// Cragmoor's Shaders looks, and what the world is like for them. With Shaders on: coloured block light
// (lamps.js), water clear in the shallows and dark in the deep with foam at the shore, light dancing on its floor
// and the lake you stand by mirrored, mist in the low ground at dawn, light shafts through leaves and clouds, a
// turning starry sky with the Milky Way and the moon's phases, ground and leaves wet after rain with puddles,
// glowing blocks that bloom, lit windows, grass tufts and flowers near you (tufts.js), fireflies at dusk
// (fireflies.js), and a colour grade for blue hour and storms. The graphics level (quality.js) can draw them at
// Light: fewer tufts and fireflies, no puddles, shorter shafts. With Shaders off none of it is drawn and the
// picture is exactly as before. Everything is uniforms and two small meshes: nothing per block per frame.
// Also here: the wind in the leaves and grass (swayFor; storms blow, with Shaders on), and how open to the sky
// the camera is (skyOpenAt: rain's grey fog and the mist stay out of caves).
//
// looksView() (game.js's frame view: plain numbers from the weather, the day and the land) is Node-safe; the
// Renderer's applyLooks(v) sets the shaders' numbers from it. R.looksForce ({ effect: 0..1 }) overrides an
// effect and R.looksOverride the view (the tests turn each on and off).

import { S, kk } from './state.js';
import { inEffect } from './quality.js';
import { wetness, weatherView } from './weather.js';
import { SEA, B } from './defs.js';

export const EFFECTS = ['lamps', 'water', 'mist', 'rays', 'night', 'wet', 'fireflies', 'glow', 'grade', 'grass'];
// how much of each effect a level draws (0 none, 1 all; in between: fewer, nearer, simpler)
const LEVELS = {
  full: { lamps: 1, water: 1, mist: 1, rays: 1, night: 1, wet: 1, fireflies: 1, glow: 1, grade: 1, grass: 1 },
  light: { lamps: 1, water: 1, mist: 1, rays: 0.5, night: 1, wet: 0.5, fireflies: 0.5, glow: 1, grade: 1, grass: 0.4 },
};
export const effectsFor = (level) => ({ ...(LEVELS[level] || LEVELS.full) });
// the options in effect say Full, or Light (a lower graphics level, quality.js)
export const lookLevel = (opts) => (opts?.looks === 'light' ? 'light' : 'full');

// Wind in the leaves and grass: a stronger wind sways them only a little faster (at most 1.3 times, calm to gale)
// but bends them farther, and leans them steadily downwind. speed: the sway's clock rate; amp: how far they swing
// (1: as in still air); lean: the steady lean downwind (blocks at the top of a plant).
export function swayFor(wind) {
  const w = Math.max(0, Math.min(1, wind || 0));
  return { speed: 1 + 0.3 * w, amp: 1 + 1.4 * w, lean: 0.05 * w + 0.3 * w * w };
}

const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const G = { wet: 0, last: 0 };
const dayHash = (seed, day) => { let h = (seed * 131 + day * 2654435761) | 0; h = Math.imul(h ^ (h >>> 15), 2246822519); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };

// The moon's phase, 0..1 (0 full, 0.5 new), a cycle of 8 days.
export const moonPhase = (day) => (((day || 0) % 8) + 8) % 8 / 8;

// Ground wet after rain (0..1): soaks in a few tens of seconds of rain, dries over a few minutes after it (slower
// while it's still overcast). Pure: the bots step it.
export function stepWet(wet, dt, { rain = 0, cold = false, sun = 1 } = {}) {
  if (rain > 0.05 && !cold) return Math.min(1, wet + dt * rain / 25);
  return Math.max(0, wet - dt / 150 * (0.4 + 0.6 * sun));
}

// What the looks need from the game, each frame (game.js spreads it into the 3D view's frame)
export function looksView() {
  if (!S) return {};
  const now = kk?.time ?? 0, dt = Math.min(0.1, Math.max(0, now - G.last)); G.last = now;
  const wv = weatherView(), amt = wetness(), storm = S.weather?.kind === 'storm';
  G.wet = stepWet(G.wet, dt, { rain: wv.snow ? 0 : amt, cold: wv.snow, sun: (S.daylight ?? 1) * (1 - amt) });
  const t = S.time || 0, land = S.biome || 'Meadow';
  const dawn = t > 0.9 ? sm(0.9, 0.98, t) : t < 0.16 ? 1 - sm(0.06, 0.16, t) : 0;
  const humid = { Desert: 0.1, Tundra: 0.6, Highlands: 0.7 }[land] ?? 0.9;
  // wind: a breath of it in rain, a gale in a storm, from a direction that changes from day to day
  const wind = amt * (storm ? 1 : 0.4), a = dayHash(S.seed || 0, S.day || 0) * Math.PI * 2;
  return {
    looks: {
      level: lookLevel(inEffect(S.opts)),
      groundWet: G.wet,
      mist: dawn * humid * (1 - Math.min(1, wind * 1.4)),
      mistBase: SEA + 3,
      phase: moonPhase(S.day),
      stars: ((S.day || 0) % 365 + t) * Math.PI * 2,
      dusk: sm(0.75, 0.3, S.daylight ?? 1),
      warm: land === 'Tundra' || land === 'Desert' || wv.snow ? 0 : 1,
      cold: land === 'Tundra' || wv.snow ? 1 : 0,
    },
    wind: [Math.cos(a), Math.sin(a), wind],
  };
}
// (the bots: ground as wet as this now)
export function setGroundWet(x) { G.wet = Math.max(0, Math.min(1, x)); }

const WATER_ID = B.water;

// Renderer's methods (Object.assign onto its prototype in render.js)
export const methods = {
  // this frame's effects: the level's, less what the tests turned off (R.looksForce); none with Shaders off
  lookFx(v) {
    const fx = effectsFor(v.looks?.level || 'full');
    if (this.looksForce) Object.assign(fx, this.looksForce);
    if (!this.rich) for (const k of EFFECTS) fx[k] = 0;
    return (this.fx = fx);
  },
  // How open to the sky the camera is (0 deep in a cave or a closed room, 1 outside), eased: rain's grey fog and
  // the valley mist fade out underground instead of filling caves.
  skyOpenAt(v, world) {
    const e = v.eye, L = world && e ? world.light(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z)) : null;
    const want = !L || L.sky == null ? 1 : Math.max(0, Math.min(1, (L.sky - 3) / 8));
    const k = this.skyOpen == null ? 1 : Math.min(1, (v.dt || 0.016) * 2);
    this.skyOpen = (this.skyOpen ?? want) + (want - (this.skyOpen ?? want)) * k;
  },
  // The wind in the leaves and grass: the sway's own clock (a little faster in wind), how far it swings and how far
  // it leans, eased (swayFor). With Shaders off the leaves sway as they always have, wind or not.
  windSway(v) {
    const U = this.U, q = U.uSway.value, dt = v.dt || 0.016;
    if (!this.rich) { q.set(U.uTime.value, 1, 0, 0); U.uWind.value.set(1, 0, 0); return; }
    const w = v.wind || [1, 0, 0];
    U.uWind.value.set(w[0], w[1], w[2]);
    const s = swayFor(w[2]), k = Math.min(1, dt * 1.5);
    q.x = (q.x + dt * s.speed) % 6283.1853;     // (2π × 1000: every sway's frequency repeats there)
    q.y += (s.amp - q.y) * k; q.z += (s.lean - q.z) * k;
  },
  // the shaders' numbers for the looks (after the sky and the weather have set the light)
  applyLooks(v) {
    const U = this.U, L = v.looks || {}, fx = this.lookFx(v);
    U.uLooks.value.set(fx.lamps, fx.water, fx.glow, fx.wet ? 1 : 0);
    U.uLooks2.value.set(fx.mist, fx.night, fx.wet >= 1 ? 1 : 0, fx.grade);
    U.uGroundWet.value = (L.groundWet || 0) * (fx.wet ? 1 : 0) * (v.underwater ? 0 : 1);
    // mist lying in the low ground at dawn: thin, pale and grey, lit by the sky and a little by the sun
    const mist = (L.mist || 0) * fx.mist * (v.underwater ? 0 : 1);
    U.uMist.value.set(mist, L.mistBase ?? SEA + 3, 9, this.skyOpen ?? 1);
    if (mist > 0.001) {
      const c = U.uMistCol.value.copy(U.uSkyAmb.value).multiplyScalar(1.5), sc = U.uSunCol.value;
      c.r += sc.r * 0.3; c.g += sc.g * 0.3; c.b += sc.b * 0.3;
      const l = (c.r + c.g + c.b) / 3; c.r += (l - c.r) * 0.7; c.g += (l - c.g) * 0.7; c.b += (l - c.b) * 0.7;
    }
    const su = this.sky.material.uniforms;
    su.uPhase.value = fx.night ? L.phase || 0 : 0;
    su.uStarRot.value = L.stars || 0;
    this.gradeLooks(v, fx);
  },
  // the colour grade (Shaders): blue hour after sunset and before sunrise, greyer and flatter in storms
  gradeLooks(v, fx) {
    const G2 = this.grading, T = this.T, C = (this.gradeC ||= { blue: new T.Color(0.82, 0.92, 1.18), lift: new T.Color(0.004, 0.01, 0.03), storm: new T.Color(0.94, 0.97, 1.03) });
    // light shafts: the bright sky between leaves and clouds casts them too, not only the sun's disc
    G2.rayThresh = fx.rays >= 1 ? 5 : fx.rays > 0 ? 9 : 14;
    if (fx.rays) G2.rayAmt *= 1 + 0.4 * fx.rays;
    if (!fx.grade || !this.rich) return;
    const e = v.sunDir?.y ?? 1;
    const blue = Math.max(0, 1 - Math.abs(e + 0.07) / 0.09);           // the sun just under the horizon
    if (blue > 0) { G2.gain.lerp(C.blue, blue * 0.6); G2.lift.lerp(C.lift, blue * 0.6); }
    const storm = (v.wet || 0) * (this.skyOpen ?? 1);
    G2.sat *= 1 - 0.18 * storm;
    G2.gain.lerp(C.storm, storm * 0.5);
  },
  // The water's mirror (Shaders): at the level of the lake or river nearest below you (looked for twice a second in
  // a few columns round you), or at sea level without the water look
  waterPlane(v, world) {
    if (!this.fx?.water) { this.planeY = null; return; }
    if ((this.planeT = (this.planeT || 0) - (v.dt || 0.016)) > 0) return;
    this.planeT = 0.5;
    const ex = Math.floor(v.eye.x), ey = Math.floor(v.eye.y), ez = Math.floor(v.eye.z);
    let best = null;
    for (const [dx, dz] of [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4], [9, 9], [-9, 9], [9, -9], [-9, -9]]) {
      for (let y = ey; y > ey - 32 && y > 0; y--) {
        const b = world.get(ex + dx, y, ez + dz);
        if (b < 0) break;
        if (b === 0) continue;
        if (b === WATER_ID) { const d = Math.hypot(dx, dz) + (ey - y) * 0.3; if (!best || d < best.d) best = { y, d }; }
        break;
      }
    }
    this.planeY = best ? best.y + 1 - 0.17 : null;
  },
};
