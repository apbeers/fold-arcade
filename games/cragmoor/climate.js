// Cragmoor: climates, weather kinds and seasons, as plain data and sums (pure: no game state, so it loads
// anywhere: the game, the world worker, Node bots, recipe.js for the schema).
//
//   WEATHER, WEATHER_NAMES, LOOK  every kind of weather: what it looks like at full strength, how windy it is
//   WEATHER_GROUPS                the kinds a world recipe weighs (recipe.js weather.frequency)
//   climateAt(kind, fam, rw)      a land's climate (each land2.js kind has a class: deserts are dry, jungles
//                                 tropical, glaciers cold...), changed by the recipe's weather.climate or its
//                                 own line in weather.biomes
//   temperature(c, season, y)     how warm it is there (below 0: snow instead of rain, ponds freeze)
//   weatherMix(c, season, rw)     how likely each kind of weather is there, in that season, by the recipe
//   pickWeather(...)              the next weather (the host's, weather.js)
//   formAt(kind, temp, c)         what a kind of weather is where you stand (rain is snow in the cold...)
//   seasonsOf(recipe), seasonAt(day, time, cfg)   the year: spring, summer, autumn, winter
//   leafLook, snowCover, cropSeason               what a season does to leaves, ground and crops

import { K } from './land2.js';
import { BIOME_KEYS } from './worldgen.js';
import { SEA } from './defs.js';
import BASE from './recipes/base.js';

// ---------------------------------------------------------------- weather
// The order Creative's Weather option goes through (clear, rain and storm first, as they always were).
export const WEATHER = ['clear', 'rain', 'storm', 'partly', 'overcast', 'drizzle', 'fog', 'flurries', 'snow', 'blizzard', 'hail', 'sleet', 'sandstorm'];
export const WEATHER_NAMES = {
  clear: 'Clear skies', partly: 'Partly cloudy', overcast: 'Overcast', fog: 'Fog', drizzle: 'Drizzle', rain: 'Rain', storm: 'Thunderstorm',
  flurries: 'Snow flurries', snow: 'Snow', blizzard: 'Blizzard', hail: 'Hail', sleet: 'Sleet', sandstorm: 'Sandstorm',
};
// At full strength: wet (how grey and dim the sky and light), cloud (how much of the sky is cloud), precip
// (how much falls) and form (rain, snow, sleet, hail, dust), fog (how close the air closes in) and its colour,
// and the wind it brings [least, most] (0 calm, 1 a gale).
export const LOOK = {
  clear:     { wet: 0, cloud: 0, precip: 0, wind: [0.08, 0.32] },
  partly:    { wet: 0.05, cloud: 0.45, precip: 0, wind: [0.15, 0.45] },
  overcast:  { wet: 0.45, cloud: 1, precip: 0, wind: [0.2, 0.5] },
  fog:       { wet: 0.3, cloud: 0.8, precip: 0, fog: 0.85, fogCol: '#c9ced4', wind: [0, 0.08] },
  drizzle:   { wet: 0.55, cloud: 1, precip: 0.35, form: 'rain', wind: [0.15, 0.4] },
  rain:      { wet: 0.75, cloud: 1, precip: 1, form: 'rain', wind: [0.25, 0.6] },
  storm:     { wet: 1, cloud: 1, precip: 1, form: 'rain', wind: [0.6, 0.95] },
  flurries:  { wet: 0.4, cloud: 0.9, precip: 0.3, form: 'snow', wind: [0.15, 0.4] },
  snow:      { wet: 0.6, cloud: 1, precip: 0.85, form: 'snow', fog: 0.25, fogCol: '#e6ebf2', wind: [0.2, 0.5] },
  blizzard:  { wet: 0.8, cloud: 1, precip: 1, form: 'snow', fog: 0.9, fogCol: '#dfe5ee', wind: [0.85, 1] },
  hail:      { wet: 0.8, cloud: 1, precip: 0.75, form: 'hail', wind: [0.45, 0.8] },
  sleet:     { wet: 0.65, cloud: 1, precip: 0.8, form: 'sleet', wind: [0.35, 0.6] },
  sandstorm: { wet: 0.12, cloud: 0.3, precip: 1, form: 'dust', fog: 0.9, fogCol: '#c9a26a', wind: [0.8, 1] },
};
// How much water falls (crops grow faster, fires go out, fish bite), 0..1.
export const WET = { drizzle: 0.4, rain: 1, storm: 1, sleet: 0.7, hail: 0.6 };
export const RAINY = new Set(['drizzle', 'rain', 'storm']);     // a rainbow may follow when the sun comes out
// The kinds a recipe weighs, by group (weather.frequency: 0 never, 1 as designed, 3 lots).
export const WEATHER_GROUPS = {
  clear: ['clear', 'partly'], cloudy: ['overcast'], rain: ['drizzle', 'rain'], storm: ['storm'], snow: ['flurries', 'snow'],
  blizzard: ['blizzard'], hail: ['hail', 'sleet'], fog: ['fog'], sandstorm: ['sandstorm'],
};
export const GROUP_WORDS = {
  clear: 'sunny and partly cloudy days', cloudy: 'grey overcast days', rain: 'drizzle and rain', storm: 'thunderstorms with lightning', snow: 'snow and flurries (where it is cold)',
  blizzard: 'blizzards (cold lands)', hail: 'hail and sleet', fog: 'fog: morning mist and sea fog', sandstorm: 'sandstorms (deserts and badlands)',
};
const GROUP_OF = Object.fromEntries(Object.entries(WEATHER_GROUPS).flatMap(([g, ks]) => ks.map((k) => [k, g])));
// Whether the recipe's weather still lets a kind come (a frequency of 0 for its group turns it off).
export const kindAllowed = (kind, rw) => rw?.frequency?.[GROUP_OF[kind]] !== 0;
// How long each lasts, in seconds [least, most].
const LASTS = { clear: [300, 800], partly: [240, 600], overcast: [180, 420], fog: [120, 300], sandstorm: [90, 220], blizzard: [120, 300], storm: [100, 260] };
export const lastsOf = (kind, r = Math.random) => { const [a, b] = LASTS[kind] || [120, 320]; return a + r() * (b - a); };

// ---------------------------------------------------------------- climates
// A climate modifier a recipe sets for the whole world (weather.climate) or one kind of land (weather.biomes).
export const CLIMATES = ['normal', 'dry', 'wet', 'cold', 'stormy', 'calm'];
export const CLIMATE_WORDS = { normal: 'by the land (deserts dry, jungles wet, glaciers cold)', dry: 'little rain, more sun', wet: 'rain and drizzle often', cold: 'colder: snow instead of rain, ponds freeze', stormy: 'more storms, blizzards, hail, sandstorms and wind', calm: 'gentle: few storms, little wind' };
// Each class: its mean warmth, how far the seasons swing it, whether it has seasons you can see, and its
// mix of weather (weights by kind; rain falls as snow where it's cold: formAt).
const CLASS = {
  temperate: { temp: 9, swing: 13, seasons: true, mix: { clear: 30, partly: 22, overcast: 12, fog: 6, drizzle: 8, rain: 12, storm: 5, hail: 2 } },
  boreal:    { temp: 3, swing: 12, seasons: true, mix: { clear: 26, partly: 20, overcast: 14, fog: 8, drizzle: 8, rain: 12, storm: 3, hail: 1 } },
  cold:      { temp: -9, swing: 6, seasons: true, mix: { clear: 22, partly: 18, overcast: 14, fog: 4, flurries: 12, snow: 16, blizzard: 12 } },
  highland:  { temp: 5, swing: 10, seasons: true, mix: { clear: 28, partly: 20, overcast: 12, fog: 10, drizzle: 6, rain: 10, storm: 6, hail: 3 } },
  dry:       { temp: 26, swing: 7, seasons: false, mix: { clear: 55, partly: 18, overcast: 4, drizzle: 2, rain: 2, storm: 2, sandstorm: 14 } },
  tropical:  { temp: 26, swing: 2, seasons: false, mix: { clear: 18, partly: 20, overcast: 8, fog: 6, drizzle: 8, rain: 20, storm: 16, hail: 1 } },
  coast:     { temp: 11, swing: 8, seasons: true, mix: { clear: 26, partly: 20, overcast: 12, fog: 16, drizzle: 8, rain: 10, storm: 6, hail: 1 } },
  moor:      { temp: 8, swing: 10, seasons: true, mix: { clear: 20, partly: 20, overcast: 16, fog: 16, drizzle: 12, rain: 10, storm: 4, hail: 2 } },
};
export const CLIMATE_CLASSES = Object.keys(CLASS);
// land2.js kinds -> class (land 1 goes by family below)
const KIND_CLASS = [];
const put = (cls, ...ks) => { for (const k of ks) KIND_CLASS[k] = cls; };
put('temperate', K.MEADOW, K.FOREST, K.LAKE, K.BIRCH, K.GLOAM, K.CHERRY, K.FLOWERS, K.RIVER, K.SWAMP, K.CRATER);
put('boreal', K.TAIGA);
put('cold', K.TUNDRA, K.SNOWY, K.SPIKES, K.GLACIER);
put('highland', K.HIGH);
put('dry', K.DESERT, K.BADLANDS, K.DUNES, K.SALT, K.SAVANNA, K.OASIS, K.VOLCANO);
put('tropical', K.JUNGLE, K.MANGROVE, K.REEF);
put('coast', K.SHORE, K.STONY, K.SEA, K.DEEP, K.BASALT);
put('moor', K.MOOR);
const FAM_CLASS = ['temperate', 'temperate', 'dry', 'cold', 'highland', 'coast', 'temperate'];   // land 1's families (gen.js BIOMES)

// The climate of a land: { cls, mod } (mod: the recipe's word for it, 'normal' when none).
export function climateAt(kind, fam, rw) {
  const cls = (kind != null && KIND_CLASS[kind]) || FAM_CLASS[fam] || 'temperate';
  const key = kind != null ? BIOME_KEYS[kind] : null;
  const mod = (key && rw?.biomes?.[key]) || rw?.climate || 'normal';
  return { cls, mod: CLIMATES.includes(mod) ? mod : 'normal' };
}
const MOD_TEMP = { cold: -24, dry: 3 };      // a cold world freezes even in summer
// How warm it is (a rough "degrees"): the class's warmth, the season's swing, the recipe's word, height.
export function temperature(c, season, y = SEA) {
  const d = CLASS[c?.cls] || CLASS.temperate;
  const swing = season && d.seasons !== false ? Math.cos(2 * Math.PI * (season.yp - 1.25) / 4) * d.swing : 0;
  return d.temp + swing + (MOD_TEMP[c?.mod] || 0) - Math.max(0, y - (SEA + 16)) * 0.35;
}
export const seasonal = (c) => CLASS[c?.cls]?.seasons !== false;

// What a kind of weather is where it's this warm: rain falls as snow in the cold, as sleet near freezing;
// snow is rain where it's warm; sandstorms blow only over dry lands (elsewhere: a windy sky).
export function formAt(kind, temp, c) {
  if (kind === 'sandstorm') return c?.cls === 'dry' ? kind : 'partly';
  if (temp <= 0) return { drizzle: 'flurries', rain: 'snow', storm: 'blizzard', sleet: 'snow', hail: 'flurries' }[kind] || kind;
  if (temp <= 2.5) return { rain: 'sleet', blizzard: 'snow' }[kind] || kind;
  return { flurries: 'drizzle', snow: 'rain', blizzard: 'storm', sleet: 'rain' }[kind] || kind;
}

const SEASON_MIX = [
  { drizzle: 1.3, rain: 1.3, hail: 1.2 },                                  // spring
  { clear: 1.25, storm: 1.6, hail: 1.5, fog: 0.5 },                        // summer
  { fog: 1.6, rain: 1.3, drizzle: 1.2, overcast: 1.2 },                    // autumn
  { storm: 0.3, hail: 0.3, overcast: 1.4, snow: 1.4, flurries: 1.3 },      // winter
];
const PRECIP = ['drizzle', 'rain', 'storm', 'flurries', 'snow', 'blizzard', 'sleet', 'hail'];
const MOD_MIX = {
  dry: { ...Object.fromEntries(PRECIP.map((k) => [k, 0.25])), clear: 1.6, fog: 0.4 },
  wet: { ...Object.fromEntries(PRECIP.map((k) => [k, 2.2])), overcast: 1.5, clear: 0.6, fog: 1.4 },
  cold: { flurries: 1.4, snow: 1.4, blizzard: 1.6 },
  stormy: { storm: 3, blizzard: 3, hail: 3, sandstorm: 3, clear: 0.6 },
  calm: { storm: 0.15, blizzard: 0.15, hail: 0.15, sandstorm: 0.15, clear: 1.3 },
};
// Each season's character (the recipe's skies.seasonal, weather/sky.js): spring thunderstorms, winter blizzards
// (summer's heatwaves and autumn's gales are in weather.js: heat and wind).
export const SEASON_CHARACTER = [{ storm: 1.7, hail: 1.3 }, {}, { rain: 1.15 }, { blizzard: 1.9, snow: 1.2 }];
// The chance of each kind (weights), for a climate in a season (null: no seasons), by the recipe's weather
// (extra: more multipliers, by kind).
export function weatherMix(c, season, rw, extra = null) {
  const d = CLASS[c?.cls] || CLASS.temperate;
  const out = {};
  for (const [k, w0] of Object.entries(d.mix)) {
    let w = w0;
    if (season && d.seasons !== false) w *= SEASON_MIX[season.idx]?.[k] ?? 1;
    w *= MOD_MIX[c?.mod]?.[k] ?? 1;
    if (extra?.[k]) w *= extra[k];
    const f = rw?.frequency?.[GROUP_OF[k]];
    if (f != null) w *= f;
    if (w > 0) out[k] = w;
  }
  return out;
}
// The next weather: drawn from the mix, then in the form it takes here (rain as snow in the cold...).
// Nothing at all in the mix (every kind turned off): clear skies.
export function pickWeather(c, season, rw, temp, r = Math.random, extra = null) {
  const mix = weatherMix(c, season, rw, extra);
  let total = 0;
  for (const w of Object.values(mix)) total += w;
  if (!(total > 0)) return 'clear';
  let x = r() * total, kind = 'clear';
  for (const [k, w] of Object.entries(mix)) { if ((x -= w) <= 0) { kind = k; break; } }
  const f = formAt(kind, temp, c);
  // a recipe that turned a kind off doesn't get it back by the weather changing form (snow off: no rain-as-snow)
  const g = GROUP_OF[f];
  return g && rw?.frequency?.[g] === 0 ? (temp <= 0 ? 'overcast' : 'clear') : f;
}
// How windy (0..1) a kind of weather blows, by the recipe's wind (0 calm .. 3 wild) and climate.
export function windFor(kind, rw, mod, r = Math.random) {
  const [a, b] = LOOK[kind]?.wind || [0.1, 0.3];
  const scale = (rw?.wind ?? 1) * (mod === 'stormy' ? 1.4 : mod === 'calm' ? 0.4 : 1);
  return Math.max(0, Math.min(1, (a + r() * (b - a)) * scale));
}
// The wind as [x, z, strength] (direction: radians, saved with the weather).
export const windVec = (w) => { const s = Math.max(0, Math.min(1, w?.wind || 0)), a = w?.dir || 0; return [Math.cos(a), Math.sin(a), s]; };

// ---------------------------------------------------------------- seasons
export const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
export const SEASON_NAMES = ['Spring', 'Summer', 'Autumn', 'Winter'];
export const DEFAULT_SEASONS = Object.freeze({ ...BASE.seasons });   // (the base game's: recipes/base.js)
// A recipe's seasons, with defaults (a world without a recipe has the default year: 7 days a season).
export function seasonsOf(recipe) {
  const s = recipe?.seasons || {};
  return {
    on: s.on !== false,
    length: Number.isFinite(s.length) && s.length >= 1 ? s.length : DEFAULT_SEASONS.length,
    fixed: SEASONS.includes(s.fixed) ? s.fixed : null,
    start: SEASONS.includes(s.start) ? s.start : 'spring',
    winterCrops: Number.isFinite(s.winterCrops) ? Math.max(0, Math.min(1, s.winterCrops)) : DEFAULT_SEASONS.winterCrops,
  };
}
// The season on a day (and time of day, 0..1): { idx, name, t (0..1 through it), yp (0..4 through the year,
// spring at 0) }, or null when the world has no seasons.
export function seasonAt(day, time, cfg) {
  if (!cfg?.on) return null;
  if (cfg.fixed) { const idx = SEASONS.indexOf(cfg.fixed); return { idx, name: SEASON_NAMES[idx], t: 0.5, yp: idx + 0.5, fixed: true }; }
  const len = cfg.length || 7;
  const yp = ((((SEASONS.indexOf(cfg.start) * len + (day || 0) + (time || 0)) / len) % 4) + 4) % 4;
  const idx = Math.floor(yp) % 4;
  return { idx, name: SEASON_NAMES[idx], t: yp - Math.floor(yp), yp };
}
const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// Broadleaf trees through the year (where the climate has seasons): fresh (spring's light green), autumn (red,
// orange and gold), bare (leaves gone, twigs left), each 0..1. Pines and the evergreens never change.
export function leafLook(season, c) {
  if (!season || !seasonal(c) || c?.cls === 'cold') return { fresh: 0, autumn: 0, bare: 0 };
  const y = season.yp;
  // (the warmest is early summer, the coldest early winter: temperature; the leaves come back at winter's end)
  const autumn = y >= 2 && y < 3.85 ? sm(2.0, 2.45, y) : 0;
  const bare = y >= 3.85 ? 1 - sm(3.85, 4.0, y) : y >= 2.6 ? sm(2.6, 3.0, y) : 0;
  const fresh = y >= 3.85 ? sm(3.85, 4.0, y) : y < 1.25 ? 1 - sm(0.9, 1.25, y) : 0;
  return { fresh, autumn, bare };
}
// How white the ground goes with snow (grass, leaves' tops), by how cold it is.
export const snowCover = (temp) => (temp <= -1 ? 1 : temp <= 0 ? 0.75 : temp <= 2 ? 0.3 * (2 - temp) / 2 : 0);
// How fast crops grow (1 as designed): fastest in summer, slowest in winter (the recipe's winterCrops; 0 only
// if the recipe says so). Lands without seasons (deserts, jungles) grow as in spring all year.
export function cropSeason(season, c, cfg) {
  if (!season) return 1;
  if (!seasonal(c)) return 1.1;
  return [1.1, 1.4, 0.85, cfg?.winterCrops ?? DEFAULT_SEASONS.winterCrops][season.idx];
}
// Words for a season changing (the toast), original lines.
export const SEASON_TOASTS = [
  'Spring: the snow melts and the first flowers open',
  'Summer: long warm days, and crops grow their fastest',
  'Autumn: the leaves turn red and gold',
  'Winter: frost on the ponds, snow on the hills',
];

// ---------------------------------------------------------------- the weather's saved shape (weather.js, together.js)
const c01w = (v) => Math.max(0, Math.min(1, v));
export function cleanWeather(v) {
  if (!v || typeof v !== 'object' || typeof v.kind !== 'string') return newWeather();
  return {
    kind: WEATHER.includes(v.kind) ? v.kind : 'clear', t: +v.t || 300, amt: c01w(+v.amt || 0), from: WEATHER.includes(v.from) ? v.from : null,
    wind: c01w(+v.wind || 0), windT: c01w(+(v.windT ?? v.wind) || 0), dir: Number.isFinite(+v.dir) ? +v.dir : 0,
    // (newer: the weather coming next, and the direction the wind is turning to; older saves have neither)
    next: WEATHER.includes(v.next) ? v.next : null, dirT: Number.isFinite(v.dirT) ? v.dirT : (Number.isFinite(+v.dir) ? +v.dir : 0),
  };
}
export function newWeather() { return { kind: 'clear', t: 300 + Math.random() * 500, amt: 0, from: null, wind: 0.2, windT: 0.2, dir: Math.random() * Math.PI * 2, next: null, dirT: null }; }
