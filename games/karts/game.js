// Kart Rally: a top-down kart race against three computer drivers, three laps.
//   d-pad / stick  steer (the camera turns with your kart, so up is always ahead)
//   A              accelerate          B   brake, then reverse
//   on the title screen, left / right picks the track
// Grass slows you down; yellow boost pads speed you up. Best race and lap times are kept
// per track, and a race in progress is saved and resumes with a quick countdown.

const W = 320, H = 221;
const LAPS = 3;
const HW = 30;                 // road half-width, world units (1 unit = 1 game px at zoom 1)
const ZOOM = 0.95;
const SPACING = 6;             // distance between centre-line samples

const MAX = 150, ACC = 115, BRAKE = 230, REVERSE = -40, COAST = 55;
const TURN = 2.7;              // rad/s at speed
const GRIP = 7, GRIP_OFF = 3;
const OFF_ROAD = 0.45;         // top speed factor on grass
const BOOST = 1.4, BOOST_SECS = 0.9;
const KART_R = 6;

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

// ---------------------------------------------------------------- karts

const DRIVERS = [
  { name: 'YOU', color: '#ff5d73', ai: false },
  { name: 'BLU', color: '#3fa7ff', ai: true, top: 0.93, lane: -12 },
  { name: 'SUN', color: '#ffd34d', ai: true, top: 0.89, lane: 10 },
  { name: 'MOSS', color: '#4cd47f', ai: true, top: 0.85, lane: 0 },
];

function makeKarts() {
  const p0 = T.pts[0], a = T.dir[0];
  const fx = Math.cos(a), fy = Math.sin(a), lx = -fy, ly = fx;
  // 2 x 2 grid behind the start line; you start at the back.
  const grid = [[-58, 9], [-22, -9], [-22, 9], [-58, -9]];
  return DRIVERS.map((d, i) => {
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

const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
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
      if (!k.ai) { kit.sound.play('power'); kit.fx.burst(W / 2, H * 0.72, '#ffd34d', { n: 14, speed: 60 }); }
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
  // Keep the race close: drivers far ahead ease off, drivers behind push a little.
  const gap = (s.karts[0].prog - k.prog) / T.N;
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
        if ((!a.ai || !b.ai) && s.bumpCool <= 0) { kit.sound.play('bump'); s.bumpCool = 0.25; }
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

function setTrack(i) {
  tracks ||= TRACKS.map(buildTrack);
  s.trackIndex = (i + tracks.length) % tracks.length;
  T = tracks[s.trackIndex];
  s.karts = makeKarts();
  s.camA = s.karts[0].a;
}

function startRace(kit, resumed = false) {
  s.state = 'countdown';
  s.count = resumed ? 2 : 3;
  s.lastBeep = Math.ceil(s.count) + 1;
  if (!resumed) { s.time = 0; s.karts = makeKarts(); s.camA = s.karts[0].a; }
  s.karts.forEach((k) => { k.baseTop = k.baseTop || k.top || 1; });
}

function record(kit) {
  const you = s.karts[0];
  const key = `best.${T.id}`;
  const best = kit.store.get(key, {});
  const lap = Math.min(...you.laps);
  s.newRace = !(best.race <= you.time);
  s.newLap = !(best.lap <= lap);
  kit.store.set(key, { race: s.newRace ? you.time : best.race, lap: s.newLap ? lap : best.lap });
  s.place = ranking().indexOf(you) + 1;
}

export default {
  title: 'Kart Rally',
  pad: 'dpad-ab',
  background: '#2f7d3a',
  saveVersion: 1,

  init(k) {
    s = { state: 'title', time: 0, bumpCool: 0, flash: 0 };
    setTrack(k.store.get('track', 0));
    engine ||= k.sound.loop({ type: 'sawtooth', freq: 50, vol: 0 });
    engine.set({ vol: 0 });
  },

  save() {
    if (s.state !== 'race' && s.state !== 'countdown') return null;
    return { track: s.trackIndex, time: s.time, karts: s.karts };
  },

  load(d, k) {
    setTrack(d.track);
    if (!Array.isArray(d.karts) || d.karts.length !== DRIVERS.length) throw new Error('bad save');
    s.karts = d.karts.map((kt) => ({ ...kt, speed: 0, vx: 0, vy: 0 }));
    s.time = d.time;
    s.camA = s.karts[0].a;
    startRace(k, true);
  },

  update(dt, k) {
    const inp = k.input;
    s.bumpCool -= dt;
    s.flash = Math.max(0, s.flash - dt);
    const you = s.karts[0];

    if (s.state === 'title') {
      if (inp.pressed('left') || inp.pressed('right')) {
        setTrack(s.trackIndex + (inp.pressed('left') ? -1 : 1));
        k.store.set('track', s.trackIndex);
        k.sound.play('select');
      }
      if (inp.pressed('a')) { k.sound.play('start'); startRace(k); }
      engine.set({ vol: 0 });
      return;
    }

    if (s.state === 'results') {
      engine.set({ vol: 0 });
      if (inp.pressed('a')) { s.state = 'title'; s.karts = makeKarts(); s.camA = s.karts[0].a; k.save.clear(); }
      return;
    }

    if (s.state === 'countdown') {
      s.count -= dt;
      const n = Math.ceil(s.count);
      if (n < s.lastBeep && n >= 1) { s.lastBeep = n; k.sound.tone({ freq: 440, dur: 0.12, vol: 0.12 }); }
      // Rev the engine on the grid.
      engine.set({ freq: 50 + (inp.held('a') ? 70 : 0), vol: 0.035 });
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
    for (const kt of s.karts) {
      if (kt.ai || kt.done) {
        const c = kt.done && !kt.ai ? { gas: false, brake: false, steer: 0 } : aiControl(kt, dt);
        drive(kt, dt, c.gas, c.brake, c.steer, k);
      } else {
        const st = inp.dir().x || inp.axis('lx');
        drive(kt, dt, inp.held('a'), inp.held('b'), Math.max(-1, Math.min(1, st)), k);
      }
      // Lap and finish
      const lapsDone = Math.floor(kt.prog / T.N);
      if (!kt.done && lapsDone > kt.laps.length && kt.prog > 0) {
        kt.laps.push(s.time - kt.lapStart);
        kt.lapStart = s.time;
        if (kt.laps.length >= LAPS) { kt.done = true; kt.time = s.time; }
        if (!kt.ai) {
          if (kt.done) k.sound.play('clear');
          else { k.sound.play('coin'); s.flash = 1.2; }
        }
      }
    }
    bumpKarts(k);

    engine.set({ freq: 45 + Math.abs(you.speed) * 0.75 + (you.boost > 0 ? 25 : 0), vol: you.done ? 0.015 : 0.035 });
    if (you.off && Math.abs(you.speed) > 30 && Math.random() < 0.3) k.fx.burst(W / 2 + (Math.random() - 0.5) * 8, H * 0.72 + 6, T.tuft, { n: 1, speed: 25, life: 0.4 });

    if (you.done && s.state === 'race') {
      s.state = 'finish';
      s.finishTimer = 0;
      record(k);
      k.save.clear();
    }
    if (s.state === 'finish') {
      s.finishTimer += dt;
      if (s.finishTimer > 2.5) s.state = 'results';
    }
  },

  draw(ctx, k) {
    const you = s.karts[0];
    // Camera: behind your kart, turning with it (smoothed so it doesn't wobble).
    s.camA += wrapAngle(you.a - s.camA) * 0.18;
    const cx = you.x + Math.cos(you.a) * 30, cy = you.y + Math.sin(you.a) * 30;

    ctx.fillStyle = T.grass;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.translate(W / 2, H * 0.6);
    ctx.scale(ZOOM, ZOOM);
    ctx.rotate(-Math.PI / 2 - s.camA);
    ctx.translate(-cx, -cy);

    // ground detail (only what's near)
    const near = (o, r) => Math.abs(o.x - you.x) < r && Math.abs(o.y - you.y) < r;
    ctx.fillStyle = T.tuft;
    for (const d of T.decor) if (!d.tree && near(d, 260)) ctx.fillRect(d.x, d.y, 3, 2);

    // road: kerbs, asphalt, centre line
    ctx.lineJoin = 'round';
    ctx.lineWidth = HW * 2 + 8; ctx.strokeStyle = '#f2f2f2'; ctx.stroke(T.path);
    ctx.setLineDash([10, 10]); ctx.strokeStyle = '#e0414f'; ctx.stroke(T.path); ctx.setLineDash([]);
    ctx.lineWidth = HW * 2; ctx.strokeStyle = '#41454f'; ctx.stroke(T.path);
    ctx.lineWidth = 1.5; ctx.setLineDash([10, 14]); ctx.strokeStyle = '#ffffff55'; ctx.stroke(T.path); ctx.setLineDash([]);

    // start line
    const p0 = T.pts[0];
    ctx.save();
    ctx.translate(p0[0], p0[1]); ctx.rotate(T.dir[0]);
    for (let i = 0; i < 10; i++) for (let j = 0; j < 2; j++) {
      ctx.fillStyle = (i + j) % 2 ? '#111' : '#fff';
      ctx.fillRect(-4 + j * 4, -HW + i * (HW / 5), 4, HW / 5);
    }
    ctx.restore();

    // boost pads
    for (const b of T.boosts) {
      const q = T.pts[b];
      ctx.save();
      ctx.translate(q[0], q[1]); ctx.rotate(T.dir[b]);
      ctx.fillStyle = '#ffd34d';
      ctx.fillRect(-10, -9, 20, 18);
      ctx.fillStyle = '#ff9f43';
      for (const o of [-5, 3]) { ctx.beginPath(); ctx.moveTo(o, -6); ctx.lineTo(o + 6, 0); ctx.lineTo(o, 6); ctx.lineTo(o + 2, 0); ctx.closePath(); ctx.fill(); }
      ctx.restore();
    }

    // karts
    for (const kt of s.karts) {
      ctx.save();
      ctx.translate(kt.x, kt.y); ctx.rotate(kt.a);
      ctx.fillStyle = '#00000040'; ctx.fillRect(-6, -3, 13, 8);           // shadow
      ctx.fillStyle = '#15171c';
      for (const [wx, wy] of [[-5, -5], [-5, 3], [3, -5], [3, 3]]) ctx.fillRect(wx, wy, 4, 2);
      ctx.fillStyle = kt.color;
      ctx.beginPath(); ctx.roundRect(-6, -3.5, 12, 7, 2.5); ctx.fill();
      ctx.fillStyle = '#ffffff60'; ctx.fillRect(3, -2.5, 2, 5);           // nose
      ctx.fillStyle = '#f4f4f4'; ctx.beginPath(); ctx.arc(-1.5, 0, 2.2, 0, Math.PI * 2); ctx.fill();  // helmet
      if (kt.boost > 0) { ctx.fillStyle = '#ffd34d'; ctx.fillRect(-9 - Math.random() * 3, -1.5, 3, 3); }
      ctx.restore();
    }

    // trees on top, so karts can pass "under" the edges
    for (const d of T.decor) {
      if (!d.tree || !near(d, 260)) continue;
      ctx.fillStyle = '#00000035'; ctx.beginPath(); ctx.arc(d.x + 2, d.y + 2, d.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = T.tree; ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();

    // ---------------------------------------------------------------- screen overlays
    if (s.state !== 'title') {
      const place = ranking().indexOf(you) + 1;
      k.ui.hud(ctx, {
        left: `LAP ${lapOf(you)}/${LAPS}`,
        center: [fmt(you.done ? you.time : s.time), '#e6e9ef'],
        right: [ordinal(place), place === 1 ? '#ffd34d' : '#e6e9ef'],
      });
      this.minimap(ctx, k);
      if (you.boost > 0) k.ui.text(ctx, 'BOOST!', W / 2, k.insetTop + 26, { size: 10, color: '#ffd34d', shadow: true });
    }

    if (s.state === 'title') {
      const best = k.store.get(`best.${T.id}`, {});
      k.ui.panel(ctx, { title: 'KART RALLY', color: '#3fa7ff', lines: [
        [`◀  ${T.name}  ▶`, '#e6e9ef'],
        `BEST RACE ${fmt(best.race)}   BEST LAP ${fmt(best.lap)}`,
        ['PRESS A TO RACE', '#e6e9ef', true],
        ['A GAS · B BRAKE · D-PAD STEER', '#5d6578'],
      ] });
    } else if (s.state === 'countdown') {
      const n = Math.ceil(s.count);
      k.ui.text(ctx, String(n), W / 2, H * 0.42, { size: 48, color: '#ffffff', shadow: true });
    } else if (s.flash > 0 && s.state === 'race') {
      const lap = lapOf(you);
      const msg = s.time < 2 ? 'GO!' : lap === LAPS ? 'FINAL LAP' : `LAP ${lap}`;
      k.ui.text(ctx, msg, W / 2, H * 0.42, { size: s.time < 2 ? 40 : 22, color: '#ffd34d', shadow: true });
    } else if (s.state === 'finish') {
      k.ui.text(ctx, 'FINISH!', W / 2, H * 0.42, { size: 34, color: '#ffffff', shadow: true });
    } else if (s.state === 'results') {
      const lines = [
        [`YOU FINISHED ${ordinal(s.place)}`, s.place === 1 ? '#ffd34d' : '#e6e9ef'],
        [`TIME ${fmt(you.time)}${s.newRace ? '  NEW RECORD!' : ''}`, s.newRace ? '#ffd34d' : '#8a93a8'],
        [`BEST LAP ${fmt(Math.min(...you.laps))}${s.newLap ? '  NEW RECORD!' : ''}`, s.newLap ? '#ffd34d' : '#8a93a8'],
        ['PRESS A TO CONTINUE', '#e6e9ef', true],
      ];
      k.ui.panel(ctx, { title: s.place === 1 ? 'YOU WIN!' : 'RACE OVER', color: s.place === 1 ? '#ffd34d' : '#3fa7ff', lines });
    }
  },

  // Track map in the top-right corner, below the status bar.
  minimap(ctx, k) {
    const b = T.bounds, bw = 64, bh = 44;
    const sc = Math.min(bw / (b.x1 - b.x0), bh / (b.y1 - b.y0));
    const ox = W - bw - 6, oy = k.insetTop + 18;
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.translate(ox, oy);
    ctx.scale(sc, sc);
    ctx.translate(-b.x0, -b.y0);
    ctx.lineWidth = 3 / sc; ctx.strokeStyle = '#00000080'; ctx.stroke(T.path);
    ctx.lineWidth = 1.6 / sc; ctx.strokeStyle = '#e6e9ef'; ctx.stroke(T.path);
    for (const kt of s.karts.slice().reverse()) {
      ctx.fillStyle = kt.color;
      ctx.beginPath(); ctx.arc(kt.x, kt.y, (kt.ai ? 2.2 : 3) / sc, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  },
};

// For automated tests only.
export const _debug = { get state() { return s; }, get track() { return T; }, aiControl: (k) => aiControl(k, 1 / 60) };
