// Community: what it keeps and the small helpers every part of community/ uses (a leaf: state.js, saved.js and
// the talk's keys). All of it is the host's and saved with the world (a new saved key each: no save version):
//
//   S.own      = { t: { townKey: own } }        players' towns (the town itself is S.towns.t[townKey], kind 'own')
//     own      { by: founder (player key), at: day founded, lvl: 0 hamlet | 1 village | 2 town, r: [resident],
//                need: { food, safety, light, decor, jobs } (0..1), homes, jobs: { prof: n }, from: n moved in, paid: day }
//     resident { n: name, p: prof, h: house number (1000 + i), from: town name, d: day, bed: [x, y, z] }
//   S.projects = { n: next id, list: [project] }
//     project  { i, tn: town key, k: kind, need: { item key: n }, got: { item key: n }, by: { player: n },
//                st: 'gather' | 'build' | 'done', d: day begun, done: day, L: lot, job: work.js job id }
//   S.party    = { roles: { player: role }, goals: [{ k, n, need, done, d, base: { player: n }, cur: { player: n } }], d: day goals were picked,
//                  hp: { player: [hp, x, z, time] } (live only) }
//   S.added    = { player: { ops: [x, y, z, oldId, oldMeta, newId, ...], what, job, paid } }   the last addition each
//
// settings(): the world recipe's community section (recipe/sections/community.js).

import { S, T } from '../state.js';
import { saved } from '../saved.js';

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const fin = (v, d = 0) => (Number.isFinite(v) ? v : d);
const str = (v, n = 60) => (typeof v === 'string' ? v.slice(0, n) : '');
const c01 = (v) => Math.max(0, Math.min(1, fin(v)));
const xyz = (v) => (Array.isArray(v) && v.length === 3 && v.every(Number.isFinite) ? v.map(Math.round) : null);

export const NEEDS = ['food', 'safety', 'light', 'decor', 'jobs'];
export const RES_MAX = 24;
export function freshOwn() { return { t: {} }; }
export function cleanOwnTown(v) {
  const o = obj(v);
  const need = {};
  for (const k of NEEDS) need[k] = c01(obj(o.need)[k]);
  const jobs = {};
  for (const [k, n] of Object.entries(obj(o.jobs)).slice(0, 12)) if (Number.isFinite(n)) jobs[str(k, 16)] = Math.max(0, Math.round(n));
  return { by: str(o.by, 40) || 'me', at: fin(o.at), lvl: Math.max(0, Math.min(2, Math.round(fin(o.lvl)))), need, homes: Math.max(0, Math.round(fin(o.homes))), jobs,
    from: Math.max(0, Math.round(fin(o.from))), paid: fin(o.paid, -1),
    r: (Array.isArray(o.r) ? o.r : []).filter((r) => r && typeof r.n === 'string').slice(0, RES_MAX)
      .map((r, i) => ({ n: str(r.n, 30), p: str(r.p, 20) || 'farmer', h: Number.isFinite(r.h) ? Math.round(r.h) : 1000 + i, from: str(r.from, 40), d: fin(r.d), bed: xyz(r.bed) })) };
}
export function cleanOwn(v) {
  const out = freshOwn();
  for (const [k, t] of Object.entries(obj(obj(v).t)).slice(0, 8)) if (/^own:/.test(k)) out.t[str(k, 80)] = cleanOwnTown(t);
  return out;
}
saved('own', { fresh: freshOwn, clean: cleanOwn });

export const PROJECT_KINDS = ['bridge', 'lighthouse', 'hall', 'statue', 'harbour'];
export function freshProjects() { return { n: 1, list: [] }; }
const counts = (v, n = 8) => Object.fromEntries(Object.entries(obj(v)).slice(0, n).filter(([, x]) => Number.isFinite(x)).map(([k, x]) => [str(k, 30), Math.max(0, Math.round(x))]));
export function cleanProject(v) {
  const o = obj(v);
  if (!Number.isFinite(o.i) || typeof o.tn !== 'string' || !PROJECT_KINDS.includes(o.k)) return null;
  const L = obj(o.L);
  return { i: Math.round(o.i), tn: str(o.tn, 80), k: o.k, need: counts(o.need), got: counts(o.got), by: counts(o.by, 16),
    st: ['gather', 'build', 'done'].includes(o.st) ? o.st : 'gather', d: fin(o.d), done: fin(o.done, -1),
    L: [L.x0, L.z0, L.x1, L.z1, L.y].every(Number.isFinite) ? { x0: Math.round(L.x0), z0: Math.round(L.z0), x1: Math.round(L.x1), z1: Math.round(L.z1), y: Math.round(L.y), door: (L.door | 0) & 3 } : null,
    ...(Number.isFinite(o.job) ? { job: Math.round(o.job) } : {}) };
}
export function cleanProjects(v) {
  const o = obj(v), out = freshProjects();
  out.list = (Array.isArray(o.list) ? o.list : []).map(cleanProject).filter(Boolean).slice(-30);
  out.n = Math.max(1, Math.round(fin(o.n, 1)), ...out.list.map((p) => p.i + 1));
  return out;
}
saved('projects', { fresh: freshProjects, clean: cleanProjects });

export const ROLES = ['builder', 'farmer', 'explorer', 'guardian', 'cook', 'merchant'];
export function freshParty() { return { roles: {}, goals: [], hp: {}, d: -1 }; }
export function cleanParty(v) {
  const o = obj(v), out = freshParty();
  for (const [k, r] of Object.entries(obj(o.roles)).slice(0, 16)) if (ROLES.includes(r)) out.roles[str(k, 40)] = r;
  out.goals = (Array.isArray(o.goals) ? o.goals : []).filter((g) => g && typeof g.k === 'string').slice(0, 6)
    .map((g) => ({ k: str(g.k, 20), n: Math.max(0, Math.round(fin(g.n))), need: Math.max(1, Math.round(fin(g.need, 1))), done: !!g.done, d: fin(g.d), base: counts(g.base, 16), cur: counts(g.cur, 16) }));
  out.d = fin(o.d, -1);
  return out;                                           // (hp: who's where, live only)
}
saved('party', { fresh: freshParty, clean: cleanParty });

export const UNDO_MAX = 8000;                            // blocks one addition can take back
export function cleanAdded(v) {
  const out = {};
  for (const [k, a] of Object.entries(obj(v)).slice(0, 8)) {
    const o = obj(a), ops = [];
    if (Array.isArray(o.ops)) for (let i = 0; i + 5 < o.ops.length && ops.length < UNDO_MAX * 6; i += 6) { const q = o.ops.slice(i, i + 6); if (q.every(Number.isFinite)) ops.push(...q.map(Math.round)); }
    out[str(k, 40)] = { ops, what: str(o.what, 60), ...(Number.isFinite(o.job) ? { job: Math.round(o.job) } : {}), paid: counts(o.paid) };
  }
  return out;
}
saved('added', { fresh: () => ({}), clean: cleanAdded });

export const OWN = () => (S.own ||= freshOwn());
export const PJ = () => (S.projects ||= freshProjects());
export const PARTY = () => (S.party ||= freshParty());
export const ADDED = () => (S.added ||= {});
export const isHost = () => !T?.guest;
export const today = () => S?.day || 0;

// The world's community settings (recipe/sections/community.js), as the game reads them
export const DEFAULTS = Object.freeze({ charters: true, movers: 1, projects: 1, projectSize: 1, roles: true, perks: 1, addWorld: 'on', addPieces: 8 });
export function settings() {
  const r = S?.recipe?.community;
  return r && typeof r === 'object' ? { ...DEFAULTS, ...r } : DEFAULTS;
}

// Sounds of our own (the kit's synth): a town founded or grown, a gift to a project, a build placed, a role picked
export const sfx = {
  fanfare: (k) => [523, 659, 784, 1047, 1319].forEach((f, i) => k?.sound?.tone?.({ freq: f, dur: 0.28, type: 'triangle', vol: 0.07, delay: i * 0.09 })),
  give: (k) => { k?.sound?.tone?.({ freq: 660, to: 990, dur: 0.12, type: 'sine', vol: 0.07 }); k?.sound?.tone?.({ freq: 990, dur: 0.1, type: 'sine', vol: 0.05, delay: 0.1 }); },
  place: (k) => { k?.sound?.noise?.({ dur: 0.3, vol: 0.05 }); k?.sound?.tone?.({ freq: 220, to: 440, dur: 0.3, type: 'triangle', vol: 0.06 }); },
  role: (k) => k?.sound?.tone?.({ freq: 440, to: 660, dur: 0.15, type: 'square', vol: 0.03 }),
  undo: (k) => k?.sound?.tone?.({ freq: 500, to: 250, dur: 0.2, type: 'triangle', vol: 0.06 }),
};
