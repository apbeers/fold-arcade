// Cragmoor: Weather. Clear spells, rain and snow come and go, each from light to heavy: a drizzle up to a dark
// thunderstorm, a few flakes up to a snowstorm. The host's world decides (guests get it with the creatures); every
// phone draws its own rain, flakes, lightning and thunder. Where it's frozen (tundra, high up) all of it is snow;
// where it's hot, all rain. Snow settles as it falls and melts in the sun (settle.js).
//
// S.weather: { kind, t (seconds left), amt (0..1, easing in and out), hard (0..1, how heavy), lay, cold (0..1, how
// much snow has settled on ordinary and on frozen land) }. kind: clear, rain, storm (rain heavy enough for lightning;
// older versions in a shared world know it too) or snow.

import { S, world, toast } from './state.js';
import { climateAt } from './settle.js';

const W = { flash: 0, boltT: 8, thunder: [], rain: null, wind: null, falls: 'rain', biomeT: 0 };
export const FROZEN = 0.42;                 // what always lies on frozen land
const FILL = 140;                           // seconds of the heaviest snow from bare ground to as deep as it gets
const between = (a, b) => a + Math.random() * (b - a);

export function newWeather() { return { kind: 'clear', t: 300 + Math.random() * 500, amt: 0, hard: 0.5, lay: 0, cold: FROZEN }; }
// what's saved, or came from the host, made whole (a host on an older version sends no strength)
export function readWeather(d) {
  if (!d || typeof d.kind !== 'string') return newWeather();
  const n = (v, or) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : or);
  return { kind: d.kind, t: +d.t || 300, amt: n(d.amt, 0), hard: n(d.hard, d.kind === 'storm' ? 0.9 : 0.5), lay: n(d.lay, 0), cold: n(d.cold, FROZEN) };
}
export const wireWeather = (w) => { const r = (v) => Math.round(v * 100) / 100; return [w.kind, r(w.amt), r(w.hard), r(w.lay), r(w.cold)]; };
export const weatherFromWire = ([kind, amt, hard, lay, cold]) => ({ ...readWeather({ kind, amt, hard, lay, cold }), t: 999 });

// Host: what comes next, how much of it there is, and the snow that has settled.
export function tickWeather(dt) {
  const w = S.weather ||= newWeather();
  w.t -= dt;
  if (w.t <= 0) {
    const r = Math.random();
    setWeather(w.kind !== 'clear' ? 'clear' : r < 0.5 ? 'rain' : r < 0.72 ? 'storm' : 'snow');
  }
  const want = w.kind === 'clear' ? 0 : 1;
  w.amt += Math.sign(want - w.amt) * Math.min(Math.abs(want - w.amt), dt / 25);
  settle(w, dt, S.daylight ?? 1);
}

// Snow settles while it falls, and melts in the sun (not at night, hardly under cloud); rain washes it away. On
// frozen land everything that falls settles, and only the extra goes again.
export function settle(w, dt, daylight) {
  const falling = w.kind === 'clear' ? 0 : w.amt * w.hard, sun = daylight * (1 - w.amt);
  if (w.kind === 'snow') w.lay = Math.min(1, w.lay + dt * falling / FILL);
  else w.lay = Math.max(0, w.lay - dt * (sun / 170 + falling / 60));
  w.cold = falling > 0 ? Math.min(1, w.cold + dt * falling / FILL) : Math.max(FROZEN, w.cold - dt * sun / 500);
}

export function setWeather(kind, { now = false, hard = null } = {}) {
  const w = S.weather ||= newWeather();
  // (a clear sky keeps the strength it had: the last of the rain eases off as what it was)
  if (kind !== 'clear') w.hard = hard ?? (kind === 'storm' ? between(0.75, 1) : kind === 'snow' ? between(0.15, 1) : between(0.15, 0.65));
  w.kind = kind;
  w.t = kind === 'clear' ? between(400, 1000) : between(120, 320);
  if (now) w.amt = kind === 'clear' ? 0 : 1;
}

// How much it rains (0..1) and whether it is a storm, for the rest of the game.
export const wetness = () => (S.weather?.kind === 'snow' ? 0 : S.weather?.amt || 0);
export const stormy = () => S.weather?.kind === 'storm' && (S.weather.amt || 0) > 0.5;

// Every phone, every frame: lightning and thunder, the sound of rain and wind, snow or rain where you are.
export function updateWeatherFx(dt, k) {
  const P = S.player, w = S.weather || newWeather(), hard = w.hard ?? 0.5;
  if ((W.biomeT -= dt) <= 0) {
    W.biomeT = 1;
    const c = climateAt(S.seed, P.x, P.y, P.z);
    W.falls = c > 0.75 || (w.kind === 'snow' && c > 0.25) ? 'snow' : 'rain';
  }
  W.flash = Math.max(0, W.flash - dt * 3.5);
  if (stormy() && W.falls === 'rain' && (W.boltT -= dt) <= 0) {
    // the heavier, the more often; now and then two in a row
    W.boltT = Math.random() < 0.25 ? 0.35 : between(4, 26 - 14 * hard);
    W.flash = 1;
    const far = Math.random();                       // thunder follows, later and softer when far away
    W.thunder.push({ t: 0.3 + far * 2.2, vol: 0.16 - far * 0.09 });
  }
  W.thunder = W.thunder.filter((th) => {
    if ((th.t -= dt) > 0) return true;
    k.sound.tone({ freq: 70, to: 30, dur: 1.8, type: 'sawtooth', vol: th.vol * 0.5 });
    k.sound.noise({ dur: 1.2, vol: th.vol });
    k.sound.tone({ freq: 45, to: 28, dur: 2.4, type: 'sine', vol: th.vol, delay: 0.15 });
    return false;
  });
  // the rain itself: a patter to a roar, quieter and duller indoors; snow falls quietly, but a snowstorm howls
  W.rain ||= k.sound.loop({ noise: true, filter: 2200, vol: 0 });
  W.wind ||= k.sound.loop({ noise: true, filter: 420, vol: 0 });
  const L = world ? world.light(P.x, P.y + 1.6, P.z) : { sky: 15 };
  const open = L.sky / 15, on = S.phase === 'play' ? w.amt : 0, blow = Math.max(0, hard - 0.45) / 0.55;
  W.rain.set({ vol: W.falls === 'rain' ? on * (0.3 + 0.95 * hard) * (0.01 + 0.024 * open) : 0, filter: 700 + (1500 + 1200 * hard) * open });
  W.wind.set({ vol: on * blow * (0.025 + 0.055 * open) * (W.falls === 'snow' ? 1 : 0.5) * (0.75 + 0.25 * Math.sin(k.time * 0.7) * Math.sin(k.time * 0.31)), filter: 260 + 260 * open });
}

// What render.js needs: how overcast, how dark (heavy weather only), lightning, how much falls and what, settled snow.
export function weatherView() {
  const w = S.weather || newWeather(), hard = w.hard ?? 0.5, heavy = Math.max(0, hard - 0.55) / 0.45;
  return {
    wet: w.amt * (0.5 + 0.5 * Math.min(1, hard * 1.25)), dark: w.amt * heavy * (W.falls === 'snow' ? 0.35 : 1),
    flash: W.flash, precip: w.amt * hard, snow: W.falls === 'snow', lay: w.lay || 0, cold: w.cold ?? FROZEN,
  };
}

// Creative's Weather option: light to heavy of each, at once.
export const CHOICES = [
  ['Clear', 'clear', 0.5], ['Light rain', 'rain', 0.2], ['Rain', 'rain', 0.55], ['Thunderstorm', 'storm', 1],
  ['Light snow', 'snow', 0.2], ['Snow', 'snow', 0.55], ['Snowstorm', 'snow', 1],
];
const choice = () => {
  const w = S.weather;
  if (!w || w.kind === 'clear') return 0;
  let best = 0;
  CHOICES.forEach(([, kind, hard], i) => { if (kind === w.kind && (!best || Math.abs(hard - w.hard) < Math.abs(CHOICES[best][2] - w.hard))) best = i; });
  return best;
};
export const weatherName = () => CHOICES[choice()][0];
export function cycleWeather(d) {
  const [name, kind, hard] = CHOICES[(choice() + d + CHOICES.length) % CHOICES.length];
  setWeather(kind, { now: true, hard });
  W.biomeT = 0;
  toast(name === 'Clear' ? 'Clear skies' : name);
}
