// Cragmoor: The sound of the world. Music that follows the mood (title, day, night, caves; made by the kit's
// k.music), wind that rises with height and the weather's wind, water nearby, birds by day, crickets and owls at night, drips in
// caves, and animals calling now and then.

import { S, world, EYE } from './state.js';
import { B, SEA } from './defs.js';
import { MOBS } from './mobs.js';
import { snd } from './sounds.js';

const A = { t: 0, wind: null, water: null, env: null, birdT: 4, nightT: 3, dripT: 5, callT: 6, started: false };

// What's around the player, looked at twice a second.
function survey() {
  const P = S.player, ex = P.x, ey = P.y + EYE, ez = P.z;
  const L = world.light(ex, ey, ez);
  let water = 0;
  for (let i = 0; i < 24; i++) {
    const x = Math.floor(ex + (Math.random() - 0.5) * 14), z = Math.floor(ez + (Math.random() - 0.5) * 14);
    const y = Math.floor(ey - 2 + Math.random() * 4);
    if (world.get(x, y, z) === B.water) water++;
  }
  const sky = L.sky / 15;
  return { sky, under: sky < 0.25 && ey < SEA + 2, high: Math.max(0, Math.min(1, (ey - SEA - 8) / 60)), water: water / 24, night: S.daylight < 0.3 };
}

// Other features' moods, asked first: fn() -> a mood (a name or a k.music mood object) or null (dungeons/: a boss fight)
export const moodHooks = [];
export function moodNow() {
  if (S.phase !== 'play') return 'title';
  for (const f of moodHooks) { const m = f(); if (m) return m; }
  const e = A.env;
  if (e?.under) return 'cave';
  return S.daylight < 0.3 ? 'night' : 'day';
}

export function updateAmbient(dt, k) {
  if (!A.started) { A.started = true; k.music.play({ mood: moodNow() }); }
  A.t -= dt;
  if (A.t <= 0) {
    A.t = 0.5;
    if (S.phase === 'play' && world) A.env = survey();
    k.music.set({ mood: moodNow() });
  }
  if (S.phase !== 'play' || !A.env) { A.wind?.set({ vol: 0 }); A.water?.set({ vol: 0 }); return; }
  const e = A.env, P = S.player;
  const under = world.get(P.x, P.y + EYE, P.z) === B.water;

  // wind: louder up high and in the open; water: louder near lots of it, muffled when under it
  A.wind ||= k.sound.loop({ noise: true, filter: 380, vol: 0 });
  A.water ||= k.sound.loop({ noise: true, filter: 900, vol: 0 });
  const gust = 0.7 + 0.3 * Math.sin(k.time * 0.31) * Math.sin(k.time * 0.17 + 1);
  // and with the weather's wind (weather.js: calm 0 to a gale 1), which also quietens the birds
  const blow = Math.max(0, Math.min(1, S.weather?.wind || 0));
  A.wind.set({ vol: e.sky * (0.006 + e.high * 0.03 + blow * blow * 0.05) * gust, filter: 260 + e.high * 500 + blow * 600 + gust * 120 });
  A.water.set({ vol: under ? 0.03 : e.water * 0.022, filter: under ? 300 : 1100 });

  // now and then: birds by day, crickets and owls at night, drips and rumbles in caves
  if (!e.under && !e.night && e.sky > 0.5 && blow < 0.7 && (S.weather?.amt || 0) * (S.weather?.kind === 'clear' || S.weather?.kind === 'partly' ? 0 : 1) < 0.5 && (A.birdT -= dt) <= 0) { A.birdT = 3 + Math.random() * 9; snd.bird(k); }
  if (!e.under && e.night && (A.nightT -= dt) <= 0) { A.nightT = 0.8 + Math.random() * 3; if (Math.random() < 0.06) snd.owl(k); else snd.cricket(k); }
  if (e.under && (A.dripT -= dt) <= 0) { A.dripT = 2 + Math.random() * 7; if (Math.random() < 0.08) snd.rumble(k); else snd.drip(k); }

  // an animal close by calls out
  if ((A.callT -= dt) <= 0) {
    A.callT = 4 + Math.random() * 8;
    const near = S.mobs.filter((m) => !MOBS[m.type].boat && !m.type.startsWith('friend') && Math.hypot(m.x - P.x, m.z - P.z) < 16);
    const m = near[Math.floor(Math.random() * near.length)];
    if (m) snd.call(k, m.type, Math.hypot(m.x - P.x, m.y - P.y, m.z - P.z));
  }
}

// Leaving the world (title, switching worlds): quiet the loops.
export function hushAmbient() { A.wind?.set({ vol: 0 }); A.water?.set({ vol: 0 }); A.env = null; }
