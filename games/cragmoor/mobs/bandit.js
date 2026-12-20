// Creatures: bandits. Highwaymen who wait on the roads between towns in worlds whose recipe allows them
// (towns.bandits; towns/roads.js brings them out near players and sends the nearest town's guards after them).
// Never spawned at night like monsters; they come and go with the roads. Peaceful players are spared, as from
// any monster (harmPlayer).
// One file of the creature registry (mobs/README.md): mobs.js puts every file's `mobs` into MOBS by `order`.
import { I } from '../defs.js';
import { soldierModel } from './_soldier.js';

export const order = 1450;

export const mobs = {
  bandit: { name: 'Bandit', hostile: true, hp: 16, w: 0.3, h: 1.85, speed: 2.4, dmg: 2.5, reach: 1.6, drops: [[I.coin, 1, 4], [I.bread, 0, 1]],
    model: soldierModel('#3a3226', '#5a2a1e', '#2a2620', '#3a2e22', '#c89670') },
};
