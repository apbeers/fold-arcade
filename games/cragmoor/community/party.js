// Community: co-op roles and the party. Each player may pick a role (pause menu → Party…): Builder, Farmer,
// Explorer, Guardian, Cook or Merchant, each with a small perk (the recipe's community.perks sets how strong,
// 0 none; community.roles false turns roles off) and tasks of its own from villagers ("Any work for a farmer?").
// The perks: a Builder's gifts to town projects count a quarter more and the town's builders work faster with
// them about; crops round a Farmer grow on now and then; an Explorer gets hungry slower; a Guardian heals
// slowly; a Cook's meals fill more; a Merchant pays less and is asked for less. The party panel shows everyone
// playing: their role, health and where they are (and a small map), and the party's shared goals (build,
// harvest, explore, fight, help the towns together), three at a time. Each phone tells the host its role,
// health, place and counts ('partyme'); the host keeps the roles and goals and sends them back ('partyst').
//
//   setRole(role)       this phone's player's role (null: none)
//   roleOf(who)         a player's role
//   tickParty(dt)       every phone's 'party' system: perks, presence; the host's goals

import { S, T, kk, toast, world } from '../state.js';
import { B, I, BLOCKS, WOOL0 } from '../defs.js';
import { talk as villagerTalk } from '../villagers.js';
import { makeQuest, questText, MAX_QUESTS } from '../quests.js';
import { plantGrower } from '../farm.js';
import { meKey, vkey, keyOf } from '../talk/store.js';
import { replyHooks } from '../talk/reply.js';
import { RATE } from '../towns/work.js';
import { TW } from '../towns/store.js';
import { lively } from '../towns/places.js';
import { contribute } from './projects.js';
import { PARTY, PJ, ROLES, settings, isHost, today, sfx } from './store.js';

export const ROLE_INFO = {
  builder: { name: 'Builder', perk: 'Gifts to town projects count more; builders work faster near you', task: [B.rubble, 16] },
  farmer: { name: 'Farmer', perk: 'Crops near you grow on now and then', task: [I.grain, 8] },
  explorer: { name: 'Explorer', perk: 'You get hungry more slowly', task: 'find' },
  guardian: { name: 'Guardian', perk: 'You heal slowly when hurt', task: [B.torch, 6] },
  cook: { name: 'Cook', perk: 'Meals fill you up more', task: [I.bread, 4] },
  merchant: { name: 'Merchant', perk: 'Villagers ask less of you in trades', task: [WOOL0, 4] },
};
export const GOALS = {
  build: { name: 'Place 300 blocks together', need: 300, stat: () => S.stats?.placed || 0 },
  harvest: { name: 'Harvest 40 crops together', need: 40, stat: () => S.stats?.harvested || 0 },
  explore: { name: 'Find 6 new places together', need: 6, stat: () => Object.keys(S.found || {}).length },
  guard: { name: 'Defeat 15 monsters together', need: 15, stat: () => S.stats?.kills || 0 },
  tasks: { name: 'Finish 4 villagers\' tasks together', need: 4, stat: () => S.quests?.done || 0 },
  project: { name: 'Help finish a town project', need: 1, stat: () => PJ().list.filter((p) => p.st === 'done' && p.by[meKey()] > 0).length },
};
export const stats = { perks: 0, tasks: 0, goals: 0, sent: 0 };
const on = () => settings().roles !== false;
const strength = () => (on() ? settings().perks ?? 1 : 0);

export const roleOf = (who = meKey()) => (on() ? PARTY().roles[who] || null : null);
export const myRole = () => roleOf(meKey());
export const net = { send: null };
export function setRole(role, who = meKey()) {
  if (role && !ROLES.includes(role)) return false;
  if (!isHost() && who === meKey() && net.send) { net.send({ role: role || '' }); if (role) PARTY().roles[who] = role; else delete PARTY().roles[who]; }
  else if (role) PARTY().roles[who] = role; else delete PARTY().roles[who];
  if (who === meKey()) { sfx.role(kk); if (role) toast(`You're the party's ${ROLE_INFO[role].name}: ${ROLE_INFO[role].perk.toLowerCase()}`, '#bfe8a0'); }
  return true;
}

// ---- perks (each phone, its own player)
contribute.bonus = () => (myRole() === 'builder' ? 1 + 0.25 * strength() : 1);
const prevAdjust = villagerTalk.adjust;
villagerTalk.adjust = (m, list) => {
  const out = prevAdjust ? prevAdjust(m, list) : list;
  if (myRole() !== 'merchant' || !strength()) return out;
  const cut = 0.15 * strength();
  return out.map((o) => { const [g, gn, w, wn] = o; return gn >= 2 && (g === I.coin || w === I.coin) ? [g, Math.max(1, Math.round(gn * (1 - cut))), w, wn, ...o.slice(4)] : o; });
};
let lastFood = null, lastEx = null, healT = 0, growT = 0;
function perks(dt) {
  const P = S.player, role = myRole(), k = strength();
  if (!role || !k || S.phase !== 'play' || P.hp <= 0) { lastFood = P.food; lastEx = P.exhaust; return; }
  if (role === 'cook' && lastFood != null && P.food > lastFood + 0.5) { P.food = Math.min(20, P.food + Math.round(k)); stats.perks++; }
  if (role === 'explorer' && lastEx != null && P.exhaust > lastEx) { P.exhaust -= (P.exhaust - lastEx) * 0.2 * k; stats.perks++; }
  if (role === 'guardian' && P.hp < 20 && (healT += dt * k) >= 20) { healT = 0; P.hp = Math.min(20, P.hp + 1); stats.perks++; }
  if (role === 'farmer' && (growT += dt * k) >= 15 && isHost()) { growT = 0; if (growNear(P)) stats.perks++; }
  if (role === 'builder' && isHost()) for (const e of lively(0)) if (Math.hypot(e.t.x - P.x, e.t.z - P.z) < 40 && TW().jobs.some((j) => j.tn === e.key && j.ops?.length)) e.t.credit += dt * RATE * k;
  lastFood = P.food; lastEx = P.exhaust;
}
// a crop near (x, z) one stage on (a guest's farmer: the host does it for them, by their place)
export function growNear(p) {
  for (let i = 0; i < 40; i++) {
    const x = Math.floor(p.x + (Math.random() - 0.5) * 12), z = Math.floor(p.z + (Math.random() - 0.5) * 12);
    for (let y = Math.floor(p.y) - 3; y <= Math.floor(p.y) + 3; y++) {
      const id = world.get(x, y, z), nx = id > 0 ? BLOCKS[id]?.crop?.next : null;
      if (nx != null) { world.set(x, y, z, nx); plantGrower(x, y, z); return true; }
    }
  }
  return false;
}

// ---- role tasks, in the conversation
const roleWord = (r) => ROLE_INFO[r].name.toLowerCase();
replyHooks.suggest.push((m, sh, last) => {
  const r = myRole();
  if (!r || !m?.village || ['story', 'survivor', 'curator', 'traveller', 'child'].includes(m.prof) || m.child) return null;
  if (last === '' || last === 'greet' || last === 'news') return { top: [{ label: `Any work for a ${roleWord(r)}?`, intent: `roletask:${r}` }] };
  return null;
});
replyHooks.reply.push((m, sh, said, intent) => {
  const I0 = String(intent || '');
  if (!I0.startsWith('roletask:')) return null;
  const r = ROLE_INFO[I0.slice(9)] ? I0.slice(9) : myRole();
  const t = roleTask(m, r);
  if (!t) return { say: `Nothing for a ${roleWord(r)} today, I'm afraid. Come back tomorrow.`, suggestions: [], actions: [], final: true };
  return { say: `A ${roleWord(r)}! Just who we need. ${questText(t)}, would you? There's ${t.coins} Moorcoins in it.`, suggestions: [], actions: [], final: true };
});
export function roleTask(m, r = myRole()) {
  const q = (S.quests ||= { list: [], done: 0, asked: {} });
  q.asked ||= {};
  const key = `${vkey(m)}:role`;
  if (!r || q.list.length >= MAX_QUESTS || q.asked[key] === today()) return null;
  const spec = ROLE_INFO[r].task;
  let t = null;
  if (spec === 'find') { t = makeQuest(m, () => 0); if (t.kind !== 'find') t = null; }
  else t = { giver: vkey(m), who: m.name || 'the villager', village: m.village, day: today(), coins: 6 + Math.round(spec[1] / 4), kind: 'bring', id: spec[0], n: spec[1] };
  if (!t) return null;
  t.role = r;
  q.list.push(t); q.asked[key] = today();
  stats.tasks++;
  return t;
}

// ---- goals (the host's): three at a time; each player's progress counted from when the goal began
export function pickGoals(day = today()) {
  const pt = PARTY(), keys = Object.keys(GOALS).filter((k) => !pt.goals.some((g) => g.k === k && !g.done));
  pt.goals = pt.goals.filter((g) => !g.done || day - g.d < 1);
  let i = Math.abs(day * 7) % keys.length;
  while (pt.goals.filter((g) => !g.done).length < 3 && keys.length) { const k = keys.splice(i % keys.length, 1)[0]; pt.goals.push({ k, n: 0, need: GOALS[k].need, done: false, d: day, base: {}, cur: {} }); i += 3; }
}
// A player's counts now (each phone its own; the host's in its step, a guest's from 'partyme')
export const myCounts = () => Object.fromEntries(Object.entries(GOALS).map(([k, G]) => [k, G.stat()]));
export function noteCounts(who, c) {
  const pt = PARTY();
  for (const g of pt.goals) {
    if (g.done || !Number.isFinite(c?.[g.k])) continue;
    if (!(who in g.base)) g.base[who] = c[g.k];
    g.cur[who] = c[g.k];
    g.n = Object.keys(g.cur).reduce((s, w) => s + Math.max(0, g.cur[w] - (g.base[w] ?? g.cur[w])), 0);
    if (g.n >= g.need) { g.done = true; g.d = today(); stats.goals++; goalDone(g); }
  }
}
const cheered = new Set();
export function goalDone(g) {
  const id = `${g.k}:${g.d}`;
  if (cheered.has(id)) return;
  cheered.add(id);
  toast(`Party goal done: ${GOALS[g.k]?.name || g.k}!`, '#ffe28a');
  sfx.fanfare(kk);
  kk?.achieve?.('teamwork');
}
export function noteMe(who, d) {      // presence: [hp, x, z, time]
  PARTY().hp[who] = [Math.round(d.hp ?? 20), Math.round(d.x), Math.round(d.z), Date.now()];
  if (d.role !== undefined && isHost()) { if (ROLES.includes(d.role)) PARTY().roles[who] = d.role; else if (d.role === '') delete PARTY().roles[who]; }
  if (d.c) noteCounts(who, d.c);
}
// Who's in the party now: [{ who, name, me, role, hp, x, z }]
export function members() {
  const out = [{ who: meKey(), name: 'You', me: true, role: myRole(), hp: S.player.hp, x: S.player.x, z: S.player.z, y: S.player.y }];
  if (!T?.active) return out;
  for (const f of S.others || []) {
    const who = f.id === 0 ? 'me' : keyOf(f.id), name = T.nameOf?.(f.id) || who;
    const h = PARTY().hp[who];
    out.push({ who, name, me: false, role: roleOf(who), hp: h ? h[0] : null, x: f.x, z: f.z, y: f.y });
  }
  return out;
}

let presT = 0;
export function tickParty(dt) {
  if (!S || !S.player) return;
  perks(dt);
  if ((presT -= dt) > 0) return;
  presT = 2;
  const P = S.player, me = { hp: P.hp, x: P.x, z: P.z, c: myCounts() };
  if (isHost()) {
    if (PARTY().d !== today()) { PARTY().d = today(); pickGoals(); }
    if (!T?.dedicated) noteMe(meKey(), me);
  } else if (net.send) { net.send({ ...me, role: myRole() || '' }); stats.sent++; }
}
export const partyDebug = { cheered, perks, reset: () => { lastFood = lastEx = null; healT = growT = presT = 0; cheered.clear(); } };
