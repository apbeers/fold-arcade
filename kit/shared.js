// Playing together, what is in the game itself: everyone sees the same, without the game sending a single message. The
// game says three things in its `together` (kit/together.js has the rest: inviting, the lobby, errors), and plays:
//
//   me: () => ({ x, y }),          about you: sent to the others, who see you glide between two of them
//   shared: () => ({ dots, score }),   everyone's: one phone, the host, keeps it. Read on that one, plain JSON
//   take(k, d) {},                 on the others: put it in your game. d: what changed of it (at first all of it)
//   asks: { got(k, i, from) {} },  what a player may ask of it: runs on the host's phone, once; what it changes in the
//                                  shared, everyone sees
//   start(k, was) {},              a round begins, on everyone's phone (then `take`). Someone who comes in later starts too.
//                                  was: in a game that is kept, your `me` from last time (null: you're new in it)
//   optional:
//   lobby(k) {},                   you're in the lobby: as you come in, and after a round
//   late: false                    who comes in while a round is on waits in the lobby for the next (their place is kept
//                                  if they were in it)
//   news: { boom(k, d, from) {} }  what tell() says to a player: a hit, a sound
//   moving: ['foes']               those of the shared that move, each under a name of its own: { f1: { x, y } }
//   keep: true                     it goes on another day: what is shared and each player's `me` are saved (kit/kept.js).
//                                  Start then goes on with it: start, and take on the host's phone too
//   angles: ['a'], rate: 10        which values of `me` and the moving are angles; how often they are sent, a second
//
//   k.together.ask('got', i)       from anyone, the host too, and playing alone: the same line everywhere
//   k.together.runs                this phone keeps the shared: it moves the foes, counts the time (true when you're alone)
//   k.together.others()            the other players [{ id, name, color, icon, place, away, state }]: state is their `me`,
//                                  a moment ago (null: not known yet). place: 0, 1, 2…, theirs for the whole round
//                                  id: in a kept game the player's own, the same every day and on each of their devices
//   k.together.players()           the same with you in it ({ you: true }); alone: only you
//   k.together.moving('foes')      the moving, gliding: { f1: { x, y } }. Draw these
//   k.together.tell(id, 'boom', d) news for one player; null: for everyone, you too
//   k.together.lobby()             this round is over for me: back to the lobby
//
// The host leaves or drops: another phone has all of the shared, and keeps it from there (`runs` becomes true). What
// was asked and hadn't been done is done there, and nothing twice.
// Numbers are sent with two decimals. A phone with an arcade from before this can't play along: it is said in the lobby.
// Later versions of a game meet earlier ones too: add to me and shared, don't change what is there.
//
// On the way (a Room, online.js): 's' the shared { n: round, p: playing, w: places [[device, place, and in a kept
// game id, name]], a: the last ask done of each, d, f: all of it, e: how the last round ended, k: keepVersion }, 'm' about me, 'a' an ask, 't' news.

import { Smooth } from './smooth.js';

const ALL_MS = 1000;            // all of the shared goes this often, whatever changed: what got lost is soon there
const GLIDE = ['x', 'y', 'z'];
export const SPEAKS = 1;        // what is on the way, its version (in the room's info): others can't play along

const json = (v) => JSON.stringify(v ?? null, (key, x) => (typeof x === 'number' && !Number.isInteger(x) ? Math.round(x * 100) / 100 : x));

// game: { begin() the round begins here, ended() it is over: the lobby, playing() are we in one, hosting() we keep it from
// now on, mine() `me` from last time, refuse(newer) the host's game is of another version }
export function createShared({ k, cfg, game }) {
  const every = 1000 / (cfg.rate || 10), delay = every + 60;
  const glide = [...GLIDE, ...(cfg.angles || [])];
  let room = null, round = 0, mine = 0;            // the round that is on (or was the last), and the last I was in
  let ids = new Map();                             // kept games: device -> { id, name }, the player's (a device: what the Room knows)
  let places = new Map(), done = new Map(), asked = 0;       // (asks are counted on from the clock: someone who left and came back has new ones)
  let sent = {}, head = '', sentAt = 0, allAt = 0, end = null;       // the host's: what the others have
  let whole = false;                                                // a guest's: all of it came, so changes make sense
  let me = '', meAt = 0;
  let states = new Map(), smooth = null, last = new Map(), lists = {};
  const now = () => performance.now();
  const context = () => (game.playing() ? mine : 0);
  const keeps = cfg.keep ? cfg.keepVersion || 1 : 0;
  const idOf = (device) => ids.get(device)?.id ?? device;
  const deviceOf = (id) => [...ids].find(([d, w]) => w.id === id && places.has(d))?.[0] ?? id;

  // ------------------------------------------------------------ gliding
  function push(id, v) {
    const t = now(), was = last.get(id);
    // (it stood still a while, and nothing was sent: it goes on from there now, not since then)
    if (was && t - was.t > every * 2) smooth.push(id, was.v, t - every);
    smooth.push(id, v, t);
    last.set(id, { t, v });
  }
  function gliding(id, v) {
    const at = smooth?.sample(id, now()), out = { ...v };
    if (at) for (const key of glide) if (typeof v[key] === 'number' && typeof at[key] === 'number') out[key] = at[key];
    return out;
  }
  const forget = (id) => { smooth.remove(id); last.delete(id); };

  // ------------------------------------------------------------ the host's: sending it
  const read = () => Object.fromEntries(Object.entries(cfg.shared?.(k) || {}).map(([key, v]) => [key, json(v)]));
  const open = (js) => Object.fromEntries(Object.entries(js).map(([key, v]) => [key, JSON.parse(v)]));
  const headOf = () => ({ n: round, p: game.playing() ? 1 : 0, w: keeps ? [...places].map(([d, p]) => [d, p, idOf(d), ids.get(d)?.name || '']) : [...places], a: [...done], ...(keeps ? { k: keeps } : {}) });
  const allOf = () => ({ ...headOf(), f: 1, d: open(read()), ...(end && !game.playing() ? { e: end } : {}) });
  function seat() {
    const here = [room.me, ...room.peers.keys()], on = game.playing();
    if (!on && !keeps) for (const id of [...places.keys()]) if (!here.includes(id)) places.delete(id);
    if (on && cfg.late === false) return;
    for (const id of here) {
      if (places.has(id)) continue;
      if (keeps && known(id, here)) continue;
      const taken = new Set(places.values());
      let p = 0; while (taken.has(p)) p++;
      // (full of players who left this round: the newest takes the place of one of them)
      if (p >= room.max) { const gone = [...places].find(([d]) => !here.includes(d)); if (!gone) continue; p = gone[1]; places.delete(gone[0]); }
      places.set(id, p);
    }
  }
  // A kept game's players go by their own id: whoever was in it before has their place again, on any device. (A second
  // device of someone who is here already is another player: ann~2.) True: they had a place.
  function known(device, here) {
    const who = device === room.me ? room.here.find((e) => e.device === device) : room.peers.get(device), player = who?.player || device;
    const seatOf = (id) => [...places.keys()].find((d) => idOf(d) === id);
    let id = ids.get(device)?.id || player;
    for (let n = 2; here.includes(seatOf(id)); n++) id = `${player}~${n}`;
    const old = seatOf(id), place = places.get(old);
    ids.set(device, { id, name: who?.name || ids.get(old)?.name || '' });
    if (old == null) return false;
    places.delete(old); if (old !== device) ids.delete(old);
    places.set(device, place);
    return true;
  }
  function send(force = false) {
    seat();
    const t = now();
    if (!force && t - sentAt < every) return;
    const js = read(), h = json(headOf()), all = force || t - allAt >= ALL_MS;
    const d = all ? js : Object.fromEntries(Object.entries(js).filter(([key, v]) => sent[key] !== v));
    if (!all && h === head && !Object.keys(d).length) return;
    room.send('s', all ? { ...allOf(), d: open(d) } : { ...headOf(), d: open(d) }, undefined, { live: !force });
    sent = js; head = h; sentAt = t; if (all) allAt = t;
  }

  // ------------------------------------------------------------ a guest's: taking it
  function put(d) {
    for (const name of cfg.moving || []) {
      if (!(name in d)) continue;
      const list = d[name] || {};
      for (const key of Object.keys(lists[name] || {})) if (!(key in list)) forget(`${name}:${key}`);
      for (const [key, v] of Object.entries(list)) push(`${name}:${key}`, v);
      lists[name] = list;
    }
    cfg.take?.(k, d);
  }
  function got(m) {
    if (keeps && m.k !== keeps) { game.refuse((m.k || 0) > keeps); return; }
    places = new Map(m.w); if (keeps) ids = new Map(m.w.map(([d, , id, name]) => [d, { id, name }]));
    done = new Map(m.a); round = m.n;
    if (m.f) whole = true;
    if (!whole) return;
    if (m.p && m.n !== mine) {                                // a round is on, and I'm not in it
      if (!m.f || !places.has(room.me)) return;
      begin(m.n);
      put(m.d);
    } else if (m.p) { if (game.playing()) put(m.d); }
    else if (!game.playing()) put(m.d);
    else if (m.e) put(m.e);                                   // it ended while I couldn't hear it
    else if (m.f) game.ended();                               // whoever hosts now isn't in it: nobody keeps it any more
  }
  function begin(n) {
    round = mine = n; end = null; me = '';
    smooth.clear(); last.clear(); lists = {}; states.clear();
    game.begin();
    if (keeps) cfg.start?.(k, game.mine()); else cfg.start?.(k);
  }

  function run(name, data, i, from) {
    if (i <= (done.get(from) || 0)) return;                   // (sent again, as the host changed: done already)
    done.set(from, i);
    cfg.asks?.[name]?.(k, data, idOf(from));
  }
  function hear({ type, data, from }) {
    if (type === 's') { if (!room.isHost && Array.isArray(data?.w)) got(data); }
    else if (type === 'm') { states.set(from, data); push(from, data.v); }
    else if (type === 'a') { if (room.isHost && data[3] === mine && game.playing()) run(data[0], data[1], data[2], from); }
    else if (type === 't') cfg.news?.[data[0]]?.(k, data[1], idOf(from));
    else if (type === 'leave') { states.delete(from); forget(from); }
    else if (type === 'join') { me = ''; if (room.isHost) { seat(); room.send('s', allOf(), from); } }
    else if (type === 'host') {
      whole = false; me = '';
      if (!data.me) return;
      if (data.snapshot?.w && (!data.snapshot.p || data.snapshot.n === mine)) got(data.snapshot);
      sent = {}; send(true);
      if (keeps && game.playing()) game.hosting();
    }
  }

  const of = (id, place) => {
    if (!room) return { id: 'me', name: k.online?.player?.()?.name || '', place, you: true, host: true, away: false, state: cfg.me?.(k) || null };
    const you = id === room.me, who = you ? room.here.find((e) => e.device === id) : room.peers.get(id), st = states.get(id);
    return { id: idOf(id), name: who?.name || '', color: who?.color, icon: who?.icon, place, you, host: id === room.hostId, away: room.away.has(id),
      state: you ? cfg.me?.(k) || null : st && st.n === context() ? gliding(id, st.v) : null };
  };
  const s = {
    join(r) { s.leave(); room = r; asked = Date.now(); smooth = new Smooth({ delay, angles: cfg.angles || [] }); },
    leave() {
      room = null; round = mine = sentAt = allAt = meAt = 0; places = new Map(); done = new Map(); states = new Map(); last = new Map();
      ids = new Map(); sent = {}; lists = {}; head = me = ''; end = null; whole = false;
    },
    // the host picked Start
    // the host picked Start. saved: a kept game goes on ({ shared, seats }, kept.js)
    start(saved = null) {
      if (saved) { places = new Map(); for (const [id, place, name] of saved.seats) { places.set(id, place); ids.set(id, { id, name }); } }
      seat(); begin(round + 1);
      if (saved) cfg.take?.(k, saved.shared);
      send(true);
    },
    // a kept game: is this its player's second device in it (known())? What they are is the first's to save
    get second() { return !!room && idOf(room.me) !== (room.here.find((e) => e.device === room.me)?.player || room.me); },
    // …as it is saved
    keeps: () => ({ shared: open(read()), seats: [...places].map(([d, p]) => [idOf(d), p, ids.get(d)?.name || '']) }),
    // before going back to the lobby: how the round ended, for whoever hasn't heard
    over() { if (room?.isHost) { send(true); end = open(read()); } me = ''; },
    back() { if (room?.isHost) send(true); },
    snapshot: () => allOf(),
    step() {
      if (!room) return;
      for (const m of room.poll()) { hear(m); if (!room) return; }
      if (room.state !== 'in' || !room.hostId) return;
      if (room.isHost) send();
      const t = now();
      if (t - meAt < every) return;
      const v = cfg.me?.(k);
      if (!v) return;
      const js = json({ n: context(), v });
      if (js === me && t - meAt < ALL_MS) return;
      me = js; meAt = t;
      room.send('m', JSON.parse(js), undefined, { live: true });
    },
    // someone here whose arcade is too old to play along: their name
    behind() { for (const p of room?.peers.values() || []) if (p.speaks !== SPEAKS) return p.name || 'Your friend'; return null; },

    get runs() { return !room || room.isHost; },
    players() {
      if (!room) return [of('me', 0)];
      return [...places].filter(([id]) => id === room.me || room.peers.has(id)).sort((a, b) => a[1] - b[1]).map(([id, p]) => of(id, p));
    },
    others: () => (room ? s.players().filter((p) => !p.you) : []),
    moving(name) {
      if (s.runs) return cfg.shared?.(k)?.[name] || {};
      return Object.fromEntries(Object.entries(lists[name] || {}).map(([key, v]) => [key, gliding(`${name}:${key}`, v)]));
    },
    ask(name, data) {
      if (!cfg.asks?.[name]) throw new Error(`together.asks has no "${name}"`);
      if (!room) { cfg.asks[name](k, data, 'me'); return; }
      const i = ++asked;
      if (room.isHost) run(name, data, i, room.me); else room.send('a', [name, data ?? null, i, mine], 0, { resend: true });
    },
    tell(to, name, data) {
      if (!cfg.news?.[name]) throw new Error(`together.news has no "${name}"`);
      const you = room ? room.me : 'me';
      if (to != null) to = deviceOf(to);
      if (room && to !== you) room.send('t', [name, data ?? null], to ?? undefined);
      if (to == null || to === you) cfg.news[name](k, data, idOf(you));
    },
  };
  return s;
}
