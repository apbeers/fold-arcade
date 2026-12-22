// One link between two phones in an online room (kit/online.js), through the server's relay: the server only
// passes the messages on (it never reads or keeps them). send(json), receive(), open, closed, close(),
// buffered.
//
//   const l = new PeerLink({ to, out, pace, stamp })
//   l.relayed(data)  a relayed frame from the other phone
//   l.flush()        send what's waiting now (sends flush by themselves a moment later)
//   l.lastIn         when anything last came in (a big message's pieces too)
//
// Everything waiting is packed into frames of at most RELAY_FRAME bytes, gathered for GATHER_MS first (so a
// burst of small messages is one frame) and sent only as fast as `pace()` allows (the server's limit per
// phone): send positions as often as you like, big things rarely (a chunk of a world).

const RELAY_FRAME = 7800;      // one frame's largest size as the server counts it (its limit is 8 KB)
const RELAY_PIECE = 6000;      // a big message's piece (made smaller if quoting it takes it over)
const GATHER_MS = 25;          // wait this long for more to put in the same frame

// What a string costs in a relayed frame: the server measures the frame's JSON, where quotes and backslashes are
// escaped again and every non-ASCII character is written \uXXXX.
export function wireSize(s) {
  const j = JSON.stringify(s);
  let n = j.length;
  for (let i = 0; i < j.length; i++) if (j.charCodeAt(i) > 126) n += 5;
  return n + 1;
}

export class PeerLink {
  constructor({ to, out, pace = () => true, stamp = (m) => m }) {
    Object.assign(this, { to, out, pace, stamp });
    this.queue = []; this.relayQ = []; this.parts = new Map(); this.fragId = 0;
    this.open = true; this.closed = false; this.via = 'relay';
    this.lastIn = 0; this.timer = 0;
  }
  relayed(d) {
    if (this.closed) return;
    if (d && Array.isArray(d.p)) for (const s of d.p) this.take(s);
  }
  flush() {
    clearTimeout(this.timer); this.timer = 0;
    while (this.relayQ.length && !this.closed) {
      if (!this.pace()) { this.later(); return; }
      const p = [];
      let n = 0;
      while (this.relayQ.length && (!p.length || n + wireSize(this.relayQ[0]) < RELAY_FRAME)) { const s = this.relayQ.shift(); p.push(s); n += wireSize(s); }
      this.out({ t: 'relay', to: this.to, data: { p } });
    }
  }
  later() { this.timer ||= setTimeout(() => { this.timer = 0; this.flush(); }, GATHER_MS); }
  take(text) {
    this.lastIn = Date.now();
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
  send(msg) {
    if (this.closed) return false;
    let s;
    try { s = JSON.stringify(this.stamp(msg)); } catch { return false; }
    if (s.length <= RELAY_PIECE && wireSize(s) <= RELAY_FRAME) this.relayQ.push(s);
    else {
      const id = ++this.fragId, slices = [];
      for (let at = 0; at < s.length;) {
        let size = RELAY_PIECE;
        while (size > 200 && wireSize(JSON.stringify({ _fr: id, i: 99999, n: 99999, s: s.slice(at, at + size) })) > RELAY_FRAME) size = Math.floor(size * 0.8);
        slices.push(s.slice(at, at + size)); at += size;
      }
      for (let i = 0; i < slices.length; i++) this.relayQ.push(JSON.stringify({ _fr: id, i, n: slices.length, s: slices[i] }));
    }
    this.later();
    return true;
  }
  get buffered() { return this.relayQ.reduce((n, s) => n + s.length, 0); }
  receive() { const q = this.queue; this.queue = []; return q; }
  close() {
    if (this.closed) return;
    this.flush();                 // the last words go out first
    clearTimeout(this.timer);
    this.closed = true; this.open = false;
  }
}
