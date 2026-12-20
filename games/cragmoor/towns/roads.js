// Living towns: life on the roads between them (sites.js roadsNear). Now and then a travelling trader walks
// the road from one town to the next while you're near it (trade with them on the way: the travelling
// seller's wares); in a world whose recipe allows them (towns.bandits), bandits lie in wait on the road, and
// the guards of the nearest town (its smith, where it has no guard) come out to fight them. Each is news.
// Checked every few seconds near each player; nothing on the roads nobody's on. The host's.
//
//   tickRoads(dt)    the host's 'townRoads' system

import { S, world, T } from '../state.js';
import { CHUNK } from '../defs.js';
import { roadsNear } from '../sites.js';
import { spawnMob, everyonePeaceful } from '../mobs.js';
import { PROF_COLOR } from '../villagers.js';
import { settings, isHost, hashOf, now } from './store.js';
import { tell } from './board.js';
import { townOf } from './places.js';

const CHECK = 10;            // seconds between looks at the roads
export const stats = { traders: 0, bandits: 0, sent: 0 };
let checkT = 0;

// The nearest point of road a-b to (x, z): [x, z, t along it 0..1, distance]
function nearRoad(a, b, x, z) {
  const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2));
  const px = a.x + dx * t, pz = a.z + dz * t;
  return [px, pz, t, Math.hypot(px - x, pz - z)];
}
function ground(x, z, y0) {
  for (let y = y0 + 12; y > y0 - 16; y--) if (world.get(x, y, z) === 0 && world.get(x, y + 1, z) === 0 && world.isSolid(x, y - 1, z)) return y;
  return null;
}
export function tickRoads(dt) {
  if (!S || !isHost() || !world) return;
  // walking travellers along their road
  for (let i = S.mobs.length - 1; i >= 0; i--) {
    const m = S.mobs[i], c = m.caravan;
    if (!c) continue;
    m.life = { x: c.to[0] + 0.5, z: c.to[1] + 0.5, near: 3 };
    m.square = [m.x, m.z];
    if (Math.hypot(m.x - c.to[0], m.z - c.to[1]) < 6 || Math.hypot(m.x - S.player.x, m.z - S.player.z) > 160) S.mobs.splice(i, 1);   // arrived (or out of sight): on into town
  }
  if ((checkT -= dt) > 0) return;
  checkT = CHECK;
  const set = settings();
  if (set.traders <= 0 && set.bandits <= 0) return;
  for (const p of [S.player, ...(S.others || [])]) {
    if (p.dead) continue;
    const roads = roadsNear(S.seed, Math.floor(p.x / CHUNK), Math.floor(p.z / CHUNK));
    for (const [a, b] of roads) {
      if (a.variant === 'ruined' || b.variant === 'ruined') continue;
      const [rx, rz, along, d] = nearRoad(a, b, p.x, p.z);
      if (d > 40 || along < 0.12 || along > 0.88) continue;
      const len = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / len, uz = (b.z - a.z) / len;
      const roll = hashOf('road', a.key, b.key, Math.floor(now() * 144));      // (a new roll every 10 minutes of game time)
      if (set.traders > 0 && roll < 0.05 * set.traders && !S.mobs.some((m) => m.caravan && Math.hypot(m.x - p.x, m.z - p.z) < 80)) {
        const back = hashOf('dir', a.key, Math.floor(now() * 24)) < 0.5, [from, to] = back ? [b, a] : [a, b], s = back ? -1 : 1;
        const x = Math.round(rx - ux * s * 30), z = Math.round(rz - uz * s * 30), y = ground(x, z, Math.round(p.y));
        if (y != null) {
          const m = spawnMob('villager', x + 0.5, y, z + 0.5);
          Object.assign(m, { village: from.key, house: -40, prof: 'traveller', color: PROF_COLOR.traveller, home: [x, y, z], square: [x, z], name: 'a travelling trader', caravan: { to: [to.x, to.z] }, day: S.day });
          S.mobs.push(m); stats.traders++;
        }
      }
      if (set.bandits > 0 && roll > 1 - 0.04 * set.bandits && !everyonePeaceful(S, T?.dedicated) && !S.mobs.some((m) => m.type === 'bandit')) {
        const x = Math.round(rx + ux * 22), z = Math.round(rz + uz * 22), y = ground(x, z, Math.round(p.y));
        if (y == null) continue;
        const gang = [];
        for (let i = 0; i < 2; i++) { const m = spawnMob('bandit', x + 0.5 + i, y, z + 0.5); gang.push(m); S.mobs.push(m); }
        stats.bandits++;
        const home = Math.hypot(a.x - x, a.z - z) < Math.hypot(b.x - x, b.z - z) ? a : b;
        const t = townOf(home.key, home);
        if (t) tell({ key: home.key, t }, 'bandits', `Bandits were seen on the road near ${t.n}`, { x, z });
        // the town's guards go after them (its smith, where it has no guard)
        const guards = S.mobs.filter((m) => m.type === 'villager' && m.village === home.key && (m.prof === 'guard' || m.prof === 'quartermaster'));
        const crew = guards.length ? guards : S.mobs.filter((m) => m.type === 'villager' && m.village === home.key && m.prof === 'smith').slice(0, 1);
        crew.forEach((m, i) => { m.foe = gang[i % gang.length]; m.angry = 60; stats.sent++; });
      }
    }
  }
}
