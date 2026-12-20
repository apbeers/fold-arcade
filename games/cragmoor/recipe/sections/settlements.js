// Recipe section 'settlements': the eras' villages, towns and cities (land 4 and later).
// One section of the world recipe (recipe/sections/index.js gathers them; recipe.js builds the whole format
// from them): its defaults, schema, repair, catalog lines, the world maker's line, the land settings it
// makes, and `existing`: what changing it means for a world already made (recipe/sections/_example.js).

import { DEFAULT_GEN, RANGE4 } from '../../worldgen.js';
import { ERAS, ERA_KEYS } from '../../eras/index.js';
import { num, weights, isObj, squash, toNum, toBool, matchKey, numberIn, sizeWord } from '../util.js';
import { SETTLE_NUMS, CREWS, ERA_ALIAS } from '../parts.js';

export const key = 'settlements';
export const order = 40;
export const existing = 'locked';   // planned from the seed with the land
export const lockedWhy = 'Towns and cities are planned across the whole world from the seed: changed, they would move in land already made.';
export const homes = ['eras', 'era', ...Object.keys(RANGE4), 'crews', 'pirates'];
export const defaults = () => ({ eras: {}, ...Object.fromEntries(Object.keys(RANGE4).map((k) => [k, DEFAULT_GEN[k]])), crews: 'friendly' });
export const schema = () => ({ type: 'object', additionalProperties: false, description: 'villages, towns and cities of the eras (new worlds)', properties: {
  eras: weights(ERA_KEYS, 3, `era -> weight: which eras the settlements are built in (none: frontier, the classic villages): ${ERAS.map((e) => `${e.key} (${e.about})`).join('; ')}`),
  towns: num(...RANGE4.towns, 'walled market towns'), cities: num(...RANGE4.cities, 'great cities with districts, a centre, shops and walls'), citySize: num(...RANGE4.citySize, 'how big towns and cities are: 0.5 small, 1 normal, 2 vast, 3 huge, 4 colossal'),
  walls: num(...RANGE4.walls, 'how often towns and cities are walled'), ports: num(...RANGE4.ports, 'harbours, piers and ships at anchor on the water'), detail: num(...RANGE4.detail, 'how much is in and around each building'),
  crews: { enum: CREWS, description: 'pirate crews: friendly traders or hostile raiders' },
} });
export function repair(out, ctx) {
  const { sec, notes, D } = ctx;
  const St = sec.settlements, eraNames = Object.fromEntries(ERAS.map((e) => [e.key, e.name]));
  const eraKey = (k) => ERA_ALIAS[squash(k)] || matchKey(String(k), ERA_KEYS, eraNames) || ERA_KEYS.find((e) => new RegExp(`\\b${e}\\b`, 'i').test(String(k))) || ERA_KEYS.find((e) => String(k).toLowerCase().split(/[^a-z]+/).some((w) => ERA_ALIAS[w] === e));
  let eras = St.eras ?? St.era;
  if (typeof eras === 'string') eras = eras.split(/\s*(?:,|\band\b|&|\+)\s*/);
  if (Array.isArray(eras)) eras = Object.fromEntries(eras.map((k) => [k, 1]));
  if (St.eras != null && St.era != null && isObj(eras)) { const k = typeof St.era === 'string' ? St.era : null; if (k) eras = { ...eras, [k]: eras[k] ?? 1 }; }
  if (isObj(eras)) {
    const named = {};
    for (const [k, v] of Object.entries(eras)) { const key = ERA_KEYS.includes(k) ? k : eraKey(k); if (key) named[key] = Math.max(named[key] || 0, toNum(v) ?? (toBool(v) ? 1 : 0)); else notes.push(`settlements.eras: "${k}" isn't an era the game has (${ERA_KEYS.join(', ')}), so it was left out`); }
    for (const k of ERA_KEYS) if (named[k] != null) { let n = named[k]; if (n > 3 || n < 0) { notes.push(`settlements.eras: ${k} ${n} is outside 0 to 3: set to ${Math.max(0, Math.min(3, n))}`); n = Math.max(0, Math.min(3, n)); } if (n > 0) out.settlements.eras[k] = Math.round(n * 100) / 100; }
  } else if (eras != null) notes.push('settlements.eras should be eras and their weights, like { "roman": 1 }: frontier villages');
  if (typeof St.citySize === 'string' && toNum(St.citySize) == null) { const w = sizeWord(St.citySize); if (w != null) St.citySize = Math.max(0.5, w); }
  for (const k of SETTLE_NUMS) out.settlements[k] = numberIn(St[k], D.settlements[k], RANGE4[k], `settlements.${k}`, notes);
  const crew = St.crews ?? (isObj(St.pirates) ? (toBool(St.pirates.hostile) ? 'hostile' : 'friendly') : undefined);
  if (crew != null) { const c = typeof crew === 'boolean' ? (crew ? 'hostile' : 'friendly') : /host|raid|enem|attack|fight|danger|mean|cruel/i.test(String(crew)) ? 'hostile' : 'friendly'; out.settlements.crews = c; }
  for (const k of Object.keys(St)) if (!['eras', 'era', ...SETTLE_NUMS, 'crews', 'pirates'].includes(k)) notes.push(`settlements.${k} isn't a settlements setting, so it was left out`);
}
export function catalog({ compact, line }) {
  const out = ['', `## settlements: eras { era: weight } (none: frontier), ${SETTLE_NUMS.map((k) => `${k} ${RANGE4[k][0]}-${RANGE4[k][1]}`).join(', ')}, crews friendly|hostile (pirates)`];
  for (const e of ERAS) line(out, e.key, compact ? e.name : `${e.name}: ${e.about}`);
  return out;
}
export function compact(s) { s.properties.settlements.properties.eras = { type: 'object', propertyNames: { enum: ERA_KEYS }, additionalProperties: { type: 'number', minimum: 0, maximum: 3 } }; }   // (shorter: the same eras)
// (cleanGen keeps them only in a land 4 world's settings)
export function gen(r, g, D) {
  const st = r.settlements || D.settlements;
  if (g.v >= 4) { g.eras = { ...st.eras }; for (const k of SETTLE_NUMS) g[k] = st[k]; g.crews = st.crews; }
}
export function fromGen(g, r) {
  if (g.v >= 4) { r.settlements = { eras: { ...g.eras }, ...Object.fromEntries(SETTLE_NUMS.map((k) => [k, g[k]])), crews: g.crews }; }
}
const ERA_WORDS = { frontier: 'classic timber villages', medieval: 'castles, walled towns, cathedrals', norse: 'Vikings: longhouses, longships', roman: 'Rome: forums, temples, aqueducts', egyptian: 'Egypt: pyramids, obelisks', samurai: 'Japan: castles, tea houses, blossom', aztec: 'stepped pyramids, lake cities', dynasty: 'China: pagodas, walled cities, canals', pirates: 'ports, forts, ships' };
export const makerLines = () => [`settlements: eras { era: weight } from ${ERAS.map((e) => `${e.key} (${ERA_WORDS[e.key] || e.name})`).join(', ')}; towns 0-3, cities 0-3, citySize 0.5-4 (3 huge, 4 colossal), walls 0-2, ports 0-2 (harbours, ships), crews friendly/hostile (pirates)`];
// The world maker's router (maker/route.js): words that mean a request is about this section, besides its own.
export const words = 'town city empire kingdom king knight viking pharaoh pirate people age ancient civilisation civilization harbour port ship castle';
// Lines added to the maker's rules when this section is in its prompt.
export const makerHints = () => ['A people or age (Romans, Vikings, knights, pirates, pharaohs...) goes in settlements.eras; towns and cities when the wish has them.', 'An enormous city: cities 1 or more and citySize 3 or 4.'];
