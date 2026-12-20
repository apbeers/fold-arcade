// Cragmoor weather: microclimates (the recipe's skies.microclimates, on by default): the weather where you stand
// can differ from the world's.
//   - High peaks are windier (windHere: the wind grows from 95 blocks up), and colder (climate.js already).
//   - Jungles (tropical lands) get an afternoon downpour on most days, even under a fair sky.
//   - The coast's dawns are foggy on some mornings (as the low valleys' mist: weather.js lookAround).
//   - Deserts on hot still days raise dust devils (render/skyfx.js draws them: devil in skyFx()).
// Pure sums of the seed, the day, the time and the climate here: every phone agrees.

const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const dayHash = (seed, day, k) => { let h = ((seed | 0) * 31 + day * 977 + k * 7919) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// The local weather here instead of the world's: { form, amt } or null.
export function microWeather(seed, day, time, c, worldForm, worldAmt) {
  if (!c) return null;
  if (c.cls === 'tropical' && (worldForm === 'clear' || worldForm === 'partly') && dayHash(seed, day, 3) < 0.65) {
    const a = sm(0.28, 0.31, time) * (1 - sm(0.38, 0.42, time));      // early afternoon, for an hour or so
    if (a > 0.02) return { form: a > 0.6 ? 'rain' : 'drizzle', amt: Math.max(worldAmt || 0, a) };
  }
  return null;
}
// More mist on the coast some dawns (0..1, added to the low ground's: weather.js lookAround).
export function coastMist(seed, day, time, c, y, SEA) {
  if (!c || c.cls !== 'coast' || dayHash(seed, day, 5) > 0.5) return 0;
  const dawn = time > 0.93 ? sm(0.93, 0.99, time) : time < 0.12 ? 1 - sm(0.04, 0.12, time) : 0;
  return dawn * (1 - sm(SEA + 8, SEA + 30, y)) * 0.75;
}
// How much windier it is up here (1 at the ground, up to 1.8 on the highest peaks).
export const windUp = (y) => 1 + 0.8 * sm(95, 150, y);
// A dust devil's strength in the desert: hot, dry, clear and still (0..1).
export function devilNow(c, form, wind, daylight) {
  if (!c || c.cls !== 'dry' || c.temp < 24 || (form !== 'clear' && form !== 'partly') || wind > 0.45) return 0;
  return sm(0.7, 0.95, daylight);
}
