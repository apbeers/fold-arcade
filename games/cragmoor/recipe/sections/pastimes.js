// Recipe section 'pastimes': travel between waystones (on or off, what it costs, roads' speed), towns'
// noticeboards and their bounties, how much fruit trees bear and whether dishes give buffs, and skills (on or
// off, how fast they grow): games/cragmoor/pastimes/. All read as the game runs, so a change applies at once.
// Nothing here touches world generation: a recipe without it plays with every pastime on, as designed.

import { num, isObj, toBool, numberIn, boolOf } from '../util.js';
import { DEFAULT_PASTIMES, PASTIME_RANGES } from '../../pastimes/settings.js';

export const key = 'pastimes';
export const order = 107;
export const existing = 'live';
// The world maker's router (maker/route.js): words that mean a request is about this section, besides its own.
export const words = 'travel waystone fast road noticeboard rumour bounty cook cooking dish food fruit orchard tree garden skill skills perk';
export const homes = ['fastTravel', 'travelCost', 'bounties', 'skillPace'];
export const defaults = () => ({ ...DEFAULT_PASTIMES });
// "pastimes": false turns them all off; true leaves them as designed
export function before(r) {
  if (r.pastimes != null && !isObj(r.pastimes)) {
    const b = toBool(r.pastimes);
    r.pastimes = b === false ? { fastTravel: false, boards: false, bounties: 0, fruit: 1, buffs: false, skills: false } : {};
  }
}
export const schema = () => ({ type: 'object', additionalProperties: false, description: 'travel, noticeboards, cooking and orchards, skills', properties: {
  fastTravel: { type: 'boolean', description: 'waystones take you to each other (off: they only mark the way)' },
  travelCost: num(0, 3, 'what travelling by waystone costs: 0 free, 1 as designed (food, and time passes), 3 dear'),
  roads: { type: 'boolean', description: 'paths, cobbles and flagstones speed up walkers and horses' },
  boards: { type: 'boolean', description: 'towns have noticeboards with rumours, requests and bounties' },
  bounties: num(0, 3, 'how many bounties a noticeboard offers and how well they pay: 0 none, 1 as designed, 3 lots'),
  fruit: num(0, 3, 'how much fruit trees bear: 0 none, 1 as designed, 3 lots'),
  buffs: { type: 'boolean', description: 'cooked dishes give small buffs (warm, swift, well fed, night sight)' },
  skills: { type: 'boolean', description: 'skills grow with use and give small perks' },
  skillPace: num(0.25, 3, 'how fast skills grow: 0.25 slow, 1 as designed, 3 fast'),
} });
// shorter for a small model's prompt: the keys, and a yes/no or a number each (the catalog line gives the ranges)
export function compact(s) { s.properties.pastimes = { type: 'object', propertyNames: { enum: Object.keys(DEFAULT_PASTIMES) }, additionalProperties: { type: ['boolean', 'number'] } }; }
export function repair(out, ctx) {
  const { sec, notes, D } = ctx;
  const Pa = sec.pastimes, DP = D.pastimes;
  for (const k of Object.keys(DP)) {
    if (typeof DP[k] === 'boolean') out.pastimes[k] = boolOf(Pa[k], DP[k], `pastimes.${k}`, notes);
    else out.pastimes[k] = numberIn(Pa[k], DP[k], PASTIME_RANGES[k], `pastimes.${k}`, notes);
  }
  for (const k of Object.keys(Pa)) if (!(k in DP)) notes.push(`pastimes.${k} isn't a pastimes setting, so it was left out`);
}
export const catalog = ({ compact }) => [`## pastimes: fastTravel true/false, travelCost 0-3, roads true/false, boards true/false, bounties 0-3, fruit 0-3, buffs true/false, skills true/false, skillPace 0.25-3${compact ? '' : ' (waystones, noticeboards, orchards and dishes, skills)'}`];
export const makerLines = () => ['pastimes: fastTravel, roads, boards, buffs, skills; travelCost, bounties, fruit 0-3; skillPace 0.25-3'];
