// One link between two phones in an online room (kit/online.js), through the server's relay: the server only
// passes the messages on (it never reads or keeps them). Nothing sent is lost while a phone is briefly away:
// frames are numbered, kept until the other phone says it has them, and sent again when it (or this phone)
// is back.
//
//   const l = new PeerLink({ to, out, pace, up, stamp, sid })
//   l.send(json, { live, keep })   live: only worth sending now (positions): dropped while the other is away
//                                  keep: listed by unsent() until it arrives (what a host that lost its place
//                                  still has to tell the next one)
//   l.receive()      what came in      l.relayed(data)   a relayed frame from the other phone
//   l.tick(now)      often: sends what waits, says what arrived
//   l.resume()       this phone is back on the server: say what we have, ask for what we missed
//   l.sleep() / l.wake()   the other phone has been away too long to queue for / is back: it's told it missed
//                          things (`missed` on its side); what it sent still arrives
//   l.lastIn         when anything last came in (a big message's pieces too)
//
// A frame: { p: [messages], s, n, a }: s the session (the guest's link makes it, the host's answers with it), n this
// frame's number, a the last one received in a row; without p, just word of that, with m: the last number sent,
// r: send again what's after a, b: what's before b is gone. An older kit's frames have only p: they're taken as they come.
//
// Everything waiting is packed into frames of at most RELAY_FRAME bytes, gathered for GATHER_MS first (so a
// burst of small messages is one frame) and sent only as fast as `pace()` allows (the server's limit per
// phone): send positions as often as you like, big things rarely (a chunk of a world).

const RELAY_FRAME = 7800;      // one frame's largest size as the server counts it (its limit is 8 KB)
const RELAY_PIECE = 6000;      // a big message's piece (made smaller if quoting it takes it over)
const GATHER_MS = 25;          // wait this long for more to put in the same frame
const ACK_MS = 200;            // say what arrived at most this late
const PROBE_MS = 1000;         // frames nobody has answered: ask again this often
const MAX_WAITING = 4e6;       // characters kept for a phone that's away; more than that and it starts afresh
const MAX_KEEP = 4000;         // messages unsent() lists at most

// What a string costs in a relayed frame: the server measures the frame's JSON, where quotes and backslashes are
// escaped again and every non-ASCII character is written \uXXXX.
export function wireSize(s) {
  const j = JSON.stringify(s);
  let n = j.length;
  for (let i = 0; i < j.length; i++) if (j.charCodeAt(i) > 126) n += 5;
  return n + 1;
}
export const newSid = () => Math.random().toString(36).slice(2, 10);

export class PeerLink {
  constructor({ to, out, pace = () => true, up = () => true, stamp = (m) => m, sid = null }) {
    Object.assign(this, { to, out, pace, up, stamp, sid });
    this.queue = []; this.parts = new Map(); this.fragId = 0;
    this.relayQ = [];                                  // { s: text, c: the message to keep, if this ends it }
    this.unacked = []; this.again = [];                // frames sent and not answered; the ones to send again
    this.n = 0; this.acked = 0; this.got = 0; this.ahead = new Map(); this.base = 0;
    this.left = []; this.size = 0;
    this.closed = false; this.asleep = false; this.missed = false;
    this.old = sid == null; this.heard = false;        // old: the other phone's kit doesn't number its frames
    this.lastIn = 0; this.lastOut = 0; this.ackDue = 0; this.askedAt = 0; this.timer = 0;
    this.via = 'relay';
  }
  get open() { return !this.closed; }

  // ------------------------------------------------------------ coming in
  relayed(d) {
    if (this.closed || !d) return;
    const now = this.lastIn = Date.now();
    if (d.s == null) {                                 // an older kit: no numbers, nothing to answer
      if (!this.old) { this.old = true; this.unacked = []; this.again = []; this.size = this.relayQ.reduce((n, x) => n + x.s.length, 0); }
      if (Array.isArray(d.p)) for (const s of d.p) this.take(s);
      return;
    }
    if (d.s !== this.sid) return;
    this.heard = true;
    if (d.b > this.got + 1) {
      this.got = d.b - 1; this.missed = true; this.parts.clear();
      for (const n of this.ahead.keys()) if (n <= this.got) this.ahead.delete(n);
    }
    if (d.a > this.acked) {
      this.acked = d.a;
      while (this.unacked.length && this.unacked[0].n <= d.a) this.size -= this.unacked.shift().size;
    }
    if (d.n > this.got && Array.isArray(d.p)) this.ahead.set(d.n, d.p);
    while (this.ahead.has(this.got + 1)) {
      const p = this.ahead.get(++this.got);
      this.ahead.delete(this.got);
      for (const s of p) this.take(s);
    }
    if (d.n) this.ackDue ||= now;
    if (d.r) { this.again = this.unacked.filter((f) => d.r === 2 || now - f.at > PROBE_MS * 0.8); this.flush(); }
    if (Math.max(d.n || 0, d.m || 0) > this.got && (d.r === 2 || now - this.askedAt > PROBE_MS)) { this.askedAt = now; this.note(1); }
  }
  take(text) {
    let m;
    try { m = JSON.parse(text); } catch { return; }
    if (m && m._fr != null) {
      const got = this.parts.get(m._fr) || [];
      got[m.i] = m.s;
      if (got.filter((x) => x != null).length < m.n) { this.parts.set(m._fr, got); return; }
      this.parts.delete(m._fr);
      try { m = JSON.parse(got.join('')); } catch { return; }
    }
    this.queue.push(m);
  }
  receive() { const q = this.queue; this.queue = []; return q; }

  // ------------------------------------------------------------ going out
  send(msg, { live = false, keep = false } = {}) {
    if (this.closed || (live && !this.up())) return false;
    if (this.asleep) { if (keep && this.left.push(msg) > MAX_KEEP) this.left.shift(); return false; }
    let s;
    try { s = JSON.stringify(this.stamp(msg)); } catch { return false; }
    const c = keep ? msg : undefined;
    if (s.length <= RELAY_PIECE && wireSize(s) <= RELAY_FRAME) this.relayQ.push({ s, c });
    else {
      const id = ++this.fragId, slices = [];
      for (let at = 0; at < s.length;) {
        let size = RELAY_PIECE;
        while (size > 200 && wireSize(JSON.stringify({ _fr: id, i: 99999, n: 99999, s: s.slice(at, at + size) })) > RELAY_FRAME) size = Math.floor(size * 0.8);
        slices.push(s.slice(at, at + size)); at += size;
      }
      slices.forEach((x, i) => this.relayQ.push({ s: JSON.stringify({ _fr: id, i, n: slices.length, s: x }), c: i === slices.length - 1 ? c : undefined }));
    }
    this.size += s.length;
    if (this.size > MAX_WAITING && !this.up()) this.sleep(); else this.later();
    return true;
  }
  later() { this.timer ||= setTimeout(() => { this.timer = 0; this.flush(); }, GATHER_MS); }
  flush() {
    clearTimeout(this.timer); this.timer = 0;
    while (!this.closed && (this.again.length || this.relayQ.length)) {
      if (!this.up()) return;                          // kept until it's back (tick)
      if (this.again.length && this.again[0].n <= this.acked) { this.again.shift(); continue; }
      if (!this.pace()) { this.later(); return; }
      let f = this.again.shift();
      if (!f) {
        f = { n: ++this.n, p: [], c: [], size: 0 };
        let n = 0;
        while (this.relayQ.length && (!f.p.length || n + wireSize(this.relayQ[0].s) < RELAY_FRAME)) {
          const { s, c } = this.relayQ.shift();
          f.p.push(s); f.size += s.length; n += wireSize(s);
          if (c) f.c.push(c);
        }
        if (this.old) this.size -= f.size; else this.unacked.push(f);
      }
      f.at = Date.now();
      this.put({ p: f.p, n: f.n });
    }
  }
  put(d) {
    if (this.sid != null) { Object.assign(d, { s: this.sid, a: this.got }); if (this.base > this.acked) d.b = this.base; } else delete d.n;
    this.ackDue = 0; this.lastOut = Date.now();
    this.out({ t: 'relay', to: this.to, data: d });
  }
  // Just word of where we are (r: and send again what we lack).
  note(r = 0) { if (!this.closed && this.sid != null && this.up()) this.put({ m: this.n, ...(r ? { r } : {}) }); }
  tick(now = Date.now()) {
    if (this.closed) return;
    this.flush();
    if ((this.ackDue && now - this.ackDue > ACK_MS) || (this.unacked.length && now - this.lastOut > PROBE_MS)) this.note();
  }
  resume() { for (const f of this.unacked) f.at = 0; this.note(2); }

  // ------------------------------------------------------------ away for long
  sleep() {
    if (this.asleep) return;
    this.left = this.unsent(); this.asleep = true;
    this.relayQ = []; this.unacked = []; this.again = []; this.size = 0;
  }
  wake() { this.asleep = false; this.left = []; this.base = ++this.n + 1; }        // (a number nobody sent: always a gap)
  // The messages sent with `keep` that the other phone hasn't said it has.
  unsent() { return [...this.left, ...this.unacked.flatMap((f) => f.c), ...this.relayQ.map((x) => x.c).filter(Boolean)].slice(-MAX_KEEP); }

  get buffered() { return this.size; }
  close() {
    if (this.closed) return;
    this.flush();                 // the last words go out first
    clearTimeout(this.timer);
    this.closed = true;
  }
}
