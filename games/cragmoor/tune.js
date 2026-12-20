// Cragmoor: the world's tuning, read as the game runs: one setting of the world's recipe (S.recipe: survival,
// nature, collecting, loot, travel, goals...), or the base game's (recipes/base.js) when the world's recipe
// doesn't have it (a world from before recipes, or from before the setting). Everything here is 'live': a
// change in Change this world applies at once. `tune('survival', 'hunger')`, `tune('nature', 'crops', 'grain')`.
// Pure lookups (no state of its own): cheap enough for every frame.

import { S } from './state.js';
import BASE from './recipes/base.js';
import { DIFFICULTY } from './recipe/sections/survival.js';
export { DIFFICULTY };

const walk = (o, path) => { for (const k of path) { if (o == null || typeof o !== 'object') return undefined; o = o[k]; } return o; };
// The setting at sec.path...: the world's own if it's the same kind of value as the base game's, else the base game's.
export function tune(sec, ...path) {
  const base = walk(BASE[sec], path), own = walk(S?.recipe?.[sec], path);
  if (own === undefined || own === null) return base;
  if (base !== undefined && base !== null && typeof own !== typeof base) return base;
  if (typeof own === 'number' && !Number.isFinite(own)) return base;
  return own;
}
// A weight in a map of weights (0 never .. 3 lots): the world's, else 1 (as designed).
export const weightOf = (sec, map, key) => { const v = walk(S?.recipe?.[sec], [map, key]); return Number.isFinite(v) ? v : 1; };

// ---------------------------------------------------------------- survival, with its difficulty
// The difficulty scales the fine controls (recipe/sections/survival.js): monsters' damage and health, how fast
// you get hungry, how fast health comes back, how far monsters notice you.
export function surv(field) {
  const v = tune('survival', field), d = DIFFICULTY[tune('survival', 'difficulty')]?.[field];
  return typeof v === 'number' && d != null ? v * d : v;
}
