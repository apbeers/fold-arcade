// Playing together, what is in the game itself: everyone sees the same, without the game sending a single message. The
// game says three things in its `together` (kit/together.js has the rest: inviting, the lobby, errors), and plays:
//
//   me: () => ({ x, y }),          about you: sent to the others, who see you glide between two of them
//   shared: () => ({ dots, score }),   everyone's: one phone, the host, keeps it. Read on that one, plain JSON
//   take(k, d) {},                 on the others: put it in your game. d: what changed of it (at first all of it)
//   asks: { got(k, i, from) {} },  what a player may ask of it: runs on the host's phone, once; what it changes in the
//                                  shared, everyone sees
//   start(k) {},                   a round begins, on everyone's phone (then `take`). Someone who comes in later starts too
//   optional:
//   lobby(k) {},                   you're in the lobby: as you come in, and after a round
//   late: false                    who comes in while a round is on waits in the lobby for the next (their place is kept
//                                  if they were in it)
//   news: { boom(k, d, from) {} }  what tell() says to a player: a hit, a sound
//   moving: ['foes']               those of the shared that move, each under a name of its own: { f1: { x, y } }
//   angles: ['a'], rate: 10        which values of `me` and the moving are angles; how often they are sent, a second
//
//   k.together.ask('got', i)       from anyone, the host too, and playing alone: the same line everywhere
//   k.together.runs                this phone keeps the shared: it moves the foes, counts the time (true when you're alone)
//   k.together.others()            the other players [{ id, name, color, icon, place, away, state }]: state is their `me`,
//                                  a moment ago (null: not known yet). place: 0, 1, 2…, theirs for the whole round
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
// On the way (a Room, online.js): 's' the shared { n: round, p: playing, w: places, a: the last ask done of each, d,
// f: all of it, e: how the last round ended }, 'm' about me, 'a' an ask, 't' news.

import { Smooth } from './smooth.js';

const ALL_MS = 1000;            // all of the shared goes this often, whatever changed: what got lost is soon there
const GLIDE = ['x', 'y', 'z'];
export const SPEAKS = 1;        // what is on the way, its version (in the room's info): others can't play along

const json = (v) => JSON.stringify(v ?? null, (key, x) => (typeof x === 'number' && !Number.isInteger(x) ? Math.round(x * 100) / 100 : x));

// game: { begin() the round begins here, ended() it is over: the lobby, playing() are we in one }
export function createShared({ k, cfg, game }) {
  const every = 1000 / (cfg.rate || 10), delay = every + 60;
  const glide = [...GLIDE, ...(cfg.angles || [])];
  let room = null, round = 0, mine = 0;            // the round that is on (or was the last), and the last I was in
  let places = new Map(), done = new Map(), asked = 0;       // (asks are counted on from the clock: someone who left and came back has new ones)
  let sent = {}, head = '', sentAt = 0, allAt = 0, end = null;       // the host's: what the others have
  let whole = false;                                                // a guest's: all of it came, so changes make sense
  let me = '', meAt = 0;
  let states = new Map(), smooth = null, last = new Map(), lists = {};
  const now = () => performance.now();
  const context = () => (game.playing() ? mine : 0);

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
  const headOf = () => ({ n: round, p: game.playing() ? 1 : 0, w: [...places], a: [...done] });
  const allOf = () => ({ ...headOf(), f: 1, d: open(read()), ...(end && !game.playing() ? { e: end } : {}) });
  function seat() {
    const here = [room.me, ...room.peers.keys()], on = game.playing();
    if (!on) for (const id of [...places.keys()]) if (!here.includes(id)) places.delete(id);
    if (on && cfg.late === false) return;
    for (const id of here) {
      if (places.has(id)) continue;
      const taken = new Set(places.values());
      let p = 0; while (taken.has(p)) p++;
      // (full of players who left this round: the newest takes the place of one of them)
      if (p >= room.max) { const gone = [...places].find(([d]) => !here.includes(d)); if (!gone) continue; p = gone[1]; places.delete(gone[0]); }
      places.set(id, p);
    }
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
    places = new Map(m.w); done = new Map(m.a); round = m.n;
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
    cfg.start?.(k);
  }

  function run(name, data, i, from) {
    if (i <= (done.get(from) || 0)) return;                   // (sent again, as the host changed: done already)
    done.set(from, i);
    cfg.asks?.[name]?.(k, data, from);
  }
  function hear({ type, data, from }) {
    if (type === 's') { if (!room.isHost && Array.isArray(data?.w)) got(data); }
    else if (type === 'm') { states.set(from, data); push(from, data.v); }
    else if (type === 'a') { if (room.isHost && data[3] === mine && game.playing()) run(data[0], data[1], data[2], from); }
    else if (type === 't') cfg.news?.[data[0]]?.(k, data[1], from);
    else if (type === 'leave') { states.delete(from); forget(from); }
    else if (type === 'join') { me = ''; if (room.isHost) { seat(); room.send('s', allOf(), from); } }
    else if (type === 'host') {
      whole = false; me = '';
      if (!data.me) return;
      if (data.snapshot?.w && (!data.snapshot.p || data.snapshot.n === mine)) got(data.snapshot);
      sent = {}; send(true);
    }
  }

  const of = (id, place) => {
    if (!room) return { id: 'me', name: k.online?.player?.()?.name || '', place, you: true, host: true, away: false, state: cfg.me?.(k) || null };
    const you = id === room.me, who = you ? room.here.find((e) => e.device === id) : room.peers.get(id), st = states.get(id);
    return { id, name: who?.name || '', color: who?.color, icon: who?.icon, place, you, host: id === room.hostId, away: room.away.has(id),
      state: you ? cfg.me?.(k) || null : st && st.n === context() ? gliding(id, st.v) : null };
  };
  const s = {
    join(r) { s.leave(); room = r; asked = Date.now(); smooth = new Smooth({ delay, angles: cfg.angles || [] }); },
    leave() {
      room = null; round = mine = sentAt = allAt = meAt = 0; places = new Map(); done = new Map(); states = new Map(); last = new Map();
      sent = {}; lists = {}; head = me = ''; end = null; whole = false;
    },
    // the host picked Start
    start() { seat(); begin(round + 1); send(true); },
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
      if (room && to !== you) room.send('t', [name, data ?? null], to ?? undefined);
      if (to == null || to === you) cfg.news[name](k, data, you);
    },
  };
  return s;
}
