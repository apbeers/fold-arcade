// Playing Cragmoor together: one phone hosts its world, up to three more join it (paired
// with QR codes through the kit's k.net.session). The host keeps the world: guests fetch
// the chunks it has changed, send it what they dig and build, and see its creatures,
// time of day and chests. Each player keeps their own bag, health and hunger; the host
// remembers a guest's things for next time. A guest's own world waits untouched and
// comes back when they leave.
//
// Messages (type: data):
//   guest -> host  want: chunk key · set: [x, y, z, id, meta, ...] · hit: { id, dmg, x, z } · me: their state
//   host -> guest  welcome · b: changes [x, y, z, id, meta, ...] · chunk: { k, d } · mobs: creatures,
//                  spit, time · hurt: { dmg, x, z } · give: [[id, n], ...] · mode · morning
//   everyone       p: where you are · chest: { k, slots }

import { MOBS, damageMob } from './mobs.js';
import { B, ITEMS } from './defs.js';

const SEND_EVERY = 0.1;       // positions and creatures, 10 a second
const ME_EVERY = 5;           // a guest's state to the host, for keeping
const r2 = (v) => Math.round(v * 100) / 100;

// G: what the game lends us: { S, world, k, R, give, toast, hurtPlayer, enterGuest(welcome),
// leaveGuest(), playerState(), mobHooks() }
export function createTogether(G) {
  const T = {
    s: null, role: null,                    // 'host' | 'guest' | null
    players: new Map(),                     // id -> the figure we draw (and the host's creatures chase)
    smooth: null, mobSmooth: null, mobs: new Map(),
    sets: [], want: new Map(),
    t: 0, meT: 0, modeKey: '', chestT: 0, lastChest: null, welcomed: false,
    get host() { return T.role === 'host'; },
    get guest() { return T.role === 'guest'; },
    get active() { return !!T.s?.open && !!T.role; },
  };
  const pid = () => {
    let id = G.k.store.get('playerId', null);
    if (!id) { id = Math.random().toString(36).slice(2, 10); G.k.store.set('playerId', id); }
    return id;
  };
  const name = (id) => (id === 0 ? 'Host' : `Player ${id + 1}`);

  function newSession() {
    T.smooth = new G.k.net.Smooth({ delay: 150, angles: ['yaw'] });
    T.mobSmooth = new G.k.net.Smooth({ delay: 150, angles: ['yaw'] });
    return G.k.net.session({ max: 4, info: { pid: pid() } });
  }

  // ---------------------------------------------------------------- starting and stopping
  T.invite = async () => {
    if (T.guest) return;
    const fresh = !T.s;
    if (fresh) T.s = newSession();
    try {
      await T.s.invite();
      if (fresh) { T.role = 'host'; T.attach(G.world); }
      G.toast('Connected: they’ll be here in a moment');
    } catch (e) {
      if (fresh) T.s = null;
      if (e.message !== 'cancelled') G.toast(String(e.message || e), '#ff9a8a');
    }
  };

  T.join = async () => {
    if (T.s) return;
    T.s = newSession();
    try {
      await T.s.join();
      T.role = 'guest';
      T.welcomed = false;
      G.toast('Joining…');
    } catch (e) {
      T.s?.close(); T.s = null;
      if (e.message !== 'cancelled') G.toast(String(e.message || e), '#ff9a8a');
    }
  };

  // Leave (guest) or end the game for everyone (host).
  T.end = (why) => {
    if (!T.s) return;
    const wasGuest = T.guest && T.welcomed;
    if (T.guest && T.s.open) T.s.send('me', G.playerState(), 0);
    T.s.close();
    T.s = null; T.role = null; T.welcomed = false;
    T.players.clear(); T.mobs.clear(); T.sets = [];
    for (const r of T.want.values()) r(null);
    T.want.clear();
    G.S.others = [];
    if (G.world) { G.world.onSet = null; G.world.extra = []; }
    if (wasGuest) G.leaveGuest();
    if (why) G.toast(why);
  };

  // Hook a (new) world up to the session.
  T.attach = (world) => {
    if (!world) return;
    world.extra = [];
    world.onSet = T.host ? (x, y, z, id, meta) => { T.sets.push(x, y, z, id, meta); }
      : T.guest ? (x, y, z, id, meta, primary, remote) => { if (primary && !remote) T.sets.push(x, y, z, id, meta); }
      : null;
    if (T.guest) world.remote = (cx, cz) => new Promise((res) => { const key = `${cx},${cz}`; T.want.set(key, res); T.s.send('want', key, 0); });
  };

  // ---------------------------------------------------------------- every frame
  T.update = (dt) => {
    if (!T.s || !T.role) return;                       // still pairing
    const S = G.S, s = T.s;
    for (const m of s.poll()) T.got(m);
    if (!T.s) return;                                  // ended while reading
    if (!s.open) { T.end(T.guest ? 'The host ended the game' : null); return; }
    if (T.guest && !T.welcomed) return;

    // changes we made (host: everything that changed)
    if (T.sets.length) { s.send(T.host ? 'b' : 'set', T.sets, T.host ? undefined : 0); T.sets = []; }

    T.t += dt;
    if (T.t >= SEND_EVERY) {
      T.t = 0;
      const P = S.player;
      const held = P.inv[P.hand];
      s.send('p', { x: r2(P.x), y: r2(P.y), z: r2(P.z), yaw: r2(P.yaw), vx: r2(P.vx), vz: r2(P.vz), dead: S.phase === 'dead' ? 1 : 0, h: held ? held.id : -1 });
      if (T.host) {
        s.send('mobs', {
          m: S.mobs.map((m) => [m.id, m.type, r2(m.x), r2(m.y), r2(m.z), r2(m.yaw), r2(m.vx), r2(m.vz), m.hurtT > 0 ? 1 : 0]),
          sp: S.spits.map((p) => [p.id, r2(p.x), r2(p.y), r2(p.z)]),
          t: S.time, d: S.day,
        });
        const key = `${S.creative}${S.peaceful}${S.timeLock}`;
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
      Object.assign(f, { x: v.x, y: v.y, z: v.z, yaw: v.yaw, vx: v.vx, vz: v.vz, dead: !!v.dead, held: v.h });
      f.walk += Math.hypot(f.vx, f.vz) * dt * 3;
      if (!f.dead) others.push(f);
    }
    S.others = others;
    if (T.host && G.world) G.world.extra = others;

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
  T.got = ({ type, data: d, from }) => {
    const S = G.S, s = T.s;
    if (type === 'join') {
      if (!T.host) { T.addPlayer(from); return; }
      // a new guest: send them the world
      T.addPlayer(from);
      const P = S.player;
      s.send('welcome', {
        seed: S.seed, time: S.time, day: S.day, spawn: S.spawn, chests: S.chests, mode: modeOf(S),
        you: (S.guests || {})[d?.pid] || null, at: [r2(P.x + 1.5), r2(P.y), r2(P.z + 1.5)], id: from,
      }, from);
      T.players.get(from).pid = d?.pid;
      G.toast(`${name(from)} joined`, '#c8f0a0');
      return;
    }
    if (type === 'leave') {
      T.players.delete(from); T.smooth.remove(from);
      G.toast(`${name(from)} left`);
      return;
    }
    if (type === 'end') return;              // handled in update (s.open goes false)
    if (type === 'p') {
      if (!T.players.has(from)) T.addPlayer(from);
      T.smooth.push(from, d);
      return;
    }
    if (type === 'chest') {
      const open = S.ui?.chest?.key === d.k ? S.ui.chest : null;
      if (open) { open.slots.splice(0, open.slots.length, ...d.slots); open.base = JSON.stringify(open.slots); }
      else S.chests[d.k] = d.slots;
      return;
    }

    if (T.host) {
      if (type === 'want') {
        G.world.chunkData(d).then((data) => T.s?.send('chunk', { k: d, d: data }, from));
      } else if (type === 'set') {
        for (let i = 0; i < d.length; i += 5) {
          const [x, y, z, id, meta] = d.slice(i, i + 5);
          const key = `${x},${y},${z}`;
          G.quietDrops = true;
          try { G.world.set(x, y, z, id, meta, { remote: true }); } finally { G.quietDrops = false; }
          if (id === B.ashsapling || id === B.pinesapling) S.growers[key] ??= 120 + Math.random() * 240;
          if (id === B.bush) S.growers[key] ??= 60 + Math.random() * 120;
          if (id === B.chest && !S.chests[key]) S.chests[key] = new Array(27).fill(null);
        }
      } else if (type === 'hit') {
        const m = S.mobs.find((x) => x.id === d.id);
        if (m) { m.lastHit = from; damageMob(S, m, d.dmg, { x: d.x, z: d.z }, G.mobHooks()); }
      } else if (type === 'me') {
        const pidOf = T.players.get(from)?.pid;
        if (pidOf) (S.guests ||= {})[pidOf] = d;
      }
      return;
    }

    // guest
    if (type === 'welcome') {
      T.welcomed = true;
      G.enterGuest(d);
      T.attach(G.world);
      T.modeKey = '';
      G.toast('You’re in the host’s world', '#c8f0a0');
    } else if (!T.welcomed) {
      // nothing else makes sense before the welcome
    } else if (type === 'b') {
      G.world?.applyRemote(d);
    } else if (type === 'chunk') {
      const r = T.want.get(d.k);
      if (r) { T.want.delete(d.k); r(d.d); }
    } else if (type === 'mobs') {
      const live = new Set();
      for (const [id, mt, x, y, z, yaw, vx, vz, hurt] of d.m) {
        live.add(id);
        if (!T.mobs.has(id)) {
          const t = MOBS[mt];
          if (!t) continue;
          T.mobs.set(id, { id, type: mt, x, y, z, yaw, vx, vz, w: t.w, h: t.h, hp: t.hp, walk: 0, hurtT: 0, fleeT: 0 });
        }
        T.mobSmooth.push(id, { x, y, z, yaw, vx, vz, hurt });
      }
      for (const id of T.mobs.keys()) if (!live.has(id)) { T.mobs.delete(id); T.mobSmooth.remove(id); }
      S.spits = d.sp.map(([id, x, y, z]) => ({ id, x, y, z }));
      if (Math.abs(S.time - d.t) > 0.002) S.time = d.t;
      S.day = d.d;
    } else if (type === 'hurt') {
      G.hurtPlayer(d.dmg, { x: d.x, z: d.z });
    } else if (type === 'give') {
      S.stats.kills++;
      for (const [id, n] of d) { G.give(id, n); G.toast(`+${n} ${ITEMS[id].name}`, '#c8f0a0'); }
    } else if (type === 'mode') {
      G.applyMode(d);
    } else if (type === 'morning') {
      G.toast('Good morning');
    }
  };

  // chest.base: what it held when we last sent or got it (set when it's opened)
  T.shareChest = (chest) => {
    const json = JSON.stringify(chest.slots);
    if (json !== chest.base) { chest.base = json; T.s?.send('chest', { k: chest.key, slots: chest.slots }); }
  };

  T.addPlayer = (id) => {
    if (T.players.has(id) || id === T.s.me) return;
    T.players.set(id, { id, fid: 'p' + id, type: 'friend' + (id % 4), x: 0, y: -100, z: 0, yaw: 0, vx: 0, vz: 0, w: 0.3, h: 1.8, walk: 0, hurtT: 0, dead: false });
  };

  // The figures to draw (render keys them by id, so theirs are 'p1', 'p2', …).
  T.figures = () => (T.active ? (G.S.others || []).map((f) => ({ ...f, id: f.fid })) : []);

  // ---------------------------------------------------------------- the host's side of things
  // A creature of the host's hurts a guest.
  T.hurtGuest = (who, dmg, from) => T.s?.send('hurt', { dmg, x: r2(from.x), z: r2(from.z) }, who.id);
  // A guest killed something: its drops go to them.
  T.giveTo = (id, items) => { if (items.length) T.s?.send('give', items, id); };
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
    if (!T.s) return [
      { label: 'Host: invite a phone', value: 'Show code', action: true, change: () => { G.closeMenu(); T.invite(); } },
      { label: 'Join a phone', value: 'Scan', action: true, change: () => { G.closeMenu(); T.join(); } },
    ];
    const rows = [{ label: T.host ? 'You’re hosting' : T.welcomed ? 'In the host’s world' : 'Joining…', value: `${T.s.count} playing` }];
    rows.push({ label: `You (${name(T.s.me ?? 0)})`, value: '' });
    for (const id of T.players.keys()) {
      const f = T.players.get(id), P = G.S.player;
      rows.push({ label: name(id), value: f.y > -50 ? `${Math.round(Math.hypot(f.x - P.x, f.z - P.z))} m away` : '…' });
    }
    if (T.host && T.s.count < 4) rows.push({ label: 'Invite another phone', value: 'Show code', action: true, change: () => { G.closeMenu(); T.invite(); } });
    rows.push({ label: T.host ? 'End the game for all' : 'Leave', value: '✕', action: true, change: () => { G.closeMenu(); T.end(T.host ? 'Everyone’s gone home' : 'Back in your own world'); } });
    return rows;
  };
  T.help = () => (!T.s ? [
    'Play in one world with up to 3 more phones',
    'on the same Wi-Fi (or one phone’s hotspot).',
    'Host: show a code, the other phone scans it, then you scan theirs.',
    'Guests keep their own world: it comes back when they leave.',
  ] : T.host ? [
    'Your world, your creatures, your time of day.',
    'Guests’ bags are kept in your world for next time.',
  ] : [
    'The host picks the game mode and rests for everyone.',
    'Your own world is waiting: Leave to go back.',
  ]);

  return T;
}

export function modeOf(S) { return { creative: !!S.creative, peaceful: !!S.peaceful, timeLock: !!S.timeLock }; }
