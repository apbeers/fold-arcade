// Community: what villagers know and say of it (talk/). The world's event log learns new kinds (a town founded or
// grown, someone moving in, a project begun and finished, something added to the world), so the news spreads
// like any other; each villager's fact sheet (talk/sheet.js providers) gets their town's own story (a player's
// town: who founded it, who lives there and where they came from, how happy it is), the town's project and what
// it still needs, the player's role, and what was added near them lately. In the conversation: "How's the
// lighthouse coming?" (and "I'll bring what I can", which opens Town projects), the game's own replies from the
// same facts, and the model's "project" action, checked like any other.

import { S } from '../state.js';
import { KINDS as EVENT_KINDS, events } from '../talk/events.js';
import { providers } from '../talk/sheet.js';
import { replyHooks } from '../talk/reply.js';
import { ACTIONS, actionHooks } from '../talk/actions.js';
import { playerName } from '../talk/store.js';
import { PROF_NAMES } from '../villagers.js';
import { TW } from '../towns/store.js';
import { KINDS } from '../towns/plans.js';
import { OWN, NEEDS } from './store.js';
import { LEVELS, NEED_NAMES, happiness } from './owntown.js';
import { active, gathered, left, projName, builtShare, GROUPS, PROJECTS } from './projects.js';
import { myRole, ROLE_INFO } from './party.js';
import { openProjects } from './projscreen.js';

Object.assign(EVENT_KINDS, {
  founded: { imp: 2, see: 200, days: 12 }, movedin: { imp: 1, see: 120, days: 6 }, project: { imp: 2, see: 180, days: 10 },
  projectdone: { imp: 3, see: 260, days: 14 }, added: { imp: 1, see: 100, days: 5 },
});

const pct = (v) => `${Math.round(v * 100)}%`;
export function projectLine(p) {
  if (p.st === 'gather') return `${KINDS[p.k].name} for the town, ${pct(gathered(p))} gathered; still needs ${Object.keys(p.need).filter((g) => left(p, g)).map((g) => `${left(p, g)} ${GROUPS[g].name}`).join(', ')}`;
  if (p.st === 'build') return `the builders are putting up the new ${projName(p.k)} (${pct(builtShare(p))} done)`;
  return `the new ${projName(p.k)} is finished: ${PROJECTS[p.k].words}`;
}
providers.push((m, sh) => {
  const key = m.village, t = key && TW().t[key], o = key && OWN().t[key];
  if (o && t) {
    const r = o.r.find((x) => x.h === m.house);
    sh.extra.push(`YOUR TOWN ${t.n} is a ${LEVELS[o.lvl].name.toLowerCase()} founded by ${playerName(o.by)} on day ${o.at + 1}; ${o.r.length} people live here, happiness ${pct(happiness(o))} (${NEEDS.map((k) => `${NEED_NAMES[k].toLowerCase()} ${pct(o.need[k] || 0)}`).join(', ')}).`);
    if (r) sh.extra.push(`YOU moved here from ${r.from} on day ${r.d + 1} to work as a ${(PROF_NAMES[r.p] || r.p).toLowerCase()}.`);
    const low = NEEDS.filter((k) => (o.need[k] || 0) < 0.4);
    if (low.length) sh.extra.push(`The town could do with more ${low.map((k) => NEED_NAMES[k].toLowerCase()).join(' and ')}.`);
  }
  const p = key && active(key);
  if (p) sh.extra.push(`TOWN PROJECT: ${projectLine(p)}. Anyone may bring materials (pause menu → Town projects).`);
  const role = myRole();
  if (role) sh.extra.push(`THE PLAYER is their party's ${ROLE_INFO[role].name}.`);
  const added = events().filter((e) => e.k === 'added' && Math.hypot(e.x - m.x, e.z - m.z) < 120).slice(-1)[0];
  if (added) sh.extra.push(`LATELY: ${added.a}${added.w ? ` by ${playerName(added.w)}` : ''} near here.`);
});

replyHooks.intent.push((t) => (/\b(project|lighthouse|bridge|harbou?r|statue|town hall|pier)\b/.test(t) ? 'project' : null));
replyHooks.suggest.push((m, sh, last) => {
  const p = m?.village && active(m.village);
  if (!p) return null;
  if (last === 'project') return p.st === 'gather' ? { only: [{ label: 'I’ll bring what I can', intent: 'projhelp' }, { label: 'Maybe later', intent: 'news' }] } : null;
  if (last === '' || last === 'greet' || last === 'chat') return { top: [{ label: `How’s the ${projName(p.k)} coming?`, intent: 'project' }] };
  return null;
});
replyHooks.reply.push((m, sh, said, intent) => {
  const I0 = String(intent || '');
  if (I0 !== 'project' && I0 !== 'projhelp') return null;
  const p = m?.village && active(m.village);
  if (!p) return { say: 'We’ve nothing big in hand just now. Maybe one day!', suggestions: [], actions: [], final: true };
  if (I0 === 'projhelp') return { say: 'Bless you! Everything you bring goes straight to it.', suggestions: [], actions: [{ type: 'project' }], final: true };
  return { say: p.st === 'gather' ? `We’re building ${KINDS[p.k].name}! We still need ${Object.keys(p.need).filter((g) => left(p, g)).map((g) => `${left(p, g)} ${GROUPS[g].name}`).join(' and ')}. Everyone’s chipping in.`
    : `The builders are at it now: ${pct(builtShare(p))} done. Come and watch!`, suggestions: [], actions: [], final: true };
});
if (!ACTIONS.includes('project')) ACTIONS.push('project');
actionHooks.project = {
  check(m) { const p = m?.village && active(m.village); return p && p.st === 'gather' ? { ok: true, p } : { ok: false, why: 'no project to help with' }; },
  run(m, a, sh, c) { S.reader = null; openProjects(c.p.i); return '(Town projects is open)'; },
};
