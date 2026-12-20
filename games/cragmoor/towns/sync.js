// Living towns when playing together. The host runs every town (days, builders, repairs, villagers' days);
// guests see what's built through the world's own block messages and the villagers as creatures. A guest's
// commission or chore is agreed and paid for on their phone (deals.js) and sent to the host ('townact'), who
// starts it under the guest's name; the host sends guests a short copy of the lively towns ('townst', every
// few seconds when it changed) so their noticeboards, prices and villagers' facts match.

import { S, T as TT } from '../state.js';
import { keyOf } from '../talk/store.js';
import { TW, cleanTown } from './store.js';
import { livelyNow } from './places.js';
import { KINDS } from './plans.js';
import { CHORES, beginBuild, net } from './deals.js';
import { startJob } from './work.js';

const fin = Number.isFinite;
let syncT = 0, last = '';
export function townMessages(T) {
  if (!T?.extra || T.extra.townact) return;
  T.extra.townact = (d, from) => {
    if (!T.host || !d || typeof d !== 'object' || !S) return;
    const who = T.nameOf?.(from) || keyOf(from), j = d.job || {};
    if (typeof j.tn !== 'string' || !TW().t[j.tn] || typeof j.k !== 'string') return;
    const base = { k: j.k, tn: j.tn, w: who, by: String(j.by || '').slice(0, 90), nm: String(j.nm || '').slice(0, 30) };
    if (KINDS[j.k] && j.L && [j.L.x0, j.L.z0, j.L.x1, j.L.z1, j.L.y].every(fin)) {
      const L = { x0: j.L.x0, z0: j.L.z0, x1: j.L.x1, z1: j.L.z1, y: j.L.y, door: (j.L.door | 0) & 3 };
      if (Math.abs(L.x1 - L.x0) > 30 || Math.abs(L.z1 - L.z0) > 30) return;
      beginBuild({ ...base, L, to: Array.isArray(j.to) && j.to.every(fin) ? j.to.slice(0, 2) : undefined });
    } else if (CHORES[j.k] && j.k !== 'escort') {
      startJob({ ...base, what: CHORES[j.k].name, t: Math.min(3000, Math.max(1, +j.t || 60)), ...(fin(j.x) ? { x: j.x, y: j.y, z: j.z } : {}), ...(typeof j.to === 'string' ? { to: j.to.slice(0, 80), item: j.item | 0, cnt: j.cnt | 0 } : {}) });
    }
  };
  T.extra.townst = (d) => {
    if (T.host || !d?.t || !T.welcomed || typeof d.t !== 'object') return;
    const t = {};
    for (const [k, v] of Object.entries(d.t).slice(0, 20)) t[String(k).slice(0, 80)] = cleanTown(v);
    S.towns = { d: -1, n: 1, t, jobs: (Array.isArray(d.j) ? d.j : []).slice(0, 12).filter((j) => j && t[j.tn]).map((j) => ({ k: String(j.k).slice(0, 16), tn: j.tn, w: String(j.w || '').slice(0, 40), nm: String(j.nm || '').slice(0, 30), n0: +j.n0 || 0, left: +j.left || 0, what: String(j.what || '').slice(0, 40) })) };
  };
  net.send = (job) => T.s?.send('townact', { job: { ...job, m: undefined } });
}
export function tickTownSync(dt) {
  const T = TT;
  if (!T) return;
  townMessages(T);
  if (!T.host || !T.active || !T.s || (syncT -= dt) > 0) return;
  syncT = 4;
  const t = {};
  for (const e of livelyNow()) t[e.key] = { ...e.t, dmg: {} };
  const j = TW().jobs.filter((x) => t[x.tn]).map((x) => ({ k: x.k, tn: x.tn, w: x.w, nm: x.nm, n0: x.n0, left: x.ops ? x.ops.length / 5 : 0, what: x.what }));
  const s = JSON.stringify([t, j]);
  if (s === last) return;
  last = s;
  T.s.send('townst', { t, j });
}
