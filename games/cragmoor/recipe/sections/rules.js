// Recipe section 'rules': the mode, the day's length, what you start with, keeping your things, fire, pets.
// One section of the world recipe (recipe/sections/index.js gathers them; recipe.js builds the whole format
// from them): its defaults, schema, repair, catalog lines, the world maker's line, the land settings it
// makes, and `existing`: what changing it means for a world already made (recipe/sections/_example.js).

import { kit, num, isObj, matchKey, numberIn, boolOf } from '../util.js';
import { MODES, NUM_RANGE, COMMON_ITEMS, ITEM_KEYS, kitList } from '../parts.js';

export const key = 'rules';
export const order = 70;
export const existing = 'live';      // read as the game runs (mode is each player's own once in a world)
export const homes = ['mode', 'dayLength', 'startKit', 'guestCreative', 'keepInventory', 'goalHints', 'fireSpread', 'pets', 'digging', 'digMinutes'];
export const defaults = () => ({ mode: 'survival', dayLength: 1, startKit: [['apple', 3]], guestCreative: false, keepInventory: false, goalHints: false, fireSpread: true, pets: { digging: true, digMinutes: 6 } });
export const schema = () => ({ type: 'object', additionalProperties: false, properties: {
  mode: { enum: MODES }, dayLength: num(0.25, 4, 'how long a day lasts (2: twice as long)'), startKit: kit('what you start with (not in Creative)'),
  guestCreative: { type: 'boolean', description: 'guests may play Creative' }, keepInventory: { type: 'boolean', description: 'keep your things when you die' }, goalHints: { type: 'boolean', description: 'hints for new players' },
  fireSpread: { type: 'boolean', description: 'fire spreads and burns things away (off: it only burns where lit)' },
  pets: { type: 'object', additionalProperties: false, description: 'tamed cats and dogs (pets.js)', properties: {
    digging: { type: 'boolean', description: 'a pet following you digs up small finds now and then' }, digMinutes: num(1, 30, 'about how many minutes between finds'),
  } },
} });
export function repair(out, ctx) {
  const { sec, notes, D } = ctx;
  const books = ctx.books;
  const R = sec.rules;
  if (R.mode !== undefined) { const m = matchKey(String(R.mode), MODES); if (m) out.rules.mode = m; else notes.push(`rules.mode is survival, peaceful or creative: survival`); }
  out.rules.dayLength = numberIn(R.dayLength, 1, NUM_RANGE.dayLength, 'rules.dayLength', notes);
  if (R.startKit !== undefined) out.rules.startKit = kitList(R.startKit, 'rules.startKit', notes, books);
  for (const k of ['guestCreative', 'keepInventory', 'goalHints', 'fireSpread']) out.rules[k] = boolOf(R[k], D.rules[k], `rules.${k}`, notes);
  // pets: an object, or just true / false for their digging; its fields at rules' top level find their way in
  const PR = isObj(R.pets) ? { ...R.pets } : R.pets !== undefined ? { digging: R.pets } : {};
  if (R.digging !== undefined) PR.digging ??= R.digging;
  if (R.digMinutes !== undefined) PR.digMinutes ??= R.digMinutes;
  out.rules.pets = { digging: boolOf(PR.digging, D.rules.pets.digging, 'rules.pets.digging', notes), digMinutes: numberIn(PR.digMinutes, D.rules.pets.digMinutes, NUM_RANGE.digMinutes, 'rules.pets.digMinutes', notes) };
  for (const k of Object.keys(PR)) if (!['digging', 'digMinutes'].includes(k)) notes.push(`rules.pets.${k} isn't a pet rule, so it was left out`);
  for (const k of Object.keys(R)) if (!['mode', 'dayLength', 'startKit', 'guestCreative', 'keepInventory', 'goalHints', 'fireSpread', 'pets', 'digging', 'digMinutes'].includes(k)) notes.push(`rules.${k} isn't a rule, so it was left out`);
}
export function catalog({ compact }) {
  return ['', '## rules: mode survival|peaceful|creative, dayLength 0.25-4, startKit [[item, count]], guestCreative, keepInventory, goalHints, fireSpread (true/false), pets { digging true/false, digMinutes 1-30 }',
    `## items: ${(compact ? COMMON_ITEMS : ITEM_KEYS).join(', ')}`];
}
export function compact(s) { s.$defs.item = { enum: COMMON_ITEMS }; }   // (the common ones: any other item key is still repaired in)
export const makerLines = () => [`rules: mode survival/peaceful/creative, dayLength 0.25-4, startKit [[item, count]] from ${COMMON_ITEMS.filter((k) => !['journal', 'chronmap', 'sunstone', 'shard'].includes(k)).join(', ')}, keepInventory, goalHints, pets {digging, digMinutes 1-30}`];
export const makerRequired = true;
export function makerSchema(p) {
  const kit = p.rules.properties.startKit;
  kit.maxItems = 5;
  kit.items = { type: 'array', prefixItems: [{ enum: COMMON_ITEMS.filter((k) => !['journal', 'chronmap', 'sunstone', 'shard'].includes(k)) }, { type: 'integer', minimum: 1, maximum: 16 }], minItems: 2, maxItems: 2 };
  p.rules.required = ['mode', 'startKit'];
}
