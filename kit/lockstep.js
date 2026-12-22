// Lockstep for two phones: both run the same deterministic game and swap only inputs.
//
//   const ls = new Lockstep(link);      // delay (frames) and every (send each n inputs) come from the link
//   // every kit update step:
//   ls.poll();                          // read the link
//   ls.local(bits);                     // this phone's input (an integer), sent for a later frame
//   while (ls.ready()) {                // inputs from both phones for the next frame are here
//     const [p0, p1] = ls.inputs();     // p0 = host, p1 = guest (the same on both phones)
//     step(p0, p1);
//     ls.advance(hashOfState());        // optional hash every frame: desync shows in ls.desync
//   }
//   ls.rest()                           // the game's over here: what came that wasn't its inputs (the friend may be on
//                                       // to the next game already). kit/together.js reads it in the lobby
//   ls.stalled                          // seconds spent waiting for the other phone
//
// Inputs are scheduled `delay` frames ahead, which hides the trip through the server (kit/duo.js measures it
// and sets the delay). Inputs go `every` few frames at a time (the server limits messages), each message
// carrying the last several too. Both phones must step the game only through ready()/advance(): the
// simulation then sees the same inputs on both.

export class Lockstep {
  constructor(link, { delay = link.delay || 3, every = link.every || 1, redundancy = Math.max(8, delay + every), checkEvery = 30 } = {}) {
    this.link = link; link.ls = this;     // (kit/together.js says it when the other phone keeps us waiting)
    this.every = every;
    this.unsent = 0;
    this.sentAt = 0;
    this.delay = delay;
    this.redundancy = redundancy;
    this.checkEvery = checkEvery;
    this.me = link.isHost ? 0 : 1;
    this.frame = 0;                       // next frame to simulate
    this.nextLocal = delay;               // next frame this phone's input is for
    this.inputs_ = [new Map(), new Map()];
    for (let f = 0; f < delay; f++) { this.inputs_[0].set(f, 0); this.inputs_[1].set(f, 0); }
    this.sent = [];                       // [frame, bits] recently sent
    this.hashes = new Map();              // frame -> my hash
    this.desync = null;                   // frame where the hashes differed
    this.stalled = 0;
    this.lastStep = performance.now();
    this.other = [];                      // non-input messages from the other phone
    this.held = [];                       // the next game's start, and all that came after it
    this.posted = delay - 1;              // the last frame whose input the other phone has been sent
  }

  poll() {
    for (const m of this.link.receive()) {
      if (this.held.length || m?.t === 'start') this.held.push(m);
      else if (m && m.ls === 'in') {
        const map = this.inputs_[1 - this.me];
        for (const [f, b] of m.i) if (f >= this.frame && !map.has(f)) map.set(f, b);
        if (m.h) for (const [f, hv] of m.h) { const mine = this.hashes.get(f); if (mine != null && mine !== hv && this.desync == null) this.desync = f; }
      } else this.other.push(m);
    }
    this.stalled = (performance.now() - this.lastStep) / 1000;
  }

  // Messages that weren't inputs (game chat: rematch, quit...).
  messages() { const o = this.other; this.other = []; return o; }
  rest() { const o = [...this.other, ...this.held]; this.other = []; this.held = []; return o; }

  local(bits) {
    // don't run more than `delay` frames ahead of the simulation
    if (this.nextLocal > this.frame + this.delay) {
      // waiting on the other phone: say ours again now and then, in case it never got them
      if (this.every > 1 && performance.now() - this.sentAt > 500) this.post();
      return;
    }
    const f = this.nextLocal++;
    this.inputs_[this.me].set(f, bits);
    this.sent.push([f, bits]);
    if (this.sent.length > this.redundancy) this.sent.shift();
    if (++this.unsent >= this.every || this.nextLocal > this.frame + this.delay) this.post();
  }

  post() {
    this.unsent = 0;
    this.posted = this.nextLocal - 1;
    this.sentAt = performance.now();
    const h = [];
    for (const [hf, hv] of this.hashes) if (hf % this.checkEvery === 0 && hf > this.frame - 120) h.push([hf, hv]);
    this.link.send({ ls: 'in', i: this.sent, h: h.length ? h.slice(-2) : undefined });
  }

  ready() { return this.inputs_[0].has(this.frame) && this.inputs_[1].has(this.frame); }

  // The next frame's inputs. (Ours goes out before it's played: this may be the game's last frame, and the other
  // phone needs it to get there too.)
  inputs() {
    if (this.frame > this.posted) this.post();
    return [this.inputs_[0].get(this.frame), this.inputs_[1].get(this.frame)];
  }

  advance(hash) {
    this.inputs_[0].delete(this.frame); this.inputs_[1].delete(this.frame);
    if (hash != null && this.frame % this.checkEvery === 0) {
      this.hashes.set(this.frame, hash);
      if (this.hashes.size > 8) this.hashes.delete(this.hashes.keys().next().value);
    }
    this.frame++;
    this.lastStep = performance.now();
    this.stalled = 0;
  }
}
