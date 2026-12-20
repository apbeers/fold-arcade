// Cragmoor: Things that grow and lie about: crops, saplings and bushes (growers), leaves withering, eggs, loose items on the ground;
// tilled soil getting wet or drying out, trampling, and grass spreading back over bare dirt.
// Split out of game.js; see games/cragmoor/AGENTS.md for the map.

import { BLOCKS, ITEMS, B, I, dropsOf, OPAQUE, slotName, isLeaves, isLog, HEIGHT } from './defs.js';
import { TREES, SAPLING_TREE } from './trees.js';
import { spawnMob } from './mobs.js';
import { removeItem } from './inventory.js';
import { EYE, S, world, R, T, kk, give, toast, lookDir } from './state.js';
import { snd } from './sounds.js';
import { WX } from './weather/hooks.js';   // rain on soil, crops in the rain, snowballs
import { tiers, watchers, farFromAll } from './sim/tiers.js';
import { tune, weightOf } from './tune.js';

// Saplings become trees; picked bushes grow berries back. With distance tiers on (sim/tiers.js) only the
// growers near a player count down every frame; the rest count down once a second by the second gone (which
// are which is worked out again each second, so a grower added meanwhile starts at most a second late).
let farT = 0, splitT = 0, forS = null, nearKeys = [], farKeys = [];
export function tickGrowers(dt) {
  if (!tiers.on) { grow(Object.keys(S.growers), dt); return; }
  if (forS !== S) { forS = S; splitT = 0; farT = 0; }
  farT += dt;
  if ((splitT -= dt) <= 0) {
    splitT = 1;
    const who = watchers();
    nearKeys = []; farKeys = [];
    for (const key of Object.keys(S.growers)) {
      const i = key.indexOf(','), j = key.lastIndexOf(',');
      (farFromAll(+key.slice(0, i), +key.slice(j + 1), who) ? farKeys : nearKeys).push(key);
    }
  }
  grow(nearKeys, dt);
  if (farT >= 1) { const t = farT; farT = 0; grow(farKeys, t); }
}
function grow(keys, dt) {
  for (const key of keys) {
    if (tiers.on && S.growers[key] == null) continue;     // (a list up to a second old: done meanwhile)
    S.growers[key] -= dt;
    if (S.growers[key] > 0) continue;
    const [x, y, z] = key.split(',').map(Number);
    const id = world.get(x, y, z);
    // not loaded: it waits, or with Grow while away on, keeps its overdue time to catch up
    if (id < 0) { if (!S.opts.growAway) S.growers[key] = 5; continue; }
    const over = Math.max(-86400, S.growers[key]);
    delete S.growers[key];
    if (isLeaves(id)) {
      if (nearLog(x, y, z)) continue;
      world.set(x, y, z, 0, 0);
      for (const [gid, n] of dropsOf(id)) dropLoose(gid, x + 0.5, y + 0.2, z + 0.5, n);
      continue;
    }
    if (id === B.farmland) {
      // bare soil left dry goes back to dirt
      const up = world.get(x, y + 1, z);
      // (soil the rain wet that has just dried shows dry first: moisten)
      if (!soilWet(x, y, z) && !(world.getMeta(x, y, z) & 1) && (up === 0 || (up > 0 && BLOCKS[up].shape === 'none'))) world.set(x, y, z, B.dirt, 0);
      else moisten(x, y, z);
      continue;
    }
    if (BLOCKS[id].crop?.next != null) {
      // crops only grow on watered soil
      if (tune('nature', 'water') && !soilWet(x, y - 1, z)) { moisten(x, y - 1, z); S.growers[key] = 15 + Math.random() * 15; continue; }
      if (!(world.getMeta(x, y - 1, z) & 1)) moisten(x, y - 1, z);
      world.set(x, y, z, BLOCKS[id].crop.next, 0);
      plantGrower(x, y, z);
      if (S.growers[key] != null) S.growers[key] *= WX.growRate(x, y, z);   // sooner in the rain
      if (S.opts.growAway && S.growers[key] != null) S.growers[key] += over;   // several stages at once
      continue;
    }
    if (id === B.bush) world.set(x, y, z, B.berrybush, 0);
    else if (id === B.ashsapling || id === B.pinesapling) growTree(x, y, z, id === B.pinesapling);
    else if (SAPLING_TREE[id]) growTree(x, y, z, id);                // the lands' woods (trees.js)
  }
}

// A crop's next stage comes in about 30-70 seconds, while its soil is watered.
export function cropTime() { return 30 + Math.random() * 40; }
// The world's nature settings (recipe.js nature): a wait t at rate r (2: twice as fast; 0: never, near enough).
export const slowBy = (t, r) => (r > 0 ? (r === 1 ? t : t / r) : 1e9);
// Which crop a crop block is (its key without the stage: grain, root, glowroot, tomato...).
export const cropKind = (id) => BLOCKS[id]?.key?.replace(/\d+$/, '') || '';
const cropRate = (id) => tune('nature', 'crops') * weightOf('nature', 'cropKinds', cropKind(id));

// Tilled soil is wet with water within 4 blocks across, at its own level or one below, or from the rain
// (weather/life.js: recent rain on it, or a rain-filled barrel near).
function waterNear(x, y, z) {
  for (let dy = -1; dy <= 0; dy++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) if (world.get(x + dx, y + dy, z + dz) === B.water) return true;
  return false;
}
export function soilWet(x, y, z) { return waterNear(x, y, z) || WX.rainWatered(x, y, z); }
// Show tilled soil wet (dark) or dry (light): meta bit 1. Dry and bare, it starts drying back to dirt.
export function moisten(x, y, z) {
  if (world.get(x, y, z) !== B.farmland) return;
  const water = waterNear(x, y, z), wet = water || WX.rainWatered(x, y, z), m = world.getMeta(x, y, z);
  if (!!(m & 1) !== wet) world.set(x, y, z, B.farmland, wet ? m | 1 : m & ~1, { quiet: true });
  const key = `${x},${y},${z}`, bare = world.get(x, y + 1, z) === 0;
  if (!wet && bare) { if (S.growers[key] == null) S.growers[key] = 240 + Math.random() * 240; }
  else if (!water && bare) { if (S.growers[key] == null) S.growers[key] = 300; }   // wet only from the rain: look again later
  else if (S.growers[key] != null) delete S.growers[key];
}

// Jumping or falling onto tilled soil tramples it: it turns back to dirt and what grew there pops off.
export function trample(x, y, z) {
  if (world.get(x, y, z) !== B.farmland) return false;
  if (T?.guest && !world.chunkAt(x, z)?.blocks) return false;
  const up = world.get(x, y + 1, z);
  if (up > 0 && BLOCKS[up].crop) { world.pop(x, y + 1, z, up); delete S.growers[`${x},${y + 1},${z}`]; }
  world.set(x, y, z, B.dirt, 0);
  delete S.growers[`${x},${y},${z}`];
  R?.burst(x + 0.5, y + 1.05, z + 0.5, BLOCKS[B.dirt].side, 8, 2);
  if (kk) kk.sound.noise({ dur: 0.1, vol: 0.05 });
  return true;
}

// ---- grass grows back. A dirt block with open sky (or a lamp) above and turf touching it, beside,
// or a step up or down, turns to turf now and then: bare patches fill in from their edges over a couple
// of days. Only dirt that something changed near is watched (S.sprout, saved with the world), plus a few
// random columns a second for dirt nobody touched.
export const GRASS_TIME = 360;       // seconds, on average, for one watched dirt block next to turf
const isTurf = (b) => b === B.turf || b === B.snowturf;
function openAbove(x, y, z) {
  const up = world.get(x, y + 1, z);
  return up === 0 || (up > 0 && !OPAQUE[up] && ['cross', 'torch', 'none'].includes(BLOCKS[up].shape));
}
export function grassNear(x, y, z) {
  for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    if ((dx || dz || dy) && isTurf(world.get(x + dx, y + dy, z + dz))) return true;
  }
  return false;
}
// world.js calls this on every change: watch dirt near it; water coming or going wets or dries soil.
export function noteChange(x, y, z, id, old) {
  if (!S || T?.guest) return;
  for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const a = x + dx, b = y + dy, c = z + dz;
    if (world.get(a, b, c) === B.dirt && openAbove(a, b, c) && grassNear(a, b, c)) (S.sprout ||= {})[`${a},${b},${c}`] = 1;
  }
  if (id === B.water || old === B.water) {
    for (let dy = 0; dy <= 1; dy++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
      if (world.get(x + dx, y + dy, z + dz) === B.farmland) moisten(x + dx, y + dy, z + dz);
    }
  }
}
let soilT = 0;
export function tickSoil(dt) {
  soilT += dt;
  if (soilT < 1) return;
  const step = soilT;
  soilT = 0;
  const g = tune('nature', 'grass');                     // the world's: 0 grass never spreads back
  if (!(g > 0)) return;
  const p = 1 - Math.exp(-step * g / GRASS_TIME);
  const sp = (S.sprout ||= {});
  for (const key of Object.keys(sp)) {
    const [x, y, z] = key.split(',').map(Number);
    const id = world.get(x, y, z);
    if (id < 0) continue;                                 // not loaded: waits
    if (id !== B.dirt || !openAbove(x, y, z) || !grassNear(x, y, z)) { delete sp[key]; continue; }
    const L = world.light(x, y + 1, z);
    if (Math.max(L.sky, L.blk) < 9) continue;
    if (Math.random() < p) { delete sp[key]; world.set(x, y, z, B.turf, 0); }
  }
  // a few random columns near you, for bare dirt no change has pointed at
  const P = S.player;
  for (let i = 0; i < 8 * step; i++) {
    const x = Math.floor(P.x + (Math.random() - 0.5) * 96), z = Math.floor(P.z + (Math.random() - 0.5) * 96);
    const y = world.surface(x, z);
    if (y > 0 && world.get(x, y, z) === B.dirt && openAbove(x, y, z) && grassNear(x, y, z)) sp[`${x},${y},${z}`] = 1;
  }
}
export function plantGrower(x, y, z) {
  const key = `${x},${y},${z}`;
  const id = world.get(x, y, z);
  if (id > 0 && BLOCKS[id].crop?.next != null) S.growers[key] = slowBy(cropTime(), cropRate(id));
  else delete S.growers[key];
  if (id > 0 && BLOCKS[id].crop) delete S.growers[`${x},${y - 1},${z}`];    // planted soil doesn't dry back to dirt
  else moisten(x, y - 1, z);                                                 // picked: bare soil again
}

// A log is gone: leaves with no log left within 4 blocks wither soon after, dropping
// what leaves drop (now and then a sapling or a crabapple) onto the ground. Which leaves is the simulation
// worker's job (sim/jobs.js wither: a cube of reads round the log, off the main thread); here they get
// their few seconds, if they're still leaves and not already withering.
export function logGone(x, y, z) {
  const sim = world.sim, w = world;
  sim.run('wither', { x, y, z }, (list) => {
    if (world !== w || !list || !S) return;
    for (let i = 0; i < list.length; i += 3) {
      const key = `${list[i]},${list[i + 1]},${list[i + 2]}`;
      if (S.growers[key] == null && isLeaves(world.get(list[i], list[i + 1], list[i + 2])) && tune('nature', 'leafDecay') > 0) S.growers[key] = slowBy(1.5 + Math.random() * 10, tune('nature', 'leafDecay'));
    }
  });
}
export function nearLog(x, y, z) {
  for (let dy = -4; dy <= 4; dy++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
    const id = world.get(x + dx, y + dy, z + dz);
    if (isLog(id) || id < 0) return true;      // not loaded: leave it be
  }
  return false;
}

// Throw an egg (now and then one hatches where it breaks) or a snowball (it bowls a creature back: weather/winter.js).
export function throwEgg(k, id = I.egg) {
  const P = S.player;
  const [dx, dy, dz] = lookDir(P);
  const e = { id: Math.random(), x: P.x + dx * 0.4, y: P.y + EYE - 0.1, z: P.z + dz * 0.4, vx: dx * 14, vy: dy * 14 + 1.5, vz: dz * 14, life: 4 };
  if (id !== I.egg) e.item = id;
  if (T.guest) T.s.send('throw', e, 0);
  else S.eggs.push(e);
  if (!S.creative) removeItem(P.inv, id, 1);
  k.sound.tone({ freq: 500, to: 300, dur: 0.08, type: 'triangle', vol: 0.06 });
  return true;
}

export function updateEggs(dt) {
  S.eggs = S.eggs.filter((e) => {
    e.life -= dt;
    e.vy -= 20 * dt;
    e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt;
    const mob = S.mobs.find((m) => Math.abs(m.x - e.x) < m.w + 0.15 && e.y > m.y && e.y < m.y + m.h && Math.abs(m.z - e.z) < m.w + 0.15);
    if (!mob && !world.isSolid(e.x, e.y, e.z) && e.life > 0) return true;
    R?.burst(e.x, e.y, e.z, ITEMS[e.item || I.egg].icon, 6, 2);
    if (e.item === I.snowball) { WX.snowballHit(e, mob); return false; }
    if (Math.random() < 1 / 6) {
      // back out of the block it hit, onto open ground
      let x = e.x - e.vx * dt, y = e.y - e.vy * dt, z = e.z - e.vz * dt;
      if (world.isSolid(x, y, z)) { x = e.x; z = e.z; y = Math.floor(e.y) + 1; }
      S.mobs.push(spawnMob('hen', x, Math.max(y, Math.floor(y)), z, { baby: true, kept: true }));
      toast('A chick hatched!', '#ffe28a');
    }
    return false;
  });
}

// Things lying on the ground: eggs, what you mine, what animals drop, everything you had when you fell.
// They pop out, fall and settle; walk close and they slide to you and into your bag. They vanish after
// 20 minutes, except what you dropped dying (keep), which waits for you. Saved with the world.
const LOOSE_MAX = 400;
export function dropLoose(item, x, y, z, n = 1, { dmg = 0, keep = false, pop = false, spread = 0, ench = null } = {}) {
  if (S.loose.length >= LOOSE_MAX) { const i = S.loose.findIndex((l) => !l.keep); S.loose.splice(i < 0 ? 0 : i, 1); }
  const a = Math.random() * Math.PI * 2, sp = pop ? 1 + spread : spread;
  const l = { id: Math.random(), item, n, x, y: y + 0.2, z, age: 0, dmg, keep };
  if (ench) l.ench = ench;
  if (sp) { l.vx = Math.sin(a) * sp * (0.5 + Math.random() * 0.5); l.vz = Math.cos(a) * sp * (0.5 + Math.random() * 0.5); l.vy = 3 + Math.random() * 1.5; }
  S.loose.push(l);
  return l;
}

// Dying in Survival: your bag and armor scatter where you fell. half (the world's survival.deathDrops
// 'half'): half of each stack in your bag (rounded up) falls, the rest and your armor stay with you.
export function dropEverything(half = false) {
  const P = S.player, items = [];
  P.inv.forEach((s, i) => {
    if (!s) return;
    const n = half ? Math.ceil(s.n / 2) : s.n;
    items.push([s.id, n, s.dmg || 0, s.ench || 0]);
    if (n < s.n) P.inv[i] = { ...s, n: s.n - n }; else P.inv[i] = null;
  });
  if (!half) P.armor.forEach((s, i) => { if (s) items.push([s.id, s.n, s.dmg || 0, s.ench || 0]); P.armor[i] = null; });
  if (!items.length) return 0;
  const at = { x: P.x, y: Math.max(1, P.y), z: P.z };
  if (T?.guest) T.s.send('drops', { ...at, items }, 0);
  else for (const [id, n, dmg, ench] of items) dropLoose(id, at.x, at.y, at.z, n, { dmg, keep: true, spread: 2.2, ench: ench || null });
  return items.length;
}

export function updateLoose(dt, k) {
  const P = S.player;
  S.loose = S.loose.filter((l) => {
    l.age += dt;
    const inWater = world.get(l.x, l.y + 0.1, l.z) === B.water;
    if (inWater) {
      // things float up to the top of the water and bob there
      l.vx = l.vz = l.vy = 0;
      if (world.get(l.x, l.y + 0.35, l.z) === B.water) l.y += Math.min(0.3, 2.5 * dt);
    } else if (l.vx || l.vz || l.vy) {
      // flying out: a little arc, stopped by walls, landing on the first solid block
      l.vy -= 20 * dt;
      const nx = l.x + l.vx * dt, nz = l.z + l.vz * dt;
      if (!world.isSolid(nx, l.y + 0.1, l.z)) l.x = nx; else l.vx = 0;
      if (!world.isSolid(l.x, l.y + 0.1, nz)) l.z = nz; else l.vz = 0;
      const ny = l.y + l.vy * dt;
      if (l.vy < 0 && world.isSolid(l.x, ny - 0.02, l.z)) { l.y = Math.floor(ny - 0.02) + 1; l.vx = l.vy = l.vz = 0; }
      else if (l.vy > 0 && world.isSolid(l.x, ny + 0.3, l.z)) l.vy = 0;
      else l.y = ny;
    } else {
      const under = world.get(l.x, l.y - 0.05, l.z);
      if (under >= 0 && under !== B.water && !world.isSolid(l.x, l.y - 0.05, l.z)) l.y -= Math.min(0.5, 6 * dt);     // settle onto the ground
    }
    if (l.y < -10) return false;
    if (l.age > 1200 && !l.keep) return false;
    if (l.age < 0.5) return true;
    l.wait = Math.max(0, (l.wait || 0) - dt);
    const near = (o, r) => !o.dead && Math.abs(o.x - l.x) < r && Math.abs(o.z - l.z) < r && l.y > o.y - 1 && l.y < o.y + 2;
    if (S.phase === 'play' && !l.wait) {
      if (near(P, 1.2)) {
        const left = give(l.item, l.n, l.dmg || 0, l.ench);
        if (left === l.n) { l.wait = 2; return true; }          // bag full
        snd.pickup(k);
        toast(`+${l.n - left} ${slotName({ id: l.item, dmg: l.dmg, ench: l.ench })}`, '#c8f0a0');
        if (left) { l.n = left; l.wait = 2; return true; }
        return false;
      }
      if (near(P, 2.6)) {
        // close by: it slides over to you
        const dx = P.x - l.x, dz = P.z - l.z, d = Math.hypot(dx, dz) || 1, v = Math.min(d, 7 * dt);
        if (!world.isSolid(l.x + dx / d * v, l.y + 0.1, l.z + dz / d * v)) { l.x += dx / d * v; l.z += dz / d * v; }
        if (P.y > l.y + 0.3 && !world.isSolid(l.x, l.y + 0.5, l.z)) l.y += Math.min(P.y - l.y, 4 * dt);
      }
    }
    for (const o of S.others || []) if (near(o, 1.2)) { T.giveTo(o.id, [[l.item, l.n, l.dmg || 0, l.ench || 0]]); return false; }
    return true;
  });
}

// pine: true for a pine, false for an ash, or a sapling's id for the lands' woods (trees.js SAPLING_TREE).
export function growTree(x, y, z, pine) {
  if (typeof pine === 'number') return growWood(x, y, z, pine);
  const h = (pine ? 6 : 4) + Math.floor(Math.random() * 3);
  for (let i = 1; i <= h + 1; i++) if (world.get(x, y + i, z) !== 0 && i < h) return;
  const log = pine ? B.pinelog : B.ashlog, leaf = pine ? B.pineleaves : B.ashleaves;
  const put = (a, b, c) => { if (world.get(a, b, c) === 0) world.set(a, b, c, leaf, 0, { quiet: true }); };
  if (pine) {
    for (let j = 2; j <= h + 1; j++) { const rad = j > h ? 0 : Math.max(0, Math.round((h + 1 - j) * 0.45) - ((j & 1) ? 0 : 1)); for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) if (Math.abs(dx) + Math.abs(dz) <= rad + 0.5) put(x + dx, y + j, z + dz); }
    put(x, y + h + 1, z);
  } else {
    for (let dy = -2; dy <= 1; dy++) { const rad = dy >= 0 ? 1.5 : 2.5; for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) if (Math.hypot(dx, dz) <= rad) put(x + dx, y + h + dy, z + dz); }
  }
  for (let i = 0; i < h; i++) world.set(x, y + i, z, log, 0, { quiet: i > 0 });
}

// A sapling of the lands' woods (birch, Gloamwood, Thornwood, Blossomwood, mangrove) grows into its tree
// as gen.js builds them (trees.js), if there's room: logs only into air, plants or the sapling itself.
function growWood(x, y, z, sapling) {
  const kind = SAPLING_TREE[sapling];
  if (!kind) return;
  for (let i = 1; i <= 5; i++) if (world.get(x, y + i, z) !== 0) return;
  const r = Math.random;
  world.set(x, y, z, 0, 0, { quiet: true });
  TREES[kind]((a, b, c, id, leafy) => {
    const was = world.get(a, b, c);
    if (was < 0 || b >= HEIGHT) return;
    if (was === 0 || (!leafy && (BLOCKS[was].shape === 'cross' || BLOCKS[was].shape === 'none') && was !== B.water)) world.set(a, b, c, id, 0, { quiet: true });
  }, x, y, z, r);
  if (world.get(x, y, z) === 0) world.set(x, y, z, sapling, 0);     // no room after all: the sapling stays
}
