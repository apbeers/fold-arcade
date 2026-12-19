// Cragmoor: The bow and the shield. Hold X with a bow to draw it, let go to shoot (a tap shoots a quick,
// weak arrow); arrows fly, drop, hit creatures and stick in blocks, where you can pick them up again.
// Hold X with a shield to raise it: hits from in front are blocked, and you walk slower.

import { S, world, R, T, give, toast, lookDir, heldSlot, EYE } from './state.js';
import { B, I, ITEMS, BLOCKS } from './defs.js';
import { MOBS, damageMob, alertPets } from './mobs.js';
import { countItem, removeItem, wear } from './inventory.js';
import { mobHooks } from './creatures.js';
import { arrowFire } from './fire.js';

const FULL_DRAW = 0.9;      // seconds to draw the bow all the way
let nextId = 1;

// Each step: the bow being drawn or let go, the shield raised. Returns true when it used the X button.
export function updateHeldGear(dt, k) {
  const P = S.player, inp = k.input, slot = heldSlot(), it = slot && ITEMS[slot.id];
  P.blocking = false;
  if (it?.shield) {
    P.blocking = inp.held('x') && !P.riding;
    return P.blocking || inp.pressed('x');
  }
  if (!it?.bow) { P.draw = 0; return false; }
  const hasArrows = S.creative || countItem(P.inv, I.arrow) > 0;
  if (inp.pressed('zl')) { if (hasArrows) shoot(k, 0.45); else toast('No arrows'); return true; }   // a tap on the pad
  if (inp.held('x')) {
    if (!hasArrows) { if (inp.pressed('x')) toast('No arrows'); return true; }
    P.draw = Math.min(FULL_DRAW, (P.draw || 0) + dt);
    return true;
  }
  if (P.draw > 0) { const d = P.draw; P.draw = 0; if (d > 0.12) shoot(k, d / FULL_DRAW); return true; }
  return false;
}

function shoot(k, power) {
  const P = S.player, d = lookDir(P), sp = 10 + 24 * power;
  S.arrows.push({ id: nextId++, x: P.x + d[0] * 0.4, y: P.y + EYE - 0.1 + d[1] * 0.4, z: P.z + d[2] * 0.4,
    vx: d[0] * sp, vy: d[1] * sp, vz: d[2] * sp, dmg: Math.round(1 + 5 * power), life: 6, stuck: false, mine: true });
  if (!S.creative) { removeItem(P.inv, I.arrow, 1); if (wear(P.inv, P.hand)) toast('Your bow broke', '#ff9a8a'); }
  k.sound.tone({ freq: 220, to: 120, dur: 0.12, type: 'triangle', vol: 0.1 });
  k.sound.noise({ dur: 0.08, vol: 0.04 });
  R?.doSwing();
  S.stats.shots = (S.stats.shots || 0) + 1;
}

// Arrows in flight and stuck in things.
export function updateArrows(dt, k) {
  const P = S.player;
  S.arrows = S.arrows.filter((a) => {
    a.life -= dt;
    if (a.stuck) {
      if (a.mine && Math.hypot(a.x - P.x, a.y - (P.y + 0.8), a.z - P.z) < 1.4) {   // walk past to pick it up
        if (!S.creative) give(I.arrow, 1);
        k.sound.tone({ freq: 1100, to: 1500, dur: 0.05, vol: 0.05 });
        return false;
      }
      return a.life > 0;
    }
    const n = 6;
    const w = S.weather, ws = Math.max(0, Math.min(1, w?.wind || 0)) * 1.8;   // the wind carries an arrow a little
    a.vx += Math.cos(w?.dir || 0) * ws * dt; a.vz += Math.sin(w?.dir || 0) * ws * dt;
    for (let i = 0; i < n; i++) {
      a.vy -= 14 * dt / n;
      a.x += a.vx * dt / n; a.y += a.vy * dt / n; a.z += a.vz * dt / n;
      for (const m of S.mobs) {
        if (m.hp <= 0 || m === P.riding || MOBS[m.type].boat || m.type.startsWith('friend') || (m.tame && MOBS[m.type].pet)) continue;
        if (Math.abs(a.x - m.x) < m.w + 0.15 && Math.abs(a.z - m.z) < m.w + 0.15 && a.y > m.y && a.y < m.y + m.h + 0.1) {
          hitMob(m, a, k);
          return false;
        }
      }
      const id = world.get(Math.floor(a.x), Math.floor(a.y), Math.floor(a.z));
      if (id === B.fire || id === B.lava) a.lit = true;        // through fire: a burning arrow (fire.js)
      if (a.lit && R && Math.random() < 0.3) R.steam(a.x, a.y, a.z, 1, [1, 0.6, 0.15], 0.3);
      if (id > 0 && BLOCKS[id].solid) {
        a.x -= a.vx * dt / n * 0.5; a.y -= a.vy * dt / n * 0.5; a.z -= a.vz * dt / n * 0.5;
        a.stuck = true; a.life = 30;
        if (a.lit) { a.lit = false; arrowFire(a); }
        k.sound.tone({ freq: 300, to: 200, dur: 0.05, type: 'triangle', vol: 0.06 });
        return true;
      }
    }
    return a.life > 0 && a.y > -10;
  });
}

function hitMob(m, a, k) {
  const P = S.player;
  if (T.guest) { T.s.send('hit', { id: m.id, dmg: a.dmg, x: a.x - a.vx * 0.05, z: a.z - a.vz * 0.05 }, 0); m.hurtT = 0.35; }
  else { m.lastHit = null; damageMob(S, m, a.dmg, { x: a.x - a.vx, z: a.z - a.vz }, mobHooks(k)); alertPets(S, m); if (a.lit) m.burnT = 4; }
  if (MOBS[m.type].neutral && !m.tame) { m.angry = 20; m.foe = P; }
  R?.burst(a.x, a.y, a.z, BLOCKS[B.redbloom].side, 5, 1.5);
  k.sound.play('hit');
  S.stats.hits = (S.stats.hits || 0) + 1;
}

// A hit on the player: does the raised shield stop it? (from: where the hit came from)
export function shieldBlocks(from, k) {
  const P = S.player;
  if (!P.blocking || !from || from.x == null) return false;
  const d = lookDir(P), dx = from.x - P.x, dz = from.z - P.z, l = Math.hypot(dx, dz) || 1;
  if ((dx * d[0] + dz * d[2]) / (l * (Math.hypot(d[0], d[2]) || 1)) < 0.3) return false;   // from behind or the side
  if (!S.creative && wear(P.inv, P.hand)) toast('Your shield broke', '#ff9a8a');
  k.sound.tone({ freq: 180, to: 140, dur: 0.08, type: 'square', vol: 0.08 });
  k.sound.noise({ dur: 0.06, vol: 0.05 });
  P.vx -= dx / l * 2; P.vz -= dz / l * 2;
  return true;
}

// For the renderer.
export function arrowsView() {
  const view = (a, id) => ({ id, x: a.x, y: a.y, z: a.z, yaw: Math.atan2(a.vx, a.vz), pitch: Math.atan2(a.vy, Math.hypot(a.vx, a.vz)), stuck: a.stuck });
  // the siege's soldiers' arrows too (siege.js S.bolts), numbered apart from yours
  return [...S.arrows.map((a) => view(a, a.id)), ...(S.bolts || []).map((a) => view(a, 'b' + a.id))];
}
