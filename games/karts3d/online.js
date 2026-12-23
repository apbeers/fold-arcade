// Kart Rally 3D with friends: up to four, on everything the kit has for it (kit/shared.js: `together` in race.js is
// made here). Every phone drives its own kart, so it answers its buttons at once. One phone, the host, keeps the
// clock, the computer's karts and the results; if it leaves, the kit moves that to another racer's phone. A kart whose
// player has gone is driven home by the computer, and given back if they return. The race itself is race.js's.
//
// Tests: tests/online.mjs (three phones, quick), tests/slow/online.cjs (real pages and server).

const round = (v) => Math.round(v * 100) / 100;
const KART = ['x', 'y', 'a', 'vx', 'vy', 'speed', 'idx', 'prog', 'boost', 'laps', 'done', 'time', 'lapStart', 'top', 'baseTop', 'off'];
const pack = (kt) => Object.fromEntries(KART.map((key) => [key, kt[key]]));

// R: what race.js lends (its state and functions; see the bottom of race.js).
export function createKartsOnline(R) {
  const O = {};
  const racing = () => R.s.state === 'countdown' || R.s.state === 'race';
  const driving = (kt, ai) => Object.assign(kt, ai ? { ai, lane: 0, top: 0.9, baseTop: 0.9 } : { ai, top: 1, baseTop: 1 });

  // The karts of a race: the players in their places, the computer in the rest.
  function karts(k) {
    const here = new Map(k.together.players().map((p) => [p.place, p]));
    return R.makeKarts(true).map((kt, i) => {
      const p = here.get(i), d = R.DRIVERS[i || 3], color = R.DRIVERS[i].color;
      return p ? { ...driving(kt, false), name: p.name.toUpperCase().slice(0, 8) || `P${i + 1}`, color }
        : { ...kt, ...d, ai: true, baseTop: d.top, color };
    });
  }

  O.together = {
    what: 'race', max: 4, startLabel: 'Start race', late: false, rate: 20,
    rows: (k) => [k.together.host ? { label: 'Track', value: R.T.name, change: (d) => R.pickTrack(k, d) } : { label: `Track: ${R.T.name}`, kind: 'note' }],
    ready: (k) => k.together.players().length >= 2 || 'Waiting for a friend…',
    lobby(k) {
      R.s.on = true;
      R.s.me = 0;
      R.go('olobby');
      R.setTrack(R.s.trackIndex);
      k.sound.play('power');
    },
    start(k) {
      const s = R.s;
      s.me = k.together.players().find((p) => p.you).place;
      R.startRace(k);
      s.karts = karts(k);
      s.camA = s.karts[s.me].a;
      k.sound.play('start');
    },
    angles: ['a'], moving: ['cpu'],
    me: () => (R.s.on && (racing() || R.s.state === 'results') ? pack(R.s.karts[R.s.me]) : null),
    shared() {
      const s = R.s, on = s.on && s.state !== 'olobby';
      return { track: s.trackIndex, ...(on ? { state: s.state, count: s.count, time: s.time, firstDone: s.firstDone, allDone: s.allDone, final: s.final,
        cpu: Object.fromEntries(s.karts.map((kt, i) => [i, kt]).filter(([, kt]) => kt.ai).map(([i, kt]) => [i, pack(kt)])) } : {}) };
    },
    take(k, d) {
      const s = R.s;
      if (d.track != null && d.track !== s.trackIndex) { R.setTrack(d.track); if (racing()) s.karts = karts(k); }
      if (!racing()) return;
      for (const key of ['firstDone', 'allDone']) if (key in d) s[key] = d[key];
      if (d.state === 'race' && s.state === 'countdown') s.count = 0;
      else if (d.count != null && s.state === 'countdown') s.count = d.count;
      if (d.time != null && Math.abs(s.time - d.time) > 0.3) s.time = d.time;       // (each phone's clock runs by itself in between)
      if (d.state === 'results') { s.state = 'results'; s.final = d.final; R.raceDone(k); }
    },
  };

  // ------------------------------------------------------------ every step
  // Returns true when it handled the step (the race), false to let race.js run its menus.
  O.update = (k, dt) => {
    if (!racing()) return false;
    const s = R.s, runs = k.together.runs, here = new Map(k.together.players().map((p) => [p.place, p]));
    s.karts.forEach((kt, i) => {
      if (kt.ai === here.has(i)) driving(kt, !kt.ai);
      kt.remote = i !== s.me && !(runs && kt.ai);
    });
    const ctrls = [];
    ctrls[s.me] = R.readInput(k);
    R.step(dt, ctrls, k);
    R.localFinish(k);
    const cpu = k.together.moving('cpu');
    s.karts.forEach((kt, i) => { if (kt.remote) Object.assign(kt, here.has(i) ? here.get(i).state : cpu[i]); });
    if (runs) results(k);
    return true;
  };
  // The host ends the race for everyone once every player is over the line (or the first has waited long).
  function results(k) {
    const s = R.s;
    if (s.state !== 'race') return;
    const players = s.karts.filter((kt) => !kt.ai);
    if (s.firstDone == null && players.some((kt) => kt.done)) s.firstDone = round(s.time);
    if (s.allDone == null && (players.every((kt) => kt.done) || (s.firstDone != null && s.time - s.firstDone > R.WAIT_SECS))) s.allDone = round(s.time);
    if (s.allDone == null || s.time - s.allDone <= 2.5) return;
    s.state = 'results';
    s.final = R.ranking().map((kt) => s.karts.indexOf(kt));
    R.raceDone(k);
  }

  return O;
}
