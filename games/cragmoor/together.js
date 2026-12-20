// Playing Cragmoor together: one phone hosts its world, up to three more join it (paired
// with QR codes through the kit's k.net.session). While together, the host runs the world:
// guests send it what they dig and build, and see its creatures, time of day and chests.
// Each player keeps their own bag, health and hunger.
//
// Every phone keeps a copy of a shared world (same world id everywhere) and can play it
// alone. Each copy notes what changed since the copies last met (World.changes, chests in
// S.chestChanged). Meeting again: the guest sends its changes, the host applies those it
// didn't also change (the host's copy wins where both did), then sends the guest every
// changed chunk so its copy matches. Whoever hosts is whose copy wins.
//
// Messages (type: data):
//   guest -> host  merge: { changes, chests } · want: chunk key · set: [x, y, z, id, meta, ...] ·
//                  hit: { id, dmg, x, z } · me: their state · drops: { x, y, z, items } (they fell) ·
//                  display: { k, put: slot } or { k, take } (decor.js; answered with chest, displayback)
//   host -> guest  welcome: { worldId, name, seed, wf (world format; + LAND_WF for land 2), gen (land settings), recipe (the world's recipe, recipe.js; none: today's rules), at } · merged: time, chests, mode, … ·
//                  sync: { k, d } (a changed chunk) · syncdone: { keys } · b: changes (in ground it has
//                  loaded) · st: [chunk key] (changed ground it hasn't: sim/relevance.js) ·
//                  chunk: { k, d } · mobs: creatures (those near it), spit, time · hurt: { dmg, x, z, g (gentle: weighed for a
//                  Peaceful player), mo (a monster's) } · give · mode: the host's mode and, pp, the world's
//                  rules (timeLock, gc: Creative for guests) · morning
//   everyone       p: where you are, m: your own mode (0 Survival, 1 Peaceful, 2 Creative), r: chunks you
//                  load round you (the host sends a guest what's there) · chest: { k, slots }
//
// Each player has their own mode (title.js): the host's creatures treat each by theirs (mobs.js
// playerMode, player.js harmPlayer). A guest from before that takes the host's mode, as it always did.
//
// Online servers (online.js, docs/online.md): the host is a headless copy of the game on the server
// (T.dedicated, started by dedicated.js): it has no player anyone sees, creatures go for the guests
// only, chunks stay loaded around the guests, and it never gets hurt or hungry. Guests join it over
// k.online's websocket link exactly as they join a phone. Each player's name (their account's) is
// in the session info, and shown over their figure.

import { MOBS, damageMob, feed, alertPets, spawnMob } from './mobs.js';
import { F } from './formats.js';
import { genExtras, genBeyond, LAND_MAX } from './worldgen.js';
import { B, I, ITEMS, BLOCKS, COLORS, slotName, isBlock } from './defs.js';
import { shear } from './wool.js';
import { cleanWeather } from './climate.js';
import { setsFor, mobsFor } from './sim/relevance.js';

const SEND_EVERY = 0.1;       // positions and creatures, 10 a second
const ME_EVERY = 5;           // a guest's state to the host, for keeping
const r2 = (v) => Math.round(v * 100) / 100;
// The world format in the welcome. A world of land v (worldgen.js) from 2 up is sent as format + LAND_WF *
// (v - 1): a phone that doesn't know that land would build other ground for it, and reads the bigger number
// as "the host has a newer Cragmoor" (a phone from before lands sees format + 100 for land 2, a land 2 phone
// format + 200 for land 3). A phone that knows the land takes the settings from the welcome's `gen` (1: land 1).
export const LAND_WF = 100;
// A world whose settings have a recipe's extras (worldgen.js genExtras: places weighed by kind, their own
// names) adds RECIPE_WF too: a phone from before recipes reads the format as newer than its own and is told
// to update, rather than making other places for it.
export const RECIPE_WF = 50;
// A world with giants or huge towns (worldgen.js genBeyond) adds GIANT_WF: a phone from before them is told
// to update too.
export const GIANT_WF = 25;
// A world changed for land not made yet (edit/history.js: more than one land revision) adds EDIT_WF: a phone
// from before changes would make that land with the world's first settings, so it's told to update.
export const EDIT_WF = 12;
export const welcomeWf = (gen, edits = null) => (gen && gen !== 1 ? F.world + LAND_WF * ((gen.v || 2) - 1) + (genExtras(gen) ? RECIPE_WF : 0) + (genBeyond(gen) ? GIANT_WF : 0) + (edits?.lands?.length > 1 ? EDIT_WF : 0) : F.world);
// (From land 5 on, a land newer than this phone can build reads as a newer format: "update this phone", rather
// than other ground under the host's. Phones from before land 5 don't know to look.)
export const realWf = (wf) => { if ((wf ?? 1) < LAND_WF) return wf ?? 1; if (Math.floor(wf / LAND_WF) + 1 > LAND_MAX) return F.world + 1; let r = wf % LAND_WF; if (r >= RECIPE_WF) r -= RECIPE_WF; if (r >= GIANT_WF) r -= GIANT_WF; return r >= EDIT_WF ? r - EDIT_WF : r; };

// G: what the game lends us (see G in game.js).
export function createTogether(G) {
  const T = {
    s: null, role: null,                    // 'host' | 'guest' | null
    players: new Map(),                     // id -> the figure we draw (and the host's creatures chase)
    smooth: null, mobSmooth: null, mobs: new Map(),
    sets: [], want: new Map(),
    t: 0, meT: 0, staleT: 0, modeKey: '', chestT: 0, lastChest: null, welcomed: false,
    rules: null,                            // a guest: the host's world rules ({ guestCreative }, worlds.js applyMode)
    streams: new Map(),                     // host: guest id -> the changed chunks still to send them
    welcome: null, copy: null, deleting: false, confirm: null,
    dedicated: false,                       // an always-on server's headless host (dedicated.js)
    online: null,                           // a guest on an online server: { id, name }
    inviting: false,                        // the host's pairing screen is up
    waitT: 0, quietT: 0,                    // a guest: waiting for the welcome; since the host last spoke
    welcomeLimit: 25, quietLimit: 45,       // seconds before giving up on either (tests shorten them)
    extra: {},                              // type -> (data, from): messages a feature handles itself (story.js)
    get host() { return T.role === 'host'; },
    get guest() { return T.role === 'guest'; },
    // Really playing with someone: the session is open and its links are up (kit/session.js
    // connected). A host whose guests have all gone, or a guest whose link died, is not.
    get active() { return !!T.role && !!T.s?.open && T.s.connected !== false; },
  };
  const pid = () => {
    let id = G.k.store.get('playerId', null);
    if (!id) { id = Math.random().toString(36).slice(2, 10); G.k.store.set('playerId', id); }
    return id;
  };
  // A player's name: their account's (online.js), or a number.
  const name = (id) => T.s?.peers.get(id)?.name || (id === T.s?.me && G.k.online?.name) || (id === 0 ? 'Host' : `Player ${id + 1}`);
  T.nameOf = name;
  const myInfo = () => ({ pid: G.k.online?.account()?.id || pid(), ...(G.k.online?.name ? { name: G.k.online.name } : {}) });

  function newSession() {
    T.smooth = new G.k.net.Smooth({ delay: 150, angles: ['yaw'] });
    T.mobSmooth = new G.k.net.Smooth({ delay: 150, angles: ['yaw'] });
    return G.k.net.session({ max: 4, info: myInfo() });
  }

  // ---------------------------------------------------------------- starting and stopping
  // A session left over from before (its links gone, or a join that never finished): on the main
  // menu, or when it isn't really connected any more, it's over. Returns false if a live game is on.
  T.clearStale = () => {
    if (!T.s && !T.online) return true;
    if (G.S?.phase === 'title' || !T.active) { T.end(); return true; }
    return false;
  };

  T.invite = async () => {
    if (T.guest) return;
    if (T.s && !T.host) T.clearStale();
    const fresh = !T.s;
    const s = fresh ? (T.s = newSession()) : T.s;
    T.inviting = true;
    try {
      await s.invite();
      if (T.s !== s) { s.close(); return; }       // ended while the code was up
      if (fresh) { G.S.shared = true; T.role = 'host'; T.attach(G.world); G.listWorld(); }
      G.toast('Connected: they’ll be here in a moment');
    } catch (e) {
      if (fresh && T.s === s) T.s = null;
      if (e.message !== 'cancelled') G.toast(String(e.message || e), '#ff9a8a');
    } finally { T.inviting = false; }
  };

  T.join = async () => {
    if (!T.clearStale()) { G.toast('Leave this game first'); return false; }
    const s = (T.s = newSession());
    T.online = null;
    try {
      await s.join();
      if (T.s !== s) { s.close(); return false; }  // cancelled meanwhile
      T.role = 'guest';
      T.welcomed = false; T.waitT = 0; T.quietT = 0;
      G.toast('Joining…');
      return true;
    } catch (e) {
      s.close();
      if (T.s === s) T.s = null;
      if (e.message !== 'cancelled') G.toast(String(e.message || e), '#ff9a8a');
      return false;
    }
  };

  // Join an online server ({ id, name }) as a guest: the same as joining a phone, over the internet.
  T.joinOnline = async (server) => {
    const o = G.k.online;
    if (!o || !server?.id) return false;
    if (!T.clearStale()) { G.toast('Leave this game first'); return false; }
    T.smooth = new G.k.net.Smooth({ delay: 150, angles: ['yaw'] });
    T.mobSmooth = new G.k.net.Smooth({ delay: 150, angles: ['yaw'] });
    const online = (T.online = { id: server.id, name: server.name || 'Online server' });
    G.toast(`Connecting to ${online.name}…`);
    // the session is ours from the start, so ending it (Cancel, or picking a world) can't be undone
    // by this join finishing late
    const s = (T.s = o.session(server.id, { max: 64, info: myInfo() }));
    try {
      await o.ensureAccount();
      await s.join();
      if (T.s !== s) { s.close(); return false; }
      T.role = 'guest';
      T.welcomed = false; T.waitT = 0; T.quietT = 0;
      o.remember({ id: server.id, name: online.name, owner_name: server.owner_name });
      G.toast('Joining…');
      return true;
    } catch (e) {
      s.close();
      if (T.s === s) { T.s = null; T.online = null; G.toast(String(e.message || e), '#ff9a8a'); }
      return false;
    }
  };

  // The server's side: a host with no player of its own (dedicated.js). Guests come in by accept(link).
  T.hostDedicated = ({ name = 'Server', max = 32 } = {}) => {
    T.dedicated = true;
    T.smooth = new G.k.net.Smooth({ delay: 150, angles: ['yaw'] });
    T.mobSmooth = new G.k.net.Smooth({ delay: 150, angles: ['yaw'] });
    T.s = G.k.net.session({ max, dedicated: true, info: { pid: 'server', name, dedicated: true } });
    T.s.isHost = true; T.s.me = 0; T.s.open = true;
    T.role = 'host';
    G.S.shared = true;
    T.attach(G.world);
  };
  T.accept = (link) => T.s.accept(link);

  // Leave (guest) or end the game for everyone (host).
  // Either way you stay in the world: it's yours to play alone now.
  T.end = (why) => {
    if (!T.s) { T.online = null; T.role = null; T.welcomed = false; T.rules = null; return; }
    const wasHost = T.host;
    if (T.guest && T.s.open) T.s.send('me', G.playerState(), 0);
    T.s.close();
    T.s = null; T.role = null; T.welcomed = false; T.welcome = null; T.copy = null; T.online = null; T.rules = null;
    T.players.clear(); T.mobs.clear(); T.sets = []; T.streams.clear();
    const want = [...T.want.values()];
    T.want.clear();
    G.S.others = [];
    const w = G.world;
    if (w) {
      w.onSet = null; w.extra = []; w.remote = null;
      w.track = !!G.S.shared;
      // everyone who was here has what the host has: start counting changes afresh
      if (wasHost) { w.clearChanges(); G.S.chestChanged = {}; }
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
    if (T.guest) world.remote = (cx, cz) => new Promise((res) => { const key = `${cx},${cz}`; T.want.set(key, res); T.s.send('want', key, 0); });
  };

  // ---------------------------------------------------------------- every frame
  T.update = (dt) => {
    if (!T.s || !T.role) return;                       // still pairing
    const S = G.S, s = T.s;
    const got = s.poll();
    for (const m of got) T.got(m);
    if (!T.s) return;                                  // ended while reading
    if (!s.open) { T.end(T.guest ? (T.online ? `Lost the connection to ${T.online.name}: rejoin it from Multiplayer` : 'The host ended the game') : null); return; }
    if (T.guest) {
      // a link that died without closing (the phone slept, the network went): nothing comes any more
      T.quietT = got.length ? 0 : T.quietT + dt;
      if (!T.welcomed && (T.waitT += dt) > T.welcomeLimit) { T.end(`${T.online?.name || 'The host'} didn’t answer: try joining again`); return; }
      if (T.welcomed && T.quietT > T.quietLimit) { T.end(`Lost the connection to ${T.online?.name || 'the host'}: on your own copy now`); return; }
    }
    // a host whose guests have all gone (and who isn't showing a code): just you again
    if (T.host && !T.dedicated && !T.inviting && !s.connected) { T.end('Everyone left: just you again'); return; }
    if (T.guest && !T.welcomed) return;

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
    if (T.sets.length) { if (T.host) sendSets(s, T.sets); else s.send('set', T.sets, 0); T.sets = []; }

    T.t += dt;
    if (T.t >= SEND_EVERY) {
      T.t = 0;
      const P = S.player;
      const held = P.inv[P.hand];
      // m: your own mode (0 Survival, 1 Peaceful, 2 Creative): the host's creatures treat you by it
      // r: how many chunks round you this phone loads (the host sends you what's in them: sim/relevance.js)
      if (!T.dedicated) s.send('p', { x: r2(P.x), y: r2(P.y), z: r2(P.z), yaw: r2(P.yaw), vx: r2(P.vx), vz: r2(P.vz), dead: S.phase === 'dead' ? 1 : 0, h: held ? held.id : -1, m: S.creative ? 2 : S.peaceful ? 1 : 0, r: G.world?.radius });
      if (T.host) {
        // each guest hears of the creatures and loose things near them (sim/relevance.js)
        const rows = S.mobs.map((m) => [m.id, m.type, r2(m.x), r2(m.y), r2(m.z), r2(m.yaw), r2(m.vx), r2(m.vz), m.hurtT > 0 ? 1 : 0, m.baby > 0 ? Math.ceil(m.baby) : 0, m.kept ? 1 : 0, (m.tame ? 1 : 0) | (m.saddled ? 2 : 0) | (m.angry > 0 ? 4 : 0) | (m.shorn ? 8 : 0) | (m.love > 0 ? 16 : 0) | (m.kissT > 0 ? 32 : 0) | (m.yielded ? 64 : 0) | (m.swingT > 0 ? 128 : 0), m.color || 0, m.village ? [m.village, m.house, m.prof, m.name] : 0, Math.ceil(m.hp), m.pet || 0, m.bfx || 0]);
        const lo = S.loose.map((l) => [l.id, l.item, r2(l.x), r2(l.y), r2(l.z), l.dmg || 0]);
        const rest = {
          sp: S.spits.map((p) => [p.id, r2(p.x), r2(p.y), r2(p.z)]),
          eg: S.eggs.map((e) => [e.id, r2(e.x), r2(e.y), r2(e.z)]),
          t: S.time, d: S.day, we: S.weather ? [S.weather.kind, Math.round(S.weather.amt * 100) / 100, Math.round((S.weather.wind || 0) * 100) / 100, Math.round((S.weather.dir || 0) * 100) / 100, S.weather.from || 0, S.weather.next || 0, Math.round(S.weather.t || 0)] : null, va: Object.keys(S.vaults || {}),
        };
        for (const id of s.peers.keys()) {
          const g = relevantTo(id);
          s.send('mobs', { ...rest, m: mobsFor(S.mobs, rows, g, alwaysSent), lo: mobsFor(S.loose, lo, g, () => false) }, id);
        }
        const key = `${S.creative}${S.peaceful}${S.timeLock}${!!S.guestCreative}`;
        if (key !== T.modeKey) { T.modeKey = key; s.send('mode', modeOf(S)); }
      }
    }
    if (T.guest) { T.meT += dt; if (T.meT > ME_EVERY) { T.meT = 0; s.send('me', G.playerState(), 0); } }
    if (S.modeNote && !(S.toast?.t > 0.3)) { G.toast(S.modeNote, '#c8f0a0'); S.modeNote = null; }   // after the welcome: your mode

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
      // a new guest: which world this is (they answer with their copy's changes, if any)
      T.addPlayer(from);
      const P = S.player;
      // an online server: back where they left, or at the world's spawn
      const was = T.dedicated ? (S.guests || {})[d?.pid] : null;
      const at = !T.dedicated ? [r2(P.x + 1.5), r2(P.y), r2(P.z + 1.5)] : was && [was.x, was.y, was.z].every(Number.isFinite) ? [r2(was.x), r2(was.y), r2(was.z)] : S.spawn.map(r2);
      s.send('welcome', { worldId: S.worldId, name: S.name, seed: S.seed, wf: welcomeWf(S.gen, S.edits), gen: S.gen ?? 1, recipe: S.recipe || undefined, edits: S.edits || undefined, at, id: from, dedicated: T.dedicated || undefined }, from);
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
      const f = T.players.get(from);
      if (f && MODE_OF[d?.m]) f.mode = MODE_OF[d.m];       // their own mode (an older phone sends none)
      if (f && Number.isFinite(d?.r) && Number.isFinite(d.x) && Number.isFinite(d.z)) Object.assign(f, { r: Math.max(1, Math.min(16, d.r)), rx: d.x, rz: d.z });   // what they load (sim/relevance.js)
      T.smooth.push(from, d);
      return;
    }
    // a feature's own messages (story.js storyMessages): handler(data, from)
    if (T.extra[type]) { T.extra[type](d, from); return; }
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
      } else if (type === 'want') {
        G.world.chunkData(d).then((data) => T.s?.send('chunk', { k: d, d: data }, from));
      } else if (type === 'set') {
        for (let i = 0; i < d.length; i += 5) {
          const [x, y, z, id, meta] = d.slice(i, i + 5);
          if (!isBlock(id) || !BLOCKS[id]) continue;          // a block this version knows (defs.js ids)
          const key = `${x},${y},${z}`;
          const was = G.world.get(x, y, z);
          G.quietDrops = true;
          try { G.world.set(x, y, z, id, meta, { remote: true }); } finally { G.quietDrops = false; }
          if (id === 0 && (was === B.ashlog || was === B.pinelog)) G.logGone(x, y, z);
          if (id === B.ashsapling || id === B.pinesapling) S.growers[key] ??= 120 + Math.random() * 240;
          if (id === B.bush) S.growers[key] ??= 60 + Math.random() * 120;
          if (BLOCKS[id]?.crop?.next != null && S.growers[key] == null) G.plantGrower(x, y, z);
          if ((id === B.chest || id === B.barrel) && !S.chests[key]) S.chests[key] = new Array(27).fill(null);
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
      } else if (type === 'bell') {
        if (typeof d.k === 'string') (S.bellT ||= {})[d.k] = 60;
      } else if (type === 'boat') {
        if ([d.x, d.y, d.z].every(Number.isFinite)) { const b = spawnMob(d.type === 'cart' ? 'cart' : 'boat', d.x, d.y, d.z, { kept: true }); b.yaw = d.yaw || 0; S.mobs.push(b); }
      } else if (type === 'drops') {
        // a guest fell: everything they carried lies where they fell (the host keeps loose items)
        if ([d.x, d.y, d.z].every(Number.isFinite) && Array.isArray(d.items)) for (const [id, n, dmg, ench] of d.items) if (ITEMS[id] && n > 0) G.dropLoose(id, d.x, d.y, d.z, n, { dmg: dmg || 0, keep: true, spread: 2.2, ench: typeof ench === 'string' ? ench : null });
      } else if (type === 'display') {
        // a guest puts something on show or takes it (decor.js); what comes back goes to them
        const back = G.guestDisplay(d);
        if (back.length) T.s.send('displayback', back, from);
        if (typeof d?.k === 'string') T.s.send('chest', { k: d.k, slots: [S.chests[d.k]?.[0] || null] }, from);
      } else if (type === 'throw') {
        if ([d.x, d.y, d.z, d.vx, d.vy, d.vz].every(Number.isFinite)) S.eggs.push({ id: Math.random(), x: d.x, y: d.y, z: d.z, vx: d.vx, vy: d.vy, vz: d.vz, life: 4, ...(d.item === I.snowball ? { item: I.snowball } : {}) });
      } else if (type === 'me') {
        const f = T.players.get(from), pidOf = f?.pid;
        if (pidOf) (S.guests ||= {})[pidOf] = d;
        if (f && MODE_OF.includes(d?.pmode)) f.mode = d.pmode;
      }
      return;
    }

    // guest
    if (type === 'welcome') {
      // tell the host what our copy of this world changed since we last met (if we have one)
      T.welcome = d;
      // the same world format on both phones, or chunks from one would be stored in the other's old shape
      const wf = realWf(d.wf);
      if (wf !== F.world) { T.end(wf > F.world ? 'The host has a newer Cragmoor: update this phone to play together' : 'The host needs the Cragmoor update to play together'); return; }
      G.copyOf(d.worldId).then((copy) => {
        if (copy?.kept) { T.end(copy.kept); return; }   // our copy can't be opened yet: it isn't touched
        T.copy = copy;
        T.s?.send('merge', { changes: copy?.changes || [], chests: copy?.chests || {} }, 0);
      });
    } else if (type === 'merged') {
      T.welcomed = true;
      // where this copy came from, for the menus (Multiplayer lists it, not Singleplayer); a copy
      // that was already ours (we hosted it before) stays ours
      const from = T.copy?.save ? T.copy.save.from ?? null
        : T.online ? { kind: 'online', server: T.online.id, host: T.online.name }
          : { kind: 'nearby', host: name(0) };
      G.enterShared(T.welcome, d, T.copy, from);
      T.attach(G.world);
      T.modeKey = '';
      const n = d.n || {};
      G.toast(T.copy ? `Back together in ${T.welcome.name}${n.blocks ? `: ${n.blocks} of your changes merged` : ''}${n.conflicts ? `, ${n.conflicts} kept as the host had them` : ''}`
        : `You’re in ${T.welcome.name}: it’s saved on this phone too`, '#c8f0a0');
    } else if (!T.welcomed) {
      // nothing else makes sense before the welcome
    } else if (type === 'b') {
      G.world?.applyRemote(d);
    } else if (type === 'st') {
      // the host changed ground we haven't loaded (sim/relevance.js): fetched fresh when we come near
      if (Array.isArray(d)) for (const key of d) if (typeof key === 'string' && !G.world?.chunks.get(key)?.blocks) G.world?.stale.add(key);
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
      for (const [id, mt, x, y, z, yaw, vx, vz, hurt, baby, kept, fl, color, vil, hp, pet, bfx] of d.m) {
        live.add(id);
        const t = MOBS[mt];
        if (!t) continue;
        if (!T.mobs.has(id)) T.mobs.set(id, { id, type: mt, x, y, z, yaw, vx, vz, w: t.w, h: t.h, hp: t.hp, walk: 0, hurtT: 0, fleeT: 0, love: 0, breedT: 0, layT: 0 });
        // babies are half size; kept animals go into this phone's copy of the world too
        const m = T.mobs.get(id), k = baby ? 0.5 : 1;
        Object.assign(m, { baby: baby || 0, kept: !!kept, w: t.w * k, h: t.h * k, tame: !!(fl & 1), saddled: !!(fl & 2), angry: fl & 4 ? 1 : 0, shorn: !!(fl & 8), love: fl & 16 ? 1 : 0, kissT: fl & 32 ? 1 : 0, color: color || 0, yielded: !!(fl & 64) });
        if (fl & 128 && !(m.swingT > 0)) m.swingT = 0.3;          // a soldier's blow (siege.js)
        if (Number.isFinite(hp)) m.hp = hp;                       // for a boss's bar
        m.pet = pet && typeof pet === 'object' ? pet : null;     // a pet's name, collar and owner (pets.js)
        m.bfx = bfx && typeof bfx === 'object' ? bfx : null;     // a dungeon boss's phase, full health and warning (dungeons/boss.js)
        if (m.bfx?.mx > 0) m.maxHp = m.bfx.mx;
        if (Array.isArray(vil)) [m.village, m.house, m.prof, m.name] = vil;   // a villager: who it is, for trading
        T.mobSmooth.push(id, { x, y, z, yaw, vx, vz, hurt });
      }
      for (const id of T.mobs.keys()) if (!live.has(id)) { T.mobs.delete(id); T.mobSmooth.remove(id); }
      S.spits = d.sp.map(([id, x, y, z]) => ({ id, x, y, z }));
      S.loose = (d.lo || []).map(([id, item, x, y, z, dmg]) => ({ id, item, n: 1, x, y, z, age: 0, dmg: dmg || 0 }));
      S.eggs = (d.eg || []).map(([id, x, y, z]) => ({ id, x, y, z, life: 1 }));
      if (Math.abs(S.time - d.t) > 0.002) S.time = d.t;
      S.day = d.d;
      if (Array.isArray(d.we)) S.weather = { ...cleanWeather({ kind: d.we[0], amt: d.we[1], wind: d.we[2], dir: d.we[3], from: d.we[4] || null, next: d.we[5] || null }), t: d.we[6] ?? 999 };   // the host's weather and wind, and the front coming (an older host: none)
      if (Array.isArray(d.va)) S.vaults = Object.fromEntries(d.va.map((v) => [v, true]));
    } else if (type === 'hurt') {
      // the host weighs each hit by our mode (player.js harmPlayer: g, gentle; mo, a monster's); if it
      // didn't know we're Peaceful (an older host, or we just changed), we do it here
      if (S.peaceful && d.mo) return;
      const dmg = S.peaceful && !d.g ? Math.max(0.5, d.dmg / 4) : d.dmg;
      G.hurtPlayer(dmg, { x: d.x, z: d.z }, { gentle: !!d.g || !!S.peaceful });
    } else if (type === 'displayback') {
      if (Array.isArray(d)) for (const [id, n, dmg, ench] of d) if (ITEMS[id] && n > 0) G.give(id, n, dmg, typeof ench === 'string' ? ench : null);
    } else if (type === 'give') {
      S.stats.kills++;
      for (const [id, n, dmg, ench] of d) { const e = typeof ench === 'string' ? ench : null; G.give(id, n, dmg, e); G.toast(`+${n} ${slotName({ id, dmg, ench: e })}`, '#c8f0a0'); }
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

  // On an online server: who's here, its code, leaving.
  T.onlineRows = () => {
    const S = G.S, P = S.player;
    const rows = [{ label: T.welcomed ? `On ${T.online.name}` : `Joining ${T.online.name}…`, value: `${T.s.peers.size} playing` }];
    rows.push({ label: `You (${name(T.s.me)})`, value: MODE_NAMES[modeName(S)] });
    for (const [id, f] of T.players) rows.push({ label: name(id), value: whereIs(f, P) });
    rows.push({ label: 'Show its code (invite others)', value: 'QR ›', action: true, change: () => G.k.online?.ui?.show({ id: T.online.id, name: T.online.name }) });
    rows.push({ label: 'Leave the server', value: '✕', action: true, change: () => { G.closeMenu(); T.end('Left the server: on your own copy now'); } });
    return rows;
  };

  // Names over the other players (an online account's name), drawn on the HUD.
  T.drawNames = (ctx) => {
    const three = G.k.three, P = G.S.player;
    if (!T.active || !three?.camera || !three.THREE) return;
    const v = T.nameV ||= new three.THREE.Vector3();
    ctx.save();
    ctx.font = 'bold 7px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const f of G.S.others || []) {
      const label = name(f.id);
      if (!label || Math.hypot(f.x - P.x, f.z - P.z) > 40) continue;
      v.set(f.x, f.y + 2.15, f.z).project(three.camera);
      if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) continue;
      const x = (v.x + 1) / 2 * 320, y = (1 - v.y) / 2 * 225;
      if (y < 42) continue;
      const w = ctx.measureText(label).width + 6;
      ctx.fillStyle = '#00000080'; ctx.fillRect(x - w / 2, y - 5, w, 10);
      ctx.fillStyle = '#ffffff'; ctx.fillText(label, x, y + 0.5);
    }
    ctx.restore();
  };

  // The figures to draw (render keys them by id, so theirs are 'p1', 'p2', …).
  T.figures = () => (T.active ? (G.S.others || []).map((f) => ({ ...f, id: f.fid })) : []);

  // ---------------------------------------------------------------- the host's side of things
  // A creature of the host's hurts a guest.
  // (player.js harmPlayer weighs it by their mode first: gentle for a Peaceful player, monster's or not)
  // Per-player relevance (sim/relevance.js): where a guest is and how far it loads, from its last position
  // message (null: an older phone that doesn't say, which hears everything)
  const relevantTo = (id) => { const f = T.players.get(id); return f && Number.isFinite(f.r) ? { x: f.rx, z: f.rz, r: f.r } : null; };
  const alwaysSent = (m) => !!(MOBS[m.type]?.boss || m.ride || m.rider);
  // the host's block changes: each guest the ones in ground it has loaded, the chunk keys of the rest
  function sendSets(s, list) {
    for (const id of s.peers.keys()) {
      const { sets, stale } = setsFor(list, relevantTo(id));
      if (sets.length) s.send('b', sets, id);
      if (stale.length) s.send('st', stale, id);
    }
  }
  T.hurtGuest = (who, dmg, from, { gentle = false, monster = false } = {}) => T.s?.send('hurt', { dmg, x: r2(from.x), z: r2(from.z), ...(gentle ? { g: 1 } : {}), ...(monster ? { mo: 1 } : {}) }, who.id);
  // A guest killed something: its drops go to them.
  T.giveTo = (id, items) => { if (items.length) T.s?.send('give', items, id); };
  T.morning = () => T.s?.send('morning', 1);
  // Where to try spawning creatures next: around you, or now and then around a guest.
  T.spawnAround = () => {
    const o = (G.S.others || []).filter((f) => !f.dead);
    if (T.dedicated) return o.length ? o[Math.floor(Math.random() * o.length)] : null;   // nobody here: nothing spawns
    if (!T.host || !o.length) return G.S.player;
    const i = Math.floor(Math.random() * (o.length + 1));
    return i === o.length ? G.S.player : o[i];
  };

  // ---------------------------------------------------------------- the Together tab
  T.rows = () => {
    const S = G.S;
    if (!T.s) {
      const others = G.worlds().filter((w) => w.id !== S.worldId).slice(0, 6);
      const rows = [
        { label: `${S.name}${S.shared ? ' · shared' : ''}`, value: 'Playing' },
        { label: 'Save and go to the main menu', value: 'Menu ›', action: true, change: () => G.toTitle() },
        { label: 'Host it for other phones', value: 'Show code', action: true, change: () => { G.closeMenu(); T.invite(); } },
        { label: 'Join a phone', value: 'Scan', action: true, change: () => { G.closeMenu(); T.join(); } },
        ...(G.k.online ? [{ label: 'Online servers', value: 'Open ›', action: true, change: () => G.openOnline() }] : []),
      ];
      for (const w of others) {
        rows.push({
          label: `${w.name}${w.shared ? ' · shared' : ''}${w.kept ? ' · needs update' : ''}`, action: true,
          value: !T.deleting ? 'Play ›' : T.confirm === w.id ? 'Sure? ✕' : 'Delete ✕',
          change: () => {
            if (!T.deleting) { G.closeMenu(); G.switchWorld(w.id); }
            else if (T.confirm !== w.id) T.confirm = w.id;
            else { T.confirm = null; G.deleteWorld(w.id); G.toast(`${w.name} deleted from this phone`); }
          },
        });
      }
      if (others.length) rows.push({ label: 'Delete worlds', value: T.deleting ? 'On' : 'Off', change: () => { T.deleting = !T.deleting; T.confirm = null; } });
      return rows;
    }
    if (T.online) return T.onlineRows();
    const rows = [{ label: T.host ? `Hosting ${S.name}` : T.welcomed ? `In ${S.name}` : 'Joining…', value: `${T.s.count} playing` }];
    rows.push({ label: `You (${name(T.s.me ?? 0)})`, value: MODE_NAMES[modeName(S)] });
    for (const [id, f] of T.players) rows.push({ label: name(id), value: whereIs(f, S.player) });   // their mode, how far
    if (T.host && T.s.count < 4) rows.push({ label: 'Invite another phone', value: 'Show code', action: true, change: () => { G.closeMenu(); T.invite(); } });
    rows.push({ label: T.host ? 'Stop playing together' : 'Leave', value: '✕', action: true, change: () => { G.closeMenu(); T.end(T.host ? 'Just you again' : 'On your own copy now'); } });
    return rows;
  };
  T.help = () => (!T.s ? [
    'Up to 4 phones on one Wi-Fi (or one phone’s hotspot): the host',
    'shows a code, the other phone scans it, then the host scans theirs.',
    'Each phone keeps a copy to play alone. Together again, changes merge;',
    'where you both changed the same spot, the host’s copy wins.',
  ] : T.host ? [
    'Your world, your creatures, your time of day.',
    'Everyone here takes a copy of it home.',
  ] : [
    'Your mode is your own (Options). The host picks when to rest.',
    'This world is saved on your phone too: Leave to play on alone.',
  ]);

  return T;
}

// The host's mode message: its own mode (an older guest takes it, as everyone did before), and for a
// guest that keeps its own (pp: each player's own mode), the world's rules: the clock, Creative for guests.
export function modeOf(S) { return { creative: !!S.creative, peaceful: !!S.peaceful, timeLock: !!S.timeLock, pp: 1, gc: !!S.guestCreative }; }
const MODE_OF = ['survival', 'peaceful', 'creative'];
const MODE_NAMES = { survival: 'Survival', peaceful: 'Peaceful', creative: 'Creative' };
const modeName = (S) => (S.creative ? 'creative' : S.peaceful ? 'peaceful' : 'survival');
// Another player's row: their mode (once their phone has said) and how far away they are.
const whereIs = (f, P) => [f.mode ? MODE_NAMES[f.mode] : '', f.y > -50 ? `${Math.round(Math.hypot(f.x - P.x, f.z - P.z))} m` : '…'].filter(Boolean).join(' · ');
