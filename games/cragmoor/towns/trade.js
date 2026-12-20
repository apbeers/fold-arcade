// Living towns: their markets and your standing. A town keeps a stock of food, wood, stone, ore and cloth
// (store.js; grow.js lets it drift back day by day, and its food follows the harvest): what it's short of costs
// more to buy and fetches more coins to sell it, what it has plenty of the other way round, and what you sell
// it piles up (sell a town forty fish and it wants fewer). How much prices move is the recipe's
// towns.economy (0: fixed prices, as before). Your standing in a town is every friendship you have there added
// up (talk/bonds.js): it takes coins off what you buy (up to 30%) and unlocks commissions (deals.js).
//
//   reputation(key, who)    a player's standing in town key: the sum of their friendships there
//   discountOf(key, who)    0..0.3
//   adjustOffers(m, list)   villagers.js talk.adjust: today's prices
//   noteTrade(m, offer)     villagers.js talk.traded: the town's stock after a trade

import { S } from '../state.js';
import { ITEMS, I } from '../defs.js';
import { TK, meKey } from '../talk/store.js';
import { settings, TW } from './store.js';

const C = I.coin;
const CATS = [['food', /grain|root|bread|pie|fish|trout|silverfin|darter|stew|berr|apple|egg|honey|cake|melon|mutton|beef|pork|chicken/], ['wood', /plank|log/], ['stone', /stone|rubble|brick|cobble|granite|marble/], ['ore', /coal|iron|copper|ore|shard|skyiron/], ['cloth', /wool|dye|carpet|bed|feather|hide/]];
const catCache = new Map();
export function catOf(id) {
  if (catCache.has(id)) return catCache.get(id);
  const key = ITEMS[id]?.key || '';
  const c = CATS.find(([, re]) => re.test(key))?.[0] || null;
  catCache.set(id, c);
  return c;
}
export function reputation(key, who = meKey()) {
  const b = TK().bonds?.[who];
  if (!b) return 0;
  let sum = 0;
  const pre = `${key}#`;
  for (const [vk, x] of Object.entries(b)) if (vk.startsWith(pre)) sum += x.f || 0;
  return sum;
}
export const discountOf = (key, who) => Math.max(0, Math.min(0.3, reputation(key, who) / 40));

export function adjustOffers(m, list) {
  const t = S?.towns?.t?.[m.village];
  if (!t) return list;
  const econ = settings().economy ?? 1, disc = discountOf(m.village);
  if (!econ && !disc) return list;
  return list.map((o) => {
    const [g, gn, w, wn, ...rest] = o;
    if (g === C && w !== C) {                     // you buy: dearer when they're short, cheaper with standing
      const s = t.stock[catOf(w)] ?? 1;
      return [g, Math.max(1, Math.round(gn * (1 + (1 - s) * 0.5 * econ) * (1 - disc))), w, wn, ...rest];
    }
    if (w === C && g !== C) {                     // you sell: they want more when they have plenty (or you sold lots)
      const cat = catOf(g), s = (t.stock[cat] ?? 1) + Math.min(1, (t.sold[cat] || 0) / 40);
      return [g, Math.max(1, Math.round(gn * (1 + (s - 1) * 0.5 * econ))), w, wn, ...rest];
    }
    return o;
  });
}
export function noteTrade(m, o) {
  const t = S?.towns?.t?.[m.village];
  if (!t || !o) return;
  const [g, gn, w] = o, c01 = (v) => Math.max(0, Math.min(2, v));
  if (w === C) { const cat = catOf(g); if (cat) { t.stock[cat] = c01(t.stock[cat] + 0.04 * Math.sqrt(gn)); t.sold[cat] = (t.sold[cat] || 0) + gn; } }
  else { const cat = catOf(w); if (cat) t.stock[cat] = c01(t.stock[cat] - 0.03); }
  t.rich = c01(t.rich + 0.01);
}
void TW;
