// MIGRATION 'synced-choices' (layout 2 -> 3): graphics, keys and mouse, the stats overlay, the fold, the open sections of
// Settings and Cragmoor's look options were kept on one device only. Now they sync, one set for phones and one for
// computers (kit/prefs.js). Each keeps the time it was chosen, so between two devices the latest choice wins, not
// the device that updated last. The old records stay where they are.

import { deviceKind } from '../prefs.js';

const CHOICES = { platform: ['keys', 'stats', 'creases', 'folds'], games: ['graphics', 'opts'] };

export const syncedChoices = {
  id: 'synced-choices', title: 'Graphics, keys and screen choices sync too', from: 2, to: 3,
  async run({ vault, kind = deviceKind() }) {
    let moved = 0;
    for (const space of vault.spaces()) {
      for (const key of space === 'platform' ? CHOICES.platform : CHOICES.games) {
        const old = await vault.sync.recOf(`${space}/device/${key}`), name = `${space}/settings/${key}.${kind}`;
        if (!old || old.x || old.v == null || await vault.sync.recOf(name)) continue;
        await vault.sync.applyCloud(name, { v: old.v, at: old.at || 0 }, true);
        if (JSON.stringify(vault.get(space, 'settings', `${key}.${kind}`)) !== JSON.stringify(old.v)) throw new Error(`${name} was not kept`);
        moved++;
      }
    }
    return { moved };
  },
};
