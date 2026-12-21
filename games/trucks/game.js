// Mud Monster: a 2D side-on monster truck hill racer. Drive a stage from the start
// sign to the finish flag over hills, kickers, junked cars and steep climbs. Grab
// coins, land flips for bonuses, and spend coins in the garage on upgrades.
//
// Controls: A gas, B brake / reverse, d-pad left and right lean the truck (in the air
// that's how you flip and line up landings). SELECT restarts the stage.
//
// World units are game pixels, y points down. The ground is a height field sampled
// every SEG px. The truck is one rigid body (the chassis) with two ray-cast wheels on
// springs; a few points on the body collide with the ground, and the roof touching
// the ground wrecks the truck.

const W = 320, H = 225;
const SEG = 8;
const G = 280;              // gravity, px/s² (low and floaty: big jumps)
const WHEEL_R = 8;
const ANCHORS = [[-12, 4], [12, 4]];   // suspension mounts, chassis-local
const INERTIA = 130;
const SUBSTEPS = 8;
const START_X = 70;
const LAUNCH_SPEED = 240;   // px/s off a ramp lip, for laying out coin arcs
const TRUCK_RIDE = 26;      // truck centre above the ground when driving

// ---------------------------------------------------------------- stages

const STAGES = [
  { id: 'hills', name: 'DUSTY HILLS', seed: 11, length: 3600, steep: 0.35,
    sky: ['#6fbbe8', '#d9f0fa'], far: '#a9cbbf', near: '#7fae7a', ground: '#9a6b3f', top: '#6fae4a', edge: '#8fd05e', deep: '#7a5232',
    mix: { hills: 5, bumps: 2, kicker: 2, slope: 2 } },
  { id: 'canyon', name: 'BIG AIR CANYON', seed: 23, length: 4200, steep: 0.5,
    sky: ['#ee9a5c', '#fbe2b4'], far: '#dba582', near: '#c07850', ground: '#b5603a', top: '#d98a55', edge: '#f0aa70', deep: '#8a4428',
    mix: { kicker: 5, hills: 2, slope: 2, bumps: 1 } },
  { id: 'junk', name: 'JUNKYARD', seed: 37, length: 4400, steep: 0.5,
    sky: ['#7f92a8', '#d6dde6'], far: '#a0a8b2', near: '#7b8590', ground: '#5f5a55', top: '#857d72', edge: '#a39a8c', deep: '#45413d',
    mix: { cars: 4, kicker: 2, hills: 2, bumps: 2 } },
  { id: 'mud', name: 'MUDSLIDE MOUNTAIN', seed: 51, length: 5000, steep: 0.7,
    sky: ['#5577a3', '#c3d3e3'], far: '#7f8fa0', near: '#5d7a5a', ground: '#5a3f2a', top: '#6b8f3a', edge: '#86ad4a', deep: '#3e2a1c',
    mix: { climb: 4, kicker: 2, hills: 2, bumps: 2 } },
];

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Builds a stage's ground (ys: height every SEG px), coins and junked cars.
// Same seed, same stage: saves only need the stage number.
function buildStage(def) {
  const r = rng(def.seed), ys = [], coins = [], cars = [], st = def.steep;
  const R = (a, b) => a + r() * (b - a);
  let y = 0;
  const flat = (n) => { for (let i = 0; i < n; i++) ys.push(y); };
  const ease = (dy, n) => {
    const y0 = y;
    for (let i = 1; i <= n; i++) { const t = i / n; ys.push(y0 + dy * t * t * (3 - 2 * t)); }
    y = y0 + dy;
  };
  const coinRow = (i0, n, gap = 2, lift = 14) => {
    for (let j = 0; j < n; j++) { const i = Math.round(i0 + j * gap); if (i > 0 && i < ys.length) coins.push({ x: i * SEG, y: ys[i] - lift }); }
  };
  // Coins along the flight path of a truck leaving a ramp lip at angle `angle` and
  // LAUNCH_SPEED (a solid launch with a few upgrades), until it comes down to the ground.
  const groundAt = (x) => { const f = x / SEG, i = Math.min(ys.length - 2, Math.floor(f)); return ys[i] + (ys[i + 1] - ys[i]) * (f - i); };
  const coinFlight = (x0, y0, angle) => {
    const vx = LAUNCH_SPEED * Math.cos(angle), vy = -LAUNCH_SPEED * Math.sin(angle);
    for (let t = 0.12; t < 3; t += 0.13) {
      const x = x0 + vx * t, y = y0 - TRUCK_RIDE + vy * t + (G * t * t) / 2;
      if (x / SEG >= ys.length - 1 || y > groundAt(x) - TRUCK_RIDE - 6) break;
      coins.push({ x, y });
    }
  };
  // Head back toward y = 0 when the course has wandered far up or down.
  const towardHome = () => (y < -160 ? 1 : y > 160 ? -1 : r() < 0.5 ? 1 : -1);

  const features = {
    hills() {
      const n = Math.round(R(16, 34)), slope = st * R(0.55, 1), A = (slope * n * SEG) / Math.PI, i0 = ys.length, y0 = y;
      for (let i = 1; i <= n; i++) ys.push(y0 - (A * (1 - Math.cos((2 * Math.PI * i) / n))) / 2);
      coinRow(i0 + n / 2 - 4, 5, 2);
    },
    slope() {
      const n = Math.round(R(20, 40)), i0 = ys.length;
      ease((towardHome() * st * R(0.4, 0.8) * n * SEG) / 1.5, n);
      coinRow(i0 + 4, 5, 3);
    },
    kicker() {
      flat(6);
      const h = R(22, 40) * (0.6 + st * 0.6), maxSlope = 0.65 + st * 0.5;
      const n = Math.max(Math.round(R(6, 10)), Math.ceil((2 * h) / (SEG * maxSlope)));
      const y0 = y;
      for (let i = 1; i <= n; i++) ys.push(y0 - h * (i / n) ** 2);
      const lipX = (ys.length - 1) * SEG, lipY = y0 - h, lipAngle = Math.atan((2 * h) / (n * SEG));
      const drop = h + R(10, 50), m = Math.round(R(24, 40));
      for (let j = 1; j <= m; j++) { const t = j / m; ys.push(lipY + drop * (1 - (1 - t) ** 2)); }
      y = lipY + drop;
      flat(14);   // room to land: the flight path is worked out against the ground below
      coinFlight(lipX, lipY, lipAngle);
    },
    bumps() {
      const count = Math.round(R(3, 6)), i0 = ys.length;
      for (let b = 0; b < count; b++) {
        const h = R(5, 10) * (0.7 + st);
        ys.push(y - h * 0.6, y - h, y - h * 0.5, y);
        flat(Math.round(R(2, 4)));
      }
      coinRow(i0 + 2, 4, 4, 24);
    },
    cars() {
      flat(4);
      const count = Math.round(R(2, 4)), base = y, i0 = ys.length;
      ys.push(base - 5);
      for (let c = 0; c < count; c++) {
        const start = ys.length;
        ys.push(base - 11, base - 13, base - 13, base - 13, base - 11);
        cars.push({ x0: start * SEG - 4, x1: (start + 4) * SEG + 4, top: base - 13, base, color: ['#c0392b', '#2e86c1', '#d4ac0d', '#27ae60', '#8e44ad'][Math.floor(r() * 5)] });
        if (c < count - 1) ys.push(base - 6);
      }
      ys.push(base - 5, base);
      coinRow(i0 + 1, count * 3, 2, 30);
    },
    climb() {
      const n = Math.round(R(30, 50)), slope = st * R(0.6, 0.85), i0 = ys.length;
      ease(-(slope * n * SEG) / 1.5, n);
      flat(5);
      coinRow(i0 + n - 2, 4, 2);
      ease(((slope * n * SEG) / 1.5) * R(0.6, 1), Math.round(R(22, 36)));
    },
  };

  flat(40);
  coinRow(18, 5, 3);
  const bag = Object.entries(def.mix).flatMap(([f, w]) => Array(w).fill(f));
  let last = null;
  while (ys.length * SEG < def.length) {
    let f = bag[Math.floor(r() * bag.length)];
    if (f === last && r() < 0.5) f = bag[Math.floor(r() * bag.length)];
    features[f]();
    last = f;
    flat(Math.round(R(3, 8)));
  }
  flat(10);
  const finishX = ys.length * SEG;
  flat(90);
  return { def, ys, coins, cars, finishX, len: ys.length * SEG };
}

// ---------------------------------------------------------------- upgrades

const UPGRADES = [
  { id: 'engine', name: 'ENGINE', info: 'power and top speed' },
  { id: 'tires', name: 'TIRES', info: 'grip on steep hills' },
  { id: 'susp', name: 'SUSPENSION', info: 'softer, longer springs' },
  { id: 'air', name: 'AIR CONTROL', info: 'lean and flip faster' },
];
const MAX_LEVEL = 5;
const COST = [30, 60, 100, 160, 240];

function stats(up) {
  const e = up.engine || 0, t = up.tires || 0, s = up.susp || 0, a = up.air || 0;
  return {
    engine: 340 + e * 45, vmax: 320 + e * 36,
    grip: 0.9 + t * 0.14,
    k: 32 + s * 4, c: 4.2 + s * 0.5, travel: 9 + s,
    lean: 16 + a * 3, spin: 9.5 + a * 1.4,
  };
}

// ---------------------------------------------------------------- terrain helpers

let stage = null;      // the current stage (buildStage)

function groundY(x) {
  const ys = stage.ys, f = x / SEG;
  const i = Math.max(0, Math.min(ys.length - 2, Math.floor(f)));
  const t = Math.max(0, Math.min(1, f - i));
  return ys[i] + (ys[i + 1] - ys[i]) * t;
}
function groundSlope(x) {
  const ys = stage.ys, i = Math.max(0, Math.min(ys.length - 2, Math.floor(x / SEG)));
  return (ys[i + 1] - ys[i]) / SEG;
}
// Distance from (x, y) to the ground, measured square to the slope; negative = under it.
function clearance(x, y) {
  const sl = groundSlope(x);
  return (groundY(x) - y) / Math.sqrt(1 + sl * sl);
}

// ---------------------------------------------------------------- state

let s;

// Suspension length at rest (spring holding the chassis up), and its limits.
const springRest = () => s.stats.travel + 1;
const settled = () => springRest() - G / (2 * s.stats.k);
const D_MIN = 1;                                   // bump stop: stiff below this
const dMax = () => s.stats.travel + 2;             // fully drooped

function newTruck(x) {
  return {
    // Start resting on the springs: wheels on the ground, suspension at its settled length.
    x, y: groundY(x) - (4 + settled() + WHEEL_R), vx: 0, vy: 0, a: 0, w: 0,
    wheels: ANCHORS.map(() => ({ d: settled(), dd: 0, contact: true, spin: 0 })),
    air: 0, airRot: 0, grounded: true, crashed: false, landHit: 0,
  };
}

function startRun(k, index) {
  s.stageIndex = index;
  stage = buildStage(STAGES[index]);
  Object.assign(s, {
    state: 'run', truck: newTruck(START_X), time: 0, taken: [], runCoins: 0, flips: 0,
    stuck: 0, endTimer: 0, result: null, cam: { x: START_X, y: groundY(START_X) - 20, z: 1 }, dust: [],
  });
  k.save.clear();
}

// ---------------------------------------------------------------- physics

// Each wheel is its own small mass that slides along its suspension (d = how far below
// its mount, dd = how fast that changes). The ground pushes on the wheels, with a little
// tyre bounce; springs carry that into the chassis. Sideways, the wheel is rigid with the
// chassis, so that part of any push goes straight into the chassis. Hitting a bump
// fast flings the wheel up, the spring and bump stop pass it on, and the truck hops.
const WHEEL_MASS = 0.14;    // chassis mass is 1
const TYRE_BOUNCE = 0.35;
const COMPRESSION_DAMPING = 3;   // times the rebound damping

function step(h, ctl) {
  const T = s.truck, U = s.stats, MW = WHEEL_MASS, I = INERTIA;
  let ca = Math.cos(T.a), sa = Math.sin(T.a);
  let dx = -sa, dy = ca, px = ca, py = sa;           // chassis down and forward axes
  let fx = 0, fy = G, torque = 0, grounded = false;
  const L0 = springRest(), dmax = dMax();

  // 1. Springs between chassis and wheels; gravity.
  ANCHORS.forEach(([lx, ly], i) => {
    const wh = T.wheels[i];
    const rx = lx * ca - ly * sa, ry = lx * sa + ly * ca;
    // Shocks resist being pushed in (wheel moving up, dd < 0) much more than springing
    // back out: a fast bump shoves the chassis up instead of just folding the spring.
    let Fs = U.k * (L0 - wh.d) - U.c * (wh.dd < 0 ? COMPRESSION_DAMPING : 1) * wh.dd;
    if (wh.d < D_MIN) Fs += U.k * 25 * (D_MIN - wh.d) - U.c * 3 * Math.min(0, wh.dd);
    wh.dd += ((Fs + MW * G * dy) / MW) * h;
    fx -= Fs * dx; fy -= Fs * dy;
    torque += rx * (-Fs * dy) - ry * (-Fs * dx);
  });
  T.vx += fx * h; T.vy += fy * h;
  T.w += (torque / I) * h;
  const anyContact = T.wheels.some((wh) => wh.contact);
  if (anyContact) {
    T.w += ctl.lean * U.lean * 0.35 * h;      // on the ground: a nudge, for wheelies and crests
  } else {
    // In the air: hold to spin at a steady rate, let go and the spin dies away.
    T.w += (ctl.lean * U.spin - T.w) * Math.min(1, (ctl.lean ? 12 : 3) * h);
  }
  T.w = Math.max(-17, Math.min(17, T.w));

  // 2. Wheels against the ground: bounce, traction, brakes.
  ANCHORS.forEach(([lx, ly], i) => {
    const wh = T.wheels[i];
    const rx = lx * ca - ly * sa, ry = lx * sa + ly * ca;
    const cx = T.x + rx + dx * wh.d, cy = T.y + ry + dy * wh.d;
    const gap = clearance(cx, cy) - WHEEL_R;
    wh.contact = gap < 0.6;
    if (!wh.contact) { if (ctl.gas) wh.spin += 0.5 * h * 60; return; }
    grounded = true;
    const sl = groundSlope(cx), n = Math.sqrt(1 + sl * sl);
    const nx = sl / n, ny = -1 / n, tx = 1 / n, ty = sl / n;
    // How a push along a direction splits: along the suspension (moves the wheel) and
    // sideways (moves the chassis at the mount).
    const rperp = rx * py - ry * px;
    const chassisInv = 1 + (rperp * rperp) / I;      // chassis mass is 1
    const push = (jx, jy) => {
      const a = jx * dx + jy * dy, b = jx * px + jy * py;
      wh.dd += a / MW;
      T.vx += b * px; T.vy += b * py; T.w += (rperp * b) / I;
    };
    const vel = () => {
      const vax = T.vx - T.w * ry, vay = T.vy + T.w * rx;
      return [vax + dx * wh.dd, vay + dy * wh.dd];
    };
    // normal
    let [vwx, vwy] = vel();
    const vn = vwx * nx + vwy * ny;
    const an = nx * dx + ny * dy, bn = nx * px + ny * py;
    const invN = (an * an) / MW + bn * bn * chassisInv;
    let J = 0;
    if (vn < 0) {
      J = (-(1 + (vn < -45 ? TYRE_BOUNCE : 0)) * vn) / invN;
      push(J * nx, J * ny);
      if (-vn > 120) T.landHit = Math.max(T.landHit, -vn);
    }
    if (gap < 0) {   // out of the ground: wheel up its suspension, chassis sideways
      const pen = -gap;
      wh.d += pen * an;
      T.x += pen * bn * px; T.y += pen * bn * py;
    }
    // traction, limited by grip times how hard the wheel is pressed down
    const N = Math.max(J / h, U.k * (L0 - wh.d));
    [vwx, vwy] = vel();
    const vt = vwx * tx + vwy * ty;
    let Ft = 0;
    if (ctl.gas) Ft += (U.engine * Math.max(0, 1 - vt / U.vmax)) / 2;
    if (ctl.brake) Ft += vt > 10 ? -260 : (-U.engine * 0.45 * Math.max(0, 1 + vt / 90)) / 2;
    if (!ctl.gas && !ctl.brake) Ft -= vt * 0.35;
    const lim = U.grip * N;
    Ft = Math.max(-lim, Math.min(lim, Ft));
    push(Ft * tx * h, Ft * ty * h);
    wh.spin += (vt / WHEEL_R) * h;
  });

  // 3. Move.
  T.x += T.vx * h; T.y += T.vy * h; T.a += T.w * h;
  for (const wh of T.wheels) {
    wh.d += wh.dd * h;
    if (wh.d > dmax) { wh.d = dmax; if (wh.dd > 0) wh.dd = 0; }   // fully drooped: hangs from the chassis
    if (wh.d < -2) { wh.d = -2; wh.dd = Math.max(0, wh.dd); }
  }
  if (!grounded) T.airRot += T.w * h;
  else T.w *= 1 - 1.2 * h;

  // Body points against the ground. The roof wrecks the truck.
  const c2 = Math.cos(T.a), s2 = Math.sin(T.a);
  for (const [lx, ly, roof] of BODY_POINTS) {
    const rx = lx * c2 - ly * s2, ry = lx * s2 + ly * c2;
    const qx = T.x + rx, qy = T.y + ry;
    const pen = -clearance(qx, qy);
    if (pen <= 0) continue;
    if (roof) T.crashed = true;
    grounded = true;
    const sl = groundSlope(qx), n = Math.sqrt(1 + sl * sl), nx = sl / n, ny = -1 / n, tx = 1 / n, ty = sl / n;
    T.x += nx * pen * 0.8; T.y += ny * pen * 0.8;
    const vqx = T.vx - T.w * ry, vqy = T.vy + T.w * rx;
    const vn = vqx * nx + vqy * ny;
    if (vn >= 0) continue;
    const rn = rx * ny - ry * nx;
    const j = (-(1 + 0.15) * vn) / (1 + (rn * rn) / I);
    const vtan = vqx * tx + vqy * ty, rt = rx * ty - ry * tx;
    const jt = Math.max(-0.6 * j, Math.min(0.6 * j, -vtan / (1 + (rt * rt) / I)));
    T.vx += j * nx + jt * tx; T.vy += j * ny + jt * ty;
    T.w += (rn * j + rt * jt) / I;
  }
  T.grounded = grounded;
  if (T.x < 20) { T.x = 20; T.vx = Math.max(0, T.vx); }
}
// Chassis-local points that hit the ground: bumpers, the belly, and
// the roof (third value 1: touching the ground with it is a wreck).
const BODY_POINTS = [[21, 2, 0], [-21, 2, 0], [0, 6, 0], [-11, -13, 1], [8, -14, 1], [0, -17, 1]];

function simulate(dt, ctl) {
  const h = dt / SUBSTEPS;
  for (let i = 0; i < SUBSTEPS; i++) step(h, ctl);
  for (const d of s.dust) { d.x += d.vx * dt; d.y += d.vy * dt; d.vy += 40 * dt; d.life -= dt; }
  s.dust = s.dust.filter((d) => d.life > 0);
  followCamera(dt);
}

// ---------------------------------------------------------------- the game

let engine = null;

export default {
  title: 'Mud Monster',
  pad: 'dpad-ab',
  keys: { a: { label: 'Gas' }, b: { label: 'Brake · reverse' }, select: { label: 'Restart stage' } },   // a computer's key hint names the buttons (their keys stay the kit's)
  background: '#6fbbe8',
  saveVersion: 3,      // 3: wheels have their own motion
  saveMigrations: {
    2: (d) => d,       // (2 changed only what the stage held, which a run rebuilds)
    // 3: a truck from before has no wheels of its own: it gets the fresh truck's when it loads (see load)
    3: (d) => ({ ...d, truck: { ...d.truck, wheels: Array.isArray(d.truck?.wheels) && d.truck.wheels.length === 2 ? d.truck.wheels : null } }),
  },

  init(k) {
    s = {
      state: 'title', stageIndex: Math.min(k.store.get('stage', 0), STAGES.length - 1), garageIndex: 0,
      wallet: k.store.get('coins', 0), up: k.store.get('upgrades', {}), unlocked: k.store.get('unlocked', 1),
      truck: null, time: 0, taken: [], runCoins: 0, flips: 0, stuck: 0, endTimer: 0,
      cam: { x: START_X, y: -20, z: 1 }, dust: [], result: null,
    };
    s.stats = stats(s.up);
    stage = buildStage(STAGES[s.stageIndex]);
    s.truck = newTruck(START_X);
    engine ||= k.sound.loop({ type: 'sawtooth', freq: 40, vol: 0, filter: 500 });
    engine.set({ vol: 0 });
  },

  save() {
    if (s.state !== 'run') return null;
    return { stageIndex: s.stageIndex, truck: s.truck, time: s.time, taken: s.taken, runCoins: s.runCoins, flips: s.flips };
  },

  load(d, k) {
    if (!STAGES[d.stageIndex] || !d.truck) throw new Error('bad save');
    startRun(k, d.stageIndex);
    const fresh = s.truck.wheels;
    if (!Array.isArray(d.truck.wheels) || d.truck.wheels.length !== fresh.length) d.truck = { ...d.truck, wheels: fresh };
    Object.assign(s, { truck: d.truck, time: d.time, taken: d.taken, runCoins: d.runCoins, flips: d.flips || 0 });
    s.cam = { x: d.truck.x, y: d.truck.y, z: 1 };
  },

  update(dt, k) {
    const inp = k.input;
    const bank = (n) => { s.wallet += n; k.store.set('coins', s.wallet); };

    // Taps on the game screen work the menus too: on the title the left and right edges pick
    // the stage, the middle drives, the GARAGE button opens the garage; in the garage a tap
    // picks an upgrade (a second tap buys it) and ✕ closes; after a run a tap goes again.
    const p = inp.pointer();
    const tap = p.released ? p : null;
    if (s.state === 'title') {
      engine.set({ vol: 0 });
      const tapGarage = tap && inBox(tap, GARAGE_BTN);
      const step = inp.pressed('left') || (tap && !tapGarage && tap.x < 80) ? -1 : inp.pressed('right') || (tap && !tapGarage && tap.x > W - 80) ? 1 : 0;
      if (step) {
        s.stageIndex = (s.stageIndex + step + STAGES.length) % STAGES.length;
        k.store.set('stage', s.stageIndex);
        stage = buildStage(STAGES[s.stageIndex]);
        s.truck = newTruck(START_X);
        k.sound.play('select');
      }
      if (inp.pressed('a') || (tap && !tapGarage && !step)) {
        if (s.stageIndex < s.unlocked) { startRun(k, s.stageIndex); k.sound.play('start'); } else k.sound.play('hit');
      }
      if (inp.pressed('b') || tapGarage) { s.state = 'garage'; k.sound.play('select'); }
      idleCamera(dt);
      return;
    }

    if (s.state === 'garage') {
      engine.set({ vol: 0 });
      const gp = tap && k.ui.menuPoint(tap);
      let buy = inp.pressed('a'), close = inp.pressed('b');
      if (gp) {
        const top = k.ui.hudY() + 9;
        const row = UPGRADES.findIndex((u, i) => Math.abs(gp.y - (top + 42 + i * 30 + 1)) <= 13 && gp.x > 20 && gp.x < W - 20);
        if (inBox(gp, closeBox(k))) close = true;
        else if (row >= 0 && row === s.garageIndex) buy = true;
        else if (row >= 0) { s.garageIndex = row; k.sound.play('select'); }
      }
      if (inp.pressed('up')) { s.garageIndex = (s.garageIndex + UPGRADES.length - 1) % UPGRADES.length; k.sound.play('select'); }
      if (inp.pressed('down')) { s.garageIndex = (s.garageIndex + 1) % UPGRADES.length; k.sound.play('select'); }
      if (buy) {
        const u = UPGRADES[s.garageIndex], lvl = s.up[u.id] || 0;
        if (lvl < MAX_LEVEL && s.wallet >= COST[lvl]) {
          bank(-COST[lvl]);
          s.up = { ...s.up, [u.id]: lvl + 1 };
          k.store.set('upgrades', s.up);
          s.stats = stats(s.up);
          k.sound.play('power');
          k.fx.text(W / 2, H - 26, `${u.name} LEVEL ${lvl + 1}!`, '#6fdc6f');
        } else k.sound.play('hit');
      }
      if (close) { s.state = 'title'; s.truck = newTruck(START_X); k.sound.play('select'); }
      idleCamera(dt);
      return;
    }

    if (s.state === 'wrecked' || s.state === 'finished') {
      engine.set({ vol: 0 });
      s.endTimer += dt;
      simulate(dt, { gas: false, brake: s.state === 'finished', lean: 0 });
      if (s.endTimer > 0.6) {
        if (inp.pressed('a') || tap) {
          const next = s.state === 'finished' && s.stageIndex + 1 < s.unlocked ? s.stageIndex + 1 : s.stageIndex;
          k.store.set('stage', next);
          startRun(k, next);
          k.sound.play('start');
        }
        if (inp.pressed('b')) { s.state = 'garage'; k.sound.play('select'); }
      }
      return;
    }

    // ---- driving
    const T = s.truck;
    const ctl = { gas: inp.held('a'), brake: inp.held('b'), lean: inp.dir().x };
    const wasGrounded = T.grounded, air = T.air;
    simulate(dt, ctl);
    s.time += dt;

    // Air time and flips, scored on landing.
    if (!T.grounded) T.air += dt;
    else {
      if (!wasGrounded && air > 0.35 && !T.crashed) {
        const flips = Math.floor((Math.abs(T.airRot) + 1) / (Math.PI * 2));   // 300° counts as a flip
        const sx = toScreenX(T.x), sy = toScreenY(T.y) - 26;
        if (flips > 0) {
          const bonus = 10 * flips;
          bank(bonus); s.runCoins += bonus; s.flips += flips; k.achieve?.('flip');
          k.fx.text(sx, sy, `${T.airRot < 0 ? 'BACKFLIP' : 'FRONTFLIP'}${flips > 1 ? ' x' + flips : ''} +${bonus}`, '#ffd34d', { size: 10, life: 1.2 });
          k.sound.play('power');
        } else if (air > 1.2) {
          bank(5); s.runCoins += 5;
          k.fx.text(sx, sy, 'BIG AIR +5', '#8fd0ff', { life: 1 });
          k.sound.play('jump');
        }
      }
      if (T.landHit > 0) { if (T.landHit > 200) { k.sound.play('bump'); k.shake(Math.min(4, T.landHit / 130)); } T.landHit = 0; }
      T.air = 0; T.airRot = 0;
    }

    // Coins.
    stage.coins.forEach((c, i) => {
      if (Math.abs(c.x - T.x) > 30 || s.taken.includes(i)) return;
      if (Math.hypot(c.x - T.x, c.y - T.y) < 18) {
        s.taken.push(i); bank(1); s.runCoins += 1;
        k.sound.play('coin');
      }
    });

    const speed = Math.hypot(T.vx, T.vy);
    engine.set({ freq: 38 + speed * 0.28 + (ctl.gas ? 26 : 0) + (ctl.gas && !T.grounded ? 30 : 0), vol: 0.03 });

    // Dust from the back wheel.
    if (T.grounded && (ctl.gas || speed > 120) && Math.random() < 0.6) {
      const wx = T.x - Math.cos(T.a) * 12;
      s.dust.push({ x: wx, y: groundY(wx) - 2, vx: -T.vx * 0.15 - 20 * Math.random(), vy: -15 - 25 * Math.random(), life: 0.6, max: 0.6 });
    }

    if (T.crashed) {
      s.state = 'wrecked'; s.endTimer = 0; k.save.clear();
      k.sound.play('explode'); k.shake(5);
      return;
    }
    if (T.x >= stage.finishX) { finish(k, bank); return; }
    s.stuck = T.grounded && speed < 6 ? s.stuck + dt : 0;
    if (inp.pressed('select')) { startRun(k, s.stageIndex); k.sound.play('start'); }
  },

  draw(ctx, k) {
    const def = STAGES[s.stageIndex];
    drawBackground(ctx, def);
    drawGround(ctx, def);
    drawFlags(ctx);
    drawCoins(ctx, k);
    drawDust(ctx, def);
    drawTruck(ctx, s.truck, s.cam.z);

    const racing = s.state === 'run' || s.state === 'wrecked' || s.state === 'finished';
    if (racing) {
      const hy = k.ui.hudY();
      // a soft dark band behind the HUD: the sky is too light for its text otherwise
      ctx.fillStyle = hudBand(ctx, hy);
      ctx.fillRect(0, hy - 9, W, 26);
      drawCoinIcon(ctx, 13, hy, 4.5);
      k.ui.hud(ctx, { left: ['    ' + s.wallet, '#ffd34d'], center: [fmtTime(s.time), '#ffffff'], right: [`${meters(s.truck.x)} / ${meters(stage.finishX)} m`, '#ffffff'] });
      const bx = W / 2 - 60, by = hy + 10;
      ctx.fillStyle = '#00000055'; ctx.fillRect(bx, by, 120, 3);
      ctx.fillStyle = '#ffd34d'; ctx.fillRect(bx, by, 120 * Math.max(0, Math.min(1, (s.truck.x - START_X) / (stage.finishX - START_X))), 3);
      if (s.state === 'run' && s.stuck > 3) k.ui.text(ctx, 'STUCK? BACK UP WITH B, OR SELECT TO RESTART', W / 2, by + 14, { size: 8, shadow: true });
    }

    if (s.state === 'title') {
      const locked = s.stageIndex >= s.unlocked, best = k.store.get(`best.${def.id}`, null);
      k.ui.panel(ctx, { title: 'MUD MONSTER', color: '#ff7a1a', lines: [
        [`◀  ${s.stageIndex + 1}. ${def.name}  ▶`, '#e6e9ef'],
        locked ? [`LOCKED: FINISH ${STAGES[s.stageIndex - 1].name}`, '#ff5d73'] : best != null ? `BEST ${fmtTime(best)}` : 'NOT FINISHED YET',
        [locked ? 'B: GARAGE' : 'A: DRIVE    B: GARAGE', '#e6e9ef', !locked],
        [`COINS ${s.wallet}`, '#ffd34d'],
      ] });
      // a button to tap for the garage (B does the same)
      const g = GARAGE_BTN;
      ctx.fillStyle = '#ff7a1a33'; ctx.fillRect(g.x, g.y, g.w, g.h);
      ctx.strokeStyle = '#ff7a1a'; ctx.lineWidth = 1; ctx.strokeRect(g.x + 0.5, g.y + 0.5, g.w - 1, g.h - 1);
      k.ui.text(ctx, 'GARAGE', g.x + g.w / 2, g.y + g.h / 2 + 0.5, { size: 8, color: '#ffd0a8' });
    } else if (s.state === 'garage') {
      k.ui.fitMenu(ctx, () => drawGarage(ctx, k));
    } else if (s.state === 'wrecked' && s.endTimer > 0.6) {
      k.ui.panel(ctx, { title: 'WRECKED!', color: '#ff5d73', lines: [
        [`+${s.runCoins} COINS THIS RUN`, '#ffd34d'],
        `MADE IT ${meters(s.truck.x)} OF ${meters(stage.finishX)} m`,
        ['A: TRY AGAIN    B: GARAGE', '#e6e9ef', true],
      ] });
    } else if (s.state === 'finished' && s.endTimer > 0.6) {
      const r = s.result;
      k.ui.panel(ctx, { title: 'FINISH!', color: '#6fdc6f', lines: [
        [`${fmtTime(r.time)}${r.record ? '   NEW RECORD!' : ''}`, r.record ? '#ffd34d' : '#e6e9ef'],
        [`+${s.runCoins} COINS, STAGE BONUS INCLUDED`, '#ffd34d'],
        r.unlockedNext ? [`UNLOCKED: ${STAGES[s.stageIndex + 1].name}`, '#8fd0ff'] : `${s.flips} FLIP${s.flips === 1 ? '' : 'S'}`,
        [s.stageIndex + 1 < s.unlocked ? 'A: NEXT STAGE    B: GARAGE' : 'A: AGAIN    B: GARAGE', '#e6e9ef', true],
      ] });
    }
  },
};

function finish(k, bank) {
  s.state = 'finished'; s.endTimer = 0; k.save.clear();
  const def = STAGES[s.stageIndex], key = `best.${def.id}`, best = k.store.get(key, null);
  const first = !k.store.get(`done.${def.id}`, false);
  const bonus = (25 + s.stageIndex * 15) * (first ? 2 : 1);
  bank(bonus); s.runCoins += bonus;
  k.store.set(`done.${def.id}`, true);
  k.achieve?.('stage');
  if (s.stageIndex === STAGES.length - 1) k.achieve?.('all');
  const unlockedNext = s.stageIndex + 1 < STAGES.length && s.unlocked < s.stageIndex + 2;
  if (unlockedNext) { s.unlocked = s.stageIndex + 2; k.store.set('unlocked', s.unlocked); k.achieve?.('unlock'); }
  s.result = { time: s.time, record: best == null || s.time < best, unlockedNext };
  if (s.result.record) k.store.set(key, s.time);
  k.sound.play('clear');
}

// ---------------------------------------------------------------- camera

function followCamera(dt) {
  const T = s.truck, c = s.cam;
  const speed = Math.hypot(T.vx, T.vy);
  c.x += (T.x + T.vx * 0.3 - c.x) * Math.min(1, dt * 5);
  c.y += (T.y - c.y) * Math.min(1, dt * 4);
  const z = Math.max(0.72, 1 - Math.max(0, speed - 140) * 0.0017 - (T.air > 0.4 ? 0.08 : 0));
  c.z += (z - c.z) * Math.min(1, dt * 2);
}
function idleCamera(dt) {
  // Title and garage: the truck parked at the start.
  s.cam.x += (s.truck.x + 60 - s.cam.x) * Math.min(1, dt * 2);
  s.cam.y += (s.truck.y - 10 - s.cam.y) * Math.min(1, dt * 2);
  s.cam.z += (1.15 - s.cam.z) * Math.min(1, dt * 2);
}
const toScreenX = (x) => (x - s.cam.x) * s.cam.z + W * 0.32;
const toScreenY = (y) => (y - s.cam.y) * s.cam.z + H * 0.64;
const meters = (x) => Math.max(0, Math.round((x - START_X) / 10));

// ---------------------------------------------------------------- drawing

// Made once (again only if the HUD line moves), not every frame.
let band = null;
function hudBand(ctx, hy) {
  if (band?.ctx === ctx && band.hy === hy) return band.g;
  const g = ctx.createLinearGradient(0, hy - 9, 0, hy + 17);
  g.addColorStop(0, '#0000'); g.addColorStop(0.3, '#00000040'); g.addColorStop(0.7, '#00000040'); g.addColorStop(1, '#0000');
  band = { ctx, hy, g };
  return g;
}

function fmtTime(t) {
  const m = Math.floor(t / 60), sec = t - m * 60;
  return `${m}:${sec.toFixed(1).padStart(4, '0')}`;
}

function drawBackground(ctx, def) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, def.sky[0]); g.addColorStop(1, def.sky[1]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fff6d8aa';
  ctx.beginPath(); ctx.arc(W * 0.8, 64, 16, 0, Math.PI * 2); ctx.fill();
  // two layers of distant hills, scrolling slower than the ground
  const layer = (color, factor, base, amp, seed) => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 4) {
      const u = x + s.cam.x * factor;
      ctx.lineTo(x, base - s.cam.y * factor * 0.3 - amp * (0.6 + 0.4 * Math.sin(u * 0.012 + seed) + 0.3 * Math.sin(u * 0.031 + seed * 2)));
    }
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  };
  layer(def.far, 0.12, H * 0.62, 34, 1);
  layer(def.near, 0.3, H * 0.74, 26, 4);
}

function drawGround(ctx, def) {
  const z = s.cam.z;
  const x0 = s.cam.x - (W * 0.32) / z - SEG, x1 = s.cam.x + (W * 0.68) / z + SEG;
  const i0 = Math.max(0, Math.floor(x0 / SEG)), i1 = Math.min(stage.ys.length - 1, Math.ceil(x1 / SEG));
  const path = () => {
    ctx.beginPath();
    for (let i = i0; i <= i1; i++) {
      const sx = toScreenX(i * SEG), sy = toScreenY(stage.ys[i]);
      if (i === i0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    }
  };
  path(); ctx.lineTo(toScreenX(i1 * SEG), H + 60); ctx.lineTo(toScreenX(i0 * SEG), H + 60); ctx.closePath();
  ctx.fillStyle = def.ground; ctx.fill();
  // a darker layer of earth lower down
  ctx.save();
  ctx.translate(0, 28 * z); path(); ctx.lineTo(toScreenX(i1 * SEG), H + 60); ctx.lineTo(toScreenX(i0 * SEG), H + 60); ctx.closePath();
  ctx.fillStyle = def.deep; ctx.fill();
  ctx.restore();
  // pebbles, fixed to the world
  ctx.fillStyle = def.deep;
  for (let i = i0; i <= i1; i++) {
    const hsh = Math.sin(i * 91.7) * 1000, f = hsh - Math.floor(hsh);
    ctx.fillRect(toScreenX(i * SEG + f * 8), toScreenY(stage.ys[i] + 9 + f * 12), 2 * z, 2 * z);
  }
  // grass or topsoil along the surface
  ctx.lineJoin = 'round';
  path(); ctx.strokeStyle = def.top; ctx.lineWidth = 5 * z; ctx.stroke();
  ctx.save(); ctx.translate(0, -1.5 * z); path(); ctx.strokeStyle = def.edge; ctx.lineWidth = 1.5 * z; ctx.stroke(); ctx.restore();

  // junked cars, squashed onto their bumps
  for (const c of stage.cars) {
    if (c.x1 < x0 || c.x0 > x1) continue;
    const sx = toScreenX(c.x0), ex = toScreenX(c.x1), ty = toScreenY(c.top - 1), by = toScreenY(c.base);
    ctx.fillStyle = c.color; ctx.fillRect(sx, ty, ex - sx, by - ty);
    ctx.fillStyle = '#00000040'; ctx.fillRect(sx, ty + (by - ty) * 0.55, ex - sx, (by - ty) * 0.45);
    ctx.fillStyle = '#bfe4ff'; ctx.fillRect(sx + (ex - sx) * 0.3, ty + 1.5 * z, (ex - sx) * 0.35, 3 * z);
    ctx.fillStyle = '#1b1b1f';
    for (const f of [0.2, 0.8]) { ctx.beginPath(); ctx.arc(sx + (ex - sx) * f, by - 1 * z, 3.2 * z, 0, Math.PI * 2); ctx.fill(); }
  }
}

function drawFlags(ctx) {
  const z = s.cam.z;
  const sx = toScreenX(40), sy = toScreenY(groundY(40));
  ctx.fillStyle = '#5a4030'; ctx.fillRect(sx - 1 * z, sy - 22 * z, 2 * z, 22 * z);
  ctx.fillStyle = '#ffd34d'; ctx.fillRect(sx - 14 * z, sy - 30 * z, 28 * z, 10 * z);
  ctx.fillStyle = '#1b1b1f'; ctx.font = `bold ${6 * z}px ui-rounded, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('START', sx, sy - 25 * z);
  const fx = toScreenX(stage.finishX), fy = toScreenY(groundY(stage.finishX));
  if (fx < -40 || fx > W + 40) return;
  ctx.fillStyle = '#e6e9ef';
  ctx.fillRect(fx - 20 * z, fy - 46 * z, 2 * z, 46 * z);
  ctx.fillRect(fx + 18 * z, fy - 46 * z, 2 * z, 46 * z);
  const cell = 4 * z;
  for (let i = 0; i < 10; i++) for (let j = 0; j < 3; j++) {
    ctx.fillStyle = (i + j) % 2 ? '#1b1b1f' : '#ffffff';
    ctx.fillRect(fx - 20 * z + i * cell, fy - 46 * z + j * cell, cell, cell);
  }
}

function drawCoinIcon(ctx, x, y, r) {
  ctx.fillStyle = '#c98a10'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd34d'; ctx.beginPath(); ctx.arc(x, y, r * 0.72, 0, Math.PI * 2); ctx.fill();
}

function drawCoins(ctx, k) {
  const z = s.cam.z;
  stage.coins.forEach((c, i) => {
    const sx = toScreenX(c.x);
    if (sx < -10 || sx > W + 10 || s.taken.includes(i)) return;
    const squash = Math.abs(Math.cos(k.time * 3 + i * 0.7)) * 0.8 + 0.2;
    ctx.save(); ctx.translate(sx, toScreenY(c.y)); ctx.scale(squash, 1);
    drawCoinIcon(ctx, 0, 0, 4.5 * z);
    ctx.fillStyle = '#fff7c2'; ctx.fillRect(-1 * z, -2.5 * z, 1.2 * z, 3 * z);
    ctx.restore();
  });
}

function drawDust(ctx, def) {
  ctx.fillStyle = def.edge;
  for (const d of s.dust) {
    ctx.globalAlpha = (d.life / d.max) * 0.5;
    const r = (1 - d.life / d.max) * 5 + 2;
    ctx.beginPath(); ctx.arc(toScreenX(d.x), toScreenY(d.y), r * s.cam.z, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawTruck(ctx, T, z) {
  const ca = Math.cos(T.a), sa = Math.sin(T.a);
  const wheelPos = ANCHORS.map(([lx, ly], i) => {
    const t = T.wheels[i].d;
    return [toScreenX(T.x + lx * ca - ly * sa - sa * t), toScreenY(T.y + lx * sa + ly * ca + ca * t)];
  });
  const cx = toScreenX(T.x), cy = toScreenY(T.y);

  // suspension struts
  ctx.strokeStyle = '#8a8f99'; ctx.lineWidth = 2 * z;
  ANCHORS.forEach(([lx, ly], i) => {
    ctx.beginPath();
    ctx.moveTo(cx + (lx * ca - (ly - 2) * sa) * z, cy + (lx * sa + (ly - 2) * ca) * z);
    ctx.lineTo(wheelPos[i][0], wheelPos[i][1]);
    ctx.stroke();
  });

  // body
  ctx.save();
  ctx.translate(cx, cy); ctx.scale(z, z); ctx.rotate(T.a);
  ctx.fillStyle = '#2a2d33'; ctx.fillRect(-17, 0, 34, 5);                    // frame
  ctx.fillStyle = '#ff7a1a';                                                   // bed, cab and hood
  ctx.beginPath();
  ctx.moveTo(-20, 2); ctx.lineTo(-20, -6); ctx.lineTo(-4, -6); ctx.lineTo(-3, -15); ctx.lineTo(7, -15);
  ctx.lineTo(12, -7); ctx.lineTo(19, -6); ctx.lineTo(21, -1); ctx.lineTo(20, 2); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c4520a'; ctx.fillRect(-20, -1, 41, 3);                    // lower trim
  ctx.fillStyle = '#ffd34d';                                                   // flame stripe
  ctx.beginPath(); ctx.moveTo(-18, -3.5); ctx.lineTo(3, -3.5); ctx.lineTo(9, -5.5); ctx.lineTo(4, -2); ctx.lineTo(-18, -2); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#9fd8ff';                                                   // window
  ctx.beginPath(); ctx.moveTo(-1, -13); ctx.lineTo(6, -13); ctx.lineTo(9.5, -7.5); ctx.lineTo(-1, -7.5); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f5f5f5'; ctx.beginPath(); ctx.arc(2.5, -10, 2.2, 0, Math.PI * 2); ctx.fill();   // driver's helmet
  ctx.fillStyle = '#1b1b1f'; ctx.fillRect(-4, -17, 10, 2);                    // light bar
  ctx.fillStyle = '#ffe680'; ctx.fillRect(-3, -18.5, 2, 1.5); ctx.fillRect(1, -18.5, 2, 1.5); ctx.fillRect(4, -18.5, 1.5, 1.5);
  ctx.fillStyle = '#fff3a0'; ctx.fillRect(19, -5, 2, 2);                      // headlight
  ctx.fillStyle = '#ff5d73'; ctx.fillRect(-21, -5, 1.5, 2);                   // tail light
  ctx.restore();

  // big wheels, in front of the body
  T.wheels.forEach((wh, i) => {
    ctx.save(); ctx.translate(wheelPos[i][0], wheelPos[i][1]); ctx.scale(z, z); ctx.rotate(wh.spin);
    ctx.fillStyle = '#1b1b1f'; ctx.beginPath(); ctx.arc(0, 0, WHEEL_R, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3a3d45';
    for (let j = 0; j < 8; j++) { ctx.rotate(Math.PI / 4); ctx.fillRect(-1.2, -WHEEL_R - 0.6, 2.4, 2.4); }
    ctx.fillStyle = '#a7adb8'; ctx.beginPath(); ctx.arc(0, 0, 3.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5b606b'; ctx.fillRect(-0.7, -3.8, 1.4, 7.6); ctx.fillRect(-3.8, -0.7, 7.6, 1.4);
    ctx.restore();
  });
}

const GARAGE_BTN = { x: W / 2 - 30, y: H - 20, w: 60, h: 14 };
const closeBox = (k) => ({ x: W - 30, y: k.ui.hudY() + 16, w: 18, h: 16 });
const inBox = (p, b) => p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h;

function drawGarage(ctx, k) {
  const top = k.ui.hudY() + 9;
  ctx.fillStyle = '#000000c8'; ctx.fillRect(-W, top, W * 3, H * 2);   // full width, even when drawn scaled
  k.ui.text(ctx, 'GARAGE', W / 2 - 18, top + 16, { size: 18, color: '#ff7a1a' });
  drawCoinIcon(ctx, W / 2 + 40, top + 16, 4.5);
  k.ui.text(ctx, String(s.wallet), W / 2 + 48, top + 16, { size: 11, color: '#ffd34d', align: 'left' });
  UPGRADES.forEach((u, i) => {
    const y = top + 42 + i * 30, sel = i === s.garageIndex, lvl = s.up[u.id] || 0;
    if (sel) { ctx.fillStyle = '#ffffff14'; ctx.fillRect(24, y - 12, W - 48, 26); ctx.fillStyle = '#ff7a1a'; ctx.fillRect(24, y - 12, 2, 26); }
    k.ui.text(ctx, u.name, 34, y - 3, { size: 10, color: sel ? '#ffffff' : '#c3c8d2', align: 'left' });
    k.ui.text(ctx, u.info, 34, y + 8, { size: 7, color: '#8a93a8', align: 'left', weight: 'normal' });
    for (let j = 0; j < MAX_LEVEL; j++) { ctx.fillStyle = j < lvl ? '#6fdc6f' : '#3a3f4a'; ctx.fillRect(150 + j * 12, y - 6, 9, 9); }
    const maxed = lvl >= MAX_LEVEL, afford = !maxed && s.wallet >= COST[lvl];
    if (!maxed) drawCoinIcon(ctx, W - 66, y - 2, 3.5);
    k.ui.text(ctx, maxed ? 'MAX' : String(COST[lvl]), W - 34, y - 2, { size: 10, color: maxed ? '#6fdc6f' : afford ? '#ffd34d' : '#6b7280', align: 'right' });
  });
  const c = closeBox(k);
  ctx.fillStyle = '#ffffff1a'; ctx.fillRect(c.x, c.y, c.w, c.h);
  k.ui.text(ctx, '✕', c.x + c.w / 2, c.y + c.h / 2 + 0.5, { size: 10, color: '#e6e9ef' });
  if (k.ui.blink()) k.ui.text(ctx, 'A OR TAP TWICE: BUY    B OR ✕: BACK', W / 2, H - 10, { size: 8 });
}

// For headless tests.
export const _debug = { get state() { return s; }, get stage() { return stage; }, STAGES, buildStage, stats, UPGRADES };
