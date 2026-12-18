// Cragmoor: Things that grow and lie about: crops, saplings and bushes (growers), leaves withering, eggs, loose items on the ground.
// Split out of game.js; see games/cragmoor/AGENTS.md for the map.

import { BLOCKS, ITEMS, B, I, dropsOf } from './defs.js';
import { spawnMob } from './mobs.js';
import { removeItem } from './inventory.js';
import { EYE, S, world, R, T, give, toast, lookDir } from './state.js';
import { snd } from './sounds.js';

// Saplings become trees; picked bushes grow berries back.
export function tickGrowers(dt) {
  for (const key of Object.keys(S.growers)) {
    S.growers[key] -= dt;
    if (S.growers[key] > 0) continue;
    const [x, y, z] = key.split(',').map(Number);
    const id = world.get(x, y, z);
    // not loaded: it waits, or with Grow while away on, keeps its overdue time to catch up
    if (id < 0) { if (!S.opts.growAway) S.growers[key] = 5; continue; }
    const over = Math.max(-86400, S.growers[key]);
    delete S.growers[key];
    if (id === B.ashleaves || id === B.pineleaves) {
      if (nearLog(x, y, z)) continue;
      world.set(x, y, z, 0, 0);
      for (const [gid, n] of dropsOf(id)) dropLoose(gid, x + 0.5, y + 0.2, z + 0.5, n);
      continue;
    }
    if (BLOCKS[id].crop?.next != null) {
      world.set(x, y, z, BLOCKS[id].crop.next, 0);
      plantGrower(x, y, z);
      if (S.opts.growAway && S.growers[key] != null) S.growers[key] += over;   // several stages at once
      continue;
    }
    if (id === B.bush) world.set(x, y, z, B.berrybush, 0);
    else if (id === B.ashsapling || id === B.pinesapling) growTree(x, y, z, id === B.pinesapling);
  }
}

// A crop's next stage comes in about a minute, twice as fast with water close to its soil.
export function cropTime(world, x, y, z) {
  let wet = false;
  for (let dz = -4; dz <= 4 && !wet; dz++) for (let dx = -4; dx <= 4; dx++) if (world.get(x + dx, y - 1, z + dz) === B.water) { wet = true; break; }
  return (45 + Math.random() * 45) * (wet ? 0.5 : 1);
}
export function plantGrower(x, y, z) {
  const key = `${x},${y},${z}`;
  const id = world.get(x, y, z);
  if (id > 0 && BLOCKS[id].crop?.next != null) S.growers[key] = cropTime(world, x, y, z);
  else delete S.growers[key];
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

// Things lying on the ground (eggs): they settle, and anyone who walks by picks them up.
export function dropLoose(item, x, y, z, n = 1) {
  if (S.loose.length >= 200) S.loose.shift();
  S.loose.push({ id: Math.random(), item, n, x, y: y + 0.2, z, age: 0 });
}
export function updateLoose(dt, k) {
  const P = S.player;
  S.loose = S.loose.filter((l) => {
    l.age += dt;
    if (!world.isSolid(l.x, l.y - 0.05, l.z) && world.get(l.x, l.y - 0.05, l.z) >= 0) l.y -= Math.min(0.5, 6 * dt);
    if (l.age > 1200) return false;
    if (l.age < 0.5) return true;
    const near = (o) => !o.dead && Math.abs(o.x - l.x) < 1.4 && Math.abs(o.z - l.z) < 1.4 && l.y > o.y - 1 && l.y < o.y + 2;
    if (S.phase === 'play' && near(P)) {
      if (give(l.item, l.n)) return true;
      snd.pickup(k);
      toast(`+${l.n} ${ITEMS[l.item].name}`, '#c8f0a0');
      return false;
    }
    for (const o of S.others || []) if (near(o)) { T.giveTo(o.id, [[l.item, l.n]]); return false; }
    return true;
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
