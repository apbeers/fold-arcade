// Villagers' talk: what a town needs after what happened to it. A fire or a raid there in the last few
// days: they ask for planks to mend things; a long dry spell: food to get by; a storm: torches to light the
// streets. It's in the villager's facts (sheet.js: "YOU NEED") and becomes a task (quests.js's own 'bring'
// kind) if you offer to help; the game's own reply asks for it too.

import { S } from '../state.js';
import { I, B } from '../defs.js';
import { TK, now, vkey } from './store.js';
import { providers } from './sheet.js';

const NEEDS = {
  fire: { id: () => B.ashplanks, n: 20, ask: 'The fire took half the woodshed. If you could spare 20 planks, we\'d be ever so grateful.', line: '20 planks to mend what the fire burned' },
  raid: { id: () => B.ashplanks, n: 16, ask: 'Those monsters smashed the fences. 16 planks would see us right.', line: '16 planks to mend fences after the monsters came' },
  drought: { id: () => I.bread, n: 6, ask: 'No rain for days and the crops are wilting. A few loaves of bread would help us through: six, say.', line: '6 bread to get through the dry spell' },
  storm: { id: () => B.torch, n: 12, ask: 'The storm blew out half the lanterns. A dozen torches would light us till they\'re mended.', line: '12 torches after the storm' },
};
providers.push((m, sh) => {
  if (!m?.village || ['survivor', 'curator', 'traveller', 'story'].includes(m.prof)) return;
  const t = now();
  for (const ev of TK().ev) {
    const need = NEEDS[ev.k];
    if (!need || t - ev.d > 3 || (ev.tn !== m.village && ev.k !== 'drought' && ev.k !== 'storm')) continue;
    if (ev.k === 'storm' && Math.hypot(ev.x - m.x, ev.z - m.z) > 200) continue;
    const id = need.id();
    if (!(id > 0)) continue;
    sh.requests.push({ line: need.line, ask: need.ask, quest: (v) => ({ giver: vkey(v), who: v.name || 'the villager', village: v.village, day: S.day || 0, coins: 6 + Math.floor(need.n / 4), kind: 'bring', id, n: need.n }) });
    return;
  }
});
