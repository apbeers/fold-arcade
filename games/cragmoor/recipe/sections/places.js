// Recipe section 'places': which places stand in the world and how many, wonders of nature, place names, what village houses are built of.
// One section of the world recipe (recipe/sections/index.js gathers them; recipe.js builds the whole format
// from them): its defaults, schema, repair, catalog lines, the world maker's line, the land settings it
// makes, and `existing`: what changing it means for a world already made (recipe/sections/_example.js).

import { RANGE } from '../../worldgen.js';
import { KIND_NAMES, VILLAGE_KINDS } from '../../sites.js';
import { WONDER_ROLLS as WONDER_KINDS, WONDER_NAMES } from '../../wonders.js';
import { B, BLOCKS } from '../../defs.js';
import { num, weights, isObj, matchKey, weighMap, numberIn, boolOf } from '../util.js';
import { PLACE_NUMS, PLACE_KINDS, VILLAGE_VARIANTS, BIG_PLACES, PLACE_ABOUT, WONDER_ABOUT, BUILD_BLOCKS, ROOF_SHAPES } from '../parts.js';

export const key = 'places';
export const order = 30;
// places are made from the seed with the land (sites.js): changed, places would move in unedited land
export const existing = 'locked';
export const lockedWhy = 'Places are planned across the whole world from the seed: changed, places would move in land already made.';
export const homes = [...PLACE_NUMS, 'storyPlaces', 'kinds', 'wonderKinds', 'names', 'palette'];
export const defaults = () => ({ places: 1, villages: 1, structures: 1, storyPlaces: true, kinds: {}, wonders: {}, names: { first: [], second: [] }, palette: { wall: '', post: '', floor: '', roof: '', shape: '' } });
export const schema = () => ({ type: 'object', additionalProperties: false, properties: {
  places: num(0, 3, 'places to find: camps, towers, temples, castles, deep places'), villages: num(0, 3, 'villages and their people'), structures: num(0, 3, 'old ruins, hamlets, dungeons, sunken vaults'),
  storyPlaces: { type: 'boolean', description: 'keep the places a story needs even where places are thinned out' },
  kinds: weights([...PLACE_KINDS, ...VILLAGE_VARIANTS], 2, 'kind of place -> 0 none, 1 as designed, 2 more (big places at most 1)'),
  wonders: weights(WONDER_KINDS, 3, 'wonder of nature -> 0 none, 1 as designed, 3 lots'),
  names: { type: 'object', additionalProperties: false, description: 'place names are a first half and a second half joined: Amber + moor = Ambermoor', properties: { first: { type: 'array', items: { type: 'string', maxLength: 12 }, maxItems: 32 }, second: { type: 'array', items: { type: 'string', maxLength: 12 }, maxItems: 32 } } },
  palette: { type: 'object', additionalProperties: false, description: 'what villages\' houses are built of (empty: by their land)', properties: { wall: { enum: ['', ...BUILD_BLOCKS] }, post: { enum: ['', ...BUILD_BLOCKS] }, floor: { enum: ['', ...BUILD_BLOCKS] }, roof: { enum: ['', ...BUILD_BLOCKS] }, shape: { enum: ['', ...ROOF_SHAPES] } } },
} });
export function repair(out, ctx) {
  const { sec, notes, D } = ctx;
  const Pl = sec.places;
  for (const k of PLACE_NUMS) out.places[k] = numberIn(Pl[k], D.places[k], RANGE[k], `places.${k}`, notes);
  out.places.storyPlaces = boolOf(Pl.storyPlaces, D.places.storyPlaces, 'places.storyPlaces', notes);
  const placeNames = { ...KIND_NAMES, ...Object.fromEntries(Object.entries(VILLAGE_KINDS).map(([v, n]) => [`village:${v}`, n])) };
  out.places.kinds = weighMap(Pl.kinds, [...PLACE_KINDS, ...VILLAGE_VARIANTS], placeNames, 2, 'places.kinds', notes, (k) => (BIG_PLACES.has(k) || k.startsWith('village:') ? 1 : 2));
  out.places.wonders = weighMap(Pl.wonders ?? Pl.wonderKinds, WONDER_KINDS, WONDER_NAMES, 3, 'places.wonders', notes);
  const nm = isObj(Pl.names) ? Pl.names : Array.isArray(Pl.names) ? { first: Pl.names, second: [] } : {};
  const half = (l) => [...new Set((Array.isArray(l) ? l : typeof l === 'string' ? l.split(/[\s,]+/) : []).map((x) => String(x).trim()).filter((x) => /^[\p{L}' -]{1,12}$/u.test(x)))].slice(0, 32);
  out.places.names = { first: half(nm.first ?? nm.a), second: half(nm.second ?? nm.b) };
  if (out.places.names.first.length < 2 || out.places.names.second.length < 2) {
    if (out.places.names.first.length || out.places.names.second.length) notes.push('places.names needs at least two first halves and two second halves: names as designed');
    out.places.names = { first: [], second: [] };
  }
  const pal = isObj(Pl.palette) ? Pl.palette : {};
  for (const k of ['wall', 'post', 'floor', 'roof']) {
    if (pal[k] == null || pal[k] === '') continue;
    const b = matchKey(String(pal[k]), BUILD_BLOCKS, Object.fromEntries(BUILD_BLOCKS.map((x) => [x, BLOCKS[B[x]]?.name || x])));
    if (b) out.places.palette[k] = b; else notes.push(`places.palette.${k}: "${pal[k]}" isn't a block houses can be built of: left as their land has it`);
  }
  if (pal.shape) { if (ROOF_SHAPES.includes(pal.shape)) out.places.palette.shape = pal.shape; else notes.push(`places.palette.shape is gable or flat: left as designed`); }
  for (const k of Object.keys(Pl)) if (![...PLACE_NUMS, 'storyPlaces', 'kinds', 'wonders', 'wonderKinds', 'names', 'palette'].includes(k)) notes.push(`places.${k} isn't a places setting, so it was left out`);
}
export function catalog({ compact, line }) {
  const out = ['', '## places (numbers 0-3): places, villages, structures; storyPlaces true/false', '## places.kinds (0 none, 1 normal, 2 more; big places at most 1)'];
  for (const k of PLACE_KINDS) line(out, k, `${KIND_NAMES[k]}${PLACE_ABOUT[k] ? `, ${PLACE_ABOUT[k]}` : ''}${BIG_PLACES.has(k) ? ' (big)' : ''}`);
  if (!compact) for (const v of VILLAGE_VARIANTS) line(out, v, VILLAGE_KINDS[v.slice(8)]);
  out.push('', '## places.wonders (0 none, 1 normal, 3 lots)');
  for (const k of WONDER_KINDS) line(out, k, WONDER_ABOUT[k] || WONDER_NAMES[k]);
  out.push('', `## places.palette blocks: ${BUILD_BLOCKS.join(', ')}; shape: gable, flat`, '## places.names: { first: [...], second: [...] } halves joined into place names');
  return out;
}
export function compact(s) {
  // the house blocks' list once, not four times (wall, post, floor, roof): room in the prompt for more
  const pal = s.properties.places.properties.palette?.properties;
  if (pal?.wall?.enum) { s.$defs.block = { enum: pal.wall.enum }; for (const k of ['wall', 'post', 'floor', 'roof']) if (JSON.stringify(pal[k]) === JSON.stringify(s.$defs.block)) pal[k] = { $ref: '#/$defs/block' }; }
  // (shorter: the same kinds of place; the world maker's schema lists them one by one again, makerSchema below)
  s.properties.places.properties.kinds = { type: 'object', propertyNames: { enum: [...PLACE_KINDS, ...VILLAGE_VARIANTS] }, additionalProperties: { type: 'number', minimum: 0, maximum: 2 } };
}
export function gen(r, g) {
  const p = r.places, story = r.story && r.story !== 'none';
  for (const k of PLACE_NUMS) g[k] = p[k];
  g.story = !!(p.storyPlaces || story);
  const kinds = { ...p.kinds };
  if (Object.keys(kinds).length) g.kinds = kinds;
  if (Object.keys(p.wonders || {}).length) g.wkinds = { ...p.wonders };
  if (p.names?.first?.length >= 2 && p.names?.second?.length >= 2) g.names = { a: p.names.first, b: p.names.second };
  const pal = Object.fromEntries(Object.entries(p.palette || {}).filter(([, v]) => v));
  if (Object.keys(pal).length) g.palette = pal;
}
export function fromGen(g, r) {
  for (const k of PLACE_NUMS) r.places[k] = g[k];
  r.places.storyPlaces = !!g.story;
  r.places.kinds = { ...(g.kinds || {}) };
  r.places.wonders = { ...(g.wkinds || {}) };
  if (g.names) r.places.names = { first: g.names.a, second: g.names.b };
}
export const PLACE_WORDS = {
  village: 'villages with farms and villagers who trade', mine: 'abandoned mine', camp: 'abandoned camp', stones: 'standing stones', tower: 'ruined watchtower',
  dock: 'fishing dock', lighthouse: 'lighthouse', wreck: 'shipwreck', geode: 'crystal geode', grove: 'giant toadstool grove', treasure: 'buried treasure',
  castle: 'hilltop castle', monastery: 'mountain monastery', watchpost: 'mountain watch post', hillfort: 'hill fort', icecave: 'ice cave', shrine: 'frozen shrine',
  museum: 'museum', temple: 'jungle temple or desert pyramid', witch: "witch's hut", spring: 'hot spring', hermit: "hermit's island", skyisle: 'floating sky island',
  falls: 'room behind a waterfall', wizard: "wizard's tower", city: 'buried city', caverns: 'mushroom caverns', greatlib: 'Great Library', emberhold: 'Emberhold fortress',
};
export const WONDER_WORDS = { geyser: 'geysers', vent: 'hot vents', sinkhole: 'sinkholes', arch: 'stone arches', bridge: 'stone bridges', stack: 'sea stacks', falls: 'waterfalls', boulder: 'boulders', log: 'fallen logs' };
export const makerLines = () => [
  'places: places, villages, structures (0-3)',
  `places.kinds (0-2; * = 0 or 1 only): ${PLACE_KINDS.map((k) => `${k}${BIG_PLACES.has(k) ? '*' : ''} (${PLACE_WORDS[k] || KIND_NAMES[k]})`).join(', ')}; village kinds* ${VILLAGE_VARIANTS.join(', ')}`,
  `places.wonders: ${WONDER_KINDS.map((k) => `${k} (${WONDER_WORDS[k] || k})`).join(', ')}`,
  `places.palette (house blocks): wall, post, floor, roof from ${BUILD_BLOCKS.filter((b) => !/^wool_(silver|charcoal|brown|orange|yellow|green|teal|purple|pink)$/.test(b)).join(', ')}; shape gable or flat`,
];
export const makerRequired = true;
export function makerSchema(p, s, full) {
  const pal = p.places?.properties?.palette?.properties;   // the house blocks' list, written out again for the grammar
  if (pal && s.$defs?.block) for (const k of Object.keys(pal)) if (pal[k].$ref === '#/$defs/block') pal[k] = { ...s.$defs.block };
  const names = p.places.properties.names;
  for (const k of ['first', 'second']) Object.assign(names.properties[k], { minItems: 4, maxItems: 10 });
  names.required = ['first', 'second'];
  p.places.required = ['places', 'villages', 'kinds', 'wonders', 'names'];
  // each kind of place by name (compactSchema has them shorter), so ...
  p.places.properties.kinds = JSON.parse(JSON.stringify(full.properties.places.properties.kinds), (k, v) => (k === 'description' ? undefined : v));
  // ...one-a-region places (villages of every kind among them) can be thinned out, not made more often
  for (const [k, v] of Object.entries(p.places.properties.kinds.properties)) if (BIG_PLACES.has(k) || k.startsWith('village:')) v.maximum = 1;
}
