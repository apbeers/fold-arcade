// Villagers' talk: what it keeps and the small helpers every part of talk/ uses (a leaf: only state.js and
// saved.js). The world's talk is the host's (S.talk, saved with the world): the event log, which towns have
// heard what, and how each player stands with each villager. What each player has heard of the story's
// leads is their own (S.heard, saved with the player).
//
//   S.talk = { n: next event id, ev: [event], towns: { siteKey: town }, bonds: { playerKey: { villagerKey: bond } },
//              clue: { step, since, town }, gifts: { villagerKey: day they last gave you something } }
//   event  { i, k: kind, d: day (with the time), x, z, p: place, w: who (a player key), a: what, imp: 1-3, tn: town }
//   town   { n: name, x, z, era, seen: day, p: { house: [name, prof] }, k: { eventId: [day heard, from] } }
//   bond   { f: friendship -10..10, met, n: talks, g: gifts, h: help, x: harm, t: trades, last, gave: [likes found] }
//
// Saved fields are new keys (saved.js: no save version needed); clean() repairs anything damaged.

import { S, T, kk } from '../state.js';
import { saved } from '../saved.js';
import BASE from '../recipes/base.js';

export const EVENTS_MAX = 60;           // the event log's cap (oldest and smallest go first)
export const TOWNS_MAX = 40;            // towns kept track of (the farthest from everyone forgotten first)
export const BONDS_MAX = 160;           // villagers a player is remembered by
export const HEARD_MAX = 40;            // the leads a player's journal keeps

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const fin = (v, d = 0) => (Number.isFinite(v) ? v : d);
const str = (v, n = 60) => (typeof v === 'string' ? v.slice(0, n) : '');

export function freshTalk() { return { n: 1, ev: [], towns: {}, bonds: {}, clue: null, gifts: {} }; }
export function cleanTalk(v) {
  const o = obj(v), out = freshTalk();
  out.n = Math.max(1, Math.floor(fin(o.n, 1)));
  if (Array.isArray(o.ev)) for (const e of o.ev.slice(-EVENTS_MAX)) {
    if (!e || typeof e.k !== 'string' || !Number.isFinite(e.i)) continue;
    out.ev.push({ i: e.i, k: str(e.k, 16), d: fin(e.d), x: fin(e.x), z: fin(e.z), p: str(e.p), w: str(e.w, 40), a: str(e.a), imp: Math.max(1, Math.min(3, fin(e.imp, 1))), tn: str(e.tn, 80) });
    out.n = Math.max(out.n, e.i + 1);
  }
  const ids = new Set(out.ev.map((e) => e.i));
  for (const [key, t] of Object.entries(obj(o.towns)).slice(0, TOWNS_MAX)) {
    if (!t || !Number.isFinite(t.x) || !Number.isFinite(t.z)) continue;
    const k = {};
    for (const [id, h] of Object.entries(obj(t.k))) if (ids.has(+id) && Array.isArray(h) && Number.isFinite(h[0])) k[id] = [h[0], str(h[1])];
    const p = {};
    for (const [h, who] of Object.entries(obj(t.p))) if (Array.isArray(who)) p[h] = [str(who[0], 30), str(who[1], 20)];
    out.towns[key] = { n: str(t.n) || 'a town', x: t.x, z: t.z, era: str(t.era, 20), seen: fin(t.seen), p, k };
  }
  for (const [pk, list] of Object.entries(obj(o.bonds))) {
    const b = {};
    for (const [vk, x] of Object.entries(obj(list)).slice(-BONDS_MAX)) if (x && typeof x === 'object') b[vk] = cleanBond(x);
    out.bonds[str(pk, 40) || 'me'] = b;
  }
  const c = obj(o.clue);
  for (const [k, d] of Object.entries(obj(o.gifts)).slice(-200)) if (Number.isFinite(d)) out.gifts[k] = d;
  out.clue = typeof c.step === 'string' ? { step: c.step.slice(0, 60), since: fin(c.since), town: str(c.town, 80), who: str(c.who, 40), ev: fin(c.ev, -1) } : null;
  return out;
}
export function cleanBond(x) {
  const n = (v, lo = 0, hi = 1e6) => Math.max(lo, Math.min(hi, fin(v)));
  return { f: n(x.f, -10, 10), met: n(x.met, -1), n: n(x.n), g: n(x.g), h: n(x.h), x: n(x.x), t: n(x.t), last: n(x.last, -1),
    gave: Array.isArray(x.gave) ? x.gave.filter((s) => typeof s === 'string').slice(0, 6) : [] };
}
saved('talk', { fresh: freshTalk, clean: cleanTalk });

// The leads this player has heard (the journal's Now page lists them), their own: { i: clue or event id,
// s: step, t: text, from, at (a town), d: day, ok: confirmed (a second source, or seen) }
export function cleanHeard(v) {
  if (!Array.isArray(v)) return [];
  return v.filter((h) => h && typeof h.t === 'string').slice(-HEARD_MAX)
    .map((h) => ({ i: fin(h.i), s: str(h.s, 40), t: str(h.t, 200), from: str(h.from, 40), at: str(h.at), d: fin(h.d), ok: !!h.ok, u: !!h.u }));
}
saved('heard', { fresh: () => [], clean: cleanHeard, scope: 'player' });

export const TK = () => (S.talk ||= freshTalk());
// The game's clock in days (the day and the time of day together)
export const now = () => (S?.day || 0) + (S?.time || 0);
// A villager's key, the same as their trade stock's (villagers.js)
export const vkey = (m) => `${m.village}#${m.house}`;
// A player's key in the bonds and the event log: the host's own player is 'me'; others by their name.
export const meKey = () => (T?.guest ? T.nameOf(T.s.me) || 'guest' : 'me');
export const keyOf = (from) => (from == null ? 'me' : T?.nameOf?.(from) || `player ${from}`);
// How a player is named to someone else ('me' is the host's player)
export function playerName(key) {
  if (key === meKey()) return 'you';
  if (key === 'me') return T?.active ? T.nameOf?.(0) || 'the traveller' : 'the traveller';
  return key || 'someone';
}
// The world's talk settings (recipe/sections/talk.js), as the game reads them
export const DEFAULTS = Object.freeze({ ...BASE.talk });   // (the base game's: recipes/base.js)
export function settings() {
  const r = S?.recipe?.talk;
  return r && typeof r === 'object' ? { ...DEFAULTS, ...r } : DEFAULTS;
}
// Small seeded hashes (a number 0..1 from strings and numbers): personalities and spreading are the same
// every time for the same world.
export function hashOf(...parts) {
  let h = 2166136261 ^ (S?.seed | 0);
  for (const p of parts) { const s = String(p); for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h = Math.imul(h ^ 0x9e37, 2246822519); }
  h ^= h >>> 15; h = Math.imul(h, 2654435761); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
export const pick = (list, ...parts) => list[Math.floor(hashOf(...parts) * list.length) % list.length];
export const isHost = () => !T?.guest;
export const kit = () => kk;
