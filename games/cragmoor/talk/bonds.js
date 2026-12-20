// Villagers' talk: how each villager stands with each player. Every player is remembered on their own
// (in a shared world too): met, how many talks, gifts, help (tasks done, houses rebuilt), harm (hitting them
// or their animals), trades, and a friendship from -10 to 10 that these move. The host keeps them (S.talk.bonds,
// with the world); a guest's phone asks the host to note what its player did ('talkact' messages) and reads
// the host's copy (sync.js).
//
//   bondOf(m, who)          the bond (a fresh one if they've never met); who: a player key (store.js meKey)
//   noteBond(m, what, n)    'talk' | 'gift' | 'trade' | 'help' | 'harm', for this phone's player
//   friendWord(f)           how it reads: 'a stranger', 'a friend', ...

import { T } from '../state.js';
import { TK, now, vkey, meKey, cleanBond, BONDS_MAX, isHost } from './store.js';

const fresh = () => cleanBond({ met: -1, last: -1 });
export function bondOf(m, who = meKey()) {
  const b = TK().bonds[who]?.[typeof m === 'string' ? m : vkey(m)];
  return b || fresh();
}
// What each thing does to a friendship (a gift's worth comes as n: 2 loved, 1 fine, -1 disliked)
const WEIGHT = { talk: 0.25, gift: 1, trade: 0.15, help: 2, harm: -3 };
export function applyBond(who, key, what, n = 1) {
  const tk = TK(), list = (tk.bonds[who] ||= {});
  const b = list[key] || (list[key] = fresh());
  const t = now();
  if (b.met < 0) b.met = t;
  if (what === 'talk') { if (t - b.last > 0.5) b.f = Math.min(10, b.f + WEIGHT.talk); b.n++; }
  else if (what === 'gift') { b.g++; b.f = Math.max(-10, Math.min(10, b.f + WEIGHT.gift * n)); }
  else if (what === 'trade') { b.t++; b.f = Math.min(10, b.f + WEIGHT.trade); }
  else if (what === 'help') { b.h++; b.f = Math.min(10, b.f + WEIGHT.help); }
  else if (what === 'harm') { b.x++; b.f = Math.max(-10, b.f + WEIGHT.harm * n); }
  b.last = t;
  // a player remembered by too many: the longest unseen go first
  const keys = Object.keys(list);
  if (keys.length > BONDS_MAX) { keys.sort((a, c) => list[a].last - list[c].last); for (const k of keys.slice(0, keys.length - BONDS_MAX)) delete list[k]; }
  return b;
}
export function noteBond(m, what, n = 1, extra = null) {
  if (!m?.village) return null;
  if (!isHost()) { T?.s?.send('talkact', { a: 'bond', v: vkey(m), w: what, n, x: extra }, 0); return localBond(m, what, n); }
  const b = applyBond(meKey(), vkey(m), what, n);
  if (extra?.gave && !b.gave.includes(extra.gave)) b.gave = [...b.gave, extra.gave].slice(-6);
  return b;
}
// A guest's own copy until the host's arrives (so a gift shows at once)
function localBond(m, what, n) { return applyBond(meKey(), vkey(m), what, n); }
// Everyone in a town remembers harm to one of them (or their animals), a little
export function townBond(townKey, who, what, n = 0.3) {
  const t = TK().towns[townKey];
  if (!t) return;
  for (const house of Object.keys(t.p)) applyBond(who, `${townKey}#${house}`, what, n);
}
export function friendWord(f) {
  return f <= -5 ? 'someone they fear and dislike' : f < -1 ? 'someone they don\'t trust' : f < 1 ? 'a stranger' : f < 3 ? 'a familiar face' : f < 6 ? 'a friend' : 'a dear friend';
}
// The other players this villager knows (for "your friend Ash was here yesterday")
export function othersKnown(m, me = meKey()) {
  const out = [], key = vkey(m);
  for (const [who, list] of Object.entries(TK().bonds)) {
    if (who === me || !list[key]) continue;
    out.push({ who, ...list[key] });
  }
  return out.sort((a, b) => b.last - a.last).slice(0, 3);
}
export const bondsDebug = { applyBond, fresh, WEIGHT };
