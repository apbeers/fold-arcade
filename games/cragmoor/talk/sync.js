// Villagers' talk when playing together. The host keeps the world's talk (events, gossip, bonds) and sends
// it to guests ('talkst', a few seconds after it changes); a guest's phone sends what its player did
// ('talkact': an event, or a bond: a talk, gift, trade, harm), which the host checks and applies under that
// player's name. Conversations themselves run on each phone (the model is each phone's own), from the
// host's facts. Registered on together.js's extra handlers the first time a game is playing together.

import { S, T as TT } from '../state.js';
import { TK, keyOf, cleanTalk } from './store.js';
import { addEvent, KINDS } from './events.js';
import { applyBond } from './bonds.js';

const BOND_KINDS = ['talk', 'gift', 'trade', 'help', 'harm'];
let syncT = 0, last = '';
export function talkMessages(T) {   // (T: together.js's, or a test's stand-in)
  if (!T?.extra || T.extra.talkact) return;
  T.extra.talkact = (d, from) => {
    if (!T.host || !d || typeof d !== 'object' || !S) return;
    const who = T.nameOf?.(from) || keyOf(from);
    if (d.a === 'ev' && KINDS[d.k] && !['choice', 'story', 'boss', 'clue'].includes(d.k)) {
      const o = d.o && typeof d.o === 'object' ? d.o : {};
      addEvent(d.k, { x: +o.x, z: +o.z, a: typeof o.a === 'string' ? o.a.slice(0, 60) : '', p: typeof o.p === 'string' ? o.p.slice(0, 60) : '', imp: Math.min(2, +o.imp || 0) || undefined, w: who });
    } else if (d.a === 'bond' && typeof d.v === 'string' && BOND_KINDS.includes(d.w)) {
      const n = Math.max(-1, Math.min(2, +d.n || 1));
      const b = applyBond(who, d.v.slice(0, 80), d.w, n);
      if (typeof d.x?.gave === 'string' && !b.gave.includes(d.x.gave)) b.gave = [...b.gave, d.x.gave.slice(0, 20)].slice(-6);
    }
  };
  T.extra.talkst = (d) => {
    if (T.host || !d?.t || !T.welcomed) return;
    S.talk = cleanTalk(d.t);
  };
}
// The host: send the talk to guests when it changed (at most every 3 s)
export function tickSync(dt) {
  const T = TT;
  if (!T) return;
  talkMessages(T);
  if (!T.host || !T.active || !T.s) return;
  if ((syncT -= dt) > 0) return;
  syncT = 3;
  const s = JSON.stringify(TK());
  if (s === last) return;
  last = s;
  T.s.send('talkst', { t: TK() });
}
