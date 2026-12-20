// Preset 'everything': all of it, with the base game's amounts (recipes/base.js), and Explorer's towns,
// cities and giant builds. Worlds made before presets play exactly like this (formats.js gives them a copy
// of the base game's settings, so they never change under a player).
export const key = 'everything';
export const rank = 5;
export const adds = 'Adds skills, and everything else the game has.';
export default {
  "format": 1,
  "name": "Everything",
  "about": "Every system the game has, all at once.",
  "preset": "living",
  "pastimes": { "skills": true }
};
