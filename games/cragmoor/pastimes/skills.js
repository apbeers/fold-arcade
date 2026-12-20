// Skills: eight gentle skills that grow with use (mining, farming, fishing, cooking, building, combat, exploring,
// taming), each with a small perk that grows with its level (pastimes/hooks.js PERK: a little quicker mining,
// an extra crop now and then, fish biting sooner...). Each phone counts its own player's deeds from the game's
// own tallies (S.stats, places found, kinds of land seen, how far you've walked), so nothing else has to report
// to it; the skills are the player's own (S.skills, saved with the player: in a shared world each player keeps
// theirs, and the host keeps a guest's). The recipe's pastimes section: skills on/off and the pace they grow at. The Skills
// page (the Bag's Skills button, the pause menu) shows each with its level, how far to the next and its perk.

import { S, kk, toast } from '../state.js';
import { saved } from '../saved.js';
import { system } from '../sched.js';
import { feat } from '../goals.js';
import { providers } from '../talk/sheet.js';
import { PERK } from './hooks.js';
import { pastimesOf } from './settings.js';
import { panel, openPanel } from './panel.js';
import { BAG_BUTTONS } from '../screens.js';

export const SKILLS = [
  { key: 'mining', name: 'Mining', how: 'Break blocks, dig and mine.', perk: (l) => `Blocks break ${l * 3}% quicker.` },
  { key: 'farming', name: 'Farming', how: 'Plant seeds and pick ripe crops.', perk: (l) => `A ${l * 6}% chance of an extra crop when you pick one.` },
  { key: 'fishing', name: 'Fishing', how: 'Catch fish.', perk: (l) => `Fish bite ${l * 4}% sooner.` },
  { key: 'cooking', name: 'Cooking', how: 'Cook dishes at a Cooking Pot or Stove.', perk: (l) => `A ${l * 5}% chance of a second helping when you cook.` },
  { key: 'building', name: 'Building', how: 'Place blocks.', perk: (l) => `A ${l * 2}% chance a placed block isn't used up.` },
  { key: 'combat', name: 'Combat', how: 'Defeat creatures that attack.', perk: (l) => `Your blows do ${(l * 0.1).toFixed(1)} more damage.` },
  { key: 'exploring', name: 'Exploring', how: 'Find places and new kinds of land, and walk far.', perk: (l) => `You walk ${l}% faster.` },
  { key: 'taming', name: 'Taming', how: 'Feed animals and make friends with them.', perk: (l) => `Animals take to you ${l * 3}% more readily; horses run ${l}% faster.` },
];
export const MAX_LEVEL = 10;
const KEYS = SKILLS.map((s) => s.key);
// What each tally is worth, and to which skill
const SOURCES = [
  ['mined', 'mining', 1], ['dug', 'mining', 1], ['planted', 'farming', 1], ['harvested', 'farming', 3], ['shaken', 'farming', 1],
  ['fish', 'fishing', 4], ['cooked', 'cooking', 4], ['placed', 'building', 1], ['kills', 'combat', 4], ['fed', 'taming', 2], ['tamed', 'taming', 12],
];
// XP to reach level n: 30, 90, 180, ... (30 * n(n+1)/2)
export const xpFor = (n) => 15 * n * (n + 1);
export function levelOf(xp) { let n = 0; while (n < MAX_LEVEL && xp >= xpFor(n + 1)) n++; return n; }

const clean = (v) => {
  const o = v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  return Object.fromEntries(KEYS.map((k) => [k, Number.isFinite(o[k]) && o[k] > 0 ? Math.min(1e7, o[k]) : 0]));
};
saved('skills', { scope: 'player', fresh: () => clean(null), clean });

// The recipe's pastimes section (recipe/sections/pastimes.js): skills on or off, and their pace
export function skillsOf(recipe = S?.recipe) { const p = pastimesOf(recipe); return { on: p.skills, pace: p.skillPace }; }
export const skillsOn = () => skillsOf().on;
export const level = (key) => (skillsOn() ? levelOf(S?.skills?.[key] || 0) : 0);

// Add XP to a skill (the pace of the recipe); a level up says so
export function addXp(key, n, k = null) {
  if (!S || !skillsOn() || !KEYS.includes(key) || !(n > 0)) return 0;
  S.skills ||= clean(null);
  const was = levelOf(S.skills[key]);
  S.skills[key] += n * skillsOf().pace;
  const now = levelOf(S.skills[key]);
  if (now > was) {
    const sk = SKILLS.find((s) => s.key === key);
    toast(`${sk.name} skill ${now}! ${sk.perk(now)}`, '#9ae0ff');
    (k || kk)?.sound?.tone?.({ freq: 523, to: 784, dur: 0.18, type: 'triangle', vol: 0.07 });
    (k || kk)?.sound?.tone?.({ freq: 784, to: 1047, dur: 0.22, type: 'sine', vol: 0.06, delay: 0.16 });
    stats.levels++;
  }
  return now - was;
}
export const stats = { levels: 0, ms: 0 };

// ---------------------------------------------------------------- watching the tallies
let base = null, tick = 0;
function snapshot() {
  const st = S.stats || {};
  return { S, ...Object.fromEntries(SOURCES.map(([s]) => [s, st[s] || 0])), found: Object.keys(S.found || {}).length, biomes: S.biomesSeen?.length || 0, x: S.player.x, z: S.player.z, walked: 0 };
}
export function tickSkills(dt, k) {
  if (!S?.player || S.phase !== 'play') return;
  if (!base || base.S !== S) { base = snapshot(); return; }       // a world opened: start counting from here
  const P = S.player;
  // walking: a block's worth of ground covered on foot or on a horse (not flying, not carried off)
  const d = Math.hypot(P.x - base.x, P.z - base.z);
  if (d < 12 && !P.flying) base.walked += d;
  base.x = P.x; base.z = P.z;
  if ((tick -= dt) > 0) return;
  tick = 0.5;
  const t0 = performance.now?.() ?? 0;
  const st = S.stats || {};
  for (const [src, key, w] of SOURCES) {
    const v = st[src] || 0, dv = v - base[src];
    if (dv > 0 && dv < 500) addXp(key, dv * w, k);                 // (a big jump: another world's tallies, not deeds)
    base[src] = v;
  }
  const found = Object.keys(S.found || {}).length, biomes = S.biomesSeen?.length || 0;
  if (found > base.found && found - base.found < 20) addXp('exploring', (found - base.found) * 10, k);
  if (biomes > base.biomes && biomes - base.biomes < 20) addXp('exploring', (biomes - base.biomes) * 10, k);
  base.found = found; base.biomes = biomes;
  if (base.walked >= 40) { addXp('exploring', Math.floor(base.walked / 40), k); base.walked %= 40; }
  stats.ms = (performance.now?.() ?? 0) - t0;
}
system('skills', { phase: 'frame', eco: 'run', order: 470, budget: 0.05, tick: (dt, k) => tickSkills(dt, k) });

// ---------------------------------------------------------------- the perks
const lv = (key) => level(key);
PERK.mine = () => 1 - lv('mining') * 0.03;
PERK.hit = () => lv('combat') * 0.1;
PERK.tame = () => lv('taming') * 0.03;
PERK.bite = () => 1 - lv('fishing') * 0.04;
PERK.harvest = () => (lv('farming') > 0 && Math.random() < lv('farming') * 0.06 ? 1 : 0);   // (no draw at level 0: chance stays as it was)
PERK.keep = () => lv('building') > 0 && Math.random() < lv('building') * 0.02;
export const walkPerk = () => 1 + lv('exploring') * 0.01;
export const ridePerk = () => 1 + lv('taming') * 0.01;
export const cookPerk = () => lv('cooking') > 0 && Math.random() < lv('cooking') * 0.05;

// ---------------------------------------------------------------- achievements
feat('skilled', () => KEYS.some((key) => level(key) >= 3));
feat('all_rounder', () => KEYS.every((key) => level(key) >= 2));

// ---------------------------------------------------------------- villagers know a capable hand when they see one
providers.push((m, sh) => {
  if (!skillsOn()) return;
  const best = SKILLS.map((s) => [s, level(s.key)]).filter(([, l]) => l >= 2).sort((a, b) => b[1] - a[1]).slice(0, 2);
  if (best.length) sh.extra.push(`THE PLAYER IS KNOWN AS: ${best.map(([s, l]) => `${l >= 6 ? 'a master' : l >= 4 ? 'a fine' : 'a decent'} hand at ${s.name.toLowerCase()} (level ${l})`).join(', ')}.`);
});

// ---------------------------------------------------------------- the Skills page
const bar = (f) => '■'.repeat(Math.round(f * 10)) + '□'.repeat(10 - Math.round(f * 10));
export function skillRows() {
  const on = skillsOn();
  return SKILLS.map((sk) => {
    const xp = S.skills?.[sk.key] || 0, l = on ? levelOf(xp) : 0, lo = xpFor(l), hi = xpFor(l + 1);
    const f = l >= MAX_LEVEL ? 1 : (xp - lo) / (hi - lo);
    return {
      key: sk.key, label: sk.name, right: on ? `level ${l}` : 'off', level: l,
      detail: [
        { t: `${sk.name}: level ${l}${l >= MAX_LEVEL ? ' (the most)' : ''}`, bold: true, color: '#ffe28a' },
        { t: l >= MAX_LEVEL ? bar(1) : `${bar(f)} ${Math.floor(xp - lo)}/${hi - lo}`, color: '#9ae0ff' },
        on ? (l ? sk.perk(l) : 'No perk yet: it comes at level 1.') : 'Skills are off in this world.',
        { t: `To grow it: ${sk.how}`, color: '#9aa3b5' },
      ],
    };
  });
}
panel('skills', {
  title: () => 'Skills',
  rows: () => skillRows(),
  hint: () => `▲▼ pick · B close${skillsOf().pace !== 1 ? ` · this world grows skills at ${skillsOf().pace}× pace` : ''}`,
});
export const openSkills = () => openPanel('skills');
BAG_BUTTONS.push({ label: 'Skills', go: () => openSkills() });
export const skillsMenu = () => (S?.phase === 'play' ? [['Skills', () => openSkills()]] : []);
export const skillsDebug = { SKILLS, levelOf, xpFor, addXp, level, skillsOf, skillRows, tickSkills, stats, reset: () => { base = null; tick = 0; } };
