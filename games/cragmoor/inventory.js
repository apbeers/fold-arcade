// Carrying things: the bag (36 slots, the first 9 are the hotbar), the 4 armor slots,
// chests, and crafting. A slot is null or { id, n, dmg } (dmg = wear on tools/armor).
// Plain data throughout, so it saves as JSON.

import { ITEMS, RECIPES, stackSize, matches, BLOCKS, ENCH, isBlock } from './defs.js';

export const BAG = 36, HOTBAR = 9;

export function newBag() { return new Array(BAG).fill(null); }

// Two stacks that can go together: the same item, and the same kind (specimens and curios keep theirs in dmg);
// an enchanted thing never stacks.
export const sameKind = (a, b) => !!a && !!b && a.id === b.id && (a.dmg || 0) === (b.dmg || 0) && !a.ench && !b.ench;

// Put n of id into slots (hotbar first). Returns how many didn't fit. ench: an enchantment (enchant.js), kept
// on the stack; such a stack never joins another.
export function addItem(slots, id, n = 1, dmg = 0, ench = null) {
  const max = ench ? 1 : stackSize(id);
  if (max > 1) {
    for (const s of slots) {
      if (n <= 0) break;
      if (s && s.id === id && (s.dmg || 0) === (dmg || 0) && !s.ench && s.n < max) { const k = Math.min(n, max - s.n); s.n += k; n -= k; }
    }
  }
  for (let i = 0; i < slots.length && n > 0; i++) {
    if (!slots[i]) { const k = Math.min(n, max); slots[i] = ench ? { id, n: k, dmg, ench } : { id, n: k, dmg }; n -= k; }
  }
  return n;
}

// How many items matching `want` (id or tag) the slots hold.
export function countItem(slots, want) {
  let n = 0;
  for (const s of slots) if (s && matches(want, s.id)) n += s.n;
  return n;
}

// Take n matching items; returns true if there were enough (nothing taken otherwise).
export function removeItem(slots, want, n) {
  if (countItem(slots, want) < n) return false;
  for (let i = slots.length - 1; i >= 0 && n > 0; i--) {
    const s = slots[i];
    if (!s || !matches(want, s.id)) continue;
    const k = Math.min(n, s.n);
    s.n -= k; n -= k;
    if (!s.n) slots[i] = null;
  }
  return true;
}

// Take one from slot i (the one in your hand, say). Returns what it was, or null.
export function takeOne(slots, i) {
  const s = slots[i];
  if (!s) return null;
  if (!--s.n) slots[i] = null;
  return s.ench ? { id: s.id, n: 1, dmg: s.dmg || 0, ench: s.ench } : { id: s.id, n: 1, dmg: s.dmg || 0 };
}

// Recipes, with whether you can make each right now. stations: Set of 'bench' / 'forge'.
export function recipeList(slots, stations) {
  return RECIPES.map((r, i) => ({
    i, r,
    here: !r.at || stations.has(r.at),
    have: r.ins.every(([w, n]) => countItem(slots, w) >= n),
  }));
}

export function craft(slots, r) {
  if (!r.ins.every(([w, n]) => countItem(slots, w) >= n)) return false;
  // Check the result fits before taking anything (or it fits in a slot freed by the ingredients).
  const trial = slots.map((s) => (s ? { ...s } : null));
  for (const [w, n] of r.ins) removeItem(trial, w, n);
  if (addItem(trial, r.out, r.n, r.dmg || 0) > 0) return false;
  for (let i = 0; i < slots.length; i++) slots[i] = trial[i];
  return true;
}

// How many uses a tool or armor piece has (a Sturdy one twice as many), or 0.
export const maxWear = (s) => { const it = s && ITEMS[s.id]; return (it?.tool?.dur || it?.armor?.dur || 0) * (ENCH[s?.ench]?.dur || 1); };

// Wear a tool or armor piece by one use; returns true if it broke.
export function wear(slots, i) {
  const s = slots[i];
  const max = maxWear(s);
  if (!max) return false;
  s.dmg = (s.dmg || 0) + 1;
  if (s.dmg >= max) { slots[i] = null; return true; }
  return false;
}

export function durability(s) {
  const max = maxWear(s);
  return max ? 1 - (s.dmg || 0) / max : null;
}

// Armor points (0..20): each point takes 4% off damage. A Warded piece gives 2 more.
export function armorPoints(armor) {
  return armor.reduce((a, s) => a + (s ? ITEMS[s.id].armor.points + (ENCH[s.ench]?.armor || 0) : 0), 0);
}

export const isBlockItem = (id) => isBlock(id) && !!BLOCKS[id]?.place;
