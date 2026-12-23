// Online play: worlds and rooms on the platform server (docs/online.md), played phone to phone. A game uses
// k.online; the game itself always runs on one phone, the host, never on the server.
//
//   const w = await k.online.create({ name, persistent: false, max: 4 })   a room (a race); persistent: a world
//   await k.online.join(code)     a 4-word invite code (or a #w= link): you're a member now
//   await k.online.world(id), invite(id) { code, link }, setOpen(id, on)   vault-cloud's calls
//   (most games need none of this: kit/together.js hosts, invites and joins, and hands over the room)
//   const room = k.online.enter(id, { info, max, handOver: () => snapshot })   (k.online.room: the current one)
//   await room.ready              entered; you know who hosts (rejects with .code 'owner_away', 'not_found', 'offline')
//
// A room: one phone hosts, the others join; the host is the hub (guests talk to the host, and the host passes on
// what a guest sends to everyone).
//   room.send(type, data, to, { live, resend })   to: a player's id, 0 = the host whoever it is, nothing = everyone.
//        live: only worth having now (positions): dropped while someone's connection is down, not kept for them
//        resend: goes again to a new host if this one drops (a guest's action, a host's news)
//   room.unsent()   a guest's { resend } messages that never reached the host (for when the room ends)
//   room.poll() each step → { type, data, from }: your messages, plus 'join' (data: their info and presence { name,
//        color, icon, player }; rejoin: true when they were already here), 'leave' (data.unsent: what you, the host, sent
//        them alone with { resend } that they never got), 'end' (data: { reason }), and
//        'host' (data: { me, epoch, snapshot, unsent, missed }): who hosts changed. me: you host now, from your own copy
//        (snapshot: what the last host handed over, if it left gracefully). unsent: you were the host and lost
//        it with your connection: [{ type, data }] of your { resend } news the new host never got. missed: the same
//        host, but you were away so long that you missed things: ask it for its state again.
//   room.isHost, room.me, room.hostId (ids are device ids), room.peers (Map id -> info), room.here (everyone present),
//        room.count, room.epoch, room.open, room.connected (someone to play with), room.buffered(id) (still on its way)
//   room.code ({ code, link }), room.name   the invite, once the host has it: every player's phone can show it
//
// What the kit does: enters over the socket (vault-cloud's), claims the host lease when nobody holds it, renews
// it every few seconds, links each guest to the host through the server's relay (peer.js), stamps every message with
// the host's epoch (messages from an older host are dropped), and swaps hosts: when the host drops, the others
// claim the lease (the server lets exactly one win), the winner hosts from its own copy, the rest link to it and
// send again what they sent in the last few seconds with { resend: true }. Leaving, or the app going to the
// background, hands the host over to another player first (with the game's handOver() snapshot).
// A phone whose connection drops is kept for `grace` seconds: the others don't see it leave, and what was sent
// either way arrives when it's back (peer.js). After that it has left; back later, it joins again.
// Two-phone lockstep games (role: 'host' | 'guest') never swap hosts: the game waits `grace` seconds, then ends.
// Chat (room.say, talk.js overlay) goes through the server and is never stored. A world's cloud store follows the
// host: its copy wins (vault-cloud worldRole).

import { Smooth } from './smooth.js';
import { PeerLink, newSid } from './peer.js';
import { readCode } from './codes.js';

const RESEND_SECS = 3;          // what a guest sent in this long before it last heard the host goes again to a new host
const REJOIN_SECS = 15;         // a new host's news, sent again to a guest still linking up: at most this far back
const CHAT_MAX = 120;           // characters in one chat line
const CHAT_GAP = 1000;          // ms between two chat lines from this phone
const ENTER_SECS = 12;          // the socket and the server have this long to let us in
const GRACE_SECS = 10;         // a phone whose connection drops has this long to come back before it has left
const PING_MS = 2500;           // the server is asked "still there?" this often…
const PONG_MS = 10000;          // …and a socket with no word for this long after that is dead: a new one
const KEEPALIVE_MS = 1000;      // the host says "still here" this often on every link
const SILENT_MS = 4000;         // a guest that hears nothing from the host this long asks again (and may take over)

export const QUICK = ['Over here!', 'Need help', 'Going to bed', 'Thanks!'];
// A code's words from what was typed or a link (words we don't know go to the server as they are: it says no)
const codeOf = (text) => readCode(text)?.code || String(text || '').trim().toLowerCase().replace(/[^a-z]+/g, '-');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Room {
  constructor(online, id, { info = {}, max = 16, handOver = null, role = null, name = null, code = null } = {}) {
    Object.assign(this, { online, id, info, max, role, name, code, handOverFn: handOver });
    this.cloud = online.cloud;
    this.lockstep = !!role;      // (a paused lockstep game waits for both: loop.js)
    this.grace = GRACE_SECS; this.pongMs = PONG_MS;
    this.me = null; this.hostId = null; this.isHost = false; this.open = false;
    this.epoch = 0; this.hostEpoch = 0;      // hostEpoch: when hostId started hosting (older messages are another host's)
    this.peers = new Map();      // id -> info (everyone but you)
    this.links = new Map();      // host: id -> link to each guest; guest: hostId -> link to the host
    this.inbox = [];
    this.away = new Map();       // id -> { at, e }: whose connection dropped, and when
    this.inside = false;         // the server has us in (false while our connection is down)
    this.downAt = 0;
    this.here = []; this.kept = []; this.chat = []; this.muted = new Set(); this.chatFns = new Set();
    this.lastSay = 0; this.state = 'entering'; this.reason = null;
    this.early = [];             // relayed frames that came before we knew we host
    this.known = new Set();      // devices that said hi to some host of ours (a 'join' again is a rejoin)
    this.snapshot = null;        // what a leaving host handed us
    this.tokens = 120; this.tokenAt = Date.now();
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
    if (!ok) { this.end('offline'); throw Object.assign(new Error('the server didn’t answer'), { code: 'no_server' }); }
    return this;
  }
  say_(m) { return this.cloud.live.send(m); }
  async call(method, path, body) { return this.cloud.request(method, `/api/worlds/${this.id}${path}`, body); }

  // ------------------------------------------------------------ the server's frames
  frame(m) {
    if (this.state === 'closed') return;
    this.pingAt = 0;                                                 // the server is there
    if (m.t === 'welcome' && this.me != null) { this.welcome = m; this.say_({ t: 'enter', world: this.id, join: this.joinId }); return; }   // reconnected
    if (m.t === '_down') { if (this.inside) this.wentDown = this.downAt = Date.now(); this.inside = false; return; }   // reconnecting by itself
    if (m.world != null && m.world !== this.id) return;
    switch (m.t) {
      case 'entered': {
        const back = this.state === 'in', was = this.hostId;
        this.state = 'in'; this.inside = true; this.downAt = 0;
        this.log('room.entered', { here: m.here?.length, host: !m.host ? 'nobody' : m.host.device === this.me ? 'me' : m.host.device.slice(0, 8), epoch: m.epoch });
        this.presence(m.here);
        this.hostIs(m.host, m.epoch);
        if (back && was === this.hostId) {                             // our connection was down: catch up both ways
          if (this.isHost) this.renew();
          for (const l of this.links.values()) if (!this.isHost && (l.asleep || l.old || !l.heard)) this.relink(); else l.resume();
        }
        this.entered?.res(true); this.entered = null;
        return;
      }
      case 'presence': this.presence(m.here, m.gone); return;
      case 'host': if (this.state === 'in') this.hostIs(m.host, m.epoch); return;   // (before we're in: 'entered' says who hosts)
      case 'relay': {
        if (!m.data) return;
        if (m.data.x) { if (!this.isHost && this.links.get(m.from)?.sid === m.data.s) this.relink(); return; }   // it doesn't know our link
        const l = this.linkFor(m.from, m.data);
        if (l === false) return;
        if (!l) { this.early.push({ at: Date.now(), m }); if (this.early.length > 200) this.early.shift(); return; }
        l.relayed(m.data);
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

  // Who is present. gone: who left on purpose (or was removed); anyone else missing may be back in a moment.
  presence(here, gone = []) {
    const before = new Map(this.here.map((e) => [e.device, e]));
    this.pump();                  // what someone sent just before leaving (a guest's bag) is read first
    this.here = here || [];
    const now = new Map(this.here.map((e) => [e.device, e]));
    if (this.state !== 'in') return;
    for (const [d, e] of now) {
      if (this.away.delete(d) || before.has(d) || d === this.me || !before.size) continue;
      this.line({ kind: 'join', name: e.name, player: e.player });
    }
    for (const [d, e] of before) if (!now.has(d) && d !== this.me) this.away.set(d, { at: Date.now(), e });
    for (const d of gone || []) if (this.away.has(d)) this.lost(d, true);
    // the host has gone: try to take over (the server lets one of us win)
    if (this.state === 'in' && this.hostId && this.hostId !== this.me && !now.has(this.hostId)) this.claimSoon(50 + Math.random() * 150);
  }
  // Someone has left: on purpose, or their connection stayed down too long (their link still takes what they send
  // when they're back, and tells them they missed things).
  lost(d, forGood = false) {
    const a = this.away.get(d), l = this.links.get(d);
    this.away.delete(d);
    if (a) this.line({ kind: 'leave', name: a.e.name, player: a.e.player });
    if (this.role && !this.isHost && d === this.hostId) { this.end('host_left'); return; }
    const unsent = this.isHost && l ? l.unsent().filter((m) => m.t != null && m.one).map((m) => ({ type: m.t, data: m.d })) : [];
    if (this.isHost && l) { if (forGood || l.old) { l.close(); this.links.delete(d); } else l.sleep(); }
    this.drop(d, unsent);
  }
  // Who hosts now. Older news (a smaller epoch) is ignored.
  hostIs(host, epoch) {
    this.pump();                  // what the last host sent comes before the change (and a hand-over's snapshot)
    if (epoch < this.epoch || (epoch === this.epoch && (host?.device || null) === this.hostId && this.hostKnown)) return;
    this.hostKnown = true;
    if (!host && this.role === 'guest') return;      // (it has a while to come back)
    if (!host) { this.epoch = epoch; this.claimSoon(this.hostId ? Math.random() * 150 : 0); return; }
    this.epoch = epoch;
    if (host.device !== this.hostId) {
      this.hostEpoch = epoch;
      if (this.away.has(this.hostId)) this.lost(this.hostId, true);     // the old host's place is taken: it's back as a guest, if it is
      if (this.state !== 'in') return;
    }
    if (host.device === this.me) this.becomeHost();
    else this.follow(host.device);
  }

  // ------------------------------------------------------------ hosting
  claimSoon(ms) {
    if (this.claimT || this.state !== 'in' || this.isHost || this.role === 'guest') return;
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
    this.isHost = true; this.hosted = false; this.hostId = this.me;
    this.log('room.hosting', { epoch: this.epoch, here: this.here.length });
    this.cloud.worldRole?.(this.id, 'host', this.epoch);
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
      if (e.code === 'not_present' && this.inside && this.isHost) this.cloud.live.restart?.();       // the server lost our socket: a new one
      if (e.code === 'not_host' && this.isHost) { this.stopHosting(); this.hosted = true; this.hostKnown = false; this.hostIs(e.body?.host || null, e.body?.epoch ?? this.epoch); }
    }
  }
  stopHosting() { clearInterval(this.renewT); this.renewT = 0; this.isHost = false; }
  follow(device) {
    if (!this.isHost && this.hostId === device && this.links.get(device) && !this.links.get(device).closed) return;
    // we hosted, and lost it with our connection: what the new host never got from us
    // (hosted: a refused renewal told us so before our socket was back)
    const unsent = !(this.isHost || this.hosted) || this.gaveUp ? null : (this.links.get(device)?.unsent()
      || this.kept.filter((k) => k.all && k.at >= (this.wentDown || Date.now()) - RESEND_SECS * 1000)).map((m) => ({ type: m.t, data: m.d }));
    this.gaveUp = this.hosted = false;
    if (this.isHost) this.stopHosting();
    for (const l of this.links.values()) l.close();
    this.links.clear();
    this.hostId = device;
    this.log('room.following', { host: device.slice(0, 8), epoch: this.epoch });
    this.cloud.worldRole?.(this.id, 'guest');
    this.relink();
    this.hostEvent(false, unsent?.length ? { unsent } : {});
  }
  // A (new) link to the host, saying hi and sending again what it may have missed.
  relink() {
    const device = this.hostId;
    this.links.get(device)?.close();
    this.heardAt = Date.now();             // the host has its full while to say something on it
    const link = this.newLink(device, newSid());
    link.send({ _s: 'hi', info: this.info, rejoin: this.welcomed || false, join: this.joinId });
    // what we sent since just before we last heard a host: it may not have reached everyone
    const since = this.sinceHeard();
    this.kept = this.kept.filter((k) => !k.all && k.at >= since);
    for (const k of this.kept) link.send({ t: k.t, d: k.d, to: k.to });
  }
  // From when a guest's messages may not have arrived: a little before it last heard from a host.
  sinceHeard() {
    if (!this.lastHeard) return this.since;      // never heard one: all of it (the first link can take a while)
    return Math.min(this.lastHeard, Date.now()) - RESEND_SECS * 1000;
  }
  hostEvent(me, more = {}) {
    const snapshot = me ? this.snapshot : null;
    if (me) this.snapshot = null;
    // (everyone who is here says hi to the new host again; who isn't, isn't playing any more)
    if (me) for (const d of [...this.peers.keys()]) if (!this.away.has(d) && !this.here.some((e) => e.device === d)) this.drop(d);
    this.inbox.push({ type: 'host', from: this.hostId, data: { me, epoch: this.epoch, snapshot, ...more } });
  }

  // Hand the host over to another player (graceful: the game's handOver() snapshot goes with it). Resolves
  // true when someone else hosts.
  async handOver() {
    if (!this.isHost || this.state !== 'in' || this.role) return false;
    const others = this.here.filter((e) => e.device !== this.me && this.links.get(e.device)?.open);
    if (!others.length) return false;
    const to = others[0].device;
    let snapshot = null;
    try { snapshot = this.handOverFn ? this.handOverFn() : null; } catch (e) { console.warn('online: hand-over snapshot failed', e); }
    this.links.get(to).send({ _s: 'handover', snapshot });
    this.tookT = { to, at: Date.now() };
    for (let i = 0; i < 40 && this.tookT && this.tookT.ok !== true; i++) { await sleep(25); this.pump(); }   // up to a second for "got it"
    this.gaveUp = this.tookT?.ok === true;           // (it has everything from us)
    try {
      const a = await this.call('POST', '/host/release', { epoch: this.epoch, to });
      this.hostIs(a.host, a.epoch);
      return true;
    } catch (e) { this.gaveUp = false; if (e.code !== 'not_present') console.warn('online: hand-over refused', e); return false; }   // (they just left)
  }
  // The app went to the background (or the phone is locking): don't make everyone wait for us.
  async background() { if (this.isHost) await this.handOver(); }

  // ------------------------------------------------------------ links
  newLink(device, sid) {
    this.links.get(device)?.close();
    const l = new PeerLink({ to: device, sid, out: (m) => this.say_(m), pace: () => this.pace(), stamp: (m) => ({ ...m, e: this.epoch }),
      up: () => this.inside && this.here.some((e) => e.device === device) });
    this.links.set(device, l);
    return l;
  }
  // A frame from a device: its link. The host makes one for each guest that turns up (sid: null, an older kit's);
  // false: nothing for us to read (a guest whose link we don't know: it's told, and starts a new one).
  linkFor(device, { s = null, n }) {
    const l = this.links.get(device);
    if (!this.isHost) return l && !l.closed ? l : null;
    if (!this.here.some((e) => e.device === device)) return null;
    if (l && !l.closed && l.sid === s) {
      if (l.asleep) { l.wake(); this.greet(device, l.info || {}, true); }        // back after a long while
      return l;
    }
    if (s == null || n === 1) return this.newLink(device, s);
    this.say_({ t: 'relay', to: device, data: { s, x: 1 } });
    return false;
  }
  // The server takes 150 relayed frames a second from one phone (settings.py): stay under it.
  pace() {
    const now = Date.now();
    this.tokens = Math.min(120, this.tokens + ((now - this.tokenAt) / 1000) * 120);
    this.tokenAt = now;
    if (this.tokens < 1) return false;
    this.tokens--;
    return true;
  }
  flush() { for (const l of this.links.values()) l.flush(); }
  via(id) { return this.links.get(id === 0 ? this.hostId : id)?.via || null; }
  // Links are read here too (into the inbox, in order), so hand-overs and relays go on while a game isn't polling.
  tick() {
    if (this.state !== 'in') return;
    this.pump();
    const now = Date.now();
    this.checkSocket(now);
    if (this.isHost && now - (this.kaAt || 0) > KEEPALIVE_MS) { this.kaAt = now; for (const l of this.links.values()) l.send({ _s: 'ka' }, { live: true }); }
    for (const [d, a] of this.away) if (now - a.at > this.grace * 1000) this.lost(d);
    // a host that's gone quiet (its phone asleep, or a connection broken): ask again, and if its lease has run
    // out, take over
    const l = this.links.get(this.hostId), quiet = this.isHost ? 0 : now - Math.max(this.heardAt || now, l?.lastIn || 0);
    // (anything coming in counts, the pieces of a big message too: over a slow link the whole can take a while)
    if (this.state === 'in' && this.hostId && quiet > SILENT_MS && now - (this.askedAt || 0) > SILENT_MS) {
      if (!this.silent) this.log('room.silent', { via: this.via(0) }, { level: 'warning' });
      this.silent = true; this.askedAt = now;
      if (!l || l.closed || l.old || !l.heard) this.relink(); else l.resume();
      this.claimSoon(0);
    }
    if (this.role && this.state === 'in') this.roleTick(now, quiet);
    for (const x of this.links.values()) x.tick(now);
  }
  // Is the server really there? A phone that changed networks can hold a dead socket that looks open.
  checkSocket(now) {
    const slept = now - (this.tickAt || now) > 2000;       // (this phone was asleep: ask again before giving up on it)
    this.tickAt = now;
    if (!this.inside) {
      if (now - Math.max(this.downAt, this.restartedAt || 0) > this.pongMs) { this.restartedAt = now; this.cloud.live.restart?.(); }
      return;
    }
    if (slept) this.pingAt = 0;
    if (this.pingAt && now - this.pingAt > this.pongMs) { this.pingAt = 0; this.log('socket.silent', {}, { level: 'warning' }); this.cloud.live.restart?.(); return; }
    if (slept || now - (this.pingedAt || 0) > PING_MS) { this.pingedAt = now; this.pingAt ||= now; this.say_({ t: 'ping' }); }
  }
  // A lockstep game: the other phone, or our own connection, away for longer than the grace ends it.
  roleTick(now, quiet) {
    const limit = this.grace * 1000;
    if (!this.inside && this.downAt && now - this.downAt > limit) this.end('offline');
    else if (this.hostId && !this.isHost && quiet > limit) this.end('host_left');
    else if (this.isHost && this.inside) for (const [d, l] of [...this.links]) if (!l.old && now - l.lastIn > limit && this.peers.has(d)) this.lost(d, true);
  }

  // ------------------------------------------------------------ messages
  // Someone to play with: a guest linked to the host, or a host with at least one guest still linked.
  get connected() {
    if (this.state !== 'in' || !this.open) return false;
    if (this.isHost) return [...this.links.values()].some((l) => !l.closed && !l.asleep);
    const l = this.links.get(this.hostId);
    return !!l && !l.closed;
  }
  get count() { return this.here.length; }
  // How much is still on its way to one player (or the host), for pacing big transfers.
  buffered(to = 0) { return this.links.get(to === 0 ? this.hostId : to)?.buffered || 0; }

  send(type, data, to, { resend = false, live = false } = {}) {
    if (this.state !== 'in') return;
    if (to === 0) to = this.hostId;
    if (resend && !this.isHost && to === this.hostId) this.kept.push({ at: Date.now(), t: type, d: data, to: 0 });
    // a new host's news: a guest still linking up to it gets it when it does
    if (resend && this.isHost && to == null) this.kept.push({ at: Date.now(), t: type, d: data, all: true });
    if (this.kept.length > 600) this.kept.splice(0, this.kept.length - 600);
    const o = { live, keep: resend };
    if (!this.isHost) { this.links.get(this.hostId)?.send({ t: type, d: data, to, ...(live ? { v: 1 } : {}) }, o); return; }
    const m = { t: type, d: data, f: this.me };
    if (to == null) for (const l of this.links.values()) l.send(m, o);
    else if (to !== this.me) this.links.get(to)?.send(resend ? { ...m, one: 1 } : m, o);
  }
  // A guest's { resend } messages the host hasn't said it has: what it did that nobody may know of, once the room
  // is over. (Connected, they're on their way: none.)
  unsent() {
    if (this.lastWords) return this.lastWords;
    if (this.isHost || this.links.get(this.hostId)?.up()) return [];
    return (this.links.get(this.hostId)?.unsent() || []).filter((m) => m.t != null).map((m) => ({ type: m.t, data: m.d }));
  }
  // Everything that came in since the last call.
  poll() {
    this.pump();
    const q = this.inbox; this.inbox = [];
    return q;
  }

  pump() {
    for (const [id, link] of [...this.links]) {
      if (link.missed) { link.missed = false; if (!this.isHost) this.hostEvent(false, { missed: true }); }
      for (const m of link.receive()) {
        if (m.e != null && m.e < this.hostEpoch) continue;                 // from an older host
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
      this.greet(id, m.info || {}, rejoin);
      // what we sent everyone lately, which a player relinking to us may have missed
      if (rejoin) { const from = Math.max(this.hostSince || 0, Date.now() - REJOIN_SECS * 1000); for (const k of this.kept) if (k.all && k.at >= from) this.links.get(id)?.send({ t: k.t, d: k.d, f: this.me }); }
      return;
    }
    if (m.t == null) return;
    // to the host, or on to the others
    const toHost = m.to === 0 || m.to === this.me;
    if (m.to == null || toHost) this.inbox.push({ type: m.t, data: m.d, from: id });
    if (toHost) return;
    const fwd = { t: m.t, d: m.d, f: id }, o = { live: !!m.v };
    if (m.to == null) { for (const [d, l] of this.links) if (d !== id) l.send(fwd, o); } else this.links.get(m.to)?.send(fwd, o);
  }
  // A guest is in: it hears who else is here, everyone hears it's here.
  greet(id, own, rejoin) {
    const pres = (d) => presenceInfo(this.here.find((e) => e.device === d) || {}), info = { ...pres(id), ...own };
    const link = this.links.get(id);
    link.info = own;
    link.send({ _s: 'id', id, code: this.code || undefined, name: this.name || undefined, peers: [[this.me, { ...pres(this.me), ...this.info }], ...[...this.peers].filter(([d]) => d !== id)] });
    this.peers.set(id, info);
    for (const [d, l] of this.links) if (d !== id) l.send({ _s: 'join', id, info, rejoin });
    this.inbox.push({ type: 'join', from: id, data: info, rejoin });
  }
  guestGot(m) {
    if (m._s === 'id') {
      this.welcomed = true;
      this.code = m.code || this.code; this.name = m.name || this.name;
      const here = new Set(m.peers.map(([d]) => d));
      for (const d of [...this.peers.keys()]) if (!here.has(d)) this.drop(d);           // left while we were away
      for (const [pid, info] of m.peers) {
        const again = this.peers.has(pid) || this.known.has(pid);
        this.known.add(pid);
        this.peers.set(pid, info);
        if (!again) this.inbox.push({ type: 'join', from: pid, data: info, rejoin: false });
      }
      return;
    }
    if (m._s === 'leave') { this.drop(m.id); return; }
    if (m._s === 'join') {
      const again = this.peers.has(m.id) || this.known.has(m.id);
      this.known.add(m.id);
      this.peers.set(m.id, m.info);
      this.inbox.push({ type: 'join', from: m.id, data: m.info, rejoin: again || m.rejoin });
      return;
    }
    if (m.t != null) this.inbox.push({ type: m.t, data: m.d, from: m.f });
  }
  // Someone isn't playing any more: the game hears it (once), and a host tells the others.
  // unsent: what this host sent them alone with { resend } that they never said they got.
  drop(id, unsent = []) {
    if (!this.peers.delete(id)) return;
    this.inbox.push({ type: 'leave', from: id, data: unsent.length ? { unsent } : undefined });
    if (this.isHost) for (const l of this.links.values()) l.send({ _s: 'leave', id });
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
    this.flush();
    this.say_({ t: 'leave' });
    this.end(null, false);
  }
  close() { this.leave(); }
  end(reason, tell = true) {
    if (this.state === 'closed') return;
    const was = this.state;
    this.log('room.end', { reason: reason || 'left', was, hosting: this.isHost, via: this.via(0), heard: !!this.lastHeard, got: [...this.types] }, reason ? { level: 'warning' } : {});
    this.lastWords = this.unsent();
    this.state = 'closed'; this.open = false; this.inside = false; this.reason = reason;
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

// k.online for one game. cloud: vault-cloud's api
export function createOnline({ cloud, game } = {}) {
  const online = {
    cloud, game, room: null,
    get available() { return !!cloud?.url; },
    player: () => cloud.player(),
    create({ name, persistent = false, max = 4, id, openWithoutOwner } = {}) {
      return cloud.createWorld({ game, name: String(name || 'Game').slice(0, 40), persistent, max_members: max,
        ...(id ? { id } : {}), ...(openWithoutOwner != null ? { open_without_owner: !!openWithoutOwner } : {}) });
    },
    join: (code) => cloud.joinInvite(codeOf(code)),
    world: (id) => cloud.world(id),
    invite: (id) => cloud.invite(id),
    setOpen: (id, on) => cloud.setOpen(id, on),
    enter(id, opts = {}) {
      if (online.room && online.room.id === id && online.room.state !== 'closed' && !online.room.leaving) return online.room;
      online.room?.leave();
      online.room = new Room(online, id, opts);
      online.changed?.();
      return online.room;
    },
    Smooth,
  };
  return online;
}
