// A play-together session: one phone hosts, up to three more join, each paired with the
// host by one QR exchange (k.net). The host is the hub: guests talk to the host, and the host
// passes on what a guest sends to everyone. Use it for games where the host keeps the
// world and the others send what they do (Cragmoor); for a game that runs the same
// simulation on two phones, use k.net.Lockstep instead.
//
//   const s = k.net.session({ max: 4, info: { name: 'Ash' } });
//   await s.invite();            // host: pair one more phone (QR screens); resolves its id
//   await s.join();              // guest: pair with a host; resolves your id (1, 2, 3)
//   s.send('chat', { text }, to) // to: a player id, or leave it out for everyone else
//   for (const m of s.poll()) …  // { type, data, from }, plus { type: 'join', from, data: info }
//                                // and { type: 'leave', from }; a guest gets { type: 'end' } when
//                                // the host goes
//   s.isHost, s.me (0 = host), s.peers (Map id -> info), s.count (players, you included)
//   s.open (false once it's over), s.close()
//   s.connected                  // really playing with someone: open, and a guest's link to the host
//                                // is up, or a host still has a guest (a dedicated host: always)
//   s.accept(link)               // host: take a link that came by itself (online servers, tests)
//   new Session(null, { dedicated: true, max: 32 })   // an always-on host with no player of its own
//
// Smooth makes other players' positions look steady between updates:
//   const sm = new Smooth({ delay: 120, angles: ['yaw'] });
//   sm.push(id, { x, y, z, yaw });    // when an update comes in
//   sm.sample(id)                     // the values a moment ago, blended; null if none

export class Session {
  constructor(net, { max = 4, info = {}, dedicated = false } = {}) {
    this.net = net; this.max = max; this.info = info; this.dedicated = dedicated;
    this.isHost = null; this.me = null;
    this.peers = new Map();       // id -> info (everyone but you)
    this.links = new Map();       // host: id -> link; guest: 0 -> link to the host
    this.inbox = [];
    this.open = false;
    this.nextId = 1;
  }

  get count() { return this.peers.size + (this.open && !this.dedicated ? 1 : 0); }

  // Open and someone to play with: a guest whose link to the host hasn't closed, or a host with at
  // least one guest still linked (an always-on dedicated host counts as connected while open).
  // A host whose guests have all gone stays open (it may invite again) but isn't connected.
  get connected() {
    if (!this.open) return false;
    if (this.isHost) return this.dedicated || [...this.links.values()].some((l) => !l.closed);
    const l = this.links.get(0);
    return !!l && !l.closed;
  }

  // Host: bring in one more phone. The first call makes you the host.
  async invite() {
    if (this.isHost === false) throw new Error('only the host can invite');
    if (this.peers.size + 1 >= this.max) throw new Error(`a session holds ${this.max} phones`);
    const link = await this.net.pair(true);
    return this.accept(link);
  }

  // Host: take a link that arrived by itself (an online server's player, a test's fake link) and
  // do what invite() does once a phone has paired. A dedicated host (an always-on server with no
  // player of its own: new Session(null, { dedicated: true, max })) doesn't count itself.
  // Throws if the session is full.
  accept(link) {
    if (this.isHost === false) throw new Error('only the host can invite');
    if ((this.dedicated ? this.links.size : this.peers.size + 1) >= this.max) { link.close(); throw new Error(`a session holds ${this.max} phones`); }
    this.isHost = true; this.me = 0; this.open = true;
    const id = this.nextId++;
    this.links.set(id, link);
    link.send({ _s: 'id', id, peers: [[0, this.info], ...this.peers] });
    this.pendingHello = this.pendingHello || new Set();
    this.pendingHello.add(id);
    return id;
  }

  // Guest: pair with a host and wait to be given a number.
  async join() {
    if (this.open) throw new Error('already in a session');
    const link = await this.net.pair(false);
    this.isHost = false;
    this.links.set(0, link);
    link.send({ _s: 'hi', info: this.info });
    const t0 = Date.now();
    while (this.me == null) {
      if (link.closed || Date.now() - t0 > 10000) { link.close(); this.links.clear(); throw new Error('the host didn’t answer'); }
      this.pump();
      await new Promise((r) => setTimeout(r, 30));
    }
    this.open = true;
    return this.me;
  }

  send(type, data, to) {
    if (!this.open) return;
    if (this.isHost) {
      const msg = { t: type, d: data, f: 0 };
      if (to == null) for (const l of this.links.values()) l.send(msg);
      else this.links.get(to)?.send(msg);
    } else this.links.get(0)?.send({ t: type, d: data, to });
  }

  // Everything that came in since the last call.
  poll() {
    this.pump();
    const q = this.inbox; this.inbox = [];
    return q;
  }

  pump() {
    for (const [id, link] of this.links) {
      for (const m of link.receive()) this.isHost ? this.hostGot(id, m) : this.guestGot(m);
      if (link.closed) {
        this.links.delete(id);
        if (this.isHost) this.drop(id);
        else if (this.open) { this.open = false; this.peers.clear(); this.inbox.push({ type: 'end', from: 0 }); }
      }
    }
  }

  hostGot(id, m) {
    if (m._s === 'hi') {
      this.pendingHello?.delete(id);
      for (const l of this.links.values()) if (l !== this.links.get(id)) l.send({ _s: 'join', id, info: m.info });
      this.peers.set(id, m.info);
      this.inbox.push({ type: 'join', from: id, data: m.info });
      return;
    }
    if (m.t == null) return;
    // to the host, or on to the others
    if (m.to == null || m.to === 0) this.inbox.push({ type: m.t, data: m.d, from: id });
    const fwd = { t: m.t, d: m.d, f: id };
    if (m.to == null) { for (const [o, l] of this.links) if (o !== id) l.send(fwd); }
    else if (m.to !== 0) this.links.get(m.to)?.send(fwd);
  }

  guestGot(m) {
    if (m._s === 'id') { this.me = m.id; for (const [pid, info] of m.peers) this.peers.set(pid, info); return; }
    if (m._s === 'join') { this.peers.set(m.id, m.info); this.inbox.push({ type: 'join', from: m.id, data: m.info }); return; }
    if (m._s === 'leave') { this.peers.delete(m.id); this.inbox.push({ type: 'leave', from: m.id }); return; }
    if (m.t != null) this.inbox.push({ type: m.t, data: m.d, from: m.f });
  }

  drop(id) {
    const was = this.peers.has(id);
    this.peers.delete(id);
    this.pendingHello?.delete(id);
    if (!was) return;
    this.inbox.push({ type: 'leave', from: id });
    for (const l of this.links.values()) l.send({ _s: 'leave', id });
  }

  // Host: let one guest go.
  kick(id) { this.links.get(id)?.close(); this.pump(); }

  close() {
    for (const l of this.links.values()) l.close();
    this.links.clear(); this.peers.clear();
    this.open = false;
  }

  // How much is still queued to one player (or the host), for pacing big transfers.
  buffered(to = 0) { return this.links.get(to)?.buffered || 0; }
}

export class Smooth {
  constructor({ delay = 120, angles = [] } = {}) { this.delay = delay; this.angles = new Set(angles); this.tracks = new Map(); }
  push(id, state, now = performance.now()) {
    let t = this.tracks.get(id);
    if (!t) this.tracks.set(id, (t = []));
    t.push([now, state]);
    while (t.length > 2 && t[1][0] < now - this.delay - 500) t.shift();
  }
  sample(id, now = performance.now()) {
    const t = this.tracks.get(id);
    if (!t || !t.length) return null;
    const at = now - this.delay;
    let i = t.length - 1;
    while (i > 0 && t[i - 1][0] > at) i--;
    if (i === 0 || t[i][0] <= at) return { ...t[Math.max(0, i === 0 ? 0 : t.length - 1)][1] };
    const [t0, a] = t[i - 1], [t1, b] = t[i];
    const f = Math.max(0, Math.min(1, (at - t0) / (t1 - t0 || 1)));
    const out = { ...b };
    for (const key in a) {
      if (typeof a[key] !== 'number' || typeof b[key] !== 'number') continue;
      let d = b[key] - a[key];
      if (this.angles.has(key)) d = Math.atan2(Math.sin(d), Math.cos(d));
      out[key] = a[key] + d * f;
    }
    return out;
  }
  remove(id) { this.tracks.delete(id); }
  clear() { this.tracks.clear(); }
}
