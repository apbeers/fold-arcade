// Links between two pretend phones that deliver as the kit's do (JSON copies, in order), optionally late by
// a random number of polls and in bursts: for kit/tests/lockstep.mjs. (Whole rooms: lib/fakecloud.mjs.)
//
//   const [x, y] = linkPair({ lag: 3 });  x.send(m); …; y.receive()  (lagged links: call tick() each step)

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
