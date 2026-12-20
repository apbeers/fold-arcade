// Cragmoor weather: sky events and what lightning does to the ground (the recipe's skies.events, .redMoon).
//   - Some nights bring a meteor shower (stars streak over, and now and then one lands near a player: a Star
//     Fragment glowing on the ground, which a forge melts into skyiron), a harvest moon (autumn: big and gold,
//     crops grow faster through the night: weather/life.js growRate) or, rarely, a red moon (more monsters:
//     never while every player is Peaceful). Some days the moon slides over the sun: an eclipse.
//   - The calm after a storm: a golden light for a while.
//   - Lightning that strikes sand fuses it into Storm Glass; a Lightning Rod takes every strike within 16 blocks
//     (nothing near it burns, and nobody near it is struck: weather/body.js).
// Which night brings what is a sum of the seed and the day, so every phone and the online server agree with
// nothing sent and nothing saved.

import { S, world, T, toast } from '../state.js';
import { system } from '../sched.js';
import { B, I } from '../defs.js';
import { skiesOf, wxRandom } from './sky.js';
import { seasonNow, stormy, localClimate, weatherHere, wetness, windNow, heatwave } from '../weather.js';
import { devilNow } from './micro.js';
import { skySign } from './forecast.js';
import { dropLoose } from '../farm.js';
import { everyonePeaceful, setMonsterBoost } from '../mobs.js';
import { countItem } from '../inventory.js';
import { setRodCheck } from './body.js';
import { feat } from '../goals.js';

const hash = (a, b, c) => {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const seedNum = () => { const s = S?.seed; if (typeof s === 'number') return s; let h = 7; for (const ch of String(s ?? '')) h = Math.imul(h, 31) + ch.charCodeAt(0) | 0; return h; };

// What the night after day `day` brings: 'meteors' | 'harvest' | 'red' | null, and the day's: 'eclipse' | null.
export function eventsOf(day) {
  const sk = skiesOf(S?.recipe), k = sk.events;
  if (!k) return { night: null, day: null };
  const r = hash(seedNum(), day, 11), e = hash(seedNum(), day, 23);
  const autumn = seasonNow()?.idx === 2;
  let night = null;
  if (r < 0.1 * k) night = 'meteors';
  else if (autumn && r < 0.1 * k + 0.22 * k) night = 'harvest';
  else if (sk.redMoon && day > 2 && r > 1 - 0.015 * k) night = 'red';
  return { night, day: day > 0 && e < 0.025 * k ? 'eclipse' : null };
}
// What's on right now (S.time 0 is six in the morning; nights run from evening to dawn).
export function skyEvent() {
  if (!S) return null;
  const t = S.time || 0, day = S.day || 0;
  if (t >= 0.47) return eventsOf(day).night;
  if (t < 0.02) return eventsOf(day - 1).night;
  return t > 0.2 && t < 0.3 ? eventsOf(day).day : null;
}
export const redMoon = () => skyEvent() === 'red' && !everyonePeaceful(S, !!T?.dedicated);
// How dark an eclipse makes the day (0..1): it grows, holds a moment, and passes.
export function eclipseNow() {
  if (skyEvent() !== 'eclipse') return 0;
  const x = ((S.time || 0) - 0.2) / 0.1;
  return Math.max(0, Math.min(1, 1 - Math.abs(x - 0.5) * 2.4)) ** 0.7;
}

// The calm after a storm: E.calm counts down from when a storm clears (weatherView: golden light).
const E = { calm: 0, was: null, fallT: 20, falls: [], seen: {} };
export const calmNow = () => (skiesOf(S?.recipe).events ? Math.min(1, E.calm / 30) : 0);

// ---------------------------------------------------------------- lightning on the ground (fire.js lightningStrike)
// A Lightning Rod within 16 blocks of (x, z), near the ground there: [x, y, z] or null.
export function rodNear(x, y, z, r = 16) {
  if (!world) return null;
  x = Math.floor(x); z = Math.floor(z);
  for (let dz = -r; dz <= r; dz += 1) for (let dx = -r; dx <= r; dx += 1) {
    const s = world.surface(x + dx, z + dz);
    if (s <= 0) continue;
    for (let yy = s; yy <= s + 2; yy++) if (world.get(x + dx, yy, z + dz) === B.lightningrod) return [x + dx, yy, z + dz];
  }
  return null;
}
setRodCheck((P) => !!rodNear(P.x, P.y, P.z));

// Where lightning that came down at (x, top, z) really strikes, and what it does there: a rod near takes it;
// sand fuses into storm glass. Returns { x, y, z, rod } (y: the block above the one struck).
export function strikeAt(x, top, z) {
  const rod = rodNear(x, top, z);
  if (rod) return { x: rod[0], y: rod[1] + 1, z: rod[2], rod: true };
  if (world.get(x, top, z) === B.sand || world.get(x, top, z) === B.redsand) {
    let n = 0;
    for (let dy = 0; dy >= -2; dy--) for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if ((dy < 0 && (dx || dz)) || n >= 4) continue;
      const id = world.get(x + dx, top + dy, z + dz);
      if ((id === B.sand || id === B.redsand) && wxRandom() < (dx || dz ? 0.5 : 1)) { world.set(x + dx, top + dy, z + dz, B.stormglass, 0); n++; }
    }
    if (n) toast('Lightning struck the sand!', '#cfe4ff');
  }
  return { x, y: top + 1, z, rod: false };
}

// ---------------------------------------------------------------- meteors: stars that land
// The renderer reads E.falls (a star coming down: where, and how far through its fall).
export const fallsNow = () => E.falls;
function starFalls(dt) {
  E.falls = E.falls.filter((f) => (f.t += dt) < 1.6);
  if (T?.guest || (E.fallT -= dt) > 0) return;
  E.fallT = 35 + wxRandom() * 50;
  const at = T?.dedicated ? (S.others || []).filter((f) => !f.dead) : [S.player, ...(T?.active ? (S.others || []).filter((f) => !f.dead) : [])];
  const p = at[Math.floor(wxRandom() * at.length)];
  if (!p || p.y < 40) return;
  const a = wxRandom() * Math.PI * 2, r = 14 + wxRandom() * 26;
  const x = Math.floor(p.x + Math.cos(a) * r), z = Math.floor(p.z + Math.sin(a) * r);
  const y = world.surface(x, z);
  if (y <= 0 || world.get(x, y, z) === B.water) return;
  E.falls.push({ x: x + 0.5, y: y + 1, z: z + 0.5, t: 0 });
  dropLoose(I.starfragment, x + 0.5, y + 1.1, z + 0.5, 1, { keep: true });
  if (Math.hypot(x - S.player.x, z - S.player.z) < 64) toast('A falling star landed nearby!', '#ffe8a0');
}

const N = { t: 0, ev: null, day: null, sign: 0, signT: 0 };
const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// What the renderer draws of all this (weather.js weatherView sky): the event (meteors, a moon's colour), the
// eclipse's darkness, the golden calm, stars landing, the sunset's sign, the morning's dew or frost (glint,
// frost), a dust devil (devil) and a waterspout (spout) somewhere near.
export function skyFx() {
  const sk = skiesOf(S?.recipe), t = S?.time || 0, c = localClimate();
  const dawn = t > 0.96 ? sm(0.96, 0.995, t) : t < 0.1 ? 1 - sm(0.03, 0.1, t) : 0;
  const glint = dawn * (1 - Math.min(1, wetness() * 2)) * (1 - windNow()[2]) * (c && c.cls !== 'dry' ? 1 : 0);
  return {
    event: skyEvent(), eclipse: eclipseNow(), calm: calmNow(), falls: E.falls, sign: N.sign,
    glint, frost: c ? c.temp <= 2 : false,
    devil: sk.microclimates ? devilNow(c, weatherHere(), windNow()[2], S?.daylight || 0) : 0,
    spout: sk.events && stormy() ? 1 : 0,
  };
}
export function tickEvents(dt) {
  if (!S || S.phase !== 'play' || !world) return;
  // the calm after a storm
  const storm = stormy();
  if (E.was && !storm && (S.weather?.amt || 0) < 0.5) E.calm = 90;
  E.was = storm;
  if (E.calm > 0) E.calm = Math.max(0, E.calm - dt);
  if ((N.signT -= dt) <= 0) { N.signT = 2; N.sign = skySign(); }
  if (N.day !== S.day) { if (N.day != null && heatwave() > 0) toast('A heatwave today: keep cool!', '#ffb060'); N.day = S.day; }
  const ev = skyEvent();
  if (ev !== N.ev) {
    N.ev = ev;
    if (ev === 'meteors') toast('A meteor shower tonight! Watch for falling stars.', '#ffe8a0');
    else if (ev === 'harvest') toast('A harvest moon: crops grow fast tonight.', '#ffc860');
    else if (ev === 'red' && redMoon()) toast('A red moon rises. Monsters are restless...', '#ff7a6a');
    else if (ev === 'eclipse') toast('The moon is passing over the sun!', '#c8d0ff');
    if (ev) (S.stats.skyEvents ||= {})[ev] = (S.stats.skyEvents[ev] || 0) + 1;
  }
  setMonsterBoost(ev === 'red' ? 2 : 1);
  if (ev === 'meteors' && S.daylight < 0.3) starFalls(dt);
  else E.falls = E.falls.filter((f) => (f.t += dt) < 1.6);
}
system('skyEvents', { phase: 'frame', eco: 'run', order: 214, budget: 0.05, tick: (dt) => tickEvents(dt) });

feat('stargazer', () => Object.keys(S.stats.skyEvents || {}).length > 0);
feat('starcatcher', () => countItem(S.player.inv, I.starfragment) > 0);
feat('stormglass', () => countItem(S.player.inv, B.stormglass) > 0);
export const eventsDebug = { E, hash };
