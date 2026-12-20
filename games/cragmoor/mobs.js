// Creatures: how they think, breed, ride, spawn and are saved (each creature's data is a file in mobs/,
// mobs/README.md). Meadow animals that wander by day (Tuskers, Hoppers, Cows, Hens and Pigs) and
// give meat, hide and eggs; Horses, Dogs and Cats, which leave you alone unless you hit
// them and can be tamed; and three that come out of the dark: Shamblers (slow, hit hard),
// Skitters (fast cave crawlers that leap) and Spitters (floating sacs that keep their
// distance and spit glowing gel). Boats are here too: a "creature" that only floats.
//
// Farming: each animal eats certain food (MOBS[type].eats). Hold it and farm animals follow
// you; feed two of a kind and they pair up and have a baby, which grows up in a few
// minutes. Hens lay eggs. An animal you've led, fed or bred is kept: it's saved with the
// world and never wanders off (it waits, frozen, while its ground isn't loaded).
//
// Taming (MOBS[type].tames): a few of its food and it likes you (hearts). Tame dogs and
// cats follow you around and go for whatever hurts you or whatever you hit; a tame horse
// takes a saddle and can be ridden. Riding (horse or boat): the game sets m.ride
// { x, z, jump, yaw } every step and the creature moves by it instead of thinking.
//
// A mob is plain data { type, x, y, z, vx, vy, vz, w, h, hp, yaw, ... } moved by the
// same physics as the player. Models (boxes) are drawn by render.js from MOBS[type].model.

import { PERK } from './pastimes/hooks.js';
import { step, GRAVITY, canHop, gateNudge } from './physics.js';
import { cartStep } from './carts.js';
import { B, SOLID, HEIGHT, CHUNK, SEA, isLeaves, COLORS } from './defs.js';
import { sitesNear } from './sites.js';
import { column } from './gen.js';
import { K } from './land2.js';
import { genOf } from './worldgen.js';
import { realmsNear, inRealm } from './gen/realms.js';
import { MODULES } from './mobs/index.js';
import { limits } from './sched.js';
import { skiesOf } from './weather/sky.js';
import { routeStep, dropRoute } from './sim/routes.js';
import { tune, surv } from './tune.js';

const storminess = (S) => S.weather?.kind === 'storm' ? (S.weather.amt || 0) * 0.75 : 0;
// Model parts: [name, w, h, d, x, y, z, colour, kind]. Positions are the part's centre,
// relative to the feet, facing +z. kind: 'leg' / 'arm' swing when walking, 'eye' glows.
// Every creature's data is a file in mobs/ (mobs/README.md: how to add one); they're merged here by `order`.
export const MOBS = Object.assign({}, ...MODULES.slice().sort((a, b) => a.order - b.order).map((m) => m.mobs));
let nextId = 1;
export const GROW_UP = 300;          // seconds for a baby to grow up
export const KISS = 1.6;             // seconds two animals in love stand nose to nose before the baby comes
export const LURE_SPEED = 0.94;      // following someone holding its food: a little quicker than its walk (0.75)

// The parts that make up a head (render.js scales them together for babies).
export const HEAD_PARTS = new Set(['head', 'snout', 'muzzle', 'nose', 'nostril', 'tuskL', 'tuskR', 'eyeL', 'eyeR', 'earL', 'earR', 'hornL', 'hornR', 'spot', 'cap', 'beak', 'comb', 'wattle']);
// How a baby looks: a small body with a big head, growing into an adult's shape.
// body: scale of the whole model; head: extra scale of the head on top of that.
export function babyLook(m) {
  if (!(m.baby > 0)) return { body: 1, head: 1 };
  const f = Math.min(1, m.baby / GROW_UP);          // 1 newborn .. 0 grown
  return { body: 0.85 - 0.3 * f, head: 1.15 + 0.5 * f };
}
export const BREED_REST = 240;       // seconds before a parent will pair up again
const layTime = () => 150 + Math.random() * 150;
// A monster's health in this world (the world's survival.monsterHealth and difficulty: recipe.js).
const monsterHp = (hp) => { const k = surv('monsterHealth'); return k === 1 ? hp : Math.max(1, Math.round(hp * k)); };
export function spawnMob(type, x, y, z, { baby = false, kept = false } = {}) {
  const t = MOBS[type];
  const k = baby ? 0.5 : 1;
  return { id: nextId++, type, x, y, z, vx: 0, vy: 0, vz: 0, w: t.w * k, h: t.h * k, hp: t.hostile && !t.boss && !t.soldier ? monsterHp(t.hp) : t.hp, yaw: Math.random() * Math.PI * 2,
    walk: 0, think: 0, wx: 0, wz: 0, fleeT: 0, hurtT: 0, attackT: 0, onGround: false, age: 0,
    baby: baby ? GROW_UP : 0, kept, love: 0, breedT: 0, kissT: 0, layT: t.lays ? layTime() : 0,
    tame: false, fed: 0, saddled: false, angry: 0, foe: null, ride: null,
    color: t.woolly ? naturalWool() : 0, shorn: false, woolT: 0 };
}
// Wild sheep are mostly white, sometimes silver, brown or charcoal (indexes into defs COLORS).
function naturalWool() { const r = Math.random(); return r < 0.8 ? 0 : r < 0.88 ? 1 : r < 0.94 ? 3 : 2; }

// Kept animals (and boats), for the save: [type, x, y, z, yaw, hp, baby, breedT, layT, flags, color, woolT],
// flags: 1 tame, 2 saddled, 4 shorn (a sheep); color: a sheep's wool (defs COLORS); woolT: seconds until it grows back.
export function packAnimals(mobs) {
  const r = (v) => Math.round(v * 100) / 100;
  return mobs.filter((m) => m.kept && !MOBS[m.type].hostile && !MOBS[m.type].figure && m.hp > 0)
    .map((m) => [m.type, r(m.x), r(m.y), r(m.z), r(m.yaw), m.hp, Math.round(m.baby), Math.round(m.breedT), Math.round(m.layT), (m.tame ? 1 : 0) | (m.saddled ? 2 : 0) | (m.shorn ? 4 : 0), m.color || 0, Math.round(m.woolT || 0), m.pet ? cleanPet(m.pet) : 0]);
}
export function unpackAnimals(list) {
  const out = [];
  for (const a of Array.isArray(list) ? list : []) {
    const [type, x, y, z, yaw, hp, baby, breedT, layT, flags, color, woolT, pet] = a;
    if (!MOBS[type] || MOBS[type].hostile || MOBS[type].figure || ![x, y, z].every(Number.isFinite)) continue;
    const m = spawnMob(type, x, y, z, { baby: baby > 0, kept: true });
    Object.assign(m, { yaw: yaw || 0, hp: hp || MOBS[type].hp, baby: baby || 0, breedT: breedT || 0, layT: layT || m.layT, tame: !!(flags & 1), saddled: !!(flags & 2), shorn: !!(flags & 4), color: color || 0, woolT: woolT || 0 });
    if (pet && typeof pet === 'object') m.pet = cleanPet(pet);
    out.push(m);
  }
  return out;
}

// A pet's own things (pets.js), saved as the kept animal's 13th element and sent to guests: o its owner (a
// player's id), n its name, c its collar's colour (defs COLORS, -1 none), md what it was told (follow, sit,
// stay, home), sp where to stay, h its pet bed, dg seconds until it next digs something up.
export const PET_MODES = ['follow', 'sit', 'stay', 'home'];
export function cleanPet(p) {
  const v3 = (a) => (Array.isArray(a) && a.length === 3 && a.every(Number.isFinite) ? a.map((x) => Math.round(x * 100) / 100) : undefined);
  const out = { md: PET_MODES.includes(p?.md) ? p.md : 'follow', c: Number.isInteger(p?.c) && p.c >= 0 && p.c < COLORS.length ? p.c : -1 };
  if (typeof p?.o === 'string' && p.o) out.o = p.o.slice(0, 64);
  if (typeof p?.n === 'string' && p.n.trim()) out.n = p.n.trim().slice(0, 20);
  const sp = v3(p?.sp), h = v3(p?.h);
  if (sp) out.sp = sp;
  if (h) out.h = h;
  if (Number.isFinite(p?.dg)) out.dg = Math.round(p.dg);
  return out;
}

// Would this creature take this item from your hand?
export function wants(m, item) {
  const t = MOBS[m.type];
  if (t.hostile || m.hp <= 0) return false;
  if (t.tames && !m.tame) return t.tames.includes(item);
  return !!t.eats?.includes(item);
}

// Feed an animal. Returns 'love' (ready to pair up), 'grow' (a baby, now growing faster),
// 'full' (it isn't hungry yet), 'tamed' (it likes you now), 'more' (taming: not yet) or
// null (it doesn't eat that).
export function feed(m, item) {
  const t = MOBS[m.type];
  if (!wants(m, item)) return null;
  m.kept = true;
  if (t.tames && !m.tame) {
    m.fed++;
    m.angry = 0; m.foe = null;
    const hard = tune('travel', 'taming');            // (the world's: 1 as designed, 2 twice as hard)
    if (m.fed >= Math.max(1, Math.round(t.tameAfter * hard)) || Math.random() < 0.3 / hard + PERK.tame()) { m.tame = true; return 'tamed'; }   // (the taming skill: pastimes/)
    return 'more';
  }
  if (m.baby > 0) { m.baby *= 0.8; return 'grow'; }
  if (m.love > 0 || m.breedT > 0) return 'full';
  m.love = 30;
  return 'love';
}

const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;

// Each player's own mode (Survival, Peaceful or Creative): you (S.creative, S.peaceful), or another
// player's figure (p.mode, which their phone sends with where they are; until it has, or from a
// phone too old to send it, the host's own mode, which such a phone takes).
export function playerMode(S, p) {
  const own = S.creative ? 'creative' : S.peaceful ? 'peaceful' : 'survival';
  return !p || p === S.player ? own : p.mode || own;
}
export const isPeaceful = (S, p) => (!p || p === S.player || !p.mode ? !!S.peaceful : p.mode === 'peaceful');
// A night monster (or its spit): leaves Peaceful players alone. A boss isn't one: it fights whoever
// is in its hall, gently with Peaceful players (player.js harmPlayer).
export function isMonster(from) {
  if (!from) return false;
  if (typeof from.monster === 'boolean') return from.monster;
  const t = MOBS[from.type];
  return !!t?.hostile && !t.boss;
}
// Everyone playing is Peaceful: no monsters at all (an online server's host isn't a player).
export function everyonePeaceful(S, dedicated = false) {
  const all = [...(dedicated ? [] : [S.player]), ...(S.others || [])];
  return all.every((p) => isPeaceful(S, p));
}

// One step for every mob. hooks: { hurtPlayer(dmg, from, who), spit(m, who), sound(name, mob),
// lay(hen), born(type, x, y, z) }. They go for the nearest player: you, or one of S.others
// when playing together. A player's `held` is the item in their hand (for luring animals).
// The weather's wind (weather.js S.weather: wind 0..1, dir): it pushes a boat on the water a little.
let WIND = [0, 0], SAIL = 1;      // SAIL: the recipe's skies.sea (weather/sky.js): running before the wind is faster
// Distance tiers (below): on in a browser; bots in Node run every creature every step unless a test turns it on
let farTiers = typeof window !== 'undefined', tierStep = 0;
export const setFarTiers = (on) => { farTiers = !!on; };
export function updateMobs(S, world, dtStep, hooks) {
  tierStep++;
  const dt0 = dtStep;
  { const w = S.weather, s = Math.max(0, Math.min(1, w?.wind || 0)); WIND = [Math.cos(w?.dir || 0) * s, Math.sin(w?.dir || 0) * s]; SAIL = skiesOf(S.recipe).sea ? 1 : 0; }
  const all = [S.player, ...(S.others || [])];
  for (const m of S.mobs) {
    let dt = dt0;
    const t = MOBS[m.type];
    // night monsters go for the nearest Survival (or Creative) player; Peaceful ones they leave be
    const picky = t.hostile && !t.boss;
    let P = null, best = Infinity;
    for (const o of all) {
      if (o.dead) continue;
      const d = dist2(o, m);
      if (d < best && !(picky && isPeaceful(S, o))) { best = d; P = o; }
    }
    if (!P) P = picky ? { x: m.x, y: m.y, z: m.z, dead: true } : S.player;    // nobody to go for: it wanders
    // A kept animal far away, or on ground that isn't loaded, waits where it is.
    if (m.kept && (best > 64 * 64 || world.get(m.x, m.y, m.z) < 0 || world.get(m.x, m.y - 1, m.z) < 0)) { m.vx = m.vy = m.vz = 0; continue; }
    // Distance tiers: past 48 blocks from every player a creature thinks and moves every 2nd step, past 96
    // every 4th, with the time it missed (nobody's near enough to see the difference). Not one that's
    // ridden, fighting, a boss or a soldier.
    if (farTiers && best > 48 * 48 && !m.ride && !m.foe && !t.boss && !t.soldier && !t.boat && !t.cart) {
      const every = best > 96 * 96 ? 4 : 2;
      m.farDt = (m.farDt || 0) + dt;
      if (((m.id + tierStep) % every) !== 0) continue;
      dt = m.farDt; m.farDt = 0;
    } else if (m.farDt) { dt += m.farDt; m.farDt = 0; }
    m.age += dt;
    if (!t.hostile) {
      if (m.baby > 0 && (m.baby -= dt * tune('nature', 'babyGrowth')) <= 0) { m.baby = 0; m.w = t.w; m.h = t.h; }   // (the world's nature: recipe.js)
      m.love = Math.max(0, m.love - dt);
      if (!m.love) m.kissT = 0;
      m.breedT = Math.max(0, m.breedT - dt * tune('nature', 'breeding'));
      if (t.lays && !m.baby && (m.layT -= dt * tune('nature', 'eggs')) <= 0) { m.layT = layTime(); hooks.lay?.(m); }
    }
    m.hurtT = Math.max(0, m.hurtT - dt);
    m.attackT = Math.max(0, m.attackT - dt);
    m.fleeT = Math.max(0, m.fleeT - dt);
    m.think -= dt;
    m.angry = Math.max(0, m.angry - dt);
    // Ridden: go where the rider steers.
    if (t.cart) { cartStep(world, m, dt, m.ride); continue; }
    if (m.ride) { rideStep(world, m, t, m.ride, dt); continue; }
    if (t.boat) { floatStep(world, m, dt); continue; }
    // Someone it's after: a player who hit it (wild dogs and cats), or for a pet, a
    // creature that hurt you or that you hit.
    if (m.foe && (m.foe.hp <= 0 || m.foe.dead || dist2(m.foe, m) > 24 * 24 || (!m.tame && m.angry <= 0) || (m.foe.type && !(MOBS[m.foe.type]?.figure ? S.others || [] : S.mobs).includes(m.foe)))) m.foe = null;   // (gone: a creature, or another player's figure)
    if (m.foe) P = m.foe;
    const dx = P.x - m.x, dz = P.z - m.z, d = Math.hypot(dx, dz);
    let tx = 0, tz = 0, speed = t.speed, goal = null;
    const chase = (t.hostile && !P.dead && d < (t.ranged ? 20 : 18) * (t.boss || t.soldier ? 1 : surv('aggression')) && Math.abs(P.y - m.y) < 12) || !!m.foe;
    if (t.shy && d < 5 && !m.foe && !P.dead && !P.type) m.fleeT = Math.max(m.fleeT, 1.5);   // a fox keeps its distance

    if (t.soldier) {
      // a soldier (siege.js) picks its own fight: whom to go for, where to stand, when to strike or shoot
      const g = m.yielded || !hooks.soldier ? null : hooks.soldier(m, t, dt, hooks);
      if (g) { tx = g.tx; tz = g.tz; speed *= g.speed ?? 1; if (g.yaw != null) m.yaw = g.yaw; }
    } else if (chase && m.foe) {
      tx = dx / (d || 1); tz = dz / (d || 1);
      if (d < (t.reach || 1.5) && Math.abs(P.y - m.y) < 1.6 && m.attackT <= 0) {
        m.attackT = 1;
        if (P.type && !MOBS[P.type].figure) damageMob(S, P, t.dmg || 2, m, hooks);   // a pet bites a creature
        else hooks.hurtPlayer(t.dmg || 2, m, P);                   // a wild one bites back
      }
      m.yaw = Math.atan2(dx, dz);
    } else if (chase) {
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
        if (t.slams) {
          m.slamT = (m.slamT ?? 4) - dt;
          if (m.slamming && m.onGround && m.vy <= 0) { m.slamming = false; hooks.slam?.(m); }
          else if (!m.slamming && m.slamT <= 0 && d < 7 && m.onGround) { m.slamT = 5 + Math.random() * 3; m.slamming = true; m.vy = 9; m.vx = tx * 3; m.vz = tz * 3; }
        }
      }
      m.yaw = Math.atan2(dx, dz);
    } else if (m.fleeT > 0) {
      tx = -dx / (d || 1); tz = -dz / (d || 1); speed *= 1.7;
      m.yaw = Math.atan2(tx, tz);
    } else if (!t.hostile && (goal = farmGoal(S, m, t, all, hooks))) {
      // in love: go to a partner; holding its food: follow the player; a baby: stay by an adult
      const gx = goal.x - m.x, gz = goal.z - m.z, gd = Math.hypot(gx, gz);
      // a pet going home or to where it was told to stay takes a route round what's in the way (sim/routes.js)
      const via = goal.home && gd > goal.near ? routeStep(world, m, goal, gd, dt) : null;
      if (gd > goal.near) { tx = via ? via[0] : gx / gd; tz = via ? via[1] : gz / gd; speed *= goal.lure ? LURE_SPEED : goal.fast ? (t.pet ? 1.2 : 0.9) : 0.75; }
      m.yaw = via ? Math.atan2(tx, tz) : Math.atan2(gx, gz);
      if (goal.lure) m.kept = true;
      if (goal.mate) {
        // close enough to touch noses (their fronts meet): stand still, face to face, then a baby
        const touch = (m.w + goal.mate.w) * 1.15 + 0.35;
        if (gd < touch) {
          tx = tz = 0;
          m.kissT += dt;
          if (m.kissT >= KISS && goal.mate.kissT > 0) {
            m.love = goal.mate.love = 0; m.kissT = goal.mate.kissT = 0;
            m.breedT = goal.mate.breedT = BREED_REST;
            hooks.born?.(m.type, (m.x + goal.mate.x) / 2, Math.max(m.y, goal.mate.y), (m.z + goal.mate.z) / 2);
          }
        } else m.kissT = 0;
      }
    } else if (t.villager && (goal = villagerGoal(S, m, hooks))) {
      // a villager: home at night or when the bell rings, else back toward the square
      const gx = goal.x - m.x, gz = goal.z - m.z, gd = Math.hypot(gx, gz);
      if (gd > goal.near) {
        const via = routeStep(world, m, goal, gd, dt);     // round a wall: a route from the simulation worker (sim/routes.js)
        tx = via ? via[0] : gx / gd; tz = via ? via[1] : gz / gd; speed *= goal.fast ? 1.3 : 0.8; m.yaw = Math.atan2(tx, tz);
      } else { dropRoute(m); if (goal.stay) { tx = tz = 0; } }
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
    const k = m.onGround || t.flies || (t.swims && m.inWater) ? 10 : 2;
    const mvx = tx * speed, mvz = tz * speed;
    if (Math.hypot(m.vx, m.vz) <= speed * 1.2 || m.onGround) {
      m.vx += (mvx - m.vx) * Math.min(1, k * dt);
      m.vz += (mvz - m.vz) * Math.min(1, k * dt);
    }
    if (t.swims) {
      // a fish: holds a depth in the water and turns back from the edge; out of the water it flops
      if (m.inWater) {
        const nx = Math.floor(m.x + tx * 0.8), nz = Math.floor(m.z + tz * 0.8);
        if (world.get(nx, Math.floor(m.y + 0.1), nz) !== B.water) { m.wx = -m.wx || 0; m.wz = -m.wz || 0; m.vx *= -0.5; m.vz *= -0.5; m.think = 1; }
        if (m.swimY == null || Math.random() < dt * 0.3) m.swimY = m.y + (Math.random() - 0.5) * 2;
        if (world.get(Math.floor(m.x), Math.floor(m.swimY + 0.4), Math.floor(m.z)) !== B.water) m.swimY -= 0.6;
        m.vy += ((m.swimY - m.y) * 2 - m.vy) * Math.min(1, 3 * dt);
      } else {
        m.vy -= GRAVITY * dt;
        if (m.onGround && Math.random() < dt * 2) m.vy = 4;
        if ((m.dryT = (m.dryT || 0) + dt) > 8) { m.dryT = 6; damageMob(S, m, 1, null, hooks); }
      }
    } else if (t.flies) {
      // Float toward a height above the ground (or the player).
      const ground = groundBelow(world, m);
      const goal = chase ? (t.hover ? P.y + 1.2 : Math.max(P.y + 2.5, ground + 2)) : ground + (t.hover ?? 2.5);   // P: who it's after
      m.vy += ((goal - m.y) * 2 - m.vy) * Math.min(1, 3 * dt);
    } else {
      m.vy -= GRAVITY * dt * (m.inWater ? 0.3 : 1);
      if (t.flutter && m.vy < -2.5) m.vy = -2.5;      // hens flap down gently
      if (m.inWater) { m.vy = Math.max(m.vy, -2); if (m.vy < 2.5) m.vy += 18 * dt; }
      // jump only up a block that can be jumped: not into a fence, a closed gate or the edge of an open one
      if (m.onGround && m.hitWall && (tx || tz)) gateNudge(world, m, tx, tz);
      if (m.onGround && ((m.hitWall && (tx || tz) && canHop(world, m, tx, tz)) || (t.hops && (tx || tz) && Math.random() < 0.05))) m.vy = t.hops ? 6 : 8.2;
    }
    m.vy = Math.max(m.vy, -40);
    const wasGround = m.onGround, fallV = m.vy;
    step(world, m, dt);
    if (!wasGround && m.onGround && fallV < -7.6 && !t.flies && !t.flutter) hooks.landed?.(m);     // a hard landing tramples crops
    if (!wasGround && m.onGround && fallV < -14 && !t.flies && !t.flutter && !t.climbs) damageMob(S, m, Math.floor((-fallV - 12) / 2), null, hooks);
    if (m.inMagma) damageMob(S, m, 0.15, null, hooks);
    m.walk += Math.hypot(m.vx, m.vz) * dt * 3;
  }
  // Remove the dead and the far away.
  S.mobs = S.mobs.filter((m) => {
    if (m.hp <= 0) return false;
    if (m.ride && !m.rider) m.ride = null;
    const far = Math.min(...all.map((o) => dist2(m, o)));
    if (far > 80 * 80 && !m.kept) return false;
    const t = MOBS[m.type];
    if (t.hostile && !t.boss && S.daylight > 0.6 && storminess(S) < 0.5 && far > 24 * 24 && world.light(m.x, m.y + 1, m.z).sky > 12 && Math.random() < dt0 * 0.2) return false;
    return true;
  });
}

// A ridden horse or boat: the rider's stick sets where it goes.
function rideStep(world, m, t, r, dt) {
  const boat = t.boat;
  const wet = m.inWater || world.get(m.x, m.y - 0.1, m.z) === B.water;
  const down = boat && wet ? Math.max(0, r.x * WIND[0] + r.z * WIND[1]) * SAIL : 0;      // the wind behind you
  const speed = boat ? (wet ? (t.sail || 7) * (1 + down * (t.sail ? 0.8 : 0.45)) * tune('travel', 'boatSpeed') : 1.5) : 9 * PERK.ride(m) * tune('travel', 'horseSpeed');   // (a road under a horse: pastimes/)
  m.yaw = r.yaw;
  m.vx += (r.x * speed - m.vx) * Math.min(1, (boat ? 2.5 : 6) * dt);
  m.vz += (r.z * speed - m.vz) * Math.min(1, (boat ? 2.5 : 6) * dt);
  if (boat && wet) { const sail = t.sail ? 3 : 1.6; m.vx += WIND[0] * sail * dt; m.vz += WIND[1] * sail * dt; }   // a gale leans on a boat (and fills a sail)
  if (boat) floatStep(world, m, dt, true);
  else {
    m.vy -= GRAVITY * dt * (m.inWater ? 0.3 : 1);
    if (m.inWater) { m.vy = Math.max(m.vy, -2); if (m.vy < 2.5) m.vy += 18 * dt; }
    if (m.onGround && r.jump) m.vy = 10;                    // clears a fence
    else if (m.onGround && m.hitWall && Math.hypot(r.x, r.z) > 0.3 && canHop(world, m, r.x, r.z)) m.vy = 8.2;
    m.vy = Math.max(m.vy, -40);
    step(world, m, dt);
  }
  r.jump = false;
  m.walk += Math.hypot(m.vx, m.vz) * dt * (boat ? 1.5 : 2);
}

// Boats float: up when in water, down when not; they drift to a stop.
function floatStep(world, m, dt, ridden = false) {
  if (m.inWater) m.vy = Math.min(m.vy + 22 * dt, 1.5);
  else m.vy = Math.max(m.vy - GRAVITY * dt, -30);
  if (!ridden) { const f = Math.max(0, 1 - (m.onGround ? 6 : 1.2) * dt); m.vx *= f; m.vz *= f; }
  step(world, m, dt, { stepUp: 0 });
  if (m.inWater && m.vy > 0) m.vy *= 0.8;
}

// A pet goes for what hurt you (or what you hit). from: the creature.
export function alertPets(S, from) {
  if (!from || !from.type || MOBS[from.type].figure) return;
  for (const m of S.mobs) if (m.tame && MOBS[m.type].pet && m !== from && !from.tame && dist2(m, from) < 24 * 24) m.foe = from;
}

// Where an animal wants to go, or null to wander.
function farmGoal(S, m, t, players, hooks) {
  const pt = m.tame && !m.love ? m.pet : null;
  if (pt && pt.md !== 'follow') {
    // told to sit (it holds still), stay (near where it was told) or go home (its pet bed: on it at night)
    if (pt.md === 'sit') return { x: m.x + Math.sin(m.yaw), z: m.z + Math.cos(m.yaw), near: 99 };
    const spot = pt.md === 'stay' ? pt.sp : pt.h;
    if (spot) {
      const night = pt.md === 'home' && S.daylight < 0.35, r = night ? 0.45 : pt.md === 'stay' ? 3 : 7;
      const d = Math.hypot(spot[0] - m.x, spot[2] - m.z);
      if (d > r) return { x: spot[0], y: spot[1], z: spot[2], near: night ? 0.3 : r * 0.6, fast: d > 12, home: true };
      if (night) return { x: spot[0] + Math.sin(m.yaw), z: spot[2] + Math.cos(m.yaw), near: 99 };
    }
    return null;
  }
  if (m.tame && t.pet && !m.love) {
    // pets stay close to the nearest player (their owner, once they have one), and catch up if left far behind
    let p = null, pd = Infinity;
    for (const o of players) if (!o.dead && (!pt?.o || (o === S.player ? S.pid : o.pid) === pt.o)) { const d = dist2(o, m) + (o.y - m.y) ** 2; if (d < pd) { pd = d; p = o; } }
    if (p && pd > 20 * 20 && p.onGround !== false) { m.x = p.x + (Math.random() - 0.5); m.z = p.z + (Math.random() - 0.5); m.y = p.y; m.vx = m.vz = m.vy = 0; }
    else if (p && pd > 3.5 * 3.5) return { x: p.x, z: p.z, near: 2.2, fast: pd > 8 * 8 };
    else if (p) return { x: p.x, z: p.z, near: 99 };
  }
  if (t.bee && m.home && (m.x - m.home.x) ** 2 + (m.z - m.home.z) ** 2 > 7 * 7) return { x: m.home.x, z: m.home.z, near: 2 };   // back to the hive
  if (m.love > 0) {
    let mate = null, md = 10 * 10;
    for (const o of S.mobs) if (o !== m && o.type === m.type && o.love > 0 && !o.baby && o.hp > 0) { const d = dist2(o, m); if (d < md) { md = d; mate = o; } }
    if (mate) return { x: mate.x, z: mate.z, near: 0, mate, fast: true };
  }
  let lure = null, ld = 10 * 10;
  if (!t.tames) for (const p of players) if (!p.dead && t.eats?.includes(p.held) && Math.abs(p.y - m.y) < 4) { const d = dist2(p, m); if (d < ld) { ld = d; lure = p; } }
  if (lure) return { x: lure.x, z: lure.z, near: 2, lure: true };
  if (m.baby > 0) {
    let mom = null, bd = 14 * 14;
    for (const o of S.mobs) if (o.type === m.type && !o.baby && o.hp > 0) { const d = dist2(o, m); if (d < bd) { bd = d; mom = o; } }
    if (mom && bd > 3 * 3) return { x: mom.x, z: mom.z, near: 2 };
  }
  return hooks?.shelter?.(m) || null;                     // out in the rain: under the trees (weather/life.js)
}

// A deep realm's folk keep their halls and tunnels free of night monsters (not a ruined one's: that's the danger).
export function keptRealm(S, x, y, z) {
  const G = genOf(S.seed);
  if (!(G?.v >= 5)) return false;
  return realmsNear(S.seed, x, z, G, 300).some((r) => r.variant !== 'ruined' && inRealm(r, x, y, z));
}
// Where a villager wants to be (m.home: its bed, m.square: the village's well), or null to wander.
function villagerGoal(S, m, hooks) {
  if (!m.home) return null;
  if (m.prof === 'survivor') return { x: m.home[0] + 0.5, z: m.home[2] + 0.5, near: 1.5, stay: true };   // waits by the well
  if (m.prof === 'story') return m.trading > 0 ? { x: m.x, z: m.z, near: 1, stay: true } : { x: m.home[0] + 0.5, z: m.home[2] + 0.5, near: 2.5, stay: true };   // a story's character stays at home
  const storm = !!hooks?.keepIn?.();   // home through a storm too (weather/life.js)
  // a lively town's own plans for them (towns/life.js: work, meals, the tavern, bed; towns/work.js: building)
  if (m.life && !(m.trading > 0) && !storm) return m.life;
  const night = S.daylight < 0.35 || (S.bellT?.[m.village] > 0) || storm;
  if (night) return { x: m.home[0] + 0.5, y: m.home[1], z: m.home[2] + 0.5, near: 0.6, stay: true, fast: S.bellT?.[m.village] > 0 };
  if (m.trading > 0) return { x: m.x, z: m.z, near: 1, stay: true };
  const sq = m.square;
  const roam = m.roam || (m.prof === 'hermit' ? 4 : 26);
  if (sq && Math.hypot(sq[0] - m.x, sq[1] - m.z) > roam) return { x: sq[0], z: sq[1], near: roam < 10 ? 2 : 4 };
  return null;
}

function groundBelow(world, m) {
  for (let y = Math.floor(m.y); y > Math.floor(m.y) - 12 && y > 0; y--) if (world.isSolid(m.x, y - 1, m.z) || world.get(m.x, y - 1, m.z) === B.water) return y;
  return m.y - 12;
}

export function damageMob(S, m, dmg, from, hooks) {
  if (m.hp <= 0 || dmg <= 0 || m.prof === 'story' || m.yielded) return false;     // a story's characters are never harmed
  const t0 = MOBS[m.type];
  // your own side's soldiers shrug off your stray blows and arrows
  if (t0.side === 'ally' && from && (!from.type || MOBS[from.type]?.figure)) return false;
  // a soldier struck by a player goes for them, Peaceful or not (siege.js)
  if (t0.soldier && from && (from === S.player || MOBS[from.type]?.figure)) { m.foe = from; m.angry = 30; hooks.provoked?.(from === S.player ? null : from); }
  if (from && from.type && t0.side && MOBS[from.type]?.side === t0.side) return false;
  // one that yields kneels at its last hit point (the Regent, the young Cragmaw, a guard who gives up)
  if ((t0.yields || m.surrenders) && m.hp - dmg < 1) {
    m.hp = 1; m.hurtT = 0.35; m.yielded = true; m.vx = m.vz = 0;
    hooks.yielded?.(m);
    return false;
  }
  m.hp -= dmg;
  m.hurtT = 0.35;
  if (from) {
    const dx = m.x - from.x, dz = m.z - from.z, d = Math.hypot(dx, dz) || 1;
    const t = MOBS[m.type];
    const k = t.vehicle ? (t.cart ? 0 : 0.3) : 1;
    m.vx = dx / d * 7 * k; m.vz = dz / d * 7 * k; m.vy = t.flies ? 2 : 4.5 * k;
    // wild dogs and cats bite back; other animals run (a pet just takes it)
    const byPlayer = !from.type || MOBS[from.type]?.figure;
    const back = tune('survival', 'fightBack');      // the world's: as designed, every animal, or none
    if ((back === 'all' ? !t.hostile && !t.vehicle && !t.villager : t.neutral && back !== 'none') && !m.tame && byPlayer) { m.angry = 20; m.foe = from; }
    else if (!t.hostile && !m.tame && !t.vehicle) m.fleeT = 5;
  }
  hooks.sound?.(m.hp <= 0 ? 'mobdie' : 'mobhurt', m);
  if (m.hp <= 0) hooks.died?.(m);
  return m.hp <= 0;
}

// Try to spawn creatures near a player (you, unless given). Called about once a second.
function castleNear(S, P) {
  return sitesNear(S.seed, Math.floor(P.x / CHUNK), Math.floor(P.z / CHUNK), 0).find((s) => s.kind === 'castle' && Math.hypot(s.x - P.x, s.z - P.z) < 48) || null;
}
// Which creature of the wild lands lives here (by land2.js K), and on what ground; reef fish in the water.
const WILD = {
  [K.SWAMP]: ['frog', 3], [K.MANGROVE]: ['frog', 3], [K.TAIGA]: ['fox', 2], [K.SNOWY]: ['fox', 1],
  [K.HIGH]: ['goat', 3], [K.SPIKES]: ['goat', 2], [K.GLACIER]: ['goat', 2], [K.SHORE]: ['turtle', 2], [K.REEF]: ['turtle', 1], [K.JUNGLE]: ['parrot', 2],
};
const WILD_GROUND = {
  frog: (b) => b === B.turf || b === B.mud || b === B.dirt || b === B.lilypad,
  fox: (b) => b === B.turf || b === B.snowturf || b === B.snow,
  goat: (b) => b === B.stone || b === B.snowturf || b === B.snow || b === B.gravel || b === B.turf || b === B.ice || b === B.packedice,
  turtle: (b) => b === B.sand,
  parrot: (b) => b === B.turf || isLeaves(b) || b === B.mud,
};
// The creatures that turn up by themselves, with their share as designed: animals on grass by day, monsters
// in the dark, and the wild lands' own (WILD, and reef fish). A world's recipe (recipe.js creatures) can
// weigh each (S.recipe.creatures.spawns: 0 never, 1 as designed, up to 3), scale how many animals and
// monsters there are at once (animals, monsters) and turn monsters off (hostile false). No recipe, or
// none of these set: exactly as before.
export const SPAWNS = {
  animals: { tusker: 0.17, hopper: 0.13, cow: 0.12, sheep: 0.12, hen: 0.12, pig: 0.12, horse: 0.09, dog: 0.07, cat: 0.06 },
  monsters: { shambler: 0.5, skitter: 0.3, spitter: 0.2 },
  wild: ['frog', 'fox', 'goat', 'turtle', 'parrot', 'reeffish'],
};
export const SPAWNABLE = [...Object.keys(SPAWNS.animals), ...Object.keys(SPAWNS.monsters), ...SPAWNS.wild];
const spawnRules = (S) => {
  const C = S.recipe?.creatures;
  return C && (C.hostile === false || (C.animals ?? 1) !== 1 || (C.monsters ?? 1) !== 1 || Object.keys(C.spawns || {}).length) ? C : null;
};
const spawnWeight = (S, type) => { const w = spawnRules(S)?.spawns?.[type]; return Number.isFinite(w) ? w : 1; };
// One of a table's kinds, by its share times the recipe's weight (null: all weighed out).
function pickSpawn(S, table) {
  const own = spawnRules(S)?.spawns;
  const ws = Object.entries(table).map(([k, p]) => [k, p * (own && Number.isFinite(own[k]) ? own[k] : 1)]);
  let r = Math.random() * ws.reduce((a, [, w]) => a + w, 0);
  if (r <= 0) return null;
  for (const [k, w] of ws) if ((r -= w) < 0) return k;
  return ws.filter(([, w]) => w > 0).pop()?.[0] || null;
}
// A wild creature's own chance and group size, by its weight.
function wildRoll(S, type, n) {
  const w = spawnWeight(S, type);
  if (w <= 0 || (w < 1 && Math.random() > w)) return 0;
  return 1 + Math.floor(Math.random() * n * Math.max(1, w));
}

// Reef fish: a school in the water over a reef (by day), a few blocks down.
function fishSpawn(S, world, x, z) {
  if (!S.seed || (genOf(S.seed)?.v || 1) < 2 || S.daylight < 0.3 || Math.random() > 0.5) return null;
  if (spawnRules(S) && !wildRoll(S, 'reeffish', 1)) return null;
  if (world.get(x, SEA - 1, z) !== B.water || column(S.seed, Math.floor(x), Math.floor(z)).kind !== K.REEF) return null;
  if (S.mobs.filter((m) => m.type === 'reeffish').length >= 9) return null;
  const yy = SEA - 2 - Math.floor(Math.random() * 4);
  if (world.get(x, yy, z) !== B.water || world.get(x, yy - 1, z) !== B.water) return null;
  for (let i = 0; i < 3; i++) S.mobs.push(spawnMob('reeffish', x + (i % 2) * 0.6, yy - 1 + i * 0.3, z + (i >> 1) * 0.6));
  return 'reeffish';
}
function wildSpawn(S, world, x, y, z, below) {
  if (!S.seed || (genOf(S.seed)?.v || 1) < 2 || Math.random() > 0.5) return null;
  const c = column(S.seed, Math.floor(x), Math.floor(z));
  const w = WILD[c.kind];
  if (!w || S.daylight < 0.4 && w[0] !== 'frog') return null;
  const [type, n] = w;
  if (!(WILD_GROUND[type] || (() => false))(below)) return null;
  const count = spawnRules(S) ? wildRoll(S, type, n) : 1 + Math.floor(Math.random() * n);
  for (let i = 0; i < count; i++) S.mobs.push(spawnMob(type, x + (i % 2), y + (type === 'parrot' ? 1 : 0), z + (i >> 1)));
  return type;
}

// A red moon (weather/events.js) brings more monsters: how many times the usual.
let monsterBoost = 1;
export const setMonsterBoost = (k) => { monsterBoost = Math.max(1, Math.min(3, Number(k) || 1)); };
export function trySpawn(S, world, P = S.player) {
  if (S.mobs.length >= limits().mobs) return null;   // a cap on creatures in all, by the device's tier (sched.js)
  const C = spawnRules(S);
  const maxHostile = Math.round((C ? 10 * (C.monsters ?? 1) : 10) * monsterBoost), maxPassive = C ? Math.round(6 * (C.animals ?? 1)) : 6;
  const hostiles = S.mobs.filter((m) => MOBS[m.type].hostile).length;
  // kept animals don't count: a farm doesn't stop wild ones turning up
  const passives = S.mobs.filter((m) => !MOBS[m.type].hostile && !m.kept && dist2(m, P) < 64 * 64).length;
  // a castle near the player at night: monsters gather inside it (its courtyard, towers and dungeon)
  // monsters only near a Survival (or Creative) player: none come for a Peaceful one
  const monsters = !isPeaceful(S, P) && C?.hostile !== false;
  const keep = monsters && S.daylight < 0.4 && hostiles < maxHostile ? castleNear(S, P) : null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const a = Math.random() * Math.PI * 2, r = 18 + Math.random() * 26;
    let x = Math.floor(P.x + Math.sin(a) * r) + 0.5, z = Math.floor(P.z + Math.cos(a) * r) + 0.5;
    let yTop = Math.min(HEIGHT - 3, Math.floor(P.y) + 20), yBot = Math.max(2, Math.floor(P.y) - 24);
    if (keep && attempt < 3) {
      x = keep.x + Math.floor(Math.random() * 27) - 13 + 0.5; z = keep.z + Math.floor(Math.random() * 27) - 13 + 0.5;
      if (Math.hypot(x - P.x, z - P.z) < 8) continue;
      if (Math.random() < 0.35) { yTop = keep.y - 4; yBot = keep.y - 9; } else { yTop = keep.y + 13; yBot = keep.y; }   // the dungeon, or above ground
    }
    if (passives < maxPassive && !(keep && attempt < 3)) { const f = fishSpawn(S, world, x, z); if (f) return f; }
    // Look for open floor in the column around the player's height.
    for (let y = yTop; y > yBot; y--) {
      const below = world.get(x, y - 1, z);
      if (below < 0) break;
      if (!SOLID[below] || isLeaves(below) || below === B.water) continue;
      if (world.get(x, y, z) !== 0 || world.get(x, y + 1, z) !== 0) continue;
      const L = world.light(x, y, z);
      const sun = L.sky * S.daylight * (1 - storminess(S));   // thunderstorms are dark enough for monsters
      const dark = tune('survival', 'spawnLight');   // the world's: monsters where light is at most this
      if (hostiles < maxHostile && L.blk <= Math.min(3, dark) && sun <= dark && monsters && !keptRealm(S, x, y, z)) {
        const roll = Math.random();
        const type = C ? pickSpawn(S, SPAWNS.monsters) : roll < 0.5 ? 'shambler' : roll < 0.8 ? 'skitter' : 'spitter';
        if (!type) break;
        S.mobs.push(spawnMob(type, x, y, z));
        return type;
      }
      // the wild lands' own creatures (land 2 and 3: by the kind of land)
      const wild = passives < maxPassive && L.sky >= 12 ? wildSpawn(S, world, x, y, z, below) : null;
      if (wild) return wild;
      if (passives < maxPassive && L.sky >= 14 && S.daylight > 0.5 && below === B.turf) {
        const roll = Math.random();
        const type = C ? pickSpawn(S, SPAWNS.animals) : roll < 0.17 ? 'tusker' : roll < 0.3 ? 'hopper' : roll < 0.42 ? 'cow' : roll < 0.54 ? 'sheep' : roll < 0.66 ? 'hen' : roll < 0.78 ? 'pig' : roll < 0.87 ? 'horse' : roll < 0.94 ? 'dog' : 'cat';
        if (!type) break;
        S.mobs.push(spawnMob(type, x, y, z));
        if (Math.random() < (type === 'cat' ? 0.2 : 0.7)) S.mobs.push(spawnMob(type, x + 1, y, z));
        if (type === 'hen' && Math.random() < 0.6) S.mobs.push(spawnMob(type, x, y, z + 1));
        return type;
      }
      break;
    }
  }
  return null;
}
