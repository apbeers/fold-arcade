// Cooking: tap a Cooking Pot or a Stove (made at a workbench) for the kitchen. Dishes take several ingredients
// (garden tomatoes, onions and herbs, orchard fruit, grain, eggs, honey, fish) and are far more filling than
// what they're made of; most give a small buff for a while when eaten (warm: hunger comes slower; swift: a
// quicker step; sight: see in the dark; well fed: health comes back by itself). The recipe book fills in as you
// go: a dish is learned the first time you carry everything it takes, cook it, or are given it as a bounty's
// reward; until then the book only hints at it. Each player keeps their own book (S.recipesKnown). Villagers
// each love one dish (talk/people.js). Recipe: pastimes.buffs (dishes' buffs on/off).

import { S, kk, toast, give } from '../state.js';
import { openScreen } from '../screens.js';
import { nearStations } from '../player.js';
import { B, I, ITEMS } from '../defs.js';
import { saved } from '../saved.js';
import { system } from '../sched.js';
import { feat } from '../goals.js';
import { countItem, removeItem } from '../inventory.js';
import { providers } from '../talk/sheet.js';
import { personOf } from '../talk/people.js';
import { EAT } from './hooks.js';
import { pastimesOf } from './settings.js';
import { useHooks } from '../actions.js';
import { panel, openPanel, say } from './panel.js';
import { addXp, cookPerk } from './skills.js';

// The dishes: what they take ([id or tag, n]), the buff they give ([kind, seconds]) and a hint for the book
export const DISHES = [
  { key: 'gardenstew', of: [['tomato', 1], ['onion', 1], ['herbs', 1], ['sweetroot', 1]], buff: ['well', 180], hint: 'everything from the garden, and a root' },
  { key: 'tomatosoup', of: [['tomato', 2], ['herbs', 1]], buff: ['warm', 150], hint: 'tomatoes and something green' },
  { key: 'onionsoup', of: [['onion', 2], ['herbs', 1]], buff: ['warm', 200], hint: 'onions and something green' },
  { key: 'fishchowder', of: [['fish', 1], ['onion', 1], ['tomato', 1]], buff: ['warm', 150], hint: 'a fish, an onion and a tomato' },
  { key: 'herbbread', of: [['grain', 3], ['herbs', 1]], buff: ['swift', 90], hint: 'grain and herbs' },
  { key: 'applepie', of: [['orchardapple', 2], ['grain', 2], ['egg', 1]], buff: ['well', 120], hint: 'orchard apples, grain and an egg' },
  { key: 'cherrypie', of: [['cherries', 3], ['grain', 2], ['egg', 1]], buff: ['swift', 120], hint: 'cherries, grain and an egg' },
  { key: 'peartart', of: [['pear', 2], ['grain', 2], ['honey', 1]], buff: ['well', 100], hint: 'pears, grain and something sweet' },
  { key: 'plumjam', of: [['plum', 3], ['honey', 1]], buff: ['sight', 150], hint: 'plums and honey' },
];
const BUFF = { warm: 'Warm (hunger comes slower)', swift: 'Swift (a quicker step)', sight: 'Night sight', well: 'Well fed (health comes back)' };
const idOf = (k) => (k === 'fish' ? 'fish' : I[k]);
const nameOf = (k) => (k === 'fish' ? 'Fish (any)' : ITEMS[I[k]]?.name || k);
export const dishId = (d) => I[d.key];
const settings = () => pastimesOf(S?.recipe);

const KEYS = DISHES.map((d) => d.key);
const clean = (v) => (Array.isArray(v) ? [...new Set(v.filter((k) => KEYS.includes(k)))] : []);
saved('recipesKnown', { scope: 'player', fresh: () => [], clean });
export const knows = (key) => (S.recipesKnown || []).includes(key);
// Learn a dish (key; null: one not yet known, picked for you) and say so
export function learn(key = null, why = 'idea') {
  S.recipesKnown = clean(S.recipesKnown);
  if (!key) key = KEYS.find((k) => !knows(k));
  if (!key || knows(key)) { if (why === 'bounty') give(I.coin, 5); return null; }
  S.recipesKnown.push(key);
  const n = ITEMS[I[key]]?.name;
  toast(why === 'bounty' ? `A recipe for your book: ${n}` : `A new recipe: ${n}!`, '#ffd08a');
  kk?.sound?.tone?.({ freq: 600, to: 900, dur: 0.15, type: 'triangle', vol: 0.05 });
  return key;
}
export const has = (d) => d.of.every(([k, n]) => countItem(S.player.inv, idOf(k)) >= n);
// The first time you carry everything a dish takes, you think of it
function discover() { for (const d of DISHES) if (!knows(d.key) && has(d)) learn(d.key); }

export function cook(d, ui = null) {
  if (!knows(d.key)) { say(ui, 'You don\'t know how to make that yet.'); return false; }
  if (!has(d)) { say(ui, `You need ${d.of.filter(([k, n]) => countItem(S.player.inv, idOf(k)) < n).map(([k, n]) => `${n} ${nameOf(k)}`).join(', ')}.`, '#ff9a8a'); return false; }
  for (const [k, n] of d.of) removeItem(S.player.inv, idOf(k), n);
  const n = 1 + (cookPerk() ? 1 : 0);
  give(dishId(d), n);
  S.stats.cooked = (S.stats.cooked || 0) + 1;
  S.cookedKinds = [...new Set([...(S.cookedKinds || []), d.key])];
  addXp('cooking', 0);   // (the cooking skill counts S.stats.cooked itself)
  kk?.sound?.tone?.({ freq: 180, to: 140, dur: 0.35, type: 'sawtooth', vol: 0.025 });
  kk?.sound?.tone?.({ freq: 700, to: 1050, dur: 0.12, type: 'sine', vol: 0.05, delay: 0.3 });
  say(ui, `${n > 1 ? 'Two helpings of ' : ''}${ITEMS[dishId(d)].name}!`, '#9ae8a0');
  if (!ui) toast(`${ITEMS[dishId(d)].name}${n > 1 ? ' ×2' : ''}`, '#ffd08a');
  return true;
}
saved('cookedKinds', { scope: 'player', fresh: () => [], clean });
// A dish eaten: its buff (if the world has them)
EAT.push((id) => {
  const d = DISHES.find((x) => dishId(x) === id);
  if (!d || !settings().buffs) return;
  const P = S.player;
  P.fx ||= {};
  P.fx[d.buff[0]] = Math.max(P.fx[d.buff[0]] || 0, d.buff[1]);
  toast(`${BUFF[d.buff[0]]} for ${Math.round(d.buff[1] / 60)} min`, '#9ae0ff');
});
// well fed: a heart back every 6 seconds while it lasts
let wellT = 0;
function tickKitchen(dt) {
  const P = S?.player;
  if (!P || S.phase === 'title') return;
  if (P.fx?.well && !P.dead && P.hp < 20 && (wellT += dt) >= 6) { wellT = 0; P.hp = Math.min(20, P.hp + 1); }
}
system('kitchen', { phase: 'frame', eco: 'slower', order: 478, budget: 0.02, defer: true, tick: (dt) => tickKitchen(dt) });

// ---------------------------------------------------------------- the kitchen screen
const TABS = ['Cook', 'Recipe book'];
export const openKitchen = (at = null) => { discover(); return openPanel('kitchen', { at }); };
panel('kitchen', {
  title: (ui) => (ui.at === B.stove ? 'The stove' : 'The cooking pot'),
  tabs: () => TABS,
  rows: (ui) => {
    if (ui.tab === 0) {
      return DISHES.filter((d) => knows(d.key)).map((d) => {
        const ok = has(d), it = ITEMS[dishId(d)];
        return {
          label: it.name, right: ok ? 'ready' : '', dim: !ok, color: ok ? '#9ae8a0' : null,
          detail: [{ t: it.name, bold: true, color: '#ffe28a' }, ...d.of.map(([k, n]) => ({ t: `${countItem(S.player.inv, idOf(k)) >= n ? '✓' : '·'} ${n} ${nameOf(k)}  (${countItem(S.player.inv, idOf(k))})`, color: countItem(S.player.inv, idOf(k)) >= n ? '#c8f0a0' : '#ff9a8a' })),
            `Fills ${it.food}.${settings().buffs ? ` ${BUFF[d.buff[0]]}, ${Math.round(d.buff[1] / 60)} min.` : ''}`, ok ? { t: 'A: cook it', color: '#9ae0ff' } : ''],
          go: (u) => cook(d, u),
        };
      });
    }
    return DISHES.map((d) => {
      const k = knows(d.key), it = ITEMS[dishId(d)];
      return k
        ? { label: it.name, right: (S.cookedKinds || []).includes(d.key) ? 'cooked' : 'known', detail: [{ t: it.name, bold: true, color: '#ffe28a' }, `Takes ${d.of.map(([x, n]) => `${n} ${nameOf(x)}`).join(', ')}.`, `Fills ${it.food}.${settings().buffs ? ` ${BUFF[d.buff[0]]}.` : ''}`] }
        : { label: '? ? ?', dim: true, detail: [{ t: 'A recipe you haven\'t found', bold: true, color: '#9aa3b5' }, `Something made with ${d.hint}.`, 'Carry everything it takes to think of it, or find it on a noticeboard\'s bounty.'] };
    });
  },
  buttons: (ui) => [
    ...(ui.tab === 0 ? [{ label: 'Cook', main: true, go: (u) => { const d = DISHES.filter((x) => knows(x.key))[u.cursor]; if (d) cook(d, u); else say(u, 'Pick a dish first'); } }] : []),
    { label: 'Brews & more', go: () => { S.stations = nearStations(S.player); openScreen(S, 'craft'); } },   // (the pot's crafting recipes: brews, cakes, stews)
    { label: 'Close', go: () => { S.ui = null; } },
  ],
  empty: () => 'You don\'t know any dishes yet. Grow tomatoes, onions and herbs (from wild grass), pick orchard fruit, and carry what a dish takes: you\'ll think of it. The Recipe book page has hints.',
  hint: (ui) => (ui.tab === 0 ? 'L/R pages · ▲▼ pick · A cook · B close' : 'L/R pages · ▲▼ read · B close'),
});
useHooks.push((t) => {
  if (t.id !== B.pot && t.id !== B.stove) return false;
  openKitchen(t.id);
  return true;
});
let discT = 0;
system('recipeIdeas', { phase: 'frame', eco: 'slower', order: 479, budget: 0.02, defer: true, tick: (dt) => { if (S && S.phase !== 'title' && (discT -= dt) <= 0) { discT = 2; discover(); } } });

feat('home_cook', () => (S.cookedKinds?.length || 0) >= 3);
feat('cookbook', () => (S.recipesKnown?.length || 0) >= DISHES.length);
providers.push((m, sh) => {
  const p = personOf(m), dish = p?.likes?.find((k) => KEYS.includes(k));
  if (dish) sh.extra.push(`YOUR FAVOURITE DISH is ${ITEMS[I[dish]]?.name} (cooked at a pot or stove: ${DISHES.find((d) => d.key === dish).of.map(([k]) => nameOf(k).toLowerCase()).join(', ')}).`);
});
export const kitchenDebug = { DISHES, learn, cook, has, discover, openKitchen, knows, ate: (id) => { for (const f of EAT) f(id); }, tickKitchen };
