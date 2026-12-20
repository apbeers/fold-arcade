// Recipe section 'collecting': things to find and catch. Fishing (how soon fish bite, how long you have to
// reel, each fish's share, junk and treasure), how many bugs are about, and the beach's shells and dig spots
// (fossils and buried things) each day. All read as the game runs (tune.js: fishing.js, bugs.js, beach.js).
// Its default is in recipes/base.js; a recipe without it plays exactly as before.

import { plainFields, plainSchema, weighMap, weights } from '../util.js';

export const key = 'collecting';
export const order = 76;
export const existing = 'live';
export const homes = ['bite', 'reelTime', 'fish', 'junk', 'bugs', 'shells', 'digs'];
// the fish fishing.js catchTable weighs (item keys)
export const FISH = ['silverfin', 'mudcat', 'moortrout', 'frostperch', 'glowgill', 'reefdarter'];
export const SPEC = { bite: [0.25, 4], reelTime: [0.5, 3], junk: [0, 3], treasure: [0, 3], bugs: [0, 3], shells: [0, 3], digs: [0, 3] };
const ABOUT = {
  bite: 'how soon fish bite (2 twice as soon, 4 almost at once)', reelTime: 'how long you have to reel in once a fish bites',
  junk: 'how often you fish up junk (0 never)', treasure: 'how often you fish up treasure', bugs: 'how many bugs are about (0 none)',
  shells: 'how many shells wash up each day', digs: 'how many dig spots (fossils, buried things) turn up each day',
};
export const schema = () => ({ type: 'object', additionalProperties: false, description: 'fishing, bugs, beachcombing', properties: {
  ...plainSchema(SPEC, ABOUT), fish: weights(FISH, 3, 'each fish\'s share of bites (0 never, 1 as designed, 3 lots)'),
} });
export function repair(out, ctx) {
  plainFields(out, ctx, key, SPEC, ['fish']);
  out.collecting.fish = weighMap(ctx.sec.collecting.fish, FISH, {}, 3, 'collecting.fish', ctx.notes);
}
export const catalog = ({ compact }) => [`## collecting: bite 0.25-4, reelTime 0.5-3, fish { ${FISH.join(', ')}: 0-3 }, junk 0-3, treasure 0-3, bugs 0-3, shells 0-3, digs 0-3${compact ? '' : ' (1 as designed)'}`];
export const makerLines = () => [`collecting: bite 0.25-4 (fish bite sooner), reelTime 0.5-3, fish {${FISH.join(', ')}: 0-3}, junk, treasure, bugs, shells, digs 0-3`];
export const words = 'collecting collect collection fish fishing fisher angler bite bites catch rod reel bug bugs butterfly beetle insect beach beachcomb shell shells dig fossil fossils museum';
