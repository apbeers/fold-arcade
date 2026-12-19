// Goals for new players: a short path through the game, from the first log to the Cragmaw. Shown as the
// first Guide topic with ticks, a hint line on the HUD for the next one (Goal hints: a world's setting,
// off unless turned on in Create New World, Edit World or Options), and a toast
// when one is done. Progress is saved with the world (S.goals); what you've ever held is S.seen.

import { B, I, toolId } from './defs.js';
import { S, kk, toast } from './state.js';
import { saved } from './saved.js';

// Saved with the world (saved.js): goals done, things seen, kinds of block placed
for (const key of ['goals', 'seen', 'placedKinds']) saved(key, { fresh: () => ({}), clean: (v) => (v && typeof v === 'object' ? { ...v } : {}) });
// The HUD's "Goal: …" line, per world: off unless turned on (Create New World, Edit World, Options),
// for new worlds and for worlds from before it was a world's setting alike.
saved('goalHints', { fresh: () => false, clean: (v) => v === true });

const has = (...ids) => ids.some((id) => S.seen?.[id]);
export const GOALS = [
  ['wood', 'Get wood', 'Hold B on a tree trunk to chop it.', () => has(B.ashlog, B.pinelog)],
  ['planks', 'Make planks', 'Open Craft (SELECT) and make planks from a log.', () => has(B.ashplanks, B.pineplanks)],
  ['bench', 'Build a Workbench', 'Craft one from 4 planks and put it down.', () => S.placedKinds?.[B.workbench]],
  ['pick', 'Make a wooden pickaxe', 'Stand by your Workbench and open Craft.', () => has(toolId('pick', 1), toolId('pick', 2), toolId('pick', 3), toolId('pick', 4), toolId('pick', 5))],
  ['stone', 'Mine some stone', 'Dig down or find a cliff, and mine stone with the pickaxe.', () => has(B.rubble)],
  ['torch', 'Make a torch', 'A stick and coal make torches. Coal shows as black spots in stone.', () => has(B.torch)],
  ['eat', 'Eat something', 'Hold food and keep holding X until you have eaten it. Berries, crabapples and cooked meat all fill you up.', () => S.peaceful || (S.stats.eaten || 0) > 0],
  ['bed', 'Make a bedroll and sleep', 'Hide from animals for hide, then make a bedroll. Sleep in it at night.', () => !!S.bed],
  ['forge', 'Build a Forge', 'Eight rubble at a Workbench. It smelts ore and cooks food.', () => S.placedKinds?.[B.forge]],
  ['iron', 'Smelt iron', 'Mine iron ore (orange-brown spots) with a stone pickaxe and smelt it at the Forge.', () => has(I.iron)],
  ['farm', 'Plant a crop', 'Till grass with a hoe and plant seeds from grass tufts.', () => (S.stats.planted || 0) > 0],
  ['animal', 'Keep an animal', 'Feed an animal the food it likes. Tame a dog or cat with meat.', () => S.mobs.some((m) => m.kept || m.tame)],
  ['fish', 'Catch a fish', 'Make a rod (3 sticks, 2 silk) and fish in water.', () => (S.stats.fish || 0) > 0],
  ['map', 'Make a map', 'A compass and hide at a Workbench. Explore and find ruins.', () => has(I.map)],
  ['village', 'Find a village', 'Explore: villages have houses round a well and a bell. Trade with the villagers.', () => Object.values(S.found || {}).some((f) => f.k === 'village')],
  ['home', 'Make your home cozy', 'Craft furniture at a Workbench (a chair, a table, a lamp) and put it in your home.', () => (S.stats.decor || 0) > 0],
  ['bug', 'Catch a bug', 'Make a Bug Net (3 sticks, 3 silk) and swing it (X) at a butterfly by the flowers. See it in the Book tab.', () => (S.stats.bugs || 0) > 0],
  ['quest', 'Help a villager', 'Talk to a villager and Ask for a task: find a place, bring something or catch a bug. Your tasks are in the Book.', () => (S.quests?.done || 0) > 0],
  ['enchant', 'Enchant a tool', 'Find a wizard’s tower or make an Enchanting Table (a bookshelf, 4 crystal shards, 4 stone brick). Moorcoins and shards buy one upgrade.', () => (S.stats.enchanted || 0) > 0],
  ['heart', 'Beat the Cragmaw', 'Find a sunken vault and beat its guardian. Its heart makes the Heartblade.', () => has(I.mawheart, I.heartblade) || (S.peaceful && S.seenVaults?.length > 0)],
];

let checkT = 0;
// Every half second: note what you hold, and tick off goals that are done.
export function tickGoals(dt) {
  if ((checkT -= dt) > 0 || S.creative) return;
  checkT = 0.5;
  S.seen ||= {}; S.goals ||= {};
  for (const s of S.player.inv) if (s) S.seen[s.id] = 1;
  for (const s of S.player.armor || []) if (s) S.seen[s.id] = 1;
  for (const [id, name, , done] of GOALS) {
    if (S.goals[id]) { kk?.achieve?.(id); continue; }    // the arcade's achievements (games.js)
    if (!done()) continue;
    S.goals[id] = 1;
    toast(`Goal done: ${name}!`, '#8ff0a0');
    kk?.sound.play("select");
  }
}

export const nextGoal = () => GOALS.find(([id]) => !S.goals?.[id]);
export const goalsDone = () => GOALS.filter(([id]) => S.goals?.[id]).length;

// The Guide's first topic.
export function goalsText() {
  const n = goalsDone();
  if (S.creative) return 'Goals are for Survival and Peaceful. In Creative, build whatever you like!';
  const lines = [`${n} of ${GOALS.length} done.`];
  for (const [id, name, how] of GOALS) lines.push(S.goals?.[id] ? `✓ ${name}` : `○ ${name}: ${how}`);
  if (n === GOALS.length) lines.push('', 'Every goal done. The world is yours!');
  return lines.join('\n');
}
