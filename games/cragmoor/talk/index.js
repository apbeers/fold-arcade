// Villagers' talk (games/cragmoor/talk/): villagers who know what happens in the world and talk about it.
// The game owns the facts; the on-phone model (when there is one) only words them. Imported once by game.js;
// each part registers its own system with the scheduler (sched.js) and its saved data (store.js).
//
// | File | What it is |
// |---|---|
// | `store.js` | What talk keeps (S.talk with the world, S.heard with the player), the clock, keys, seeded hashes, the recipe's settings |
// | `events.js` | The world's event log, fed by watching the game's state (fires, raids, storms, builds, bosses, story choices, deaths, finds, trades, harm) |
// | `gossip.js` | Who has heard what: witnesses first, then person to person in a town, then town to town with traders |
// | `bonds.js` | How each villager stands with each player (met, talks, gifts, help, harm, trades, friendship) |
// | `people.js` | Each villager's personality from the seed (manner, quirk, likes, dislikes, a secret, tale-teller), or the recipe's |
// | `lines.js` | The game's own words: events told, greetings, barks, and the scripted lines used without the model |
// | `barks.js` | Bubbles over heads as you pass, and overheard chatter |
// | `voice.js` | Optional voices (speechSynthesis), off by default |
// | `sync.js` | Playing together: the host's talk sent to guests, guests' deeds sent to the host |
//
// Recipe: recipe/sections/talk.js. Tests: tools/tests/bots/cragmoor-talk.mjs.

import { system } from '../sched.js';
import { S, T } from '../state.js';
import { watchLocal, watchWorld, hooks, eventsDebug, noteEvent, events } from './events.js';
import { tickGossip, gossipDebug, newsFor, knows, stats as gossipStats, seeTowns } from './gossip.js';
import { noteBond, bondOf, townBond, bondsDebug, othersKnown } from './bonds.js';
import { tickBarks, drawBarks, bark, barksDebug, bubbles, stats as barkStats } from './barks.js';
import { tickSync, talkMessages } from './sync.js';
import { personOf } from './people.js';
import { meKey, TK, settings, now } from './store.js';
import { eventText, newsLine } from './lines.js';

// What the watchers found that bonds need to know
hooks.bond = (m, what) => noteBond(m, what);
hooks.helped = (giver) => { const i = giver.lastIndexOf('#'); noteBond({ village: giver.slice(0, i), house: +giver.slice(i + 1) }, 'help'); };
hooks.harmed = (ev, animal) => { const tn = ev.tn; if (tn && ev.w) townBond(tn, ev.w, 'harm', 0.4); void animal; };

const player = () => !T?.dedicated;
system('talkLocal', { phase: 'frame', order: 330, budget: 0.1, tick: (dt) => { watchLocal(dt); tickSync(dt); } });
system('barks', { phase: 'frame', order: 335, budget: 0.2, when: player, tick: (dt) => tickBarks(dt) });
system('talkWatch', { order: 405, budget: 0.2, defer: true, tick: (dt) => watchWorld(dt) });
system('gossip', { order: 406, budget: 0.3, defer: true, tick: (dt) => tickGossip(dt, 0.25) });

export { drawBarks, noteEvent, talkMessages };
// For the tests and _debug
export const talkDebug = {
  get TK() { return TK(); }, settings, now, meKey, events, eventText, newsLine, noteEvent, newsFor, knows, seeTowns, personOf, bondOf, noteBond, othersKnown, bark, bubbles,
  ev: eventsDebug, gossip: gossipDebug, gossipStats, barks: barksDebug, barkStats, bonds: bondsDebug, watchWorld, watchLocal, tickGossip, tickBarks, talkMessages,
  get S() { return S; },
};
