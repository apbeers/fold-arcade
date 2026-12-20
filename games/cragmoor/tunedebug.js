// Cragmoor: what the tests need to see the world's tuning at work (tune.js; bots/cragmoor-tuning.mjs reads it as
// _debug.tuning): the game's own functions that read the recipe's survival, nature, collecting, loot, rides
// and goals settings, gathered in one place so game.js carries one line for them.

export { tune, surv, weightOf } from './tune.js';
export { updateSurvival, die, respawn } from './player.js';
export { spawnMob, feed } from './mobs.js';
export { plantGrower, tickSoil, cropKind } from './farm.js';
export { catchTable } from './fishing.js';
export { chestLoot, lootGroup } from './structures.js';
export { goalList, nextGoal, tickGoals, GOALS } from './goals.js';
