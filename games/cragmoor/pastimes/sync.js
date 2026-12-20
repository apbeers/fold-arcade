// Pastimes when playing together. The host keeps the world's side of them (waystones, the towns' boards and
// their bounties, fruit trees) and sends it to guests ('pastst', a few seconds after it changes); a guest asks
// the host for what changes the world or needs checking ('pastact': travel, a waystone set down, a bounty, a tree
// planted) and the host answers that guest alone ('pastres'). Each pastime registers its own handlers here.
// Registered on together.js's extra handlers the first time a game is playing together (like talk/sync.js).
//
//   onAct(a, (d, who, from) => reply | null)   the host: a guest's request (a reply goes back to them)
//   onRes(a, (d) => {})                         a guest: the host's answer
//   ask(a, d)                                   a guest: send a request to the host (false: not a guest)
//   shared(key)                                 world fields sent to guests: S[key] (the host's copy wins)

import { S, T as TT } from '../state.js';
import { system } from '../sched.js';

const ACTS = {}, RESES = {}, SHARED = [];
export const onAct = (a, fn) => { ACTS[a] = fn; };
export const onRes = (a, fn) => { RESES[a] = fn; };
export const shared = (key, clean = (v) => v) => { SHARED.push({ key, clean }); };
export const stats = { sent: 0, acts: 0 };

export function pastMessages(T) {   // (T: together.js's, or a test's stand-in)
  if (!T?.extra || T.extra.pastact) return;
  T.extra.pastact = (d, from) => {
    if (!T.host || !d || typeof d !== 'object' || !S || typeof d.a !== 'string' || !ACTS[d.a]) return;
    stats.acts++;
    let r = null;
    try { r = ACTS[d.a](d, T.nameOf?.(from) || `player ${from}`, from); } catch (e) { console.warn('Cragmoor pastimes: a guest\'s request failed', e); }
    if (r && T.s) T.s.send('pastres', { a: d.a, ...r }, from);
  };
  T.extra.pastres = (d) => {
    if (T.host || !d || typeof d.a !== 'string' || !RESES[d.a]) return;
    try { RESES[d.a](d); } catch (e) { console.warn('Cragmoor pastimes: the host\'s answer failed', e); }
  };
  T.extra.pastst = (d) => {
    if (T.host || !d || typeof d !== 'object') return;
    for (const f of SHARED) if (d[f.key] !== undefined) { try { S[f.key] = f.clean(d[f.key]); } catch { /* keep ours */ } }
  };
}
// A guest's request to the host
export function ask(a, d = {}) {
  const T = TT;
  if (!T?.guest || !T.s) return false;
  T.s.send('pastact', { ...d, a }, 0);
  return true;
}
export const isGuest = () => !!TT?.guest;

// The host: the shared fields to guests when they changed (at most every 3 s, and every 15 s regardless)
let syncT = 0, last = '', fullT = 0;
function tickPastSync(dt) {
  const T = TT;
  if (!T) return;
  pastMessages(T);
  if (!T.host || !T.active || !T.s) return;
  fullT += dt;
  if ((syncT -= dt) > 0) return;
  syncT = 3;
  const d = Object.fromEntries(SHARED.map((f) => [f.key, S[f.key]]));
  const s = JSON.stringify(d);
  if (s === last && fullT < 15) return;           // (unchanged: again every 15 s, for a guest who just came)
  last = s; fullT = 0;
  T.s.send('pastst', d);
  stats.sent++;
}
system('pastimesSync', { phase: 'frame', eco: 'run', order: 480, budget: 0.1, tick: (dt) => tickPastSync(dt) });
export const syncDebug = { ACTS, RESES, SHARED, reset: () => { syncT = 0; last = ''; fullT = 0; } };
