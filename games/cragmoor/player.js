// Cragmoor: The player each step: looking, moving, jumping, swimming, mining, using; health, hunger, damage, death and respawn.
// Split out of game.js; see games/cragmoor/AGENTS.md for the map.

import { step, GRAVITY, canHop, gateNudge, current } from './physics.js';
import { BLOCKS, ITEMS, B, I, breakInfo, needsTool, SOLID } from './defs.js';
import { MOBS, damageMob, alertPets, isPeaceful, isMonster } from './mobs.js';
import { wear, armorPoints, isBlockItem } from './inventory.js';
import { openScreen, closeScreen } from './screens.js';
import { EYE, REACH, S, world, R, T, toast, itemTag, lookDir, heldSlot } from './state.js';
import { snd, groundAt } from './sounds.js';
import { breakBlock, interact, eat, place, till, EAT_TIME } from './actions.js';
import { throwEgg, trample, toss } from './farm.js';
import { feedAnimal, mount, dismount, rideTick, placeBoat, mobHooks } from './creatures.js';
import { useRod } from './fishing.js';
import { fillBucket, pourBucket } from './bucket.js';
import { openMap } from './mapview.js';
import { updateHeldGear, shieldBlocks } from './combat.js';

// The direction with the longest clear view at eye level, so a new game doesn't start facing a hill.
export function openYaw(P) {
  let best = 0, bestD = -1;
  for (let a = 0; a < 8; a++) {
    const yaw = a * Math.PI / 4, dx = -Math.sin(yaw), dz = -Math.cos(yaw);
    let d = 0;
    while (d < 24 && !world.isSolid(P.x + dx * d, P.y + EYE, P.z + dz * d) && !world.isSolid(P.x + dx * d, P.y + EYE + 1, P.z + dz * d)) d += 0.5;
    if (d > bestD) { bestD = d; best = yaw; }
  }
  return best;
}

// ---------------------------------------------------------------- damage
// A Peaceful player takes a quarter of what a creature does (at least half a point).
export const gentleDmg = (dmg) => Math.max(0.5, dmg / 4);

// A creature (or its spit) hurts a player: you, or on the host a guest's figure. Every creature's hit
// goes through here, so each player's own mode counts: a night monster leaves a Peaceful player alone
// unless that player provoked it (hit it: m.foe); anything else that can hurt them (an
// animal hitting back) does a quarter of the harm, and one such hit never takes their last heart.
// Returns false when the creature left them alone.
export function harmPlayer(p, dmg, source, k) {
  const who = p || S.player;
  const peaceful = isPeaceful(S, who);
  const monster = isMonster(source) && !(source.foe && source.foe === who);
  if (peaceful && monster) return false;
  const gentle = peaceful;
  if (gentle) dmg = gentleDmg(dmg);
  if (who === S.player) hurtPlayer(dmg, source, k, { gentle });
  else T.hurtGuest?.(who, dmg, source, { gentle });
  return true;
}

export function hurtPlayer(dmg, from, k, { armor = true, gentle = false } = {}) {
  const P = S.player;
  if (S.phase !== 'play' || S.creative || S.safeT > 0 || P.hurtT > 0 || P.hp <= 0 || dmg <= 0) return;
  if (shieldBlocks(from, k)) { P.hurtT = 0.25; return; }
  if (armor) {
    const pts = armorPoints(P.armor);
    dmg *= 1 - Math.min(0.8, pts * 0.04);
    for (let i = 0; i < 4; i++) if (P.armor[i] && wear(P.armor, i)) toast('Your armor broke', '#ff9a8a');
  }
  if (gentle) { dmg = Math.max(0.5, dmg); if (P.hp > 2) dmg = Math.min(dmg, P.hp - 2); else dmg = Math.min(dmg, Math.max(0, P.hp - 1)); }
  P.hp = Math.max(0, P.hp - dmg);
  P.hurtT = 0.5;
  if (from?.type && !T.guest) alertPets(S, from);      // your dog or cat goes for it
  P.exhaust += 0.1;
  if (from) {
    const dx = P.x - from.x, dz = P.z - from.z, d = Math.hypot(dx, dz) || 1;
    P.vx += dx / d * 6; P.vz += dz / d * 6; P.vy = Math.max(P.vy, 4.5);
  }
  k.shake(3);
  snd.hurt(k);
  if (P.hp <= 0) die(k);
}

export function die(k) {
  dismount();
  closeScreen(S);
  S.player.eating = null;
  S.phase = 'dead';
  S.player.dead = true;
  S.deadT = 0;
  k.sound.play('die');
}

// at: where to (wake.js: the player's pick); else your bedroll, or where you began.
export function respawn(at = S.bed || S.spawn) {
  const P = S.player;
  const [x, y, z] = at;
  Object.assign(P, { x, y, z, vx: 0, vy: 0, vz: 0, hp: 20, food: 20, exhaust: 0, air: 10, fallPeak: null, frozen: true, hurtT: 0, mine: null, dead: false });
  S.phase = 'play';
}

// Hit a creature and keep B (or the look pad) held: the view turns to follow it, so you can
// chase it with the stick and keep swinging. Let go, kill it, or let it get away to stop.
export function trackFoe(P, inp, dt) {
  const m = P.foe;
  if (!m) return;
  if (!(inp.held('b') || inp.held('zr')) || m.hp <= 0 || !S.mobs.includes(m)) { P.foe = null; return; }
  const tx = m.x - P.x, ty = m.y + m.h * 0.55 - (P.y + EYE), tz = m.z - P.z;
  const flat = Math.hypot(tx, tz);
  if (Math.hypot(flat, ty) > 12) { P.foe = null; return; }
  if (flat < 0.3) return;
  const f = 1 - Math.exp(-10 * dt);
  let dyaw = Math.atan2(-tx, -tz) - P.yaw;
  dyaw = ((dyaw + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  P.yaw += dyaw * f;
  P.pitch += (Math.max(-1.2, Math.min(1.2, Math.atan2(ty, flat))) - P.pitch) * f;
}

export function mobUnderCrosshair(P, maxT) {
  const [dx, dy, dz] = lookDir(P);
  const ox = P.x, oy = P.y + EYE, oz = P.z;
  let best = null, bestT = maxT;
  for (const m of S.mobs) {
    if (m === P.riding) continue;
    const min = [m.x - m.w - 0.1, m.y, m.z - m.w - 0.1], max = [m.x + m.w + 0.1, m.y + m.h, m.z + m.w + 0.1];
    let t0 = 0, t1 = bestT;
    const o = [ox, oy, oz], d = [dx, dy, dz];
    let ok = true;
    for (let a = 0; a < 3; a++) {
      if (Math.abs(d[a]) < 1e-9) { if (o[a] < min[a] || o[a] > max[a]) { ok = false; break; } continue; }
      let ta = (min[a] - o[a]) / d[a], tb = (max[a] - o[a]) / d[a];
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
      if (t0 > t1) { ok = false; break; }
    }
    if (ok && t0 < bestT) { bestT = t0; best = m; }
  }
  return best;
}

export function nearStations(P) {
  const st = new Set();
  for (let y = -3; y <= 3; y++) for (let z = -4; z <= 4; z++) for (let x = -4; x <= 4; x++) {
    const b = world.get(P.x + x, P.y + 1 + y, P.z + z);
    if (b === B.workbench) st.add('bench');
    else if (b === B.forge || b === B.oldpot) st.add('forge');
  }
  return st;
}


// ---------------------------------------------------------------- the player each step

export function updatePlayer(dt, k) {
  const P = S.player, inp = k.input, o = S.opts;
  // ---- look
  // On a computer the mouse has one speed and invert, the kit's (pause menu → Controls → Mouse speed), and
  // Options' Stick speed and Invert stick are a controller's; on a phone they're the look pad's.
  const lk = inp.look(), desk = !!k.desktop;
  const sens = (0.5 + (desk ? 5 : o.sens) * 0.15) * Math.PI;
  P.yaw -= lk.x * sens;
  P.pitch -= lk.y * sens * (!desk && o.invert ? -1 : 1);
  const rx = inp.axis('rx'), ry = inp.axis('ry'), stick = desk ? (0.5 + o.sens * 0.15) / 1.25 : 1;
  P.yaw -= Math.sign(rx) * rx * rx * 3.2 * dt * stick;
  P.pitch -= Math.sign(ry) * ry * ry * 2.4 * dt * stick * (o.invert ? -1 : 1);
  P.pitch = Math.max(-1.55, Math.min(1.55, P.pitch));
  trackFoe(P, inp, dt);

  // ---- hotbar: tap a slot on the screen to hold it, tap the held one again for the bag
  const tp = inp.pointer();
  if (tp.released && tp.y >= k.height - 22 && Math.abs(tp.x - 160) < 91) {
    const i = Math.max(0, Math.min(8, Math.floor((tp.x - 70) / 20)));
    if (i === P.hand) { S.stations = nearStations(P); openScreen(S, 'bag'); return; }
    P.hand = i; announceHand();
  }
  if (inp.pressed('r')) { P.hand = (P.hand + 1) % 9; announceHand(); }
  if (inp.pressed('l')) { P.hand = (P.hand + 8) % 9; announceHand(); }

  // ---- move (or ride)
  const d = inp.dir();
  const mag = Math.min(1, Math.hypot(d.x, d.y));
  if (P.riding) rideTick(dt, k);
  else {
  const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), rx2 = Math.cos(P.yaw), rz2 = -Math.sin(P.yaw);
  let wx = fx * -d.y + rx2 * d.x, wz = fz * -d.y + rz2 * d.x;
  const wl = Math.hypot(wx, wz);
  if (wl > 1) { wx /= wl; wz /= wl; }
  // sprint: flick the stick forward twice quickly and keep it there (double-tap W on a keyboard)
  const fwd = P.fwd ? d.y < -0.35 : d.y < -0.6 && Math.abs(d.x) < 0.7;
  P.flickGap = Math.max(0, (P.flickGap || 0) - dt);
  if (fwd && !P.fwd) P.sprintOn = P.flickGap > 0;
  else if (!fwd && P.fwd) { P.flickGap = 0.35; P.sprintOn = false; }
  P.fwd = fwd;
  // (a keyboard: Ctrl sprints, Shift sneaks: slow, and you don't step off an edge)
  const sprintKey = inp.held('sprint');
  P.sneaking = inp.held('sneak') && !P.flying && !P.inWater && !P.climbing;
  const sprint = (fwd && P.sprintOn) || (!P.flying && (inp.held('select') || sprintKey) && d.y < 0 && !P.sneaking);
  P.sprinting = sprint && (P.food > 6 || S.creative || S.peaceful) && !P.inWater;
  let speed = P.sprinting ? 5.6 : 4.3;
  if (P.inWater) speed = 2.4;
  if (P.flying) speed = (P.sprintOn || sprintKey) && fwd ? 16 : 9;
  if (P.sneaking) speed *= 0.32;
  if (P.mine) speed *= 0.85;
  if (P.blocking || P.draw > 0) speed *= 0.45;      // a raised shield or a drawn bow slows you down
  const accel = P.flying ? 8 : P.onGround ? 14 : P.inWater ? 6 : 3.5;
  const run = P.inWater && !P.flying && !P.climbing ? current(world, P.x, P.y + 0.1, P.z) : null;       // running water takes you along
  P.vx += (wx * speed + (run ? run.x : 0) - P.vx) * Math.min(1, accel * dt);
  P.vz += (wz * speed + (run ? run.z : 0) - P.vz) * Math.min(1, accel * dt);

  // ---- jump, swim, climb, fall (Creative: double-tap A to fly; A rises, SELECT sinks)
  const jump = inp.held('a');
  P.aGap = (P.aGap || 0) - dt;
  if (inp.pressed('a')) {
    if (S.creative && P.aGap > 0) { P.flying = !P.flying; P.aGap = 0; P.vy = 0; toast(P.flying ? 'Flying (A up, SELECT down)' : 'Landed'); }
    else P.aGap = 0.3;
  }
  if (!S.creative) P.flying = false;
  if (P.flying) {
    const want = (jump ? 7.5 : 0) - (inp.held('select') || inp.held('sneak') ? 7.5 : 0);
    P.vy += (want - P.vy) * Math.min(1, 18 * dt);
    if (!want && Math.abs(P.vy) < 0.05) P.vy = 0;
    P.fallPeak = null;
  } else if (P.climbing) {
    if (jump || (mag > 0.3 && P.hitWall)) P.vy = 3;
    else P.vy = Math.max(P.vy - GRAVITY * dt, -2);
    P.fallPeak = null;
  } else if (P.inWater) {
    P.vy -= GRAVITY * 0.25 * dt;
    P.vy *= 1 - 2.5 * dt;
    if (jump) P.vy = Math.min(P.vy + 22 * dt, 3.2);
    if (jump && P.hitWall) P.vy = 5.5;   // climb out onto the bank
    P.fallPeak = null;
  } else {
    P.vy -= GRAVITY * dt;
    if (jump && P.onGround && P.jumpCool <= 0) {
      P.vy = 8.6; P.jumpCool = 0.25;
      P.exhaust += P.sprinting ? 0.2 : 0.05;
      if (P.sprinting) { P.vx += fx * 2; P.vz += fz * 2; }
    } else if (P.onGround && P.hitWall && mag > 0.4) {
      gateNudge(world, P, wx, wz);
      if (canAutoJump(P, wx, wz)) { P.vy = 8.6; P.jumpCool = 0.25; }
    }
  }
  P.jumpCool = Math.max(0, (P.jumpCool || 0) - dt);
  P.vy = Math.max(P.vy, -50);
  const wasWater = P.inWater, wasGround = P.onGround;
  const x0 = P.x, y0 = P.y, z0 = P.z, vy0 = P.vy;
  step(world, P, dt);
  // sneaking: walking off the edge of a block stops you at it instead
  if (P.sneaking && wasGround && !P.onGround && !jump && vy0 <= 0) {
    const r = P.w - 0.02, under = (x, z) => [[-r, -r], [r, -r], [-r, r], [r, r]].some(([a, c]) => world.isSolid(x + a, y0 - 0.1, z + c));
    if (!under(P.x, P.z)) {
      if (under(P.x, z0)) { P.z = z0; P.vz = 0; } else if (under(x0, P.z)) { P.x = x0; P.vx = 0; } else { P.x = x0; P.z = z0; P.vx = P.vz = 0; }
      P.y = y0; P.vy = 0; P.onGround = true;
    }
  }
  // landing hard from a jump or a fall tramples tilled soil (and what grows on it)
  if (P.onGround && !wasGround && vy0 < -7.6 && !P.flying) trample(Math.floor(P.x), Math.floor(P.y - 0.05), Math.floor(P.z));
  if (P.flying && P.onGround && (inp.held('select') || inp.held('sneak'))) { P.flying = false; toast('Landed'); }
  if (P.inWater && !wasWater && P.vy < -6) snd.splash(k);
  // falling damage
  if (!P.onGround && !P.inWater && !P.climbing) P.fallPeak = P.fallPeak == null ? P.y : Math.max(P.fallPeak, P.y);
  if (P.onGround && !wasGround && P.fallPeak != null) {
    const h = P.fallPeak - P.y;
    if (h > 3.3) hurtPlayer(Math.floor(h - 3), null, k, { armor: false });
  }
  if (P.onGround || P.inWater || P.climbing) P.fallPeak = null;
  // walking costs a little food, and makes footsteps
  const moved = P.inWater && mag < 0.05 ? 0 : Math.hypot(P.x - x0, P.z - z0);      // (not being carried by water)
  P.exhaust += moved * (P.sprinting ? 0.1 : 0.01);
  if (P.onGround) {
    P.stepDist += moved;
    P.bob += moved * 2.2;
    if (!wasGround && vy0 < -4) { P.stepDist = 0; snd.land(k, groundAt(P.x, P.y, P.z), -vy0); }
    else if (P.stepDist > 1.9) { P.stepDist = 0; snd.step(k, groundAt(P.x, P.y, P.z), P.sneaking ? 0.35 : P.sprinting ? 1.4 : 1); }
  }
  }

  // ---- what's under the crosshair
  const [dx, dy, dz] = lookDir(P);
  const hit = world.raycast(P.x, P.y + EYE, P.z, dx, dy, dz, REACH);
  if (hit) {
    hit.meta = world.getMeta(hit.x, hit.y, hit.z);
    hit.hitY = P.y + EYE + dy * hit.t - hit.y;
  }
  const mob = mobUnderCrosshair(P, hit ? hit.t : 3.5);
  S.target = mob ? null : hit;
  S.targetMob = mob;

  // ---- B / hold on the pad: mine or attack
  const mining = inp.held('b') || inp.held('zr') || inp.pressed('b') || inp.pressed('zr');   // (pressed: a tap shorter than a frame)
  P.attackT = Math.max(0, P.attackT - dt);
  if (mob && mining) {
    P.mine = null;
    P.foe = mob;                 // keep turning to face it while B stays held
    if (P.attackT <= 0) {
      const held = heldSlot();
      const tool = held && ITEMS[held.id].tool;
      const dmg = tool ? tool.dmg : 1;
      if (T.guest) { T.s.send('hit', { id: mob.id, dmg, x: P.x, z: P.z }, 0); mob.hurtT = 0.35; snd.mob(k, 'mobhurt', mob); }
      else { mob.lastHit = null; damageMob(S, mob, dmg, P, mobHooks(k)); alertPets(S, mob); }
      if (held && tool && wear(P.inv, P.hand)) toast('Your tool broke', '#ff9a8a');
      if (held && tool && tool.kind !== 'sword') wear(P.inv, P.hand);
      P.attackT = 0.45;
      P.exhaust += 0.1;
      R?.doSwing();
      snd.swing(k);
    }
  } else if (hit && mining && !P.foe) {
    const held = heldSlot();
    const time = S.creative ? 0.16 : breakInfo(hit.id, held?.id ?? null).time;
    if (!P.mine || P.mine.x !== hit.x || P.mine.y !== hit.y || P.mine.z !== hit.z || P.mine.id !== hit.id) P.mine = { x: hit.x, y: hit.y, z: hit.z, id: hit.id, t: 0, tick: 0 };
    P.mine.t += dt;
    if (!S.creative && P.mine.t > 0.2) sayTool(hit.id, held?.id ?? null, k.time);
    P.mine.tick -= dt;
    if (P.mine.tick <= 0) { P.mine.tick = 0.22; snd.dig(k, hit.id); R?.doSwing(); if (Math.random() < 0.5) R?.burst(hit.x + 0.5 + hit.face[0] * 0.5, hit.y + 0.5 + hit.face[1] * 0.5, hit.z + 0.5 + hit.face[2] * 0.5, BLOCKS[hit.id].side, 2, 1.5); }
    P.mine.progress = time ? P.mine.t / time : 1;
    if (P.mine.t >= time) { breakBlock(hit, k); P.mine = null; }
  } else {
    P.mine = null;
    if (inp.pressed('b') || inp.pressed('zr')) { R?.doSwing(); snd.swing(k); }
  }

  // ---- X / tap on the pad: use, place, eat (hold X to keep placing)
  P.useT = Math.max(0, P.useT - dt);
  const gearX = updateHeldGear(dt, k);                 // a bow or a shield uses X its own way
  const usePress = !gearX && (inp.pressed('x') || inp.pressed('zl'));
  const useHold = !gearX && inp.held('x') && P.useT <= 0 && P.placedLast;
  if (usePress || useHold) {
    if (!inp.held('x')) P.placedLast = false;
    const slot = heldSlot();
    const it = slot && ITEMS[slot.id];
    let done = false;
    if (it?.rod && usePress) done = useRod(k);           // fishing works from a boat too
    if (!done && slot?.id === I.map && usePress) { openMap(); done = true; }
    if (!done && P.riding && usePress) { dismount(); done = true; }
    if (!done && mob && slot && usePress) done = feedAnimal(mob, slot, k);
    if (!done && mob && usePress && (MOBS[mob.type].boat || (mob.tame && mob.saddled))) done = mount(mob);
    if (!done && slot?.id === I.bucket && usePress) done = fillBucket(k);
    if (!done && hit && usePress) done = interact(hit, k);
    if (!done && hit && slot?.id === I.waterbucket && usePress) done = pourBucket(hit, k);
    if (!done && hit && it?.tool?.kind === 'hoe' && usePress) done = till(hit, k);
    if (!done && hit && it?.plants != null && hit.id === B.farmland) { done = place(hit, k); P.placedLast = done; P.useT = 0.22; }
    if (!done && it?.throws && usePress) done = throwEgg(k);
    if (!done && it?.vehicle && usePress) done = placeBoat(k);
    if (!done && slot && it.food && usePress) startEating(slot);
    if (!done && hit && slot && (isBlockItem(slot.id) || ITEMS[slot.id].places)) {
      done = place(hit, k);
      P.placedLast = done;
      P.useT = 0.22;
    }
    if (done) R?.doSwing();
  }
  if (!inp.held('x')) P.placedLast = false;
  // or hold on the look pad with food in hand and nothing in reach
  if (!gearX && inp.pressed('zr') && !hit && !mob && heldSlot() && ITEMS[heldSlot().id].food) startEating(heldSlot());
  updateEating(dt, k, !gearX && (inp.held('x') || (inp.held('zr') && !hit && !mob)));
  if (inp.pressed('y')) { S.stations = nearStations(P); openScreen(S, 'bag'); }
  if (inp.pressed('select') && mag < 0.3 && !P.flying && !P.riding) { S.stations = nearStations(P); openScreen(S, 'craft'); }
}

// Auto jump: only up onto something you can stand on (not a fence or the posts of an open gate).
// ---- eating takes a moment: keep holding X (a quick tap doesn't eat, so planting or
// luring with food in hand never eats it by mistake). Letting go stops.
function startEating(slot) {
  const P = S.player;
  if (P.food >= 20) { toast('You’re full'); return; }
  P.eating = { id: slot.id, t: 0, crumb: 0 };
}
export function updateEating(dt, k, holding) {
  const P = S.player, e = P.eating;
  if (!e) return;
  const slot = heldSlot();
  if (!holding || !slot || slot.id !== e.id || S.phase !== 'play') { P.eating = null; return; }
  e.t += dt;
  e.crumb -= dt;
  if (e.crumb <= 0) {
    e.crumb = 0.24;
    snd.munch(k);
    const [dx, dy, dz] = lookDir(P), it = ITEMS[e.id];
    R?.burst(P.x + dx * 0.45, P.y + EYE - 0.25 + dy * 0.3, P.z + dz * 0.45, it.icon ?? BLOCKS[e.id]?.side ?? 0, 3, 1.4);
  }
  if (e.t >= EAT_TIME) {
    eat(slot, k);
    P.eating = null;
    const next = heldSlot();
    if (next && next.id === e.id && P.food < 20) P.eating = { id: e.id, t: 0, crumb: 0.1 };   // keep holding: the next bite
  }
}

export function canAutoJump(P, wx, wz) { return canHop(world, P, wx, wz); }

// Q: throw the held item (one, or the whole stack) a little way ahead.
export function dropHeld(all) {
  const P = S.player, slot = heldSlot();
  if (!slot) return;
  const n = all ? slot.n : 1;
  toss({ ...slot, n });
  slot.n -= n;
  if (slot.n <= 0) P.inv[P.hand] = null;
  R?.doSwing();
}

export function announceHand() {
  const s = heldSlot();
  itemTag(s ? ITEMS[s.id].name : 'Empty hand');
}

// ---------------------------------------------------------------- survival
export function updateSurvival(dt, k) {
  const P = S.player;
  P.hurtT = Math.max(0, P.hurtT - dt);
  S.safeT = Math.max(0, (S.safeT || 0) - dt);
  if (S.creative) { P.hp = 20; P.food = 20; P.air = 10; P.exhaust = 0; return; }
  if (S.peaceful) {
    // no hunger, and health creeps back
    P.food = 20; P.exhaust = 0;
    if (P.hp < 20) { P.regenT += dt; if (P.regenT > 1.5) { P.regenT = 0; P.hp = Math.min(20, P.hp + 1); } }
  }
  while (P.exhaust >= 4) { P.exhaust -= 4; P.food = Math.max(0, P.food - 1); }
  if (P.food >= 17 && P.hp < 20) {
    P.regenT += dt;
    if (P.regenT > 3.5) { P.regenT = 0; P.hp = Math.min(20, P.hp + 1); P.exhaust += 3; }
  } else P.regenT = 0;
  if (P.food <= 0) {
    P.starveT += dt;
    if (P.starveT > 4) { P.starveT = 0; if (P.hp > 1) hurtPlayer(1, null, k, { armor: false }); }
  }
  // air
  if (P.headWater) {
    P.drownT += dt;
    if (P.drownT > 1.5) { P.drownT = 0; P.air = Math.max(0, P.air - 1); if (P.air <= 0) hurtPlayer(2, null, k, { armor: false }); }
  } else { P.drownT = 0; P.air = Math.min(10, P.air + dt * 5); }
  // magma and spines
  P.burnT = Math.max(0, P.burnT - dt);
  if (P.inMagma && P.burnT <= 0) { P.burnT = 0.5; hurtPlayer(3, null, k, { armor: false }); }
  if (P.onCactus && P.burnT <= 0) { P.burnT = 0.6; hurtPlayer(1, null, k); }
  if (P.y < -20) hurtPlayer(4, null, k, { armor: false });
}

// Digging something that would leave nothing: said before it's gone, and not again and again down one tunnel.
let said = { id: 0, held: 0, at: -99 };
function sayTool(id, held, now) {
  const why = needsTool(id, held);
  if (!why || (said.id === id && said.held === held && now - said.at < 12)) return;
  said = { id, held, at: now };
  toast(why, '#ffd08a');
}
