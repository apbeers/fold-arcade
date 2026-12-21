// One link between two phones in an online room (kit/online.js): a direct WebRTC data channel, set up
// through the server's signalling, or the server's relay when no direct link opens within a few seconds
// (or a direct one fails later). Either way it looks like net.js's Link to the session on top: send(json),
// receive(), open, closed, close(), buffered, plus `via` ('direct' | 'relay').
//
//   const l = new PeerLink({ to, initiator, out, rtc, iceServers, relayAfter: 8000, pace })
//   l.signal(data)   a signal from the other phone (offer, answer, ICE candidate, 'relay')
//   l.relayed(data)  a relayed frame from the other phone
//   l.flush()        send what's waiting on the relay (the room calls it often; sends call it too)
//   l.lastIn         when anything last came in (a big message's pieces too)
//   note(kind, detail) (option) hears how the link went, for the debug log: open, relay (and why), closed unopened
//
// The guest side (initiator) makes the offer; the host side answers. Messages bigger than a frame go in
// pieces. Over the relay, everything waiting is packed into frames of at most RELAY_FRAME bytes, sent only
// as fast as `pace()` allows (the server takes 60 relayed frames a second per phone): send small things often
// (positions) and big things rarely (a chunk of a world).

const FRAG = 16000;            // direct: a message's largest piece
const RELAY_FRAME = 7800;      // relay: one frame's largest size as the server counts it (its limit is 8 KB)
const RELAY_PIECE = 6000;      // relay: a big message's piece (made smaller if quoting it takes it over)

// What a string costs in a relayed frame: the server measures the frame's JSON, where quotes and backslashes are
// escaped again and every non-ASCII character is written \uXXXX.
export function wireSize(s) {
  const j = JSON.stringify(s);
  let n = j.length;
  for (let i = 0; i < j.length; i++) if (j.charCodeAt(i) > 126) n += 5;
  return n + 1;
}

export class PeerLink {
  constructor({ to, initiator, out, rtc = null, iceServers = [], relayAfter = 8000, pace = () => true, stamp = (m) => m, note = () => {} }) {
    Object.assign(this, { to, initiator, out, rtc, iceServers, pace, stamp, note });
    this.cands = { mine: {}, theirs: {} };      // how many ICE candidates of each type (host, srflx, relay): no addresses
    this.lastIn = 0;
    this.queue = []; this.relayQ = []; this.parts = new Map(); this.fragId = 0;
    this.open = false; this.closed = false; this.via = null;
    this.pc = null; this.channel = null; this.pendingIce = [];
    this.opened = Date.now();
    this.ready = new Promise((res) => { this._ready = res; });
    if (!rtc) this.useRelay(false, 'no WebRTC');
    else if (initiator) this.offer();
    this.fallback = rtc ? setTimeout(() => { if (!this.open && !this.closed) this.useRelay(true, 'timeout'); }, relayAfter) : 0;
  }

  // ------------------------------------------------------------ direct
  peer() {
    const pc = (this.pc = this.rtc({ iceServers: this.iceServers }));
    pc.onicecandidate = (e) => { if (e.candidate) this.count('mine', e.candidate); if (e.candidate && !this.closed && this.via !== 'relay') this.out({ t: 'signal', to: this.to, data: { c: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate } }); };
    // failed: no direct path (both on cellular, say), so no point waiting out relayAfter
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' || (pc.connectionState === 'closed' && this.via === 'direct')) this.useRelay(true, 'connection failed'); };
    pc.ondatachannel = (e) => this.attach(e.channel);
    return pc;
  }
  async offer() {
    try {
      const pc = this.peer();
      this.attach(pc.createDataChannel('game', { ordered: true }));
      await pc.setLocalDescription(await pc.createOffer());
      if (!this.closed) this.out({ t: 'signal', to: this.to, data: { sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp } } });
    } catch (e) { console.warn('online: no direct link', e); this.useRelay(true, `offer failed: ${e?.name}`); }
  }
  async signal(d) {
    if (this.closed || !d) return;
    if (d.relay) { this.useRelay(false, 'the other phone asked'); return; }
    if (this.via === 'relay' || !this.rtc) return;
    try {
      if (d.sdp) {
        const pc = this.pc || this.peer();
        await pc.setRemoteDescription(d.sdp);
        if (d.sdp.type === 'offer') {
          await pc.setLocalDescription(await pc.createAnswer());
          this.out({ t: 'signal', to: this.to, data: { sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp } } });
        }
        for (const c of this.pendingIce.splice(0)) await pc.addIceCandidate(c).catch(() => {});
      } else if (d.c) {
        this.count('theirs', d.c);
        if (this.pc?.remoteDescription) await this.pc.addIceCandidate(d.c).catch(() => {});
        else this.pendingIce.push(d.c);
      }
    } catch (e) { console.warn('online: signal not used', e); this.note('signal.error', { error: e?.name, type: d.sdp?.type || 'candidate' }); }
  }
  attach(ch) {
    this.channel = ch;
    ch.onopen = () => {
      if (this.closed || this.via === 'relay') return;
      clearTimeout(this.fallback);
      this.via = 'direct'; this.setOpen();
    };
    ch.onclose = () => { if (this.via === 'direct' && !this.closed) this.useRelay(true, 'channel closed'); };
    ch.onmessage = (e) => { if (this.via === 'direct') this.take(e.data); };
    if (ch.readyState === 'open') ch.onopen();
  }

  // ------------------------------------------------------------ the relay
  // tell: also ask the other phone to switch (it may still be waiting for a direct link)
  useRelay(tell = false, why = 'unknown') {
    if (this.closed || this.via === 'relay') return;
    clearTimeout(this.fallback);
    this.note('relay', { why, was: this.via, ...this.state() });
    this.via = 'relay';
    try { this.channel?.close(); this.pc?.close(); } catch { /* gone */ }
    this.channel = null; this.pc = null;
    if (tell) this.out({ t: 'signal', to: this.to, data: { relay: 1 } });
    this.setOpen();
  }
  relayed(d) {
    if (this.closed) return;
    if (this.via !== 'relay') this.useRelay(false, 'the other phone relays');
    if (d && Array.isArray(d.p)) for (const s of d.p) this.take(s);
  }
  flush() {
    while (this.relayQ.length && this.via === 'relay' && !this.closed && this.pace()) {
      const p = [];
      let n = 0;
      while (this.relayQ.length && (!p.length || n + wireSize(this.relayQ[0]) < RELAY_FRAME)) { const s = this.relayQ.shift(); p.push(s); n += wireSize(s); }
      this.out({ t: 'relay', to: this.to, data: { p } });
    }
  }

  // ------------------------------------------------------------ both
  setOpen() { if (!this.open) { this.open = true; this.note('open', { via: this.via, ...this.state() }); this._ready(this); } }
  count(side, c) {
    const type = / typ (\w+)/.exec(c?.candidate || '')?.[1] || c?.type || 'other';
    this.cands[side][type] = (this.cands[side][type] || 0) + 1;
  }
  // for the log: how long, WebRTC's own states and which kinds of addresses each side found
  state() {
    return { ms: Date.now() - this.opened, peerState: this.pc?.connectionState, ice: this.pc?.iceConnectionState, mine: this.cands.mine, theirs: this.cands.theirs };
  }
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
    if (!this.open || this.closed) return false;
    let s;
    try { s = JSON.stringify(this.stamp(msg)); } catch { return false; }
    const relay = this.via === 'relay';
    const piece = relay ? RELAY_PIECE : FRAG;
    const parts = [];
    if (s.length <= piece && (!relay || wireSize(s) <= RELAY_FRAME)) parts.push(s);
    else {
      const id = ++this.fragId, slices = [];
      for (let at = 0; at < s.length;) {
        let size = piece;
        while (relay && size > 200 && wireSize(JSON.stringify({ _fr: id, i: 99999, n: 99999, s: s.slice(at, at + size) })) > RELAY_FRAME) size = Math.floor(size * 0.8);
        slices.push(s.slice(at, at + size)); at += size;
      }
      for (let i = 0; i < slices.length; i++) parts.push(JSON.stringify({ _fr: id, i, n: slices.length, s: slices[i] }));
    }
    if (this.via === 'relay') { this.relayQ.push(...parts); this.flush(); return true; }
    try { for (const p of parts) this.channel.send(p); return true; } catch { this.useRelay(true, 'send failed'); return this.send(msg); }
  }
  get buffered() { return this.via === 'relay' ? this.relayQ.reduce((n, s) => n + s.length, 0) : this.channel?.bufferedAmount || 0; }
  receive() { const q = this.queue; this.queue = []; return q; }
  close() {
    if (this.closed) return;
    if (!this.open) this.note('dropped before opening', this.state());
    this.closed = true; this.open = false;
    clearTimeout(this.fallback);
    try { this.channel?.close(); this.pc?.close(); } catch { /* gone */ }
  }
}
