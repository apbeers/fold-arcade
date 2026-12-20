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

import { S, world, toast, T, EYE, dayLength } from './state.js';
import { SEA } from './defs.js';
import { column } from './gen.js';
import { saved } from './saved.js';
import {
  WEATHER, WEATHER_NAMES, LOOK, SEASON_CHARACTER, kindAllowed, cleanWeather, newWeather, WET, RAINY, climateAt, temperature, pickWeather, formAt, windFor, lastsOf, seasonsOf, seasonAt,
} from './climate.js';
import { prevailing, cellsNear, arriving, styleOf, mixStyle, skiesOf } from './weather/sky.js';
import { cloudsView } from './weather/clouds.js';
import { microWeather, coastMist, windUp } from './weather/micro.js';
import { WX } from './weather/hooks.js';
import { thunder } from './weather/sounds.js';
import { effOpts } from './eco.js';

const c01 = (v) => Math.max(0, Math.min(1, v));
// Saved with the world (saved.js); none yet (a new world) stays none until the host picks one
saved('weather', { fresh: () => null, clean: (v) => cleanWeather(v) });

export const KINDS = WEATHER;
export { cleanWeather, newWeather };
const W = { flash: 0, boltT: 8, systems: [], sysT: 0, shelterT: 0, exposed: 1, roof: 0, roofD: 99, indoors: 0, cellBoltT: 5, bolt: null, thunder: [], rain: null, hereT: 0, here: null, form: 'clear', fromForm: null, mist: 0, lastKind: null, rainbowT: 0, hailT: 8,
  view: { wet: 0, cloud: 0, precip: 0, fog: 0, shimmer: 0, fogCol: [0.8, 0.82, 0.85] } };


// The season now (climate.js seasonAt): null in a world without seasons.
export const seasonNow = () => (S ? seasonAt(S.day, S.time, seasonsOf(S.recipe)) : null);
// The climate at a place: { cls, mod, kind, temp }.
export function climateHere(x, z, y = SEA) {
  const col = column(S.seed, Math.floor(x), Math.floor(z));
  const c = climateAt(col.kind, col.biome, S.recipe?.weather);
  return { ...c, kind: col.kind, temp: temperature(c, seasonNow(), y) + heatwave() };
}
// Some summer days are a heatwave (the recipe's skies.seasonal): six degrees hotter all day (a sum of the seed
// and the day: every phone agrees).
export function heatwave(day = S?.day || 0) {
  if (seasonNow()?.idx !== 1 || !skiesOf(S?.recipe).seasonal) return 0;
  let h = ((S.seed | 0) * 17 + day * 7919 + 101) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296 < 0.3 ? 6 : 0;
}
// Where the host's weather is decided: its player, or an online server's first player (nobody: no change).
function hostSpot() {
  if (T?.dedicated) return (S.others || []).find((f) => !f.dead) || null;
  return S.player;
}

// The world's clock in seconds (the same on every phone: guests get the host's day and time).
export const worldSeconds = () => ((S?.day || 0) + (S?.time || 0)) * dayLength();
// How long before a change of weather its front shows (seconds): the clouds come down the wind toward you.
export const LEAD = 150;
// The weather systems near a spot (weather/sky.js), each with the form it takes there (snow in the cold...).
export function systemsNear(x, z, R = 900) {
  if (!S) return [];
  const rw = S.recipe?.weather, sk = skiesOf(S.recipe);
  const off = (k) => rw?.frequency?.[{ storm: 'storm', rain: 'rain', drizzle: 'rain', snow: 'snow', fog: 'fog', hail: 'hail' }[k]] === 0;
  return cellsNear(S.seed, x, z, worldSeconds(), R, { amount: sk.systems, allow: (k) => !off(k) }).map((c) => {
    const cl = climateHere(c.x, c.z);
    return { ...c, form: formAt(c.kind, cl.temp, cl) };
  });
}
// What comes next where the host is: a system drifting in on the wind, or the climate's own pick.
function pickNext(w, at) {
  const c = climateHere(at.x, at.z, at.y), season = seasonNow(), rw = S.recipe?.weather;
  const coming = arriving(systemsNear(at.x, at.z, 700), at.x, at.z, (w.t || 0) + 60);
  let next = coming ? formAt(coming.kind, c.temp, c) : w.kind;
  const extra = season && skiesOf(S.recipe).seasonal ? SEASON_CHARACTER[season.idx] : null;   // spring storms, winter blizzards
  for (let i = 0; i < 4 && next === w.kind; i++) next = pickWeather(c, season, rw, c.temp, Math.random, extra);
  return next;
}

// Host: what comes next, and how much of it there is (amt eases in and out).
export function tickWeather(dt) {
  const w = S.weather ||= newWeather();
  w.t -= dt;
  const at = hostSpot();
  if (at && !w.next) w.next = pickNext(w, at);
  if (w.t <= 0) {
    if (!at) w.t = 30;
    else {
      const c = climateHere(at.x, at.z, at.y);
      let next = w.next ? formAt(w.next, c.temp, c) : w.kind;
      if (next === w.kind || !kindAllowed(next, S.recipe?.weather)) next = pickNext(w, at);   // (the recipe may have changed since)
      w.next = null;
      setWeather(next, { mod: c.mod });
    }
  }
  const want = w.kind === 'clear' ? 0 : 1;
  w.amt += Math.sign(want - w.amt) * Math.min(Math.abs(want - w.amt), dt / 25);
  if (w.kind === 'clear' && w.amt <= 0) w.from = null;
  w.wind = (w.wind ?? 0) + ((w.windT ?? 0) - (w.wind ?? 0)) * Math.min(1, dt / 20);
  // the wind turns slowly toward the world's prevailing wind (every phone's clouds and systems drift with it)
  const pd = (w.dirT ?? w.dir ?? 0), diff = Math.atan2(Math.sin(pd - (w.dir || 0)), Math.cos(pd - (w.dir || 0)));
  w.dir = (((w.dir || 0) + diff * Math.min(1, dt / 30)) + Math.PI * 2) % (Math.PI * 2);
}
// The front: the weather coming and how near (0 far off .. 1 here), on every phone (a guest's from the host's).
export function frontNow() {
  const w = S?.weather;
  if (!w?.next || w.next === w.kind || !skiesOf(S.recipe).fronts) return null;
  const prog = c01(1 - (w.t || 0) / LEAD);
  return prog > 0 ? { next: w.next, prog, in: Math.max(0, w.t || 0) } : null;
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
  if (seasonNow()?.idx === 2 && skiesOf(S.recipe).seasonal) w.windT = c01(w.windT * 1.35 + 0.08);   // autumn gales
  w.dirT = prevailing(S.seed || 0, worldSeconds()) + (Math.random() - 0.5) * 0.6;
  if (w.dir == null) w.dir = w.dirT;
  if (now) { w.amt = kind === 'clear' ? 0 : 1; w.wind = w.windT; w.dir = w.dirT; w.next = null; if (kind === 'clear') w.from = null; }
}

// How wet it is (0..1: water falling, for crops, fires and fish) and whether it is a storm, for the rest of the game.
export const wetness = () => {
  const w = S.weather; if (!w) return 0;
  const m = W.micro ? W.micro.amt * (WET[W.micro.form] || 0) : 0;      // a jungle's afternoon downpour (weather/micro.js)
  return Math.max(m, (w.amt || 0) * (WET[w.kind === 'clear' ? w.from : w.kind] || 0));
};
export const stormy = () => S.weather?.kind === 'storm' && (S.weather.amt || 0) > 0.5;
// The wind now: [x, z, strength 0..1] (boats, arrows, leaves and grass, rain's slant).
export function windNow() { const w = S?.weather; const s = c01(w?.wind || 0), a = w?.dir || 0; return [Math.cos(a), Math.sin(a), s]; }
// The wind where you stand: windier up on the peaks (weather/micro.js), when the recipe has microclimates.
export function windHere(y = S?.player?.y ?? 0) { const v = windNow(); if (skiesOf(S?.recipe).microclimates) v[2] = c01(v[2] * windUp(y)); return v; }
// The weather where you stand (rain is snow in the cold...), and its name: the debug line and the bots.
export const weatherHere = () => W.form;
export const weatherName = (k = W.form) => WEATHER_NAMES[k] || 'Clear skies';
export const localClimate = () => W.here;

const sm = (a, b, x) => { const t = c01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const FX = { full: 1, light: 0.45, off: 0 };
export const fxLevel = () => FX[effOpts(S.opts)?.weatherFx] ?? 1;   // (battery saver: at most Light, eco.js)

// What's where you are, once a second: the climate, the weather's form here, the morning's mist.
function lookAround() {
  const P = S.player, w = S.weather;
  const c = W.here = climateHere(P.x, P.z, P.y);
  W.form = formAt(w?.kind || 'clear', c.temp, c);
  const micro = skiesOf(S.recipe).microclimates;          // the weather here, not the world's (weather/micro.js)
  W.micro = micro ? microWeather(S.seed, S.day || 0, S.time || 0, c, W.form, w?.amt || 0) : null;
  if (W.micro) W.form = W.micro.form;
  if ((W.sysT -= 1) <= 0) { W.sysT = 2; W.systems = systemsNear(P.x, P.z, 1100); W.ground = climateHere(P.x, P.z); }
  W.fromForm = w?.from ? formAt(w.from, c.temp, c) : null;
  // mist in the low ground on some mornings, thicker where it's damp; none in the wind or the dry lands
  const t = S.time, morning = t > 0.9 ? sm(0.9, 0.98, t) : t < 0.14 ? 1 - sm(0.04, 0.14, t) : 0;
  const low = 1 - sm(SEA + 6, SEA + 26, P.y);
  const humid = { dry: 0.05, cold: 0.5, tropical: 0.8 }[c.cls] ?? 1;
  let h = (S.seed * 31 + S.day * 977) | 0; h = Math.abs((h ^ (h >>> 13)) * 1274126177 | 0) % 1000;
  const freq = Math.min(2, S.recipe?.weather?.frequency?.fog ?? 1);
  W.mist = morning * low * humid * (h < 550 * Math.min(1, freq) ? 1 : 0) * 0.6 * Math.min(1.5, freq) * (1 - (w?.wind || 0));
  if (micro) W.mist = Math.max(W.mist, coastMist(S.seed, S.day || 0, t, c, P.y, SEA) * Math.min(1.5, freq) * (1 - (w?.wind || 0)));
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
  // lightning: in a storm here (near and far round you), and in the storm systems you can see from afar
  if (stormy() && W.form === 'storm' && (W.boltT -= dt) <= 0) {
    W.boltT = 6 + Math.random() * 16;
    const d = 40 + Math.pow(Math.random(), 1.6) * 1500, an = Math.random() * Math.PI * 2;
    bolt(P.x + Math.cos(an) * d, P.z + Math.sin(an) * d, d, 1);
  }
  if ((W.cellBoltT -= dt) <= 0) {
    W.cellBoltT = 2 + Math.random() * 6;
    const st = W.systems.filter((c) => (c.form === 'storm' || c.form === 'hail') && c.env > 0.4 && c.d > 150);
    const c = st[Math.floor(Math.random() * st.length)];
    if (c) { const x = c.x + (Math.random() - 0.5) * c.r, z = c.z + (Math.random() - 0.5) * c.r; bolt(x, z, Math.hypot(x - P.x, z - P.z), 0.35); }
  }
  if (W.bolt && (W.bolt.t -= dt) <= 0) W.bolt = null;
  // what it looks like here, eased over a few seconds (walking out of a desert's sandstorm, a front coming in)
  const shown = W.micro ? W.form : kind === 'clear' && W.fromForm ? W.fromForm : W.form;
  const L = LOOK[shown] || LOOK.clear, a = W.micro ? W.micro.amt : amt;
  const coast = W.here?.cls === 'coast' || W.here?.cls === 'moor';
  const kindFog = (L.fog || 0) * a * (shown === 'fog' ? (coast ? 1.1 : 0.55 + 0.45 * (1 - sm(SEA + 6, SEA + 30, P.y))) : 1);
  const hot = W.here?.cls === 'dry' && W.here.temp > 22 && (shown === 'clear' || shown === 'partly') ? sm(0.7, 0.95, S.daylight) * (1 - a * L.cloud) : 0;
  const tgt = { wet: (L.wet || 0) * a, cloud: (L.cloud || 0) * a, precip: (L.precip || 0) * a, fog: Math.max(kindFog, W.mist), shimmer: hot };
  // a front coming in: the sky darkens and fills before the first drops
  const fr = frontNow();
  if (fr && W.here) {
    const Ln = LOOK[formAt(fr.next, W.here.temp, W.here)] || LOOK.clear, p2 = fr.prog * fr.prog;
    tgt.wet = Math.max(tgt.wet, (Ln.wet || 0) * p2 * 0.6); tgt.cloud = Math.max(tgt.cloud, (Ln.cloud || 0) * fr.prog * 0.8);
  }
  const V = W.view, e = Math.min(1, dt / 3);
  for (const key of Object.keys(tgt)) V[key] += (tgt[key] - V[key]) * e;
  V.form = L.form || V.form || 'rain';
  const fc = hex(kindFog >= W.mist ? (L.fogCol || '#c9ced4') : '#d4d8dc');
  for (let i = 0; i < 3; i++) V.fogCol[i] += (fc[i] - V.fogCol[i]) * e;
  const Lt = world ? world.light(P.x, P.y + 1.6, P.z) : { sky: 15 };
  const open = Lt.sky / 15;
  if ((W.shelterT -= dt) <= 0) { W.shelterT = 0.25; shelterLook(P, Lt); }
  // hail stings a little out in the open (never below a few hearts: it's weather, not a monster)
  if (W.form === 'hail' && amt > 0.6 && S.phase === 'play' && !S.creative && open >= 1 && world.light(P.x, P.y + EYE, P.z).sky >= 15 && P.hp > 4) {
    if ((W.hailT -= dt) <= 0) { W.hailT = 7 + Math.random() * 6; hurt?.(0.5, { monster: false, hail: true }); toast('Hail! Get under a roof', '#dfe8f2'); }
  } else W.hailT = Math.max(W.hailT, 3);
}

// Shelter from what falls: rain and snow come in slanted by the wind, so a wall on the windward side keeps you
// dry and the lee of a house is dry while its windward side is soaked. exposed: what falls reaches you; roof:
// the block overhead (its sound: a roof drums, leaves patter); indoors: walls and a roof round you.
function shelterLook(P, Lt) {
  if (!world) return;
  const [wx, wz, ws] = windNow(), f = W.view.form;
  const slant = f === 'snow' ? 0.35 + ws * 4.5 : f === 'dust' ? 3 + ws * 4 : 0.12 + ws * 1.15;
  const ex = P.x, ey = P.y + EYE, ez = P.z, L = Math.hypot(1, slant);
  const hitW = world.raycast(ex, ey, ez, -wx * slant / L, 1 / L, -wz * slant / L, 22);
  const hitUp = world.raycast(ex, ey, ez, 0, 1, 0, 30);
  W.exposed = hitW ? 0 : 1;
  W.roof = hitUp ? hitUp.id : 0; W.roofD = hitUp ? hitUp.t : 99;
  W.indoors = hitUp && Lt.sky < 9 ? 1 : 0;
  W.sheltered = 1 - W.exposed;
}
// Where you are against the weather (weather/body.js, weather/sounds.js, the bots).
export const exposure = () => ({ exposed: W.exposed, roof: W.roof, roofD: W.roofD, indoors: W.indoors });

// A bolt of lightning at (x, z), d blocks away: a flash (dimmer far off), the bolt itself for the renderer
// (it lights the clouds from inside), and thunder after the time the sound takes to come (343 blocks a second).
function bolt(x, z, d, near) {
  W.flash = Math.max(W.flash, near * (d < 250 ? 1 : Math.max(0.2, 1 - (d - 250) / 1400)));
  W.bolt = { x, z, d, t: 0.22, seed: Math.random() };
  thunder(d, x - S.player.x, z - S.player.z);
}

// The sky for the clouds (weather/clouds.js): the clouds of the weather here (and what lingers as it clears),
// the front's weather and how near it is, the wind, how tall storms tower, and the systems round you.
export function skyNow() {
  const w = S?.weather, amt = w?.amt || 0;
  const form = W.form || 'clear', from = W.fromForm || 'clear';
  const here = mixStyle(styleOf(from), styleOf(form === 'clear' ? from : form), form === 'clear' ? 1 - amt : amt);
  if (form === 'clear') mixStyle(styleOf('clear'), styleOf(from), amt, here);
  const f = frontNow(), c = W.ground || W.here;      // (what the front brings, as it falls on the ground here)
  const next = f ? styleOf(c ? formAt(f.next, c.temp, c) : f.next) : null;
  return { here, next, prog: f ? f.prog : 0, wind: windNow(), tallK: skiesOf(S?.recipe).clouds, systems: W.systems };
}
// For anything that talks about the weather (villagers, the barometer, the almanac): what it's doing where you
// stand, and what's coming (a front within its lead time, or the systems drifting toward you).
export function weatherNow() {
  const c = W.here, w = S?.weather;
  return { kind: W.form, name: weatherName(W.form), temp: c ? Math.round(c.temp) : null, wind: windNow()[2], season: seasonNow()?.name || null, storm: stormy(), amt: w?.amt || 0 };
}
export function forecast() {
  const w = S?.weather, c = W.here, P = S?.player;
  const nextKind = w?.next ? (c ? formAt(w.next, c.temp, c) : w.next) : null;
  const sys = P ? arriving(W.systems || [], P.x, P.z, 1200) : null;
  const next = nextKind ? { kind: nextKind, name: weatherName(nextKind), in: Math.max(0, Math.round(w.t || 0)) } : null;
  const coming = sys ? { kind: sys.cell.form || sys.kind, name: weatherName(sys.cell.form || sys.kind), in: Math.round(sys.in) } : null;
  const front = !!frontNow(), lc = (t) => String(t || '').toLowerCase();
  // in a few words, for anyone who talks about it ("rain on the way")
  const text = front && next ? `${lc(next.name)} on the way` : coming ? `${lc(coming.name)} drifting this way` : next && next.in < 400 ? `${lc(next.name)} later` : 'settled for now';
  return { now: weatherNow(), next, coming, front, text };
}

// What render.js needs: how grey (wet) and cloudy, lightning, what falls and how much, fog and its colour, the
// wind, a rainbow, the heat's shimmer, and how much of it to draw (Options → Weather effects).
export function weatherView() {
  const V = W.view, fx = fxLevel(), w = S.weather;
  const sunUp = c01((S.daylight - 0.35) / 0.4);
  return {
    wet: V.wet, cloud: V.cloud, flash: W.flash * (fx ? 1 : 0.5), precip: V.precip * fx, form: V.form, snow: V.form === 'snow', fog: V.fog, fogCol: V.fogCol,
    wind: windHere(), rainbow: fx ? Math.min(1, W.rainbowT / 30) * sunUp * (1 - V.wet) * (1 - V.fog) : 0, shimmer: fx >= 1 ? V.shimmer : 0, fx,
    gust: w ? 0.8 + 0.2 * Math.sin((S.time * 900) % 6.283) : 1,
    clouds: fx ? cloudsView() : null, bolt: W.bolt, front: frontNow(), sheltered: W.sheltered || 0,
    sea: skiesOf(S.recipe).sea ? c01(windNow()[2] ** 2 * 1.2 + (stormy() ? 0.3 : 0)) : 0, sky: WX.skyFx(),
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
