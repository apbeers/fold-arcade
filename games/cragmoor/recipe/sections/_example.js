// Recipe section 'example': a template. Copy it to recipe/sections/<key>.js (no underscore), fill it in, put
// its defaults in recipes/base.js under its key (the base game: every default lives there, never in a
// section), and run node tools/precache.mjs: the recipe's defaults, JSON Schema, repair, catalog (the model's parts list), the
// world maker's prompt and the land settings all pick it up (recipe.js). recipes/README.md documents the
// format for people: add your section there too, and a check in tools/tests/bots/cragmoor-recipes.mjs.
//
// THE RULE (bots/cragmoor-recipes.mjs checks it): a world whose recipe leaves your section out, or has its
// defaults, must play EXACTLY as before: same land, same places (the default recipe makes plain land 3
// byte for byte). Anything that changes world generation needs a new land version (worldgen.js GEN_VERSION).

import { num, numberIn, boolOf } from '../util.js';

export const key = 'example';            // the recipe's field: recipe.example
export const order = 115;                 // where it sits (10 world ... 120 giants): defaults, schema, catalog, maker
// export const orders = { repair, catalog, schema, maker, makerSchema };   // only to place it differently in one of those
// What changing it means for a world already made (the "change this world" feature reads this):
//   'live'      read as the game runs: a change applies at once (weather, creatures, rules)
//   'new-land'  only land made from now on follows it: ONLY for settings read inside one chunk's own making
//               (worldgen.js LOCAL_KEYS; edit/history.js keeps which land each region was made with)
//   'locked'    fixed when the world was made (anything world generation reads: the land, places, towns)
// or an object per field: { name: 'live', seed: 'locked' } (a field not named is locked)
// export const lockedWhy = '…';   // why a locked part can't change, in a player's words (Change this world shows it)
export const existing = 'live';
export const homes = ['strength'];       // fields that belong here when someone writes them at the top or elsewhere
// its defaults are in recipes/base.js:   example: { on: true, strength: 1 },
export const schema = () => ({ type: 'object', additionalProperties: false, description: 'what it is, in a line', properties: {
  on: { type: 'boolean', description: 'whether it happens at all' },
  strength: num(0, 3, 'how much: 0 none, 1 as designed, 3 lots'),
} });
// export function before(r) {}          // optional: turn a loose value (a word, true/false) into a group first
// Anything in, a working value out, never refused: `ctx.sec.example` is what was given (an object), `out.example`
// already holds the defaults; push a plain-words note for each change made.
export function repair(out, ctx) {
  const { sec, notes, D } = ctx;
  const E = sec.example;
  out.example.on = boolOf(E.on, D.example.on, 'example.on', notes);
  out.example.strength = numberIn(E.strength, D.example.strength, [0, 3], 'example.strength', notes);
  for (const k of Object.keys(E)) if (!['on', 'strength'].includes(k)) notes.push(`example.${k} isn't an example setting, so it was left out`);
}
// The model's parts list (recipeCatalog): lines; `line(out, key, about)` writes "key: about" (just the key when compact).
export const catalog = ({ compact }) => [`## example: on true/false, strength 0-3${compact ? '' : ' (what it does)'}`];
// export function compact(s) {}         // optional: make s.properties.example shorter for a small model's prompt
// The world maker's one line (maker.js worldCatalog); `export const maker = false` keeps it out of the maker.
export const makerLines = () => ['example: on true/false, strength 0-3'];
// The maker's prompts carry only the sections a request is about (maker/route.js): the required ones, then
// those whose words it uses: your key, the words of makerLines, your fields' names, and these (synonyms).
export const words = 'example sample';
// export const makerHints = () => ['…'];   // a rule for the model, added only when this section is in the prompt
// export function makerSchema(p, s, full) {}   // optional: tighten the maker's schema (required fields...)
// export const makerRequired = true;    // the maker must always write this section
// export function gen(r, g, D) {}       // only if world generation reads it: copy it into the land settings
// export function fromGen(g, r, D) {}   // and back (Customise land's sliders)
