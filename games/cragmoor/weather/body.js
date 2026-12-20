// Cragmoor weather: the weather on you (Survival). On by default in Survival, off for Peaceful players unless they
// turn it on (Options → Weather on you, saved per player), never in Creative; a world's recipe can turn it off
// (skies.weatherMatters). Every phone does its own player ('weatherBody').
//
//   - Wet: rain and snow soak you where they reach you (slanted by the wind: a wall upwind keeps you dry),
//     swimming soaks you; you dry by a fire, indoors, or in the sun.
//   - Cold: how cold you feel is the air (the climate, the season, height, night) less the wind and your being
//     wet, plus a fire, lava or a campfire near, a hot spring, being indoors, and hide armor (warm furs).
//     Too cold for long and you start to freeze: frost creeps round the screen, hunger comes faster, then it
//     hurts (never below two hearts: weather isn't a monster).
//   - Heat: the desert's midday sun in the open makes you hungry faster (shade or water helps).
//   - Gusts: a storm's or a blizzard's wind shoves you in the open.
//   - Lightning: out in the open in a thunderstorm your hair can stand on end: get under cover or down low,
//     quickly (a lightning rod near keeps it off: weather/sky events).

import { S, world, toast, EYE, T } from '../state.js';
import { system } from '../sched.js';
import { saved } from '../saved.js';
import { B } from '../defs.js';
import { harmPlayer } from '../player.js';
import { exposure, weatherView, windHere as windNow, localClimate, weatherHere, strikeNear } from '../weather.js';
import { springAt } from '../brews.js';
import { skiesOf, wxRandom } from './sky.js';

// Each player's choice (null: as their mode says; true or false: always or never)
saved('weatherBody', { fresh: () => null, clean: (v) => (typeof v === 'boolean' ? v : null), scope: 'player' });

const c01 = (v) => Math.max(0, Math.min(1, v));
const Bd = { t: 0, heatT: 0, warm: 0, warmT: 0, hurtT: 0, said: {}, zapT: 25, zap: 0, gustT: 3, gx: 0, gz: 0 };
const HEAT = new Set([B.fire, B.lava, B.campfire]);

// Whether the weather affects you now.
export function weatherMatters() {
  if (!S || S.creative || !skiesOf(S.recipe).weatherMatters) return false;
  return S.weatherBody ?? !S.peaceful;
}
// What the HUD and the bots read: wet, cold (0 warm .. 1 freezing), how warm you feel (°), a warm spot near.
export const bodyState = () => ({ wet: S?.player?.wet || 0, chill: S?.player?.chill || 0, felt: Bd.felt ?? null, warm: Bd.warm, on: weatherMatters() });

function say(key, words, col = '#dfe8f2', every = 90) {
  const t = Bd.said[key] || -1e9;
  if (S.playT - t < every) return;
  Bd.said[key] = S.playT; toast(words, col);
}

// Heat near you (fire, lava, a campfire), looked at once a second: degrees of warmth.
function warmthNear(P) {
  let best = 0;
  const x0 = Math.floor(P.x), y0 = Math.floor(P.y), z0 = Math.floor(P.z);
  for (let dy = -1; dy <= 2; dy++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
    const b = world.get(x0 + dx, y0 + dy, z0 + dz);
    if (!HEAT.has(b)) continue;
    const d = Math.hypot(dx, dy, dz);
    best = Math.max(best, (b === B.lava ? 22 : 18) * (1 - d / 6));
  }
  return best;
}

export function tickBody(dt, k) {
  const P = S.player;
  if (S.phase !== 'play' || !world || P.hp <= 0) return;
  S.playT = (S.playT || 0) + dt;
  const on = weatherMatters();
  if (!on) { P.chill = Math.max(0, (P.chill || 0) - dt * 0.05); P.wet = Math.max(0, (P.wet || 0) - dt * 0.02); return; }
  const v = weatherView(), ex = exposure(), c = localClimate();
  if (!c) return;
  const [wx, wz, ws] = windNow();
  const inWater = world.get(P.x, P.y + 0.5, P.z) === B.water;
  const spring = !!springAt(P.x, P.y, P.z);
  if ((Bd.warmT -= dt) <= 0) { Bd.warmT = 1; Bd.warm = warmthNear(P); }
  const open = ex.exposed && !ex.indoors;
  // wet: what falls on you (snow wets slower), swimming; drying by fire, indoors, the sun
  const falling = v.form === 'rain' || v.form === 'sleet' || v.form === 'hail' ? v.precip : v.form === 'snow' ? v.precip * 0.12 : 0;
  let wet = P.wet || 0;
  if (inWater && !spring) wet = 1;
  else if (open && falling > 0.05) wet += falling * 0.035 * dt;
  else wet -= dt * (0.006 + Bd.warm * 0.004 + (ex.indoors ? 0.008 : 0) + (c.temp > 18 && S.daylight > 0.6 && open ? 0.01 : 0));
  P.wet = c01(wet);
  // how warm it feels
  const night = 4 * (1 - c01(S.daylight));
  const armor = (P.armor || []).reduce((n, a) => n + (a ? (a.id >= 168 && a.id < 184 && (a.id - 168) % 4 === 0 ? 2.5 : 1) : 0), 0);   // hide (furs) warms most
  let felt = c.temp - night - ws * 9 * (open ? 1 : 0.2) - P.wet * 9 + (ex.indoors ? 7 : 0) + armor + (spring ? 25 : 0);
  if (Bd.warm > 0) felt = Math.max(felt + Bd.warm, Bd.warm * 0.7);      // right by a fire you warm up, however cold it is
  Bd.felt = felt;
  let chill = P.chill || 0;
  if (felt < 2) chill += Math.min(16, 2 - felt) / 3600 * dt;     // (at -10° felt: about five minutes to freezing)
  else chill -= dt * (felt > 10 ? 0.03 : 0.01) * (1 + Bd.warm / 6);
  P.chill = c01(chill);
  if (P.chill > 0.35 && P.chill < 0.5) say('cold', P.wet > 0.4 ? 'Wet and cold: find a fire or a roof' : 'You\'re getting cold', '#bfe0ff');
  if (P.chill >= 0.8) {
    say('freeze', 'You\'re freezing! Warm up by a fire', '#9fd0ff', 40);
    P.exhaust += dt * 0.08;
    if (P.chill >= 1 && (Bd.hurtT -= dt) <= 0) { Bd.hurtT = 10; if (P.hp > 4) harmPlayer(P, 1, { monster: false, cold: true }, k); }
  }
  if (Bd.warm > 4 && P.chill > 0.3) say('warm', 'The fire warms you', '#ffd59a', 120);
  // the desert sun: hungry faster out in it at midday
  if (c.cls === 'dry' && c.temp > 24 && S.daylight > 0.7 && open && !inWater && world.light(P.x, P.y + EYE, P.z).sky >= 15 && v.wet < 0.3) {
    P.exhaust += dt * 0.03 * c01((c.temp - 24) / 10 + 0.4);
    if ((Bd.heatT += dt) > 20) say('heat', 'The sun beats down: shade or water helps', '#ffd27a', 240);
  } else Bd.heatT = 0;
  // gusts in a storm or a blizzard, out in the open
  if (open && ws > 0.6 && !P.flying && (Bd.gustT -= dt) <= 0) {
    Bd.gustT = 1.5 + wxRandom() * 4;
    const f = (ws - 0.5) * 7 * (0.6 + wxRandom() * 0.6);
    P.vx += wx * f; P.vz += wz * f;
    if (ws > 0.85) say('gust', 'The wind nearly knocks you over', '#e6eef8', 120);
  }
  // lightning: a storm right here, out in the open, and nothing taller near to take it
  const storm = weatherHere() === 'storm' && v.precip > 0.5;
  if (storm && open && world.light(P.x, P.y + EYE, P.z).sky >= 15) {
    if (Bd.zap > 0) {
      if ((Bd.zap -= dt) <= 0) { strikeNear(); harmPlayer(P, 5, { monster: false, lightning: true }, k); toast('Struck by lightning!', '#fff3a0'); Bd.zapT = 60 + wxRandom() * 60; }
    } else if ((Bd.zapT -= dt) <= 0) {
      Bd.zapT = 30 + wxRandom() * 40;
      if (wxRandom() < 0.35 && !lightningRodNear?.(P)) { Bd.zap = 4; toast('Your hair stands on end! Get under cover!', '#fff3a0'); }
    }
  } else { Bd.zap = 0; Bd.zapT = Math.max(Bd.zapT, 10); }
}
// (weather/events.js sets this: a lightning rod within reach keeps lightning off you)
let lightningRodNear = null;
export const setRodCheck = (f) => { lightningRodNear = f; };

// Frost round the screen as you freeze, a wet sheen when soaked (game.js draws it after the burning).
export function drawBody(ctx) {
  const P = S?.player;
  if (!P || !weatherMatters()) return;
  const ch = c01(((P.chill || 0) - 0.4) / 0.6);
  if (ch > 0.01) {
    const g = ctx.createRadialGradient(160, 112, 60, 160, 112, 210);
    g.addColorStop(0, 'rgba(190,225,255,0)'); g.addColorStop(1, `rgba(200,232,255,${0.55 * ch})`);
    ctx.fillStyle = g; ctx.fillRect(-320, -225, 960, 675);
  }
  if (Bd.zap > 0) { ctx.fillStyle = `rgba(255,250,200,${0.08 + 0.06 * Math.sin(S.playT * 30)})`; ctx.fillRect(-320, -225, 960, 675); }
}

system('weatherBody', { phase: 'frame', eco: 'run', order: 105, budget: 0.2, when: () => !T?.dedicated, tick: (dt, k) => tickBody(dt, k) });
