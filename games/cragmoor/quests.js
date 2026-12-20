// Villager quests: talk to a villager (the trade screen) and they sometimes have a task for you, one a day each:
//   - find: "Find <a place near here> and tell me about it": done once you've discovered it, then talk to them
//   - bring: "Bring me 5 <something>": they take them when you talk to them
//   - catch: "Catch a <bug> for me": they take the specimen
// A finished task pays Moorcoins and a curio or a piece of furniture. Five finished earns Helping Hand.
// Quests are the player's own (S.quests: { list, done, asked }, saved with the player and carried into
// shared worlds like the book); nothing here changes the world, so a guest takes and finishes them on their
// own phone. The Book tab lists them (book.js, its Quests page).

import { S, kk, toast } from './state.js';
import { I, CHUNK, WOOL0, slotName } from './defs.js';
import { sitesNear, KIND_NAMES } from './sites.js';
import { BUGS, SPECIMEN, CURIO, QUEST_CURIOS } from './collect.js';
import { addItem, countItem, removeItem } from './inventory.js';
import { dropLoose } from './farm.js';
import { FURNITURE_STOCK } from './villagers.js';
import { saved } from './saved.js';

// Saved with the player, and carried into shared worlds (saved.js)
saved('quests', { fresh: () => cleanQuests(null), clean: (v) => cleanQuests(v), scope: 'player' });

export const MAX_QUESTS = 5;
// What each trade asks for: [item, how many]
const WANTS = {
  farmer: [[I.grain, 5], [I.sweetroot, 5], [I.apple, 5]], smith: [[I.iron, 5], [I.coal, 5], [I.copper, 5]],
  fisher: [[I.silverfin, 5], [I.moortrout, 3]], shepherd: [[WOOL0, 5], [I.feather, 5]], cartographer: [[I.feather, 5], [I.shard, 3]],
  cook: [[I.egg, 5], [I.berries, 5], [I.honey, 3]], miner: [[I.coal, 8], [I.iron, 4], [I.bread, 4]], mushroomer: [[I.glowroot, 6], [I.bread, 3]], deeptrader: [[I.shard, 3], [I.apple, 6]], decorator: [[WOOL0, 5], [I.apple, 5]], hermit: [[I.moortrout, 5], [I.shard, 5]],
};
const COMMON_BUGS = [0, 3, 5, 7, 11];           // flutterwing, lantern beetle, barkback, reedrunner, dune scarab
const askable = (m) => m && m.village && !['survivor', 'curator', 'traveller'].includes(m.prof);
const giverKey = (m) => `${m.village}#${m.house}`;

export function cleanQuests(q) {
  const out = { list: [], done: 0, asked: {} };
  if (!q || typeof q !== 'object') return out;
  out.done = Number.isFinite(q.done) ? Math.max(0, Math.floor(q.done)) : 0;
  if (q.asked && typeof q.asked === 'object') for (const k in q.asked) if (Number.isFinite(q.asked[k])) out.asked[k] = q.asked[k];
  if (Array.isArray(q.list)) for (const t of q.list.slice(0, MAX_QUESTS)) {
    if (!t || typeof t.giver !== 'string' || !['find', 'bring', 'catch'].includes(t.kind)) continue;
    out.list.push({ ...t, coins: Number.isFinite(t.coins) ? t.coins : 5 });
  }
  return out;
}
const Q = () => (S.quests ||= cleanQuests(null));

// What a quest says, short, for the Book and the trade screen.
export function questText(t) {
  if (t.kind === 'find') return `Find ${t.name} and tell ${t.who}`;
  if (t.kind === 'bring') return `Bring ${t.who} ${t.n} ${slotName({ id: t.id, dmg: t.dmg || 0 })}`;
  return `Catch a ${BUGS[t.bug]?.name || 'bug'} for ${t.who}`;
}
// Can it be handed in now?
export function questReady(t) {
  if (t.kind === 'find') return !!S.found?.[t.key];
  if (t.kind === 'bring') return countItem(S.player.inv, t.id) >= t.n;
  return S.player.inv.some((s) => s && s.id === SPECIMEN && (s.dmg || 0) === t.bug);
}

// A new task from villager m (or null if they have nothing for you).
export function makeQuest(m, rnd = Math.random) {
  const who = m.name || 'the villager';
  const base = { giver: giverKey(m), who, village: m.village, day: S.day || 0, coins: 4 + Math.floor(rnd() * 7) };
  const roll = rnd();
  if (roll < 0.45) {
    // a place near the villager you haven't found (not their own village, not buried treasure)
    const cx = Math.floor(m.x / CHUNK), cz = Math.floor(m.z / CHUNK);
    const near = sitesNear(S.seed, cx, cz, 6).filter((s) => s.kind !== 'treasure' && s.key !== m.village && !S.found?.[s.key] && !Q().list.some((t) => t.key === s.key))
      .sort((a, b) => Math.hypot(a.x - m.x, a.z - m.z) - Math.hypot(b.x - m.x, b.z - m.z));
    const s = near[0];
    if (s) return { ...base, kind: 'find', key: s.key, name: s.name, place: s.kindName || KIND_NAMES[s.kind] || 'place', x: Math.round(s.x), z: Math.round(s.z), coins: base.coins + 4 };
  }
  if (roll < 0.75) {
    const wants = WANTS[m.prof] || [[I.apple, 5]];
    const [id, n] = wants[Math.floor(rnd() * wants.length)];
    return { ...base, kind: 'bring', id, n };
  }
  return { ...base, kind: 'catch', bug: COMMON_BUGS[Math.floor(rnd() * COMMON_BUGS.length)] };
}

// The reward: coins, and every other time a curio (else a piece of furniture).
function reward(t) {
  const P = S.player, got = [[I.coin, t.coins, 0]];
  const q = Q();
  if (q.done % 2 === 0) got.push([CURIO, 1, QUEST_CURIOS[q.done / 2 % QUEST_CURIOS.length]]);
  else got.push([I[FURNITURE_STOCK[(q.done * 7) % FURNITURE_STOCK.length][0]], 1, 0]);
  for (const [id, n, dmg] of got) {
    const left = addItem(P.inv, id, n, dmg);
    if (left) dropLoose(id, P.x, P.y + 0.5, P.z, left, { dmg });
  }
  return got;
}

// Hand in quest i.
export function finishQuest(i) {
  const q = Q(), t = q.list[i];
  if (!t || !questReady(t)) return false;
  const P = S.player;
  if (t.kind === 'bring') removeItem(P.inv, t.id, t.n);
  if (t.kind === 'catch') {
    const j = P.inv.findIndex((s) => s && s.id === SPECIMEN && (s.dmg || 0) === t.bug);
    if (!--P.inv[j].n) P.inv[j] = null;
  }
  const got = reward(t);
  q.list.splice(i, 1);
  q.done++;
  S.stats.quests = q.done;
  const prize = got[1] ? slotName({ id: got[1][0], dmg: got[1][2] }) : '';
  S.banner = { title: `${t.who}: thank you!`, name: 'Task done', kind: `+${t.coins} Moorcoins${prize ? ` and a ${prize}` : ''}`, t: 4 };
  if (kk) { kk.sound.play('coin'); if (q.done >= 5) kk.achieve?.('helper'); }
  return true;
}

// The trade screen's rows for villager m (villagers.js talk.rows): their task, or asking for one.
export function questRows(m) {
  if (!askable(m)) return [];
  const q = Q(), key = giverKey(m), rows = [];
  q.list.forEach((t, i) => {
    if (t.giver !== key) return;
    const ready = questReady(t);
    rows.push({ text: questText(t).slice(0, 30), icon: questIcon(t), value: ready ? 'Hand in' : 'Not yet', dim: !ready, action: true,
      change: () => { if (!finishQuest(i)) toast(t.kind === 'find' ? `Find ${t.name} first (on the map: a ${t.place.toLowerCase()})` : 'You don’t have it yet', '#ffd08a'); } });
  });
  if (!rows.length && q.asked[key] !== (S.day || 0)) {
    rows.push({ text: 'Ask for a task', icon: [I.map, 0], value: q.list.length >= MAX_QUESTS ? 'Too many' : 'Ask', dim: q.list.length >= MAX_QUESTS, action: true,
      change: () => {
        if (Q().list.length >= MAX_QUESTS) { toast(`You have ${MAX_QUESTS} tasks already: finish one first`); return; }
        const t = makeQuest(m);
        q.asked[key] = S.day || 0;
        if (!t) { toast('Nothing today, thank you'); return; }
        q.list.push(t);
        S.banner = { title: `${t.who} asks`, name: questText(t), kind: 'A new task: see the Book’s Quests page', t: 4.5 };
      } });
  }
  return rows;
}
export function questIcon(t) {
  if (t.kind === 'bring') return [t.id, t.dmg || 0];
  if (t.kind === 'catch') return [SPECIMEN, t.bug];
  return [I.compass, 0];
}
export const questCount = () => Q().list.length;
