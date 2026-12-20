// 3D view: Shaders mode's looks (Options → Shaders: Auto, Full or Light), and what the world is like for them.
// The looks: coloured block light (render/lamps.js), water's depth, foam, caustics and lake reflections, mist in
// the valleys at dawn, light shafts, a turning starry sky with the Milky Way, the moon's phases and the aurora in
// the cold, ground and leaves wet after rain with puddles, glowing blocks, fireflies and dust motes
// (render/motes.js), grass and flowers near you (render/grass.js), and the colour grade by time and land. Auto
// picks Full, or Light on a slow phone (sched.js device tier): Light leaves out the grass's density, the puddles,
// half the fireflies and the long light shafts. With Shaders off none of it is drawn and the picture is exactly
// as before. Everything is uniforms and a few small meshes: nothing per block per frame.
//
// looksView() (game.js's frame view: plain numbers from the weather, the day and the land) is Node-safe; the
// Renderer's applyLooks(v) sets the shaders' numbers from it. R.looksForce ({ effect: 0..1 }) overrides an
// effect (the tests turn each on and off).

import { S, kk } from '../state.js';
import { baseTier } from '../sched.js';
import { inEffect } from '../quality.js';
import { localClimate, wetness, exposure } from '../weather.js';
import { SEA } from '../defs.js';

export const LOOK_LEVELS = ['auto', 'full', 'light'];
export const LOOK_NAMES = { auto: 'Auto', full: 'Full', light: 'Light' };
export const EFFECTS = ['lamps', 'water', 'mist', 'rays', 'night', 'wet', 'fireflies', 'glow', 'grade', 'grass'];
// Options → Shaders' looks (S.opts.looks, or Light from the graphics level: quality.js), or by the device's tier
// (the device's own: slow frames lower the graphics level, not this)
export function lookLevel(opts, t = baseTier()) {
  const o = opts?.looks;
  if (o === 'full' || o === 'light') return o;
  return t === 'low' ? 'light' : 'full';
}
// how much of each effect a level draws (0 none, 1 all; in between: fewer, nearer, simpler)
const LEVELS = {
  full: { lamps: 1, water: 1, mist: 1, rays: 1, night: 1, wet: 1, fireflies: 1, glow: 1, grade: 1, grass: 1 },
  light: { lamps: 1, water: 1, mist: 1, rays: 0.5, night: 1, wet: 0.5, fireflies: 0.5, glow: 1, grade: 1, grass: 0.4 },
};
export const effectsFor = (level) => ({ ...(LEVELS[level] || LEVELS.full) });

// Wind in the leaves and grass: a stronger wind sways them only a little faster (at most 1.3 times, calm to gale)
// but bends them farther, and leans them steadily downwind, more in the gusts. speed: the sway's clock rate; amp:
// how far they swing; lean: the steady lean downwind (blocks at the top of a plant).
export function swayFor(wind) {
  const w = Math.max(0, Math.min(1, wind || 0));
  return { speed: 1 + 0.3 * w, amp: 0.6 + 1.0 * w, lean: 0.05 * w + 0.32 * w * w };
}
const CASTS = { dry: [1.06, 1.0, 0.9], tropical: [0.98, 1.05, 0.94], cold: [0.94, 0.98, 1.08], boreal: [0.96, 0.99, 1.04], moor: [0.98, 1.0, 0.97] };
const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const G = { wet: 0, last: 0 };
// a number for the night (the same on every phone): some cold nights have the aurora
const nightHash = (seed, day) => { let h = (seed * 131 + day * 2654435761) | 0; h = Math.imul(h ^ (h >>> 15), 2246822519); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };

// The moon's phase, 0..1 (0 full, 0.5 new), a cycle of 8 days; event moons (red, harvest) are always full.
export const moonPhase = (day, event) => (event === 'red' || event === 'harvest' ? 0 : (((day || 0) % 8) + 8) % 8 / 8);

// Ground wet after rain (0..1): soaks in a few tens of seconds of rain, dries over a few minutes after it (slower
// under cloud). Pure: the bots step it.
export function stepWet(wet, dt, { rain = 0, temp = 10, cloud = 0, sun = 1 } = {}) {
  if (rain > 0.05 && temp > 0) return Math.min(1, wet + dt * rain / 25);
  return Math.max(0, wet - dt / (150 + 250 * cloud) * (0.4 + 0.6 * sun) * (temp > 20 ? 1.6 : 1));
}

// What the looks need from the game, each frame (game.js spreads it into the 3D view's frame)
export function looksView() {
  if (!S) return {};
  const now = kk?.time ?? 0, dt = Math.min(0.1, Math.max(0, now - G.last)); G.last = now;
  const c = localClimate() || { temp: 10, cls: 'temperate' }, w = S.weather;
  const form = w?.kind || 'clear', snowy = /snow|flurr|blizz|sand/.test(form);
  G.wet = stepWet(G.wet, dt, { rain: snowy ? 0 : wetness(), temp: c.temp, cloud: form === 'overcast' ? 1 : 0, sun: S.daylight ?? 1 });
  const t = S.time || 0;
  const dawn = t > 0.9 ? sm(0.9, 0.98, t) : t < 0.16 ? 1 - sm(0.06, 0.16, t) : 0;
  const humid = { dry: 0.1, cold: 0.6, tropical: 1 }[c.cls] ?? 0.9;
  const cold = c.temp < 2 || c.cls === 'cold' || c.cls === 'boreal';
  const night = sm(0.35, 0.12, S.daylight ?? 1);
  return {
    looks: {
      level: lookLevel(inEffect(S.opts)),
      groundWet: G.wet,
      mist: dawn * humid * (1 - Math.min(1, (w?.wind || 0) * 1.4)),
      mistBase: SEA + 3,
      phase: moonPhase(S.day, null),
      stars: ((S.day || 0) % 365 + t) * Math.PI * 2,
      aurora: cold && nightHash(S.seed || 0, S.day || 0) < 0.55 ? night : 0,
      dusk: sm(0.75, 0.3, S.daylight ?? 1),
      warm: c.temp > 8 ? 1 : 0,
      indoors: exposure()?.indoors ? 1 : 0,
      land: c.cls, temp: c.temp,
    },
  };
}
// (the bots: ground as wet as this now)
export function setGroundWet(x) { G.wet = Math.max(0, Math.min(1, x)); }

// Renderer's methods (Object.assign onto its prototype in render.js)
export const methods = {
  // this frame's effects: the level's, less what the tests turned off (R.looksForce)
  lookFx(v) {
    const fx = effectsFor(v.looks?.level || 'full');
    if (this.looksForce) Object.assign(fx, this.looksForce);
    if (!this.rich) for (const k of EFFECTS) fx[k] = 0;
    return (this.fx = fx);
  },
  // the shaders' numbers for the looks (after the sky, the weather and the sky's events have set the light)
  applyLooks(v) {
    const T = this.T, U = this.U, L = v.looks || {}, fx = this.lookFx(v);
    U.uLooks.value.set(fx.lamps, fx.water, fx.glow, fx.wet ? 1 : 0);
    U.uLooks2.value.set(fx.mist, fx.night, fx.wet >= 1 ? 1 : 0, fx.grade);
    U.uGroundWet.value = (L.groundWet || 0) * (fx.wet ? 1 : 0) * (v.underwater ? 0 : 1);
    // mist lying in the low ground at dawn, lit by the sky (gold where the sun comes through)
    const mist = (L.mist || 0) * fx.mist * (v.underwater ? 0 : 1);
    U.uMist.value.set(mist, L.mistBase ?? 66, 9, this.skyOpen ?? 1);
    if (mist > 0.001) {   // the sky's light and a little of the sun's, toward grey (mist is pale, not coloured)
      const c = U.uMistCol.value.copy(U.uSkyAmb.value).multiplyScalar(1.5), sc = U.uSunCol.value;
      c.r += sc.r * 0.3; c.g += sc.g * 0.3; c.b += sc.b * 0.3;
      const l = (c.r + c.g + c.b) / 3; c.r += (l - c.r) * 0.5; c.g += (l - c.g) * 0.5; c.b += (l - c.b) * 0.5;
    }
    const su = this.sky.material.uniforms;
    const ev = v.sky?.event;
    su.uPhase.value = fx.night && ev !== 'red' && ev !== 'harvest' ? L.phase || 0 : 0;
    su.uStarRot.value = L.stars || 0;
    su.uAurora.value = (L.aurora || 0) * fx.night * (1 - Math.max(v.wet || 0, (v.cloud || 0) * 0.8));
    this.gradeLooks(v, fx);
  },
  // How open to the sky the camera is (0 deep in a cave or a closed room, 1 outside), eased: weather fog, the
  // low fog banks (render/clouds.js) and valley mist fade out underground instead of filling caves.
  skyOpenAt(v, world) {
    const e = v.eye, L = world && e ? world.light(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z)) : null;
    const want = !L || L.sky == null ? 1 : Math.max(0, Math.min(1, (L.sky - 3) / 8));
    const k = this.skyOpen == null ? 1 : Math.min(1, (v.dt || 0.016) * 2);
    this.skyOpen = (this.skyOpen ?? want) + (want - (this.skyOpen ?? want)) * k;
  },
  // the colour grade (Shaders): blue hour after sunset and before sunrise, stormy grey, and each land's own cast
  gradeLooks(v, fx) {
    const G = this.grading, T = this.T, C = (this.gradeC ||= { blue: new T.Color(0.82, 0.92, 1.18), lift: new T.Color(0.004, 0.01, 0.03), storm: new T.Color(0.94, 0.97, 1.03), cast: new T.Color() });
    G.vignette = 0;
    // light shafts: the bright sky between leaves and clouds casts them too, not only the sun's disc
    G.rayThresh = fx.rays >= 1 ? 5 : fx.rays > 0 ? 9 : 14;
    if (fx.rays) G.rayAmt *= 1 + 0.4 * fx.rays;
    if (!fx.grade || !this.rich) return;
    const e = v.sunDir?.y ?? 1;
    const blue = Math.max(0, 1 - Math.abs(e + 0.07) / 0.09);           // the sun just under the horizon
    if (blue > 0) { G.gain.lerp(C.blue, blue * 0.6); G.lift.lerp(C.lift, blue * 0.6); }
    const storm = Math.max(v.wet || 0, v.fog ? v.fog * 0.5 : 0) * (this.skyOpen ?? 1);
    G.sat *= 1 - 0.18 * storm;
    G.gain.lerp(C.storm, storm * 0.5);
    const land = v.looks?.land, day = Math.min(1, Math.max(0, e * 4 + 0.3));
    const cast = CASTS[land];
    if (cast) G.gain.multiply(C.cast.setRGB(1 + (cast[0] - 1) * day, 1 + (cast[1] - 1) * day, 1 + (cast[2] - 1) * day));
    if (land === 'dry') G.sat *= 1 + 0.06 * day;
  },
};
