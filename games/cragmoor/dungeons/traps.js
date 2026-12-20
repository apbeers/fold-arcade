// Dungeons: the traps (host). A trapped room (gen/dungeons.js trapRoom) has pressure plates across its middle:
// stepping on one looses darts from the slits in the side walls (again after a moment, for as long as someone
// stands there), or brings the cracked ceiling down: sand or gravel falls on whoever is under it, once
// (S.dungeons.t remembers). Darts and stones hurt through harmPlayer, gently for Peaceful players.

import { B, BLOCKS } from '../defs.js';
import { S, world, R, toast, kk } from '../state.js';
import { harmPlayer } from '../player.js';
import { DG, near, players, settings } from './store.js';

const cool = new Map();          // 'key#i' -> seconds before it fires again
let scanT = 0, list = [];

const onPlate = ([x, y, z]) => world.get(x, y, z) === B.plate && !!(world.getMeta(x, y, z) & 8);

export function tickTraps(dt, k = kk) {
  for (const [key, t] of cool) { if (t - dt <= 0) cool.delete(key); else cool.set(key, t - dt); }
  if ((scanT -= dt) <= 0) {
    scanT = 1;
    const seen = new Map();
    for (const p of players()) for (const s of near(p.x, p.z, 140)) seen.set(s.key, s);
    list = [...seen.values()];
  }
  for (const s of list) s.traps.forEach((t, i) => {
    const key = `${s.key}#${i}`;
    if (cool.has(key) || !t.plates.some(onPlate)) return;
    if (t.kind === 'arrows') { cool.set(key, 1.6); darts(s, t, k); }
    else if (!DG().t[key]) { DG().t[key] = 1; fall(s, t, k); }
  });
}

// Darts from both slits, straight across the room at chest height
export function darts(s, t, k = kk) {
  const sting = Math.max(1, Math.round(3 * settings().dmg));
  for (const [x, y, z, dx, dz] of t.from) {
    const sx = x + 0.5 + dx * 0.7, sz = z + 0.5 + dz * 0.7;
    S.spits.push({ id: Math.random(), monster: false, dart: true, x: sx, y: y + 0.4, z: sz, vx: dx * 16, vy: 0, vz: dz * 16, grav: 0.5, dmg: sting, life: 1.2 });
  }
  k?.sound?.tone({ freq: 1400, to: 500, dur: 0.12, type: 'square', vol: 0.05 });
  k?.sound?.noise({ dur: 0.08, vol: 0.05, filter: 2400 });
}

// The ceiling comes down: the fall blocks set where the cracks are (they fall by themselves: world.js), and a
// blow for whoever stands under them
export function fall(s, t, k = kk) {
  for (const [x, y, z] of t.drops) {
    if (world.get(x, y, z) !== 0) continue;
    world.set(x, y, z, t.id);
    R?.burst(x + 0.5, y, z + 0.5, BLOCKS[t.id]?.side ?? BLOCKS[B.gravel].side, 6);
  }
  const hit = Math.max(1, Math.round(4 * settings().dmg));
  for (const p of players()) if (t.drops.some(([x, y, z]) => Math.floor(p.x) === x && Math.floor(p.z) === z && p.y < y && p.y > y - 6)) harmPlayer(p, hit, { trap: true, x: p.x, y: p.y + 2, z: p.z }, k);
  k?.sound?.noise({ dur: 0.9, vol: 0.16, filter: 500 });
  k?.sound?.tone({ freq: 90, to: 40, dur: 0.7, type: 'sawtooth', vol: 0.07 });
  if (players().some((p) => p === S.player && Math.hypot(p.x - s.rooms[t.room].x, p.z - s.rooms[t.room].z) < 10)) toast('The ceiling gives way!', '#ffb08a');
}
export const trapsDebug = { get list() { return list; }, cool };
