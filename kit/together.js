// Playing together, the same in every game: invite a friend or join one, a lobby with who's here, and what's said
// when something goes wrong. The kit owns the room and these screens (pages of k.menu, so they have the game's
// theme, and work by touch, keys and controller); the game says what is played. In the game module:
//
//   together: {
//     what: 'race', max: 4,          a word for it ("Ann's race"), and how many can play
//     rows: (k) => [items],          the lobby's own rows, as menu items (the track). k.together.host: am I the host?
//     ready: (k) => true,            may the host start (once a friend is here)? Or the words why not
//     startLabel: 'Start race',
//     me, shared, take, asks, start  what everyone sees, and what they may ask: kit/shared.js keeps it the same on all phones,
//     keep: true,                    …and it can be gone on with another day, by whoever of them comes (kit/kept.js)
//   }                                with k.together.ask, runs, others, players, moving, tell and lobby. No messages to write
//   Two phones in lockstep: lockstep: true. join(k, link) gets a link (duo.js); start(k, link) returns what both
//   phones begin with, and begin(k, link, data) runs on both; message(k, m): what link.send(m) sent in the lobby.
//   The kit calls the game's init when a room is joined or left: it drops anything online, back to the title.
//
//   k.together.open()    "Play a friend" on the game's title (only if k.together.available)
//   k.together.leave()   out of the room, back to the title (also in the pause menu)
//   k.together.join(w)   into a friend's game ({ id, name }). The kit does it for k.launch.world and scanned invites
//   k.together.on        in a room (keep your own game's save() quiet while it is);  .host;  .room;  .link;  .busy  joining, in the lobby or playing
//
//   k.together.reach     true when there's a connection to play over;  .words  WORDS;  .why(error, what)  whyOf: for a game
//                        that plays online by itself (k.online) and says so in the same words
//
// whyOf(error, what) says any online error in plain words, isOffline(error) if it's the connection: the screens
// here, the scanner, the friends strip and Cragmoor (which draws its own menus) all use them, and WORDS.

import { duoLink } from './duo.js';
import { createShared, SPEAKS } from './shared.js';
import { createKept } from './kept.js';

export const WORDS = {
  offline: 'Playing together needs the internet. Check your connection and try again.',
  cantReach: 'Can’t reach the others. Trying again…',
  noAnswer: 'Your friend’s phone didn’t answer. Try again.',
  alone: (name) => `${name || 'Everyone else'} left. You’re alone here`,
};
export const isOffline = (e) => !!(e?.offline || e?.status === 0 || ['off', 'offline'].includes(e?.code) || (typeof navigator !== 'undefined' && navigator.onLine === false));
export function whyOf(e, what = 'game') {
  if (isOffline(e)) return WORDS.offline;
  return {
    code_invalid: 'That code isn’t active any more. Ask your friend for a new one.',
    code_expired: 'That code isn’t active any more. Ask your friend for a new one.',
    world_full: `That ${what} is full.`,
    not_found: `That ${what} isn’t there any more.`,
    owner_away: 'Your friend isn’t there now. Ask them to open it, then try again.',
    host_left: `The ${what} ended: your friend left.`,
    no_answer: WORDS.noAnswer,
    rate_limited: 'Too many tries. Wait a minute, then try again.',
    removed: `You were taken out of this ${what}.`,
    deleted: `That ${what} isn’t there any more.`,
    not_latest: `Couldn’t get the newest of this ${what}. Nothing is lost: try again in a moment.`,
    newer_save: `This ${what} was played on a newer arcade. Close the arcade, open it again, then try again.`,
    unread_save: `This ${what} didn’t open. It’s kept as it is: try again after the next update.`,
  }[e?.code] || 'Couldn’t connect. Try again in a moment.';
}

const TROUBLE_MS = 2000;      // a hiccup shorter than this isn't worth a word
const LOOK_MS = 4000;         // the list of kept games is looked up again this long after the last answer

export function createTogether({ k, cfg, restart = () => {}, resume = () => false, send = () => {}, saving = () => true }) {
  const what = cfg?.what || 'game';
  let at = null;              // null | 'choose' | 'connecting' | 'lobby' | 'playing'
  let turn = 0;               // a newer try (or a cancel) makes an older one's answers late: they're dropped
  let canStart = false;       // (the highlight goes to Start as it becomes ready)
  const kept = cfg?.lockstep ? null : createKept({ k, cfg });       // (a game that can be gone on with another day)
  let opening = false;        // …its newest copy is being read
  let ahead = false;          // …played before: on with it, no questions, as soon as this phone hosts (or whoever does has begun)
  const shared = cfg && !cfg.lockstep ? createShared({ k, cfg, game: {
    begin: () => { kept?.begin(); t.play(); }, playing: () => at === 'playing', mine: () => kept.mine(), hosting: () => t.save(),
    refuse: (newer) => out('choose', newer ? whyOf({ code: 'newer_save' }, what) : `Your friend has an older arcade. Ask them to close it, open it again, and start the ${what} again.`),
    ended: () => { k.notice(`That ${what} is over.`); t.lobby(); },
  } }) : null;
  let error = null, room = null, link = null, others = new Map(), badAt = 0, bad = null;

  const t = {
    get available() { return !!cfg && !!k.online?.available; },
    get reach() { return !!k.online?.available && !isOffline(); },
    words: WORDS, why: whyOf,
    get busy() { return !!at && at !== 'choose'; },
    get on() { return !!room; },
    get host() { return !!room?.isHost; },
    get room() { return room; },
    get link() { return link; },
    get at() { return at; },
    what,
    // the kept game this is, once there is something to go on with: { id, name, line }, or null
    get kept() { return room && kept?.on && (kept.played || at === 'playing') ? { id: kept.id, name: kept.name, line: kept.line } : null; },
    get keeps() { return !!kept; },
    // Kept as it is now (the kit's autosave, and before leaving): your own part, and on the host's phone what is shared. A
    // host that lost its connection to the others doesn't: one of them goes on with it.
    save() {
      if (!kept?.on || at !== 'playing' || !saving() || ['deleted', 'removed'].includes(room?.reason)) return;
      if (!shared.second) kept.saveMine(cfg.me?.(k));
      if (room.isHost && (room.inside || !room.peers.size || room.reason === 'owner_away')) kept.save(shared.keeps());
    },
    open() { error = null; at = 'choose'; show(); look(); },
    invite: () => enter(null),
    join: (world) => enter(world),
    play() { at = 'playing'; k.menu.close(); },
    lobby() { if (!room) return; t.save(); shared?.over(); at = 'lobby'; shared?.back(); cfg.lobby?.(k); if (link?.ls) { link.queue.unshift(...link.ls.rest()); link.ls = null; } show(); },
    leave() { out(null); },
    step,
    // the game itself (shared.js)
    get runs() { return shared ? shared.runs : true; },
    ask: (name, data) => shared.ask(name, data),
    tell: (to, name, data) => shared.tell(to, name, data),
    players: () => shared?.players() || [],
    others: () => shared?.others() || [],
    moving: (name) => shared.moving(name),
  };

  // The kept games, looked up again while their page is open: one look can fail, or come before this phone has caught up.
  let lookAt = Infinity;
  async function look(again = false) {
    if (!kept) return;
    lookAt = Infinity;
    await kept.load(() => { if (at === 'choose') k.menu.refresh(); }, again);
    lookAt = Date.now() + LOOK_MS;
  }

  // ------------------------------------------------------------ in and out
  async function enter(world) {
    drop();
    const mine = ++turn, late = () => mine !== turn;
    restart();
    error = null; at = 'connecting';
    const fell = (e) => { if (!late()) out('choose', whyOf(e, what)); };
    // (into the room: a wait like any other (going.js); then the lobby, which waits as long as it takes)
    const r = await k.going.to({ title: 'Play together', what: 'together', words: 'Connecting…', atOnce: true, secs: 14,
      failed: (e) => { fell(e); }, stopped: (why) => { if (why === 'cancelled' && !late()) out('choose'); },
      run: async (g) => {
      let id = world?.id, name = world?.name, code = null;
      if (!world) {
        name = `${(k.online.player()?.name || 'A friend').slice(0, 30)}’s ${what}`;
        if (kept) {
          await kept.load();
          const spare = await kept.spare();
          name = spare?.name || kept.newName(name); id = spare?.uuid || k.worlds.newId();
          if (!spare) { await k.online.create({ id, name, persistent: true, max: cfg.max || 2 }); k.worlds.name(id, name); }
        } else id = (await k.online.create({ name, max: cfg.max || 2 })).id;
        code = await k.online.invite(id);
        if (late()) return null;
        g.alive();
      }
      if (world && kept) {                        // (anyone in it may invite)
        code = await k.online.invite(id).catch(() => null);
        name ||= (await k.online.world(id).catch(() => null))?.name;
        if (late()) return null;
      }
      const r = room = k.online.enter(id, { max: cfg.max || 2, name, code, info: shared ? { speaks: SPEAKS } : {}, handOver: () => shared?.snapshot(),
        role: cfg.lockstep ? (world ? 'guest' : 'host') : null });
      await r.ready;
      if (kept) { g.alive(); await kept.enter(id, name); if (late()) return null; }
      return r;
    } });
    if (!r || late()) return;
    try {
      at = 'lobby'; show();
      if (cfg.lockstep) {
        const l = await duoLink(r);
        if (late()) return;
        link = l; k.sound.play('power');
        cfg.join?.(k, l);
      } else { shared.join(r); cfg.lobby?.(k); }
      k.menu.refresh();
      ahead = !!world && !!kept?.played && cfg.late !== false;
    } catch (e) { fell(e); }
  }
  function drop() {
    turn++; ahead = false;
    if (at === 'connecting') k.going.stop();
    if (room) t.save();
    link?.close(); room?.leave(); shared?.leave(); kept?.leave();
    room = link = null; others = new Map(); trouble(null);
  }
  // Out of the room. next: the page to show (null: the game's title); why: what happened, if it wasn't your choice.
  function out(next, why = null) {
    drop();
    k.menu.close();
    restart();
    at = null;
    if (why) k.sound.play('die');
    if (resume()) { if (why) k.notice(why, { tone: 'warn', ms: 6000 }); return; }    // back in your own game, as it was
    if (next) { error = why; at = next; show(); }
  }

  // ------------------------------------------------------------ every step
  function step() {
    if (at === 'connecting') return;
    if (at && at !== 'playing' && !k.menu.page()?.together && !k.menu.page()?.confirm) { if (at === 'choose') at = null; else show(); }   // (closed)
    if (at === 'choose' && Date.now() >= lookAt) look(true);
    if (!room) return;
    if (room.state === 'closed' || link?.closed) { const [one] = others.values(); out('choose', room.reason === 'offline' || !one ? whyOf({ code: room.reason || 'host_left' }, what) : `${one} left.`); return; }
    // who's here: said once play has begun (the lobby shows them)
    const now = new Map(room.here.filter((p) => p.device !== room.me).map((p) => [p.device, p.name]));
    for (const [d, a] of room.away) now.set(d, a.e.name);        // (its connection dropped: it may be back)
    if (at === 'playing' && others.size && !now.size) k.notice(WORDS.alone([...others.values()].at(-1)), { tone: 'warn', ms: 6000 });
    others = now;
    trouble(!room.inside || room.silent ? WORDS.cantReach
      : room.away.size || (at === 'playing' && link?.ls?.stalled > 1) ? `Waiting for ${[...room.away.values()].map((a) => a.e.name).join(' and ') || [...others.values()][0] || 'your friend'}…`
        : link?.ls?.desync != null && at === 'playing' ? 'The two phones don’t match any more. Leave, then start again.' : null);
    shared?.step();
    if (!room) return;
    if (at === 'playing') ahead = false;
    if (ahead && at === 'lobby' && room.isHost && (!cfg.ready || cfg.ready(k) === true)) { ahead = false; start(); }
    if (at === 'lobby' && link) read();
    if (at === 'lobby' && k.menu.page()?.together) {
      const i = k.menu.items().findIndex((it) => it.pick === start);
      if (i >= 0 && !canStart) k.menu.focus = i;
      canStart = i >= 0;
    }
  }
  // Something's wrong with the connection: said after a moment, for as long as it lasts.
  function trouble(text) {
    if (!text) { badAt = 0; bad?.close?.(); bad = null; return; }
    badAt ||= Date.now();
    if (Date.now() - badAt < TROUBLE_MS || bad?.said === text) return;
    bad?.close?.();
    bad = { ...k.notice(text, { tone: 'warn', id: 'together', sticky: true }), said: text };
  }
  // Two phones, in the lobby: the host's start, and what the games tell each other.
  function read() {
    const ms = link.receive();
    for (let i = 0; i < ms.length; i++) {
      const m = ms[i];
      if (m?.t === 'start' && !link.isHost) { link.queue.unshift(...ms.slice(i + 1)); begin(m); return; }   // (what came with it is the new game's)
      if (m?.t && m.t !== 'bye') cfg.message?.(k, m);
    }
  }
  function start() {
    if (kept) { goOn(); return; }
    if (!link) { shared.start(); return; }
    const data = { t: 'start', ...cfg.start(k, link) };
    link.send(data);
    begin(data);
  }
  // A kept game goes on from the newest save there is: read again now, as someone may have played since the lobby opened.
  async function goOn() {
    if (opening) return;
    const mine = turn, still = () => mine === turn && at === 'lobby' && !!room?.isHost;
    opening = true; k.menu.refresh();
    try {
      const saved = await kept.latest();
      if (!still()) return;
      try { shared.start(saved); } catch (e) { console.warn('a kept game didn’t start, and is left as it is', e); at = 'lobby'; throw Object.assign(new Error('take'), { code: 'unread_save' }); }
    } catch (e) { if (mine === turn && room) { if (e.code === 'not_latest') k.notice(whyOf(e, what), { tone: 'warn', ms: 6000 }); else out('choose', whyOf(e, what)); } }
    finally { opening = false; k.menu.refresh(); }
  }
  function begin(data) { t.play(); cfg.begin(k, link, data); }

  // ------------------------------------------------------------ the screens
  function show() {
    if (k.menu.page()?.together) k.menu.replace(page); else if (k.menu.open) k.menu.push(page); else k.menu.show(page);
  }
  const note = (label) => ({ label, kind: 'note' });
  function page() {
    const p = at === 'lobby' && room ? lobbyPage()
      : { title: 'Play together', warn: error, items: [
        ...(kept?.rows() || []).map((r) => ({ label: r.name, sub: r.sub, pic: r.picture, pick: () => enter({ id: r.uuid, name: r.name }), more: { label: '✕', name: 'Remove', pick: () => remove(r) } })),
        { label: 'Invite a friend', sub: kept?.rows().length ? `To a new ${what}` : 'They scan your code', main: !kept?.rows().length, pick: () => enter(null) },
        { label: 'Join a friend', sub: 'Scan their code', pick: () => k.scan() },
        note(kept ? `Everyone plays on their own phone. The ${what} is kept: go on with it any day.` : 'Everyone plays on their own phone, anywhere.'),
      ] };
    return { ...p, together: true };
  }
  // Whose it is, who else loses it and how to undo it: the platform's words for any world (k.worlds.losing)
  async function remove(r) {
    const w = await k.worlds.losing(r.id);
    if (at === 'choose') k.menu.confirm({ title: w.title, text: w.text, yes: w.verb, no: 'Keep it', danger: true, go: () => kept.remove(r.id).then(() => k.menu.refresh()) });
  }
  function lobbyPage() {
    const people = room.here.map((p) => ({ name: p.name, color: p.color, icon: p.icon, you: p.device === room.me, host: p.device === room.hostId }));
    const hostName = people.find((p) => p.host)?.name || 'your friend', alone = people.length < 2, linking = cfg.lockstep && !link;
    const old = shared?.behind();
    const waiting = opening ? 'Opening…' : alone && !kept ? 'Waiting for a friend…' : linking ? 'Connecting…' : old ? `${old} has an older arcade` : null;
    const ready = waiting ? false : cfg.ready ? cfg.ready(k) : true;
    const full = people.length >= (cfg.max || 2);
    return {
      title: room.isHost ? `Your ${what}` : `${hostName}’s ${what}`,
      code: full ? null : room.code,
      people,
      items: [
        ...(linking ? [] : cfg.rows?.(k) || []),
        room.isHost ? (ready === true ? { label: kept?.played ? 'Continue' : cfg.startLabel || 'Start', main: true, pick: start } : { label: waiting || ready, off: true })
          : note(linking ? 'Connecting…' : old ? `${old} has an older arcade` : `Waiting for ${hostName} to start…`),
        ...(old ? [note(`${old}: close the arcade, open it again, and join again`)] : []),
        ...(room.code && !full ? [{ label: 'Send the invite', pick: () => send({ ...room.code, name: room.name }) }] : []),
      ],
      back: () => (alone ? out('choose') : k.menu.confirm({ title: `Leave this ${what}?`, yes: 'Leave', no: 'Stay', danger: true, go: () => out('choose') })),
    };
  }
  return t;
}
