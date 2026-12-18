// Computer fighters. cpuThink(m, f) returns input bits like a player's, using only the
// match state and the match's own random numbers, so CPUs behave the same on both
// phones in a two-phone match.

import { IN, rng } from './sim.js';
import { FIGHTERS } from './fighters.js';
import { STAGES } from './stages.js';

// level 0 easy, 1 normal, 2 hard
const LEVELS = [
  { react: 24, aggro: 0.35, shield: 0.05, smash: 0.25, miss: 0.35 },
  { react: 12, aggro: 0.65, shield: 0.25, smash: 0.5, miss: 0.12 },
  { react: 5, aggro: 0.9, shield: 0.5, smash: 0.75, miss: 0.02 },
];

export function cpuThink(m, f) {
  const L = LEVELS[Math.max(0, Math.min(2, f.cpu - 1))];
  const F = FIGHTERS[f.def], st = STAGES[m.stage], mp = st.main;
  const ai = f.ai;
  let bits = 0;
  const toward = (x) => (x < f.x - 3 ? IN.LEFT : x > f.x + 3 ? IN.RIGHT : 0);

  if (f.state === 'respawn') return (f.t > 90 && rng(m) < 0.05) ? IN.DOWN : 0;

  // hanging on a ledge: wait a moment, then get up or jump
  if (f.state === 'ledge') {
    if (f.t > 10 + ((f.i * 7 + m.frame) % 20)) return rng(m) < 0.5 ? IN.UP : IN.JUMP;
    return 0;
  }

  // off the stage: get back
  const off = f.x < mp.x0 - 2 || f.x > mp.x1 + 2 || (f.y > mp.y + 2 && !f.ground);
  if (off && !f.ground) {
    bits |= toward(0);
    const below = f.y > mp.y - 10;
    if (f.vy > 0.5 && f.jumps > 0 && (below || Math.abs(f.x) > mp.x1 + 40) && !(f.prev & IN.JUMP)) bits |= IN.JUMP;
    else if (f.jumps === 0 && f.vy > 0 && (f.y > mp.y - 30 || Math.abs(f.x) > mp.x1 + 50) && !f.helpless && f.state !== 'attack' && !(f.prev & IN.B)) bits |= IN.B | IN.UP;
    return bits;
  }

  // pick the nearest opponent
  let tgt = null, best = 1e9;
  for (const o of m.fighters) {
    if (o === f || o.stocks <= 0 || o.state === 'out' || o.state === 'respawn' || o.team === f.team) continue;
    const d = Math.abs(o.x - f.x) + Math.abs(o.y - f.y) * 0.7;
    if (d < best) { best = d; tgt = o; }
  }
  if (!tgt) return 0;

  // think every few frames, hold the decision in between
  if (--ai.t > 0) {
    let b = ai.hold;
    if (ai.press && ai.t === ai.pressAt) b |= ai.press;
    return b;
  }
  ai.t = L.react + Math.floor(rng(m) * 6);
  ai.hold = 0; ai.press = 0; ai.pressAt = ai.t;

  const dx = tgt.x - f.x, dy = tgt.y - f.y, adx = Math.abs(dx);
  const reach = (F.w + 16) * F.reach + 6;
  const facing = Math.sign(dx) || f.face;
  const dir = facing > 0 ? IN.RIGHT : IN.LEFT;
  const nearEdge = f.ground && f.plat < 0 && ((f.x < mp.x0 + 18 && dx < 0) || (f.x > mp.x1 - 18 && dx > 0));
  const targetAttacking = tgt.state === 'attack' && adx < reach + 20;

  // defend
  if (targetAttacking && f.ground && rng(m) < L.shield) { ai.hold = IN.SHIELD; ai.t = 14; return ai.hold; }

  // they're far: come closer (or throw something)
  if (adx > reach || Math.abs(dy) > 40) {
    const proj = F.specials.nspec.proj;
    if (proj && adx > 70 && Math.abs(dy) < 30 && rng(m) < 0.25 * L.aggro) { ai.press = IN.B; ai.hold = f.face === facing ? 0 : dir; return ai.hold | IN.B; }
    if (!nearEdge || Math.abs(dy) > 40) ai.hold = dir;
    if (dy < -36 && f.ground && rng(m) < 0.5) ai.press = IN.JUMP;
    if (dy > 30 && f.plat >= 0 && rng(m) < 0.4) ai.press = IN.DOWN;
    if (!f.ground && dy < -20 && f.jumps > 0 && f.vy > 0 && rng(m) < 0.4) ai.press = IN.JUMP;
    ai.t = Math.min(ai.t, 8);
    return ai.hold | ai.press;
  }

  // close: attack
  if (rng(m) > L.aggro) { ai.hold = rng(m) < 0.5 ? 0 : (dx > 0 ? IN.LEFT : IN.RIGHT); return ai.hold; }
  if (rng(m) < L.miss) { ai.press = IN.A; return IN.A; }
  const killing = tgt.dmg > 85 + (FIGHTERS[tgt.def].weight - 100);
  if (f.ground) {
    if (dy < -22) {
      if (killing && rng(m) < L.smash) { ai.press = IN.A | IN.SMASH | IN.UP; ai.hold = IN.UP | IN.SMASH; }
      else if (rng(m) < 0.5) { ai.press = IN.A; ai.hold = IN.UP; }
      else { ai.press = IN.JUMP; ai.hold = dir; ai.t = 6; ai.next = 'uair'; }
    } else if (killing && rng(m) < L.smash) {
      const down = rng(m) < 0.3;
      ai.hold = (down ? IN.DOWN : dir) | IN.SMASH; ai.press = IN.A;
    } else {
      const r = rng(m);
      if (r < 0.18 && tgt.ground) { ai.hold = dir; ai.press = IN.GRAB; }
      else if (r < 0.4) { ai.press = IN.A; ai.hold = 0; }
      else if (r < 0.65) { ai.press = IN.A; ai.hold = dir; }
      else if (r < 0.8) { ai.press = IN.A; ai.hold = IN.DOWN; }
      else { ai.press = IN.B; ai.hold = dir; }
    }
    if (f.face !== facing && !(ai.hold & (IN.LEFT | IN.RIGHT))) { ai.hold |= dir; }
  } else {
    if (dy < -14) { ai.press = IN.A; ai.hold = IN.UP; }
    else if (dy > 14) { ai.press = IN.A; ai.hold = IN.DOWN; }
    else if (f.face === facing) { ai.press = IN.A; ai.hold = dir; }
    else { ai.press = IN.A; ai.hold = facing > 0 ? IN.LEFT : IN.RIGHT; }
  }
  // grabbed someone: throw them toward the nearest edge
  if (f.state === 'grab') { ai.hold = tgt.x < 0 ? IN.LEFT : IN.RIGHT; ai.press = 0; }
  ai.pressAt = ai.t;
  // press on the first frame of the decision
  return ai.hold | ai.press;
}
