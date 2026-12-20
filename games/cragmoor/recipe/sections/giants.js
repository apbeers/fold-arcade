// Recipe section 'giants': really big builds, from large to colossal (land 4 and later, gen/giants.js).
// One section of the world recipe (recipe/sections/index.js gathers them; recipe.js builds the whole format
// from them): its defaults, schema, repair, catalog lines, the world maker's line, the land settings it
// makes, and `existing`: what changing it means for a world already made (recipe/sections/_example.js).

import { GIANT_KINDS, GIANT_ABOUT } from '../../gen/giants.js';
import { weights, num, isObj, toNum, toBool, numberIn, sizeWord } from '../util.js';
import { giantKey, giantsFromWords } from '../parts.js';

export const key = 'giants';
export const order = 120;
export const orders = { schema: 105, makerSchema: 45 };
export const existing = 'locked';   // planned from the seed with the land
export const lockedWhy = 'Giant builds are planned from the seed with the land: changed, they would move in land already made.';
export const homes = [];
export const defaults = () => ({ amount: 0, scale: 2, kinds: {} });
export const schema = () => ({ type: 'object', additionalProperties: false, description: 'really big builds, from large to colossal (new worlds)', properties: {
  amount: num(0, 3, 'how many (0 none, 1 some, 3 lots)'),
  scale: { type: 'integer', minimum: 1, maximum: 3, description: 'how big: 1 large, 2 huge, 3 colossal' },
  kinds: weights(GIANT_KINDS, 3, `which, by weight (0 never, 1 some, 3 most): ${GIANT_KINDS.map((k) => `${k} (${GIANT_ABOUT[k]})`).join('; ')}`),
} });
// "giants": true / 2 / "a colossal castle and pyramids" / ["castle", "ship"]: made a group first
export function before(r) { if (r.giants != null && !isObj(r.giants)) r.giants = giantsFromWords(r.giants); }
// { amount, scale, kinds }, from numbers, words or a list of kinds
export function repair(out, ctx) {
  const Gi = ctx.sec.giants, notes = ctx.notes;
  if (!isObj(Gi) || !Object.keys(Gi).length) return;
  const D = ctx.D.giants;
  let kinds = Gi.kinds ?? Gi.kind;
  if (typeof kinds === 'string' || Array.isArray(kinds)) kinds = giantsFromWords(kinds).kinds;
  const k = {};
  if (isObj(kinds)) for (const [name, w] of Object.entries(kinds)) {
    const key = giantKey(name);
    if (!key) { notes.push(`giants.kinds: "${name}" isn't a giant the game builds (${GIANT_KINDS.join(', ')}), so it was left out`); continue; }
    let n = toNum(w);
    if (n == null) n = toBool(w) ? 1 : 0;
    if (n > 3 || n < 0) { notes.push(`giants.kinds: ${key} ${n} is outside 0 to 3: set to ${Math.max(0, Math.min(3, n))}`); n = Math.max(0, Math.min(3, n)); }
    if (n > 0) k[key] = Math.round(Math.max(k[key] || 0, n) * 100) / 100;
  } else if (kinds != null) notes.push('giants.kinds should be giants and their weights, like { "citadel": 1 }: every kind');
  let scale = Gi.scale ?? Gi.size;
  if (typeof scale === 'string' && toNum(scale) == null) { const w = sizeWord(scale); scale = w == null ? undefined : w >= 3.5 ? 3 : w >= 2.5 ? 2 : 1; }
  out.giants.scale = Math.round(numberIn(scale, D.scale, [1, 3], 'giants.scale', notes));
  // kinds named but no amount: some of them; an amount and no kinds: every kind
  const amount = Gi.amount ?? Gi.count ?? Gi.many;
  out.giants.amount = numberIn(amount, Object.keys(k).length ? 1 : D.amount, [0, 3], 'giants.amount', notes);
  if (out.giants.amount > 0 && !Object.keys(k).length) for (const g of GIANT_KINDS) k[g] = 1;
  out.giants.kinds = Object.fromEntries(GIANT_KINDS.filter((g) => k[g]).map((g) => [g, k[g]]));
  for (const key of Object.keys(Gi)) if (!['kinds', 'kind', 'scale', 'size', 'amount', 'count', 'many'].includes(key)) notes.push(`giants.${key} isn't a giants setting, so it was left out`);
}
export const catalog = ({ compact }) => [compact ? `## giants: amount 0-3, scale 1 large|2 huge|3 colossal, kinds { ${GIANT_KINDS.join('|')}: 0-3 }` : `## giants (really big builds): amount 0-3 (0 none), scale 1 large|2 huge|3 colossal, kinds { kind: 0-3 }: ${GIANT_KINDS.map((k) => `${k} (${GIANT_ABOUT[k]})`).join(', ')}`];
export function compact(s) { if (s.properties.giants) s.properties.giants.properties.kinds = { type: 'object', propertyNames: { enum: GIANT_KINDS }, additionalProperties: { type: 'number', minimum: 0, maximum: 3 } }; }
export function gen(r, g) {
  const gi = r.giants;
  if (g.v >= 4 && gi?.amount > 0 && Object.keys(gi.kinds || {}).length) g.giants = { k: { ...gi.kinds }, n: gi.amount, s: gi.scale };
}
export function fromGen(g, r, D) {
  if (g.v >= 4) r.giants = g.giants ? { amount: g.giants.n, scale: g.giants.s, kinds: { ...g.giants.k } } : { ...JSON.parse(JSON.stringify(D.giants)), scale: r.giants?.scale ?? 2 };
}
export const makerLines = () => [`giants (really big builds): amount 0-3, scale 1 large/2 huge/3 colossal, kinds: ${GIANT_KINDS.map((k) => `${k} (${GIANT_ABOUT[k]})`).join(', ')}`];
// The world maker's router (maker/route.js): words that mean a request is about this section, besides its own.
export const words = 'giant huge colossal enormous massive great towering titan statue citadel castle wall colosseum arena';
// Lines added to the maker's rules when this section is in its prompt.
export const makerHints = () => ['Giant, huge or colossal buildings (a giant castle, colossal statues, a great wall) go in giants, with scale 2 or 3.'];
