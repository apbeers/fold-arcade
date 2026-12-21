// A stand-in for k.net in plain Node: links between pretend phones that deliver as the kit's do (JSON
// copies, in order), optionally late by a random number of polls and in bursts, and a pairing that matches
// one host() with one join() without QR codes. For the multiplayer contract tests (bots/kit-session.mjs,
// bots/kit-lockstep.mjs); a game's own two-phone bots may use it too.
//
//   const net = fakeNet();  const [a, b] = await Promise.all([net.pair(true), net.pair(false)]);
//   const [x, y] = linkPair({ lag: 3 });  x.send(m); …; y.receive()  (lagged links: call tick() each step)

import { Session, Smooth } from '../../../kit/session.js';

export class FakeLink {
  constructor(isHost, lag = 0) { this.isHost = isHost; this.lag = lag; this.queue = []; this.later = []; this.open = true; this.closed = false; this.sent = 0; this.ready = Promise.resolve(this); }
  send(m) {
    if (!this.open) return false;
    const s = JSON.stringify(m); this.sent += s.length;
    const copy = JSON.parse(s);
    if (this.lag) this.peer.later.push([1 + Math.floor(Math.random() * this.lag), copy]); else this.peer.queue.push(copy);
    return true;
  }
  // lagged links: one poll passes (messages due now arrive, in the order they were sent)
  tick() { for (const e of this.later) e[0]--; while (this.later.length && this.later[0][0] <= 0) this.queue.push(this.later.shift()[1]); }
  receive() { this.tick(); const q = this.queue; this.queue = []; return q; }
  close() { if (this.closed) return; this.open = false; this.closed = true; this.peer.close(); }
  get buffered() { return 0; }
}

export function linkPair({ lag = 0 } = {}) {
  const a = new FakeLink(true, lag), b = new FakeLink(false, lag);
  a.peer = b; b.peer = a;
  return [a, b];
}

// One pairing room shared by every fakeNet() made from it: host() and join() meet in the order they come.
export function fakeNet(room = fakeNet.room ||= { host: [], guest: [] }) {
  const net = {
    pairing: false,
    pair: (asHost) => new Promise((resolve) => {
      const other = room[asHost ? 'guest' : 'host'].shift();
      if (!other) { room[asHost ? 'host' : 'guest'].push(resolve); return; }
      const [h, g] = linkPair();
      if (asHost) { resolve(h); other(g); } else { resolve(g); other(h); }
    }),
  };
  net.session = (opts) => new Session(net, opts);
  net.Smooth = Smooth;
  return net;
}
