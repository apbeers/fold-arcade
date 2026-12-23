// Cragmoor: Things that grow and lie about: crops, saplings and bushes (growers), leaves withering, eggs, loose items on the ground;
// tilled soil getting wet or drying out, trampling, and grass spreading back over bare dirt.
// Split out of game.js; see games/cragmoor/AGENTS.md for the map.

import { BLOCKS, ITEMS, B, I, dropsOf, OPAQUE } from './defs.js';
import { current } from './physics.js';
import { spawnMob } from './mobs.js';
import { removeItem } from './inventory.js';
import { EYE, S, world, R, T, kk, give, toast, lookDir } from './state.js';
import { snd } from './sounds.js';

// Saplings become trees; picked bushes grow berries back.
export function tickGrowers(dt) {
  for (const key of Object.keys(S.growers)) {
    S.growers[key] -= dt;
    if (S.growers[key] > 0) continue;
    const [x, y, z] = key.split(',').map(Number);
    const id = world.get(x, y, z);
    if (id < 0) { S.growers[key] = 5; continue; }       // not loaded: it waits
    delete S.growers[key];
    if (id === B.ashleaves || id === B.pineleaves) {
      if (nearLog(x, y, z)) continue;
      world.set(x, y, z, 0, 0);
      for (const [gid, n] of dropsOf(id)) dropLoose(gid, x + 0.5, y + 0.2, z + 0.5, n);
      continue;
    }
    if (id === B.farmland) {
      // bare soil left dry goes back to dirt
      const up = world.get(x, y + 1, z);
      if (!soilWet(x, y, z) && (up === 0 || (up > 0 && BLOCKS[up].shape === 'none'))) world.set(x, y, z, B.dirt, 0);
      else moisten(x, y, z);
      continue;
    }
    if (BLOCKS[id].crop?.next != null) {
      // crops only grow on watered soil
      if (!soilWet(x, y - 1, z)) { moisten(x, y - 1, z); S.growers[key] = 15 + Math.random() * 15; continue; }
      if (!(world.getMeta(x, y - 1, z) & 1)) moisten(x, y - 1, z);
      world.set(x, y, z, BLOCKS[id].crop.next, 0);
      plantGrower(x, y, z);
      continue;
    }
    if (id === B.bush) world.set(x, y, z, B.berrybush, 0);
    else if (id === B.ashsapling || id === B.pinesapling) growTree(x, y, z, id === B.pinesapling);
  }
}

// A crop's next stage comes in about 30-70 seconds, while its soil is watered.
export function cropTime() { return 30 + Math.random() * 40; }

// Tilled soil is wet with water within 4 blocks across, at its own level or one below.
export function soilWet(x, y, z) {
  for (let dy = -1; dy <= 0; dy++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) if (world.get(x + dx, y + dy, z + dz) === B.water) return true;
  return false;
}
// Show tilled soil wet (dark) or dry (light): meta bit 1. Dry and bare, it starts drying back to dirt.
export function moisten(x, y, z) {
  if (world.get(x, y, z) !== B.farmland) return;
  const wet = soilWet(x, y, z), m = world.getMeta(x, y, z);
  if (!!(m & 1) !== wet) world.set(x, y, z, B.farmland, wet ? m | 1 : m & ~1, { quiet: true });
  const key = `${x},${y},${z}`;
  if (!wet && world.get(x, y + 1, z) === 0) { if (S.growers[key] == null) S.growers[key] = 240 + Math.random() * 240; }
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
  const p = 1 - Math.exp(-step / GRASS_TIME);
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
  if (id > 0 && BLOCKS[id].crop?.next != null) S.growers[key] = cropTime();
  else delete S.growers[key];
  if (id > 0 && BLOCKS[id].crop) delete S.growers[`${x},${y - 1},${z}`];    // planted soil doesn't dry back to dirt
  else moisten(x, y - 1, z);                                                 // picked: bare soil again
}

// A log is gone: leaves with no log left within 4 blocks wither soon after, dropping
// what leaves drop (now and then a sapling or a crabapple) onto the ground.
export function logGone(x, y, z) {
  for (let dy = -4; dy <= 4; dy++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
    const id = world.get(x + dx, y + dy, z + dz);
    if (id !== B.ashleaves && id !== B.pineleaves) continue;
    const key = `${x + dx},${y + dy},${z + dz}`;
    if (S.growers[key] == null && !nearLog(x + dx, y + dy, z + dz)) S.growers[key] = 1.5 + Math.random() * 10;
  }
}
export function nearLog(x, y, z) {
  for (let dy = -4; dy <= 4; dy++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
    const id = world.get(x + dx, y + dy, z + dz);
    if (id === B.ashlog || id === B.pinelog || id < 0) return true;      // not loaded: leave it be
  }
  return false;
}

// Throw an egg: now and then one hatches where it breaks.
export function throwEgg(k) {
  const P = S.player;
  const [dx, dy, dz] = lookDir(P);
  const e = { id: Math.random(), x: P.x + dx * 0.4, y: P.y + EYE - 0.1, z: P.z + dz * 0.4, vx: dx * 14, vy: dy * 14 + 1.5, vz: dz * 14, life: 4 };
  if (T.guest) T.s.send('throw', e, 0);
  else S.eggs.push(e);
  if (!S.creative) removeItem(P.inv, I.egg, 1);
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
    R?.burst(e.x, e.y, e.z, ITEMS[I.egg].icon, 6, 2);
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
export function dropLoose(item, x, y, z, n = 1, { dmg = 0, keep = false, pop = false, spread = 0 } = {}) {
  if (S.loose.length >= LOOSE_MAX) { const i = S.loose.findIndex((l) => !l.keep); S.loose.splice(i < 0 ? 0 : i, 1); }
  const a = Math.random() * Math.PI * 2, sp = pop ? 1 + spread : spread;
  const l = { id: Math.random(), item, n, x, y: y + 0.2, z, age: 0, dmg, keep };
  if (sp) { l.vx = Math.sin(a) * sp * (0.5 + Math.random() * 0.5); l.vz = Math.cos(a) * sp * (0.5 + Math.random() * 0.5); l.vy = 3 + Math.random() * 1.5; }
  S.loose.push(l);
  return l;
}

// Into your bag; what doesn't fit lands at your feet, for when there's room. Returns how many fitted.
export function stow(id, n = 1, dmg = 0, { keep = false } = {}) {
  const left = give(id, n, dmg), P = S.player;
  if (left && T?.guest) T.s.send('drops', { x: P.x, y: P.y, z: P.z, items: [[id, left, dmg, Math.random()]], back: 1, keep: keep ? 1 : 0 }, 0, { resend: true });
  else if (left) dropLoose(id, P.x, P.y, P.z, left, { dmg, keep }).wait = 2;
  return n - left;
}

// Dying in Survival: your bag and armor scatter where you fell.
export function dropEverything() {
  const P = S.player, items = [];
  P.inv.forEach((s, i) => { if (s) items.push([s.id, s.n, s.dmg || 0, Math.random()]); P.inv[i] = null; });
  P.armor.forEach((s, i) => { if (s) items.push([s.id, s.n, s.dmg || 0, Math.random()]); P.armor[i] = null; });
  if (!items.length) return 0;
  const at = { x: P.x, y: Math.max(1, P.y), z: P.z };
  if (T?.guest) T.s.send('drops', { ...at, items }, 0, { resend: true });
  else for (const [id, n, dmg] of items) dropLoose(id, at.x, at.y, at.z, n, { dmg, keep: true, spread: 2.2 });
  return items.length;
}

// Thrown out of your hands (Q, the bag's Drop, dragged out of its window): it lands ahead of you, for whoever walks over
// it. `by`: who threw it ('me', or a guest's id): not straight back into their bag.
const TOSS = 3.6, OWN_AFTER = 4, OWN_AWAY = 3;      // how hard; the thrower can have it again after this long there, or once this far off
export function toss(slot) {
  const P = S.player, fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), v = [fx * TOSS, 3, fz * TOSS];
  // (from beside you, not from inside the wall you may be facing)
  const at = { x: P.x, y: P.y + 1.2, z: P.z };
  if (!world.isSolid(P.x + fx * 0.6, at.y, P.z + fz * 0.6)) { at.x += fx * 0.6; at.z += fz * 0.6; }
  if (T?.guest) T.s.send('drops', { ...at, items: [[slot.id, slot.n, slot.dmg || 0, Math.random()]], back: 1, v }, 0, { resend: true });
  else tossLoose(dropLoose(slot.id, at.x, at.y, at.z, slot.n, { dmg: slot.dmg || 0 }), v, 'me');
}
export function tossLoose(l, [vx, vy, vz], by) { Object.assign(l, { vx, vy, vz, by, mine: by === 'me', wait: 0 }); }

export function updateLoose(dt, k) {
  const P = S.player;
  S.loose = S.loose.filter((l) => {
    l.age += dt;
    const inWater = world.get(l.x, l.y + 0.1, l.z) === B.water;
    if (inWater) {
      // things float up to the top of the water and bob there; running water carries them along, and down where it falls
      l.vx = l.vz = l.vy = 0;
      const run = current(world, l.x, l.y + 0.1, l.z), nx = l.x + run.x * dt, nz = l.z + run.z * dt;
      if (!world.isSolid(nx, l.y + 0.1, l.z)) l.x = nx;
      if (!world.isSolid(l.x, l.y + 0.1, nz)) l.z = nz;
      if (run.falls) {
        const floor = Math.floor(l.y + 0.1), on = current(world, l.x, floor - 0.5, l.z).falls;
        l.y = on ? l.y - 3 * dt : Math.max(floor, l.y - 3 * dt);
      } else if (world.get(l.x, l.y + 0.35, l.z) === B.water) l.y += Math.min(0.3, 2.5 * dt);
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
    if (l.wait) return true;
    // whoever threw it: not until they've been away from it, or a while has passed and they walk over it
    if (l.by) { const o = l.by === 'me' ? P : (S.others || []).find((q) => q.id === l.by); if (!o || Math.hypot(o.x - l.x, o.z - l.z) > OWN_AWAY) l.by = null; }
    const barred = l.by && l.age < OWN_AFTER;
    if (S.phase === 'play' && !(l.by === 'me' && barred)) {
      if (near(P, 1.2)) {
        const left = give(l.item, l.n, l.dmg || 0);
        if (left < l.n) {
          snd.pickup(k);
          toast(`+${l.n - left} ${ITEMS[l.item].name}`, '#c8f0a0');
          if (!left) return false;
          l.n = left;
        }
        l.wait = 2;                                             // bag full: someone else may have room
      } else if (near(P, 2.6) && l.by !== 'me') {
        // close by: it slides over to you
        const dx = P.x - l.x, dz = P.z - l.z, d = Math.hypot(dx, dz) || 1, v = Math.min(d, 7 * dt);
        if (!world.isSolid(l.x + dx / d * v, l.y + 0.1, l.z + dz / d * v)) { l.x += dx / d * v; l.z += dz / d * v; }
        if (P.y > l.y + 0.3 && !world.isSolid(l.x, l.y + 0.5, l.z)) l.y += Math.min(P.y - l.y, 4 * dt);
      }
    }
    const by = (S.others || []).filter((o) => near(o, 1.2) && !(barred && o.id === l.by));    // (any of them: the nearest may have a full bag)
    if (!by.length) return true;
    T.giveTo(by[Math.floor(Math.random() * by.length)].id, [[l.item, l.n, l.dmg || 0, l.keep ? 1 : 0]]);
    return false;
  });
}

export function growTree(x, y, z, pine) {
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
