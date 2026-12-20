// Recipe section 'rides': getting about. Horses (how hard to tame, how fast), boats and minecarts (how fast).
// All read as the game runs (tune.js: mobs.js, carts.js). Waystones and roads are pastimes' (pastimes.js).
// Its default is in recipes/base.js; a recipe without it plays exactly as before.

import { plainFields, plainSchema } from '../util.js';

export const key = 'rides';
export const order = 79;
export const existing = 'live';
export const homes = ['taming', 'horseSpeed', 'boatSpeed', 'cartSpeed'];
export const SPEC = { taming: [0.25, 4], horseSpeed: [0.5, 2], boatSpeed: [0.5, 2], cartSpeed: [0.5, 2] };
const ABOUT = { taming: 'how hard horses, dogs and cats are to tame (2 twice as many feeds)', horseSpeed: 'how fast horses run', boatSpeed: 'how fast boats go', cartSpeed: 'how fast minecarts roll on rails' };
export const schema = () => ({ type: 'object', additionalProperties: false, description: 'horses, boats and minecarts', properties: plainSchema(SPEC, ABOUT) });
export const repair = (out, ctx) => plainFields(out, ctx, key, SPEC);
export const catalog = ({ compact }) => [`## rides: taming 0.25-4, horseSpeed 0.5-2, boatSpeed 0.5-2, cartSpeed 0.5-2${compact ? '' : ' (1 as designed)'}`];
export const makerLines = () => ['rides: taming 0.25-4 (harder), horseSpeed 0.5-2, boatSpeed 0.5-2, cartSpeed 0.5-2'];
export const words = 'rides ride riding horse horses tame taming boat boats sail sailing minecart minecarts cart rail rails mount';
