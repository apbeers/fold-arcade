// Cragmoor: decorating, in play. Placing furniture facing you, sitting on chairs, sofas, stools and
// benches, changing a frame's painting, and putting things on show in item frames, display stands and
// pedestals. The pieces themselves (models, blocks, meta) are in furniture.js; their art in decorart.js.
//
// What's on show is kept like a chest's contents: S.chests["x,y,z"] = [slot] (saved, merged and shared
// with the world). A guest asks the host ('display': { k, put } or { k, take }); the host applies it,
// tells everyone ('chest') and hands the guest back what they took ('displayback').

import { B, DIRS, ITEMS, slotName, modelOf } from './defs.js';
import { decorKind, isDecor, PAINTINGS, CASE_BLOCK, showsThings } from './furniture.js';
import { S, world, T, kk, EYE, toast, give, heldSlot } from './state.js';
import { takeOne } from './inventory.js';
import { markChest } from './worlds.js';
import { snd } from './sounds.js';

const KEY = /^-?\d+,-?\d+,-?\d+$/;

// Where a furniture item goes: { id, meta } for placing at the cell beside face t.face, or null.
// Wall pieces go on the side of a block; the rest face the one who places them.
export function decorPlacement(it, t, yaw) {
  const k = it.decor;
  let facing;
  if (k.wall) {
    if (t.face[1] !== 0) return null;
    facing = DIRS.findIndex(([dx, dz]) => dx === t.face[0] && dz === t.face[2]);
  } else {
    const yawDir = ((Math.round(-yaw / (Math.PI / 2)) % 4) + 4) % 4;    // 0 = looking north (-z)
    facing = (yawDir + 2) % 4;
  }
  // a new painting shows a picture of its own; using it changes it
  const kind = k.block === 'painting' ? Math.floor(Math.random() * PAINTINGS.length) : k.index;
  return { id: k.blockId, meta: (kind << 2) | facing };
}

// Placed one: count it (Homemaker).
export function placedDecor() {
  S.stats.decor = (S.stats.decor || 0) + 1;
  if (S.stats.decor >= 10) kk?.achieve?.('homemaker');
}

// Using a piece: sit, change the picture, show or take something. false: nothing to do with it.
export function useDecor(x, y, z, id, k) {
  const meta = world.getMeta(x, y, z), kind = decorKind(id, meta);
  if (!kind) return false;
  if (id === B.painting) {
    const pic = ((meta >> 2) + 1) % PAINTINGS.length;
    world.set(x, y, z, id, (pic << 2) | (meta & 3));
    toast(`“${PAINTINGS[pic]}”`, '#ffe6b0');
    k?.sound.noise?.({ dur: 0.06, vol: 0.05 });
    return true;
  }
  if (id === B.display) return useDisplay(x, y, z, k);
  if (kind.seat) return sit(x, y, z, kind);
  return false;
}

// ---------------------------------------------------------------- sitting
function sit(x, y, z, kind) {
  const P = S.player;
  if (P.riding || P.flying) return false;
  const [dx, dz] = DIRS[world.getMeta(x, y, z) & 3];
  P.seat = { x, y, z, h: kind.seat };
  P.yaw = Math.atan2(-dx, -dz);
  P.mine = null;
  holdSeat();
  toast(`On the ${kind.name.toLowerCase()} · move or jump to stand up`);
  return true;
}
// Keep a seated player in their seat (eyes a little lower); stands them up if the seat has gone.
export function holdSeat() {
  const P = S.player, s = P.seat;
  if (!s) return false;
  const id = world.get(s.x, s.y, s.z);
  if (!isDecor(id) || !decorKind(id, world.getMeta(s.x, s.y, s.z))?.seat) { P.seat = null; return false; }
  P.x = s.x + 0.5; P.z = s.z + 0.5; P.y = s.y + s.h + 0.62 - EYE;
  P.vx = P.vy = P.vz = 0;
  P.onGround = true; P.inWater = false; P.climbing = false; P.fallPeak = null; P.sprinting = false;
  return true;
}
// Seated: the stick or A stands you up, in front of the seat if there's room. true while still sitting.
export function seatTick(k) {
  const P = S.player;
  if (!P.seat) return false;
  const d = k.input.dir();
  if (Math.hypot(d.x, d.y) > 0.4 || k.input.pressed('a') || P.hurtT > 0.3) { standUp(); return false; }
  return holdSeat();
}
export function standUp() {
  const P = S.player, s = P.seat;
  if (!s) return;
  P.seat = null;
  const [dx, dz] = DIRS[world.getMeta(s.x, s.y, s.z) & 3];
  const fx = s.x + dx, fz = s.z + dz;
  if (!world.isSolid(fx, s.y, fz) && !world.isSolid(fx, s.y + 1, fz)) { P.x = fx + 0.5; P.z = fz + 0.5; P.y = s.y; }
  else P.y = s.y + 1;
  P.vx = P.vy = P.vz = 0; P.fallPeak = null;
}

// ---------------------------------------------------------------- things on show
export const shownAt = (key) => S.chests[key]?.[0] || null;

function useDisplay(x, y, z, k) {
  const key = `${x},${y},${z}`, shown = shownAt(key), slot = heldSlot(), P = S.player;
  if (!shown && !slot) { toast('Hold something and use this to put it on show'); return true; }
  if (T?.guest) {
    if (shown) T.s.send('display', { k: key, take: 1 }, 0);
    else {
      const one = takeOne(P.inv, P.hand);
      S.chests[key] = [one];           // shown straight away; the host's answer settles it
      T.s.send('display', { k: key, put: one }, 0);
    }
    if (k) snd.place(k);
    return true;
  }
  if (shown) { give(shown.id, shown.n, shown.dmg || 0, shown.ench); setDisplay(key, null); }
  else {
    const one = takeOne(P.inv, P.hand);
    setDisplay(key, one);
    toast(`${slotName(one)} on show`);
    kk?.achieve?.('curator');
  }
  if (k) snd.place(k);
  return true;
}

// The host (or a player alone): change what's on show, and tell everyone.
export function setDisplay(key, slot) {
  if (slot) S.chests[key] = [slot]; else delete S.chests[key];
  markChest(key);
  if (T?.host) T.s?.send('chest', { k: key, slots: [slot || null] });
}

// The host: a guest's 'display' message. Returns what goes back to them ([[id, n, dmg], ...]).
export function guestDisplay(d) {
  if (!d || typeof d.k !== 'string' || !KEY.test(d.k)) return [];
  const cur = shownAt(d.k);
  if (d.take) {
    if (!cur || world.get(...d.k.split(',').map(Number)) === CASE_BLOCK) return [];   // a museum keeps what it's given
    setDisplay(d.k, null);
    return [[cur.id, cur.n || 1, cur.dmg || 0, cur.ench || 0]];
  }
  const p = d.put;
  if (!p || !ITEMS[p.id]) return [];
  const one = { id: p.id, n: 1, dmg: +p.dmg || 0 };
  if (typeof p.ench === 'string') one.ench = p.ench;
  if (cur) return [[one.id, 1, one.dmg, one.ench || 0]];          // someone was quicker: it goes back
  setDisplay(d.k, one);
  return [];
}

// What render.js draws on the displays near you: little models of the things on show. Refreshed a few
// times a second (S.chests can hold many chests), turned every frame.
let cache = [], cacheT = 0;
export function displayBits(dt, time) {
  if ((cacheT -= dt) <= 0) {
    cacheT = 0.3;
    cache = [];
    const P = S.player;
    for (const key in S.chests) {
      const sl = S.chests[key];
      if (!Array.isArray(sl) || sl.length !== 1 || !sl[0] || !ITEMS[sl[0].id]) continue;
      const [x, y, z] = key.split(',').map(Number);
      if (Math.abs(x - P.x) > 48 || Math.abs(z - P.z) > 48 || !showsThings(world.get(x, y, z))) continue;
      const id = world.get(x, y, z), meta = world.getMeta(x, y, z), kind = decorKind(id, meta), sh = kind?.shows;
      if (!sh) continue;
      const f = meta & 3, [dx, dz] = DIRS[f];
      // the canonical spot (front to the south), turned the way it faces
      let px = sh.x / 16, pz = sh.z / 16;
      for (let s = 0; s < ((f - 2) % 4 + 4) % 4; s++) [px, pz] = [1 - pz, px];
      const flat = !!sh.flat;
      cache.push({ key, item: modelOf(sl[0].id, sl[0].dmg), x: x + px, y: y + sh.y / 16 + (flat ? 0 : 0.2), z: z + pz, flat, face: Math.atan2(dx, dz) });
    }
  }
  return cache.map((c, i) => ({ id: `d${c.key}:${c.item}`, item: c.item, x: c.x, y: c.y + (c.flat ? 0 : Math.sin(time * 1.5 + i) * 0.03), z: c.z,
    spin: c.flat ? c.face : time * 0.8 + i, fixed: true, scale: c.flat ? 0.85 : 1 }));
}
export function clearDisplayCache() { cacheT = 0; }
