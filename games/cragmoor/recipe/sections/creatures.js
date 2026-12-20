// Recipe section 'creatures': monsters at night or not, how many animals and monsters, which creatures turn up.
// One section of the world recipe (recipe/sections/index.js gathers them; recipe.js builds the whole format
// from them): its defaults, schema, repair, catalog lines, the world maker's line, the land settings it
// makes, and `existing`: what changing it means for a world already made (recipe/sections/_example.js).

import { SPAWNS, SPAWNABLE, MOBS } from '../../mobs.js';
import { num, weights, numberIn, boolOf, weighMap } from '../util.js';
import { NUM_RANGE } from '../parts.js';

export const key = 'creatures';
export const order = 60;
export const existing = 'live';      // read as creatures spawn (mobs.js)
export const homes = ['hostile', 'monsters', 'animals', 'spawns'];
export const defaults = () => ({ hostile: true, animals: 1, monsters: 1, spawns: {} });
export const schema = () => ({ type: 'object', additionalProperties: false, properties: {
  hostile: { type: 'boolean', description: 'monsters at night' }, animals: num(0, 3, 'how many animals at once'), monsters: num(0, 3, 'how many monsters at once'),
  spawns: weights(SPAWNABLE, 3, 'creature -> 0 never, 1 as designed, 3 lots'),
} });
export function repair(out, ctx) {
  const { sec, notes, D } = ctx;
  const C = sec.creatures;
  out.creatures.hostile = boolOf(C.hostile, D.creatures.hostile, 'creatures.hostile', notes);
  out.creatures.animals = numberIn(C.animals, 1, NUM_RANGE.animals, 'creatures.animals', notes);
  out.creatures.monsters = numberIn(C.monsters, 1, NUM_RANGE.monsters, 'creatures.monsters', notes);
  out.creatures.spawns = weighMap(C.spawns, SPAWNABLE, Object.fromEntries(SPAWNABLE.map((k) => [k, MOBS[k]?.name || k])), 3, 'creatures.spawns', notes);
  for (const k of Object.keys(C)) if (!['hostile', 'animals', 'monsters', 'spawns'].includes(k)) notes.push(`creatures.${k} isn't a creatures setting, so it was left out`);
}
export function catalog({ line }) {
  const out = ['', '## creatures: hostile true/false, animals 0-3, monsters 0-3', '## creatures.spawns (0 never, 1 normal, 3 lots)'];
  for (const k of SPAWNABLE) line(out, k, `${MOBS[k]?.name || k}${SPAWNS.monsters[k] != null ? ' (monster, at night)' : SPAWNS.wild.includes(k) ? ' (wild lands only)' : ''}`);
  return out;
}
export function makerLines() {
  const creature = (k) => `${k}${MOBS[k]?.name && MOBS[k].name.toLowerCase() !== k ? ` (${MOBS[k].name}${SPAWNS.monsters[k] != null ? ', monster' : ''})` : SPAWNS.monsters[k] != null ? ' (monster)' : ''}`;
  return [`creatures: hostile true/false, animals 0-3, monsters 0-3; spawns: ${SPAWNABLE.map(creature).join(', ')}`];
}
export const makerRequired = true;
export function makerSchema(p) { p.creatures.required = ['hostile', 'spawns']; }
