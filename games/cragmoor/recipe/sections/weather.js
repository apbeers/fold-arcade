// Recipe section 'weather': how often each kind of weather comes, the wind, the climate (climate.js).
// One section of the world recipe (recipe/sections/index.js gathers them; recipe.js builds the whole format
// from them): its defaults, schema, repair, catalog lines, the world maker's line, the land settings it
// makes, and `existing`: what changing it means for a world already made (recipe/sections/_example.js).

import { BIOME_KEYS } from '../../worldgen.js';
import { GROUP_WORDS, CLIMATE_WORDS } from '../../climate.js';
import { num, weights, isObj, squash, matchKey, numberIn, weighMap } from '../util.js';
import { BIOMES, NUM_RANGE, WEATHER_KEYS, CLIMATES, WEATHER_ALIAS, CLIMATE_ALIAS } from '../parts.js';

export const key = 'weather';
export const order = 90;
export const existing = 'live';      // the host picks the weather from it as the game runs (weather.js)
export const homes = ['frequency', 'wind', 'climate'];
export const defaults = () => ({ frequency: {}, wind: 1, climate: 'normal', biomes: {} });
export function before(r) { if (typeof r.weather === 'string') r.weather = { climate: r.weather }; }
export const schema = () => ({ type: 'object', additionalProperties: false, properties: {
  frequency: weights(WEATHER_KEYS, 3, `kind of weather -> 0 never, 1 as designed, 3 lots: ${WEATHER_KEYS.map((k) => `${k} (${GROUP_WORDS[k]})`).join(', ')}`),
  wind: num(0, 3, 'how windy: 0 calm, 1 as designed, 3 gales'),
  climate: { enum: CLIMATES, description: `the whole world's climate: ${CLIMATES.map((k) => `${k} (${CLIMATE_WORDS[k]})`).join(', ')}` },
  biomes: { type: 'object', additionalProperties: false, description: 'a kind of land -> its own climate (instead of the world\'s)', properties: Object.fromEntries(BIOME_KEYS.filter(Boolean).map((k) => [k, { enum: CLIMATES }])) },
} });
export function repair(out, ctx) {
  const { sec, notes } = ctx;
  const Wt = sec.weather;
  const freq = isObj(Wt.frequency) ? Object.fromEntries(Object.entries(Wt.frequency).map(([k, v]) => [WEATHER_ALIAS[squash(k)] || k, v])) : Wt.frequency;
  out.weather.frequency = weighMap(freq, WEATHER_KEYS, {}, 3, 'weather.frequency', notes);
  const WIND_WORDS = { none: 0, calm: 0, still: 0, light: 0.5, breezy: 0.7, breeze: 0.7, normal: 1, windy: 2, blustery: 2, strong: 2.2, gale: 3, gales: 3, gusty: 2, stormy: 2.5, hurricane: 3 };
  const windWord = typeof Wt.wind === 'string' ? WIND_WORDS[squash(Wt.wind)] : undefined;
  out.weather.wind = numberIn(windWord ?? Wt.wind, 1, NUM_RANGE.wind, 'weather.wind', notes);
  const climateOf = (v, where) => {
    const c = CLIMATES.includes(v) ? v : CLIMATE_ALIAS[squash(v)] || matchKey(String(v ?? ''), CLIMATES);
    if (!c) notes.push(`${where} "${v}" isn't a climate (${CLIMATES.join(', ')}): normal`);
    return c || 'normal';
  };
  if (Wt.climate != null && Wt.climate !== '') out.weather.climate = climateOf(Wt.climate, 'weather.climate');
  if (Wt.biomes != null) {
    if (!isObj(Wt.biomes)) notes.push('weather.biomes should be kinds of land and their climates: left as designed');
    else for (const [k, v] of Object.entries(Wt.biomes)) {
      const key = matchKey(k, BIOMES.map((b) => b.key), Object.fromEntries(BIOMES.map((b) => [b.key, b.name])));
      if (!key) { notes.push(`weather.biomes: "${k}" isn't a kind of land the game has, so it was left out`); continue; }
      const c = climateOf(v, `weather.biomes.${key}`);
      if (c !== 'normal') out.weather.biomes[key] = c;
    }
  }
  for (const k of Object.keys(Wt)) if (!['frequency', 'wind', 'climate', 'biomes'].includes(k)) notes.push(`weather.${k} isn't a weather setting, so it was left out`);

}
export function catalog({ compact, line }) {
  const out = [`## weather: frequency { ${WEATHER_KEYS.join(', ')}: 0 never, 1 normal, 3 lots }, wind 0-3 (0 calm, 3 gales), climate ${CLIMATES.join('|')}, biomes { land: climate }`];
  if (!compact) for (const k of WEATHER_KEYS) line(out, `weather.frequency.${k}`, GROUP_WORDS[k]);
  if (!compact) for (const k of CLIMATES) line(out, `climate ${k}`, CLIMATE_WORDS[k]);
  return out;
}
export function compact(s) { s.properties.weather.properties.biomes = { type: 'object', additionalProperties: { enum: CLIMATES } }; }   // (a land kind's key, as land.biomes)
export const makerLines = () => [`weather: climate ${CLIMATES.join('/')}, wind 0-3, frequency (0-3) of ${WEATHER_KEYS.join(', ')}; biomes { land: climate }`];
// The world maker's router (maker/route.js): words that mean a request is about this section, besides its own.
export const words = 'weather rain rainy storm stormy snow snowy wind windy sunny fog foggy mist misty sandstorm blizzard hail dry wet cold climate drizzle';
// Lines added to the maker's rules when this section is in its prompt.
export const makerHints = () => ['Weather and seasons only when the wish speaks of them ("always winter", "stormy coast", "no seasons").'];
