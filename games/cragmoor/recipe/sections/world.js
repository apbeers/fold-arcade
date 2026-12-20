// Recipe section 'world': the world's name, the words shown when it begins, and its seed.
// One section of the world recipe (recipe/sections/index.js gathers them; recipe.js builds the whole format
// from them): its defaults, schema, repair, catalog lines, the world maker's line, the land settings it
// makes, and `existing`: what changing it means for a world already made (recipe/sections/_example.js).

import { str, text } from '../util.js';

export const key = 'world';
export const order = 10;
export const orders = { catalog: 115 };
export const existing = { name: 'live', intro: 'live', seed: 'locked' };
export const lockedWhy = 'The seed makes the whole world: it can never change.';
export const homes = ['intro', 'seed'];
export const defaults = () => ({ name: '', intro: '', seed: '' });
export const schema = () => ({ type: 'object', additionalProperties: false, properties: { name: str('the world\'s name (empty: one is made up)', 32), intro: str('shown when the world begins', 600), seed: str('a number or a word (empty: random)', 32) } });
export function repair(out, ctx) {
  const { sec, notes } = ctx;
  const w = sec.world;
  out.world.name = text(w.name, 32).trim();
  out.world.intro = text(w.intro, 600).trim();
  out.world.seed = w.seed == null ? '' : text(w.seed, 32).trim();
  for (const k of Object.keys(w)) if (!['name', 'intro', 'seed'].includes(k)) notes.push(`world.${k} isn't a world setting, so it was left out`);
}
export const catalog = () => ['## world: name, intro (text shown at the start), seed'];
export const makerRequired = true;
export function makerSchema(p) {
  delete p.world.properties.seed;
  p.world.properties.name = { type: 'string', maxLength: 32 };
  p.world.properties.intro = { type: 'string', maxLength: 300 };
  p.world.required = ['name', 'intro'];
}
