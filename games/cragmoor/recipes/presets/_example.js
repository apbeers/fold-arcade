// Preset 'example': a template. A preset is a recipe file (the same format as recipes/<key>.js and a saved
// .cragmoor-recipe.json) that says only what it changes on top of the preset it builds on (`preset`), or on
// recipes/base.js (no `preset`). recipe.js layers it section by section: each field it names replaces the
// one below (a map, like places.kinds, is replaced whole). To add a preset: copy this to <key>.js (no
// underscore), fill it in, run node tools/precache.mjs. Create New World, Change this world, the world
// maker and the tests pick it up; bots/cragmoor-presets.mjs checks it makes a valid world and that it has
// everything the preset it builds on has (presets stack: one only ever turns things on).
export const key = 'example';        // the recipe's `preset` value (never changes once shipped)
export const rank = 9;               // its place in the list, fewest features first (Plain is 1)
export const adds = 'One line, in a player\'s words, on what it adds to the one before';
export default {
  "format": 1,
  "name": "Example",
  "about": "One line on what playing it is like.",
  "preset": "classic",
  "pastimes": { "skills": true }
};
