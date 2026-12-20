// Community (games/cragmoor/community/): what players build together with the world's people. Your own town,
// founded with a Town Charter and grown from a hamlet to a town as villagers move in; towns' shared projects
// (a bridge, a lighthouse, a town hall, a statue, a harbour) that everyone gives materials to and the builders
// then put up; party roles and goals for friends playing together; and adding things to your world by
// describing them in the chat (a ghost to place, built at once in Creative or by a town's builders in
// Survival, with undo). It builds on living towns (towns/: an own town is a town of kind 'own', projects and
// additions are builders' jobs) and villagers' talk (talk/). Imported once by game.js; each part registers its
// system with the scheduler here and its saved data in store.js. The world recipe's community section sets it
// all (recipe/sections/community.js). Tests: bots/cragmoor-community.mjs, cragmoor-community-twophones.mjs,
// browser/cragmoor-community.cjs.
//
// | File | What it is |
// |---|---|
// | `store.js` | What community keeps (own towns, projects, the party, additions), the recipe's settings, sounds |
// | `pieces.js` | Building pieces of our own for builders: lighthouse, town hall, statue, harbour, hut, garden, lamp, ruin |
// | `owntown.js` | Your own town: the charter, homes, jobs and needs round its square, people moving in, growing it |
// | `projects.js` | Towns' shared projects: proposed, given to, built by the builders, the town's gain, the noticeboard |
// | `party.js` | Party roles, their perks and villagers' tasks; the party's goals; who's where |
// | `addplan.js` | Adding to the world, the plan: the model's prompt and schema, repairing a plan, a plan from plain words |
// | `addplace.js` | Adding to the world, the placing: the ghost preview, building it (or the builders' commission), undo |
// | `addchat.js` | The helper chat's Add to world tab |
// | `ui.js`, `townscreen.js`, `projscreen.js`, `partyscreen.js` | The screens: your town, town projects, the party |
// | `talk.js` | What villagers know and say about it all (talk/'s fact sheet, replies, events) |
// | `sync.js` | Playing together: guests' actions to the host, checked; the host's summary to guests |

import '../towns/index.js';
import { system } from '../sched.js';
import { S, T } from '../state.js';
import { useHooks } from '../actions.js';
import { I } from '../defs.js';
import { meKey } from '../talk/store.js';
import { OWN, PJ, PARTY, ADDED, settings, DEFAULTS, cleanOwn, cleanProjects, cleanParty, cleanAdded } from './store.js';
import './pieces.js';
import * as own from './owntown.js';
import * as projects from './projects.js';
import * as party from './party.js';
import * as plan from './addplan.js';
import * as place from './addplace.js';
import * as chat from './addchat.js';
import * as sync from './sync.js';
import './talk.js';
import { openTown } from './townscreen.js';
import { openProjects } from './projscreen.js';
import { openParty } from './partyscreen.js';
import { screenItems } from './ui.js';

useHooks.push((hit) => own.useCharter(hit));

// Systems: the host's own towns and projects (small, deferrable: bots/cragmoor-community.mjs times each), each
// phone's party perks and placing, and the messages playing together
// (a world whose recipe turns them off, like the Plain preset, doesn't run them at all)
const on = (k) => S?.recipe?.community?.[k] ?? DEFAULTS[k];
system('ownTowns', { order: 405, budget: 0.3, defer: true, when: () => !!on('charters'), tick: (dt) => own.tickOwn(dt) });
system('projects', { order: 406, budget: 0.2, defer: true, when: () => on('projects') > 0, tick: (dt) => projects.tickProjects(dt) });
system('party', { phase: 'frame', order: 338, budget: 0.1, when: () => !!on('roles'), tick: (dt) => party.tickParty(dt) });
system('addWorld', { phase: 'frame', order: 339, budget: 0.5, defer: true, tick: () => place.tickAdd() });
system('commSync', { phase: 'frame', order: 341, budget: 0.1, tick: (dt) => sync.tickCommSync(dt) });

export { registerAddChat } from './addchat.js';
// The pause menu's rows: only what can be used now
export function communityMenu() {
  if (S?.phase !== 'play' || T?.dedicated) return [];
  const set = settings(), P = S.player, out = [];
  if (own.ownTowns().length || (set.charters && P.inv.some((s) => s?.id === I.charter))) out.push(['Your town…', () => openTown()]);
  if (projects.projectsNear(P.x, P.z).length) out.push(['Town projects…', () => openProjects()]);
  if (set.roles || T?.active) out.push(['Party…', () => openParty()]);
  if (place.modeFor(!!S.creative)) out.push(['Add to world…', () => chat.openAddChat()]);
  if (ADDED()[meKey()]) out.push(['Take back last addition', () => chat.undoFromMenu()]);
  return out;
}

export const communityDebug = {
  get S() { return S; }, OWN, PJ, PARTY, ADDED, settings, DEFAULTS, cleanOwn, cleanProjects, cleanParty, cleanAdded,
  own, projects, party, plan, place, chat, sync, openTown, openProjects, openParty, screenItems, communityMenu,
};
