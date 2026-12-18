// Lockstep for two phones: both run the same deterministic game and swap only inputs.
//
//   const ls = new Lockstep(link, { delay: 3 });
//   // every kit update step:
//   ls.poll();                          // read the link
//   ls.local(bits);                     // this phone's input (an integer), sent for a later frame
//   while (ls.ready()) {                // inputs from both phones for the next frame are here
//     const [p0, p1] = ls.inputs();     // p0 = host, p1 = guest (the same on both phones)
//     step(p0, p1);
//     ls.advance(hashOfState());        // optional hash every frame: desync shows in ls.desync
//   }
//   ls.stalled                          // seconds spent waiting for the other phone
//
// Inputs are scheduled `delay` frames ahead, which hides the network's round trip on a
// home Wi-Fi (~10-30 ms) at 50 ms of input delay. Each message carries the last few
// inputs too, so one lost or late message costs nothing. Both phones must step the game
// only through ready()/advance(): the simulation then sees the same inputs on both.

export class Lockstep {
  constructor(link, { delay = 3, redundancy = 8, checkEvery = 30 } = {}) {
    this.link = link;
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
  }

  poll() {
    for (const m of this.link.receive()) {
      if (m && m.ls === 'in') {
        const map = this.inputs_[1 - this.me];
        for (const [f, b] of m.i) if (f >= this.frame && !map.has(f)) map.set(f, b);
        if (m.h) for (const [f, hv] of m.h) { const mine = this.hashes.get(f); if (mine != null && mine !== hv && this.desync == null) this.desync = f; }
      } else this.other.push(m);
    }
    this.stalled = (performance.now() - this.lastStep) / 1000;
  }

  // Messages that weren't inputs (game chat: rematch, quit...).
  messages() { const o = this.other; this.other = []; return o; }

  local(bits) {
    // don't run more than `delay` frames ahead of the simulation
    if (this.nextLocal > this.frame + this.delay) return;
    const f = this.nextLocal++;
    this.inputs_[this.me].set(f, bits);
    this.sent.push([f, bits]);
    if (this.sent.length > this.redundancy) this.sent.shift();
    const h = [];
    for (const [hf, hv] of this.hashes) if (hf % this.checkEvery === 0 && hf > this.frame - 120) h.push([hf, hv]);
    this.link.send({ ls: 'in', i: this.sent, h: h.length ? h.slice(-2) : undefined });
  }

  ready() { return this.inputs_[0].has(this.frame) && this.inputs_[1].has(this.frame); }

  inputs() { return [this.inputs_[0].get(this.frame), this.inputs_[1].get(this.frame)]; }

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
