// Recipe section 'land': the shape of the ground (worldgen.js settings) and how much of each kind of land.
// One section of the world recipe (recipe/sections/index.js gathers them; recipe.js builds the whole format
// from them): its defaults, schema, repair, catalog lines, the world maker's line, the land settings it
// makes, and `existing`: what changing it means for a world already made (recipe/sections/_example.js).

import { DEFAULT_GEN, RANGE, BIOME_KEYS } from '../../worldgen.js';
import { num, weights, numberIn, weighMap } from '../util.js';
import { LAND_KEYS, LAND_WORDS, BIOMES } from '../parts.js';

export const key = 'land';
export const order = 20;
// the land is made from the seed every time a chunk loads: changed, every unedited chunk of the world would change
export const existing = { trees: 'new-land', plants: 'new-land', ores: 'new-land', caves: 'new-land', underground: 'new-land' };   // the rest locked
// (trees, plants, ores, caves and kinds of cave are made inside each chunk alone: worldgen.js LOCAL_KEYS)
export const lockedWhy = 'The shape of the land is made from the seed every time you come near: changed, land you have already seen would change too.';
export const homes = [...LAND_KEYS, 'biomes'];
export const defaults = () => ({ ...Object.fromEntries(LAND_KEYS.map((k) => [k, DEFAULT_GEN[k]])), biomes: {} });
export const schema = () => ({ type: 'object', additionalProperties: false, properties: {
  ...Object.fromEntries(LAND_KEYS.map((k) => [k, num(RANGE[k][0], RANGE[k][1], LAND_WORDS[k])])),
  biomes: weights(BIOME_KEYS.filter(Boolean), 3, 'kind of land -> 0 off, 1 normal, 2 more, 3 lots'),
} });
export function repair(out, ctx) {
  const { sec, notes, D } = ctx;
  const L = sec.land;
  for (const k of LAND_KEYS) out.land[k] = numberIn(L[k], D.land[k], RANGE[k], `land.${k}`, notes);
  out.land.biomes = weighMap(L.biomes, BIOMES.map((b) => b.key), Object.fromEntries(BIOMES.map((b) => [b.key, b.name])), 3, 'land.biomes', notes);
  for (const k of Object.keys(L)) if (!LAND_KEYS.includes(k) && k !== 'biomes') notes.push(`land.${k} isn't a land setting, so it was left out`);
}
export function catalog({ line }) {
  const out = ['## land (numbers)'];
  for (const k of LAND_KEYS) out.push(`${k} ${RANGE[k][0]}-${RANGE[k][1]}: ${LAND_WORDS[k]}`);
  out.push('', '## land.biomes (0 off, 1 normal, 2 more, 3 lots)');
  for (const b of BIOMES) line(out, b.key, `${b.name}. ${b.about || ''}`.trim());
  return out;
}
// weights by key, shorter (the same keys and range: this keeps the compact schema in a small model's budget)
export function compact(s, { byKey }) { s.properties.land.properties.biomes = byKey(s.properties.land.properties.biomes); }
export function gen(r, g) {
  for (const k of LAND_KEYS) g[k] = r.land[k];
  g.biomes = { ...r.land.biomes };
}
export function fromGen(g, r) {
  for (const k of LAND_KEYS) r.land[k] = g[k];
  r.land.biomes = { ...g.biomes };
}
const LAND_LINES = {
  size: 'size 0.4-2.5 (how big lands are)', variety: 'variety 0.25-3 (how fast lands change)', ocean: 'ocean 0-2 (2 = islands)', mountains: 'mountains 0-2',
  rivers: 'rivers 0-2', lakes: 'lakes 0-3', trees: 'trees 0-2', plants: 'plants 0-2', caves: 'caves 0-2', ores: 'ores 0-3', volcanic: 'volcanic 0-3',
  wonders: 'wonders 0-3', underground: 'underground 0-2 (lush and crystal caves)',
};
export const makerLines = () => [
  `land: ${Object.values(LAND_LINES).join('; ')}`,
  `land.biomes: ${BIOMES.map((b) => (b.name.toLowerCase() === b.key ? b.key : `${b.key} (${b.name})`)).join(', ')}`,
];
export const makerRequired = true;
export function makerSchema(p) { p.land.required = ['biomes']; }
