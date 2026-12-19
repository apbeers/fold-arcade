// Cragmoor: Weather. Clear spells, rain (snow in the cold and up high) and thunderstorms come and go.
// The host's world decides the weather (guests get it with the creatures); every phone draws its own
// rain, lightning and thunder. Rain darkens the sky and the light (render.js reads `wet` and `flash`),
// waters crops (they grow faster) and brings the fish closer to the surface.

import { S, world, toast } from './state.js';
import { SEA } from './defs.js';
import { column, BIOMES } from './gen.js';
import { saved } from './saved.js';

// Saved with the world (saved.js); none yet (a new world) stays none until the host picks one
saved('weather', { fresh: () => null, clean: (v) => (v && typeof v.kind === 'string' ? { kind: v.kind, t: +v.t || 300, amt: +v.amt || 0 } : newWeather()) });

export const KINDS = ['clear', 'rain', 'storm'];
const W = { flash: 0, boltT: 8, thunder: [], rain: null, snowAt: false, biomeT: 0 };

export function newWeather() { return { kind: 'clear', t: 300 + Math.random() * 500, amt: 0 }; }

// Host: what comes next, and how much of it there is (amt eases in and out).
export function tickWeather(dt) {
  const w = S.weather ||= newWeather();
  w.t -= dt;
  if (w.t <= 0) setWeather(w.kind === 'clear' ? (Math.random() < 0.25 ? 'storm' : 'rain') : 'clear');
  const want = w.kind === 'clear' ? 0 : 1;
  w.amt += Math.sign(want - w.amt) * Math.min(Math.abs(want - w.amt), dt / 25);
}

// Lightning striking the ground near you (fire.js, which strikes now and then in a storm): a flash and a crack.
export function strikeNear() { W.flash = 1; W.thunder.push({ t: 0.15, vol: 0.16 }); }

export function setWeather(kind, { now = false } = {}) {
  const w = S.weather ||= newWeather();
  w.kind = kind;
  w.t = kind === 'clear' ? 400 + Math.random() * 600 : 120 + Math.random() * 200;
  if (now) w.amt = kind === 'clear' ? 0 : 1;
}

// How wet it is (0..1) and whether it is a storm, for the rest of the game.
export const wetness = () => S.weather?.amt || 0;
export const stormy = () => S.weather?.kind === 'storm' && (S.weather.amt || 0) > 0.5;

// Every phone, every frame: lightning and thunder, the sound of rain, snow or rain where you are.
export function updateWeatherFx(dt, k) {
  const P = S.player, amt = wetness();
  if ((W.biomeT -= dt) <= 0) {
    W.biomeT = 1;
    const b = BIOMES[column(S.seed, Math.floor(P.x), Math.floor(P.z)).biome];
    W.snowAt = b === 'Tundra' || P.y > SEA + 48;
  }
  W.flash = Math.max(0, W.flash - dt * 3.5);
  if (stormy() && (W.boltT -= dt) <= 0) {
    W.boltT = 6 + Math.random() * 16;
    W.flash = 1;
    const far = Math.random();                       // thunder follows, later and softer when far away
    W.thunder.push({ t: 0.3 + far * 2.2, vol: 0.14 - far * 0.08 });
  }
  W.thunder = W.thunder.filter((th) => {
    if ((th.t -= dt) > 0) return true;
    k.sound.tone({ freq: 70, to: 30, dur: 1.8, type: 'sawtooth', vol: th.vol * 0.5 });
    k.sound.noise({ dur: 1.2, vol: th.vol });
    k.sound.tone({ freq: 45, to: 28, dur: 2.4, type: 'sine', vol: th.vol, delay: 0.15 });
    return false;
  });
  // the rain itself: a hiss, quieter and duller indoors; snow falls quietly
  W.rain ||= k.sound.loop({ noise: true, filter: 2200, vol: 0 });
  const L = world ? world.light(P.x, P.y + 1.6, P.z) : { sky: 15 };
  const open = L.sky / 15;
  W.rain.set({ vol: S.phase === 'play' && !W.snowAt ? amt * (0.012 + 0.028 * open) : 0, filter: 700 + 2200 * open });
}

// What render.js needs: overcast amount, lightning, rain or snow.
export function weatherView() {
  const amt = wetness();
  return { wet: amt * (S.weather?.kind === 'storm' ? 1 : 0.75), flash: W.flash, precip: amt, snow: W.snowAt };
}

// Creative's Weather option, and the bots.
export function cycleWeather(d) {
  const i = KINDS.indexOf(S.weather?.kind || 'clear');
  setWeather(KINDS[(i + d + KINDS.length) % KINDS.length], { now: true });
  toast(S.weather.kind === 'clear' ? 'Clear skies' : S.weather.kind === 'rain' ? 'Rain' : 'Thunderstorm');
}
