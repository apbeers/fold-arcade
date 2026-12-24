// Playing Cragmoor together: one phone hosts its world, up to three more join it online (k.online: a
// shared world on the server, entered from any phone of its members; if its host drops or leaves, another
// player's phone takes the world over from its own copy, and the others send again what they did in the
// last seconds). While together, the host runs the world:
// guests send it what they dig and build, and see its creatures, time of day and chests.
// Each player keeps their own bag, health and hunger.
//
// Every phone keeps a copy of a shared world (same world id everywhere) and can play it
// alone. Each copy notes what changed since the copies last met (World.changes, chests in
// S.chestChanged). Meeting again: the guest sends its changes, the host applies those it
// didn't also change (the host's copy wins where both did), then sends the guest every
// changed chunk so its copy matches. Whoever hosts is whose copy wins.
//
// Online, a world is online once its owner puts it there (S.online: the server's id for it); the host's copy
// wins in the cloud too. host (from the kit): the host changed (promote: the creatures, time and chests
// go on from this phone's copy, or the leaving host's snapshot) · again: a guest still waiting for its welcome.
//
// Messages (type: data):
//   guest -> host  merge: { changes, chests } · want: chunk key · set: [x, y, z, id, meta, ...] ·
//                  hit: { id, dmg, x, z } · me: their state · drops: { x, y, z, items: [id, n, dmg, its id on
//                  the ground], back, v }
//                  (they fell, on a phone from before 2026-12-24, when dying dropped it all; back: it didn't fit in their bag, or they threw it, v: that hard)
//   host -> guest  welcome: { worldId, name, seed, halls (it has sunken halls), wf (world format), at } · merged: time, chests, mode, … ·
//                  sync: { k, d } (a changed chunk) · syncdone: { keys } · b: changes ·
//                  chunk: { k, d } · mobs: creatures, spit, time · hurt · give · mode (the world's own setting) · morning
//   everyone       here: { on, s } (“I'm here”, for that many seconds; signals.js draws it) · p: where you are · chest: { k, slots }

import { MOBS, damageMob, feed, alertPets, spawnMob } from './mobs.js';
import { F } from './formats.js';
import { B, ITEMS, BLOCKS, COLORS } from './defs.js';
import { shear } from './wool.js';
import { wireWeather, weatherFromWire, readWeather } from './weather.js';

const SEND_EVERY = 0.1;       // positions and creatures, 10 a second
const ME_EVERY = 5;           // a guest's state to the host, for keeping
const SEEN_EVERY = 30;        // how often the debug log notes which players this phone draws
const HERE_SECS = 60;          // “I'm here” lasts this long, unless tapped off
const HERE_FOUND = 4;          // blocks: this close, you've found them
const HERE_GAP = 1;            // seconds between two taps that count (and that make a sound)
const QUIET_LIMIT = 15;       // a guest that has heard nothing this long says so
const r2 = (v) => Math.round(v * 100) / 100;

// G: what the game lends us (see G in game.js).
export function createTogether(G) {
  const said = () => G.k.together;       // what went wrong, in the kit's words
  const alone = (e, S) => `${said().why(e, 'world')}${S?.phase === 'title' ? '' : ' You’re playing alone.'}`;    // …when it leaves you in your own world
  const T = {
    s: null, role: null,                    // 'host' | 'guest' | null
    players: new Map(),                     // id -> the figure we draw (and the host's creatures chase)
    smooth: null, mobSmooth: null, mobs: new Map(),
    sets: [], want: new Map(),
    t: 0, meT: 0, staleT: 0, modeKey: '', chestT: 0, lastChest: null, welcomed: false,
    streams: new Map(),                     // host: guest id -> the changed chunks still to send them
    welcome: null, copy: null, own: null, stay: false, // (stay: back in a world we were playing, only fetching what we missed)
    here: new Map(), hereLeft: 0, hereWait: 0,          // who says “I'm here”: id -> seconds left; and ourselves
    ground: new Set(),                      // every thing on the ground this phone has heard of, so one told twice isn't there twice
    lastShared: null,                       // the last chest we changed, for a new host that may not have heard
    waitT: 0,                               // a guest: waiting for the welcome
    welcomeLimit: 25,                       // seconds before giving up on it (tests shorten it)
    get host() { return T.role === 'host'; },
    get guest() { return T.role === 'guest'; },
    // In a shared world, and its room is open.
    get active() { return !!T.role && !!T.s?.open; },
    online: null,                           // the server's id of the world, while playing it online
    toldAlone: false, toldQuiet: false, quietT: 0, seenT: SEEN_EVERY - 5,
    names: new Map(), slots: new Map(),     // online: a player's name, and which look they get
    info: null,                             // online: the world as the server has it (owner, open without owner)
  };
  const pid = () => {
    // this device's own (two devices of one player are two players here)
    let id = (G.k.deviceStore || G.k.store).get('playerId', null);
    if (!id) { id = Math.random().toString(36).slice(2, 10); (G.k.deviceStore || G.k.store).set('playerId', id); }
    return id;
  };
  const name = (id) => T.names.get(id) || 'A friend';
  // News about being online or not: a notice that stays long enough to be read.
  let warned = null;
  const warn = (text) => { warned = G.k.notice?.(text, { tone: 'warn', ms: 9000, id: 'cm:online' }); };
  // Someone else's world, and who it belongs to
  const theirs = () => !!T.info && !T.info.owned;
  const ownerName = () => T.info?.owner?.name || 'The owner';
  // ---------------------------------------------------------------- “I'm here”
  T.nameOf = name;
  // a player's own colour (their profile's), as the chat shows it; null: ours
  T.colorOf = (id) => { const c = T.s?.here?.find((e) => e.device === (id ?? T.s.me))?.color; return /^#[0-9a-f]{3,8}$/i.test(c || '') ? c : '#ffd45a'; };
  T.hereFrom = (id) => T.here.has(id);
  Object.defineProperties(T, { hereOn: { get: () => T.hereLeft > 0 }, hereAny: { get: () => T.here.size > 0 } });
  T.signal = (on = !T.hereOn) => {
    if (!T.active || on === T.hereOn || (on && T.hereWait > 0)) return;
    T.hereLeft = on ? HERE_SECS : 0; T.hereWait = HERE_GAP;
    T.s.send('here', on ? { on: 1, s: HERE_SECS } : { on: 0 }, undefined, { resend: true });
    if (on) G.hereSound(true);
    G.toast(on ? 'The others see where you are for a minute' : 'Turned off', '#ffe28a');
  };
  const hereTick = (dt, others) => {
    T.hereWait = Math.max(0, T.hereWait - dt);
    if (T.hereLeft && ((T.hereLeft -= dt) <= 0 || !T.players.size)) T.hereLeft = 0;
    for (const [id, left] of T.here) {
      const o = others.find((f) => f.id === id), P = G.S.player;
      if (left - dt <= 0 || !T.players.has(id)) { T.here.delete(id); continue; }
      T.here.set(id, left - dt);
      if (o && o.y > -50 && Math.hypot(o.x - P.x, o.y - P.y, o.z - P.z) < HERE_FOUND) { T.here.delete(id); G.toast(`You found ${name(id)}`, '#c8f0a0'); }
    }
  };
  const slotOf = (id) => {
    if (!T.slots.has(id)) T.slots.set(id, (T.slots.size + 1) % 4);
    return T.slots.get(id);
  };

  // ---------------------------------------------------------------- starting and stopping
  // A game left over from before (a join that never finished): on the main menu,
  // or when its room has closed, it's over. Returns false if a live game is on.
  T.clearStale = () => {
    if (!T.s) return true;
    if (G.S?.phase === 'title' || !T.active) { T.end(); return true; }
    return false;
  };

  // Leave (guest) or end the game for everyone (host).
  // Either way you stay in the world: it's yours to play alone now.
  T.end = (why) => {
    if (!T.s) { T.role = null; T.welcomed = false; return; }
    const wasHost = T.host;
    // thrown down while nobody was listening: on the ground of our own copy, not lost
    const unheard = T.guest && T.welcomed ? T.s.unsent?.() || [] : [];
    if (T.guest && T.s.open) T.s.send('me', G.playerState(), 0);
    T.s.close();                    // a host hands the world over to someone still here first
    T.s = null; T.role = null; T.welcomed = false; T.welcome = null; T.copy = null; T.stay = false; T.lastShared = null; T.online = null; T.info = null;
    T.names.clear(); T.slots.clear();
    T.toldAlone = T.toldQuiet = false; T.quietT = 0; T.seenT = SEEN_EVERY - 5;
    T.players.clear(); T.mobs.clear(); T.sets = []; T.streams.clear();
    const want = [...T.want.values()];
    T.want.clear();
    G.S.others = []; G.S.joining = null;
    for (const m of unheard) if (m.type === 'drops') onGround(m.data, 'me');
    T.ground.clear(); T.here.clear(); T.hereLeft = T.hereWait = 0;
    const w = G.world;
    if (w) {
      w.onSet = null; w.extra = []; w.remote = null;
      w.track = !!G.S.shared;
      // everyone who was here has what the host has: start counting changes afresh
      if (wasHost) { w.clearChanges(); G.S.chestChanged = {}; }
      w.flush();                      // this phone's copy, as it stands now, saved
    }
    for (const r of want) r(null);
    if (why) G.toast(why);
  };

  // Hook a (new) world up to the session.
  T.attach = (world) => {
    if (!world) return;
    world.extra = [];
    world.track = !!G.S.shared && !T.guest;        // a guest's edits go live to the host instead
    world.onSet = T.host ? (x, y, z, id, meta) => { T.sets.push(x, y, z, id, meta); }
      : T.guest ? (x, y, z, id, meta, primary, remote) => { if (primary && !remote) T.sets.push(x, y, z, id, meta); }
      : null;
    world.remote = T.guest ? (cx, cz) => new Promise((res) => { const key = `${cx},${cz}`; T.want.set(key, res); T.s.send('want', key, 0); }) : null;
  };

  // ---------------------------------------------------------------- every frame
  T.update = (dt) => {
    if (!T.s) return;
    const S = G.S, s = T.s;
    const got = s.poll();
    for (const m of got) { if (T.s !== s) break; T.got(m); }   // (a message may end this session: the rest of its batch is moot)
    if (!T.s) return;                                  // ended while reading
    if (s.state === 'entering') return;               // (open once it's in)
    if (!s.open) {
      const why = s.reason === 'owner_away' ? (T.role ? 'The owner left: you’re on your own copy now' : alone({ code: s.reason }, G.S))
        : T.role ? 'Lost the connection: you’re playing alone now, on your own copy' : alone({ code: s.reason || 'offline' }, G.S);
      T.end(); warn(why); return;
    }
    if (!T.role) return;                               // waiting to hear who hosts
    if (T.guest) {
      if (!T.welcomed && (T.waitT += dt) > T.welcomeLimit) { T.end('The other phone didn’t answer: try joining again'); return; }
    }
    if (T.guest && !T.welcomed) return;

    // hosting someone else's world with nobody in it: it must not look like playing together
    if (T.host && theirs()) {
      if (s.count > 1) T.toldAlone = false;
      else if (!T.toldAlone) { T.toldAlone = true; warn(`${ownerName()} isn’t here: you’re playing ${S.name} on your own`); }
    }
    // a guest nobody answers (the host gone, and this phone can't take over)
    T.quietT = T.guest && s.silent ? T.quietT + dt : 0;
    if (!T.quietT) T.toldQuiet = false;
    else if (T.quietT > QUIET_LIMIT && !T.toldQuiet) { T.toldQuiet = true; warn(said().words.cantReach); }

    // host: bring each new guest's copy up to date, a few chunks at a time
    for (const [id, st] of T.streams) {
      while (st.busy < 4 && st.i < st.keys.length && s.buffered(id) < 256 * 1024) {
        const key = st.keys[st.i++];
        st.busy++;
        G.world.chunkData(key).then((d) => { st.busy--; T.s?.send('sync', { k: key, d }, id); });
      }
      if (st.i >= st.keys.length && !st.busy) { s.send('syncdone', { keys: st.keys }, id); T.streams.delete(id); }
    }
    // guest: chunks the host changed while we didn't have them loaded
    if (T.guest && G.world?.stale.size && (T.staleT -= dt) <= 0) {
      T.staleT = 1;
      for (const key of [...G.world.stale].slice(0, 8)) {
        G.world.stale.delete(key);
        if (!G.world.chunks.get(key)?.blocks && !T.want.has(key)) s.send('want', key, 0);
      }
    }

    // changes we made (host: everything that changed)
    // (online, a guest's go again to a new host if this one drops; a new host's to whoever is still linking up)
    if (T.sets.length) { s.send(T.host ? 'b' : 'set', T.sets, T.host ? undefined : 0, { resend: true }); T.sets = []; }

    T.t += dt;
    if (T.t >= SEND_EVERY) {
      T.t = 0;
      const P = S.player;
      const held = P.inv[P.hand];
      s.send('p', { x: r2(P.x), y: r2(P.y), z: r2(P.z), yaw: r2(P.yaw), vx: r2(P.vx), vz: r2(P.vz), dead: S.phase === 'dead' ? 1 : 0, h: held ? held.id : -1, m: S.creative ? 'creative' : S.peaceful ? 'peaceful' : 'survival' }, undefined, { live: true });
      if (T.host) {
        s.send('mobs', {
          m: S.mobs.map(wireMob),
          sp: S.spits.map((p) => [p.id, r2(p.x), r2(p.y), r2(p.z)]),
          lo: S.loose.map(wireLoose),
          eg: S.eggs.map((e) => [e.id, r2(e.x), r2(e.y), r2(e.z)]),
          t: S.time, d: S.day, we: S.weather ? wireWeather(S.weather) : null,
        }, undefined, { live: true });
        const key = `${S.creative}${S.worldPeaceful}${S.timeLock}`;
        if (key !== T.modeKey) { T.modeKey = key; s.send('mode', modeOf(S)); }
      }
    }
    if (T.guest) { T.meT += dt; if (T.meT > ME_EVERY) { T.meT = 0; s.send('me', G.playerState(), 0); } }

    // a chest you have open: share what changes in it (and once more when you close it)
    const chest = S.ui?.chest;
    if (chest?.key) {
      T.lastChest = chest;
      T.chestT -= dt;
      if (T.chestT <= 0) { T.chestT = 0.25; T.shareChest(chest); }
    } else if (T.lastChest) { T.shareChest(T.lastChest); T.lastChest = null; }

    // the other players, a moment behind so they move smoothly
    const others = [];
    for (const [id, f] of T.players) {
      const v = T.smooth.sample(id);
      if (!v) continue;
      // (a player looks along (-sin, -cos) of their yaw, a creature's figure faces (+sin, +cos): half a turn, made
      // here and not where it's sent, so phones on different versions agree)
      Object.assign(f, { x: v.x, y: v.y, z: v.z, yaw: v.yaw + Math.PI, vx: v.vx, vz: v.vz, dead: !!v.dead, held: v.h });
      f.walk += Math.hypot(f.vx, f.vz) * dt * 3;
      if (!f.dead) others.push(f);
    }
    S.others = others;
    hereTick(dt, others);
    if (T.host && G.world) G.world.extra = others;
    // for the debug log: how many others are in the room, how many this phone draws and how far off
    if ((T.seenT += dt) >= SEEN_EVERY) {
      T.seenT = 0;
      const P = S.player, drawn = others.filter((f) => f.y > -50);     // (one not heard from yet is out of sight below)
      s.log?.('room.seen', { role: T.role, others: s.count - 1, drawing: drawn.length, away: drawn.map((f) => Math.round(Math.hypot(f.x - P.x, f.y - P.y, f.z - P.z))) });
    }

    // a guest's creatures, as the host last saw them
    if (T.guest) {
      for (const [id, m] of T.mobs) {
        const v = T.mobSmooth.sample(id);
        if (v) { const hurt = m.hurtT; Object.assign(m, v); m.hurtT = Math.max(hurt - dt, v.hurt ? 0.2 : 0); m.walk += Math.hypot(m.vx, m.vz) * dt * 3; }
      }
      S.mobs = [...T.mobs.values()];
    }
  };

  // ---------------------------------------------------------------- what comes in
  T.got = ({ type, data: d, from, rejoin }) => {
    const S = G.S, s = T.s;
    if (type === 'host') { hostChanged(d); return; }
    if (type === 'here') {
      if (!d?.on) { T.here.delete(from); return; }
      const again = T.here.has(from);
      T.here.set(from, Math.min(HERE_SECS, Math.max(1, +d.s || HERE_SECS)));
      if (!again) { G.hereSound(); G.toast(`${name(from)}: I’m here!`, '#ffe28a'); }
      return;
    }
    if (type === 'join') {
      if (T.hereOn) s.send('here', { on: 1, s: Math.ceil(T.hereLeft) }, from);      // (they come in with the minute under way)
      if (d?.name) T.names.set(from, String(d.name).slice(0, 20));
      if (!T.host) { T.addPlayer(from); return; }
      // back after the host changed: they have the world already
      if (rejoin) { T.addPlayer(from); return; }
      // a new guest: which world this is (they answer with their copy's changes, if any)
      T.addPlayer(from);
      const P = S.player;
      welcome(from);
      T.players.get(from).pid = d?.pid;
      return;
    }
    if (type === 'leave') {
      // what we gave them that never reached them lies where they stood
      const f = T.players.get(from), at = f && f.y > -50 ? f : S.player;
      if (T.host) for (const m of d?.unsent || []) if (m.type === 'give') onGround({ x: at.x, y: at.y, z: at.z, items: m.data.map(([id, n, dmg]) => [id, n, dmg]), back: 1, keep: 1 });
      T.players.delete(from); T.smooth.remove(from);
      return;
    }
    if (type === 'end') return;              // handled in update (s.open goes false)
    if (type === 'p') {
      if (!T.players.has(from)) T.addPlayer(from);
      // everyone's own mode comes with where they are: the host's creatures go by it (mobs.js playerMode)
      if (d.m === 'survival' || d.m === 'peaceful' || d.m === 'creative') T.players.get(from).mode = d.m;
      T.smooth.push(from, d);
      return;
    }
    if (type === 'chest') {
      const open = S.ui?.chest?.key === d.k ? S.ui.chest : null;
      if (open) { open.slots.splice(0, open.slots.length, ...d.slots); open.base = JSON.stringify(open.slots); }
      else S.chests[d.k] = d.slots;
      G.markChest(d.k);
      return;
    }

    if (T.host) {
      if (type === 'merge') {
        // their copy's changes in (ours win where both changed), then our world out to them
        G.applyMerge(d).then((n) => {
          if (!T.s) return;
          const pidOf = T.players.get(from)?.pid;
          T.s.send('merged', { time: S.time, day: S.day, spawn: S.spawn, chests: S.chests, growers: S.growers, mode: modeOf(S), you: (S.guests || {})[pidOf] || null, n }, from);
          T.streams.set(from, { keys: G.world.editedKeys(), i: 0, busy: 0 });
          if (n.blocks || n.chests) G.toast(`${name(from)}’s changes are in: ${n.blocks} blocks${n.chests ? `, ${n.chests} chests` : ''}`, '#c8f0a0');
        });
      } else if (type === 'again') {
        if (T.players.has(from)) welcome(from);
      } else if (type === 'want') {
        G.world.chunkData(d).then((data) => T.s?.send('chunk', { k: d, d: data }, from));
      } else if (type === 'set') {
        for (let i = 0; i < d.length; i += 5) {
          const [x, y, z, id, meta] = d.slice(i, i + 5);
          const key = `${x},${y},${z}`;
          const was = G.world.get(x, y, z);
          G.quietDrops = true;
          try { G.world.set(x, y, z, id, meta, { remote: true }); } finally { G.quietDrops = false; }
          if (id === 0 && (was === B.ashlog || was === B.pinelog)) G.logGone(x, y, z);
          if (id === B.ashsapling || id === B.pinesapling) S.growers[key] ??= 120 + Math.random() * 240;
          if (id === B.bush) S.growers[key] ??= 60 + Math.random() * 120;
          if (BLOCKS[id]?.crop?.next != null && S.growers[key] == null) G.plantGrower(x, y, z);
          chestAt(key, id);
          if (from === s.me) T.sets.push(x, y, z, id, meta);   // ours, sent to the last host: the others need it from us now
        }
      } else if (type === 'hit') {
        const m = S.mobs.find((x) => x.id === d.id);
        if (m) { m.lastHit = from; const who = T.players.get(from); damageMob(S, m, d.dmg, who && !who.dead ? who : { x: d.x, z: d.z }, G.mobHooks()); alertPets(S, m); }
      } else if (type === 'feed') {
        const m = S.mobs.find((x) => x.id === d.id);
        if (m && feed(m, d.item)) G.hearts(m);
      } else if (type === 'saddle') {
        const m = S.mobs.find((x) => x.id === d.id);
        if (m?.tame && MOBS[m.type].rideable) m.saddled = true;
      } else if (type === 'sheep') {
        const m = S.mobs.find((x) => x.id === d.id);
        if (m && d.op === 'shear') shear(m);
        else if (m && d.op === 'dye' && COLORS[d.color]) { m.color = d.color; m.kept = true; }
      } else if (type === 'boat') {
        if ([d.x, d.y, d.z].every(Number.isFinite)) { const b = spawnMob('boat', d.x, d.y, d.z, { kept: true }); b.yaw = d.yaw || 0; S.mobs.push(b); }
      } else if (type === 'drops') {
        onGround(d, from === s.me ? 'me' : from);      // had no room, or threw it down (an older phone: they fell) (ours: sent to the last host)
      } else if (type === 'throw') {
        if ([d.x, d.y, d.z, d.vx, d.vy, d.vz].every(Number.isFinite)) S.eggs.push({ id: Math.random(), x: d.x, y: d.y, z: d.z, vx: d.vx, vy: d.vy, vz: d.vz, life: 4 });
      } else if (type === 'me') {
        const pidOf = T.players.get(from)?.pid;
        if (pidOf) (S.guests ||= {})[pidOf] = d;
      }
      return;
    }

    // guest
    if (type === 'welcome') {
      // tell the host what our copy of this world changed since we last met (if we have one)
      // this phone's copy is the one it already has of this world, or a new one under the server's id
      if (T.welcome) return;                    // (asked twice: the first is under way)
      d = { ...d, worldId: localId(d) };
      T.welcome = d;
      // the same world format on both phones, or chunks from one would be stored in the other's old shape
      if ((d.wf ?? 1) !== F.world) { T.end((d.wf ?? 1) > F.world ? 'The host has a newer Cragmoor: update this phone to play together' : 'The host needs the Cragmoor update to play together'); return; }
      G.copyOf(d.worldId).then(async (copy) => {
        T.own = copy ? null : await G.ownRecord(d.worldId).catch(() => null);      // (played on another device of ours)
        if (T.welcome !== d) return;               // (left meanwhile)
        const kept = copy?.kept || T.own?.kept;
        if (kept) { T.end(kept); return; }   // our copy can't be opened yet: it isn't touched
        T.copy = copy;
        T.s?.send('merge', { changes: copy?.changes || [], chests: copy?.chests || {} }, 0);
      });
    } else if (type === 'merged') {
      const stay = T.stay;
      T.welcomed = true; T.stay = false;
      G.enterShared(T.welcome, d, T.copy, name(from), T.own, { stay });
      G.S.online = T.online; G.listWorld();
      T.attach(G.world);
      T.modeKey = '';
      const n = d.n || {};
      if (!stay) G.toast(T.copy ? `Back together in ${T.welcome.name}${n.blocks ? `: ${n.blocks} of your changes merged` : ''}${n.conflicts ? `, ${n.conflicts} kept as the host had them` : ''}`
        : `You’re in ${T.welcome.name}: it’s saved on this phone too`, '#c8f0a0');
    } else if (!T.welcomed) {
      // nothing else makes sense before the welcome
    } else if (type === 'b') {
      G.world?.applyRemote(d);
      for (let i = 0; i < d.length; i += 5) chestAt(`${d[i]},${d[i + 1]},${d[i + 2]}`, d[i + 3]);
    } else if (type === 'chunk') {
      const r = T.want.get(d.k);
      if (r) { T.want.delete(d.k); r(d.d); } else G.world?.storeChunk(d.k, d.d);
    } else if (type === 'sync') {
      G.world?.storeChunk(d.k, d.d);
    } else if (type === 'syncdone') {
      // anything our copy changed that the host's doesn't have changed: back to how it was made
      const theirs = new Set(d.keys);
      for (const key of G.world?.editedKeys() || []) if (!theirs.has(key) && !G.world.chunks.get(key)?.blocks) G.world.forget(key);
      G.world?.flush();
    } else if (type === 'mobs') {
      const live = new Set();
      for (const [id, mt, x, y, z, yaw, vx, vz, hurt, baby, kept, fl, color] of d.m) {
        live.add(id);
        const t = MOBS[mt];
        if (!t) continue;
        if (!T.mobs.has(id)) T.mobs.set(id, { id, type: mt, x, y, z, yaw, vx, vz, w: t.w, h: t.h, hp: t.hp, walk: 0, hurtT: 0, fleeT: 0, love: 0, breedT: 0, layT: 0 });
        // babies are half size; kept animals go into this phone's copy of the world too
        const m = T.mobs.get(id), k = baby ? 0.5 : 1;
        Object.assign(m, { baby: baby || 0, kept: !!kept, w: t.w * k, h: t.h * k, tame: !!(fl & 1), saddled: !!(fl & 2), angry: fl & 4 ? 1 : 0, shorn: !!(fl & 8), love: fl & 16 ? 1 : 0, kissT: fl & 32 ? 1 : 0, color: color || 0 });
        T.mobSmooth.push(id, { x, y, z, yaw, vx, vz, hurt });
      }
      for (const id of T.mobs.keys()) if (!live.has(id)) { T.mobs.delete(id); T.mobSmooth.remove(id); }
      S.spits = d.sp.map(([id, x, y, z]) => ({ id, x, y, z }));
      hearGround(d.lo || []);
      S.eggs = (d.eg || []).map(([id, x, y, z]) => ({ id, x, y, z, vx: 0, vy: 0, vz: 0, life: 1 }));
      if (Math.abs(S.time - d.t) > 0.002) S.time = d.t;
      S.day = d.d;
      if (Array.isArray(d.we)) S.weather = weatherFromWire(d.we);
    } else if (type === 'hurt') {
      G.hurtPlayer(d.dmg, { x: d.x, z: d.z }, { gentle: !!d.g });
    } else if (type === 'give') {
      for (const [id, n, dmg, keep] of d) if (ITEMS[id]) { const fit = G.stow(id, n, dmg, { keep: !!keep }); if (fit) G.toast(`+${fit} ${ITEMS[id].name}`, '#c8f0a0'); }
    } else if (type === 'killed') {
      S.stats.kills++;
    } else if (type === 'mode') {
      G.applyMode(d);
    } else if (type === 'morning') {
      G.toast('Good morning');
    }
  };

  // chest.base: what it held when we last sent or got it (set when it's opened)
  T.shareChest = (chest) => {
    const json = JSON.stringify(chest.slots);
    if (json !== chest.base) { chest.base = json; T.lastShared = { k: chest.key, slots: chest.slots, at: Date.now() }; T.s?.send('chest', { k: chest.key, slots: chest.slots }); }
  };

  T.addPlayer = (id) => {
    if (T.players.has(id) || id === T.s.me) return;
    T.players.set(id, { id, fid: 'p' + id, type: 'friend' + slotOf(id), x: 0, y: -100, z: 0, yaw: 0, vx: 0, vz: 0, w: 0.3, h: 1.8, walk: 0, hurtT: 0, dead: false });
  };

  // The figures to draw (render keys them by id, so theirs are 'p1', 'p2', …).
  T.figures = () => (T.active ? (G.S.others || []).map((f) => ({ ...f, id: f.fid })) : []);

  // ---------------------------------------------------------------- the host's side of things
  // A creature of the host's hurts a guest.
  T.hurtGuest = (who, dmg, from, o = {}) => T.s?.send('hurt', { dmg, x: r2(from.x), z: r2(from.z), g: o.gentle ? 1 : 0 }, who.id);
  // What a guest picks up or wins, into their bag; and a creature they beat, counted.
  T.giveTo = (id, items) => { if (items.length) T.s?.send('give', items, id, { resend: true }); };
  T.killed = (id) => T.s?.send('killed', 1, id);
  T.morning = () => T.s?.send('morning', 1);
  // Where to try spawning creatures next: around you, or now and then around a guest.
  T.spawnAround = () => {
    const o = G.S.others || [];
    if (!T.host || !o.length) return G.S.player;
    const i = Math.floor(Math.random() * (o.length + 1));
    return i === o.length ? G.S.player : o[i];
  };

  // ---------------------------------------------------------------- the Together tab
  T.rows = () => {
    const S = G.S, on = G.k.online?.available;
    if (!T.s) {
      const rows = [];
      if (on && S.online) rows.push({ label: 'Not online: you’re playing alone', value: '' });
      if (on && S.online) rows.push({ label: 'Play this world online', value: 'Go', action: true, change: () => { G.closeMenu(); T.goOnline(); } });
      else if (on) rows.push({ label: 'Invite friends to this world', value: 'Share', action: true, change: () => { G.closeMenu(); T.share(); } });
      if (on) rows.push({ label: 'Join a friend', value: 'Scan', action: true, change: () => { G.closeMenu(); G.k.scan(); } });
      return rows;
    }
    const rows = [{ label: T.host ? `Hosting ${S.name}` : T.welcomed ? `In ${S.name}` : !T.role ? 'Going online…' : 'Joining…', value: `${T.s.count} playing` }];
    rows.push({ label: `You (${T.s.info?.name || 'you'})`, value: S.creative ? 'Creative' : S.peaceful ? 'Peaceful' : 'Survival' });
    if (T.host && theirs() && T.s.count <= 1) rows.push({ label: `${ownerName()} isn’t here`, value: '' });
    for (const id of T.players.keys()) {
      const f = T.players.get(id), P = S.player;
      rows.push({ label: name(id) + (id === T.s.hostId ? ' (hosting)' : ''), value: (f.y > -50 ? `${Math.round(Math.hypot(f.x - P.x, f.z - P.z))} m away` : '…') + (f.mode ? ` · ${f.mode[0].toUpperCase()}${f.mode.slice(1)}` : '') });
    }
    if (T.players.size) rows.push({ label: '“I’m here”: show them the way to you', value: T.hereOn ? 'On' : 'Off', change: () => T.signal() });
    rows.push({ label: 'Invite friends', value: 'Share', action: true, change: () => { G.closeMenu(); T.share(); } });
    if (T.info?.owned) rows.push({ label: 'Friends can play without me', value: T.info.open_without_owner ? 'On' : 'Off', action: true, change: () => T.setOpen(!T.info.open_without_owner) });
    rows.push({ label: 'Leave', value: '✕', action: true, change: () => { G.closeMenu(); T.end('On your own copy now'); } });
    return rows;
  };
  T.help = () => (T.s ? [
    'Online: your friends can come and go. If the host leaves,',
    'another phone carries on from its own copy.',
    'Everyone keeps a copy; where copies differ, the host’s wins.',
  ] : [
    'Playing together needs the internet.',
    'Friends scan your code, type its words, or join you from their friends list.',
    'Each phone keeps a copy of the world to play alone.',
  ]);

  // ---------------------------------------------------------------- online (k.online)
  const online = () => G.k.online;
  const welcome = (to) => {
    const S = G.S, P = S.player;
    T.s.send('welcome', { worldId: S.worldId, name: S.name, seed: S.seed, halls: !!S.halls, wf: F.world, at: [r2(P.x + 1.5), r2(P.y), r2(P.z + 1.5)], id: to }, to);
  };
  // A guest's own copy of an online world: the one it has under the host's id or with this online id.
  const localId = (w) => {
    const list = G.worlds();
    if (list.some((x) => x.id === w.worldId)) return w.worldId;
    return list.find((x) => x.online === T.online)?.id || T.online;
  };
  const newRoom = (id) => {
    T.smooth = new (online().Smooth)({ delay: 150, angles: ['yaw'] });
    T.mobSmooth = new (online().Smooth)({ delay: 150, angles: ['yaw'] });
    return online().enter(id, { max: 4, info: { pid: pid() }, handOver: () => T.snapshot() });
  };

  // Play the world you're in online: the first time, it's put online (you own it); then enter it.
  T.goOnline = async (uuid = null) => {
    const S = G.S;
    if (uuid && !S.online) S.online = uuid;
    if (!said().reach) { G.toast(said().words.offline); return false; }
    if (!T.clearStale()) { G.toast('Leave this game first'); return false; }
    try {
      if (!S.online) {
        const w = await online().create({ id: G.k.worlds.uuid(S.worldId), name: S.name, persistent: true, max: 4 });
        S.online = w.id; S.shared = true; G.listWorld();
      }
      return await T.enterOnline(S.online);
    } catch (e) { warn(alone(e, G.S)); return false; }
  };
  // A friend's code: you're a member, then in. (The kit's scanner opens the world by itself: k.launch.world)
  T.joinCode = async (code) => {
    if (!said().reach) { G.toast(said().words.offline); return false; }
    if (!T.clearStale()) { G.toast('Leave this game first'); return false; }
    try {
      const w = await online().join(code);
      if (w.game && w.game !== 'cragmoor') { G.toast('That code is for another game', '#ff9a8a'); return false; }
      return await T.enterOnline(w.id);
    } catch (e) { G.toast(said().why(e, 'world'), '#ff9a8a'); return false; }
  };
  // From the menu it's a wait like any other (k.going: said on screen, with a Cancel) until you're in, or this
  // phone's own copy opens because nobody is there; in a world you play on meanwhile. Resolves once in the room.
  T.enterOnline = (id, name) => {
    if (G.S?.phase !== 'title') return enter(id);
    return new Promise((res) => {
      let room = null;
      G.k.going.to({
        title: `Joining ${name || 'your friend’s world'}`, what: 'join', words: 'Connecting…', secs: T.welcomeLimit + 1,
        stopped: () => { if (room && T.s === room) T.end(); res(null); },      // (null: not wanted any more)
        failed: (e) => alone(e, G.S),
        run: async (g) => {
          const going = enter(id);
          room = T.s;
          const ok = await going;
          res(ok);
          while (ok && g.on && T.s === room && !T.welcomed && !T.host) {
            if (T.role && g.words === 'Connecting…') g.say('Waiting for the other phone…');
            await new Promise((r) => setTimeout(r, 100));
          }
          return ok;
        },
      });
    });
  };
  const enter = async (id) => {
    warned?.close?.();                     // (what an earlier try said no longer holds)
    const room = newRoom(id);
    T.s = room; T.online = id; T.role = null; T.welcomed = false; T.waitT = 0; T.welcome = null;
    T.info = null; T.toldAlone = false;
    G.toast('Going online…');
    try { await room.ready; } catch (e) {
      if (T.s === room) { T.end(); warn(alone(e, G.S)); }
      return false;
    }
    online().world(id).then((w) => { if (T.online === id) T.info = { ...w, owned: w.role === 'owner' }; }).catch(() => {});
    return true;
  };
  // The world's invite (the kit's: k.share), and the world online so a friend can come in now
  T.share = () => G.k.share?.({ world: { id: G.S.worldId, name: G.S.name } });
  T.setOpen = async (on) => {
    try { const w = await online().setOpen(T.online, on); T.info = { ...T.info, ...w }; G.toast(on ? 'Friends can play while you’re away' : 'Only while you’re here'); }
    catch (e) { G.toast(said().why(e, 'world'), '#ff9a8a'); }
  };

  // What a leaving host hands the next one: its creatures, time, weather, crops and chests.
  T.snapshot = () => {
    const S = G.S;
    return { m: S.mobs.map(wireMob), lo: S.loose.map(wireLoose), t: S.time, d: S.day, we: S.weather || null, growers: S.growers, chests: S.chests, guests: S.guests || {}, spawn: S.spawn };
  };

  // A room we left, once it's gone (entering the world again before then would race its goodbye)
  const closed = (r) => new Promise((res) => {
    const t0 = Date.now(), t = setInterval(() => { if (!r || r.state === 'closed' || Date.now() - t0 > 5000) { clearInterval(t); res(); } }, 50);
  });
  // The kit says who hosts now.
  // A block somewhere changed: a chest that's gone takes its contents with it, a new one is empty.
  const chestAt = (key, id) => {
    const c = G.S.chests;
    if (id !== B.chest) { if (c[key]) { delete c[key]; G.markChest(key); } } else c[key] ??= new Array(27).fill(null);
  };
  // We missed things (a long time without a connection): the host's world again, as if joining, with what we
  // changed meanwhile merged in, but as we are and where we are.
  const catchUp = () => {
    T.role = 'guest'; T.stay ||= T.welcomed; T.welcomed = false; T.welcome = null; T.waitT = 0;
    for (const r of T.want.values()) r(null);
    T.want.clear(); T.mobs.clear(); T.mobSmooth.clear(); T.streams.clear();
    T.s.send('again', 1, 0, { resend: true });
  };
  // What lies on the ground, as the host tells it.
  const hearGround = (lo) => {
    G.S.loose = lo.map(looseFrom).filter(Boolean);
    if (T.ground.size > 4000) T.ground.clear();
    for (const l of G.S.loose) T.ground.add(l.id);
  };
  // Things someone let go of, onto the ground of the world we keep (once each: a new host is told again).
  function onGround(d, from) {
    if (![d.x, d.y, d.z].every(Number.isFinite) || !Array.isArray(d.items)) return;
    for (const [id, n, dmg, lid] of d.items) {
      if (!ITEMS[id] || !(n > 0) || (lid && (T.ground.has(lid) || G.S.loose.some((l) => l.id === lid)))) continue;
      const l = G.dropLoose(id, d.x, d.y, d.z, n, { dmg: dmg || 0, keep: !d.back || !!d.keep, spread: d.back ? 0 : 2.2 });
      if (lid) { l.id = lid; T.ground.add(lid); }
      if (d.back) l.wait = 2;
      if (d.back && Array.isArray(d.v) && d.v.length === 3 && d.v.every((v) => Math.abs(v) < 20)) G.tossLoose(l, d.v, from);
    }
  }
  function hostChanged({ me, snapshot, missed }) {
    const S = G.S, world = G.world;
    // The host was gone before letting us in (a closed app keeps its place for some seconds): as if just in, with
    // nobody there, from our own copy. If we were in already and only catching up, the world goes on.
    if (me && T.guest && !T.welcomed) { if (T.stay) { T.welcomed = true; T.stay = false; } else { T.role = null; T.welcome = null; T.mobs.clear(); T.streams.clear(); } }
    if (!T.role) {
      // just in: hosting from our own copy (we're in the world), or a guest waiting for the welcome
      if (me) {
        if (S.phase === 'title' || !world || S.online !== T.online) {
          // nobody is in it: this phone's copy (it came down with your worlds) opens, and you host it
          const id = T.online, local = localId({ worldId: null }), was = T.s;
          T.end();
          G.switchWorld(local).then(async (ok) => {
            if (ok) { await closed(was); T.goOnline(id); }       // (if not, why has been said)
          });
          return;
        }
        T.role = 'host'; S.shared = true; T.attach(world); G.listWorld();
        G.toast(`${S.name} is online`, '#c8f0a0');
      } else {
        // (a phone that was here before, under an earlier host, may count as back: ask for the welcome)
        T.role = 'guest'; T.welcomed = false; T.welcome = null; T.waitT = 0; G.toast('Joining…');
        T.s.send('again', 1, 0, { resend: true });
      }
      return;
    }
    if (me && T.guest) {
      // the world goes on from our copy (and what the last host handed us)
      T.role = 'host';
      for (const r of T.want.values()) r(null);
      T.want.clear();
      if (snapshot) {
        Object.assign(S, { time: snapshot.t, day: snapshot.d, growers: snapshot.growers || S.growers, chests: snapshot.chests || S.chests, guests: snapshot.guests || {}, spawn: snapshot.spawn || S.spawn });
        if (snapshot.we) S.weather = readWeather(snapshot.we);
        if (snapshot.lo) hearGround(snapshot.lo);
      }
      S.mobs = (snapshot?.m || [...T.mobs.values()].map(wireMob)).map(fromWire).filter(Boolean);
      T.mobs.clear(); T.streams.clear(); T.modeKey = '';
      T.attach(world);
      G.toast('You’re hosting now', '#c8f0a0');
    } else if (!me && T.host) {
      // we handed the world over (leaving, or the app went to the background): a guest from now on
      // (or lost it with our connection): what the others did since, and what we did, come together
      S.mobs = []; T.welcomed = true;
      // what we threw down while our connection was gone, which the new host can't have seen (it knows its number if it has)
      const mine = S.loose.filter((l) => l.mine);
      catchUp();
      for (const l of mine) T.s.send('drops', { x: l.x, y: l.y, z: l.z, items: [[l.item, l.n, l.dmg || 0, l.id]], back: 1, keep: l.keep ? 1 : 0 }, 0, { resend: true });
    } else if (missed && T.guest) {
      catchUp();
    } else if (!me && T.guest) {
      T.mobs.clear(); T.mobSmooth.clear();                         // the new host's creatures have their own ids
      if (!T.welcomed) { T.waitT = 0; T.welcome = null; T.s.send('again', 1, 0, { resend: true }); }
      for (const key of T.want.keys()) T.s.send('want', key, 0);      // chunks asked of the last host
      const c = T.lastShared;
      if (c && Date.now() - c.at < 5000) T.s.send('chest', { k: c.k, slots: c.slots });
    }
  }

  return T;
}

// Something on the ground as it goes over the link, and back.
const wireLoose = (l) => [l.id, l.item, r2(l.x), r2(l.y), r2(l.z), l.n, l.dmg || 0, l.keep ? 1 : 0];
const looseFrom = ([id, item, x, y, z, n, dmg, keep]) => (ITEMS[item] && [x, y, z].every(Number.isFinite) ? { id, item, n: n || 1, dmg: dmg || 0, keep: !!keep, x, y, z, age: 0 } : null);
// A creature as it goes over the link, and back into one the host runs.
function wireMob(m) {
  return [m.id, m.type, r2(m.x), r2(m.y), r2(m.z), r2(m.yaw), r2(m.vx), r2(m.vz), m.hurtT > 0 ? 1 : 0, m.baby > 0 ? Math.ceil(m.baby) : 0, m.kept ? 1 : 0, (m.tame ? 1 : 0) | (m.saddled ? 2 : 0) | (m.angry > 0 ? 4 : 0) | (m.shorn ? 8 : 0) | (m.love > 0 ? 16 : 0) | (m.kissT > 0 ? 32 : 0), m.color || 0];
}
function fromWire([, type, x, y, z, yaw, vx, vz, , baby, kept, fl, color]) {
  if (!MOBS[type] || ![x, y, z].every(Number.isFinite)) return null;
  const m = spawnMob(type, x, y, z, { baby: baby > 0, kept: !!kept });
  return Object.assign(m, { yaw: yaw || 0, vx: vx || 0, vz: vz || 0, baby: baby || 0, tame: !!(fl & 1), saddled: !!(fl & 2), angry: fl & 4 ? 5 : 0, shorn: !!(fl & 8), color: color || 0 });
}

// The world's own setting, sent to guests (each player keeps their own Survival or Peaceful).
export function modeOf(S) { return { creative: !!S.creative, peaceful: !!S.worldPeaceful, timeLock: !!S.timeLock }; }
