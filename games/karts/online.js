// Kart Rally online (Kart Rally and Kart Rally 3D): up to four friends race in a room on the arcade's server
// (k.online). One phone hosts: it picks the track, starts the race, drives the computer karts and keeps the
// race clock and results. Every phone drives its own kart itself, so your kart answers your buttons at once;
// the others' karts are smoothed between their updates. If the host drops or leaves, another racer's phone
// takes over the race where it was (the kit swaps hosts). The race logic is race.js's; this file is the
// lobby, the messages and who drives what.
//
// Messages: lobby { track, slots, names, code } · start { track, slots, names } (host) · k: your kart (20 a
// second) · rs: the race (state, clock, computer karts, results; host, 20 a second).
// Test: tools/tests/bots/karts-online.mjs.

const SEND = 1 / 20;
const r2 = (v) => Math.round(v * 100) / 100;
// A kart's state on the wire, and back.
const pack = (kt) => [r2(kt.x), r2(kt.y), r2(kt.a), r2(kt.vx), r2(kt.vy), r2(kt.speed), kt.idx, kt.prog, r2(kt.boost), kt.laps.map(r2), kt.done ? 1 : 0, r2(kt.time), r2(kt.lapStart ?? 0), kt.top || 1, kt.baseTop || 1, kt.off ? 1 : 0];
function unpack(kt, p) {
  [kt.x, kt.y, kt.a, kt.vx, kt.vy, kt.speed, kt.idx, kt.prog, kt.boost] = p;
  kt.laps = p[9]; kt.done = !!p[10]; kt.time = p[11]; kt.lapStart = p[12]; kt.top = p[13]; kt.baseTop = p[14]; kt.off = !!p[15];
}

// R: what race.js lends (its state and functions; see the bottom of race.js).
export function createKartsOnline(R) {
  const O = {};
  const on = () => R.s.on;

  // ------------------------------------------------------------ getting in
  O.available = (k) => !!k.online?.available;
  O.host = async (k) => {
    const mine = R.s;
    R.go('connecting');
    try {
      const name = `${(k.online.player()?.name || 'A friend').slice(0, 30)}’s race`;
      const w = await k.online.create({ name, persistent: false, max: 4 });
      const inv = await k.online.invite(w.id);
      if (R.s === mine) await O.enter(k, w.id, inv);
    } catch (e) { O.fail(k, mine, e); }
  };
  O.join = async (k, code = null) => {
    const mine = R.s;
    code ??= await k.online.askCode({ title: 'Join a race', help: 'Scan the host’s code, or type its four words.' });
    if (R.s !== mine) return;
    if (!code) { R.go('online'); return; }
    R.go('connecting');
    try {
      const w = await k.online.join(code);
      if (R.s === mine) await O.enter(k, w.id, null);
    } catch (e) { O.fail(k, mine, e); }
  };
  O.fail = (k, mine, e) => {
    if (R.s !== mine) return;
    const why = e?.code === 'code_invalid' ? 'THAT CODE ISN’T RIGHT, OR THE RACE IS OVER.' : e?.code === 'world_full' ? 'THAT RACE IS FULL.'
      : e?.code === 'offline' || e?.status === 0 ? 'NO CONNECTION TO THE ARCADE’S SERVER.' : `COULDN’T JOIN: ${String(e?.message || e).toUpperCase().slice(0, 40)}`;
    O.close();
    R.go('online');
    R.s.toast = { text: why, t: 5 };
    k.sound.play('die');
  };
  O.enter = async (k, id, invite) => {
    const room = k.online.enter(id, { info: {}, max: 4, handOver: () => O.snapshot() });
    R.s.on = { room, code: invite?.code || null, link: invite?.link || null, slots: {}, names: {}, raw: new Map(), smooth: new k.online.Smooth({ delay: 110, angles: ['a'] }), sendT: 0, lobbyT: 0, rsAt: 0, host: false };
    await room.ready;
    if (R.s.on?.room !== room) return;
    R.go('olobby');
    R.setTrack(R.s.trackIndex);
    k.sound.play('power');
  };
  O.close = () => { const o = on(); if (o) { o.room.leave(); R.s.on = null; R.s.me = 0; } };
  O.leave = (k, why = null) => {
    O.close();
    R.go('title');
    R.setTrack(R.s.trackIndex);
    if (why) { R.s.toast = { text: why, t: 5 }; k.sound.play('die'); }
  };

  // ------------------------------------------------------------ who drives which kart
  const me = () => on().room.me;
  const humans = () => Object.values(on().slots);
  // The host's lobby: slots in the order players came, the host first.
  function hostSlots() {
    const o = on(), r = o.room;
    const ids = [r.me, ...[...r.peers.keys()].filter((d) => d !== r.me)].slice(0, 4);
    o.slots = Object.fromEntries(ids.map((d, i) => [d, i]));
    o.names = Object.fromEntries(ids.map((d, i) => [i, (d === r.me ? r.here.find((e) => e.device === d)?.name : r.peers.get(d)?.name || '').toUpperCase().slice(0, 8) || `P${i + 1}`]));
  }
  // The karts for a race: the players in their slots, the computer in the rest.
  function karts() {
    const o = on(), base = R.makeKarts(true), taken = new Set(humans());
    return base.map((kt, i) => (taken.has(i)
      ? { ...kt, ai: false, top: 1, baseTop: 1, name: o.names[i] || `P${i + 1}`, color: R.DRIVERS[i].color }
      : { ...kt, ...R.DRIVERS[i === 0 ? 3 : i], ai: true, baseTop: R.DRIVERS[i === 0 ? 3 : i].top, name: R.DRIVERS[i === 0 ? 3 : i].name, color: R.DRIVERS[i].color }));
  }
  function lobbyMsg() { const o = on(); return { track: R.s.trackIndex, slots: o.slots, names: o.names, code: o.code, link: o.link }; }
  O.pickTrack = () => { if (on()?.host) on().room.send('lobby', lobbyMsg()); };
  O.canStart = () => on()?.host && Object.keys(on().slots).length >= 2;
  O.start = (k) => {
    const o = on();
    if (!O.canStart()) { k.sound.play('bump'); return; }
    hostSlots();
    o.room.send('start', lobbyMsg());
    begin(k);
  };
  function begin(k) {
    const o = on();
    o.raw.clear(); o.smooth.clear();
    o.final = null;
    R.s.me = o.slots[me()] ?? -1;
    R.startRace(k);
    R.s.karts = karts();
    R.s.karts.forEach((kt) => { kt.baseTop = kt.baseTop || kt.top || 1; });
    if (R.s.me < 0) R.s.me = 0;                      // here too late for a kart: watch the first one
    o.watching = !(me() in o.slots);
    R.s.camA = R.s.karts[R.s.me].a;
    k.sound.play('start');
  }
  O.toLobby = () => { R.go('olobby'); R.setTrack(R.s.trackIndex); if (on()?.host) on().room.send('lobby', lobbyMsg()); };

  // ------------------------------------------------------------ every step
  // Returns true when it handled the step (the race), false to let race.js run its menus.
  O.update = (k, dt) => {
    const o = on(), r = o.room;
    for (const m of r.poll()) got(k, m);
    if (!R.s.on) return true;                         // left while reading
    if (r.state === 'closed') { O.leave(k, 'THE RACE IS OVER: THE ROOM CLOSED.'); return true; }
    if (o.host && ['olobby', 'results'].includes(R.s.state) && (o.lobbyT -= dt) <= 0) {
      o.lobbyT = 1;
      if (R.s.state === 'olobby') hostSlots();
      r.send('lobby', lobbyMsg());
      if (R.s.state === 'results') r.send('rs', raceMsg());       // (anyone who missed the end still gets it)
    }
    if (R.s.state !== 'countdown' && R.s.state !== 'race') return false;
    race(k, dt);
    return true;
  };

  const raceMsg = () => {
    const s = R.s;
    return { state: s.state, count: r2(s.count), time: r2(s.time), ai: s.karts.map((kt, i) => (kt.ai ? [i, pack(kt)] : null)).filter(Boolean), final: s.final || null };
  };
  function race(k, dt) {
    const o = on(), s = R.s;
    // remote karts: other players' (and, on a guest, the computer's) come from their phones
    s.karts.forEach((kt, i) => { kt.remote = i !== s.me || o.watching ? !(o.host && kt.ai) : false; });
    const ctrls = [];
    if (!o.watching) ctrls[s.me] = R.readInput(k);
    R.step(dt, ctrls, k);
    R.localFinish(k);
    // the others, a moment behind so they move smoothly
    const now = performance.now();
    s.karts.forEach((kt, i) => {
      if (!kt.remote) return;
      const raw = o.raw.get(i);
      if (raw) { const keep = { x: kt.x, y: kt.y, a: kt.a }; unpack(kt, raw); Object.assign(kt, keep); }
      const v = o.smooth.sample(i, now);
      if (v) { kt.x = v.x; kt.y = v.y; kt.a = v.a; }
    });
    if (o.host) hostRace(k);
    if (o.host && s.state === 'results') o.sendT = 0;            // the end goes out at once
    if ((o.sendT -= dt) <= 0) {
      o.sendT = SEND;
      if (!o.watching) o.room.send('k', { i: s.me, p: pack(s.karts[s.me]) });
      if (o.host) o.room.send('rs', raceMsg());
    }
    if (s.state === 'results') { R.raceDone(k); return; }
  }
  // The host ends the race for everyone once every player is over the line (or the first has waited long).
  function hostRace() {
    const s = R.s;
    if (s.state !== 'race') return;
    const hs = s.karts.filter((kt) => !kt.ai);
    if (s.firstDone == null && hs.some((kt) => kt.done)) s.firstDone = s.time;
    if (s.allDone == null && (hs.every((kt) => kt.done) || (s.firstDone != null && s.time - s.firstDone > R.WAIT_SECS))) s.allDone = s.time;
    if (s.allDone != null && s.time - s.allDone > 2.5) { s.state = 'results'; s.final = R.ranking().map((kt) => s.karts.indexOf(kt)); }
  }

  // ------------------------------------------------------------ what comes in
  function got(k, m) {
    const o = on(), s = R.s, d = m.data;
    if (!o) return;
    switch (m.type) {
      case 'host':
        o.host = d.me;
        if (d.me) {
          if (d.snapshot) O.restore(d.snapshot);
          // the race goes on here now: this phone drives the computer karts from where they were
          if (s.state === 'race' || s.state === 'countdown') {
            for (const [i, raw] of o.raw) if (s.karts[i]?.ai) unpack(s.karts[i], raw);
            for (const [d2, i] of Object.entries(o.slots)) if (!o.room.here.some((e) => e.device === d2) && s.karts[i]) takeOver(s.karts[i]);
          } else hostSlots();
          o.room.send('lobby', lobbyMsg());
        }
        return;
      case 'join':
        if (o.host && s.state === 'olobby') { hostSlots(); o.room.send('lobby', lobbyMsg()); }
        return;
      case 'leave':
        // a player gone mid-race: the computer drives their kart home
        // (a guest keeps the slot: whoever hosts next gives the kart to the computer)
        if (o.slots[m.from] != null && (s.state === 'race' || s.state === 'countdown')) { const kt = s.karts[o.slots[m.from]]; if (kt && o.host) takeOver(kt); }
        else delete o.slots[m.from];
        if (o.host && s.state === 'olobby') { hostSlots(); o.room.send('lobby', lobbyMsg()); }
        return;
      case 'end': O.leave(k, d?.reason === 'owner_away' ? 'THE OWNER LEFT.' : 'THE RACE IS OVER.'); return;
      case 'lobby':
        if (o.host) return;
        o.slots = d.slots; o.names = d.names; o.code = d.code || o.code; o.link = d.link || o.link;
        if (s.state === 'olobby' && d.track !== s.trackIndex) R.setTrack(d.track);
        return;
      case 'start':
        if (o.host) return;
        o.slots = d.slots; o.names = d.names;
        if (d.track !== s.trackIndex) R.setTrack(d.track);
        begin(k);
        return;
      case 'k':
        if (d.i === s.me && !o.watching) return;
        o.raw.set(d.i, d.p);
        o.smooth.push(d.i, { x: d.p[0], y: d.p[1], a: d.p[2] });
        return;
      case 'rs':
        if (o.host || (s.state !== 'race' && s.state !== 'countdown')) return;   // (in the lobby again: an old one)
        o.rsAt = performance.now();
        if (s.state === 'countdown' && d.state === 'race') { s.count = 0; }
        if (d.state === 'countdown' && s.state === 'countdown') s.count = d.count;
        if (Math.abs(s.time - d.time) > 0.3) s.time = d.time;
        for (const [i, p] of d.ai) { o.raw.set(i, p); o.smooth.push(i, { x: p[0], y: p[1], a: p[2] }); if (s.karts[i]) s.karts[i].ai = true; }
        if (d.state === 'results') { s.state = 'results'; s.final = d.final; R.raceDone(k); }
        return;
    }
  }
  function takeOver(kt) { Object.assign(kt, { ai: true, remote: false, lane: 0, top: 0.9, baseTop: 0.9 }); }

  // ------------------------------------------------------------ handing over
  O.snapshot = () => {
    const s = R.s;
    return { state: s.state, count: s.count, time: s.time, firstDone: s.firstDone, allDone: s.allDone, final: s.final || null, karts: s.karts.map((kt, i) => [i, kt.ai ? 1 : 0, pack(kt)]) };
  };
  O.restore = (snap) => {
    const s = R.s, o = on();
    if (!['countdown', 'race'].includes(snap.state) || !['countdown', 'race'].includes(s.state)) return;
    Object.assign(s, { count: snap.count, time: snap.time, firstDone: snap.firstDone, allDone: snap.allDone });
    for (const [i, ai, p] of snap.karts) if (ai && s.karts[i]) { s.karts[i].ai = true; unpack(s.karts[i], p); o.raw.set(i, p); }
  };

  // ------------------------------------------------------------ the screens
  O.screen = (k, color) => {
    const s = R.s, o = on(), small = { size: 8, color: '#8a93a8' };
    if (s.state === 'online') {
      return { title: 'ONLINE', color, back: () => R.go('title'), rows: O.available(k) ? [
        { text: 'HOST A RACE', act: () => O.host(k) },
        { text: 'JOIN WITH A CODE', act: () => O.join(k) },
        { text: 'Up to four friends anywhere, over the internet.', ...small },
        { text: 'The host shares a code; friends scan or type it.', ...small },
      ] : [{ text: 'Online races need the arcade online.', ...small }, { text: 'Open it with a connection first.', ...small }] };
    }
    if (s.state === 'connecting') return { title: 'ONLINE', color, back: () => O.leave(k), rows: [{ text: 'CONNECTING…', flash: true }] };
    if (s.state !== 'olobby' || !o) return null;
    const host = o.host, n = Object.keys(o.slots).length;
    const names = Object.entries(o.names).map(([i, nm]) => (Number(i) === o.slots[me()] ? `${nm} (YOU)` : nm)).join(' · ');
    return { title: 'ONLINE RACE', color, back: () => O.leave(k), rows: [
      host ? { text: `◀  ${R.T.name}  ▶`, color: '#e6e9ef', change: (d) => R.pickTrack(k, d) } : { text: R.T.name, color: '#e6e9ef' },
      { text: o.code ? `CODE  ${o.code.toUpperCase()}` : 'CODE …', size: 9, color: '#ffd34d' },
      o.code ? { text: 'SHOW CODE', act: () => k.online.showInvite(o.code, { link: o.link || o.code, title: 'Race with me', help: 'Scan this with the arcade (Kart Rally → Online → Join), or type the words.' }) } : { text: '' },
      { text: names || '…', size: 8, color: '#9fc3ff' },
      host ? { text: n >= 2 ? 'START RACE' : 'WAITING FOR A FRIEND…', act: () => O.start(k) } : { text: 'WAITING FOR THE HOST TO START', color: '#8a93a8', flash: true },
      { text: 'LEAVE', act: () => O.leave(k) },
    ] };
  };
  return O;
}
