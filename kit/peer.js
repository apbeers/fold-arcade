// One link between two phones in an online room (kit/online.js): a direct WebRTC data channel, set up
// through the server's signalling, or the server's relay when no direct link opens within a few seconds
// (or a direct one fails later). Either way it looks like net.js's Link to the session on top: send(json),
// receive(), open, closed, close(), buffered, plus `via` ('direct' | 'relay').
//
//   const l = new PeerLink({ to, initiator, out, rtc, iceServers, relayAfter: 8000, pace })
//   l.signal(data)   a signal from the other phone (offer, answer, ICE candidate, 'relay')
//   l.relayed(data)  a relayed frame from the other phone
//   l.flush()        send what's waiting on the relay (the room calls it often; sends call it too)
//
// The guest side (initiator) makes the offer; the host side answers. Messages bigger than a frame go in
// pieces. Over the relay, everything waiting is packed into frames of at most RELAY_FRAME bytes, sent only
// as fast as `pace()` allows (the server takes 60 relayed frames a second per phone): send small things often
// (positions) and big things rarely (a chunk of a world).

const FRAG = 16000;            // direct: a message's largest piece
const RELAY_FRAME = 7000;      // relay: one frame's largest size (the server's limit is 8 KB)
const RELAY_PIECE = 6000;      // relay: a big message's piece

export class PeerLink {
  constructor({ to, initiator, out, rtc = null, iceServers = [], relayAfter = 8000, pace = () => true, stamp = (m) => m }) {
    Object.assign(this, { to, initiator, out, rtc, iceServers, pace, stamp });
    this.queue = []; this.relayQ = []; this.parts = new Map(); this.fragId = 0;
    this.open = false; this.closed = false; this.via = null;
    this.pc = null; this.channel = null; this.pendingIce = [];
    this.opened = Date.now();
    this.ready = new Promise((res) => { this._ready = res; });
    if (!rtc) this.useRelay();
    else if (initiator) this.offer();
    this.fallback = rtc ? setTimeout(() => { if (!this.open && !this.closed) this.useRelay(true); }, relayAfter) : 0;
  }

  // ------------------------------------------------------------ direct
  peer() {
    const pc = (this.pc = this.rtc({ iceServers: this.iceServers }));
    pc.onicecandidate = (e) => { if (e.candidate && !this.closed && this.via !== 'relay') this.out({ t: 'signal', to: this.to, data: { c: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate } }); };
    pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState) && this.via === 'direct') this.useRelay(true); };
    pc.ondatachannel = (e) => this.attach(e.channel);
    return pc;
  }
  async offer() {
    try {
      const pc = this.peer();
      this.attach(pc.createDataChannel('game', { ordered: true }));
      await pc.setLocalDescription(await pc.createOffer());
      if (!this.closed) this.out({ t: 'signal', to: this.to, data: { sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp } } });
    } catch (e) { console.warn('online: no direct link', e); this.useRelay(true); }
  }
  async signal(d) {
    if (this.closed || !d) return;
    if (d.relay) { this.useRelay(); return; }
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
        if (this.pc?.remoteDescription) await this.pc.addIceCandidate(d.c).catch(() => {});
        else this.pendingIce.push(d.c);
      }
    } catch (e) { console.warn('online: signal not used', e); }
  }
  attach(ch) {
    this.channel = ch;
    ch.onopen = () => {
      if (this.closed || this.via === 'relay') return;
      clearTimeout(this.fallback);
      this.via = 'direct'; this.setOpen();
    };
    ch.onclose = () => { if (this.via === 'direct' && !this.closed) this.useRelay(true); };
    ch.onmessage = (e) => { if (this.via === 'direct') this.take(e.data); };
    if (ch.readyState === 'open') ch.onopen();
  }

  // ------------------------------------------------------------ the relay
  // tell: also ask the other phone to switch (it may still be waiting for a direct link)
  useRelay(tell = false) {
    if (this.closed || this.via === 'relay') return;
    clearTimeout(this.fallback);
    this.via = 'relay';
    try { this.channel?.close(); this.pc?.close(); } catch { /* gone */ }
    this.channel = null; this.pc = null;
    if (tell) this.out({ t: 'signal', to: this.to, data: { relay: 1 } });
    this.setOpen();
  }
  relayed(d) {
    if (this.closed) return;
    if (this.via !== 'relay') this.useRelay();
    if (d && Array.isArray(d.p)) for (const s of d.p) this.take(s);
  }
  flush() {
    while (this.relayQ.length && this.via === 'relay' && !this.closed && this.pace()) {
      const p = [];
      let n = 0;
      while (this.relayQ.length && (!p.length || n + this.relayQ[0].length < RELAY_FRAME)) { const s = this.relayQ.shift(); p.push(s); n += s.length + 3; }
      this.out({ t: 'relay', to: this.to, data: { p } });
    }
  }

  // ------------------------------------------------------------ both
  setOpen() { if (!this.open) { this.open = true; this._ready(this); } }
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
  send(msg) {
    if (!this.open || this.closed) return false;
    let s;
    try { s = JSON.stringify(this.stamp(msg)); } catch { return false; }
    const piece = this.via === 'relay' ? RELAY_PIECE : FRAG;
    const parts = [];
    if (s.length <= piece) parts.push(s);
    else {
      const id = ++this.fragId, n = Math.ceil(s.length / piece);
      for (let i = 0; i < n; i++) parts.push(JSON.stringify({ _fr: id, i, n, s: s.slice(i * piece, (i + 1) * piece) }));
    }
    if (this.via === 'relay') { this.relayQ.push(...parts); this.flush(); return true; }
    try { for (const p of parts) this.channel.send(p); return true; } catch { this.useRelay(true); this.relayQ.push(...parts); return true; }
  }
  get buffered() { return this.via === 'relay' ? this.relayQ.reduce((n, s) => n + s.length, 0) : this.channel?.bufferedAmount || 0; }
  receive() { const q = this.queue; this.queue = []; return q; }
  close() {
    if (this.closed) return;
    this.closed = true; this.open = false;
    clearTimeout(this.fallback);
    try { this.channel?.close(); this.pc?.close(); } catch { /* gone */ }
  }
}
