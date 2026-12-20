// Recipe section 'skies': what the weather does beyond how often each kind comes (weather/): how tall storm
// clouds tower, weather systems crossing the map, fronts seen coming, whether weather matters to players in
// Survival, its effects on life, water and the sea, sky events (meteor showers, special moons, eclipses,
// waterspouts), winter fun and microclimates. Read as the game runs (every field is 'live').
// One section of the world recipe (recipe/sections/index.js gathers them; recipe/sections/_example.js).

import { DEFAULT_SKIES } from '../../weather/sky.js';
import { num, isObj, squash, toBool, numberIn, boolOf } from '../util.js';

export const key = 'skies';
export const order = 95;
export const existing = 'live';      // weather/ reads it each time it's needed: a change applies at once
export const homes = ['weatherMatters', 'clouds', 'systems', 'fronts', 'microclimates', 'redMoon'];
export const defaults = () => ({ ...DEFAULT_SKIES });
const NUMS = ['clouds', 'systems', 'events'], BOOLS = Object.keys(DEFAULT_SKIES).filter((k) => typeof DEFAULT_SKIES[k] === 'boolean');
const ABOUT = {
  clouds: 'how tall storm clouds tower: 0 flat decks, 1 as designed, 3 huge thunderheads',
  systems: 'weather systems (storms, rain, snow, fog banks) drifting across the map, seen from afar: 0 none, 1 as designed, 3 lots',
  fronts: 'a storm\'s front is seen rolling in before it arrives',
  weatherMatters: 'weather affects Survival players: cold and wet chill you, desert heat makes you hungry, storms gust you, lightning in the open (Peaceful players only if they turn it on)',
  life: 'rain waters crops and speeds them, dry spells dry farmland again, rain fills barrels in the open (they water soil near), animals shelter under trees, villagers go home in storms, bugs come and go with the weather',
  water: 'lakes freeze right over (walkable) in deep winter',
  sea: 'bigger waves and rocking boats in storms, sailing faster downwind',
  events: 'sky events: meteor showers with star fragments, harvest moons, eclipses, waterspouts, golden calm after storms: 0 none, 1 as designed, 3 often',
  redMoon: 'a rare red moon brings more monsters (Survival players only)',
  winter: 'winter fun: snowballs, snowmen, sledding, skating on ice',
  microclimates: 'windy snowy peaks, cold misty valleys, foggy coast dawns, desert dust devils, jungle afternoon downpours',
  seasonal: 'each season has its own character: spring thunderstorms, summer heatwaves, autumn gales, winter blizzards',
};
export const schema = () => ({ type: 'object', additionalProperties: false, description: 'what the weather does', properties: Object.fromEntries(Object.keys(DEFAULT_SKIES).map((k) => [k, NUMS.includes(k) ? num(0, 3, ABOUT[k]) : { type: 'boolean', description: ABOUT[k] }])) });
// "skies": "wild" / "gentle", or true/false (weather matters or not)
export function before(r) {
  if (r.skies == null || isObj(r.skies)) return;
  const b = toBool(r.skies), w = squash(r.skies);
  r.skies = b != null ? { weatherMatters: b } : /wild|epic|dramatic|endless|extreme/.test(w) ? { clouds: 2, systems: 2.5, events: 2 } : /gentle|calm|mild|soft|peace/.test(w) ? { clouds: 0.5, systems: 0.4, weatherMatters: false } : {};
}
export function repair(out, ctx) {
  const { sec, notes, D } = ctx;
  const E = sec.skies;
  for (const k of NUMS) out.skies[k] = numberIn(E[k], D.skies[k], [0, 3], `skies.${k}`, notes);
  for (const k of BOOLS) out.skies[k] = boolOf(E[k], D.skies[k], `skies.${k}`, notes);
  for (const k of Object.keys(E)) if (!(k in DEFAULT_SKIES)) notes.push(`skies.${k} isn't a skies setting, so it was left out`);
}
export function catalog({ compact, line }) {
  const out = [`## skies: clouds 0-3, systems 0-3, events 0-3, ${BOOLS.join('/')} true/false`];
  if (!compact) for (const k of Object.keys(DEFAULT_SKIES)) line(out, `skies.${k}`, ABOUT[k]);
  return out;
}
export const makerLines = () => ['skies: clouds 0-3 (storm towers), systems 0-3 (storms crossing the map), events 0-3 (meteors, moons, eclipses), weatherMatters true/false (cold, wet, heat hurt in Survival), winter, life, water, sea, seasonal, microclimates true/false'];
// The world maker's router (maker/route.js): words that mean a request is about this section, besides its own.
export const words = 'sky skies cloud cloudy meteor star stars moon eclipse aurora thunder lightning heat';
