// Cragmoor: the siege of Emberhold. emberhold.js builds the fortress and plans where everyone stands; the
// story (stories/moor.js) leads there and decides what comes after. This file runs the fighting:
//
//   - the garrison: while a story that marches on Emberhold is still to be decided, the Ashen Regent's
//     guards (ash grey and ember red) stand at their posts and archers on the towers, brought in as players
//     come near (`posts` in the plan). Guards go for Survival players near the walls, and for anyone at all
//     once the siege is on or once they've been struck (a Peaceful player only gets gentle hits: harmPlayer).
//   - the war bell at the camp outside (villagers.js ringBell -> warBell): when the story's step is to ring it,
//     the allies the players rallied (story.js allyCount) march out in blue and green, around whoever rang
//     it, and follow the nearest player. The rest wait at the camp and come up as others fall.
//   - the gate: opened by its levers (switches.js emberGate), broken by hand, or rammed by allies.
//   - the keep: the Regent wakes when a player comes in. Half beaten, the Regent strikes the seal in the floor
//     and a young Cragmaw climbs out of the shaft. Both kneel (`yields`) at their last hit point; the story's
//     steps ('win' events: gate, regent, beast) follow, then its choice at the keep.
//   - losing: with no living player within reach of the fortress, the siege is over for now: the fighters
//     go, the seal closes, the story goes back to ringing the bell, and players wake at the camp.
//
// The host runs all of it (it owns the creatures); guests fight, and get the siege's state and its arrows in
// 'siege' messages. Nothing here is saved: a siege left half way starts again from the bell.

import { S, world, T, R, toast } from './state.js';
import { B, BLOCKS, CARVING, WOOL0 } from './defs.js';
import { MOBS, spawnMob, damageMob, isPeaceful } from './mobs.js';
import { emberholdNear, emberholdPlan } from './emberhold.js';
import { harmPlayer } from './player.js';
import { ST, storyOn, storyData, currentStep, stepsOf, storyEvent, allyCount, rewind } from './story.js';

// How many fight at once (a phone draws every one of them), and how far things reach.
export const SIEGE = { allies: 14, guards: 18, total: 36, aggro: 14, shoot: 22, lose: 115, ram: 36, near: 72 };
export const ALLY_SIDE = 'ally';

const fresh = () => ({ on: false, pool: 0, ram: 0, fallen: {}, cracked: false, beastT: 0, lostT: 0, reinforceT: 0, spawnT: 0, sendT: 0, endT: 0, provoked: {} });
export const SG = () => (S.siege ||= fresh());
let nextBolt = 1;

// ---------------------------------------------------------------- the story's part
// The step the siege is at: a 'win' step's goal (bell, gate, regent, beast), 'choice' for the choice at the
// keep after it, or null. The garrison stands while the story's ending is still to come.
function goal() {
  if (!storyOn()) return null;
  const step = currentStep();
  if (step?.type === 'win') return step.goal;
  if (step?.type === 'choose' && step.at && storyData()?.places?.[step.at]?.one === 'emberhold') return 'choice';
  return null;
}
const bellStep = () => stepsOf(storyData()).find((s) => s.type === 'win' && s.goal === 'bell');
export function garrisonUp() {
  const data = storyData(), st = ST();
  if (!storyOn() || !bellStep() || st.done || goal() === 'choice') return false;
  return !Object.keys(data.choices || {}).some((id) => id === data.siege?.ends && st.flags[data.choices[id].flag || id] != null);
}

// ---------------------------------------------------------------- who's who
const isPlayer = (o) => !o.type || MOBS[o.type]?.figure;
const sideOf = (o) => (isPlayer(o) ? ALLY_SIDE : MOBS[o.type]?.side || null);
function livePlayers() {
  const out = [];
  if (!T?.dedicated && S.phase === 'play' && !S.player.dead) out.push(S.player);
  for (const o of S.others || []) if (!o.dead) out.push(o);
  return out;
}
const d2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
// Would the Regent's people go for this player? Survival and Creative ones near the walls, a Peaceful one
// only once provoked: the siege on, or having struck one of them.
function fairGame(p) {
  if (!isPeaceful(S, p)) return true;
  const g = SG();
  return g.on || !!g.provoked[p.id ?? 'me'];
}
function enemiesOf(m, t) {
  const side = t.side, out = [];
  if (side === 'regent' || side === 'beast') for (const p of livePlayers()) if (side === 'beast' || fairGame(p)) out.push(p);
  for (const o of S.mobs) {
    const ot = MOBS[o.type];
    if (!ot?.soldier || o.hp <= 0 || o.yielded || o === m) continue;
    if (side === 'ally' ? ot.side !== 'ally' : side === 'regent' ? ot.side === 'ally' : ot.side === 'ally') out.push(o);
  }
  return out;
}

// ---------------------------------------------------------------- soldiers' minds (mobs.js calls this)
// One step of a soldier's thinking: { tx, tz, speed, yaw } to walk by, or null to stand. Strikes and shots
// happen here too. hooks: mobs.js's (hurtPlayer goes through harmPlayer).
export function soldierStep(m, t, dt, hooks) {
  const g = SG(), e = m.ember ? emberholdPlan(S.seed) : null;
  // pick a foe now and then (the nearest within reach of sight); keep it while it's still there
  m.think2 = (m.think2 || 0) - dt;
  if (m.think2 <= 0 || (m.target && (m.target.hp <= 0 || m.target.dead || m.target.yielded))) {
    m.think2 = 0.5 + Math.random() * 0.3;
    const range = (t.archer ? SIEGE.shoot : SIEGE.aggro) + (g.on ? 6 : 0);
    let best = null, bd = range * range;
    // with the gate shut, swords can't reach across the walls: only bows do
    const walled = e && !t.archer && !gateOpenNow(e), mine = walled && inside(e, m);
    for (const o of enemiesOf(m, t)) {
      if (walled && inside(e, o) !== mine) continue;
      if (!t.archer && Math.abs(o.y - m.y) > 4) continue;            // a sword can't reach up a tower
      const d = d2(o, m) + (o.y - m.y) ** 2 * 0.5;
      if (d < bd) { bd = d; best = o; }
    }
    if (m.foe && !m.foe.dead && d2(m.foe, m) < 30 * 30) best = m.foe;            // whoever struck it
    // the Regent and the beast stay in the keep; guards don't wander far from their post
    if (best && m.post && !g.on && (best.x - m.post[0]) ** 2 + (best.z - m.post[2]) ** 2 > 28 * 28) best = null;
    m.target = best;
  }
  const P = m.target;
  if (t.slams) slamStep(m, P, dt, hooks);
  if (t.boss && m.type === 'regent') regentStep(m, P, dt, hooks);
  if (P) {
    const dx = P.x - m.x, dz = P.z - m.z, d = Math.hypot(dx, dz) || 1, yaw = Math.atan2(dx, dz);
    if (t.archer) {
      // keep a fair distance (or stand on the tower) and shoot
      const want = m.post && m.post[3] ? 0 : d < 6 ? -1 : d > 14 ? 1 : 0;
      if (m.attackT <= 0 && d < SIEGE.shoot + 4) { m.attackT = 2 + Math.random() * 0.8; shoot(m, P, t); }
      return { tx: dx / d * want, tz: dz / d * want, speed: 1, yaw };
    }
    if (d < (t.reach || 1.9) && Math.abs(P.y - m.y) < 1.8 && m.attackT <= 0) {
      m.attackT = t.boss ? 1.2 : 1.1 + Math.random() * 0.3;
      m.swingT = 0.3;
      strike(m, P, t.dmg || 3, hooks);
    }
    return { tx: d > 1.2 ? dx / d : 0, tz: d > 1.2 ? dz / d : 0, speed: 1.05, yaw };
  }
  // nobody to fight: allies ram a shut gate or keep up with their leader; the Regent's people go back to post
  if (t.side === ALLY_SIDE) {
    const lead = nearestPlayer(m);
    if (e && g.on && !gateOpenNow(e) && lead && Math.hypot(lead.x - e.gateOut[0], lead.z - e.gateOut[2]) < 24) {
      const [gx, , gz] = e.gateOut, fx = (e.gateMid[0] - gx), fz = (e.gateMid[2] - gz), l = Math.hypot(fx, fz) || 1;
      const side = ((m.id % 5) - 2) * 0.9, sx = gx + fx / l * 4.5 - fz / l * side, sz = gz + fz / l * 4.5 + fx / l * side;
      const dx = sx - m.x, dz = sz - m.z, d = Math.hypot(dx, dz);
      if (d < 1.6) {
        if (m.attackT <= 0) { m.attackT = 1.2; m.swingT = 0.3; g.ram += 1; if (Math.random() < 0.3) hooks.sound?.('mobhurt', m); }
        return { tx: 0, tz: 0, yaw: Math.atan2(fx, fz) };
      }
      return { tx: dx / d, tz: dz / d, speed: 1, yaw: Math.atan2(dx, dz) };
    }
    if (!lead) return null;
    const dx = lead.x - m.x, dz = lead.z - m.z, d = Math.hypot(dx, dz);
    if (d > 48 && lead.onGround !== false) { m.x = lead.x - dx / d * 3 + (Math.random() - 0.5) * 2; m.z = lead.z - dz / d * 3; m.y = lead.y; m.vx = m.vz = m.vy = 0; return null; }
    if (d > 4 + (m.id % 4)) return { tx: dx / d, tz: dz / d, speed: d > 12 ? 1.2 : 0.9, yaw: Math.atan2(dx, dz) };
    return null;
  }
  if (m.post) {
    const dx = m.post[0] + 0.5 - m.x, dz = m.post[2] + 0.5 - m.z, d = Math.hypot(dx, dz);
    if (d > 1.5) return { tx: dx / d, tz: dz / d, speed: 0.7, yaw: Math.atan2(dx, dz) };
    if (e) m.yaw = Math.atan2(m.x - e.x, m.z - e.z);                // looking out over the walls
  }
  return null;
}
function nearestPlayer(m) {
  let best = null, bd = Infinity;
  for (const p of livePlayers()) { const d = d2(p, m); if (d < bd) { bd = d; best = p; } }
  return best;
}
// A sword's blow: a player through harmPlayer (not a monster: Peaceful players take a gentle hit), a
// soldier through damageMob.
function strike(m, P, dmg, hooks) {
  if (isPlayer(P)) hooks.hurtPlayer(dmg, m, P === S.player ? S.player : P);
  else { damageMob(S, P, dmg, m, hooks); if (!P.foe) { P.foe = m; P.angry = 20; } }
}

// The Regent: the sword, a sweep of embers round about now and then, guards called from the keep's posts,
// and, half beaten, the seal struck open.
function regentStep(m, P, dt, hooks) {
  const g = SG(), t = MOBS.regent;
  m.sweepT = (m.sweepT ?? 5) - dt;
  if (m.sweepT <= 0 && P && d2(P, m) < 16) {
    m.sweepT = 6 + Math.random() * 2;
    R?.burst(m.x, m.y + 1, m.z, BLOCKS[B.magma]?.side ?? 0, 30, 4);
    hooks.sound?.('mobhurt', m);
    for (const o of [...livePlayers(), ...S.mobs]) {
      if (o === m || (o.type && (MOBS[o.type]?.side !== ALLY_SIDE || o.yielded))) continue;
      if (d2(o, m) > 3.6 * 3.6 || Math.abs(o.y - m.y) > 2) continue;
      if (isPlayer(o)) hooks.hurtPlayer(4, m, o); else damageMob(S, o, 4, m, hooks);
    }
  }
  if (!m.called && m.hp < t.hp * 0.75) { m.called = true; for (const [i, p] of (emberholdPlan(S.seed)?.posts || []).entries()) if (p.zone === 'keep') delete g.fallen[i]; toast('“Guards! To me!”', '#ff9a6a'); }
  if (!g.cracked && m.hp < t.hp * 0.5) crackSeal();
}
// The young Cragmaw leaps and slams the ground: players close by are hurt (vault.js slam, through hooks),
// and allies too.
function slamStep(m, P, dt, hooks) {
  m.slamT = (m.slamT ?? 4) - dt;
  if (m.slamming && m.onGround && m.vy <= 0) {
    m.slamming = false;
    hooks.slam?.(m);
    for (const o of S.mobs) if (MOBS[o.type]?.side === ALLY_SIDE && !o.yielded && d2(o, m) < 4.5 * 4.5) damageMob(S, o, 4, m, hooks);
  } else if (!m.slamming && m.slamT <= 0 && P && d2(P, m) < 49 && m.onGround) {
    m.slamT = 5 + Math.random() * 3; m.slamming = true; m.vy = 9;
  }
}

// ---------------------------------------------------------------- arrows (bolts)
// Soldiers' arrows: S.bolts [{ id, x, y, z, vx, vy, vz, side, dmg, life, by }], drawn with the players'
// arrows (combat.js arrowsView). They hit the other side's soldiers and players, and stop in walls.
const BOLT_SPEED = 24, BOLT_G = 12;
function shoot(m, P, t) {
  const sx = m.x, sy = m.y + 1.5, sz = m.z;
  const tx = P.x + (P.vx || 0) * 0.25, ty = P.y + (P.h || 1.8) * 0.6, tz = P.z + (P.vz || 0) * 0.25;
  const dist = Math.hypot(tx - sx, tz - sz) || 1, time = dist / BOLT_SPEED;
  (S.bolts ||= []).push({ id: nextBolt++, x: sx, y: sy, z: sz, vx: (tx - sx) / time + (Math.random() - 0.5) * 1.2, vy: (ty - sy) / time + 0.5 * BOLT_G * time, vz: (tz - sz) / time + (Math.random() - 0.5) * 1.2,
    side: t.side, dmg: 3, life: 4, by: m.type });
  m.swingT = 0.25;
  S.siegeShots = (S.siegeShots || 0) + 1;
}
function updateBolts(dt, k, hooks) {
  if (!S.bolts?.length) return;
  const players = livePlayers();
  S.bolts = S.bolts.filter((a) => {
    a.life -= dt;
    for (let i = 0; i < 4; i++) {
      a.vy -= BOLT_G * dt / 4;
      a.x += a.vx * dt / 4; a.y += a.vy * dt / 4; a.z += a.vz * dt / 4;
      if (a.side !== ALLY_SIDE) for (const p of players) {
        if (Math.abs(a.x - p.x) < 0.45 && Math.abs(a.z - p.z) < 0.45 && a.y > p.y && a.y < p.y + 1.9 && fairGame(p)) {
          harmPlayer(p, a.dmg, { x: a.x - a.vx, z: a.z - a.vz, type: a.by }, k);
          return false;
        }
      }
      for (const o of S.mobs) {
        const ot = MOBS[o.type];
        if (!ot?.soldier || o.hp <= 0 || o.yielded || ot.side === a.side || (a.side !== ALLY_SIDE && ot.side !== ALLY_SIDE)) continue;
        if (Math.abs(a.x - o.x) < o.w + 0.2 && Math.abs(a.z - o.z) < o.w + 0.2 && a.y > o.y && a.y < o.y + o.h) {
          damageMob(S, o, a.dmg, { x: a.x - a.vx, z: a.z - a.vz, type: a.by }, hooks);
          return false;
        }
      }
      const id = world.get(Math.floor(a.x), Math.floor(a.y), Math.floor(a.z));
      if (id > 0 && BLOCKS[id]?.solid) return false;
    }
    return a.life > 0 && a.y > -10;
  });
}

// Inside the outer walls?
const inside = (e, o) => o.x >= e.outer.x0 - 1 && o.x <= e.outer.x1 + 2 && o.z >= e.outer.z0 - 1 && o.z <= e.outer.z1 + 2;

// ---------------------------------------------------------------- the gate and the seal
// Is the great gate open (a gap two blocks high in it)? Soldiers ask once a frame (gateOpenNow).
let openSeen = { t: -1, v: false };
function gateOpenNow(e) {
  const now = S.siegeT || 0;
  if (openSeen.t === now && openSeen.e === e) return openSeen.v;
  openSeen = { t: now, e, v: gateOpen(e) };
  return openSeen.v;
}
export function gateOpen(e) {
  const air = (x, y, z) => { const id = world.get(x, y, z); return id === 0 || (id > 0 && !BLOCKS[id]?.solid); };
  for (let i = 0; i < 25; i += 5) {                         // gateShut: 5 columns of 5, bottom up
    const [x, y, z] = e.gateShut[i];
    if (world.get(x, y, z) < 0) return false;               // not loaded: can't tell
    if (air(x, y, z) && air(x, y + 1, z)) return true;
  }
  return false;
}
function breakGate(e, k) {
  for (const [x, y, z] of e.gateShut) if (y <= e.y + 3 && world.get(x, y, z) === B.pineplanks) world.set(x, y, z, 0);
  R?.burst(e.gateMid[0] + 0.5, e.gateMid[1] + 1, e.gateMid[2] + 0.5, BLOCKS[B.pineplanks].side, 40, 3);
  k?.sound.noise({ dur: 0.6, vol: 0.2 });
  toast('Your allies break down the great gate!', '#c8f0a0');
}
function crackSeal() {
  const g = SG(), e = emberholdPlan(S.seed);
  if (!e || g.cracked) return;
  g.cracked = true; g.beastT = 2.5;
  for (const [x, y, z] of e.seal) if (world.get(x, y, z) === B.carving) world.set(x, y, z, 0);
  toast('The Regent strikes the seal. Something is climbing out of the dark!', '#ff9a5a');
}
function reseal(e) {
  for (const [x, y, z] of e.seal) if (world.get(x, y, z) === 0) world.set(x, y, z, B.carving, CARVING.moon);
}

// ---------------------------------------------------------------- the war bell
// villagers.js ringBell: a bell at Emberhold's camp. Only while the story's step is to ring it.
export function warBell(x, y, z, k) {
  const e = emberholdNear(S.seed, x, z, 200);
  if (!e || x !== e.camp.bell[0] || y !== e.camp.bell[1] || z !== e.camp.bell[2]) return false;
  k?.sound.tone({ freq: 220, to: 210, dur: 1.6, type: 'triangle', vol: 0.14 });
  k?.sound.tone({ freq: 330, to: 320, dur: 1.2, type: 'sine', vol: 0.08 });
  if (goal() !== 'bell') { toast(SG().on ? 'The bell has rung: they’re marching' : 'The war bell hangs quiet. Not yet.'); return true; }
  if (T?.guest) { T.s?.send('siege', { a: 'bell' }, 0); toast('The war bell rings out!', '#ffe28a'); return true; }
  startSiege(S.player);
  return true;
}
// The host: the siege begins around whoever rang the bell.
export function startSiege(by) {
  const e = emberholdPlan(S.seed), g = SG();
  if (!e || g.on || goal() !== 'bell') return false;
  const n = Math.max(0, allyCount().n);
  Object.assign(g, fresh(), { on: true, pool: n, provoked: {} });
  for (let i = 0; i < Math.min(SIEGE.allies, n); i++) spawnAlly(by, i);
  toast(`The war bell rings! ${n} march with you.`, '#ffe28a');
  storyEvent({ type: 'win', goal: 'bell' });
  return true;
}
function spawnAlly(near, i) {
  const g = SG();
  if (g.pool <= 0) return null;
  const a = (i * 2.399) % (Math.PI * 2), r = 3 + (i % 3) * 1.5;
  const at = standAt(near.x + Math.sin(a) * r, near.y, near.z + Math.cos(a) * r) || [near.x, near.y, near.z];
  const m = spawnMob(i % 4 === 3 ? 'allyarcher' : 'ally', at[0], at[1], at[2]);
  m.ember = true;
  S.mobs.push(m);
  g.pool--;
  return m;
}
// Open ground to stand on near (x, y, z), or null.
function standAt(x, y, z) {
  const X = Math.floor(x), Z = Math.floor(z);
  for (let dy = 0; dy <= 6; dy++) for (const yy of [Math.floor(y) + dy, Math.floor(y) - dy]) {
    if (world.get(X, yy, Z) !== 0 || world.get(X, yy + 1, Z) !== 0) continue;
    if (world.isSolid(X, yy - 1, Z)) return [X + 0.5, yy, Z + 0.5];
  }
  return null;
}

// ---------------------------------------------------------------- the host, every frame
let thinkT = 0;
export function tickSiege(dt, k, hooks) {
  if (!S || !world || T?.guest) return;
  S.siegeT = (S.siegeT || 0) + 1;                // a new frame: what's worked out once a frame is fresh again
  updateBolts(dt, k, hooks);
  const g = SG();
  if (g.on) sendState(dt);
  if ((thinkT -= dt) > 0) return;
  thinkT = 0.25;
  const players = livePlayers();
  const near = g.on ? emberholdPlan(S.seed) : players.map((p) => emberholdNear(S.seed, p.x, p.z, 160)).find(Boolean);
  if (!near) return;
  const e = near, now = goal();
  // a siege half fought, from before the game was closed: back to the bell
  if (!g.on && (now === 'gate' || now === 'regent' || now === 'beast')) { const b = bellStep(); if (b) rewind(b.id); }
  if (g.on) {
    // lost: nobody left standing near the fortress
    const close = players.some((p) => Math.hypot(p.x - e.x, p.z - e.z) < SIEGE.lose);
    g.lostT = close ? 0 : g.lostT + 0.25;
    if (g.lostT >= 2) { loseSiege(e); return; }
    if (!gateOpen(e) && g.ram >= SIEGE.ram) breakGate(e, k);
    if (gateOpen(e) && now === 'gate') storyEvent({ type: 'win', goal: 'gate' });
    // more allies come up from the camp as others fall
    g.reinforceT -= 0.25;
    const allies = S.mobs.filter((m) => MOBS[m.type].side === ALLY_SIDE && !m.yielded).length;
    if (g.reinforceT <= 0 && g.pool > 0 && allies < SIEGE.allies && soldiers() < SIEGE.total) {
      g.reinforceT = 5;
      const lead = players[0];
      if (lead) { const m = spawnAlly(lead, allies); if (m && lead === S.player) toast('More of your allies come up from the camp', '#c8f0a0'); }
    }
    keepFight(e, now);
    if (g.beastT > 0 && (g.beastT -= 0.25) <= 0) wakeBeast(e);
  }
  if (garrisonUp() && (g.spawnT -= 0.25) <= 0) { g.spawnT = 1; garrison(e, players); }
  // the end: the Regent's people kneel, and in a while everyone goes home
  if (!garrisonUp() && g.on) {
    g.endT += 0.25;
    if (g.endT === 0.25) for (const m of S.mobs) if (MOBS[m.type].side === 'regent' && m.type !== 'regent') { m.yielded = true; m.vx = m.vz = 0; }
    if (g.endT > 25) endSiege();
  }
}
const soldiers = () => S.mobs.reduce((n, m) => n + (MOBS[m.type].soldier && m.type !== 'regent' && m.type !== 'youngmaw' ? 1 : 0), 0);
// The garrison: guards and archers at their posts, near players, up to the cap. One that fell stays fallen
// until the siege starts again.
function garrison(e, players) {
  const g = SG();
  const have = new Set(S.mobs.filter((m) => m.post).map((m) => m.postI));
  let guards = S.mobs.filter((m) => MOBS[m.type].side === 'regent' && !m.yielded && m.type !== 'regent').length;
  e.posts.forEach((p, i) => {
    if (have.has(i) || g.fallen[i] || guards >= SIEGE.guards || soldiers() >= SIEGE.total) return;
    if (!players.some((o) => Math.hypot(o.x - p.at[0], o.z - p.at[2]) < SIEGE.near)) return;
    if (world.get(p.at[0], p.at[1], p.at[2]) < 0) return;
    const at = standAt(p.at[0] + 0.5, p.at[1], p.at[2] + 0.5);
    if (!at) return;
    const m = spawnMob(p.kind === 'archer' ? 'archer' : 'guard', at[0], at[1], at[2]);
    Object.assign(m, { post: [...p.at, p.kind === 'archer' ? 1 : 0], postI: i, ember: true, surrenders: Math.random() < 0.3 });
    S.mobs.push(m);
    guards++;
  });
}
// The keep: the Regent waits on the throne until a player comes in; the beast after the seal breaks.
function keepFight(e, now) {
  const g = SG();
  const inKeep = livePlayers().some((p) => p.x >= e.keep.x0 && p.x <= e.keep.x1 + 1 && p.z >= e.keep.z0 && p.z <= e.keep.z1 + 1 && p.y >= e.keep.y0 - 2 && p.y <= e.keep.y1 + 2);
  const regent = S.mobs.find((m) => m.type === 'regent');
  if (!regent && inKeep && (now === 'regent' || now === 'beast' || now === 'gate')) {
    if (world.get(e.throne[0], e.throne[1], e.throne[2]) < 0) return;
    const m = spawnMob('regent', e.throne[0] + 0.5, e.throne[1], e.throne[2] + 0.5);
    Object.assign(m, { ember: true, post: [...e.throne, 0] });
    S.mobs.push(m);
    toast('“So. You came after all.” The Ashen Regent rises from the throne.', '#ff9a6a');
  }
  const beast = S.mobs.find((m) => m.type === 'youngmaw');
  if (regent?.yielded && !g.cracked) crackSeal();
  if (regent?.yielded) storyEvent({ type: 'win', goal: 'regent' });
  if (g.cracked && !beast && g.beastT <= 0 && !g.beastDone) wakeBeast(e);
  if (beast?.yielded) { g.beastDone = true; storyEvent({ type: 'win', goal: 'beast' }); }
}
function wakeBeast(e) {
  const g = SG();
  if (S.mobs.some((m) => m.type === 'youngmaw') || world.get(e.beast[0], e.beast[1], e.beast[2]) < 0) return;
  const at = standAt(e.beast[0] + 0.5, e.beast[1], e.beast[2] + 0.5) || [e.beast[0] + 0.5, e.beast[1], e.beast[2] + 0.5];
  const m = spawnMob('youngmaw', at[0], at[1], at[2]);
  Object.assign(m, { ember: true, vy: 8 });
  S.mobs.push(m);
  g.beastT = 0;
  R?.burst(at[0], at[1], at[2], BLOCKS[B.stone].side, 40, 3);
  toast('A young Cragmaw bursts up from the deep!', '#ff7a4a');
}
// Everyone near the fortress is down, or gone: the fighters go, the seal closes, back to the bell.
export function loseSiege(e = emberholdPlan(S.seed)) {
  const b = bellStep();
  S.mobs = S.mobs.filter((m) => !(MOBS[m.type].soldier && m.ember));
  S.bolts = [];
  if (e) reseal(e);
  S.siege = fresh();
  if (b) rewind(b.id);
  toast('The siege is lost, for now. Your allies fall back to the camp. Ring the bell when you’re ready.', '#ffd08a');
  T?.s?.send?.('siege', { on: false, lost: 1 });
}
// The story's ending is chosen: allies go home, the beaten Regent's people with them.
function endSiege() {
  S.mobs = S.mobs.filter((m) => !(MOBS[m.type].soldier && m.ember && m.type !== 'regent' && m.type !== 'youngmaw'));
  const g = SG();
  g.on = false;
}

// ---------------------------------------------------------------- playing together
// The host sends the siege's state and the arrows in flight; a guest's bell goes to the host.
function sendState(dt) {
  const g = SG();
  if (!T?.host || !T.s || (g.sendT -= dt) > 0) return;
  g.sendT = 0.12;
  const e = emberholdPlan(S.seed);
  T.s.send('siege', { on: g.on, w: e ? e.camp.wake : null, b: (S.bolts || []).map((a) => [a.id, +a.x.toFixed(2), +a.y.toFixed(2), +a.z.toFixed(2), +a.vx.toFixed(1), +a.vy.toFixed(1), +a.vz.toFixed(1)]) });
}
export function siegeMessages(T) {
  T.extra.siege = (d, from) => {
    if (!d || typeof d !== 'object') return;
    if (T.host) {
      if (d.a === 'bell' && goal() === 'bell') startSiege(T.players.get(from) || S.player);
      return;
    }
    const g = SG();
    g.on = !!d.on;
    g.wake = Array.isArray(d.w) ? d.w : null;
    S.bolts = Array.isArray(d.b) ? d.b.map(([id, x, y, z, vx, vy, vz]) => ({ id, x, y, z, vx, vy, vz, life: 1 })) : [];
    if (d.lost) toast('The siege is lost, for now. Ring the bell when you’re ready.', '#ffd08a');
  };
}
// A guest's arrows drift on between messages.
export function guestBolts(dt) {
  if (!T?.guest || !S.bolts?.length) return;
  for (const a of S.bolts) { a.vy -= BOLT_G * dt; a.x += a.vx * dt; a.y += a.vy * dt; a.z += a.vz * dt; }
}
// Where you wake while the siege is on: the camp (player.js respawn).
export function wakeAt() {
  const g = S?.siege;
  if (!g?.on) return null;
  // the host fell, with nobody else still fighting: the siege is lost (the world stood still meanwhile)
  if (!T?.guest) {
    const e = emberholdPlan(S.seed);
    const spot = e ? [e.camp.wake[0] + 0.5, e.camp.wake[1], e.camp.wake[2] + 0.5] : null;
    if (e && !livePlayers().some((p) => Math.hypot(p.x - e.x, p.z - e.z) < SIEGE.lose)) loseSiege(e);
    return spot;
  }
  if (g.wake) return g.wake.map((v, i) => (i === 1 ? v : v + 0.5));
  const e = emberholdPlan(S.seed);
  return e ? [e.camp.wake[0] + 0.5, e.camp.wake[1], e.camp.wake[2] + 0.5] : null;
}
// A soldier yields or falls (mobs.js hooks): the post stays empty until the siege starts again.
export function soldierDown(m) {
  if (m.postI != null && (m.hp <= 0 || m.yielded)) SG().fallen[m.postI] = 1;
}
export function provoke(p) { SG().provoked[p?.id ?? 'me'] = 1; }
// Banners: the Regent's red, or the Crown's blue once it's mended (aftermath.js).
export const BANNER = { regent: WOOL0 + 4, crown: WOOL0 + 9 };
export const siegeDebug = { SG, goal, warBell, garrisonUp, startSiege, loseSiege, gateOpen, crackSeal, wakeBeast, soldiers, enemiesOf, standAt, SIEGE };
