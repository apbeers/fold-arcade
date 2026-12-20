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
// | `sheet.js` | A character's fact sheet: everything they may say, built when you talk to them |
// | `where.js` | Asking about the real world: places, trades and directions from the actual map |
// | `marks.js` | Places villagers marked on your map (the big map draws them) |
// | `actions.js` | What a villager may do in a conversation (mark, point the way, trade, task, give, walk with you), checked first |
// | `reply.js` | The game's own replies and suggestions (instant, and whenever there's no model) |
// | `model.js` | The on-phone model wording a reply: prompt, schema, streaming, repair |
// | `convo.js` | The conversation over the game (the reader's 'chat' mode): suggestions, typing, controller, keys |
// | `clues.js` | The story's leads, spread by word of mouth and plainer the longer you're stuck; the journal's "What I've heard" |
// | `asks.js` | What a town needs after a fire, a raid, a storm or a dry spell (a task to help) |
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
import { meKey, TK, settings, now, DEFAULTS } from './store.js';
import { eventText, newsLine } from './lines.js';
import { openChat, convoDebug, stats as convoStats } from './convo.js';
import { tickWalks, checkAction, runAction, actionsDebug, stats as actionStats } from './actions.js';
import { sheetOf, sheetText } from './sheet.js';
import { askWhere, placesKnown } from './where.js';
import { modelDebug, repairReply, partialSay, replyMessages, replySchema } from './model.js';
import { gameReply, gameSuggestions } from './reply.js';
import { markList, addMark } from './marks.js';
import { talk as villagerTalk } from '../villagers.js';
import { tickClues, confirmHeard, cluesDebug, stats as clueStats } from './clues.js';
import './asks.js';
import { feat } from '../goals.js';

// What the watchers found that bonds need to know
hooks.bond = (m, what) => noteBond(m, what);
hooks.helped = (giver) => { const i = giver.lastIndexOf('#'); noteBond({ village: giver.slice(0, i), house: +giver.slice(i + 1) }, 'help'); };
hooks.harmed = (ev, animal) => { const tn = ev.tn; if (tn && ev.w) townBond(tn, ev.w, 'harm', 0.4); void animal; };

villagerTalk.chat = openChat;           // using a villager opens a conversation (player.js)

const player = () => !T?.dedicated;
// A world whose recipe keeps villagers quiet (the Plain preset) doesn't run what talking needs at all.
const said = (k) => S?.recipe?.talk?.[k] ?? DEFAULTS[k];
let heardT = 0;
system('talkLocal', { phase: 'frame', order: 330, budget: 0.1, tick: (dt) => { watchLocal(dt); tickSync(dt); if ((heardT -= dt) <= 0) { heardT = 2; confirmHeard(); } } });
system('barks', { phase: 'frame', order: 335, budget: 0.2, when: () => player() && said('chattiness') > 0, tick: (dt) => tickBarks(dt) });
system('talkWatch', { order: 405, budget: 0.2, defer: true, when: () => said('chattiness') > 0 || said('gossip') > 0 || said('hints') > 0, tick: (dt) => watchWorld(dt) });
system('walks', { order: 407, budget: 0.05, tick: (dt) => tickWalks(dt) });   // villagers walking with you
system('clues', { order: 408, budget: 0.1, defer: true, when: () => said('hints') > 0, tick: (dt) => tickClues(dt) });   // the story's leads, by word of mouth
// Achievements (games.js): a first chat, a friend, a lead heard
const myBonds = () => (S?.talk?.bonds?.[meKey()]) || {};
feat('chatty', () => Object.values(myBonds()).some((b) => b.n > 0));
feat('friend', () => Object.values(myBonds()).some((b) => b.f >= 3));
feat('rumour', () => (S?.heard || []).length > 0);
system('gossip', { order: 406, budget: 0.3, defer: true, when: () => said('gossip') > 0, tick: (dt) => tickGossip(dt, 0.25) });

export { drawBarks, noteEvent, talkMessages };
// For the tests and _debug
export const talkDebug = {
  get TK() { return TK(); }, settings, now, meKey, events, eventText, newsLine, noteEvent, newsFor, knows, seeTowns, personOf, bondOf, noteBond, othersKnown, bark, bubbles,
  ev: eventsDebug, gossip: gossipDebug, gossipStats, barks: barksDebug, barkStats, bonds: bondsDebug, watchWorld, watchLocal, tickGossip, tickBarks, talkMessages,
  openChat, convo: convoDebug, convoStats, checkAction, runAction, actions: actionsDebug, actionStats, sheetOf, sheetText, askWhere, placesKnown,
  model: modelDebug, repairReply, partialSay, replyMessages, replySchema, gameReply, gameSuggestions, markList, addMark,
  clues: cluesDebug, clueStats, tickClues,
  get S() { return S; },
};
