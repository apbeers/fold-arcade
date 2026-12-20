// Pastimes: the recipe's pastimes section as values with defaults (pure: recipe/sections/pastimes.js and the
// pastimes' own files read it). A recipe without the section plays with every pastime on, as designed.
//
//   fastTravel   waystones take you between each other (off: they only mark the way)
//   travelCost   what travelling costs: 0 free, 1 as designed (food, and time passes), 3 dear
//   roads        paths, cobbles and flagstones speed up walkers and horses
//   boards       towns' noticeboards (rumours, requests, bounties)
//   bounties     how many bounties a board offers and how well they pay: 0 none, 1 as designed, 3 lots
//   fruit        how much fruit trees bear: 0 none, 1 as designed, 3 lots
//   buffs        cooked dishes give small buffs (warm, swift, well fed, night sight)
//   skills       skills grow with use and give perks
//   skillPace    how fast skills grow: 0.25 slow, 1 as designed, 3 fast

export const DEFAULT_PASTIMES = Object.freeze({ fastTravel: true, travelCost: 1, roads: true, boards: true, bounties: 1, fruit: 1, buffs: true, skills: true, skillPace: 1 });
export const PASTIME_RANGES = { travelCost: [0, 3], bounties: [0, 3], fruit: [0, 3], skillPace: [0.25, 3] };
export function pastimesOf(recipe) {
  const s = recipe?.pastimes || {}, D = DEFAULT_PASTIMES, out = {};
  for (const k of Object.keys(D)) {
    if (typeof D[k] === 'boolean') out[k] = typeof s[k] === 'boolean' ? s[k] : D[k];
    else { const [lo, hi] = PASTIME_RANGES[k]; out[k] = Number.isFinite(s[k]) ? Math.max(lo, Math.min(hi, s[k])) : D[k]; }
  }
  return out;
}
