// Your town screen (ui.js listScreen 'owntown'): the town you founded with a charter (owntown.js), or the one
// you stand in: its name (tap to rename it), its size (hamlet, village, town), its people and where they came
// from, how happy it is with each need (food, safety, light, decoration, jobs) and what would help, its homes
// and jobs, and the Grow button with what the next size needs and unlocks. ◀ ▶ between your towns; ✕, B or a
// tap outside closes. Opened from the pause menu (Your town…).

import { S, kk } from '../state.js';
import { I } from '../defs.js';
import { openScreen } from '../screens.js';
import { countItem } from '../inventory.js';
import { meKey, playerName } from '../talk/store.js';
import { PROF_NAMES } from '../villagers.js';
import { listScreen } from './ui.js';
import { NEEDS } from './store.js';
import { ownTowns, ownNear, LEVELS, NEED_NAMES, happiness, capOf, upgradeTown, renameTown, freeHomes, net } from './owntown.js';
import { active, projName } from './projects.js';

const HELP = {
  food: 'farms and crops near the square',
  safety: 'fences and walls round it',
  light: 'lamps and torches by the homes',
  decor: 'flowers, carpets and pictures',
  jobs: 'a forge, pot, barrel, hay or workbench per person',
};
const list = () => { const me = meKey(), all = ownTowns(); return [...all.filter((e) => e.o.by === me), ...all.filter((e) => e.o.by !== me)]; };
export function openTown(key = null) {
  const all = list(), here = key || ownNear(S.player.x, S.player.z, 120)?.key;
  openScreen(S, 'owntown', { at: Math.max(0, all.findIndex((e) => e.key === here)) });
}
export const townOpen = () => S?.ui?.screen === 'owntown';
function rename(ui, e) {
  const ask = kk?.online?.ui?.askName;
  if (!ask) { ui.say('Renaming needs the full screen'); return; }
  ask({ title: 'Rename your town', value: e.t.n, help: 'Everyone will know it by this name.', button: 'Rename', placeholder: 'Town name' })
    .then((v) => { if (v && String(v).trim()) { if (!net.send?.('rename', { key: e.key, name: String(v).trim() })) renameTown(e.key, String(v).trim()); } }).catch(() => {});
}

listScreen('owntown', (ui) => {
  const all = list(), n = all.length;
  if (ui.at >= n) ui.at = Math.max(0, n - 1);
  const e = all[ui.at];
  if (!e) return {
    title: 'Your town', rows: [
      { label: 'You haven\'t founded a town yet.', head: true },
      { label: 'Make a Town Charter at a workbench (a feather, 2 planks, 5 coins),', color: '#b8c0d0' },
      { label: 'hold it and use it on open ground far from other towns.', color: '#b8c0d0' },
      { label: 'Build homes (a bed under a roof) and job blocks round it,', color: '#b8c0d0' },
      { label: 'and villagers from nearby towns will move in.', color: '#b8c0d0' },
      { label: `Charters in your bag: ${countItem(S.player.inv, I.charter)}`, color: '#9aa3b5' },
    ], buttons: [],
  };
  const { t, o, key } = e, mine = o.by === meKey(), L = LEVELS[o.lvl], next = LEVELS[o.lvl + 1], h = happiness(o);
  const rows = [
    { label: t.n, value: mine ? 'Rename' : `founded by ${playerName(o.by)}`, head: true, go: mine ? () => rename(ui, e) : null },
    { label: `${L.name} · ${o.r.length} of ${capOf(o)} people`, value: `${Math.round(h * 100)}% happy`, bar: h },
  ];
  for (const k of NEEDS) {
    const v = o.need[k] || 0;
    rows.push({ label: `${NEED_NAMES[k]}${v < 0.5 ? `: ${HELP[k]}` : ''}`, bar: v, value: `${Math.round(v * 100)}%`, color: v < 0.5 ? '#ffc8a0' : null });
  }
  const jobs = Object.entries(o.jobs || {}).map(([p, c]) => `${c} ${(PROF_NAMES[p] || p).toLowerCase()}`).join(', ');
  rows.push({ label: `Homes: ${o.homes || 0}${o.beds ? ` (${freeHomes(o)} free)` : ''} · Jobs: ${jobs || 'none yet'}`, color: '#b8c0d0' });
  const pj = active(key);
  if (pj) rows.push({ label: `Project: the ${projName(pj.k)} (${pj.st === 'gather' ? 'gathering' : 'building'})`, color: '#b8c8a0' });
  if (next) rows.push({ label: `To be a ${next.name.toLowerCase()}: ${next.res} people, ${Math.round(next.happy * 100)}% happy, ${next.cost} coins`, color: '#ffd08a' }, { label: `Unlocks ${next.unlocks}`, color: '#9aa3b5' });
  else rows.push({ label: 'As big as a town gets. Its people pay you a little each day.', color: '#9aa3b5' });
  rows.push({ label: o.r.length ? 'People' : 'Nobody lives here yet', head: true });
  for (const r of o.r) rows.push({ label: `${r.n}, ${(PROF_NAMES[r.p] || r.p).toLowerCase()}`, value: r.from ? `from ${r.from}` : '', color: r.bed ? null : '#ffc8a0' });
  const buttons = [];
  if (n > 1) buttons.push({ label: '◀ Town', go: () => { ui.at = (ui.at + n - 1) % n; ui.cursor = 0; ui.scroll = 0; } });
  if (next && mine) buttons.push({ label: `Grow (${next.cost}¢)`, main: true, go: () => { const why = upgradeTown(key); ui.say(why ? `Not yet: ${why}` : `${t.n} grows!`); } });
  if (n > 1) buttons.push({ label: 'Town ▶', go: () => { ui.at = (ui.at + 1) % n; ui.cursor = 0; ui.scroll = 0; } });
  return { title: 'Your town', sub: n > 1 ? `${ui.at + 1} of ${n}` : L.name, rows, buttons };
});
