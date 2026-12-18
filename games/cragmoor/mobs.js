// Creatures. Four that wander the meadows by day (Tuskers, Hoppers, Cows and Hens) and
// give meat, hide and eggs, and three that come out of the dark: Shamblers (slow, hit
// hard), Skitters (fast cave crawlers that leap) and Spitters (floating sacs that keep
// their distance and spit glowing gel).
//
// Farming: each meadow animal eats one food (MOBS[type].eats). Hold it and they follow
// you; feed two of a kind and they pair up and have a baby, which grows up in a few
// minutes. Hens lay eggs. An animal you've led, fed or bred is kept: it's saved with the
// world and never wanders off (it waits, frozen, while its ground isn't loaded).
//
// A mob is plain data { type, x, y, z, vx, vy, vz, w, h, hp, yaw, ... } moved by the
// same physics as the player. Models (boxes) are drawn by render.js from MOBS[type].model.

import { step, GRAVITY } from './physics.js';
import { B, SOLID, HEIGHT } from './defs.js';

// Model parts: [name, w, h, d, x, y, z, colour, kind]. Positions are the part's centre,
// relative to the feet, facing +z. kind: 'leg' / 'arm' swing when walking, 'eye' glows.
export const MOBS = {
  tusker: {
    name: 'Tusker', hostile: false, hp: 10, w: 0.45, h: 0.9, speed: 1.6, eats: 165,
    drops: [[133, 1, 3], [137, 0, 2]],
    model: [
      ['body', 0.8, 0.62, 1.15, 0, 0.62, 0, '#7a5232'],
      ['ridge', 0.3, 0.15, 0.9, 0, 0.98, -0.05, '#4f3520'],
      ['head', 0.55, 0.5, 0.45, 0, 0.72, 0.72, '#6b4628'],
      ['snout', 0.3, 0.2, 0.15, 0, 0.62, 1.0, '#c98a76'],
      ['tuskL', 0.06, 0.18, 0.06, -0.17, 0.62, 0.98, '#efe6cf'],
      ['tuskR', 0.06, 0.18, 0.06, 0.17, 0.62, 0.98, '#efe6cf'],
      ['eyeL', 0.07, 0.07, 0.02, -0.16, 0.85, 0.95, '#1a1210'],
      ['eyeR', 0.07, 0.07, 0.02, 0.16, 0.85, 0.95, '#1a1210'],
      ['leg', 0.2, 0.35, 0.2, -0.25, 0.17, 0.35, '#4f3520', 'leg'],
      ['leg', 0.2, 0.35, 0.2, 0.25, 0.17, 0.35, '#4f3520', 'leg2'],
      ['leg', 0.2, 0.35, 0.2, -0.25, 0.17, -0.38, '#4f3520', 'leg2'],
      ['leg', 0.2, 0.35, 0.2, 0.25, 0.17, -0.38, '#4f3520', 'leg'],
    ],
  },
  hopper: {
    name: 'Hopper', hostile: false, hp: 4, w: 0.25, h: 0.5, speed: 2.4, hops: true, eats: 135,
    drops: [[133, 1, 1], [137, 0, 1]],
    model: [
      ['body', 0.4, 0.34, 0.55, 0, 0.25, 0, '#d8c8a8'],
      ['head', 0.3, 0.28, 0.28, 0, 0.42, 0.3, '#e6d8bc'],
      ['earL', 0.07, 0.32, 0.05, -0.08, 0.7, 0.26, '#e6d8bc'],
      ['earR', 0.07, 0.32, 0.05, 0.08, 0.7, 0.26, '#e6d8bc'],
      ['tail', 0.14, 0.14, 0.1, 0, 0.3, -0.3, '#ffffff'],
      ['eyeL', 0.05, 0.05, 0.02, -0.08, 0.46, 0.45, '#2a1a10'],
      ['eyeR', 0.05, 0.05, 0.02, 0.08, 0.46, 0.45, '#2a1a10'],
      ['leg', 0.1, 0.12, 0.22, -0.13, 0.06, -0.12, '#c8b898', 'leg'],
      ['leg', 0.1, 0.12, 0.22, 0.13, 0.06, -0.12, '#c8b898', 'leg'],
    ],
  },
  cow: {
    name: 'Cow', hostile: false, hp: 10, w: 0.45, h: 1.3, speed: 1.4, eats: 164,
    drops: [[133, 1, 3], [137, 0, 2]],
    model: [
      ['body', 0.9, 0.72, 1.3, 0, 0.95, -0.05, '#efe9df'],
      ['patch', 0.92, 0.42, 0.5, 0, 1.02, 0.18, '#4a3222'],
      ['patch', 0.92, 0.3, 0.36, 0, 0.88, -0.45, '#4a3222'],
      ['head', 0.5, 0.48, 0.42, 0, 1.18, 0.78, '#e9e2d6'],
      ['spot', 0.52, 0.2, 0.3, 0, 1.3, 0.78, '#4a3222'],
      ['muzzle', 0.4, 0.22, 0.12, 0, 1.02, 1.02, '#d9a090'],
      ['hornL', 0.08, 0.14, 0.08, -0.2, 1.47, 0.78, '#e8dfc4'],
      ['hornR', 0.08, 0.14, 0.08, 0.2, 1.47, 0.78, '#e8dfc4'],
      ['earL', 0.16, 0.08, 0.06, -0.32, 1.3, 0.7, '#4a3222'],
      ['earR', 0.16, 0.08, 0.06, 0.32, 1.3, 0.7, '#4a3222'],
      ['eyeL', 0.07, 0.07, 0.02, -0.15, 1.24, 0.995, '#1a1210'],
      ['eyeR', 0.07, 0.07, 0.02, 0.15, 1.24, 0.995, '#1a1210'],
      ['udder', 0.3, 0.12, 0.3, 0, 0.55, -0.3, '#e8a8a0'],
      ['leg', 0.22, 0.6, 0.22, -0.28, 0.3, 0.42, '#e3dcd0', 'leg'],
      ['leg', 0.22, 0.6, 0.22, 0.28, 0.3, 0.42, '#e3dcd0', 'leg2'],
      ['leg', 0.22, 0.6, 0.22, -0.28, 0.3, -0.5, '#e3dcd0', 'leg2'],
      ['leg', 0.22, 0.6, 0.22, 0.28, 0.3, -0.5, '#e3dcd0', 'leg'],
    ],
  },
  hen: {
    name: 'Hen', hostile: false, hp: 4, w: 0.22, h: 0.7, speed: 1.8, eats: 143, lays: true, flutter: true,
    drops: [[133, 1, 1]],
    model: [
      ['body', 0.38, 0.38, 0.5, 0, 0.42, -0.02, '#f4efe4'],
      ['tail', 0.3, 0.24, 0.12, 0, 0.62, -0.28, '#e8e0d0'],
      ['head', 0.24, 0.3, 0.24, 0, 0.76, 0.22, '#f8f4ec'],
      ['comb', 0.06, 0.1, 0.16, 0, 0.96, 0.22, '#d8302a'],
      ['beak', 0.1, 0.07, 0.1, 0, 0.77, 0.38, '#f0a020'],
      ['wattle', 0.06, 0.08, 0.04, 0, 0.67, 0.35, '#d8302a'],
      ['eyeL', 0.04, 0.05, 0.02, -0.08, 0.82, 0.345, '#1a1210'],
      ['eyeR', 0.04, 0.05, 0.02, 0.08, 0.82, 0.345, '#1a1210'],
      ['wing', 0.06, 0.24, 0.34, -0.21, 0.56, -0.02, '#e6decd', 'arm'],
      ['wing', 0.06, 0.24, 0.34, 0.21, 0.56, -0.02, '#e6decd', 'arm2'],
      ['leg', 0.05, 0.24, 0.05, -0.08, 0.12, 0, '#f0a020', 'leg'],
      ['leg', 0.05, 0.24, 0.05, 0.08, 0.12, 0, '#f0a020', 'leg2'],
    ],
  },
  shambler: {
    name: 'Shambler', hostile: true, hp: 20, w: 0.32, h: 1.9, speed: 2.0, dmg: 3, reach: 1.5,
    drops: [[14, 0, 2], [129, 0, 2], [130, 0, 1], [131, -2, 1]],
    model: [
      ['body', 0.62, 0.75, 0.38, 0, 1.12, 0.04, '#5a6150'],
      ['moss', 0.66, 0.2, 0.42, 0, 1.42, 0.04, '#4f7d3a'],
      ['head', 0.5, 0.48, 0.48, 0, 1.68, 0.12, '#6b7260'],
      ['brow', 0.52, 0.1, 0.1, 0, 1.78, 0.36, '#4a5042'],
      ['eyeL', 0.1, 0.07, 0.02, -0.12, 1.7, 0.37, '#ffb43a', 'eye'],
      ['eyeR', 0.1, 0.07, 0.02, 0.12, 1.7, 0.37, '#ffb43a', 'eye'],
      ['arm', 0.2, 0.85, 0.2, -0.42, 1.05, 0.06, '#5a6150', 'arm'],
      ['arm', 0.2, 0.85, 0.2, 0.42, 1.05, 0.06, '#5a6150', 'arm2'],
      ['leg', 0.24, 0.75, 0.24, -0.15, 0.375, 0, '#3f4438', 'leg'],
      ['leg', 0.24, 0.75, 0.24, 0.15, 0.375, 0, '#3f4438', 'leg2'],
    ],
  },
  skitter: {
    name: 'Skitter', hostile: true, hp: 12, w: 0.55, h: 0.55, speed: 3.4, dmg: 2, reach: 1.4, leaps: true,
    drops: [[138, 0, 2]],
    model: [
      ['body', 0.8, 0.36, 1.0, 0, 0.38, -0.1, '#3b2f4a'],
      ['shell', 0.7, 0.12, 0.85, 0, 0.6, -0.12, '#54406e'],
      ['head', 0.5, 0.3, 0.35, 0, 0.36, 0.52, '#2c2238'],
      ['eyeL', 0.08, 0.06, 0.02, -0.12, 0.42, 0.7, '#ff4a5a', 'eye'],
      ['eyeR', 0.08, 0.06, 0.02, 0.12, 0.42, 0.7, '#ff4a5a', 'eye'],
      ['eyeC', 0.06, 0.05, 0.02, 0, 0.47, 0.7, '#ff4a5a', 'eye'],
      ['leg', 0.9, 0.07, 0.07, -0.55, 0.3, 0.25, '#241c2e', 'leg'],
      ['leg', 0.9, 0.07, 0.07, 0.55, 0.3, 0.25, '#241c2e', 'leg2'],
      ['leg', 0.9, 0.07, 0.07, -0.55, 0.3, -0.1, '#241c2e', 'leg2'],
      ['leg', 0.9, 0.07, 0.07, 0.55, 0.3, -0.1, '#241c2e', 'leg'],
      ['leg', 0.9, 0.07, 0.07, -0.55, 0.3, -0.45, '#241c2e', 'leg'],
      ['leg', 0.9, 0.07, 0.07, 0.55, 0.3, -0.45, '#241c2e', 'leg2'],
    ],
  },
  spitter: {
    name: 'Spitter', hostile: true, hp: 14, w: 0.4, h: 0.9, speed: 2.2, dmg: 3, flies: true, ranged: true,
    drops: [[139, 1, 2]],
    model: [
      ['sac', 0.8, 0.7, 0.8, 0, 0.55, 0, '#6a8a3a'],
      ['spots', 0.84, 0.2, 0.84, 0, 0.72, 0, '#8ab04a'],
      ['eye', 0.4, 0.4, 0.05, 0, 0.6, 0.42, '#f4f0d8'],
      ['pupil', 0.16, 0.2, 0.03, 0, 0.6, 0.45, '#1a1210'],
      ['mouth', 0.3, 0.08, 0.04, 0, 0.32, 0.41, '#7aff9a', 'eye'],
      ['frond', 0.08, 0.4, 0.08, -0.25, 0.05, 0.2, '#4f6a2a', 'leg'],
      ['frond', 0.08, 0.4, 0.08, 0.25, 0.05, -0.2, '#4f6a2a', 'leg2'],
      ['frond', 0.08, 0.4, 0.08, 0.2, 0.05, 0.25, '#4f6a2a', 'leg'],
      ['frond', 0.08, 0.4, 0.08, -0.2, 0.05, -0.25, '#4f6a2a', 'leg2'],
    ],
  },
};

// Other players, when playing together: drawn like creatures, never spawned. One tunic
// colour per player number.
const TUNICS = ['#3a6ea8', '#b0503a', '#3f8a4a', '#8a5ab0'];
TUNICS.forEach((tunic, i) => {
  MOBS['friend' + i] = {
    name: 'Player', hostile: false, figure: true, hp: 20, w: 0.3, h: 1.8, speed: 0, drops: [],
    model: [
      ['body', 0.5, 0.7, 0.28, 0, 1.05, 0, tunic],
      ['belt', 0.52, 0.08, 0.3, 0, 0.74, 0, '#3a2a1a'],
      ['head', 0.44, 0.44, 0.44, 0, 1.62, 0, '#d8a77a'],
      ['hair', 0.46, 0.13, 0.46, 0, 1.86, -0.01, '#4a3020'],
      ['eyeL', 0.06, 0.06, 0.02, -0.1, 1.65, 0.225, '#1a1210'],
      ['eyeR', 0.06, 0.06, 0.02, 0.1, 1.65, 0.225, '#1a1210'],
      ['arm', 0.15, 0.66, 0.16, -0.33, 1.06, 0, tunic, 'arm'],
      ['arm', 0.15, 0.66, 0.16, 0.33, 1.06, 0, tunic, 'arm2'],
      ['leg', 0.2, 0.7, 0.22, -0.12, 0.35, 0, '#3a3448', 'leg'],
      ['leg', 0.2, 0.7, 0.22, 0.12, 0.35, 0, '#3a3448', 'leg2'],
    ],
  };
});

let nextId = 1;
export const GROW_UP = 300;          // seconds for a baby to grow up
export const BREED_REST = 240;       // seconds before a parent will pair up again
const layTime = () => 150 + Math.random() * 150;
export function spawnMob(type, x, y, z, { baby = false, kept = false } = {}) {
  const t = MOBS[type];
  const k = baby ? 0.5 : 1;
  return { id: nextId++, type, x, y, z, vx: 0, vy: 0, vz: 0, w: t.w * k, h: t.h * k, hp: t.hp, yaw: Math.random() * Math.PI * 2,
    walk: 0, think: 0, wx: 0, wz: 0, fleeT: 0, hurtT: 0, attackT: 0, onGround: false, age: 0,
    baby: baby ? GROW_UP : 0, kept, love: 0, breedT: 0, layT: t.lays ? layTime() : 0 };
}

// Kept animals, for the save: [type, x, y, z, yaw, hp, baby, breedT, layT].
export function packAnimals(mobs) {
  const r = (v) => Math.round(v * 100) / 100;
  return mobs.filter((m) => m.kept && !MOBS[m.type].hostile && m.hp > 0).map((m) => [m.type, r(m.x), r(m.y), r(m.z), r(m.yaw), m.hp, Math.round(m.baby), Math.round(m.breedT), Math.round(m.layT)]);
}
export function unpackAnimals(list) {
  const out = [];
  for (const a of Array.isArray(list) ? list : []) {
    const [type, x, y, z, yaw, hp, baby, breedT, layT] = a;
    if (!MOBS[type] || MOBS[type].hostile || ![x, y, z].every(Number.isFinite)) continue;
    const m = spawnMob(type, x, y, z, { baby: baby > 0, kept: true });
    Object.assign(m, { yaw: yaw || 0, hp: hp || MOBS[type].hp, baby: baby || 0, breedT: breedT || 0, layT: layT || m.layT });
    out.push(m);
  }
  return out;
}

// Feed an animal what it eats. Returns 'love' (ready to pair up), 'grow' (a baby, now
// growing faster), 'full' (it isn't hungry yet) or null (it doesn't eat that).
export function feed(m, item) {
  const t = MOBS[m.type];
  if (t.hostile || t.eats !== item || m.hp <= 0) return null;
  m.kept = true;
  if (m.baby > 0) { m.baby *= 0.8; return 'grow'; }
  if (m.love > 0 || m.breedT > 0) return 'full';
  m.love = 30;
  return 'love';
}

const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;

// One step for every mob. hooks: { hurtPlayer(dmg, from, who), spit(m, who), sound(name, mob),
// lay(hen), born(type, x, y, z) }. They go for the nearest player: you, or one of S.others
// when playing together. A player's `held` is the item in their hand (for luring animals).
export function updateMobs(S, world, dt, hooks) {
  const all = [S.player, ...(S.others || [])];
  for (const m of S.mobs) {
    let P = S.player, best = Infinity;
    for (const o of all) { const d = dist2(o, m); if (d < best && !o.dead) { best = d; P = o; } }
    const t = MOBS[m.type];
    // A kept animal far away, or on ground that isn't loaded, waits where it is.
    if (m.kept && (best > 64 * 64 || world.get(m.x, m.y, m.z) < 0 || world.get(m.x, m.y - 1, m.z) < 0)) { m.vx = m.vy = m.vz = 0; continue; }
    m.age += dt;
    if (!t.hostile) {
      if (m.baby > 0 && (m.baby -= dt) <= 0) { m.baby = 0; m.w = t.w; m.h = t.h; }
      m.love = Math.max(0, m.love - dt);
      m.breedT = Math.max(0, m.breedT - dt);
      if (t.lays && !m.baby && (m.layT -= dt) <= 0) { m.layT = layTime(); hooks.lay?.(m); }
    }
    m.hurtT = Math.max(0, m.hurtT - dt);
    m.attackT = Math.max(0, m.attackT - dt);
    m.fleeT = Math.max(0, m.fleeT - dt);
    m.think -= dt;
    const dx = P.x - m.x, dz = P.z - m.z, d = Math.hypot(dx, dz);
    let tx = 0, tz = 0, speed = t.speed, goal = null;
    const chase = t.hostile && !P.dead && d < (t.ranged ? 20 : 18) && Math.abs(P.y - m.y) < 12;

    if (chase) {
      if (t.ranged) {
        // Hover at a distance and spit.
        const want = d < 6 ? -1 : d > 9 ? 1 : 0;
        tx = dx / d * want; tz = dz / d * want;
        if (!want) { tx = -dz / d * 0.5; tz = dx / d * 0.5; }
        if (m.attackT <= 0 && d < 14) { m.attackT = 2.2 + Math.random(); hooks.spit(m, P); }
      } else {
        tx = dx / (d || 1); tz = dz / (d || 1);
        if (d < t.reach && Math.abs(P.y - m.y) < 1.6 && m.attackT <= 0) {
          m.attackT = 1.1;
          hooks.hurtPlayer(t.dmg, m, P);
        }
        if (t.leaps && d < 4 && d > 1.2 && m.onGround && m.attackT <= 0.4) { m.vy = 6.5; m.vx = tx * 6; m.vz = tz * 6; }
      }
      m.yaw = Math.atan2(dx, dz);
    } else if (m.fleeT > 0) {
      tx = -dx / (d || 1); tz = -dz / (d || 1); speed *= 1.7;
      m.yaw = Math.atan2(tx, tz);
    } else if (!t.hostile && (goal = farmGoal(S, m, t, all))) {
      // in love: go to a partner; holding its food: follow the player; a baby: stay by an adult
      const gx = goal.x - m.x, gz = goal.z - m.z, gd = Math.hypot(gx, gz);
      if (gd > goal.near) { tx = gx / gd; tz = gz / gd; speed *= goal.fast ? 0.9 : 0.75; }
      m.yaw = Math.atan2(gx, gz);
      if (goal.lure) m.kept = true;
      if (goal.mate && gd < 1.3) {
        m.love = goal.mate.love = 0;
        m.breedT = goal.mate.breedT = BREED_REST;
        hooks.born?.(m.type, (m.x + goal.mate.x) / 2, Math.max(m.y, goal.mate.y), (m.z + goal.mate.z) / 2);
      }
    } else {
      if (m.think <= 0) {
        m.think = 2 + Math.random() * 4;
        if (Math.random() < 0.4) { m.wx = 0; m.wz = 0; }
        else { const a = Math.random() * Math.PI * 2; m.wx = Math.sin(a); m.wz = Math.cos(a); }
      }
      tx = m.wx; tz = m.wz; speed *= 0.5;
      if (tx || tz) m.yaw = Math.atan2(tx, tz);
    }

    // Steer: blend toward the target velocity (knockback fades on its own).
    const k = m.onGround || t.flies ? 10 : 2;
    const mvx = tx * speed, mvz = tz * speed;
    if (Math.hypot(m.vx, m.vz) <= speed * 1.2 || m.onGround) {
      m.vx += (mvx - m.vx) * Math.min(1, k * dt);
      m.vz += (mvz - m.vz) * Math.min(1, k * dt);
    }
    if (t.flies) {
      // Float toward a height above the ground (or the player).
      const ground = groundBelow(world, m);
      const goal = chase ? Math.max(P.y + 2.5, ground + 2) : ground + 2.5;   // P: who it's after
      m.vy += ((goal - m.y) * 2 - m.vy) * Math.min(1, 3 * dt);
    } else {
      m.vy -= GRAVITY * dt * (m.inWater ? 0.3 : 1);
      if (t.flutter && m.vy < -2.5) m.vy = -2.5;      // hens flap down gently
      if (m.inWater) { m.vy = Math.max(m.vy, -2); if (m.vy < 2.5) m.vy += 18 * dt; }
      if (m.onGround && (m.hitWall || (t.hops && (tx || tz) && Math.random() < 0.05))) m.vy = t.hops ? 6 : 8.2;
    }
    m.vy = Math.max(m.vy, -40);
    const wasGround = m.onGround, fallV = m.vy;
    step(world, m, dt);
    if (!wasGround && m.onGround && fallV < -14 && !t.flies && !t.flutter) damageMob(S, m, Math.floor((-fallV - 12) / 2), null, hooks);
    if (m.inMagma) damageMob(S, m, 0.15, null, hooks);
    m.walk += Math.hypot(m.vx, m.vz) * dt * 3;
  }
  // Remove the dead and the far away.
  S.mobs = S.mobs.filter((m) => {
    if (m.hp <= 0) return false;
    const far = Math.min(...all.map((o) => dist2(m, o)));
    if (far > 80 * 80 && !m.kept) return false;
    const t = MOBS[m.type];
    if (t.hostile && S.daylight > 0.6 && far > 24 * 24 && world.light(m.x, m.y + 1, m.z).sky > 12 && Math.random() < dt * 0.2) return false;
    return true;
  });
}

// Where a meadow animal wants to go, or null to wander.
function farmGoal(S, m, t, players) {
  if (m.love > 0) {
    let mate = null, md = 10 * 10;
    for (const o of S.mobs) if (o !== m && o.type === m.type && o.love > 0 && !o.baby && o.hp > 0) { const d = dist2(o, m); if (d < md) { md = d; mate = o; } }
    if (mate) return { x: mate.x, z: mate.z, near: 0, mate, fast: true };
  }
  let lure = null, ld = 10 * 10;
  for (const p of players) if (!p.dead && p.held === t.eats && Math.abs(p.y - m.y) < 4) { const d = dist2(p, m); if (d < ld) { ld = d; lure = p; } }
  if (lure) return { x: lure.x, z: lure.z, near: 2, lure: true };
  if (m.baby > 0) {
    let mom = null, bd = 14 * 14;
    for (const o of S.mobs) if (o.type === m.type && !o.baby && o.hp > 0) { const d = dist2(o, m); if (d < bd) { bd = d; mom = o; } }
    if (mom && bd > 3 * 3) return { x: mom.x, z: mom.z, near: 2 };
  }
  return null;
}

function groundBelow(world, m) {
  for (let y = Math.floor(m.y); y > Math.floor(m.y) - 12 && y > 0; y--) if (world.isSolid(m.x, y - 1, m.z) || world.get(m.x, y - 1, m.z) === B.water) return y;
  return m.y - 12;
}

export function damageMob(S, m, dmg, from, hooks) {
  if (m.hp <= 0 || dmg <= 0) return false;
  m.hp -= dmg;
  m.hurtT = 0.35;
  if (from) {
    const dx = m.x - from.x, dz = m.z - from.z, d = Math.hypot(dx, dz) || 1;
    m.vx = dx / d * 7; m.vz = dz / d * 7; m.vy = MOBS[m.type].flies ? 2 : 4.5;
    if (!MOBS[m.type].hostile) m.fleeT = 5;
  }
  hooks.sound?.(m.hp <= 0 ? 'mobdie' : 'mobhurt', m);
  if (m.hp <= 0) hooks.died?.(m);
  return m.hp <= 0;
}

// Try to spawn creatures near a player (you, unless given). Called about once a second.
export function trySpawn(S, world, P = S.player) {
  const hostiles = S.mobs.filter((m) => MOBS[m.type].hostile).length;
  // kept animals don't count: a farm doesn't stop wild ones turning up
  const passives = S.mobs.filter((m) => !MOBS[m.type].hostile && !m.kept && dist2(m, P) < 64 * 64).length;
  for (let attempt = 0; attempt < 6; attempt++) {
    const a = Math.random() * Math.PI * 2, r = 18 + Math.random() * 26;
    const x = Math.floor(P.x + Math.sin(a) * r) + 0.5, z = Math.floor(P.z + Math.cos(a) * r) + 0.5;
    // Look for open floor in the column around the player's height.
    for (let y = Math.min(HEIGHT - 3, Math.floor(P.y) + 20); y > Math.max(2, Math.floor(P.y) - 24); y--) {
      const below = world.get(x, y - 1, z);
      if (below < 0) break;
      if (!SOLID[below] || below === B.ashleaves || below === B.pineleaves || below === B.water) continue;
      if (world.get(x, y, z) !== 0 || world.get(x, y + 1, z) !== 0) continue;
      const L = world.light(x, y, z);
      const sun = L.sky * S.daylight;
      if (hostiles < 10 && L.blk <= 3 && sun <= 5 && !S.peaceful) {
        const roll = Math.random();
        const type = roll < 0.5 ? 'shambler' : roll < 0.8 ? 'skitter' : 'spitter';
        S.mobs.push(spawnMob(type, x, y, z));
        return type;
      }
      if (passives < 6 && L.sky >= 14 && S.daylight > 0.5 && below === B.turf) {
        const roll = Math.random();
        const type = roll < 0.3 ? 'tusker' : roll < 0.48 ? 'hopper' : roll < 0.74 ? 'cow' : 'hen';
        S.mobs.push(spawnMob(type, x, y, z));
        if (Math.random() < 0.7) S.mobs.push(spawnMob(type, x + 1, y, z));
        if (type === 'hen' && Math.random() < 0.6) S.mobs.push(spawnMob(type, x, y, z + 1));
        return type;
      }
      break;
    }
  }
  return null;
}
