// Online play: worlds and rooms on the platform server (docs/online.md), played phone to phone. A game uses
// k.online; the game itself always runs on one phone, the host, never on the server.
//
//   const w = await k.online.create({ name, persistent: false, max: 4 })   a room (a race); persistent: a world
//   await k.online.join(code)     a 4-word invite code (or a #w= link): you're a member now; peek(code) first
//   await k.online.worlds()       this game's worlds and rooms you're a member of
//   await k.online.invite(id, { once })   { code, link } (owner); newCode(id); setOpen(id, on) (owner:
//                                 "Friends can play without me"); members(id)
//   await k.online.askCode()      the kit's "scan or type a code" box: the code, or null
//   k.online.showInvite(code)     the kit's box with the code as a QR and words
//   const room = k.online.enter(id, { info, max, handOver: () => snapshot })   (k.online.room: the current one)
//   await room.ready              entered; you know who hosts (rejects with .code 'owner_away', 'not_found', 'offline')
//
// A room is a session (kit/session.js), so a game plays it exactly like a two-phone session: room.send(type,
// data, to) (to: a player's id, 0 = the host whoever it is, nothing = everyone), room.poll() each step →
// { type, data, from } plus 'join' (data: their info and presence { name, color, icon, player }; rejoin:
// true when they were already here under the last host), 'leave', 'end' (data: { reason }), and
// 'host' (data: { me, epoch, snapshot }): the host changed; me: you host now, from your own copy (snapshot:
// what the last host handed over, if it left gracefully). Ids are device ids. room.isHost, room.me,
// room.hostId, room.peers, room.here (everyone present), room.epoch, room.via(id) ('direct' | 'relay').
//
// What the kit does: enters over the socket (vault-cloud's), claims the host lease when nobody holds it,
// renews it every few seconds, links each guest to the host (WebRTC, the server's relay after ~5 s without a
// direct link), stamps every message with the host's epoch (messages from an older host are dropped), and
// swaps hosts: when the host drops, the others claim the lease (the server lets exactly one win), the winner
// hosts from its own copy, the rest link to it and send again what they sent in the last few seconds with
// send(type, data, 0, { resend: true }). Leaving, or the app going to the background, hands the host over
// to another player first (with the game's handOver() snapshot). Chat (room.say, chat.js overlay) goes
// through the server and is never stored. A world's cloud store follows the host: its copy wins (vault-cloud
// worldRole).

import { Session, Smooth } from './session.js';
import { PeerLink } from './peer.js';

const RESEND_SECS = 3;          // what a guest sent in this long before it last heard the host goes again to a new host
const REJOIN_SECS = 15;         // a new host's news, sent again to a guest still linking up: at most this far back
const CHAT_MAX = 120;           // characters in one chat line
const CHAT_GAP = 1000;          // ms between two chat lines from this phone
const ENTER_SECS = 12;          // the socket and the server have this long to let us in
const KEEPALIVE_MS = 1000;      // the host says "still here" this often on every link
const SILENT_MS = 4000;         // a guest that hears nothing from the host this long links again (and may take over)

export const QUICK = ['Over here!', 'Need help', 'Going to bed', 'Thanks!'];
export const codeOf = (text) => {
  const s = String(text || '').trim();
  const m = s.match(/#w=([a-z][a-z\s_.,-]*)/i);
  return (m ? m[1] : s).toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Room extends Session {
  constructor(online, id, { info = {}, max = 16, handOver = null, relayAfter = 5000 } = {}) {
    super(null, { max, info });
    Object.assign(this, { online, id, handOverFn: handOver, relayAfter });
    this.cloud = online.cloud;
    this.me = null; this.hostId = null; this.isHost = false; this.epoch = 0;
    this.here = []; this.kept = []; this.chat = []; this.muted = new Set(); this.chatFns = new Set();
    this.lastSay = 0; this.state = 'entering'; this.reason = null;
    this.early = [];             // signals and relayed frames that came before we knew we host
    this.known = new Set();      // devices that said hi to some host of ours (a 'join' again is a rejoin)
    this.snapshot = null;        // what a leaving host handed us
    this.tokens = 50; this.tokenAt = Date.now();
    this.since = Date.now(); this.types = new Set();      // for the debug log
    this.log('room.enter');
    this.offs = [this.cloud.live.on((m) => this.frame(m))];
    this.timer = setInterval(() => this.tick(), 50);
    this.ready = this.start();
    this.ready.catch(() => {});
  }

  // The debug log (clientlog.js): joining and hosting, step by step. Never chat, never a game message's contents.
  log(kind, detail = {}, o = {}) { this.cloud.log?.add(kind, { ...detail, secs: Math.round((Date.now() - (this.since || Date.now())) / 100) / 10 }, { world: this.id, ...o }); }
  get joinId() { return this.cloud.log?.joinId() || undefined; }

  // ------------------------------------------------------------ entering
  async start() {
    let w;
    try {
      w = await Promise.race([this.cloud.live.open(), sleep(ENTER_SECS * 1000).then(() => null)]);
    } catch (e) { this.end(e.code || 'offline'); throw e; }
    if (!w) { this.end('offline'); throw Object.assign(new Error('no connection to the server'), { code: 'offline' }); }
    if (this.state === 'closed') throw Object.assign(new Error('left'), { code: 'left' });
    this.me = w.device; this.welcome = w; this.leaseSecs = w.lease_secs || 10;
    this.open = true;
    const got = new Promise((res, rej) => { this.entered = { res, rej }; });
    this.say_({ t: 'enter', world: this.id, id: `enter-${this.id}`, join: this.joinId });
    // in, and we know who hosts (it may be us, once our claim is answered)
    const ok = await Promise.race([got.then(async () => { while (this.hostId == null && this.state === 'in') await sleep(20); return this.state === 'in'; }), sleep(ENTER_SECS * 1000).then(() => null)]);
    if (this.state === 'closed') throw Object.assign(new Error(this.reason || 'left'), { code: this.reason || 'left' });
    if (!ok) { this.end('offline'); throw Object.assign(new Error('the server didn’t answer'), { code: 'offline' }); }
    return this;
  }
  say_(m) { return this.cloud.live.send(m); }
  async call(method, path, body) { return this.cloud.request(method, `/api/worlds/${this.id}${path}`, body); }

  // ------------------------------------------------------------ the server's frames
  frame(m) {
    if (this.state === 'closed') return;
    if (m.t === 'welcome' && this.state !== 'entering') { this.welcome = m; this.say_({ t: 'enter', world: this.id, join: this.joinId }); return; }   // reconnected
    if (m.t === '_down') return;                                     // reconnecting by itself
    if (m.world != null && m.world !== this.id) return;
    switch (m.t) {
      case 'entered':
        this.state = 'in';
        this.log('room.entered', { here: m.here?.length, host: !m.host ? 'nobody' : m.host.device === this.me ? 'me' : m.host.device.slice(0, 8), epoch: m.epoch });
        this.presence(m.here);
        this.hostIs(m.host, m.epoch);
        this.entered?.res(true); this.entered = null;
        return;
      case 'presence': this.presence(m.here); return;
      case 'host': if (this.state === 'in') this.hostIs(m.host, m.epoch); return;   // (before we're in: 'entered' says who hosts)
      case 'signal': case 'relay': {
        // a guest calling again (its link to us broke): a fresh link
        if (m.t === 'signal' && this.isHost && m.data?.sdp?.type === 'offer' && this.links.get(m.from)?.pc?.remoteDescription) { this.links.get(m.from).close(); this.links.delete(m.from); }
        const l = this.linkFor(m.from);
        if (!l) { this.early.push({ at: Date.now(), m }); if (this.early.length > 200) this.early.shift(); return; }
        if (m.t === 'signal') l.signal(m.data); else l.relayed(m.data);
        return;
      }
      case 'chat': this.heard(m); return;
      case 'closed': this.end(m.reason); return;
      case 'error':
        if (m.for === 'enter') { const e = Object.assign(new Error(m.message), { code: m.code }); this.entered?.rej(e); this.entered = null; this.end(m.code); }
        else if (m.code === 'not_present' && m.for === 'relay') { /* they just left */ }
        return;
    }
  }

  presence(here) {
    const before = new Map(this.here.map((e) => [e.device, e]));
    this.here = here || [];
    const now = new Map(this.here.map((e) => [e.device, e]));
    if (this.state !== 'in') return;
    for (const [d, e] of now) if (!before.has(d) && d !== this.me && before.size) this.line({ kind: 'join', name: e.name, player: e.player });
    for (const [d, e] of before) {
      if (now.has(d)) continue;
      if (d !== this.me) this.line({ kind: 'leave', name: e.name, player: e.player });
      const l = this.links.get(d);
      if (l) { l.close(); this.links.delete(d); }
      if (this.isHost) this.drop(d);
      else if (this.peers.has(d)) { this.peers.delete(d); this.inbox.push({ type: 'leave', from: d }); }
    }
    // the host has gone: try to take over (the server lets one of us win)
    if (this.hostId && this.hostId !== this.me && !now.has(this.hostId)) this.claimSoon(50 + Math.random() * 150);
  }
  // Who hosts now. Older news (a smaller epoch) is ignored.
  hostIs(host, epoch) {
    this.pump();                  // what the last host sent comes before the change (and a hand-over's snapshot)
    if (epoch < this.epoch || (epoch === this.epoch && (host?.device || null) === this.hostId && this.hostKnown)) return;
    this.hostKnown = true;
    if (!host) { this.epoch = epoch; this.claimSoon(this.hostId ? Math.random() * 150 : 0); return; }
    this.epoch = epoch;
    if (host.device === this.me) this.becomeHost();
    else this.follow(host.device);
  }

  // ------------------------------------------------------------ hosting
  claimSoon(ms) {
    if (this.claimT || this.state !== 'in' || this.isHost) return;
    this.claimT = setTimeout(() => { this.claimT = 0; this.claim(); }, ms);
  }
  async claim() {
    if (this.state !== 'in' || this.isHost) return;
    try {
      const a = await this.call('POST', '/host/claim');
      if (this.state === 'in') this.hostIs(a.host, a.epoch);
    } catch (e) {
      if (this.state !== 'in') return;
      this.log('room.claim', { refused: e.code || e.name }, { level: 'warning' });
      const b = e.body || {};
      if (e.code === 'host_taken') {
        if (b.host) this.hostIs(b.host, b.epoch);
        // a host that's gone from the room but still holds the lease: try again when it ends
        if (!b.host || this.silent || !this.here.some((x) => x.device === b.host.device)) this.claimSoon((b.retry_after || 1) * 1000 + 50 + Math.random() * 200);
      } else if (e.code === 'owner_away') this.end('owner_away');
      else this.claimSoon(2000);
    }
  }
  becomeHost() {
    if (this.isHost && this.hostId === this.me) return;
    for (const l of this.links.values()) l.close();
    this.links.clear();
    this.isHost = true; this.hostId = this.me;
    this.log('room.hosting', { epoch: this.epoch, here: this.here.length });
    this.cloud.worldRole?.(this.id, 'host');
    this.renewT = this.renewT || setInterval(() => this.renew(), (this.leaseSecs * 1000) / 3);
    this.hostEvent(true);
    // what we sent the last host lately may not have reached the others: it comes to us, the host now, to
    // apply (again) and pass on
    const now = Date.now(), since = this.sinceHeard(), mine = this.kept.filter((k) => !k.all && k.at >= since);
    this.kept = []; this.hostSince = now;
    for (const k of mine) this.inbox.push({ type: k.t, data: k.d, from: this.me });
    // guests that heard the news first and already called
    const early = this.early.filter((f) => now - f.at < 5000);
    this.early = [];
    for (const f of early) this.frame(f.m);
  }
  async renew() {
    if (!this.isHost || this.state !== 'in' || this.leaving) return;
    try { await this.call('POST', '/host/renew', { epoch: this.epoch }); } catch (e) {
      if (e.code === 'not_host' && this.isHost) { this.stopHosting(); this.hostKnown = false; this.hostIs(e.body?.host || null, e.body?.epoch ?? this.epoch); }
    }
  }
  stopHosting() { clearInterval(this.renewT); this.renewT = 0; this.isHost = false; }
  follow(device) {
    if (!this.isHost && this.hostId === device && this.links.get(device) && !this.links.get(device).closed) return;
    if (this.isHost) this.stopHosting();
    for (const l of this.links.values()) l.close();
    this.links.clear();
    this.hostId = device;
    this.log('room.following', { host: device.slice(0, 8), epoch: this.epoch });
    this.cloud.worldRole?.(this.id, 'guest');
    this.relink();
    this.hostEvent(false);
  }
  // A (new) link to the host, saying hi and sending again what it may have missed.
  relink() {
    const device = this.hostId;
    this.links.get(device)?.close();
    this.heardAt = Date.now();
    const link = this.newLink(device, true);
    link.ready.then(() => {
      if (this.links.get(device) !== link || link.closed) return;
      this.heardAt = Date.now();          // open now: the host has its full while to say something on it
      link.send({ _s: 'hi', info: this.info, rejoin: this.welcomed || false, join: this.joinId });
      // what we sent since just before we last heard a host: it may not have reached everyone
      const since = this.sinceHeard();
      this.kept = this.kept.filter((k) => !k.all && k.at >= since);
      for (const k of this.kept) link.send({ t: k.t, d: k.d, to: k.to });
    });
  }
  // From when a guest's messages may not have arrived: a little before it last heard from a host.
  sinceHeard() {
    if (!this.lastHeard) return this.since;      // never heard one: all of it (the first link can take a while)
    return Math.min(this.lastHeard, Date.now()) - RESEND_SECS * 1000;
  }
  hostEvent(me) {
    const snapshot = me ? this.snapshot : null;
    if (me) this.snapshot = null;
    if (me) this.peers.clear();       // everyone says hi to the new host again
    this.inbox.push({ type: 'host', from: this.hostId, data: { me, epoch: this.epoch, snapshot } });
  }

  // Hand the host over to another player (graceful: the game's handOver() snapshot goes with it). Resolves
  // true when someone else hosts.
  async handOver() {
    if (!this.isHost || this.state !== 'in') return false;
    const others = this.here.filter((e) => e.device !== this.me && this.links.get(e.device)?.open);
    if (!others.length) return false;
    others.sort((a, b) => (this.links.get(a.device).via === 'direct' ? 0 : 1) - (this.links.get(b.device).via === 'direct' ? 0 : 1));
    const to = others[0].device;
    let snapshot = null;
    try { snapshot = this.handOverFn ? this.handOverFn() : null; } catch (e) { console.warn('online: hand-over snapshot failed', e); }
    this.links.get(to).send({ _s: 'handover', snapshot });
    this.tookT = { to, at: Date.now() };
    for (let i = 0; i < 40 && this.tookT && this.tookT.ok !== true; i++) { await sleep(25); this.pump(); }   // up to a second for "got it"
    try {
      const a = await this.call('POST', '/host/release', { epoch: this.epoch, to });
      this.stopHosting();
      this.hostIs(a.host, a.epoch);
      return true;
    } catch (e) { if (e.code !== 'not_present') console.warn('online: hand-over refused', e); return false; }   // (they just left)
  }
  // The app went to the background (or the phone is locking): don't make everyone wait for us.
  async background() { if (this.isHost) await this.handOver(); }

  // ------------------------------------------------------------ links
  newLink(device, initiator) {
    const l = new PeerLink({
      to: device, initiator, out: (m) => this.say_(m), rtc: this.online.rtc, iceServers: this.welcome?.ice_servers || [],
      relayAfter: this.relayAfter, pace: () => this.pace(), stamp: (m) => ({ ...m, e: this.epoch }),
      note: (kind, d) => this.log(`link.${kind}`, { ...d, role: this.isHost ? 'host' : 'guest', peer: device.slice(0, 8) }),
    });
    this.links.set(device, l);
    return l;
  }
  // A frame from a device: its link (the host makes one for each guest that turns up).
  linkFor(device) {
    let l = this.links.get(device);
    if (l && !l.closed) return l;
    if (!this.isHost || !this.here.some((e) => e.device === device)) return null;
    return this.newLink(device, false);
  }
  // The server takes 60 relayed frames a second from one phone: stay under it.
  pace() {
    const now = Date.now();
    this.tokens = Math.min(50, this.tokens + ((now - this.tokenAt) / 1000) * 50);
    this.tokenAt = now;
    if (this.tokens < 1) return false;
    this.tokens--;
    return true;
  }
  via(id) { return this.links.get(id === 0 ? this.hostId : id)?.via || null; }
  // Links are read here too (into the inbox, in order), so hand-overs and relays go on while a game isn't polling.
  tick() {
    if (this.state !== 'in') return;
    this.pump();
    const now = Date.now();
    if (this.isHost && now - (this.kaAt || 0) > KEEPALIVE_MS) { this.kaAt = now; for (const l of this.links.values()) l.send({ _s: 'ka' }); }
    // a host that's gone quiet (its phone asleep, or the link broken): link again, and if its lease has run
    // out, take over
    const l = this.links.get(this.hostId);
    // (anything coming in counts, the pieces of a big message too: over a slow link the whole can take a while)
    if (!this.isHost && this.hostId && now - Math.max(this.heardAt, l?.lastIn || 0) > SILENT_MS) {
      if (!this.silent) this.log('room.silent', { via: this.via(0) }, { level: 'warning' });
      this.silent = true;
      // A link still being made is left to finish: dropping it here meant the relay (after relayAfter) never got
      // its turn, so phones with no direct path to each other (both on cellular) could never join.
      if (l && !l.closed && !l.open && now - l.opened < this.relayAfter + SILENT_MS) this.heardAt = now;
      else this.relink();
      this.claimSoon(0);
    }
    for (const l of this.links.values()) l.flush();
  }

  // ------------------------------------------------------------ the session on top
  get connected() { return this.state === 'in' && super.connected; }
  get count() { return this.here.length; }

  send(type, data, to, { resend = false } = {}) {
    if (this.state !== 'in') return;
    if (to === 0) to = this.hostId;
    if (resend && !this.isHost && to === this.hostId) this.kept.push({ at: Date.now(), t: type, d: data, to: 0 });
    // a new host's news: a guest still linking up to it gets it when it does
    if (resend && this.isHost && to == null) this.kept.push({ at: Date.now(), t: type, d: data, all: true });
    if (this.kept.length > 600) this.kept.splice(0, this.kept.length - 600);
    super.send(type, data, to);
  }

  pump() {
    for (const [id, link] of [...this.links]) {
      for (const m of link.receive()) {
        if (m.e != null && m.e < this.epoch) continue;                 // from an older host
        if (id === this.hostId) { this.heardAt = this.lastHeard = Date.now(); this.silent = false; }
        if (m._s === 'ka') continue;
        if (typeof m.t === 'string' && !this.types.has(m.t) && this.types.size < 12 && /^[a-z]{1,16}$/i.test(m.t)) { this.types.add(m.t); this.log('room.first', { type: m.t, from: id.slice(0, 8), via: link.via }); }
        if (m._s === 'handover') { this.snapshot = m.snapshot; link.send({ _s: 'took' }); continue; }
        if (m._s === 'took') { if (this.tookT?.to === id) this.tookT.ok = true; continue; }
        if (this.isHost) this.hostGot(id, m); else this.guestGot(m);
      }
    }
  }
  hostGot(id, m) {
    if (m._s === 'hi') {
      const rejoin = !!m.rejoin || this.known.has(id);
      this.known.add(id);
      this.log('room.guest', { peer: id.slice(0, 8), rejoin, via: this.links.get(id)?.via }, typeof m.join === 'string' ? { join: m.join.slice(0, 24) } : {});
      const pres = this.here.find((e) => e.device === id) || {};
      const info = { ...presenceInfo(pres), ...(m.info || {}) };
      for (const [o, l] of this.links) if (o !== id) l.send({ _s: 'join', id, info, rejoin });
      this.links.get(id)?.send({ _s: 'id', id, peers: [[this.me, { ...presenceInfo(this.here.find((e) => e.device === this.me) || {}), ...this.info }], ...this.peers] });
      // what we sent everyone lately, which a player relinking to us may have missed
      if (rejoin) { const from = Math.max(this.hostSince || 0, Date.now() - REJOIN_SECS * 1000); for (const k of this.kept) if (k.all && k.at >= from) this.links.get(id)?.send({ t: k.t, d: k.d, f: this.me }); }
      this.peers.set(id, info);
      this.inbox.push({ type: 'join', from: id, data: info, rejoin });
      return;
    }
    super.hostGot(id, m);
  }
  guestGot(m) {
    if (m._s === 'id') {
      this.welcomed = true;
      for (const [pid, info] of m.peers) {
        const again = this.peers.has(pid) || this.known.has(pid);
        this.known.add(pid);
        this.peers.set(pid, info);
        if (!again) this.inbox.push({ type: 'join', from: pid, data: info, rejoin: false });
      }
      return;
    }
    if (m._s === 'leave') { if (this.peers.delete(m.id)) this.inbox.push({ type: 'leave', from: m.id }); return; }
    if (m._s === 'join') {
      const again = this.peers.has(m.id) || this.known.has(m.id);
      this.known.add(m.id);
      this.peers.set(m.id, m.info);
      this.inbox.push({ type: 'join', from: m.id, data: m.info, rejoin: again || m.rejoin });
      return;
    }
    super.guestGot(m);
  }

  // ------------------------------------------------------------ chat (passed along by the server, never stored)
  // Send a line: false if it's empty, too soon after the last one, or we're not in.
  say(text) {
    text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX);
    if (!text || this.state !== 'in' || Date.now() - this.lastSay < CHAT_GAP) return false;
    this.lastSay = Date.now();
    return this.say_({ t: 'chat', text });
  }
  heard(m) { if (!this.muted.has(m.player)) this.line({ kind: 'chat', name: m.name, player: m.player, text: m.text, mine: m.from === this.me }); }
  line(l) {
    const out = { ...l, at: Date.now() };
    this.chat.push(out);
    if (this.chat.length > 50) this.chat.shift();
    for (const fn of this.chatFns) { try { fn(out); } catch { /* theirs */ } }
  }
  onChat(fn) { this.chatFns.add(fn); return () => this.chatFns.delete(fn); }
  mute(player, on = true) { if (on) this.muted.add(player); else this.muted.delete(player); this.chat = this.chat.filter((l) => l.kind !== 'chat' || !this.muted.has(l.player)); }

  // ------------------------------------------------------------ leaving
  // Leave the room: a host hands over first (or frees the lease).
  async leave() {
    if (this.state === 'closed' || this.leaving) return;
    this.leaving = true;              // (entering the same world again meanwhile makes a new room)
    clearInterval(this.renewT); this.renewT = 0;   // (no renewing a lease being handed over or freed)
    if (this.isHost && !(await this.handOver())) { try { await this.call('POST', '/host/release', { epoch: this.epoch }); } catch { /* lapses anyway */ } }
    this.say_({ t: 'leave' });
    this.end(null, false);
  }
  close() { this.leave(); }
  end(reason, tell = true) {
    if (this.state === 'closed') return;
    const was = this.state;
    this.log('room.end', { reason: reason || 'left', was, hosting: this.isHost, via: this.via(0), heard: !!this.lastHeard, got: [...this.types] }, reason ? { level: 'warning' } : {});
    this.state = 'closed'; this.open = false; this.reason = reason;
    clearInterval(this.timer); clearInterval(this.renewT); clearTimeout(this.claimT);
    for (const off of this.offs) off();
    for (const l of this.links.values()) l.close();
    this.links.clear();
    this.cloud.worldRole?.(this.id, null);
    if (this.online.room === this) this.online.room = null;
    if (tell && was !== 'entering') this.inbox.push({ type: 'end', from: this.hostId, data: { reason } });
    this.online.changed?.();
  }
}

const presenceInfo = (e) => ({ name: e.name, color: e.color, icon: e.icon, player: e.player });

// k.online for one game. cloud: vault-cloud's api; rtc: (config) => RTCPeerConnection (tests pass a fake).
export function createOnline({ cloud, game, rtc = typeof RTCPeerConnection === 'function' ? (c) => new RTCPeerConnection(c) : null, ui = null, relayAfter } = {}) {
  const online = {
    cloud, game, rtc, room: null,
    get available() { return !!cloud?.url; },
    player: () => cloud.player(),
    async create({ name, persistent = false, max = 4, id, openWithoutOwner } = {}) {
      const body = { game, name: String(name || 'Game').slice(0, 40), persistent, max_members: max };
      if (id) body.id = id;
      if (openWithoutOwner != null) body.open_without_owner = !!openWithoutOwner;
      return (await cloud.request('POST', '/api/worlds', body)).world;
    },
    async peek(code) { return cloud.request('POST', '/api/invites/peek', { code: codeOf(code) }); },
    async join(code) { return (await cloud.request('POST', '/api/join', { code: codeOf(code) })).world; },
    async worlds() { return (await cloud.request('GET', `/api/worlds?game=${encodeURIComponent(game)}`)).worlds; },
    async world(id) { return (await cloud.request('GET', `/api/worlds/${id}`)).world; },
    async members(id) { return (await cloud.request('GET', `/api/worlds/${id}/members`)).members; },
    async invite(id, { once = false } = {}) {
      const a = once ? await cloud.request('POST', `/api/worlds/${id}/invites`, { mode: 'once' }) : await cloud.request('GET', `/api/worlds/${id}/invite`);
      return { ...a.invite, link: inviteLink(a.invite.code) };
    },
    async newCode(id) { const a = await cloud.request('POST', `/api/worlds/${id}/invites/reset`); return { ...a.invite, link: inviteLink(a.invite.code) }; },
    async setOpen(id, on) { return (await cloud.request('PATCH', `/api/worlds/${id}`, { open_without_owner: !!on })).world; },
    enter(id, opts = {}) {
      if (online.room && online.room.id === id && online.room.state !== 'closed' && !online.room.leaving) return online.room;
      online.room?.leave();
      online.room = new Room(online, id, { relayAfter, ...opts });
      online.changed?.();
      return online.room;
    },
    askCode: (o) => (ui ? ui.askCode(o) : Promise.resolve(null)),
    showInvite: (code, o) => ui?.showInvite(code, o),
    Smooth,
  };
  return online;
}

export const inviteLink = (code) => `https://andrewbeers.me/fold-arcade/#w=${code}`;
