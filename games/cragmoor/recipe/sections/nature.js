// Recipe section 'nature': how fast things grow and live. Crops (all, and each kind), whether they need water,
// saplings, berry bushes, leaves withering, grass spreading back, animals breeding, babies growing up, hens'
// eggs, sheep's wool, bees' honey, and how fast fire spreads. All read as the game runs (tune.js), so a change
// applies to the next thing that grows. Its default is in recipes/base.js; a recipe without it plays as before.

import { plainFields, plainSchema, weighMap, weights } from '../util.js';
import { BLOCKS } from '../../defs.js';

export const key = 'nature';
export const order = 74;
export const existing = 'live';      // read as the game runs (tune.js: farm.js, mobs.js, fire.js, bees.js, wool.js)
export const homes = ['cropKinds', 'berries', 'leafDecay', 'breeding', 'babyGrowth', 'honey'];
// The kinds of crop (their block keys without the stage: farm.js cropKind)
export const CROP_KINDS = [...new Set(BLOCKS.filter((b) => b?.crop).map((b) => b.key.replace(/\d+$/, '')))];
export const SPEC = { crops: [0, 4], water: 'bool', trees: [0, 4], berries: [0, 4], leafDecay: [0, 4], grass: [0, 4], breeding: [0, 4], babyGrowth: [0, 4], eggs: [0, 4], wool: [0, 4], honey: [0, 4], fire: [0, 4] };
const ABOUT = {
  crops: 'how fast crops grow (1 as designed, 2 twice as fast, 0 never)', water: 'crops need watered soil to grow (false: they grow anywhere)',
  trees: 'how fast saplings grow into trees', berries: 'how fast picked bushes grow berries back', leafDecay: 'how soon leaves wither once their tree is cut (0 never)',
  grass: 'how fast grass spreads back over bare dirt (0 never)', breeding: 'how soon animals may have another baby (0 once each)',
  babyGrowth: 'how fast babies grow up', eggs: 'how often hens lay', wool: 'how fast shorn sheep grow wool back', honey: 'how fast hives fill with honey',
  fire: 'how fast fire spreads (rules.fireSpread false: not at all)',
};
export const schema = () => ({ type: 'object', additionalProperties: false, description: 'how fast things grow and live', properties: {
  ...plainSchema(SPEC, ABOUT), cropKinds: weights(CROP_KINDS, 4, 'each crop\'s own speed, times crops (0 never, 1 as designed)'),
} });
export function repair(out, ctx) {
  plainFields(out, ctx, key, SPEC, ['cropKinds']);
  out.nature.cropKinds = weighMap(ctx.sec.nature.cropKinds, CROP_KINDS, {}, 4, 'nature.cropKinds', ctx.notes);
}
export const catalog = ({ compact }) => [`## nature: crops 0-4, cropKinds { ${CROP_KINDS.join(', ')}: 0-4 }, water true/false, trees, berries, leafDecay, grass, breeding, babyGrowth, eggs, wool, honey, fire (each 0-4${compact ? '' : ': 1 as designed, 2 twice as fast, 0 never'})`];
export const makerLines = () => [`nature (speeds 0-4, 1 as designed): crops, cropKinds {${CROP_KINDS.join(', ')}}, water true/false, trees, berries, leafDecay, grass, breeding, babyGrowth, eggs, wool, honey, fire`];
export const words = 'nature grow growth growing crop crops farm farming harvest plant plants sapling forest tree trees berry leaves grass breed breeding baby babies egg eggs wool honey bee bees fire lush fertile barren scarce famine drought';
