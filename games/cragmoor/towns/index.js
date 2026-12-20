// Living towns (games/cragmoor/towns/): villages, towns and cities that live and change. Villagers keep their
// days (work, meals, the tavern, festivals, their own beds), builders mend what's broken and put up what the
// town needs as it grows (or it declines when times are hard), settlers come back to ruins and found hamlets,
// traders and bandits walk the roads, prices follow what the town has, and a villager who likes you will build
// for you or do you a favour. Imported once by game.js; each part registers its own system with the scheduler
// (sched.js: small budgets, deferrable, only the towns near a player; a far town is a summary caught up when
// someone comes back) and its saved data (store.js). The world recipe's towns section sets it all
// (recipe/sections/towns.js). Tests: tools/tests/bots/cragmoor-towns.mjs, browser/cragmoor-towns.cjs.
//
// | File | What it is |
// |---|---|
// | `store.js` | What towns keep (S.towns with the world), the recipe's settings, seeded rolls, history lines |
// | `places.js` | Which towns are lively near the players, their summaries, their buildings' boxes |
// | `damage.js` | Blocks broken in a town's buildings, remembered as they were (never a player's own) |
// | `plans.js` | What builders put up: the era's buildings, cottages, farms, pens, wells, towers, walls, bridges, roads |
// | `work.js` | The builders: work earned by daylight, materials fetched, blocks put up one by one; far towns catch up |
// | `grow.js` | A town's days: food, safety, trade; growing, declining, babies, settlers, ruins mended, hamlets |
// | `people.js` | Who lives there now: families of new houses, children at play, empty houses |
// | `life.js` | Villagers' days: work by trade, meals, the tavern, bed, worship, rain, festivals, guards, waves |
// | `trade.js` | Markets that follow the town's stock, and your standing (reputation) and its discount |
// | `roads.js` | Travelling traders and bandits on the roads between towns |
// | `deals.js` | Commissions and favours through the conversation, and marking the spot |
// | `board.js` | Towns' history in the talk's event log, and the noticeboard by the square |
// | `sync.js` | Playing together: guests' deals to the host, the towns' summary to guests |

import { system } from '../sched.js';
import { S } from '../state.js';
import { feat } from '../goals.js';
import { talk as villagerTalk } from '../villagers.js';
import { useHooks } from '../actions.js';
import { TW, settings, DEFAULTS, today, now, cleanTowns, hashOf } from './store.js';
import { lively, placesDebug, townOf, inTown } from './places.js';
import { noteTownChange, repairsOf, stats as damageStats } from './damage.js';
import { KINDS, BUILDS, planFor } from './plans.js';
import { tickWork, startJob, relOps, stats as workStats, workDebug, RATE } from './work.js';
import { tickGrow, stepDay, catchUp, stats as growStats, growDebug } from './grow.js';
import { tickPeople } from './people.js';
import { tickLife, stats as lifeStats, lifeDebug, festivalToday, hooks as lifeHooks } from './life.js';
import { adjustOffers, noteTrade, reputation, discountOf, catOf } from './trade.js';
import { tickRoads, stats as roadStats } from './roads.js';
import { tickDeals, useMark, priceOf, billFor, beginBuild, CHORES, stats as dealStats } from './deals.js';
import { tickBoards, useBoard, boardPages, tell } from './board.js';
import { tickTownSync, townMessages } from './sync.js';

villagerTalk.adjust = adjustOffers;
villagerTalk.traded = noteTrade;
useHooks.push((hit) => useMark(hit), (hit) => useBoard(hit));
lifeHooks.harvest = (m) => { const t = S.towns?.t?.[m.village]; if (t) t.stock.food = Math.min(2, t.stock.food + 0.01); };

// Systems: the host's towns (a few ms at most, mostly far less: bots/cragmoor-towns.mjs times each). A world
// whose recipe turns living towns off (the Plain preset) doesn't run them at all: towns stay as they were made.
const townsOn = () => { const s = settings(); return s.life > 0 || s.repair > 0 || s.growth > 0 || s.decline > 0 || s.settlers > 0 || !!s.commissions || s.traders > 0 || s.bandits > 0 || !!s.festivals; };
system('townLife', { order: 401, budget: 0.3, tick: (dt) => tickLife(dt) });
system('towns', { order: 402, budget: 0.3, defer: true, when: townsOn, tick: (dt) => { lively(dt); tickGrow(dt); tickBoards(dt); tickPeople(dt); } });
system('townWork', { order: 403, budget: 0.4, defer: true, when: townsOn, tick: (dt) => tickWork(dt) });
system('townRoads', { order: 404, budget: 0.1, defer: true, when: townsOn, tick: (dt) => tickRoads(dt) });
system('townDeals', { phase: 'frame', order: 337, budget: 0.1, tick: (dt) => { tickDeals(dt); tickTownSync(dt); } });

// Achievements (games.js): something built for you; a town building something new
feat('commission', () => (S?.stats?.commissions || 0) > 0);
feat('boomtown', () => Object.values(S?.towns?.t || {}).some((t) => t.adds.some((a) => a.done)));

export const townsDebug = {
  get S() { return S; }, get TW() { return TW(); }, settings, DEFAULTS, today, now, cleanTowns, hashOf,
  lively, places: placesDebug, townOf, inTown, noteTownChange, repairsOf, damageStats, KINDS, BUILDS, planFor,
  tickWork, startJob, relOps, workStats, work: workDebug, RATE, tickGrow, stepDay, catchUp, growStats, grow: growDebug, tickPeople,
  tickLife, lifeStats, life: lifeDebug, festivalToday, adjustOffers, noteTrade, reputation, discountOf, catOf, tickRoads, roadStats,
  tickDeals, useMark, priceOf, billFor, beginBuild, CHORES, dealStats, tickBoards, useBoard, boardPages, tell, townMessages,
};
