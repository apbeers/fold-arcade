// Recipe section 'survival': how hard surviving is. A difficulty (easy, normal, hard, brutal) that scales the
// fine controls, and the fine controls: monsters' damage and health, how fast you get hungry and heal, falls,
// drowning, hazards, starving, how far monsters notice you, which animals fight back, what you drop when you
// die, how you come back, and how dark it must be for monsters. All read as the game runs (tune.js), so a
// change applies at once. Its default is in recipes/base.js; a recipe without it plays exactly as before.

import { plainFields, plainSchema } from '../util.js';

// What each difficulty multiplies the fine controls by (tune.js surv): normal leaves them as they are.
export const DIFFICULTY = {
  easy: { monsterDamage: 0.5, monsterHealth: 0.75, hunger: 0.5, regen: 1.5, aggression: 0.75 },
  normal: {},
  hard: { monsterDamage: 1.5, monsterHealth: 1.5, hunger: 1.5, regen: 0.75, aggression: 1.5 },
  brutal: { monsterDamage: 2, monsterHealth: 2, hunger: 2, regen: 0.5, aggression: 2 },
};

export const key = 'survival';
export const order = 72;
export const existing = 'live';      // read as the game runs (tune.js: player.js, mobs.js)
export const homes = ['difficulty', 'monsterDamage', 'monsterHealth', 'hunger', 'regen', 'fallDamage', 'drowning', 'hazards', 'starvation', 'aggression', 'fightBack', 'deathDrops', 'respawnHealth', 'respawnFood', 'respawnAt', 'spawnLight'];
export const SPEC = {
  difficulty: Object.keys(DIFFICULTY),
  monsterDamage: [0, 4], monsterHealth: [0.25, 4], hunger: [0, 3], regen: [0, 3], fallDamage: [0, 3], drowning: [0, 3], hazards: [0, 3],
  starvation: ['hurts', 'kills', 'off'], aggression: [0.25, 3], fightBack: ['designed', 'all', 'none'],
  deathDrops: ['all', 'half', 'keep'], respawnHealth: [1, 20], respawnFood: [1, 20], respawnAt: ['bed', 'spawn'], spawnLight: [0, 15],
};
const ABOUT = {
  difficulty: 'scales monsters\' damage and health, hunger, healing and how far monsters notice you: easy, normal, hard, brutal',
  monsterDamage: 'how hard monsters hit (1 as designed)', monsterHealth: 'how much health monsters have',
  hunger: 'how fast you get hungry (0 never)', regen: 'how fast health comes back when fed (0 never)',
  fallDamage: 'how much falls hurt (0 never)', drowning: 'how fast air runs out under water (0 never)', hazards: 'how much lava, magma and cactus hurt',
  starvation: 'an empty belly: hurts (down to half a heart), kills, or off', aggression: 'how far away monsters notice and chase you',
  fightBack: 'animals you hit: as designed (wild dogs and cats bite back, others run), all fight back, or none',
  deathDrops: 'what you drop when you die: all, half of each stack, or keep everything', respawnHealth: 'health when you come back (20 full)',
  respawnFood: 'food when you come back (20 full)', respawnAt: 'where you come back: your bed (if you have one) or the world\'s start',
  spawnLight: 'monsters appear where light is at most this (5 as designed; 0 only pitch dark, 15 anywhere)',
};
export const schema = () => ({ type: 'object', additionalProperties: false, description: 'how hard surviving is', properties: plainSchema(SPEC, ABOUT) });
export function before(r) {
  if (typeof r.survival === 'string') r.survival = { difficulty: r.survival };   // "survival": "hard"
}
export const repair = (out, ctx) => plainFields(out, ctx, key, SPEC);
export const catalog = ({ compact }) => [`## survival: difficulty easy|normal|hard|brutal, monsterDamage 0-4, monsterHealth 0.25-4, hunger 0-3, regen 0-3, fallDamage 0-3, drowning 0-3, hazards 0-3, starvation hurts|kills|off, aggression 0.25-3, fightBack designed|all|none, deathDrops all|half|keep, respawnHealth 1-20, respawnFood 1-20, respawnAt bed|spawn, spawnLight 0-15${compact ? '' : ' (1 as designed; difficulty scales the numbers)'}`];
export const makerLines = () => ['survival: difficulty easy/normal/hard/brutal, monsterDamage 0-4, monsterHealth, hunger 0-3 (food runs out faster), regen 0-3, fallDamage, drowning, starvation hurts/kills/off, deathDrops all/half/keep, respawnAt bed/spawn'];
export const words = 'survival survive difficulty difficult hard harsh brutal tough easy gentle forgiving deadly danger dangerous hunger hungry starve starving food scarce damage health heal die death dying respawn lives';
