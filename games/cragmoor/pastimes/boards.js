// Rumour boards: a town's noticeboard (set in its square the first time someone comes: pastimes/towns.js; or
// made at a workbench and put anywhere near a town). Tap it for four pages: Rumours (the news the town has
// heard), Requests (what its people need, and who to ask), Leads (the story's lead, as far as the town knows
// it) — all three straight from the villagers' talk (talk/: the same facts a villager would tell you, through
// sheetOf, so the board and the people never disagree) — and Bounties, the board's own: a few a day per town
// (bring 10 fish, drive off the monsters round the town, find a lost cat or dog), paid in Moorcoins and
// something from the town (saplings, garden seeds, a recipe). The world keeps who claimed which (S.bountyDone,
// the host's: a guest asks the host, who checks no one claimed it first); the kills you made near a town count
// for you alone (S.bountyKills, the player's). Recipe: pastimes.boards (on/off), pastimes.bounties (0 none,
// 1 usual, up to 3: more of them, better paid).

import { S, world, T, kk, toast, give } from '../state.js';
import { B, I, ITEMS } from '../defs.js';
import { MOBS, spawnMob } from '../mobs.js';
import { saved } from '../saved.js';
import { system } from '../sched.js';
import { feat } from '../goals.js';
import { countItem, removeItem } from '../inventory.js';
import { sheetOf, providers } from '../talk/sheet.js';
import { TK } from '../talk/store.js';
import { noteBond } from '../talk/bonds.js';
import { boardPages } from '../towns/board.js';
import { MAP_MARKS } from '../mapview.js';
import { pastimesOf } from './settings.js';
import { useHooks } from '../actions.js';
import { panel, openPanel, say } from './panel.js';
import { onAct, onRes, ask, shared } from './sync.js';
import { townAt } from './towns.js';
import { learn } from './kitchen.js';

const settings = () => pastimesOf(S?.recipe);
export const stats = { ms: 0, claimed: 0, spawned: 0 };
const cleanDone = (v) => Object.fromEntries(Object.entries(v && typeof v === 'object' ? v : {}).filter(([k, w]) => /^[^|]{1,60}\|\d+\|\d$/.test(k) && typeof w === 'string').slice(-300).map(([k, w]) => [k, w.slice(0, 30)]));
saved('bountyDone', { fresh: () => ({}), clean: cleanDone });
shared('bountyDone', cleanDone);
saved('bountyKills', { scope: 'player', fresh: () => ({}), clean: (v) => Object.fromEntries(Object.entries(v && typeof v === 'object' ? v : {}).filter(([, n]) => Number.isFinite(n)).slice(-40)) });

// ---------------------------------------------------------------- the bounties (the same on every phone: from the town and the day)
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const PETS = ['Biscuit', 'Pepper', 'Moss', 'Tansy', 'Bramble', 'Sorrel', 'Nutmeg', 'Wren', 'Pip', 'Juniper'];
const REWARDS = () => [[I.sapling_apple, 1], [I.sapling_pear, 1], [I.sapling_cherry, 1], [I.sapling_plum, 1], [I.tomato, 3], [I.onion, 3], [I.herbs, 3], ['recipe', 1]];
export function bountiesFor(key, t, day = S.day || 0) {
  const level = settings().bounties;
  if (!settings().boards || !(level > 0) || !t) return [];
  const n = Math.min(3, Math.max(1, Math.round(1 + level * 0.67))), pay = Math.max(1, level);
  const out = [], h0 = hash(`${key}|${day}`);
  const kinds = ['fish', 'camp', 'pet'];
  for (let i = 0; i < n; i++) {
    const h = hash(`${key}|${day}|${i}`), kind = kinds[(h0 + i) % 3], id = `${key}|${day}|${i}`;
    const houses = Object.entries(t.p || {}), [house, who] = houses.length ? houses[h % houses.length] : [null, null];
    const by = who ? `${who[0]}${who[1] ? ` the ${who[1]}` : ''}` : `the people of ${t.n}`;
    const reward = REWARDS()[(h >>> 8) % REWARDS().length];
    const b = { id, kind, town: key, tn: t.n, by, house: house == null ? null : +house, who: who?.[0] || '', prof: who?.[1] || '', coins: Math.round((kind === 'pet' ? 10 : kind === 'camp' ? 12 : 8) * pay), reward };
    if (kind === 'fish') Object.assign(b, { need: 10, title: `Bring 10 fish`, text: `${by} is feeding the whole street tonight and needs 10 fish. Any fish will do.` });
    if (kind === 'camp') Object.assign(b, { need: 3 + (h % 3), title: 'Drive off the monsters', text: `Monsters have been prowling round ${t.n} at night. Defeat ${3 + (h % 3)} of them near the town.` });
    if (kind === 'pet') {
      const a = (h % 628) / 100, r = 25 + (h >>> 4) % 30, cat = (h >>> 12) % 2 === 0, name = PETS[(h >>> 6) % PETS.length];
      Object.assign(b, { need: 1, pet: cat ? 'cat' : 'dog', name, x: Math.round(t.x + Math.cos(a) * r), z: Math.round(t.z + Math.sin(a) * r),
        title: `Find ${name} the ${cat ? 'cat' : 'dog'}`, text: `${by}'s ${cat ? 'cat' : 'dog'} ${name} wandered off ${Math.round(r)} blocks or so ${['east', 'south', 'west', 'north'][Math.round(a / (Math.PI / 2)) % 4]} of the square. Find ${name} and come back to the board.` });
    }
    out.push(b);
  }
  return out;
}
const rewardName = (b) => (b.reward[0] === 'recipe' ? 'a recipe' : `${b.reward[1]} ${ITEMS[b.reward[0]]?.name || 'something'}`);
// How far along you are (have, need), and whether you can claim it
export function progress(b) {
  if (b.kind === 'fish') return Math.min(b.need, countItem(S.player.inv, 'fish'));
  if (b.kind === 'camp') return Math.min(b.need, S.bountyKills?.[b.id] || 0);
  if (b.kind === 'pet') return S.bountyKills?.[b.id] ? 1 : 0;
  return 0;
}
export const claimedBy = (b) => S.bountyDone?.[b.id] || null;
const myName = () => (T?.active ? T.nameOf?.(T.s?.me) || 'you' : 'you');
export function claim(b, ui = null) {
  if (claimedBy(b)) { say(ui, `${claimedBy(b) === myName() ? 'You' : claimedBy(b)} already did this one.`); return false; }
  if (progress(b) < b.need) { say(ui, b.kind === 'fish' ? `You have ${progress(b)} of 10 fish.` : b.kind === 'pet' ? `You haven't found ${b.name} yet.` : `${progress(b)} of ${b.need} so far.`, '#ff9a8a'); return false; }
  if (T?.guest) { ask('bounty', { id: b.id }); say(ui, 'Asking the host…'); return 'asked'; }
  (S.bountyDone ||= {})[b.id] = myName();
  credit(b);
  pay(b);
  return true;
}
// The host: a bounty done helps the town (towns/: fish feeds it, driving off monsters makes it safer)
function credit(b) {
  const t = S.towns?.t?.[b.town];
  if (!t) return;
  const up = (k, v) => { if (Number.isFinite(t[k])) t[k] = Math.min(2, t[k] + v); };
  if (b.kind === 'fish' && t.stock && Number.isFinite(t.stock.food)) t.stock.food = Math.min(2, t.stock.food + 0.1);
  if (b.kind === 'fish') up('food', 0.1);
  if (b.kind === 'camp') up('safe', 0.15);
}
function pay(b) {
  if (b.kind === 'fish') removeItem(S.player.inv, 'fish', b.need);
  give(I.coin, b.coins);
  if (b.reward[0] === 'recipe') learn(null, 'bounty'); else give(b.reward[0], b.reward[1]);
  if (b.kind === 'pet') for (const m of S.mobs || []) if (m.lostPet === b.id) m.hp = 0;
  S.stats.bounties = (S.stats.bounties || 0) + 1;
  stats.claimed++;
  // help with the one who asked: your standing in their town (talk/bonds.js; towns/trade.js reputation)
  if (b.house != null) noteBond({ village: b.town, house: b.house, name: b.who, prof: b.prof }, 'help');
  kk?.sound?.tone?.({ freq: 523, to: 784, dur: 0.18, type: 'square', vol: 0.05 });
  kk?.sound?.tone?.({ freq: 784, to: 1046, dur: 0.25, type: 'square', vol: 0.05, delay: 0.16 });
  toast(`Bounty done: +${b.coins} Moorcoins and ${rewardName(b)}`, '#ffe28a');
}
onAct('bounty', (d, who) => {
  const [key, day] = String(d.id || '').split('|'), t = TK().towns?.[key];
  const b = bountiesFor(key, t, +day).find((x) => x.id === d.id);
  if (!b) return { id: d.id, ok: false, why: 'That bounty is gone from the board.' };
  if (S.bountyDone[b.id]) return { id: d.id, ok: false, why: `${S.bountyDone[b.id]} already did it.` };
  S.bountyDone[b.id] = String(who).slice(0, 30);
  credit(b);
  return { id: d.id, ok: true, town: key, day: +day };
});
onRes('bounty', (d) => {
  if (!d.ok) { toast(d.why || 'Someone beat you to it', '#ff9a8a'); return; }
  const b = bountiesFor(d.town, TK().towns?.[d.town], d.day).find((x) => x.id === d.id);
  if (b) { (S.bountyDone ||= {})[b.id] = myName(); pay(b); }
});

// ---------------------------------------------------------------- the board
// A stand-in for the town's people (the first house's), to ask the talk what the town knows
function standIn(key, t) {
  const [house, [name, prof] = ['', '']] = Object.entries(t.p || {})[0] || ['0'];
  return { village: key, house: +house, name, prof, x: t.x, z: t.z, type: 'villager' };
}
function readBoard(ui) {
  const tw = ui.town && TK().towns?.[ui.town];
  if (!tw) return { news: [], requests: [], leads: [] };
  let sh = null;
  try { sh = sheetOf(standIn(ui.town, tw)); } catch (e) { console.warn('Cragmoor: the board could not read the town\'s talk', e); }
  const people = Object.values(tw.p || {}).filter((p) => p[0]);
  return {
    news: (sh?.news || []).map((n) => ({ t: n.line, from: n.from })),
    requests: (sh?.requests || []).map((r, i) => ({ t: r.line, who: people[i % Math.max(1, people.length)] })),
    leads: (sh?.leads || []).map((l) => ({ t: l.line })),
  };
}
// (a living town's own page, towns/board.js, comes first when the town has one)
const townPage = (ui) => { try { return ui.town ? boardPages(ui.town) : null; } catch { return null; } };
const tabsOf = (ui) => [...(townPage(ui) ? ['Town'] : []), 'Rumours', 'Requests', 'Leads', 'Bounties'];
const pageOf = (ui) => tabsOf(ui)[ui.tab];
export const openBoard = (town) => openPanel('board', { town: town?.key || null, read: null });
panel('board', {
  title: (ui) => `${TK().towns?.[ui.town]?.n || 'The'} rumour board`,
  tabs: (ui) => tabsOf(ui),
  opened: (ui) => { ui.read = readBoard(ui); kk?.sound?.tone?.({ freq: 300, to: 200, dur: 0.12, type: 'triangle', vol: 0.05 }); },
  rows: (ui) => {
    const r = ui.read ||= readBoard(ui);
    const pg = pageOf(ui);
    if (pg === 'Town') { const tp = townPage(ui); return [{ label: 'The town now', detail: tp.lines[0].split('\n') }, { label: 'Its history', detail: tp.lines[1].split('\n') }]; }
    if (pg === 'Rumours') return r.news.map((n) => ({ label: n.t.replace(/^(.{0,26}).*$/, '$1'), detail: [{ t: 'A notice pinned up', color: '#9aa3b5' }, n.t, n.from ? { t: `(heard from ${n.from})`, color: '#9aa3b5' } : ''] }));
    if (pg === 'Requests') return r.requests.map((q) => ({ label: q.t.replace(/^(.{0,26}).*$/, '$1'), detail: [{ t: 'Wanted', bold: true, color: '#ffe28a' }, q.t, q.who ? { t: `Ask ${q.who[0]}${q.who[1] ? ` the ${q.who[1]}` : ''}: they'll give you the task.`, color: '#9ae0ff' } : ''] }));
    if (pg === 'Leads') return r.leads.map((l) => ({ label: 'A strange tale', detail: [{ t: 'Talk in the town', bold: true, color: '#ffe28a' }, l.t] }));
    const tw = TK().towns?.[ui.town];
    return bountiesFor(ui.town, tw).map((b) => {
      const by = claimedBy(b), have = progress(b);
      return {
        label: b.title, right: by ? 'done' : `${have}/${b.need}`, dim: !!by, color: !by && have >= b.need ? '#9ae8a0' : null,
        detail: [{ t: b.title, bold: true, color: '#ffe28a' }, b.text, `Reward: ${b.coins} Moorcoins and ${rewardName(b)}.`,
          by ? { t: `Done by ${by}.`, color: '#9aa3b5' } : have >= b.need ? { t: 'A: claim the reward', color: '#9ae8a0' } : { t: `So far: ${have} of ${b.need}.`, color: '#9ae0ff' }],
        go: (u) => claim(b, u),
      };
    });
  },
  buttons: (ui) => (pageOf(ui) === 'Bounties' ? [{ label: 'Claim', main: true, go: (u) => { const b = bountiesFor(u.town, TK().towns?.[u.town])[u.cursor]; if (b) claim(b, u); else say(u, 'Pick a bounty first'); } }, { label: 'Close', go: () => { S.ui = null; } }] : [{ label: 'Close', go: () => { S.ui = null; } }]),
  empty: (ui) => (!ui.town ? 'This board stands too far from any town you know: nothing is pinned to it.'
    : { Town: 'Nothing written yet.', Rumours: 'No rumours pinned up today.', Requests: 'Nobody needs anything just now.', Leads: 'No strange tales going round.', Bounties: settings().bounties > 0 ? 'No bounties today.' : 'This world has no bounties.' }[pageOf(ui)]),
  hint: () => 'L/R pages · ▲▼ pick · A claim · B close',
});
useHooks.push((t) => {
  if (t.id !== B.noticeboard) return false;
  if (!settings().boards) { toast('The board is bare.', '#9aa3b5'); return true; }
  openBoard(townAt(t.x, t.z, 80));
  return true;
});

// ---------------------------------------------------------------- the frame: kills near a town, lost pets
let lastKills = null, slowT = 0;
function tickBoards(dt) {
  if (!S || S.phase === 'title' || !settings().boards || !(settings().bounties > 0)) return;
  S.bountyKills ||= {}; S.bountyDone ||= {};
  const t0 = performance.now?.() ?? 0, P = S.player;
  // kills you made near a town count for its "drive off the monsters" bounties
  const k = S.stats?.kills || 0;
  if (lastKills != null && k > lastKills) {
    const tw = townAt(P.x, P.z, 64);
    if (tw) for (const b of bountiesFor(tw.key, TK().towns[tw.key])) if (b.kind === 'camp' && !claimedBy(b)) { S.bountyKills[b.id] = (S.bountyKills[b.id] || 0) + (k - lastKills); if (S.bountyKills[b.id] === b.need) toast(`Bounty: that's ${b.need}! Back to the board.`, '#ffe28a'); }
  }
  lastKills = k;
  if ((slowT -= dt) > 0) { stats.ms = (performance.now?.() ?? 0) - t0; return; }
  slowT = 0.5;
  const near = Object.entries(TK().towns || {}).filter(([, t]) => Math.hypot(t.x - P.x, t.z - P.z) < 140);
  for (const [key, t] of near) for (const b of bountiesFor(key, t)) {
    if (b.kind !== 'pet' || claimedBy(b)) continue;
    const d = Math.hypot(b.x - P.x, b.z - P.z);
    // found: close to a cat or dog near where it was lost
    if (!S.bountyKills[b.id] && d < 16 && (S.mobs || []).some((m) => m.type === b.pet && !m.tame && m.hp > 0 && Math.hypot(m.x - b.x, m.z - b.z) < 14 && Math.hypot(m.x - P.x, m.z - P.z) < 3)) {
      S.bountyKills[b.id] = 1;
      kk?.sound?.tone?.({ freq: 660, to: 990, dur: 0.2, type: 'sine', vol: 0.06 });
      toast(`You found ${b.name}! Back to the board in ${b.tn}.`, '#ffe28a');
    }
    // the host puts the lost pet there when someone comes near
    if (!T?.guest && d < 28 && !(S.mobs || []).some((m) => m.lostPet === b.id) && world && MOBS[b.pet]) {
      let y = -1;
      for (let yy = 120; yy > 1; yy--) { const id = world.get(b.x, yy, b.z); if (id < 0) break; if (id && id !== B.water) { y = yy + 1; break; } if (id === B.water) break; }
      if (y > 0) { const m = spawnMob(b.pet, b.x + 0.5, y, b.z + 0.5); m.lostPet = b.id; m.name = b.name; S.mobs.push(m); stats.spawned++; }
    }
  }
  stats.ms = (performance.now?.() ?? 0) - t0;
}
system('boards', { phase: 'frame', eco: 'slower', order: 477, budget: 0.1, defer: true, tick: (dt) => tickBoards(dt) });
MAP_MARKS.push(() => {
  if (!settings().boards || !(settings().bounties > 0)) return [];
  const P = S.player, out = [];
  for (const [key, t] of Object.entries(TK().towns || {})) if (Math.hypot(t.x - P.x, t.z - P.z) < 300) for (const b of bountiesFor(key, t)) if (b.kind === 'pet' && !claimedBy(b) && !S.bountyKills?.[b.id]) out.push({ x: b.x, z: b.z, color: '#e8a060', label: `${b.name}?` });
  return out;
});
feat('bounty_hunter', () => (S.stats?.bounties || 0) >= 3);
providers.push((m, sh) => {
  if (!m?.village || !settings().boards) return;
  const t = TK().towns?.[m.village];
  const open = bountiesFor(m.village, t).filter((b) => !claimedBy(b)).map((b) => b.title.toLowerCase());
  sh.extra.push(`THE NOTICEBOARD in your square has the town's news and requests${open.length ? `, and today's bounties: ${open.join('; ')}` : ''}.`);
});
export const boardsDebug = { bountiesFor, progress, claim, claimedBy, readBoard, openBoard, tickBoards, stats, resetKills: () => { lastKills = null; } };
