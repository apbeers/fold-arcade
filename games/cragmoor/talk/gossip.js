// Villagers' talk: gossip. Who has heard what. An event (events.js) starts with the towns that saw it
// happen; inside a town it spreads from person to person over a day or so (each villager hears it at their
// own moment, from someone who knew before them: "the miller told me"); between towns it travels with
// traders and travellers, sooner to near towns and for bigger news. Towns far from every player are only
// brought up to date once a game day, in summary ("travellers say…"), so a big world costs little.
// The world recipe's talk.gossip sets the pace (0: news never leaves the town that saw it).
//
//   seeTowns()        notes the towns near players and who lives in them (from the villagers loaded)
//   knows(m, ev)      what villager m knows of an event: null, or { since, from } (from: '' they saw it)
//   newsFor(m, n)     the n things villager m knows, most worth telling first
//   tickGossip(dt)    the host's spreading, in slices (the 'gossip' system, sched.js)

import { S, dayLength } from '../state.js';
import { CHUNK } from '../defs.js';
import { sitesNear } from '../sites.js';
import { TK, now, vkey, hashOf, settings, TOWNS_MAX } from './store.js';
import { KINDS, onEvent, eventById } from './events.js';

const NEAR = 700;            // towns closer than this trade news often
const FAR_TIER = 900;        // towns farther than this from every player are brought up to date daily
export const stats = { ms: 0, ops: 0, passes: 0, towns: 0 };
const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// ---------------------------------------------------------------- towns
const players = () => [S.player, ...(S.others || [])];
export function townOf(key) { return TK().towns[key] || null; }
export function addTown(site) {
  const tk = TK();
  let t = tk.towns[site.key];
  if (!t) {
    t = tk.towns[site.key] = { n: site.name || 'a town', x: Math.round(site.x), z: Math.round(site.z), era: site.era || '', seen: now(), p: {}, k: {} };
    // what the towns near it already know of the biggest news (a town just found isn't behind on everything)
    for (const e of tk.ev) if (e.imp >= 2 && heardNearby(e, t)) t.k[e.i] = [e.d + 0.5, 'travellers'];
    forgetFarTowns();
  }
  t.seen = now();
  return t;
}
const heardNearby = (e, t) => Math.hypot(e.x - t.x, e.z - t.z) < NEAR && Object.values(TK().towns).some((o) => o !== t && o.k[e.i]);
function forgetFarTowns() {
  const tk = TK(), keys = Object.keys(tk.towns);
  if (keys.length <= TOWNS_MAX) return;
  const far = (t) => Math.min(...players().map((p) => Math.hypot(p.x - t.x, p.z - t.z)));
  keys.sort((a, b) => far(tk.towns[b]) - far(tk.towns[a]));
  for (const k of keys.slice(0, keys.length - TOWNS_MAX)) delete tk.towns[k];
}
// The towns whose people are loaded, and who they are (names and trades, for "the smith told me")
let seeT = 0;
const sites = new Map();
export function seeTowns(dt = 1) {
  if ((seeT -= dt) > 0) return;
  seeT = 4;
  for (const m of S.mobs) {
    if (m.type !== 'villager' || !m.village || m.prof === 'story') continue;
    let t = TK().towns[m.village];
    if (!t) {
      let s = sites.get(m.village);
      if (s === undefined) {
        s = sitesNear(S.seed, Math.floor(m.x / CHUNK), Math.floor(m.z / CHUNK), 2).find((x) => x.key === m.village) || null;
        if (sites.size > 200) sites.clear();
        sites.set(m.village, s);
      }
      t = addTown(s || { key: m.village, name: '', x: m.x, z: m.z });
    }
    t.seen = now();
    if (m.name && Number.isFinite(m.house)) t.p[m.house] = [m.name, m.prof || ''];
  }
}

// ---------------------------------------------------------------- an event starts with its witnesses
onEvent((ev, site) => {
  const tk = TK(), K = KINDS[ev.k];
  if (site) addTown(site);
  let any = false;
  for (const [key, t] of Object.entries(tk.towns)) {
    const d = Math.hypot(t.x - ev.x, t.z - ev.z);
    if (key === ev.tn || d < K.see) { t.k[ev.i] = [ev.d, '']; any = true; }
  }
  // news nobody saw (a find, a choice far away): the nearest town hears it from whoever did it
  if (!any) {
    let best = null, bd = 400;
    for (const t of Object.values(tk.towns)) { const d = Math.hypot(t.x - ev.x, t.z - ev.z); if (d < bd) { bd = d; best = t; } }
    if (best) best.k[ev.i] = [ev.d, ev.w ? `@${ev.w}` : 'travellers'];
  }
});

// ---------------------------------------------------------------- inside a town
const pace = () => Math.max(0, Math.min(3, settings().gossip ?? 1));
// When villager (key) hears of an event their town knows, in days after the town first heard of it
function delayFor(key, ev, src) {
  if (src === 'clue') return key === TK().clue?.who ? 0 : 0.2 + hashOf(key, ev.i, 'hear') * (1.5 / Math.max(0.2, pace()));   // a story's lead: one teller first (clues.js)
  const h = hashOf(key, ev.i, 'hear');
  if (src === '' && h < 0.35) return 0;              // they saw it happen
  const g = pace();
  if (!g) return Infinity;
  return h * (1.5 / g) * (ev.imp >= 3 ? 0.5 : 1);
}
export function knows(m, ev) {
  if (!m?.village || !ev) return null;
  const t = TK().towns[m.village], h = t?.k?.[ev.i];
  if (!h) return null;
  const key = vkey(m), wait = delayFor(key, ev, h[1]);
  if (now() < h[0] + wait) return null;
  return { since: h[0] + wait, from: wait === 0 ? (h[1] === 'clue' ? '' : h[1]) : tellerOf(t, m, ev, h, wait) };
}
// Who told them: the neighbour who heard it just before them, or the traveller who brought it to the town
function tellerOf(t, m, ev, h, wait) {
  let best = null, bw = -1;
  for (const [house, [name, prof]] of Object.entries(t.p)) {
    if (+house === m.house || !name) continue;
    const w = delayFor(`${m.village}#${house}`, ev, h[1]);
    if (w < wait && w > bw) { bw = w; best = `${name}${prof ? ` the ${prof}` : ''}`; }
  }
  if (!best && h[1] === 'clue') { const w = TK().clue?.who, o = w && t.p[w.slice(w.lastIndexOf('#') + 1)]; return o ? `${o[0]}${o[1] ? ` the ${o[1]}` : ''}` : 'a neighbour'; }
  return best || h[1] || 'a neighbour';
}
// What villager m knows, most worth telling first (big and recent)
export function newsFor(m, n = 5, kinds = null) {
  const out = [];
  for (const ev of TK().ev) {
    if (kinds ? !kinds.includes(ev.k) : ev.k === 'clue') continue;   // a story's lead is told as a lead (clues.js), not news
    const k = knows(m, ev);
    if (k) out.push({ ev, ...k });
  }
  const t = now();
  out.sort((a, b) => (b.ev.imp * 2 - (t - b.ev.d)) - (a.ev.imp * 2 - (t - a.ev.d)));
  return out.slice(0, n);
}

// ---------------------------------------------------------------- between towns (the host, in slices)
let hourT = 0, queue = [], hour = 0;
export function tickGossip(dt, budget = 0.3) {
  if (!S || S.phase === 'title') return;
  const t0 = clock();
  seeTowns(dt);
  const len = dayLength() / 24;
  if ((hourT -= dt) <= 0) {
    hourT = len;
    hour = Math.floor(now() * 24);
    const daily = hour % 24 === 0;
    queue = Object.keys(TK().towns).filter((k) => daily || nearAnyone(TK().towns[k]));
    stats.passes++;
  }
  while (queue.length && clock() - t0 < budget) spreadFrom(queue.shift());
  stats.ms += clock() - t0;
}
const nearAnyone = (t) => players().some((p) => Math.hypot(p.x - t.x, p.z - t.z) < FAR_TIER);
function spreadFrom(key) {
  const tk = TK(), A = tk.towns[key], g = pace();
  if (!A) return;
  stats.towns++;
  const t = now();
  for (const id of Object.keys(A.k)) {
    const ev = eventById(+id);
    if (!ev) { delete A.k[id]; continue; }
    if (!g) continue;
    const since = t - A.k[id][0];
    if (since < 0.3 / g) continue;
    for (const [bk, B] of Object.entries(tk.towns)) {
      stats.ops++;
      if (bk === key || B.k[id]) continue;
      const d = Math.hypot(A.x - B.x, A.z - B.z);
      if (d < NEAR) {
        const chance = g * 0.08 * (ev.imp / 2) * (1 - d / NEAR);
        if (hashOf(id, key, bk, hour) < chance) B.k[id] = [t, `a trader from ${A.n}`];
      } else if (ev.imp >= 3 && since > 2 / g) B.k[id] = [t, 'travellers'];
    }
  }
}
export const gossipDebug = { delayFor, spreadFrom, forgetFarTowns, reset: () => { hourT = 0; queue = []; seeT = 0; sites.clear(); }, get queue() { return queue; } };
