// Contract of kit/lockstep.js (k.net.Lockstep), in plain Node: two pretend phones run one tiny deterministic
// game over a laggy, bursty fake link (kit/tests/lib/fakenet.mjs) and stay frame for frame identical; neither runs more
// than `delay` frames ahead of the other; other messages pass through; a game that drifts apart is caught
// by its state hashes (ls.desync). (The games' own matches on top of it are tested with the games.)
//
//   node kit/tests/lockstep.mjs

import { check, done } from '../../tools/tests/lib/kit-stub.mjs';
import { linkPair } from './lib/fakenet.mjs';
import { Lockstep } from '../lockstep.js';

// the "game": a position each player moves with their input bits, and a hash of it
const play = ({ lag = 0, frames = 600, cheat = false } = {}) => {
  const [la, lb] = linkPair({ lag });
  const phones = [la, lb].map((link) => ({ ls: new Lockstep(link, { delay: 3 }), s: [0, 0], log: [] }));
  let maxAhead = 0;
  for (let t = 0; t < frames * 4 && phones.some((p) => p.ls.frame < frames); t++) {
    phones.forEach((p, i) => {
      p.ls.poll();
      p.ls.local((t * (i + 3)) % 5);
      while (p.ls.ready() && p.ls.frame < frames) {
        const [a, b] = p.ls.inputs();
        p.s[0] += a; p.s[1] += b;
        if (cheat && i === 1 && p.ls.frame === 200) p.s[0] += 1;   // one phone's game goes its own way
        p.log.push(`${a},${b}`);
        p.ls.advance(p.s[0] * 1000 + p.s[1]);
      }
      maxAhead = Math.max(maxAhead, p.ls.nextLocal - p.ls.frame);
    });
  }
  return { phones, maxAhead };
};

{
  const { phones: [A, B], maxAhead } = play({ lag: 0 });
  check('two phones step the same inputs, frame for frame', A.ls.frame === 600 && B.ls.frame === 600 && A.log.join() === B.log.join(), `frames ${A.ls.frame}/${B.ls.frame}`);
  check('…and end in the same state with no desync', A.s.join() === B.s.join() && A.ls.desync == null && B.ls.desync == null, `${A.s} / ${B.s}`);
  check('inputs are never more than `delay` frames ahead', maxAhead <= 4, `ahead ${maxAhead}`);
}
{
  const { phones: [A, B] } = play({ lag: 6 });
  check('over a laggy, bursty link: still identical (late inputs wait, none are lost)', A.ls.frame === 600 && A.log.join() === B.log.join() && A.ls.desync == null, `frames ${A.ls.frame}/${B.ls.frame}`);
}
{
  const { phones: [A, B] } = play({ cheat: true });
  check('a game that drifts apart is caught by the hashes', A.ls.desync != null || B.ls.desync != null, `desync at ${A.ls.desync ?? B.ls.desync}`);
}
{
  // as kit/duo.js sets it up over the internet: a longer delay, inputs sent a few frames at a time
  const [la, lb] = linkPair({ lag: 4 });
  for (const l of [la, lb]) { l.delay = 12; l.every = 3; }
  const phones = [la, lb].map((link) => ({ ls: new Lockstep(link), log: [] }));
  for (let t = 0; t < 2400 && phones.some((p) => p.ls.frame < 400); t++) {
    phones.forEach((p, i) => {
      p.ls.poll();
      p.ls.local((t * (i + 3)) % 5);
      while (p.ls.ready() && p.ls.frame < 400) { p.log.push(p.ls.inputs().join()); p.ls.advance(p.ls.frame); }
    });
  }
  const [A, B] = phones;
  check('with a long input delay and batched sends: still identical, frame for frame', A.ls.frame === 400 && B.ls.frame === 400 && A.log.join() === B.log.join(), `frames ${A.ls.frame}/${B.ls.frame}`);
  check('…and far fewer messages than frames', la.sent < 400 * 2 * 40, `${la.sent} bytes from one phone`);
}
{
  const [la, lb] = linkPair();
  const a = new Lockstep(la), b = new Lockstep(lb);
  la.send({ rematch: true });
  b.poll();
  check('messages that are not inputs come out of messages()', b.messages()[0]?.rematch === true && !b.messages().length);
  check('the host is player 0, the guest player 1', a.me === 0 && b.me === 1);
}
{
  // one phone catches up after a wait, plays the last frame of the game and stops: the other must still get there
  let stuck = 0;
  for (let last = 20; last < 60; last++) {
    const [la, lb] = linkPair();
    for (const l of [la, lb]) { l.delay = 4; l.every = 3; }
    const a = new Lockstep(la), b = new Lockstep(lb), over = (ls) => ls.frame >= last;
    const step = (ls) => { if (over(ls)) return; ls.poll(); ls.local(1); for (let n = 0; n < 4 && !over(ls) && ls.ready(); n++) { ls.inputs(); ls.advance(0); } };
    for (let t = 0; t < 400 && !(over(a) && over(b)); t++) { if (t % 23 > 8) step(a); if (t % 31 > 12) step(b); }
    if (!over(a) || !over(b)) stuck++;
  }
  check('the phone that reaches the end first never leaves the other one frame short', !stuck, `${stuck} of 40 endings stuck`);
}
{
  // the next game starts while this phone is still playing the last one: kept for the lobby, in order
  const [la, lb] = linkPair();
  const b = new Lockstep(lb);
  la.send({ t: 'pick', fighter: 2 }); la.send({ t: 'start', seed: 7 });
  new Lockstep(la).local(5);
  b.poll(); b.poll();
  check('what the friend sends for the next game waits for it', b.rest?.().map((m) => m.t || m.ls).join() === 'pick,start,in');
}

done();
