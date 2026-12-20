// Community when playing together (together.js T.extra). The host runs own towns, projects, the party's goals
// and additions; a guest's action goes to the host as one 'comm' message ({ a: 'claim' | 'upgrade' | 'rename' |
// 'give' | 'me' | 'add' | 'undo', … }), which the host checks (the guest's own town, the world's settings,
// the guest's mode for Creative, a plan repaired as the host's own, a spot near the guest) and applies under
// the guest's name. What the guest paid for on their phone comes back if the host can't do it ('commback',
// which also carries a message, and an achievement earned). Every few seconds, when it changed, the host
// sends guests a copy of the own towns, the projects (with how far built) and the party ('commst'), so their
// screens, noticeboards and villagers' talk match; a guest cheers there for a goal or a project just done.

import { S, T as TT, kk, toast } from '../state.js';
import { I } from '../defs.js';
import { addItem } from '../inventory.js';
import { keyOf } from '../talk/store.js';
import { OWN, PJ, PARTY, cleanOwn, cleanProjects, cleanParty, settings } from './store.js';
import { claimTown, upgradeTown, renameTown, founded, ownOf, LEVELS, net as ownNet } from './owntown.js';
import { giveTo, celebrate, builtShare, projName, GROUPS, net as pjNet } from './projects.js';
import { noteMe, goalDone, net as partyNet } from './party.js';
import { placePlan, undoLast, modeFor, net as addNet } from './addplace.js';
import { repairPlan } from './addplan.js';

const fin = Number.isFinite;
export const stats = { got: 0, refused: 0, sent: 0 };
const back = (T, to, d) => T.s?.send('commback', d, to);
const NEAR = 64;                                       // an addition goes within this of the guest
const payOf = (v) => Object.fromEntries(Object.entries(v && typeof v === 'object' ? v : {}).slice(0, 12).filter(([k, n]) => /^\d+$/.test(k) && fin(n) && n > 0).map(([k, n]) => [k, Math.min(999, Math.round(n))]));

// The host's side: one guest's action
export function hostDo(T, d, from) {
  if (!d || typeof d !== 'object' || !S) return;
  const who = T.nameOf?.(from) || keyOf(from), f = T.players?.get?.(from);
  stats.got++;
  const no = (msg, paid) => { stats.refused++; back(T, from, { msg, paid: payOf(paid) }); };
  switch (d.a) {
    case 'claim': {
      if (![d.x, d.y, d.z].every(fin)) return;
      const r = claimTown(Math.round(d.x), Math.round(d.y), Math.round(d.z), String(d.name || '').slice(0, 24), who);
      if (r.why) no(r.why, { [I.charter]: 1 }); else back(T, from, { founded: r.t.n });
      return;
    }
    case 'upgrade': {
      const o = ownOf(String(d.key)), paid = payOf(d.paid);
      if (!o || o.by !== who) { no('That isn\'t your town', paid); return; }
      const why = upgradeTown(String(d.key), who, false);
      if (why) no(`Not yet: ${why}`, paid); else back(T, from, { msg: 'Your town grows!', ach: o.lvl >= 2 ? 'mayor' : null });
      return;
    }
    case 'rename': if (!renameTown(String(d.key), String(d.name || ''), who)) no('Only its founder can rename a town'); return;
    case 'give': {
      const paid = payOf(d.paid), g = String(d.g);
      if (!GROUPS[g] || !fin(d.i)) { no('That project wasn\'t found', paid); return; }
      const used = giveTo(d.i | 0, g, Math.min(200, +d.worth || 0), who);
      if (!used) no('That project has all it needs now', paid);
      return;
    }
    case 'me': noteMe(who, { hp: +d.hp || 0, x: +d.x || 0, z: +d.z || 0, role: typeof d.role === 'string' ? d.role : undefined, c: d.c && typeof d.c === 'object' ? d.c : null }); return;
    case 'add': {
      const paid = payOf(d.paid), a = d.anchor || {};
      const creative = f?.mode === 'creative' || (!!S.guestCreative && d.mode === 'creative');
      const mode = modeFor(creative);
      if (!mode || (d.mode === 'creative' && mode !== 'creative')) { no('The host\'s world doesn\'t allow that', paid); return; }
      if (mode === 'survival' && !(paid[I.coin] > 0)) { no('Unpaid: nothing was added', paid); return; }
      if (![a.x, a.y, a.z].every(fin) || (f && f.y > -50 && Math.hypot(a.x - f.x, a.z - f.z) > NEAR)) { no('Too far from you to add there', paid); return; }
      const why = placePlan(repairPlan(d.plan, settings().addPieces), { x: Math.round(a.x), y: Math.round(a.y), z: Math.round(a.z) }, (d.face | 0) & 3, (d.rot | 0) & 3, who, mode, paid);
      if (why) no(why, paid); else back(T, from, { msg: mode === 'creative' ? 'The host is adding it' : 'The builders will put it up', ach: 'architect' });
      return;
    }
    case 'undo': {
      const r = undoLast(who);
      if (r.why) back(T, from, { msg: r.why }); else back(T, from, { msg: `Took back ${r.what || 'your last addition'} (${r.n} blocks)`, paid: payOf(r.paid) });
      return;
    }
  }
}
// The guest's side: the host's answer to one of ours
export function guestBack(d) {
  if (!d || typeof d !== 'object' || !S?.player) return;
  const paid = payOf(d.paid);
  for (const [id, n] of Object.entries(paid)) addItem(S.player.inv, +id, n);
  if (d.founded) founded({ n: String(d.founded).slice(0, 24) });
  if (d.msg) toast(String(d.msg).slice(0, 120) + (Object.keys(paid).length ? ' (what you paid is back)' : ''), Object.keys(paid).length ? '#ff9a8a' : '#bfe8a0');
  if (d.ach === 'architect' || d.ach === 'mayor') kk?.achieve?.(d.ach);
}
// The guest's side: the host's summary
export function guestState(d) {
  if (!d || typeof d !== 'object' || !S) return;
  S.own = cleanOwn(d.own);
  const was = new Map(PJ().list.map((p) => [p.i, p.st]));
  S.projects = cleanProjects(d.pj);
  for (const p of S.projects.list) { const q = (d.pj?.list || []).find((x) => x?.i === p.i); if (fin(q?.prog)) p.prog = q.prog; if (p.st === 'done' && was.get(p.i) && was.get(p.i) !== 'done') celebrate(p); }
  const before = new Set(PARTY().goals.filter((g) => g.done).map((g) => `${g.k}:${g.d}`)), first = !PARTY().goals.length;
  const hp = {};
  for (const [k, v] of Object.entries(d.party?.hp || {}).slice(0, 8)) if (Array.isArray(v) && v.every(fin)) hp[String(k).slice(0, 40)] = v.slice(0, 4);
  S.party = { ...cleanParty(d.party), hp };
  if (!first) for (const g of S.party.goals) if (g.done && !before.has(`${g.k}:${g.d}`)) goalDone(g);
}

// Wiring: once a session is up (like towns/sync.js), and the host's summary every few seconds
let syncT = 0, last = '', wired = null;
export function commMessages(T) {
  if (!T?.extra || wired === T.extra) return;
  wired = T.extra;
  T.extra.comm = (d, from) => { if (T.host) hostDo(T, d, from); };
  T.extra.commback = (d) => { if (!T.host) guestBack(d); };
  T.extra.commst = (d) => { if (!T.host && T.welcomed) guestState(d); };
}
const guest = () => !!(TT?.active && TT.guest && TT.s);
const send = (d) => { if (!guest()) return false; TT.s.send('comm', d); stats.sent++; return true; };
ownNet.send = (a, d) => {
  if (!guest()) return false;
  if (a === 'upgrade') { const o = ownOf(d.key), cost = LEVELS[(o?.lvl ?? 0) + 1]?.cost || 0; return send({ a, ...d, paid: { [I.coin]: cost } }); }
  return send({ a, ...d });
};
pjNet.send = (p, g, worth, n, paid) => { if (!send({ a: 'give', i: p.i, g, worth, paid })) return false; toast(`You gave ${n} ${GROUPS[g].name} to the ${projName(p.k)}`, '#bfe8a0'); return true; };
partyNet.send = (d) => send({ a: 'me', ...d });
addNet.send = (d) => send({ a: 'add', ...d });
addNet.undo = () => send({ a: 'undo' });
export function tickCommSync(dt, T = TT) {
  if (!T) return;
  commMessages(T);
  if (!T.host || !T.active || !T.s || (syncT -= dt) > 0) return;
  syncT = 3;
  const pj = { n: PJ().n, list: PJ().list.map((p) => ({ ...p, prog: Math.round(builtShare(p) * 100) / 100 })) };
  const msg = { own: OWN(), pj, party: { roles: PARTY().roles, goals: PARTY().goals, d: PARTY().d, hp: PARTY().hp } };
  const s = JSON.stringify(msg);
  if (s === last) return;
  last = s;
  T.s.send('commst', msg);
}
export const syncDebug = { reset: () => { syncT = 0; last = ''; wired = null; } };
