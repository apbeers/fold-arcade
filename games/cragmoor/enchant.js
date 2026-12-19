// Enchanting: at an Enchanting Table (block 124: found at the top of wizards' towers, or made at a workbench)
// a tool, weapon or piece of armor in your bag takes ONE upgrade (ENCH in defs.js), stored on its stack as
// slot.ench and shown in its name ("Keen Iron Pick") and by a shimmer on its icon:
//   Keen: tools mine faster · Sturdy: lasts twice as long · Sharp: swords and axes hit harder · Warded: armor
// Each costs Moorcoins and Crystal Shards. Enchanted things never stack. Only your own bag changes, so a
// guest enchants on their own phone. The table's screen is the trade screen's (villagers.js talk.enchant).

import { S, kk, toast, R } from './state.js';
import { ITEMS, I, ENCH, slotName } from './defs.js';
import { countItem, removeItem } from './inventory.js';
import { openScreen } from './screens.js';

export const ENCH_COST = { coins: 6, shards: 2 };
export const ENCH_ORDER = ['keen', 'sturdy', 'sharp', 'warded'];

// Can this stack take this enchantment?
export function canEnchant(slot, key) {
  const it = slot && ITEMS[slot.id];
  if (!it || slot.ench || !ENCH[key]) return false;
  const kind = it.tool?.kind;
  if (key === 'keen') return kind === 'pick' || kind === 'axe' || kind === 'shovel';
  if (key === 'sharp') return kind === 'sword' || kind === 'axe';
  if (key === 'warded') return !!it.armor;
  if (key === 'sturdy') return !!(it.armor?.dur || it.tool?.dur);
  return false;
}

export function openEnchanting() {
  openScreen(S, 'trade', { only: true, trader: { table: true, name: 'Enchanting Table' } });
  kk?.sound?.tone?.({ freq: 520, to: 880, dur: 0.25, type: 'sine', vol: 0.05 });
  return true;
}

// Put enchantment `key` on bag slot i. Returns true if it worked.
export function enchant(i, key) {
  const P = S.player, slot = P.inv[i];
  if (!canEnchant(slot, key)) { toast('That can’t take this upgrade'); return false; }
  if (countItem(P.inv, I.coin) < ENCH_COST.coins || countItem(P.inv, I.shard) < ENCH_COST.shards) {
    toast(`You need ${ENCH_COST.coins} Moorcoins and ${ENCH_COST.shards} Crystal Shards`, '#ffd08a');
    return false;
  }
  const was = slotName(slot);
  removeItem(P.inv, I.coin, ENCH_COST.coins);
  removeItem(P.inv, I.shard, ENCH_COST.shards);
  slot.ench = key;
  toast(`${was} is now ${slotName(slot)}!`, '#d8b8ff');
  S.stats.enchanted = (S.stats.enchanted || 0) + 1;
  kk?.achieve?.('enchanter');
  kk?.sound?.tone?.({ freq: 660, to: 1320, dur: 0.4, type: 'triangle', vol: 0.06 });
  R?.sparkle?.(P.x, P.y + 1.2, P.z);
  return true;
}

// The table's rows: which upgrade (left and right to change), then each thing in your bag that can take it.
export function enchantRows() {
  const ui = S.ui, P = S.player;
  ui.ench ||= 'keen';
  const e = ENCH[ui.ench];
  const rows = [{
    text: `Upgrade: ${e.name} (${e.what})`, value: '‹ change ›',
    change: (d) => { const n = ENCH_ORDER.length; ui.ench = ENCH_ORDER[(ENCH_ORDER.indexOf(ui.ench) + (d < 0 ? n - 1 : 1)) % n]; },
  }];
  const rich = countItem(P.inv, I.coin) >= ENCH_COST.coins && countItem(P.inv, I.shard) >= ENCH_COST.shards;
  P.inv.forEach((s, i) => {
    if (rows.length >= 10 || !canEnchant(s, ui.ench)) return;
    rows.push({
      text: `${e.name} ${slotName(s)}`.slice(0, 26), icon: [s.id, s.dmg || 0],
      value: rich ? `${ENCH_COST.coins}c ${ENCH_COST.shards} shards` : 'Need more',
      dim: !rich, action: true, change: () => enchant(i, ui.ench),
    });
  });
  if (rows.length === 1) rows.push({ text: 'Nothing in your bag can take this upgrade', value: '' });
  return rows;
}
