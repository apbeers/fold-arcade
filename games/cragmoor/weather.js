// Cragmoor: Weather. Sunny, partly cloudy and overcast days, morning mist and sea fog, drizzle, rain and
// thunderstorms, snow flurries, snow and blizzards, hail and sleet, sandstorms over the dry lands, and wind from
// calm to a gale. Each land has its climate (climate.js: deserts are dry, jungles get downpours, glaciers
// blizzards) and the season changes the mix; the world's recipe can make any of it more or less common
// (recipe.js weather: frequency, wind, climate, a land's own climate).
//
// The host's world decides the weather by the climate where the players are (an online server's: around a
// player), and guests get it with the creatures (together.js `we`). Every phone draws its own: what the
// weather is where you stand (rain falls as snow in the cold, a sandstorm only blows over dry land), rain,
// snow, hail and dust, lightning and thunder, the rain's hiss, fog, a rainbow after rain when the sun comes
// out, and the heat's shimmer in deserts (render.js reads weatherView). Rain waters crops and brings the fish
// closer to the surface; hail stings a little under open sky (never below a few hearts).

import { S, world, toast, T, EYE } from './state.js';
import { SEA } from './defs.js';
import { column } from './gen.js';
import { saved } from './saved.js';
import {
  WEATHER, WEATHER_NAMES, LOOK, cleanWeather, newWeather, WET, RAINY, climateAt, temperature, pickWeather, formAt, windFor, lastsOf, seasonsOf, seasonAt,
} from './climate.js';

const c01 = (v) => Math.max(0, Math.min(1, v));
// Saved with the world (saved.js); none yet (a new world) stays none until the host picks one
saved('weather', { fresh: () => null, clean: (v) => cleanWeather(v) });

export const KINDS = WEATHER;
export { cleanWeather, newWeather };
const W = { flash: 0, boltT: 8, thunder: [], rain: null, hereT: 0, here: null, form: 'clear', fromForm: null, mist: 0, lastKind: null, rainbowT: 0, hailT: 8,
  view: { wet: 0, cloud: 0, precip: 0, fog: 0, shimmer: 0, fogCol: [0.8, 0.82, 0.85] } };


// The season now (climate.js seasonAt): null in a world without seasons.
export const seasonNow = () => (S ? seasonAt(S.day, S.time, seasonsOf(S.recipe)) : null);
// The climate at a place: { cls, mod, kind, temp }.
export function climateHere(x, z, y = SEA) {
  const col = column(S.seed, Math.floor(x), Math.floor(z));
  const c = climateAt(col.kind, col.biome, S.recipe?.weather);
  return { ...c, kind: col.kind, temp: temperature(c, seasonNow(), y) };
}
// Where the host's weather is decided: its player, or an online server's first player (nobody: no change).
function hostSpot() {
  if (T?.dedicated) return (S.others || []).find((f) => !f.dead) || null;
  return S.player;
}

// Host: what comes next, and how much of it there is (amt eases in and out).
export function tickWeather(dt) {
  const w = S.weather ||= newWeather();
  w.t -= dt;
  if (w.t <= 0) {
    const at = hostSpot();
    if (!at) w.t = 30;
    else {
      const c = climateHere(at.x, at.z, at.y), season = seasonNow(), rw = S.recipe?.weather;
      let next = w.kind;
      for (let i = 0; i < 4 && next === w.kind; i++) next = pickWeather(c, season, rw, c.temp);
      setWeather(next, { mod: c.mod });
    }
  }
  const want = w.kind === 'clear' ? 0 : 1;
  w.amt += Math.sign(want - w.amt) * Math.min(Math.abs(want - w.amt), dt / 25);
  if (w.kind === 'clear' && w.amt <= 0) w.from = null;
  w.wind = (w.wind ?? 0) + ((w.windT ?? 0) - (w.wind ?? 0)) * Math.min(1, dt / 20);
  w.dir = ((w.dir || 0) + dt * 0.004) % (Math.PI * 2);           // the wind backs round slowly
}

// Lightning striking the ground near you (fire.js, which strikes now and then in a storm): a flash and a crack.
export function strikeNear() { W.flash = 1; W.thunder.push({ t: 0.15, vol: 0.16 }); }

export function setWeather(kind, { now = false, mod = null } = {}) {
  const w = S.weather ||= newWeather();
  if (!WEATHER.includes(kind)) kind = 'clear';
  if (kind !== w.kind && w.kind !== 'clear' && w.amt > 0) w.from = w.kind;     // what lingers while it clears
  w.kind = kind;
  w.t = lastsOf(kind);
  w.windT = windFor(kind, S.recipe?.weather, mod ?? S.recipe?.weather?.climate);
  if (Math.random() < 0.3 || w.dir == null) w.dir = Math.random() * Math.PI * 2;
  if (now) { w.amt = kind === 'clear' ? 0 : 1; w.wind = w.windT; if (kind === 'clear') w.from = null; }
}

// How wet it is (0..1: water falling, for crops, fires and fish) and whether it is a storm, for the rest of the game.
export const wetness = () => { const w = S.weather; if (!w) return 0; return (w.amt || 0) * (WET[w.kind === 'clear' ? w.from : w.kind] || 0); };
export const stormy = () => S.weather?.kind === 'storm' && (S.weather.amt || 0) > 0.5;
// The wind now: [x, z, strength 0..1] (boats, arrows, leaves and grass, rain's slant).
export function windNow() { const w = S?.weather; const s = c01(w?.wind || 0), a = w?.dir || 0; return [Math.cos(a), Math.sin(a), s]; }
// The weather where you stand (rain is snow in the cold...), and its name: the debug line and the bots.
export const weatherHere = () => W.form;
export const weatherName = (k = W.form) => WEATHER_NAMES[k] || 'Clear skies';
export const localClimate = () => W.here;

const sm = (a, b, x) => { const t = c01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const FX = { full: 1, light: 0.45, off: 0 };
export const fxLevel = () => FX[S.opts?.weatherFx] ?? 1;

// What's where you are, once a second: the climate, the weather's form here, the morning's mist.
function lookAround() {
  const P = S.player, w = S.weather;
  const c = W.here = climateHere(P.x, P.z, P.y);
  W.form = formAt(w?.kind || 'clear', c.temp, c);
  W.fromForm = w?.from ? formAt(w.from, c.temp, c) : null;
  // mist in the low ground on some mornings, thicker where it's damp; none in the wind or the dry lands
  const t = S.time, morning = t > 0.9 ? sm(0.9, 0.98, t) : t < 0.14 ? 1 - sm(0.04, 0.14, t) : 0;
  const low = 1 - sm(SEA + 6, SEA + 26, P.y);
  const humid = { dry: 0.05, cold: 0.5, tropical: 0.8 }[c.cls] ?? 1;
  let h = (S.seed * 31 + S.day * 977) | 0; h = Math.abs((h ^ (h >>> 13)) * 1274126177 | 0) % 1000;
  const freq = Math.min(2, S.recipe?.weather?.frequency?.fog ?? 1);
  W.mist = morning * low * humid * (h < 550 * Math.min(1, freq) ? 1 : 0) * 0.6 * Math.min(1.5, freq) * (1 - (w?.wind || 0));
}

// Every phone, every frame: lightning and thunder, the sound of rain, the look of the weather where you are.
// hurt(dmg, source): a hit on your player, through player.js harmPlayer (game.js passes it; no import here).
export function updateWeatherFx(dt, k, hurt = null) {
  const P = S.player, w = S.weather, amt = w?.amt || 0;
  if ((W.hereT -= dt) <= 0 || !W.here) { W.hereT = 1; lookAround(); }
  // a rainbow when the sun comes out after rain
  const kind = w?.kind || 'clear';
  if (W.lastKind && W.lastKind !== kind && RAINY.has(W.lastKind) && (kind === 'clear' || kind === 'partly')) W.rainbowT = 110;
  W.lastKind = kind;
  W.rainbowT = Math.max(0, W.rainbowT - dt);
  W.flash = Math.max(0, W.flash - dt * 3.5);
  if (stormy() && W.form === 'storm' && (W.boltT -= dt) <= 0) {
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
  // what it looks like here, eased over a few seconds (walking out of a desert's sandstorm, a front coming in)
  const shown = kind === 'clear' && W.fromForm ? W.fromForm : W.form;
  const L = LOOK[shown] || LOOK.clear, a = amt;
  const coast = W.here?.cls === 'coast' || W.here?.cls === 'moor';
  const kindFog = (L.fog || 0) * a * (shown === 'fog' ? (coast ? 1.1 : 0.55 + 0.45 * (1 - sm(SEA + 6, SEA + 30, P.y))) : 1);
  const hot = W.here?.cls === 'dry' && W.here.temp > 22 && (shown === 'clear' || shown === 'partly') ? sm(0.7, 0.95, S.daylight) * (1 - a * L.cloud) : 0;
  const tgt = { wet: (L.wet || 0) * a, cloud: (L.cloud || 0) * a, precip: (L.precip || 0) * a, fog: Math.max(kindFog, W.mist), shimmer: hot };
  const V = W.view, e = Math.min(1, dt / 3);
  for (const key of Object.keys(tgt)) V[key] += (tgt[key] - V[key]) * e;
  V.form = L.form || V.form || 'rain';
  const fc = hex(kindFog >= W.mist ? (L.fogCol || '#c9ced4') : '#d4d8dc');
  for (let i = 0; i < 3; i++) V.fogCol[i] += (fc[i] - V.fogCol[i]) * e;
  // the rain itself: a hiss, quieter and duller indoors; snow falls quietly; hail rattles
  W.rain ||= k.sound.loop({ noise: true, filter: 2200, vol: 0 });
  const Lt = world ? world.light(P.x, P.y + 1.6, P.z) : { sky: 15 };
  const open = Lt.sky / 15;
  const wetFall = V.form === 'rain' || V.form === 'sleet' || V.form === 'hail' ? V.precip : 0;
  W.rain.set({ vol: S.phase === 'play' ? wetFall * (0.012 + 0.028 * open) : 0, filter: (V.form === 'hail' ? 1400 : 700) + 2200 * open });
  // hail stings a little out in the open (never below a few hearts: it's weather, not a monster)
  if (W.form === 'hail' && amt > 0.6 && S.phase === 'play' && !S.creative && open >= 1 && world.light(P.x, P.y + EYE, P.z).sky >= 15 && P.hp > 4) {
    if ((W.hailT -= dt) <= 0) { W.hailT = 7 + Math.random() * 6; hurt?.(0.5, { monster: false, hail: true }); toast('Hail! Get under a roof', '#dfe8f2'); }
  } else W.hailT = Math.max(W.hailT, 3);
}

// What render.js needs: how grey (wet) and cloudy, lightning, what falls and how much, fog and its colour, the
// wind, a rainbow, the heat's shimmer, and how much of it to draw (Options → Weather effects).
export function weatherView() {
  const V = W.view, fx = fxLevel(), w = S.weather;
  const sunUp = c01((S.daylight - 0.35) / 0.4);
  return {
    wet: V.wet, cloud: V.cloud, flash: W.flash * (fx ? 1 : 0.5), precip: V.precip * fx, form: V.form, snow: V.form === 'snow', fog: V.fog, fogCol: V.fogCol,
    wind: windNow(), rainbow: fx ? Math.min(1, W.rainbowT / 30) * sunUp * (1 - V.wet) * (1 - V.fog) : 0, shimmer: fx >= 1 ? V.shimmer : 0, fx,
    gust: w ? 0.8 + 0.2 * Math.sin((S.time * 900) % 6.283) : 1,
  };
}
// The bots and screenshots: a rainbow now, or the look snapped to the weather (no easing).
export function showRainbow(t = 110) { W.rainbowT = t; }
export function settleWeatherView() {
  lookAround();
  const w = S.weather, shown = w?.kind === 'clear' && W.fromForm ? W.fromForm : W.form, L = LOOK[shown] || LOOK.clear, a = w?.amt || 0;
  Object.assign(W.view, { wet: (L.wet || 0) * a, cloud: (L.cloud || 0) * a, precip: (L.precip || 0) * a, fog: Math.max((L.fog || 0) * a, W.mist), form: L.form || 'rain' });
  if (L.fogCol) W.view.fogCol = hex(L.fogCol);
}

// Creative's Weather option, and the bots.
export function cycleWeather(d) {
  const i = Math.max(0, WEATHER.indexOf(S.weather?.kind || 'clear'));
  setWeather(WEATHER[(i + d + WEATHER.length) % WEATHER.length], { now: true });
  toast(WEATHER_NAMES[S.weather.kind]);
}
