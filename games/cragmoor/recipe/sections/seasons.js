// Recipe section 'seasons': spring, summer, autumn and winter: on or off, how long, one that never changes.
// One section of the world recipe (recipe/sections/index.js gathers them; recipe.js builds the whole format
// from them): its defaults, schema, repair, catalog lines, the world maker's line, the land settings it
// makes, and `existing`: what changing it means for a world already made (recipe/sections/_example.js).

import { DEFAULT_SEASONS } from '../../climate.js';
import { num, isObj, squash, toBool, matchKey, numberIn, boolOf } from '../util.js';
import { NUM_RANGE, SEASONS, SEASON_ALIAS } from '../parts.js';

export const key = 'seasons';
export const order = 100;
export const existing = 'live';      // seasons.js reads it as days go by
export const homes = ['winterCrops', 'fixed', 'seasonLength'];
export const defaults = () => ({ ...DEFAULT_SEASONS });
// seasons as a word or yes/no: "winter" (always winter), false (none)
export function before(r) {
  if (r.seasons != null && !isObj(r.seasons)) {
    const b = toBool(r.seasons);
    r.seasons = b != null ? { on: b } : typeof r.seasons === 'string' ? { fixed: r.seasons } : r.seasons;
  }
}
export const schema = () => ({ type: 'object', additionalProperties: false, properties: {
  on: { type: 'boolean', description: 'spring, summer, autumn and winter come round (off: no seasons)' },
  length: { type: 'integer', minimum: 1, maximum: 56, description: 'days each season lasts (7: a 28-day year)' },
  fixed: { enum: [null, ...SEASONS], description: 'always this season (null: they change)' },
  start: { enum: SEASONS, description: 'the season a new world begins in' },
  winterCrops: num(0, 1, 'how fast crops grow in winter (0.4 as designed; 0 they wait for spring)'),
} });
export function repair(out, ctx) {
  const { sec, notes, D } = ctx;
  const Se = sec.seasons, DS = D.seasons;
  out.seasons.on = boolOf(Se.on, DS.on, 'seasons.on', notes);
  out.seasons.length = Math.round(numberIn(Se.length ?? Se.seasonLength, DS.length, NUM_RANGE.seasonLength, 'seasons.length', notes));
  const seasonOf = (v, where, dflt) => {
    if (v == null || v === '' || v === false || ['none', 'no', 'off', 'null', 'changing', 'any'].includes(squash(v))) return dflt;
    const words = String(v).toLowerCase().split(/[^a-z]+/);       // "always winter", "endless summer"
    const x = SEASONS.includes(v) ? v : SEASON_ALIAS[squash(v)] || matchKey(String(v), SEASONS) || SEASONS.find((k) => words.includes(k)) || SEASON_ALIAS[words.find((w) => SEASON_ALIAS[w])];
    if (!x) notes.push(`${where} "${v}" isn't a season (${SEASONS.join(', ')}): ${dflt ?? 'none'}`);
    return x || dflt;
  };
  out.seasons.fixed = seasonOf(Se.fixed, 'seasons.fixed', null);
  out.seasons.start = seasonOf(Se.start, 'seasons.start', DS.start);
  out.seasons.winterCrops = numberIn(Se.winterCrops, DS.winterCrops, NUM_RANGE.winterCrops, 'seasons.winterCrops', notes);
  for (const k of Object.keys(Se)) if (!['on', 'length', 'seasonLength', 'fixed', 'start', 'winterCrops'].includes(k)) notes.push(`seasons.${k} isn't a seasons setting, so it was left out`);

}
export const catalog = () => [`## seasons: on true/false, length 1-56 (days each; 7 makes a 28-day year), fixed null|${SEASONS.join('|')} (always that season), start ${SEASONS.join('|')}, winterCrops 0-1 (crop growth in winter)`];
export const makerLines = () => [`seasons: on true/false, length (days each, 7), fixed null or ${SEASONS.join('/')} (always that season), start, winterCrops 0-1`];
// The world maker's router (maker/route.js): words that mean a request is about this section, besides its own.
export const words = 'season spring summer autumn fall winter year endless eternal';
// Lines added to the maker's rules when this section is in its prompt.
export const makerHints = () => ['Weather and seasons only when the wish speaks of them ("always winter", "stormy coast", "no seasons").'];
