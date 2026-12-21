// A stand-in for the browser's RTCPeerConnection in plain Node, for the online contract tests
// (bots/kit-online.mjs and the games' online bots): offers, answers and ICE candidates are made-up text that
// really travels through the platform server's signalling; once both sides have both descriptions, their
// data channels open and carry messages between the two fake phones (asynchronously, in order).
//
//   const rtc = fakeRtc();           createOnline({ cloud, game, rtc: rtc.make })
//   rtc.block = true                 direct links never open (as behind strict firewalls): the relay is used
//   rtc.delay = 6000                 direct links take this long to open (a slow network)
//   rtc.dropAll()                    every open direct link fails (a phone lost its Wi-Fi)

export function fakeRtc() {
  const offers = new Map();          // offer id -> the offering pc
  const all = new Set();
  let n = 0;
  const rtc = { block: false, delay: 5, opened: 0, made: 0 };

  class Channel {
    constructor(pc, label) { this.pc = pc; this.label = label; this.readyState = 'connecting'; this.bufferedAmount = 0; this.peer = null; }
    send(s) {
      if (this.readyState !== 'open') throw new Error('channel not open');
      const p = this.peer;
      setTimeout(() => { if (p.readyState === 'open') p.onmessage?.({ data: s }); }, 0);
    }
    close() {
      if (this.readyState === 'closed') return;
      this.readyState = 'closed';
      setTimeout(() => this.onclose?.(), 0);
      if (this.peer && this.peer.readyState !== 'closed') this.peer.close();
    }
  }
  class PC {
    constructor() { this.id = ++n; rtc.made++; this.connectionState = 'new'; this.localDescription = null; this.remoteDescription = null; this.channel = null; all.add(this); }
    createDataChannel(label) { this.channel = new Channel(this, label); return this.channel; }
    async createOffer() { return { type: 'offer', sdp: `fake-offer ${this.id}` }; }
    async createAnswer() { return { type: 'answer', sdp: `fake-answer ${this.id} to ${this.remoteDescription.sdp.split(' ')[1]}` }; }
    async setLocalDescription(d) {
      this.localDescription = d;
      if (d.type === 'offer') offers.set(String(this.id), this);
      setTimeout(() => { this.onicecandidate?.({ candidate: { candidate: `fake-candidate ${this.id}`, sdpMid: '0' } }); this.onicecandidate?.({ candidate: null }); }, 0);
    }
    async setRemoteDescription(d) {
      this.remoteDescription = d;
      if (d.type !== 'answer') return;
      // the offerer got its answer: both sides are described, connect (unless blocked)
      const answerer = [...all].find((p) => p.localDescription?.sdp === d.sdp);
      if (!answerer || rtc.block) return;
      setTimeout(() => {
        if (this.connectionState === 'closed' || answerer.connectionState === 'closed' || rtc.block) return;
        const mine = this.channel, theirs = new Channel(answerer, mine.label);
        mine.peer = theirs; theirs.peer = mine;
        this.connectionState = answerer.connectionState = 'connected';
        answerer.ondatachannel?.({ channel: theirs });
        mine.readyState = theirs.readyState = 'open';
        rtc.opened++;
        mine.onopen?.(); theirs.onopen?.();
      }, rtc.delay);
    }
    async addIceCandidate() {}
    close() {
      if (this.connectionState === 'closed') return;
      this.connectionState = 'closed';
      all.delete(this);
      this.channel?.close();
    }
  }
  rtc.make = () => new PC();
  rtc.dropAll = () => {
    for (const pc of [...all]) if (pc.connectionState === 'connected') { pc.connectionState = 'failed'; pc.onconnectionstatechange?.(); pc.channel?.close(); }
  };
  return rtc;
}
