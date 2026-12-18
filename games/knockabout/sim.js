// Knockabout's match: a deterministic simulation stepped 60 times a second from each
// fighter's input bits. The same inputs give the same match on any phone, which is what
// lets two phones play by sending only inputs (k.net.Lockstep). So: no Math.random (the
// match has its own seeded generator), no clocks, nothing from outside but the inputs.
//
//   const m = createMatch({ fighters: [{ fighter: 'brick', cpu: 0 }, { fighter: 'wisp', cpu: 2 }], stage: 0, stocks: 3, seed });
//   step(m, [bits0, bits1]);   // CPU fighters ignore their bits and think for themselves
//   m.events                   // what happened this step (hits, KOs...) for sound and effects
//   m.over, m.winner           // when one fighter is left

import { FIGHTERS, fighterIndex } from './fighters.js';
import { STAGES, stageAt } from './stages.js';
import { cpuThink } from './ai.js';

export const IN = { LEFT: 1, RIGHT: 2, UP: 4, DOWN: 8, A: 16, B: 32, JUMP: 64, SHIELD: 128, GRAB: 256, SMASH: 512 };

const SHIELD_MAX = 50;
const DECAY = 0.085;            // knockback speed lost per frame
const RESPAWN_FRAMES = 70;

// Small seeded generator (mulberry32): the only randomness the match may use.
export function rng(m) {
  let t = (m.seed = (m.seed + 0x6D2B79F5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// Angles in whole degrees, from a table built once: the same numbers on every phone.
const COS = new Float64Array(360), SIN = new Float64Array(360);
for (let i = 0; i < 360; i++) { COS[i] = Math.cos(i * Math.PI / 180); SIN[i] = Math.sin(i * Math.PI / 180); }
const cosd = (a) => COS[((Math.round(a) % 360) + 360) % 360];
const sind = (a) => SIN[((Math.round(a) % 360) + 360) % 360];

export function createMatch({ fighters, stage = 0, stocks = 3, seed = 1, cpuLevel = 1 }) {
  const st = STAGES[stage];
  const m = {
    frame: 0, seed: seed | 0, stage, stocks, over: false, overT: 0, winner: -1, events: [],
    fighters: [], projs: [], stageState: { t: 0, plats: st.plats.map((p) => ({ ...p, dx: 0, dy: 0 })), vent: 0 },
  };
  const n = fighters.length;
  fighters.forEach((f, i) => {
    const F = FIGHTERS[fighterIndex(f.fighter)];
    const sx = st.spawns[i % st.spawns.length];
    m.fighters.push({
      i, def: fighterIndex(f.fighter), cpu: f.cpu ?? 0, team: i, name: F.name,
      x: sx, y: 0, vx: 0, vy: 0, kvx: 0, kvy: 0, face: sx <= 0 ? 1 : -1,
      dmg: 0, stocks, state: 'idle', t: 0, move: null, mt: 0, hitSet: [], rehit: {},
      jumps: F.jumps, ground: true, plat: -1, drop: 0, ff: false, helpless: false, airdodge: false,
      hitlag: 0, hitstun: 0, invuln: 0, shield: SHIELD_MAX, ledge: -1, ledgeT: 0, ledgeCool: 0,
      grabbed: -1, grabT: 0, charge: 0, prev: 0, bits: 0, lastHit: -1, kos: 0, falls: 0, dealt: 0,
      ai: { t: 0, hold: 0, press: 0, wait: 0 },
    });
  });
  m.cpuLevel = cpuLevel;
  void n;
  return m;
}

const def = (f) => FIGHTERS[f.def];
const alive = (f) => f.stocks > 0 && f.state !== 'out';

// ---------------------------------------------------------------- the step

export function step(m, inputs) {
  m.events = [];
  if (m.over) { m.overT++; return; }
  m.frame++;
  moveStage(m);
  for (const f of m.fighters) {
    if (!alive(f)) continue;
    f.bits = f.cpu ? cpuThink(m, f) : (inputs[f.i] | 0);
  }
  for (const f of m.fighters) if (alive(f)) fighterStep(m, f);
  for (const f of m.fighters) if (alive(f)) hits(m, f);
  projStep(m);
  hazard(m);
  for (const f of m.fighters) { f.prev = f.bits; }
  // the end: one fighter (or nobody) left standing
  const left = m.fighters.filter((f) => f.stocks > 0);
  if (left.length <= 1 && m.fighters.length > 1) {
    m.over = true; m.winner = left.length ? left[0].i : -1;
    m.events.push({ e: 'end', i: m.winner });
  }
}

const pressed = (f, b) => (f.bits & b) && !(f.prev & b);
const held = (f, b) => (f.bits & b) !== 0;

function hdir(f) { return (held(f, IN.RIGHT) ? 1 : 0) - (held(f, IN.LEFT) ? 1 : 0); }

function moveStage(m) {
  const S = m.stageState, st = STAGES[m.stage];
  S.t++;
  for (const p of S.plats) {
    if (!p.move) { p.dx = p.dy = 0; continue; }
    const ph = (S.t % p.move.period) / p.move.period * 360;
    const nx = p.move.x ? p.move.x * sind(ph) : 0, ny = p.move.y ? p.move.y * sind(ph) : 0;
    p.dx = nx - (p.ox || 0); p.dy = ny - (p.oy || 0);
    p.ox = nx; p.oy = ny;
  }
  void st;
}

function platRect(m, i) {
  const p = m.stageState.plats[i];
  return { x0: p.x0 + (p.ox || 0), x1: p.x1 + (p.ox || 0), y: p.y + (p.oy || 0) };
}

// ---------------------------------------------------------------- one fighter

function fighterStep(m, f) {
  const F = def(f), st = STAGES[m.stage];
  if (f.state === 'respawn') {
    f.t++;
    if (f.t > RESPAWN_FRAMES && (f.bits & ~f.prev) || f.t > RESPAWN_FRAMES + 150) { f.state = 'fall'; f.t = 0; f.invuln = 100; f.ground = false; }
    return;
  }
  if (f.hitlag > 0) { f.hitlag--; return; }
  if (f.invuln > 0) f.invuln--;
  if (f.ledgeCool > 0) f.ledgeCool--;
  if (f.drop > 0) f.drop--;
  if (f.state !== 'shield' && f.state !== 'shieldbreak') f.shield = Math.min(SHIELD_MAX, f.shield + 0.12);
  f.t++;

  // carried by a moving platform
  if (f.ground && f.plat >= 0) { const p = m.stageState.plats[f.plat]; f.x += p.dx; f.y += p.dy; }

  switch (f.state) {
    case 'grabbed': {
      const g = m.fighters[f.grabbed];
      if (!g || g.state !== 'grab') { f.state = 'fall'; f.t = 0; f.grabbed = -1; break; }
      f.x = g.x + g.face * (F.w + def(g).w + 2); f.y = g.y; f.vx = f.vy = 0;
      if (f.t > 90 + f.dmg * 0.6) { f.state = 'fall'; f.t = 0; g.state = 'idle'; g.t = 0; f.grabbed = -1; f.vx = g.face * 3; }
      return;
    }
    case 'hit':
      if (--f.hitstun <= 0) { f.state = f.ground ? 'idle' : 'tumble'; f.t = 0; }
      break;
    case 'ledge': ledgeStep(m, f); return;
    case 'shieldbreak':
      if (f.t > 150) { f.state = 'idle'; f.t = 0; f.shield = SHIELD_MAX * 0.4; }
      break;
    case 'land':
      if (f.t >= f.landLag) { f.state = 'idle'; f.t = 0; }
      break;
    case 'jumpsquat':
      if (f.t >= 3) {
        const short = !held(f, IN.JUMP) && !(f.tapJump && held(f, IN.UP));
        f.vy = -F.jump * (short ? 0.68 : 1); f.ground = false; f.plat = -1; f.state = 'jump'; f.t = 0;
        f.vx = hdir(f) * F.air * 0.85 + f.vx * 0.3;
        m.events.push({ e: 'jump', i: f.i });
      }
      break;
    case 'shield': {
      f.shield -= 0.28;
      if (f.shield <= 0) { f.state = 'shieldbreak'; f.t = 0; f.vy = -6; f.ground = false; m.events.push({ e: 'shieldbreak', i: f.i }); break; }
      const d = hdir(f);
      if (!held(f, IN.SHIELD)) { f.state = 'idle'; f.t = 0; }
      else if (pressed(f, IN.LEFT) || pressed(f, IN.RIGHT)) { f.state = 'roll'; f.t = 0; f.rollDir = d || f.face; }
      else if (pressed(f, IN.DOWN)) { f.state = 'spotdodge'; f.t = 0; }
      else if (pressed(f, IN.GRAB) || pressed(f, IN.A)) startMove(m, f, 'grab');
      else if (pressed(f, IN.JUMP)) { f.state = 'jumpsquat'; f.t = 0; }
      break;
    }
    case 'roll':
      f.vx = f.t < 18 ? f.rollDir * 3.2 : 0;
      if (f.t === 18) f.face = -f.rollDir;
      if (f.t >= 24) { f.state = 'idle'; f.t = 0; }
      break;
    case 'spotdodge':
      if (f.t >= 20) { f.state = 'shield'; f.t = 0; if (!held(f, IN.SHIELD)) f.state = 'idle'; }
      break;
    case 'airdodge':
      if (f.t < 10) { f.vx = f.adx * 3.2; f.vy = f.ady * 3.2; }
      if (f.t >= 28) { f.state = 'fall'; f.t = 0; }
      break;
    case 'attack': attackStep(m, f); break;
    case 'grab': {
      if (f.t > 90) { f.state = 'idle'; f.t = 0; break; }
      const g = m.fighters.find((o) => o.state === 'grabbed' && o.grabbed === f.i);
      if (!g) { f.state = 'idle'; f.t = 0; break; }
      const d = hdir(f);
      let thr = null;
      if (held(f, IN.UP)) thr = 'uthrow'; else if (held(f, IN.DOWN)) thr = 'dthrow';
      else if (d === f.face || pressed(f, IN.A)) thr = 'fthrow'; else if (d === -f.face) thr = 'bthrow';
      if (f.t > 60 && !thr) thr = 'fthrow';
      if (thr && f.t > 6) {
        const T = F.moves[thr];
        g.grabbed = -1;
        applyHit(m, f, g, { ...T, x: 0 }, thr === 'bthrow' ? -f.face : f.face, true);
        f.state = 'idle'; f.t = -8;
      }
      break;
    }
    default: break;
  }

  if (actionable(f)) act(m, f);
  physics(m, f);
  if (f.ground) { f.jumps = F.jumps; f.helpless = false; f.airdodge = false; f.ff = false; }
  // fall out of the blast zone
  const b = st.blast;
  if (f.x < b.l || f.x > b.r || f.y > b.b || f.y < b.t) ko(m, f);
}

function actionable(f) {
  return ['idle', 'run', 'crouch', 'jump', 'fall', 'tumble'].includes(f.state) || (f.state === 'land' && false);
}

function act(m, f) {
  const F = def(f);
  const d = hdir(f);
  const up = held(f, IN.UP), down = held(f, IN.DOWN);
  if (f.ground) {
    if (pressed(f, IN.JUMP) || (f.tapJump && pressed(f, IN.UP))) { f.state = 'jumpsquat'; f.t = 0; return; }
    if (held(f, IN.SHIELD)) { f.state = 'shield'; f.t = 0; f.vx = 0; return; }
    if (pressed(f, IN.GRAB)) { startMove(m, f, 'grab'); return; }
    if (pressed(f, IN.B)) { special(m, f, up, down, d); return; }
    if (pressed(f, IN.A)) {
      if (d) f.face = d;
      if (held(f, IN.SMASH)) startMove(m, f, up ? 'usmash' : down ? 'dsmash' : d ? 'fsmash' : 'fsmash');
      else if (f.state === 'run' && Math.abs(f.vx) > F.walk && d) startMove(m, f, 'dash');
      else startMove(m, f, up ? 'utilt' : down ? 'dtilt' : d ? 'ftilt' : 'jab');
      return;
    }
    if (down && pressed(f, IN.DOWN) && f.plat >= 0) { f.drop = 12; f.ground = false; f.plat = -1; f.state = 'fall'; f.t = 0; f.y += 1; return; }
    if (d) {
      f.face = d;
      const run = f.state === 'run' || f.t > 8 || Math.abs(f.vx) > F.walk * 0.9;
      const target = d * (run ? F.run : F.walk);
      f.vx += Math.sign(target - f.vx) * Math.min(Math.abs(target - f.vx), 0.5);
      if (f.state !== 'run') { f.state = run ? 'run' : 'run'; }
    } else {
      f.vx *= 0.75; if (Math.abs(f.vx) < 0.05) f.vx = 0;
      f.state = down ? 'crouch' : 'idle';
    }
  } else {
    if (f.helpless) { airDrift(f, F, d); return; }
    if (pressed(f, IN.JUMP) || (f.tapJump && pressed(f, IN.UP))) {
      if (f.jumps > 0) {
        f.jumps -= f.jumps === F.jumps ? 2 : 1;
        if (f.jumps < 0) f.jumps = 0;
        f.vy = -F.djump; f.vx = d * F.air * 0.8; f.ff = false; f.state = 'jump'; f.t = 0; f.kvx *= 0.3; f.kvy = 0;
        m.events.push({ e: 'djump', i: f.i });
        return;
      }
    }
    if (pressed(f, IN.SHIELD) && !f.airdodge) {
      f.airdodge = true; f.state = 'airdodge'; f.t = 0; f.invuln = Math.max(f.invuln, 22);
      f.adx = d; f.ady = up ? -1 : down ? 1 : 0; return;
    }
    if (pressed(f, IN.B)) { special(m, f, up, down, d); return; }
    if (pressed(f, IN.A)) {
      startMove(m, f, up ? 'uair' : down ? 'dair' : d === f.face ? 'fair' : d === -f.face ? 'bair' : 'nair');
      return;
    }
    if (pressed(f, IN.DOWN) && f.vy > -1) f.ff = true;
    airDrift(f, F, d);
    f.state = f.state === 'tumble' ? 'tumble' : f.vy < 0 ? 'jump' : 'fall';
  }
}

function airDrift(f, F, d) {
  const target = d * F.air;
  if (d) f.vx += Math.sign(target - f.vx) * Math.min(Math.abs(target - f.vx), F.airAcc);
  else f.vx *= 0.985;
}

function special(m, f, up, down, d) {
  if (d && !up && !down) f.face = d;
  const name = up ? 'uspec' : down ? 'dspec' : d ? 'sspec' : 'nspec';
  const mv = def(f).moves[name];
  if (mv.proj?.one && m.projs.some((p) => p.owner === f.i && p.kind === mv.proj.kind)) return;
  if (name === 'uspec' && f.helpless) return;
  startMove(m, f, name);
}

function startMove(m, f, name) {
  const mv = def(f).moves[name];
  f.state = 'attack'; f.move = name; f.mt = 0; f.t = 0; f.hitSet = []; f.rehit = {}; f.charge = 0;
  if (mv.pound && !f.ground) { f.vy = 0; f.vx = 0; }
  if (!mv.air && !mv.special && f.ground && !mv.carry) f.vx *= 0.3;
}

function attackStep(m, f) {
  const F = def(f), mv = F.moves[f.move];
  // charging (hold B)
  if (mv.charge && f.mt === mv.charge.f && held(f, IN.B) && f.charge < mv.charge.max) { f.charge++; return physicsOnly(m, f); }
  f.mt++;
  const t = f.mt;
  if (mv.drive && t >= mv.drive.f0 && t <= mv.drive.f1) {
    if (mv.drive.vx != null) f.vx = f.face * mv.drive.vx;
    if (mv.drive.vy != null) { f.vy = mv.drive.vy; f.ground = false; f.plat = -1; }
  }
  if (mv.steer) { const d = hdir(f); f.vx += d * 0.25; f.vx = Math.max(-mv.steer, Math.min(mv.steer, f.vx)); }
  if (mv.pound) {
    if (!f.ground && t > 6) { f.vy = 8.5; f.vx = 0; f.mt = Math.min(f.mt, 30); }
    if (f.ground && t > 6 && !f.waved) {
      f.waved = true;
      m.events.push({ e: 'pound', i: f.i, x: f.x, y: f.y });
      for (const o of m.fighters) {
        if (o === f || !alive(o) || o.invuln > 0 || !o.ground || Math.abs(o.x - f.x) > mv.wave.w + def(o).w || Math.abs(o.y - f.y) > 6) continue;
        applyHit(m, f, o, { ...mv.wave }, o.x >= f.x ? 1 : -1);
      }
      f.mt = mv.len - 12;
    }
  } else f.waved = false;
  if (mv.proj && t === mv.proj.f) {
    const p = mv.proj, F2 = F;
    m.projs.push({ owner: f.i, kind: p.kind, x: f.x + f.face * (F2.w + 4), y: f.y - F2.h * 0.6, vx: p.vx * f.face, vy: p.vy,
      grav: p.grav || 0, drag: p.drag || 1, ret: p.ret || 0, life: p.life, dmg: p.dmg, ang: p.ang, base: p.base, grow: p.grow,
      w: p.w, h: p.h, face: f.face, t: 0, hit: [] });
    m.events.push({ e: 'throw', i: f.i, kind: p.kind });
  }
  if (mv.turret && t === mv.turret.f) {
    m.projs = m.projs.filter((p) => !(p.owner === f.i && p.kind === 'turret'));
    m.projs.push({ owner: f.i, kind: 'turret', x: f.x + f.face * (F.w + 6), y: f.y - 6, vx: 0, vy: 0, grav: 0.4, drag: 1, ret: 0, life: 540,
      dmg: 0, ang: 0, base: 0, grow: 0, w: 6, h: 6, face: f.face, t: 0, hit: [], turret: true });
    m.events.push({ e: 'turret', i: f.i });
  }
  if (t >= mv.len) {
    f.state = f.ground ? 'idle' : 'fall'; f.t = 0; f.move = null;
    if (mv.helpless && !f.ground) f.helpless = true;
  }
  physicsOnly(m, f);
}

function physicsOnly(m, f) {
  const F = def(f);
  if (!f.ground) { const d = hdir(f); const mv = F.moves[f.move]; if (!mv?.drive && !mv?.steer && !mv?.pound) airDrift(f, F, d); }
  else if (!def(f).moves[f.move]?.drive) f.vx *= def(f).moves[f.move]?.carry ? 0.95 : 0.8;
}

// ---------------------------------------------------------------- movement and collisions

function physics(m, f) {
  const F = def(f), st = STAGES[m.stage];
  const stunned = f.state === 'hit';
  // gravity (light while launched, so big hits carry)
  if (!f.ground) {
    const g = stunned ? F.grav * 0.35 : F.grav;
    const max = f.ff ? F.ff : F.fall;
    if (f.state === 'airdodge' && f.t < 10) { /* the dodge carries you */ }
    else f.vy = Math.min(max, f.vy + g);
    if (f.ff && f.vy > 0) f.vy = F.ff;
  }
  // knockback decays
  const k = Math.hypot(f.kvx, f.kvy);
  if (k > 0) {
    const nk = Math.max(0, k - DECAY);
    f.kvx *= nk / k; f.kvy *= nk / k;
  }
  const ox = f.x, oy = f.y;
  f.x += f.vx + f.kvx;
  f.y += f.vy + f.kvy;
  // the main platform: a solid block
  const mp = st.main;
  const wasAbove = oy <= mp.y + 0.01;
  if (f.x + F.w > mp.x0 && f.x - F.w < mp.x1 && f.y > mp.y && f.y - F.h < mp.y + mp.depth) {
    if (wasAbove && f.vy + f.kvy >= 0) { land(m, f, mp.y, -1); }
    else if (oy - F.h >= mp.y + mp.depth) { f.y = mp.y + mp.depth + F.h; f.vy = Math.max(0, f.vy); f.kvy = Math.abs(f.kvy) * 0.4; }
    else { // a wall
      if (ox <= mp.x0) f.x = mp.x0 - F.w; else if (ox >= mp.x1) f.x = mp.x1 + F.w; else f.y = mp.y;
      if (stunned) f.kvx = -f.kvx * 0.5; else f.vx = 0;
    }
  }
  // thin platforms: land when falling onto them, unless dropping through
  if (!f.ground && f.vy + f.kvy >= 0 && f.drop <= 0 && !(stunned && held(f, IN.DOWN))) {
    for (let i = 0; i < m.stageState.plats.length; i++) {
      const p = platRect(m, i);
      if (f.x >= p.x0 - 2 && f.x <= p.x1 + 2 && oy <= p.y + 0.5 + Math.max(0, m.stageState.plats[i].dy) && f.y >= p.y) { land(m, f, p.y, i); break; }
    }
  }
  // walking off an edge
  if (f.ground) {
    let on;
    if (f.plat >= 0) { const p = platRect(m, f.plat); on = f.x >= p.x0 - 2 && f.x <= p.x1 + 2; f.y = p.y; }
    else on = f.x >= mp.x0 && f.x <= mp.x1;
    if (!on) { f.ground = false; f.plat = -1; if (f.state === 'idle' || f.state === 'run' || f.state === 'crouch') f.state = 'fall'; }
  }
  // ledges: falling past a corner of the main platform, facing it
  if (!f.ground && f.ledgeCool <= 0 && f.vy >= 0 && ['fall', 'jump', 'tumble', 'attack'].includes(f.state) && (f.state !== 'attack' || def(f).moves[f.move]?.helpless || f.helpless)) {
    for (const side of [-1, 1]) {
      const lx = side < 0 ? mp.x0 : mp.x1;
      if (Math.abs(f.x - (lx + side * F.w)) < 12 && f.y - mp.y > 2 && f.y - mp.y < F.h + 14 && !m.fighters.some((o) => o !== f && o.state === 'ledge' && o.ledge === side)) {
        f.state = 'ledge'; f.ledge = side; f.t = 0; f.x = lx + side * F.w; f.y = mp.y + F.h * 0.7; f.vx = f.vy = f.kvx = f.kvy = 0;
        f.face = -side; f.jumps = F.jumps; f.helpless = false; f.airdodge = false; f.invuln = Math.max(f.invuln, f.ledgeT > 0 ? 0 : 40); f.ledgeT = 1;
        m.events.push({ e: 'ledge', i: f.i });
        break;
      }
    }
  }
}

function land(m, f, y, plat) {
  const F = def(f);
  f.y = y; f.plat = plat;
  const hard = f.vy > 3;
  f.vy = 0; f.kvy = 0;
  if (!f.ground) {
    f.ground = true; f.ff = false; f.ledgeT = 0;
    if (f.state === 'attack') {
      const mv = F.moves[f.move];
      if (mv.air) { f.state = 'land'; f.t = 0; f.landLag = mv.land || 4; f.move = null; }
      else if (mv.helpless || mv.drive?.vy) { f.state = 'land'; f.t = 0; f.landLag = 12; f.move = null; }
    } else if (f.state === 'hit') { if (f.hitstun > 8 && Math.hypot(f.kvx, f.kvy) > 3) { f.vy = -2; f.ground = false; f.plat = -1; f.kvy = -Math.abs(f.kvy) * 0.5; } }
    else if (f.state === 'airdodge') { f.state = 'land'; f.t = 0; f.landLag = 10; }
    else if (['fall', 'jump', 'tumble'].includes(f.state)) { f.state = 'land'; f.t = 0; f.landLag = f.helpless ? 14 : 3; }
    if (f.ground) { f.kvx *= 0.5; m.events.push({ e: 'land', i: f.i, hard }); }
  }
}

function ledgeStep(m, f) {
  const F = def(f), mp = STAGES[m.stage].main, side = f.ledge;
  f.t++;
  if (f.invuln > 0) f.invuln--;
  const d = hdir(f);
  const leave = (cool) => { f.state = 'fall'; f.t = 0; f.ledge = -1; f.ledgeCool = cool; };
  if (pressed(f, IN.JUMP) || (f.tapJump && pressed(f, IN.UP))) {
    leave(20); f.vy = -F.jump * 1.05; f.x -= side * 2; f.ground = false; f.jumps = Math.max(0, F.jumps - 1); f.state = 'jump';
    m.events.push({ e: 'jump', i: f.i });
  } else if (f.t > 8 && (pressed(f, IN.UP) || d === -side || pressed(f, IN.A))) {
    f.state = 'idle'; f.t = 0; f.ledge = -1; f.x = (side < 0 ? mp.x0 : mp.x1) - side * (F.w + 4); f.y = mp.y; f.ground = true; f.plat = -1; f.invuln = Math.max(f.invuln, 10);
  } else if (pressed(f, IN.DOWN) || d === side) { leave(30); f.x += side * 2; }
  else if (f.t > 300) leave(45);
}

function ko(m, f) {
  f.stocks--; f.falls++;
  m.events.push({ e: 'ko', i: f.i, x: f.x, y: f.y, by: f.lastHit });
  if (f.lastHit >= 0 && f.lastHit !== f.i) m.fighters[f.lastHit].kos++;
  // anyone holding or held lets go
  for (const o of m.fighters) { if (o.grabbed === f.i) o.grabbed = -1; if (o.state === 'grab' && f.state === 'grabbed') { o.state = 'idle'; o.t = 0; } }
  Object.assign(f, { vx: 0, vy: 0, kvx: 0, kvy: 0, dmg: 0, hitstun: 0, hitlag: 0, move: null, grabbed: -1, ledge: -1, lastHit: -1, helpless: false, ff: false, shield: SHIELD_MAX });
  if (f.stocks <= 0) { f.state = 'out'; return; }
  const st = STAGES[m.stage];
  f.state = 'respawn'; f.t = 0; f.x = st.respawn.x + (f.i % 2 ? 24 : -24); f.y = st.respawn.y; f.ground = false; f.plat = -1; f.jumps = def(f).jumps;
}

// ---------------------------------------------------------------- hitting

function hurtbox(f) { const F = def(f); return { x0: f.x - F.w, x1: f.x + F.w, y0: f.y - F.h, y1: f.y }; }

function boxOf(f, hb, side = f.face) {
  return { x0: f.x + side * hb.x - hb.w, x1: f.x + side * hb.x + hb.w, y0: f.y - hb.y - hb.h, y1: f.y - hb.y + hb.h };
}
const overlap = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

function hits(m, f) {
  if (f.state !== 'attack' || f.hitlag > 0) return;
  const mv = def(f).moves[f.move];
  const t = f.mt;
  if (mv.grab && t >= mv.grab.f0 && t <= mv.grab.f1) {
    const box = boxOf(f, mv.grab);
    for (const o of m.fighters) {
      if (o === f || !alive(o) || o.state === 'respawn' || o.invuln > 0 || o.state === 'grabbed' || o.state === 'ledge' || !o.ground) continue;
      if (overlap(box, hurtbox(o))) {
        o.state = 'grabbed'; o.grabbed = f.i; o.t = 0; o.move = null; o.kvx = o.kvy = 0;
        f.state = 'grab'; f.t = 0; f.move = null;
        m.events.push({ e: 'grab', i: f.i, o: o.i });
        return;
      }
    }
  }
  if (!mv.hits) return;
  let chargeMul = 1;
  if (mv.charge) chargeMul = 1 + f.charge / mv.charge.max * 0.9;
  for (let h = 0; h < mv.hits.length; h++) {
    const hb = mv.hits[h];
    if (t < hb.f0 || t > hb.f1) continue;
    if (mv.pound && !(t > 6 && !f.ground)) continue;
    const box = boxOf(f, hb);
    for (const o of m.fighters) {
      if (o === f || !alive(o) || o.state === 'respawn' || o.invuln > 0 || o.state === 'grabbed') continue;
      if (o.team === f.team) continue;
      const key = o.i;
      if (hb.every) { if ((f.rehit[key] ?? -99) > t - hb.every) continue; }
      else if (f.hitSet.includes(key)) continue;
      if (!overlap(box, hurtbox(o))) continue;
      f.hitSet.push(key); f.rehit[key] = t;
      applyHit(m, f, o, { ...hb, dmg: hb.dmg * chargeMul, grow: hb.grow * chargeMul }, f.face);
      if (o.countered) { o.countered = false; return; }
    }
  }
}

// One hit lands. `face` is the attacker's facing (angles are relative to it).
export function applyHit(m, a, o, hb, face, isThrow = false) {
  const O = def(o);
  // a counter in its window turns the hit around
  if (!isThrow && o.state === 'attack') {
    const mv = O.moves[o.move];
    if (mv?.counter && o.mt >= mv.counter.f0 && o.mt <= mv.counter.f1 && a.i !== o.i) {
      const c = mv.counter;
      o.mt = c.f1 + 1; o.face = a.x >= o.x ? 1 : -1; o.invuln = Math.max(o.invuln, 12);
      m.events.push({ e: 'counter', i: o.i });
      applyHit(m, o, a, { dmg: Math.max(8, (hb.dmg || 0) * c.mult), ang: c.ang, base: c.base, grow: c.grow }, o.face, true);
      a.countered = true;
      return;
    }
  }
  // shields block
  if (!isThrow && o.state === 'shield') {
    o.shield -= (hb.dmg || 0) * 1.1;
    const push = Math.min(3, 0.6 + (hb.dmg || 0) * 0.12);
    o.vx = (a.x <= o.x ? 1 : -1) * push;
    a.hitlag = o.hitlag = 3 + Math.floor((hb.dmg || 0) / 4);
    m.events.push({ e: 'block', i: o.i, x: o.x, y: o.y - O.h / 2 });
    if (o.shield <= 0) { o.state = 'shieldbreak'; o.t = 0; o.vy = -6; o.ground = false; m.events.push({ e: 'shieldbreak', i: o.i }); }
    return;
  }
  const dmg = Math.round((hb.dmg || 0) * 10) / 10;
  o.dmg = Math.min(999, o.dmg + dmg);
  a.dealt += dmg;
  let kb = (hb.base + hb.grow * o.dmg / 100) * (100 / O.weight);
  if (o.state === 'crouch') kb *= 0.85;
  let ang = hb.ang;
  // spikes on the ground pop up instead
  if (o.ground && ang < 0) ang = 30;
  o.kvx = cosd(ang) * kb * face;
  o.kvy = -sind(ang) * kb;
  o.vx = 0; o.vy = Math.min(o.vy, 0);
  if (o.kvy < -0.5 || !o.ground) { o.ground = false; o.plat = -1; }
  o.hitstun = Math.floor(kb * 5.2) + 2;
  o.state = 'hit'; o.t = 0; o.move = null; o.helpless = false; o.ff = false;
  o.lastHit = a.i;
  o.face = -face;
  if (o.state === 'grab' || o.grabbed >= 0) o.grabbed = -1;
  for (const g of m.fighters) if (g.state === 'grabbed' && g.grabbed === o.i) { g.state = 'fall'; g.t = 0; g.grabbed = -1; }
  const lag = 3 + Math.floor(dmg / 3);
  a.hitlag = lag; o.hitlag = lag;
  m.events.push({ e: 'hit', i: o.i, by: a.i, dmg, kb, x: o.x, y: o.y - O.h / 2, strong: kb > 5 });
}

// ---------------------------------------------------------------- thrown things

function projStep(m) {
  const out = [];
  for (const p of m.projs) {
    p.t++;
    const owner = m.fighters[p.owner];
    if (p.turret) {
      p.vy = Math.min(5, p.vy + p.grav);
      p.y += p.vy;
      const st = STAGES[m.stage];
      if (p.x > st.main.x0 && p.x < st.main.x1 && p.y >= st.main.y - p.h) { p.y = st.main.y - p.h; p.vy = 0; }
      for (let i = 0; i < m.stageState.plats.length; i++) { const r = platRect(m, i); if (p.x > r.x0 && p.x < r.x1 && p.y >= r.y - p.h && p.y - p.vy <= r.y - p.h + 1) { p.y = r.y - p.h; p.vy = 0; } }
      if (p.t % 75 === 40) {
        out.push({ owner: p.owner, kind: 'bolt', x: p.x + p.face * 8, y: p.y - 2, vx: 3.6 * p.face, vy: 0, grav: 0, drag: 1, ret: 0, life: 70, dmg: 4, ang: 30, base: 1.6, grow: 1.3, w: 3, h: 2, face: p.face, t: 0, hit: [] });
        m.events.push({ e: 'bolt', i: p.owner });
      }
      if (p.t < p.life && p.y < STAGES[m.stage].blast.b) out.push(p);
      continue;
    }
    if (p.ret) {
      p.vx -= p.face * p.ret;
      if (Math.sign(p.vx) !== p.face && owner && Math.abs(p.x - owner.x) < 10 && Math.abs(p.y - (owner.y - 12)) < 16) continue;   // caught
      if (Math.sign(p.vx) !== p.face && owner) p.vy += Math.sign(owner.y - 12 - p.y) * 0.1;
    }
    p.vx *= p.drag; p.vy += p.grav;
    p.x += p.vx; p.y += p.vy;
    let gone = p.t >= p.life;
    const st = STAGES[m.stage];
    if (!p.ret && p.x > st.main.x0 && p.x < st.main.x1 && p.y > st.main.y && p.y < st.main.y + st.main.depth) gone = true;
    const box = { x0: p.x - p.w, x1: p.x + p.w, y0: p.y - p.h, y1: p.y + p.h };
    for (const o of m.fighters) {
      if (gone) break;
      if (o.i === p.owner || !alive(o) || o.state === 'respawn' || o.invuln > 0 || o.team === owner?.team) continue;
      const k = o.i + (p.ret && Math.sign(p.vx) !== p.face ? 10 : 0);
      if (p.hit.includes(k)) continue;
      if (!overlap(box, hurtbox(o))) continue;
      p.hit.push(k);
      applyHit(m, owner, o, p, Math.sign(p.vx) || p.face);
      if (!p.ret) gone = true;
    }
    if (!gone && Math.abs(p.x) < 600 && p.y < 400) out.push(p);
  }
  m.projs = out;
}

// Stage hazards (the Foundry's vents).
function hazard(m) {
  const st = STAGES[m.stage];
  if (!st.vents) return;
  const t = m.stageState.t % 600;
  const v = st.vents[Math.floor(m.stageState.t / 600) % st.vents.length];
  m.stageState.vent = t >= 420 && t < 510 ? 1 : t >= 510 && t < 550 ? 2 : 0;
  m.stageState.ventX = v;
  if (m.stageState.vent !== 2) return;
  if (t === 510) m.events.push({ e: 'vent', x: v });
  for (const o of m.fighters) {
    if (!alive(o) || o.state === 'respawn' || o.invuln > 0 || Math.abs(o.x - v) > 14 + def(o).w || o.y < -90) continue;
    if (o.ventHit === Math.floor(m.stageState.t / 600)) continue;
    o.ventHit = Math.floor(m.stageState.t / 600);
    const fake = { i: -1, dealt: 0, x: v, team: -1 };
    applyHit(m, fake, o, { dmg: 12, ang: 90, base: 3.6, grow: 2.6 }, 1, true);
    o.lastHit = -1;
  }
}

// A number that changes if anything about the match differs: both phones compare it.
export function hashMatch(m) {
  let h = 2166136261 ^ m.frame;
  const mix = (v) => { h = Math.imul(h ^ (Math.round(v * 64) | 0), 16777619); };
  for (const f of m.fighters) { mix(f.x); mix(f.y); mix(f.dmg); mix(f.stocks); mix(f.vx); mix(f.vy); mix(f.kvx); mix(f.kvy); }
  mix(m.projs.length); mix(m.seed);
  return h >>> 0;
}

export { stageAt };
