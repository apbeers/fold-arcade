// Town projects screen (ui.js listScreen 'projects'): the projects of the towns near you (projects.js), one at a
// time: what it is, which town, how far along, and a row for each material it needs, which a tap or A gives
// from your bag. ◀ ▶ (the buttons, or the d-pad on them) go between projects; ✕, B or a tap outside closes.
// Opened from the pause menu (Town projects…) and by a villager's "How can I help with the …?" (talk.js).

import { S, kk } from '../state.js';
import { openScreen } from '../screens.js';
import { listScreen } from './ui.js';
import { projectsNear, contribute, projName, left, gathered, builtShare, PROJECTS, GROUPS } from './projects.js';
import { TW } from '../towns/store.js';
import { playerName } from '../talk/store.js';

const near = () => projectsNear(S.player.x, S.player.z);
export function openProjects(i = null) {
  const list = near();
  const at = Math.max(0, list.findIndex((p) => p.i === i));
  openScreen(S, 'projects', { at });
  if (!list.length) S.ui.msg = { text: 'No town near here has a project on. Villages start them now and then.', t: 6 };
}
export const projectsOpen = () => S?.ui?.screen === 'projects';

listScreen('projects', (ui) => {
  const list = near(), n = list.length;
  if (ui.at >= n) ui.at = Math.max(0, n - 1);
  const p = list[ui.at];
  const go = (d) => { ui.at = (ui.at + d + n) % n; ui.cursor = 0; ui.scroll = 0; };
  if (!p) return { title: 'Town projects', rows: [{ label: 'Nothing being built near here yet.', color: '#9aa3b5' }, { label: 'Villages and your own town start projects now and then:', color: '#9aa3b5' }, { label: 'see their noticeboards, or ask a villager.', color: '#9aa3b5' }], buttons: [] };
  const t = TW().t[p.tn], st = p.st === 'gather' ? 'gathering' : p.st === 'build' ? 'being built' : 'finished';
  const rows = [{ label: `${projName(p.k)[0].toUpperCase()}${projName(p.k).slice(1)} for ${t?.n || 'the town'}`, value: st, head: true }];
  if (p.st === 'gather') {
    for (const g of Object.keys(p.need)) {
      const need = p.need[g], got = Math.min(need, p.got[g] || 0);
      rows.push({ label: `Give ${GROUPS[g].name}`, value: `${got}/${need}`, bar: got / need, go: () => { const why = left(p, g) ? contribute(p.i, g) : `It has all the ${GROUPS[g].name} it needs`; if (why) ui.say(why); } });
    }
    rows.push({ label: 'Gathered', value: `${Math.round(gathered(p) * 100)}%`, bar: gathered(p), barColor: '#e0c060' });
  } else rows.push({ label: p.st === 'done' ? 'Built' : 'Builders at work', value: `${Math.round(builtShare(p) * 100)}%`, bar: builtShare(p), barColor: '#7ab0e0' });
  rows.push({ label: `When it's done: ${PROJECTS[p.k]?.words || 'the town gains by it'}`, color: '#b8c8a0' });
  const givers = Object.entries(p.by || {}).sort((a, b) => b[1] - a[1]).slice(0, 3);
  if (givers.length) rows.push({ label: `Given by ${givers.map(([w, c]) => `${playerName(w)} (${c})`).join(', ')}`, color: '#9aa3b5' });
  return {
    title: 'Town projects', sub: n > 1 ? `${ui.at + 1} of ${n}` : '', rows,
    buttons: n > 1 ? [{ label: '◀ Before', go: () => go(-1) }, { label: 'Next ▶', go: () => go(1) }] : [],
    hint: p.st === 'gather' ? 'A or tap a material to give it · B close' : null,
  };
});
void kk;
