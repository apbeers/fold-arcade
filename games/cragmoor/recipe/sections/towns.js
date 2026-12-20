// Recipe section 'towns': living towns (games/cragmoor/towns/): how detailed villagers' days are, how fast towns
// mend what's broken, grow and decline, how often settlers come back to ruins and found hamlets, whether
// villagers take commissions (and how friendly you must be first), traders and bandits on the roads, how much
// prices move with what a town has, and seasonal festivals.
// One section of the world recipe (recipe/sections/index.js gathers them; recipe.js builds the whole format
// from them). All of it is read as the game runs ('live'); nothing here touches world generation, so a
// recipe without it makes exactly the same world.

import { num, numberIn, boolOf, isObj } from '../util.js';

export const key = 'towns';
export const order = 106;
export const existing = 'live';      // read as the game runs (towns/store.js settings())
export const homes = ['repair', 'growth', 'decline', 'settlers', 'commissions', 'bandits', 'traders', 'economy', 'festivals'];
// (the same as towns/store.js DEFAULTS: bots/cragmoor-towns.mjs checks)
export const defaults = () => ({ life: 1, repair: 1, growth: 1, decline: 1, settlers: 1, commissions: true, trust: 3, traders: 1, bandits: 0, economy: 1, festivals: true });
const NUMS = { life: [0, 2], repair: [0, 3], growth: [0, 3], decline: [0, 3], settlers: [0, 3], trust: [0, 10], traders: [0, 3], bandits: [0, 3], economy: [0, 2] };
export const schema = () => ({ type: 'object', additionalProperties: false, description: 'living towns: villagers\' days, repairs, growth, settlers, commissions, roads, prices', properties: {
  life: num(0, 2, 'villagers\' days: 0 wander as before, 1 work, meals, tavern, bed, 2 the same with more of it'),
  repair: num(0, 3, 'how fast builders mend broken blocks in towns (0 never)'),
  growth: num(0, 3, 'how fast thriving towns grow: new houses, farms, stalls, babies (0 never)'),
  decline: num(0, 3, 'how readily struggling towns decline: families leave, fields go fallow (0 never)'),
  settlers: num(0, 3, 'how often settlers resettle ruins and found hamlets by roads (0 never)'),
  commissions: { type: 'boolean', description: 'friendly villagers build things and do favours for the player' },
  trust: num(0, 10, 'friendship (0-10) a villager needs before taking commissions'),
  traders: num(0, 3, 'travelling traders on the roads between towns (0 none)'),
  bandits: num(0, 3, 'bandits on the roads, fought by town guards (0 none)'),
  economy: num(0, 2, 'how much prices follow shortages and what you sell (0 fixed)'),
  festivals: { type: 'boolean', description: 'towns hold a festival on the first day of each season' },
} });
export function before(r) {
  if (r.towns != null && !isObj(r.towns)) r.towns = r.towns === false || r.towns === 'off' || r.towns === 'still' ? { life: 0, repair: 0, growth: 0, decline: 0, settlers: 0, traders: 0 } : {};
}
export function repair(out, ctx) {
  const { sec, notes, D } = ctx;
  const Tw = sec.towns, DT = D.towns;
  for (const [k, range] of Object.entries(NUMS)) out.towns[k] = numberIn(Tw[k], DT[k], range, `towns.${k}`, notes);
  out.towns.commissions = boolOf(Tw.commissions, DT.commissions, 'towns.commissions', notes);
  out.towns.festivals = boolOf(Tw.festivals, DT.festivals, 'towns.festivals', notes);
  for (const k of Object.keys(Tw)) if (!(k in DT)) notes.push(`towns.${k} isn't a towns setting, so it was left out`);
}
export const catalog = ({ compact }) => [`## towns: life 0-2, repair/growth/decline/settlers 0-3, commissions true/false, trust 0-10, traders/bandits 0-3, economy 0-2, festivals${compact ? '' : ' (living towns: villagers\' days, mending, growing, settlers, roads, prices)'}`];
export const makerLines = () => ['towns: growth/decline/settlers/repair 0-3, bandits 0-3, commissions, festivals'];
// The world maker's router (maker/route.js): words that mean a request is about this section, besides its own.
export const words = 'town living grow growth decline settler bandit festival commission mend repair thrive';
