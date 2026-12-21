// Kart racing, shared by Kart Rally (top-down, 2D) and Kart Rally 3D: tracks, kart
// physics, computer drivers, laps, records, saving, HUD and menus. Each game supplies
// only how the world is drawn (`world`), so the race plays the same in both.
//   d-pad / stick  steer
//   A              accelerate          B   brake, then reverse
//   on the title screen, left / right picks the track; RACE or TWO PHONES (up / down, A, or tap)
// Grass slows you down; yellow boost pads speed you up. Best race and lap times are kept
// per track, and a race in progress is saved and resumes with a quick countdown.
//
// Online (online.js): up to four friends anywhere, in a room on the arcade's server; one phone hosts the
// race, each phone drives its own kart, and another phone takes over if the host drops.
//
// Two phones: one player hosts (and picks the track), the other joins by scanning its QR
// code (k.net). Both phones then run the same race in lockstep (k.net.Lockstep): the two
// players plus two computer karts, each phone drawing it from its own kart. Only the
// players' buttons cross the link, so the race step (step()) must stay deterministic: no
// Math.random, no clocks, a fixed step. Test: tools/tests/bots/karts-twophones.mjs.

import { createKartsOnline } from './online.js';

export const W = 320, H = 225;
export const LAPS = 3;
export const HW = 30;                 // road half-width, world units (1 unit = 1 game px at zoom 1)
const SPACING = 6;             // distance between centre-line samples

const MAX = 150, ACC = 115, BRAKE = 230, REVERSE = -40, COAST = 55;
const TURN = 2.7;              // rad/s at speed
const GRIP = 7, GRIP_OFF = 3;
const OFF_ROAD = 0.45;         // top speed factor on grass
const BOOST = 1.4, BOOST_SECS = 0.9;
export const KART_R = 6;

// ---------------------------------------------------------------- tracks
// Control points of a closed loop; the road follows a smooth curve through them.
const TRACKS = [
  {
    id: 'meadow', name: 'MEADOW LOOP', grass: '#2f7d3a', tuft: '#286d32', tree: '#1f5a2a',
    points: [[200, 420], [260, 220], [470, 140], [760, 150], [980, 230], [1060, 420], [960, 600], [720, 640], [600, 520], [450, 660], [260, 620]],
    boosts: [0.18, 0.52, 0.86],
  },
  {
    id: 'canyon', name: 'CANYON TWIST', grass: '#a3643a', tuft: '#8e5430', tree: '#6b3f22',
    points: [[180, 300], [380, 140], [620, 240], [800, 110], [1060, 190], [1120, 430], [900, 520], [1010, 740], [720, 820], [560, 620], [360, 780], [150, 620]],
    boosts: [0.08, 0.36, 0.63],
  },
];

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])];
}

// Sample the curve, then resample it evenly so every index is SPACING apart.
function buildTrack(def) {
  const P = def.points, n = P.length, dense = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < 40; j++) dense.push(catmull(P[(i - 1 + n) % n], P[i], P[(i + 1) % n], P[(i + 2) % n], j / 40));
  }
  const pts = [dense[0]];
  let carry = 0;
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1], b = dense[i % dense.length];
    let seg = Math.hypot(b[0] - a[0], b[1] - a[1]), t0 = 0;
    while (carry + seg * (1 - t0) >= SPACING) {
      const need = SPACING - carry;
      t0 += need / seg;
      pts.push([a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0]);
      carry = 0;
    }
    carry += seg * (1 - t0);
  }
  if (Math.hypot(pts.at(-1)[0] - pts[0][0], pts.at(-1)[1] - pts[0][1]) < SPACING * 0.5) pts.pop();
  const N = pts.length;
  const dir = pts.map((p, i) => { const q = pts[(i + 1) % N]; return Math.atan2(q[1] - p[1], q[0] - p[0]); });
  const path = new Path2D();
  pts.forEach((p, i) => (i ? path.lineTo(p[0], p[1]) : path.moveTo(p[0], p[1])));
  path.closePath();
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const bounds = { x0: Math.min(...xs) - HW, y0: Math.min(...ys) - HW, x1: Math.max(...xs) + HW, y1: Math.max(...ys) + HW };

  // Scenery from a fixed seed, so a track always looks the same.
  let seed = def.id.length * 9301 + 49297;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const decor = [];
  for (let i = 0; i < 900; i++) {
    const x = bounds.x0 - 150 + rnd() * (bounds.x1 - bounds.x0 + 300);
    const y = bounds.y0 - 150 + rnd() * (bounds.y1 - bounds.y0 + 300);
    let d = Infinity;
    for (let j = 0; j < N; j += 3) d = Math.min(d, Math.hypot(pts[j][0] - x, pts[j][1] - y));
    if (d < HW + 6) continue;
    decor.push({ x, y, tree: d > HW + 20 && rnd() < 0.35, r: 5 + rnd() * 6 });
  }
  const boosts = def.boosts.map((f) => Math.floor(f * N));
  return { ...def, pts, dir, N, path, bounds, decor, boosts };
}

let tracks = null;    // built on first use (needs Path2D, so not at import time)
let T = null;         // the current track
let s;                // all game state
let engine = null;    // looping engine sound
let kit = null;       // the kit's k, for world.setTrack
let world = null;     // how the current game draws the world

// ---------------------------------------------------------------- karts

export const DRIVERS = [
  { name: 'YOU', color: '#ff5d73', ai: false },
  { name: 'BLU', color: '#3fa7ff', ai: true, top: 0.93, lane: -12 },
  { name: 'SUN', color: '#ffd34d', ai: true, top: 0.89, lane: 10 },
  { name: 'MOSS', color: '#4cd47f', ai: true, top: 0.85, lane: 0 },
];

// A two-phone race: the host drives kart 0, the other phone kart 1, the computer the rest.
const NET_DRIVERS = [
  { ...DRIVERS[0], name: 'P1' },
  { name: 'P2', color: DRIVERS[1].color, ai: false, top: 1 },
  DRIVERS[2], DRIVERS[3],
];

function makeKarts(net = !!s?.net) {
  const p0 = T.pts[0], a = T.dir[0];
  const fx = Math.cos(a), fy = Math.sin(a), lx = -fy, ly = fx;
  // 2 x 2 grid behind the start line; you start at the back (both players, on two phones).
  const grid = net ? [[-58, 9], [-58, -9], [-22, -9], [-22, 9]] : [[-58, 9], [-22, -9], [-22, 9], [-58, -9]];
  return (net ? NET_DRIVERS : DRIVERS).map((d, i) => {
    const [back, side] = grid[i];
    const x = p0[0] + fx * back + lx * side, y = p0[1] + fy * back + ly * side;
    const k = { ...d, x, y, a, vx: 0, vy: 0, speed: 0, idx: 0, prog: 0, boost: 0, laps: [], lapStart: 0, done: false, time: 0, off: false };
    k.idx = nearestIndex(k, 0, T.N);
    k.prog = k.idx > T.N / 2 ? k.idx - T.N : k.idx;
    return k;
  });
}

function nearestIndex(k, from, count) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < count; i++) {
    const j = ((from + i) % T.N + T.N) % T.N, p = T.pts[j];
    const d = (p[0] - k.x) ** 2 + (p[1] - k.y) ** 2;
    if (d < bd) { bd = d; best = j; }
  }
  return best;
}

export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const lapOf = (k) => Math.max(1, Math.min(LAPS, Math.floor(k.prog / T.N) + 1));

function drive(k, dt, gas, brake, steer, kit) {
  const top = MAX * (k.top || 1) * (k.off ? OFF_ROAD : 1) * (k.boost > 0 ? BOOST : 1);
  if (gas) k.speed += ACC * dt;
  else if (brake) k.speed -= (k.speed > 0 ? BRAKE : 60) * dt;
  else k.speed -= Math.sign(k.speed) * Math.min(Math.abs(k.speed), COAST * dt);
  if (k.speed > top) k.speed -= (k.speed - top) * Math.min(1, 3 * dt);
  k.speed = Math.max(REVERSE, k.speed);
  k.a = wrapAngle(k.a + steer * TURN * Math.max(-1, Math.min(1, k.speed / 50)) * dt);

  // The kart slides a little: its velocity catches up with where it points.
  const g = Math.min(1, (k.off ? GRIP_OFF : GRIP) * dt);
  k.vx += (Math.cos(k.a) * k.speed - k.vx) * g;
  k.vy += (Math.sin(k.a) * k.speed - k.vy) * g;
  k.x += k.vx * dt;
  k.y += k.vy * dt;

  // Where on the track are we? Search near the last spot.
  const idx = nearestIndex(k, k.idx - 12, 40);
  let delta = idx - k.idx;
  if (delta < -T.N / 2) delta += T.N;
  if (delta > T.N / 2) delta -= T.N;
  k.idx = idx;
  k.prog += delta;
  const p = T.pts[idx];
  const dist = Math.hypot(k.x - p[0], k.y - p[1]);
  k.off = dist > HW;
  if (dist > HW + 70) {           // too far out: nudge back towards the road
    k.x += (p[0] - k.x) * 0.05;
    k.y += (p[1] - k.y) * 0.05;
  }

  // Boost pads
  k.boost = Math.max(0, k.boost - dt);
  for (const b of T.boosts) {
    const q = T.pts[b];
    if (Math.hypot(k.x - q[0], k.y - q[1]) < 16 && k.boost < BOOST_SECS - 0.2) {
      k.boost = BOOST_SECS;
      k.speed = Math.max(k.speed, MAX * 1.1);
      if (k === s.karts[s.me]) { kit.sound.play('power'); kit.fx.burst(W / 2, H * 0.72, '#ffd34d', { n: 14, speed: 60 }); }
    }
  }
}

function aiControl(k, dt) {
  const look = T.pts[(k.idx + 9) % T.N];
  const lane = T.dir[(k.idx + 9) % T.N] + Math.PI / 2;
  const tx = look[0] + Math.cos(lane) * k.lane, ty = look[1] + Math.sin(lane) * k.lane;
  const diff = wrapAngle(Math.atan2(ty - k.y, tx - k.x) - k.a);
  // Ease off before sharp bends.
  const bend = Math.abs(wrapAngle(T.dir[(k.idx + 28) % T.N] - T.dir[k.idx]));
  // Keep the race close: drivers far ahead of the leading player ease off, drivers behind push a little.
  let lead = -Infinity;
  for (const o of s.karts) if (!o.ai) lead = Math.max(lead, o.prog);
  const gap = (lead - k.prog) / T.N;
  k.top = k.baseTop * (1 + Math.max(-0.08, Math.min(0.1, gap * 0.25)));
  const want = MAX * k.top * (1 - Math.min(0.4, bend * 0.45));
  return { gas: k.speed < want, brake: k.speed > want + 25, steer: Math.max(-1, Math.min(1, diff * 3)) };
}

function bumpKarts(kit) {
  const ks = s.karts;
  for (let i = 0; i < ks.length; i++) {
    for (let j = i + 1; j < ks.length; j++) {
      const a = ks[i], b = ks[j];
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d > 0 && d < KART_R * 2) {
        const push = (KART_R * 2 - d) / 2, nx = dx / d, ny = dy / d;
        a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
        a.speed *= 0.97; b.speed *= 0.97;
        const you = s.karts[s.me];
        if ((a === you || b === you) && s.bumpCool <= 0) { kit.sound.play('bump'); kit.shake?.(1.5); s.bumpCool = 0.25; }   // looks only: not part of the shared race
      }
    }
  }
}

function ranking() {
  // Finished karts by finish time, then everyone else by distance covered.
  return s.karts.slice().sort((a, b) => (a.done && b.done ? a.time - b.time : a.done ? -1 : b.done ? 1 : b.prog - a.prog));
}

const ordinal = (n) => ['1ST', '2ND', '3RD', '4TH'][n - 1];
const fmt = (secs) => {
  if (secs == null) return '--:--.--';
  const m = Math.floor(secs / 60), sec = secs - m * 60;
  return `${m}:${sec.toFixed(2).padStart(5, '0')}`;
};

// ---------------------------------------------------------------- game states

const MENUS = ['title', 'net', 'pairing', 'lobby', 'online', 'connecting', 'olobby'];
const WAIT_SECS = 45;          // two phones: how long the first to finish waits for the other
const NONE = { gas: false, brake: false, steer: 0 };

function setTrack(i) {
  tracks ||= TRACKS.map(buildTrack);
  s.trackIndex = (i + tracks.length) % tracks.length;
  T = tracks[s.trackIndex];
  world.setTrack?.(T, kit);
  s.karts = makeKarts();
  s.camA = s.karts[s.me].a;
}

function startRace(kit, resumed = false) {
  s.state = 'countdown';
  s.count = resumed ? 2 : 3;
  s.lastBeep = Math.ceil(s.count) + 1;
  s.finished = false; s.frame = 0; s.firstDone = null; s.allDone = null; s.final = null;
  if (!resumed) { s.time = 0; s.karts = makeKarts(); s.camA = s.karts[s.me].a; }
  s.karts.forEach((k) => { k.baseTop = k.baseTop || k.top || 1; });
}

function record(kit) {
  const you = s.karts[s.me];
  const key = `best.${T.id}`;
  const best = kit.store.get(key, {});
  const lap = Math.min(...you.laps);
  s.newRace = !(best.race <= you.time);
  s.newLap = !(best.lap <= lap);
  kit.store.set(key, { race: s.newRace ? you.time : best.race, lap: s.newLap ? lap : best.lap });
  s.place = ranking().indexOf(you) + 1;
}

// One step of the race. Everything here depends only on the state and `ctrls` (one
// { gas, brake, steer } per player's kart), so two phones given the same inputs run the
// same race: no clocks, no Math.random. Sounds are only for this phone's kart (s.me).
function step(dt, ctrls, k) {
  s.frame++;
  if (s.state === 'countdown') {
    s.count -= dt;
    const n = Math.ceil(s.count);
    if (n < s.lastBeep && n >= 1) { s.lastBeep = n; k.sound.tone({ freq: 440, dur: 0.12, vol: 0.12 }); }
    if (s.count <= 0) {
      s.state = 'race';
      s.flash = 0.8;
      k.sound.tone({ freq: 880, dur: 0.35, vol: 0.14 });
      s.karts.forEach((kt) => { if (kt.lapStart == null) kt.lapStart = s.time; });
    }
    return;
  }

  // race (and the cool-down lap after you finish)
  s.time += dt;
  s.karts.forEach((kt, i) => {
    if (kt.remote) return;                     // online: driven on its own phone (or the host's)
    const c = kt.ai ? aiControl(kt, dt) : kt.done ? NONE : ctrls[i] || NONE;
    drive(kt, dt, c.gas, c.brake, c.steer, k);
    // Lap and finish
    const lapsDone = Math.floor(kt.prog / T.N);
    if (!kt.done && lapsDone > kt.laps.length && kt.prog > 0) {
      kt.laps.push(s.time - kt.lapStart);
      kt.lapStart = s.time;
      if (kt.laps.length >= LAPS) { kt.done = true; kt.time = s.time; }
      if (i === s.me) {
        if (kt.done) k.sound.play('clear');
        else { k.sound.play('coin'); s.flash = 1.2; }
      }
    }
  });
  bumpKarts(k);

  // Two phones: the race ends for both at the same step, once both players are over the
  // line (or the first has waited WAIT_SECS for the other).
  if (s.net && s.state === 'race') {
    const humans = s.karts.filter((kt) => !kt.ai);
    if (s.firstDone == null && humans.some((kt) => kt.done)) s.firstDone = s.time;
    if (s.allDone == null && (humans.every((kt) => kt.done) || (s.firstDone != null && s.time - s.firstDone > WAIT_SECS))) s.allDone = s.time;
    if (s.allDone != null && s.time - s.allDone > 2.5) { s.state = 'results'; s.final = ranking().map((kt) => s.karts.indexOf(kt)); }
  }
}

// This phone's player crossed the line: achievements and records, for this player only.
function localFinish(k) {
  const you = s.karts[s.me];
  if (!you.done || s.finished) return;
  s.finished = true;
  if (!s.net && !s.on) { s.state = 'finish'; s.finishTimer = 0; }
  k.achieve?.('finish');
  if (ranking().indexOf(you) === 0) k.achieve?.('win');
  record(k);
  k.save.clear();
}

function raceSounds(k) {
  const you = s.karts[s.me];
  if (s.state === 'countdown') { engine.set({ freq: 50 + (k.input.held('a') ? 70 : 0), vol: 0.035 }); return; }   // rev on the grid
  if (s.state === 'results') { engine.set({ vol: 0 }); return; }
  engine.set({ freq: 45 + Math.abs(you.speed) * 0.75 + (you.boost > 0 ? 25 : 0), vol: you.done ? 0.015 : 0.035 });
  if (useDust && you.off && Math.abs(you.speed) > 30 && Math.random() < 0.3) k.fx.burst(W / 2 + (Math.random() - 0.5) * 8, H * 0.72 + 6, T.tuft, { n: 1, speed: 25, life: 0.4 });
}

// ---------------------------------------------------------------- two phones
// Paired by QR code (k.net.host / join); then both phones run the same race in lockstep
// (k.net.Lockstep): only each player's buttons cross the link, packed into a number.
const GAS = 1, BRK = 2;
function readBits(k) {
  const inp = k.input;
  const st = Math.max(-1, Math.min(1, inp.dir().x || inp.axis('lx') || 0));
  return (inp.held('a') ? GAS : 0) | (inp.held('b') ? BRK : 0) | ((Math.round(st * 15) + 15) << 2);
}
const fromBits = (b) => ({ gas: !!(b & GAS), brake: !!(b & BRK), steer: (((b >> 2) & 31) - 15) / 15 });

function hashRace() {
  let h = s.frame | 0;
  for (const kt of s.karts) for (const v of [kt.x, kt.y, kt.a, kt.speed, kt.prog]) h = (Math.imul(h, 31) + Math.round(v * 1000)) | 0;
  return h;
}

function go(state) { s.state = state; s.cursor = -1; }
let launched = false;     // the launch's race (k.launch.world) was joined

function pair(k, host) {
  const mine = s;
  go('pairing');
  (host ? k.net.host() : k.net.join()).then((link) => {
    if (s !== mine || s.state !== 'pairing') { link.close(); return; }
    s.net = { link, ls: null, otherIn: false };
    s.me = link.isHost ? 0 : 1;
    k.sound.play('power');
    enterLobby(k);
  }).catch(() => { if (s === mine && s.state === 'pairing') go('net'); });
}

function enterLobby(k) {
  const n = s.net;
  n.ls = null;
  go('lobby');
  setTrack(s.trackIndex);
  if (n.link.isHost) n.link.send({ t: 'track', track: s.trackIndex });
  else n.link.send({ t: 'lobby' });
}

function hostStart(k) {
  const n = s.net;
  if (!n.otherIn) return;
  n.link.send({ t: 'start', track: s.trackIndex });
  beginNetRace(k);
}

function beginNetRace(k) {
  const n = s.net;
  n.otherIn = false;
  n.ls = new k.net.Lockstep(n.link, { delay: 3 });
  startRace(k);
  k.sound.play('start');
}

// Back to the title, hanging up. `why`: a message to show there.
function leaveNet(k, why = null, bye = true) {
  const n = s.net;
  if (n) { if (bye && !n.link.closed) n.link.send({ t: 'bye' }); n.link.close(); }
  s.net = null; s.me = 0;
  go('title');
  setTrack(s.trackIndex);
  if (why) { s.toast = { text: why, t: 5 }; k.sound.play('die'); }
}

// Messages between races (the lobby).
function netMessages(k) {
  const n = s.net, msgs = n.link.receive();
  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i];
    if (!m || m.ls) continue;                 // a finished race's last inputs
    if (m.t === 'bye') { leaveNet(k, 'THE OTHER PLAYER LEFT.', false); return; }
    if (m.t === 'lobby') n.otherIn = true;
    else if (m.t === 'track' && !n.link.isHost) { if (m.track !== s.trackIndex) setTrack(m.track); }
    else if (m.t === 'start' && !n.link.isHost && s.state === 'lobby') {
      n.link.queue.unshift(...msgs.slice(i + 1));   // inputs that came with it belong to the race
      if (m.track !== s.trackIndex) setTrack(m.track);
      beginNetRace(k);
      return;
    }
  }
}

// During a two-phone race: swap inputs, step when both phones' inputs are in.
function netRace(k) {
  const n = s.net, ls = n.ls;
  ls.poll();
  for (const m of ls.messages()) if (m?.t === 'bye') { leaveNet(k, 'THE OTHER PLAYER LEFT.', false); return; }
  ls.local(readBits(k));
  let steps = 0;
  while (s.state !== 'results' && ls.ready() && steps < 4) {
    const [a, b] = ls.inputs();
    step(1 / 60, [fromBits(a), fromBits(b)], k);
    localFinish(k);
    const h = hashRace();
    _debug.onStep?.(s.frame, h);
    ls.advance(h);
    steps++;
  }
  s.stalled = ls.stalled > 0.25;
  s.desync = ls.desync != null;
  if (s.state === 'results') {
    n.link.queue.unshift(...ls.messages());
    n.ls = null;
    k.sound.play(s.final[0] === s.me ? 'clear' : 'select');
  }
}

// ---------------------------------------------------------------- menus
// Title, two-phone and lobby screens: rows you can tap or pick with up / down and A.
// A row with `change` (the track) steps with left / right, or a tap on its left or right half.
const label = (i) => (i === s.me && !s.on?.watching ? 'YOU' : s.karts[i].name);
const backBox = (k) => ({ x: 6, y: k.insetTop + 22, w: 30, h: 16 });
const inBox = (p, b) => p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h;
const rowsTop = (k, n) => (k.insetTop + 18 + H) / 2 - n * 6;
const rowY = (k, n, i) => rowsTop(k, n) + 20 + i * 17;

function pickTrack(k, d) {
  setTrack(s.trackIndex + d);
  k.store.set('track', s.trackIndex);
  k.sound.play('select');
  if (s.net?.link.isHost) s.net.link.send({ t: 'track', track: s.trackIndex });
  OL.pickTrack();
}

function screen(k, title, color) {
  const best = k.store.get(`best.${T.id}`, {});
  const small = { size: 8, color: '#8a93a8' };
  const n = s.net;
  switch (s.state) {
    case 'title': return { title: title.toUpperCase(), color, rows: [
      { text: `◀  ${T.name}  ▶`, color: '#e6e9ef', change: (d) => pickTrack(k, d) },
      { text: `BEST RACE ${fmt(best.race)}   BEST LAP ${fmt(best.lap)}` },
      { text: 'RACE', act: () => { k.sound.play('start'); startRace(k); } },
      ...(k.localPlay ? [{ text: 'TWO PHONES', act: () => { k.sound.play('select'); go('net'); } }] : []),
      ...(k.online ? [{ text: 'ONLINE', act: () => { k.sound.play('select'); go('online'); } }] : []),
      { text: 'A GAS · B BRAKE · D-PAD STEER', color: '#5d6578' },
    ] };
    case 'net': return { title: 'TWO PHONES', color, back: () => go('title'), rows: [
      { text: 'HOST A RACE', act: () => pair(k, true) },
      { text: 'JOIN A RACE', act: () => pair(k, false) },
      { text: 'Race a friend on their phone. One hosts and picks', ...small },
      { text: 'the track; the other joins by scanning its code.', ...small },
      { text: 'Same Wi-Fi, or one phone on the other’s hotspot.', ...small },
    ] };
    case 'pairing': return { title: 'TWO PHONES', color, rows: [{ text: 'PAIRING…' }] };
    case 'lobby': {
      const host = n.link.isHost;
      return { title: 'TWO PHONES', color, back: () => leaveNet(k), rows: [
        host ? { text: `◀  ${T.name}  ▶`, color: '#e6e9ef', change: (d) => pickTrack(k, d) } : { text: T.name, color: '#e6e9ef' },
        { text: host ? 'Connected: you pick the track' : 'Connected: the host picks the track', size: 8, color: '#8ff0a0' },
        host ? { text: n.otherIn ? 'START RACE' : 'WAITING FOR THE OTHER PHONE…', act: () => (n.otherIn ? hostStart(k) : k.sound.play('bump')) }
          : { text: 'WAITING FOR THE HOST TO START', color: '#8a93a8', flash: true },
        { text: 'LEAVE', act: () => leaveNet(k) },
      ] };
    }
    case 'online': case 'connecting': case 'olobby': return OL.screen(k, color);
    case 'results': {   // two phones, online
      const mine = s.final.indexOf(s.me);
      const again = () => (s.on ? OL.toLobby() : enterLobby(k)), leave = () => (s.on ? OL.leave(k) : leaveNet(k));
      return { title: mine === 0 ? 'YOU WIN!' : `YOU FINISHED ${ordinal(mine + 1)}`, color: mine === 0 ? '#ffd34d' : color, back: again, rows: [
        ...s.final.map((i, p) => {
          const kt = s.karts[i];
          return { text: `${ordinal(p + 1)}  ${label(i)}  ${kt.done ? fmt(kt.time) : kt.ai ? '' : 'DNF'}`, size: 10, color: i === s.me ? '#ffd34d' : kt.ai ? '#8a93a8' : '#9fc3ff' };
        }),
        { text: 'RACE AGAIN', act: again },
        { text: 'LEAVE', act: leave },
      ] };
    }
  }
  return null;
}

function menuInput(k, scr) {
  const inp = k.input, p = inp.pointer();
  const acts = scr.rows.map((r, i) => (r.act ? i : -1)).filter((i) => i >= 0);
  if (!acts.includes(s.cursor)) s.cursor = acts[0] ?? -1;
  if (acts.length > 1 && (inp.pressed('down') || inp.pressed('up'))) {
    const j = acts.indexOf(s.cursor) + (inp.pressed('down') ? 1 : -1);
    s.cursor = acts[(j + acts.length) % acts.length];
    k.sound.play('select');
  }
  const ch = scr.rows.find((r) => r.change);
  if (ch && (inp.pressed('left') || inp.pressed('right'))) ch.change(inp.pressed('left') ? -1 : 1);
  if (inp.pressed('a')) scr.rows[s.cursor]?.act?.();
  else if (inp.pressed('b')) { if (scr.back) { k.sound.play('select'); scr.back(); } }
  else if (p?.released) {
    if (scr.back && inBox(p, backBox(k))) { k.sound.play('select'); scr.back(); return; }
    const n = scr.rows.length;
    const i = scr.rows.findIndex((r, j) => Math.abs(p.y - rowY(k, n, j)) < 8.5);
    const r = scr.rows[i];
    if (!r || p.x < 30 || p.x > W - 30) return;
    if (r.act) { s.cursor = i; r.act(); } else if (r.change) r.change(p.x < W / 2 ? -1 : 1);
  }
}

function drawMenu(ctx, k, scr) {
  const top = k.insetTop + 18, n = scr.rows.length, mid = rowsTop(k, n);
  ctx.fillStyle = '#000000b0'; ctx.fillRect(0, top, W, H - top);
  k.ui.text(ctx, scr.title, W / 2, mid - 26 * 0.6, { size: scr.title.length > 12 ? 20 : 26, color: scr.color });
  scr.rows.forEach((r, i) => {
    if (r.flash && !k.ui.blink()) return;
    const on = i === s.cursor && r.act;
    k.ui.text(ctx, on ? `▸ ${r.text} ◂` : r.text, W / 2, rowY(k, n, i), { size: r.size || 11, color: on ? '#ffd34d' : r.color || (r.act ? '#e6e9ef' : '#8a93a8') });
  });
  if (scr.back) {
    const b = backBox(k);
    ctx.fillStyle = '#263048'; ctx.fillRect(b.x, b.y, b.w, b.h);
    k.ui.text(ctx, '✕', b.x + b.w / 2, b.y + b.h / 2 + 0.5, { size: 10, color: '#c8d4ea' });
  }
  if (s.toast) k.ui.text(ctx, s.toast.text, W / 2, H - 9, { size: 8, color: '#ffb0a0' });
}

// world: { setTrack?(T, k), draw(ctx, k, s, T) }. dust: false when the world draws its own.
// The world draws from s.karts[s.me]: your kart (on two phones, each phone's own).
let useDust = true;
let useBand = false;   // a soft dark band behind the HUD line (the 3D sky is too light for its text)
let band = null;       // that band's gradient, made once per canvas and HUD line
function hudBand(ctx, k) {
  const hy = k.ui.hudY();
  if (band?.ctx !== ctx || band.hy !== hy) {
    const g = ctx.createLinearGradient(0, hy - 9, 0, hy + 13);
    g.addColorStop(0, '#00000000'); g.addColorStop(0.25, '#00000073'); g.addColorStop(0.75, '#00000073'); g.addColorStop(1, '#00000000');
    band = { ctx, hy, g };
  }
  ctx.fillStyle = band.g;
  ctx.fillRect(0, hy - 9, W, 22);
}
// Kart Rally's look for its menus and notices (the kit's menu theme: kit/frame.js lists what a theme can say):
// asphalt panels, kerb-red buttons and a chequered-flag yellow, in a heavy racing face.
const KART_THEME = {
  font: '"Arial Black", "Avenir Next Heavy", Impact, system-ui, sans-serif', text: '#f4f4f0', title: '#ffd23c', muted: '#b4b8c4',
  panel: '#15171df5', panelLine: '#e0414f', panelRadius: '.55em', shadow: '0 .5em 0 #000a',
  item: '#23262f', itemLine: '#3d424f', itemRadius: '.35em', selected: '#2f3340', selectedLine: '#ffd23c', selectedGlow: '#ffd23c33',
  main: '#c4322c', mainLine: '#ff7a5a', mainSelected: '#d8433c', danger: '#2c1a1c', dangerLine: '#7a2a30', value: '#ffd23c',
  close: '#2c1a1c', closeLine: '#e0414f', field: '#101218', fieldLine: '#3d424f', accent: '#e0414f',
  backdrop: 'linear-gradient(#0a0b10d0, #0a0b10ee)', notice: '#15171df5', noticeRadius: '.5em', noticeShadow: '0 .3em 0 #000a',
  sounds: { select: 'bump' },
};
export function makeRaceGame({ title, color = '#3fa7ff', background, renderer, world: w, dust = true, hudBand: withBand = false, chat = false }) {
  world = w;
  useDust = dust;
  useBand = withBand;
  return {
  title,
  chat,                       // online: the kit's chat over the race
  menuTheme: KART_THEME,
  pad: 'dpad-ab',
  keys: { a: { label: 'Gas' }, b: { label: 'Brake' } },   // a computer's key hint names the buttons (their keys stay the kit's)
  background,
  renderer,
  saveVersion: 1,

  init(k) {
    kit = k;
    if (s?.net) { try { if (!s.net.link.closed) s.net.link.send({ t: 'bye' }); s.net.link.close(); } catch { /* gone */ } }
    if (s?.on) OL.close();
    s = { state: 'title', time: 0, bumpCool: 0, flash: 0, me: 0, net: null, cursor: -1, toast: null, frame: 0 };
    setTrack(k.store.get('track', 0));
    engine ||= k.sound.loop({ type: 'sawtooth', freq: 50, vol: 0 });
    engine.set({ vol: 0 });
  },

  // A two-phone or online race can't be resumed, so only races against the computer are saved.
  save() {
    if (s.net || s.on || (s.state !== 'race' && s.state !== 'countdown')) return null;
    return { track: s.trackIndex, time: s.time, karts: s.karts };
  },

  load(d, k) {
    setTrack(d.track);
    if (!Array.isArray(d.karts) || d.karts.length !== DRIVERS.length) throw new Error('bad save');
    s.karts = d.karts.map((kt) => ({ ...kt, speed: 0, vx: 0, vy: 0 }));
    s.time = d.time;
    s.camA = s.karts[s.me].a;
    startRace(k, true);
  },

  update(dt, k) {
    const inp = k.input;
    // opened from Join on a friend's race, or a scanned invite (play.html?world=): straight into its lobby
    if (k.launch?.world && !launched) {
      launched = true;
      if (OL.available(k) && s.state === 'title' && !s.on) { go('connecting'); OL.enter(k, k.launch.world, null).catch((e) => OL.fail(k, s, e)); }
    }
    s.bumpCool -= dt;
    s.flash = Math.max(0, s.flash - dt);
    if (s.toast && (s.toast.t -= dt) <= 0) s.toast = null;

    if (s.net) {
      if (s.net.link.closed) { leaveNet(k, 'LOST THE OTHER PHONE. PAIR AGAIN TO RACE.', false); return; }
      if (s.state === 'countdown' || s.state === 'race') { netRace(k); if (s.net) raceSounds(k); return; }
      netMessages(k);
      if (s.net && s.state === 'countdown') return;   // the host just started the race
    }

    if (s.on) {
      if (OL.update(k, dt)) { if (s?.on && s.state !== 'results') raceSounds(k); return; }
    }

    if (MENUS.includes(s.state) || (s.state === 'results' && (s.net || s.on))) {
      engine.set({ vol: 0 });
      const scr = screen(k, title, color);
      if (scr) menuInput(k, scr);
      return;
    }

    if (s.state === 'results') {
      engine.set({ vol: 0 });
      if (inp.pressed('a')) { s.state = 'title'; s.karts = makeKarts(); s.camA = s.karts[0].a; k.save.clear(); }
      return;
    }

    // countdown, race, and the cool-down lap after you finish
    const ctrls = [];
    ctrls[s.me] = { gas: inp.held('a'), brake: inp.held('b'), steer: Math.max(-1, Math.min(1, inp.dir().x || inp.axis('lx'))) };
    step(dt, ctrls, k);
    localFinish(k);
    raceSounds(k);
    if (s.state === 'finish') {
      s.finishTimer += dt;
      if (s.finishTimer > 2.5) s.state = 'results';
    }
  },

  draw(ctx, k) {
    const you = s.karts[s.me];
    world.draw(ctx, k, s, T);

    // ---------------------------------------------------------------- screen overlays
    if (!MENUS.includes(s.state)) {
      const place = ranking().indexOf(you) + 1;
      if (useBand) hudBand(ctx, k);
      k.ui.hud(ctx, {
        left: [`LAP ${lapOf(you)}/${LAPS}`, '#ffffff'],
        center: [fmt(you.done ? you.time : s.time), '#e6e9ef'],
        right: [ordinal(place), place === 1 ? '#ffd34d' : '#e6e9ef'],
      });
      this.minimap(ctx, k);
      if (you.boost > 0) k.ui.text(ctx, 'BOOST!', W / 2, k.insetTop + 26, { size: 10, color: '#ffd34d', shadow: true });
    }

    const scr = MENUS.includes(s.state) || (s.state === 'results' && (s.net || s.on)) ? screen(k, title, color) : null;
    if (scr) drawMenu(ctx, k, scr);
    else if (s.state === 'countdown') {
      const n = Math.ceil(s.count);
      k.ui.text(ctx, String(n), W / 2, H * 0.42, { size: 48, color: '#ffffff', shadow: true });
    } else if (s.state === 'finish' || ((s.net || s.on) && you.done && s.state === 'race')) {
      if ((s.net || s.on) && s.time - you.time > 2.5) k.ui.text(ctx, 'WAITING FOR THE OTHER PLAYER…', W / 2, H * 0.42, { size: 11, color: '#ffffff', shadow: true });
      else k.ui.text(ctx, 'FINISH!', W / 2, H * 0.42, { size: 34, color: '#ffffff', shadow: true });
    } else if (s.flash > 0 && s.state === 'race') {
      const lap = lapOf(you);
      const msg = s.time < 2 ? 'GO!' : lap === LAPS ? 'FINAL LAP' : `LAP ${lap}`;
      k.ui.text(ctx, msg, W / 2, H * 0.42, { size: s.time < 2 ? 40 : 22, color: '#ffd34d', shadow: true });
    } else if (s.state === 'results') {
      const lines = [
        [`YOU FINISHED ${ordinal(s.place)}`, s.place === 1 ? '#ffd34d' : '#e6e9ef'],
        [`TIME ${fmt(you.time)}${s.newRace ? '  NEW RECORD!' : ''}`, s.newRace ? '#ffd34d' : '#8a93a8'],
        [`BEST LAP ${fmt(Math.min(...you.laps))}${s.newLap ? '  NEW RECORD!' : ''}`, s.newLap ? '#ffd34d' : '#8a93a8'],
        ['PRESS A TO CONTINUE', '#e6e9ef', true],
      ];
      k.ui.panel(ctx, { title: s.place === 1 ? 'YOU WIN!' : 'RACE OVER', color: s.place === 1 ? '#ffd34d' : color, lines });
    }
    if (s.net && (s.state === 'race' || s.state === 'countdown')) {
      if (s.stalled) k.ui.text(ctx, 'WAITING FOR THE OTHER PHONE…', W / 2, k.insetTop + 40, { size: 9, color: '#9fc3ff', shadow: true });
      if (s.desync) k.ui.text(ctx, 'OUT OF SYNC: THE PHONES DISAGREE', W / 2, k.insetTop + 52, { size: 8, color: '#ff9a8a', shadow: true });
    }
  },

  // Track map in the top-right corner, below the status bar.
  minimap(ctx, k) {
    const b = T.bounds, bw = 64, bh = 44;
    const sc = Math.min(bw / (b.x1 - b.x0), bh / (b.y1 - b.y0));
    const ox = k.hudRight - bw - 6, oy = k.insetTop + 18;
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.translate(ox, oy);
    ctx.scale(sc, sc);
    ctx.translate(-b.x0, -b.y0);
    ctx.lineWidth = 3 / sc; ctx.strokeStyle = '#00000080'; ctx.stroke(T.path);
    ctx.lineWidth = 1.6 / sc; ctx.strokeStyle = '#e6e9ef'; ctx.stroke(T.path);
    for (let i = s.karts.length - 1; i >= 0; i--) {   // you (first) drawn last, on top
      const kt = s.karts[i];
      ctx.fillStyle = kt.color;
      ctx.beginPath(); ctx.arc(kt.x, kt.y, (kt.ai ? 2.2 : 3) / sc, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  },
  };
}

// What online.js uses of the race.
function readInput(k) {
  const inp = k.input;
  return { gas: inp.held('a'), brake: inp.held('b'), steer: Math.max(-1, Math.min(1, inp.dir().x || inp.axis('lx'))) };
}
const OL = createKartsOnline({
  get s() { return s; }, get T() { return T; }, DRIVERS, WAIT_SECS,
  go, setTrack, startRace, makeKarts, ranking, step, localFinish, readInput, pickTrack,
  raceDone: (k) => (s.cursor = -1, k.sound.play(s.final?.[0] === s.me ? 'clear' : 'select')),
});

// For automated tests only. onStep(frame, hash) is called after each two-phone race step.
export const _debug = {
  get state() { return s; }, get track() { return T; },
  aiControl: (k) => aiControl(k, 1 / 60), hash: () => hashRace(), fromBits, onStep: null, online: OL,
};
