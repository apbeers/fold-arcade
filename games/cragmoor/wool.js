// Cragmoor: Sheep and wool. Shears take a sheep's wool (it grows back), a dye colours a sheep, and the
// host's world ticks the regrowth. Wool, carpets, beds and dyes themselves are in defs.js (COLORS).

import { COLORS, WOOL0, I, ITEMS, B, BLOCKS } from './defs.js';
import { MOBS } from './mobs.js';
import { removeItem, wear } from './inventory.js';
import { S, R, T, toast } from './state.js';
import { dropLoose } from './farm.js';
import { tune } from './tune.js';

export const REGROW = 120;          // seconds for shorn wool to grow back

// Shears or a dye in hand, used on a sheep. Returns true when it did something.
export function useOnSheep(m, slot, k) {
  const it = ITEMS[slot.id];
  if (m.baby > 0) return false;
  if (slot.id === I.shears) {
    if (m.shorn) { toast('Its wool hasn’t grown back yet'); return true; }
    if (T.guest) T.s.send('sheep', { id: m.id, op: 'shear' }, 0);
    else shear(m);
    if (!S.creative && wear(S.player.inv, S.player.hand)) toast('Your shears broke', '#ff9a8a');
    k.sound.tone({ freq: 2400, to: 1800, dur: 0.04, type: 'square', vol: 0.04 });
    k.sound.tone({ freq: 2400, to: 1800, dur: 0.04, type: 'square', vol: 0.04, delay: 0.12 });
    return true;
  }
  if (it?.dye != null) {
    if (m.color === it.dye) { toast(`It’s already ${COLORS[it.dye][1].toLowerCase()}`); return true; }
    if (T.guest) T.s.send('sheep', { id: m.id, op: 'dye', color: it.dye }, 0);
    else m.color = it.dye;
    m.kept = true;
    if (!S.creative) removeItem(S.player.inv, slot.id, 1);
    R?.burst(m.x, m.y + m.h, m.z, BLOCKS[WOOL0 + it.dye].side, 10, 1.5);
    toast(`A ${COLORS[it.dye][1].toLowerCase()} sheep!`, '#ffe28a');
    k.sound.play('select');
    return true;
  }
  return false;
}

// Host side: take the wool (1 to 3, in the sheep's colour) and drop it beside the sheep.
export function shear(m) {
  if (!MOBS[m.type]?.woolly || m.shorn) return;
  m.shorn = true; m.woolT = REGROW; m.kept = true;
  dropLoose(WOOL0 + (m.color || 0), m.x, m.y + 0.8, m.z, 1 + Math.floor(Math.random() * 3));
}

// Host side, every step: shorn sheep grow their wool back.
export function tickWool(dt) {
  const rate = tune('nature', 'wool');                 // (the world's nature: recipe.js)
  for (const m of S.mobs) if (m.shorn && (m.woolT -= dt * rate) <= 0) { m.shorn = false; m.woolT = 0; }
}
