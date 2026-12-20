// Recipe section 'loot': what chests hold. How full they are (all of them, and by kind of place: villages,
// ruins, wrecks, mines, temples, castles, dungeons, buried treasure, cities, realms), treasure maps, and how
// often the rare things turn up (sunstone, crystal, curios, the best tools and armour). Read when a chest is
// first opened (structures.js chestLoot), so a change applies to every chest not yet opened. Its default is in
// recipes/base.js; a recipe without it fills chests exactly as before.

import { plainFields, plainSchema, weighMap, weights } from '../util.js';
import { LOOT_GROUPS } from '../../structures.js';

export const key = 'loot';
export const order = 78;
export const existing = 'live';      // read as each chest is first opened
export const homes = ['richness', 'maps', 'rare'];
export const PLACES = Object.keys(LOOT_GROUPS);
export const SPEC = { richness: [0, 3], maps: [0, 3], rare: [0, 3] };
const ABOUT = { richness: 'how full chests are (0 empty, 1 as designed, 3 overflowing)', maps: 'how many treasure maps chests hold (0 none)', rare: 'how often rare things turn up: sunstone, crystal, curios, the best tools and armour' };
export const schema = () => ({ type: 'object', additionalProperties: false, description: 'what chests hold', properties: {
  ...plainSchema(SPEC, ABOUT), places: weights(PLACES, 3, 'how full chests are by kind of place, times richness'),
} });
export function before(r) { if (typeof r.loot === 'number' || typeof r.loot === 'string') r.loot = { richness: r.loot }; }   // "loot": 2
export function repair(out, ctx) {
  plainFields(out, ctx, key, SPEC, ['places']);
  out.loot.places = weighMap(ctx.sec.loot.places, PLACES, {}, 3, 'loot.places', ctx.notes);
}
export const catalog = ({ compact }) => [`## loot: richness 0-3, places { ${PLACES.join(', ')}: 0-3 }, maps 0-3, rare 0-3${compact ? '' : ' (1 as designed)'}`];
export const makerLines = () => [`loot (chests): richness 0-3, places {${PLACES.join(', ')}: 0-3}, maps 0-3 (treasure maps), rare 0-3`];
export const words = 'loot chest chests treasure treasures rich riches richness wealth gold coins reward rewards rare plunder hoard maps map';
