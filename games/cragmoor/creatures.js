// Cragmoor: The player and creatures: feeding and taming, riding horses and boats, the hooks creatures call (hurting players, laying, births, deaths), spit.
// Split out of game.js; see games/cragmoor/AGENTS.md for the map.

import { applyPet } from './pets.js';
import { slam, bossDied } from './vault.js';
import { soldierStep, soldierDown, provoke } from './siege.js';
import { fight, struck, bossDown } from './dungeons/boss.js';
import { BLOCKS, ITEMS, B, I, SOLID, WOOL0 } from './defs.js';
import { useOnSheep } from './wool.js';
import { MOBS, spawnMob, feed, wants, isMonster } from './mobs.js';
import { removeItem } from './inventory.js';
import { EYE, REACH, S, world, R, T, kk, give, toast, lookDir, heldSlot } from './state.js';
import { snd } from './sounds.js';
import { harmPlayer } from './player.js';
import { dropLoose, trample } from './farm.js';
import { WX } from './weather/hooks.js';

// Feed the creature you're looking at what it eats.
export function feedAnimal(m, slot, k) {
  const t = MOBS[m.type], name = t.name.toLowerCase();
  if (t.woolly && useOnSheep(m, slot, k)) return true;      // shears and dyes
  if (slot.id === I.saddle && t.rideable && !t.boat) {
    if (!m.tame) { toast(`This ${name} doesn’t trust you yet: feed it ${foodList(t.tames)}`); return true; }
    if (m.saddled) return false;
    m.saddled = true;
    if (T.guest) T.s.send('saddle', { id: m.id }, 0);
    if (!S.creative) removeItem(S.player.inv, slot.id, 1);
    toast('Saddled: X to ride', '#c8f0a0');
    k.sound.play('select');
    return true;
  }
  const res = T.guest ? (wants(m, slot.id) ? 'sent' : null) : feed(m, slot.id);
  if (!res) return false;
  if (res === 'full') { toast(`This ${name} isn’t hungry yet`); return true; }
  if (T.guest) T.s.send('feed', { id: m.id, item: slot.id }, 0);
  if (!S.creative) removeItem(S.player.inv, slot.id, 1);
  if (res === 'more') R?.burst(m.x, m.y + m.h + 0.2, m.z, BLOCKS[B.gravel].side, 5, 1);   // not yet
  else hearts(m);
  if (res === 'tamed') {
    hearts(m); hearts(m);
    applyPet(m, 'claim');                                  // yours now (pets.js)
    toast(`The ${name} likes you!${t.pet ? ' It will follow you and look after you.' : t.rideable ? ' Put a saddle on it to ride.' : ''}`, '#ffb0c8');
  }
  snd.eat(k);
  return true;
}
// Little hearts floating up from its head (render.js); an animal in love keeps giving off a few.
export function hearts(m, n = 4) { R?.hearts(m.x, m.y + m.h + 0.1, m.z, n); }
export const foodList = (ids) => ids.map((id) => ITEMS[id].name.toLowerCase()).join(' or ');

// ---- riding: a tame, saddled horse, or a boat
export function mount(m) {
  const P = S.player, t = MOBS[m.type];
  if (T.guest) { toast('Only the host can ride for now'); return true; }
  if (m.rider) return false;
  P.riding = m; m.rider = P; P.flying = false;
  m.ride = { x: 0, z: 0, jump: false, yaw: m.yaw };
  toast(t.cart ? 'Stick forward rolls the way you look · X gets out' : t.boat ? 'Stick rows · X gets out' : 'Stick rides · A jumps · X gets off');
  return true;
}
export function dismount() {
  const P = S.player, m = P.riding;
  if (!m) return;
  P.riding = null; m.rider = null; m.ride = null;
  // step off to the side if there's room, else climb off on top
  const sx = Math.cos(P.yaw) * 1.1, sz = -Math.sin(P.yaw) * 1.1;
  const y = Math.floor(m.y + 0.2);
  if (!world.isSolid(m.x + sx, y, m.z + sz) && !world.isSolid(m.x + sx, y + 1, m.z + sz)) { P.x = m.x + sx; P.z = m.z + sz; P.y = y; }
  else P.y = m.y + m.h + 0.05;
  P.vx = P.vy = P.vz = 0; P.fallPeak = null;
}
export function rideTick(dt, k) {
  const P = S.player, m = P.riding, inp = k.input;
  if (m.hp <= 0 || !S.mobs.includes(m)) { dismount(); return; }
  const d = inp.dir();
  const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
  let wx = fx * -d.y + rx * d.x, wz = fz * -d.y + rz * d.x;
  const wl = Math.hypot(wx, wz);
  if (wl > 1) { wx /= wl; wz /= wl; }
  m.ride = { x: wx, z: wz, jump: inp.pressed('a') || (inp.held('a') && m.onGround), yaw: wl > 0.15 ? Math.atan2(wx, wz) : m.yaw, fwd: -d.y, look: P.yaw };
  const seat = MOBS[m.type].cart ? 0.35 : MOBS[m.type].boat ? 0.15 : 1.05;
  if (MOBS[m.type].cart) { S.stats.railed = (S.stats.railed || 0) + (m.v || 0) * dt; if (S.stats.railed > 100) kk?.achieve?.('railway'); if ((m.v || 0) > 1 && Math.random() < dt * m.v * 1.5) snd.rails(k, m.v); }
  P.x = m.x; P.z = m.z; P.y = m.y + seat;
  P.vx = m.vx; P.vz = m.vz; P.vy = 0;
  P.onGround = true; P.inWater = false; P.fallPeak = null; P.sprinting = false;
  P.bob += Math.hypot(m.vx, m.vz) * dt * (MOBS[m.type].vehicle ? 0.5 : 1.6);
}

// Put a boat down: on the water you're looking at, or on the ground.
export function placeBoat(k) {
  const P = S.player, cart = ITEMS[heldSlot()?.id]?.vehicle === 'cart';
  const [dx, dy, dz] = lookDir(P);
  for (let t = 0.5; t < REACH; t += 0.2) {
    const x = P.x + dx * t, y = P.y + EYE + dy * t, z = P.z + dz * t;
    const id = world.get(x, y, z);
    if (id < 0) return false;
    if (cart) {
      // a minecart goes on a rail
      if (id !== B.rail && !SOLID[id]) continue;
      if (id !== B.rail) { toast('Put a minecart on a rail'); return true; }
      const at = { x: Math.floor(x) + 0.5, y: Math.floor(y), z: Math.floor(z) + 0.5, yaw: P.yaw + Math.PI, type: 'cart' };
      if (T.guest) T.s.send('boat', at, 0);
      else { const c = spawnMob('cart', at.x, at.y, at.z, { kept: true }); c.yaw = at.yaw; S.mobs.push(c); }
      if (!S.creative) removeItem(P.inv, I.minecart, 1);
      snd.place(k);
      return true;
    }
    if (id !== B.water && !SOLID[id]) continue;
    let fy = Math.floor(y);
    if (id === B.water) { while (world.get(x, fy + 1, z) === B.water) fy++; fy += 0.6; }
    else { fy += 1; if (world.isSolid(x, fy, z)) return false; }
    const at = { x: Math.floor(x) + 0.5, y: fy, z: Math.floor(z) + 0.5, yaw: P.yaw + Math.PI };
    if (T.guest) T.s.send('boat', at, 0);
    else { const b = spawnMob('boat', at.x, at.y, at.z, { kept: true }); b.yaw = at.yaw; S.mobs.push(b); }
    if (!S.creative) removeItem(P.inv, I.boat, 1);
    snd.place(k);
    return true;
  }
  return false;
}

export function mobHooks(k) {
  return {
    hurtPlayer: (dmg, m, who) => harmPlayer(who, dmg, m, k),       // each player's mode counts (player.js)
    soldier: (m, t, dt, hooks) => soldierStep(m, t, dt, hooks),     // the siege's fighters (siege.js)
    fight: (m, t, dt, hooks) => fight(m, t, dt, hooks),            // a dungeon's boss (dungeons/boss.js)
    struck: (m, from, dmg) => struck(m, from, dmg),
    yielded: (m) => soldierDown(m),
    provoked: (p) => provoke(p),
    spit: (m, P) => {
      const ex = P.x - m.x, ey = P.y + 1.3 - (m.y + 0.5), ez = P.z - m.z, d = Math.hypot(ex, ey, ez) || 1;
      S.spits.push({ id: Math.random(), monster: isMonster(m), x: m.x, y: m.y + 0.5, z: m.z, vx: ex / d * 11, vy: ey / d * 11 + 0.6, vz: ez / d * 11, life: 3 });
      snd.mob(k, 'spit', m);
    },
    sound: (name, m) => snd.mob(k, name, m),
    lay: (m) => dropLoose(I.egg, m.x, m.y, m.z),
    born: (type, x, y, z) => {
      const baby = spawnMob(type, x, y, z, { baby: true, kept: true });
      S.mobs.push(baby);
      hearts(baby);
      if (Math.hypot(x - S.player.x, z - S.player.z) < 16) toast(`A baby ${MOBS[type].name.toLowerCase()}!`, '#ffe28a');
    },
    slam: (m) => slam(m, k),
    shelter: (m) => WX.shelterGoal(m),                                   // the weather (weather/life.js)
    keepIn: () => WX.stormKeepsIn(),
    landed: (m) => trample(Math.floor(m.x), Math.floor(m.y - 0.05), Math.floor(m.z)),
    died: (m) => {
      bossDied(m);
      bossDown(m);
      soldierDown(m);
      if (m.type === 'villager') (S.villageGone ||= {})[`${m.village}#${m.house}`] = S.day || 0;   // someone new moves in tomorrow
      const t0 = MOBS[m.type];
      const t = t0.woolly && !m.shorn ? { ...t0, drops: [...t0.drops, [WOOL0 + (m.color || 0), 1, 1]] } : t0;   // a woolly sheep gives its wool
      if (m.lastHit != null && T.host) {
        // a guest's kill: theirs to pick up
        const items = [];
        for (const [id, lo, hi] of t.drops) { const n = lo + Math.floor(Math.random() * (hi - lo + 1)); if (n > 0) items.push([id, n]); }
        T.giveTo(m.lastHit, items);
        R?.burst(m.x, m.y + m.h / 2, m.z, BLOCKS[B.dirt].side, 12);
        return;
      }
      if (m.rider) dismount();
      if (Math.hypot(m.x - S.player.x, m.z - S.player.z) > 24) return;
      if (!t.boat) S.stats.kills++;
      for (const [id, lo, hi] of t.drops) {
        const n = lo + Math.floor(Math.random() * (hi - lo + 1));
        if (n > 0) dropLoose(id, m.x, m.y + 0.3, m.z, n, { pop: true });
      }
      R?.burst(m.x, m.y + m.h / 2, m.z, BLOCKS[B.dirt].side, 12);
    },
  };
}

export function updateSpits(dt, k) {
  const P = S.player;
  S.spits = S.spits.filter((s) => {
    s.life -= dt;
    s.vy -= (s.grav ?? 4) * dt;                 // (a dungeon's darts and a boss's shots: their own fall and sting, dungeons/)
    s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
    if (Math.abs(s.x - P.x) < 0.5 && s.y > P.y && s.y < P.y + 1.9 && Math.abs(s.z - P.z) < 0.5 && harmPlayer(P, s.dmg ?? 3, s, k)) return false;
    for (const o of S.others || []) if (Math.abs(s.x - o.x) < 0.5 && s.y > o.y && s.y < o.y + 1.9 && Math.abs(s.z - o.z) < 0.5 && harmPlayer(o, s.dmg ?? 3, s, k)) return false;
    if (world.isSolid(s.x, s.y, s.z)) { R?.burst(s.x, s.y, s.z, BLOCKS[B.glowgel].side, 6); return false; }
    return s.life > 0;
  });
}
