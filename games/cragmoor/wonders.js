// Cragmoor: land 3's small wonders of nature, one chunk each (pure, like sites.js: from the seed alone; gen3.js
// builds them, geysers.js makes the geysers spout and notices what you've seen):
//
//   geyser     a mound of sinter round a vent that spouts now and then (geysers.js)
//   vent       a hot vent: a steaming crack in sinter with glowing rock far down
//   sinkhole   a round shaft dropped into the ground; in the warm wet lands a cenote, with clear water at
//              the bottom and vines hanging into it
//   arch       a natural arch of the land's own rock
//   bridge     a stone bridge the river cut under
//   stack      a sea stack standing off a coast; now and then a sea arch
//   falls      a mountain waterfall over a cliff into a pool
//   boulder    glacial boulders left on the open land
//   log        a fallen log in the woods, mossy, with woodcaps
//
// Each kind's chance goes by the world's settings (worldgen.js volcanic, wonders); a wonder never takes a
// chunk any place uses (sites.js, structures.js), and stays inside its own chunk.
//
//   wonderAt(seed, cx, cz) -> { kind, x, y, z, ... } | null       buildWonder(w, s, colAt)

import { hash2, rng } from './noise.js';
import { CHUNK, HEIGHT, SEA, B, DIRS, WOODS, LEAVES } from './defs.js';
import { genOf, onGenChange } from './worldgen.js';
import { col, smallSite, bigSitesTouching } from './sites.js';
import { hamletRoll, ruinRoll, vaultAt } from './structures.js';
import { K } from './land2.js';

// kind, the setting it goes by, the chance in a chunk (at 1)
const ROLLS = [['geyser', 'volcanic', 0.008], ['vent', 'volcanic', 0.01], ['sinkhole', 'wonders', 0.012], ['arch', 'wonders', 0.012],
  ['bridge', 'wonders', 0.035], ['stack', 'wonders', 0.035], ['falls', 'wonders', 0.035], ['boulder', 'wonders', 0.03], ['log', 'wonders', 0.045]];
// The kinds a chunk's roll picks (a recipe weighs each: worldgen.js wkinds; cenotes and sea arches go with sinkholes and stacks).
export const WONDER_ROLLS = ROLLS.map(([k]) => k);
export const WONDER_NAMES = { geyser: 'Geyser', vent: 'Hot vent', sinkhole: 'Sinkhole', cenote: 'Cenote', arch: 'Natural arch', bridge: 'Stone bridge',
  stack: 'Sea stack', seaarch: 'Sea arch', falls: 'Waterfall', boulder: 'Glacial boulder', log: 'Fallen log' };
const W = Object.fromEntries(WOODS.map((w) => [w.key, w]));

const caches = new Map();
onGenChange((seed) => caches.delete(seed));
export function wonderAt(seed, cx, cz) {
  let c = caches.get(seed);
  if (!c) { if (caches.size > 4) caches.clear(); c = new Map(); caches.set(seed, c); }
  const key = cx * 65536 + cz;
  if (c.has(key)) return c.get(key);
  if (c.size > 20000) c.clear();
  const s = planWonder(seed, cx, cz);
  c.set(key, s);
  return s;
}

const LAND = new Set([K.MEADOW, K.FOREST, K.DESERT, K.TUNDRA, K.HIGH, K.BIRCH, K.GLOAM, K.TAIGA, K.CHERRY, K.JUNGLE, K.SAVANNA, K.BADLANDS, K.DUNES, K.MOOR, K.FLOWERS, K.SNOWY, K.SPIKES, K.GLACIER, K.SALT]);
const flat = (seed, x0, z0, x1, z1, max) => {
  let lo = Infinity, hi = -Infinity;
  for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1], [(x0 + x1) >> 1, (z0 + z1) >> 1], [x0, (z0 + z1) >> 1], [x1, (z0 + z1) >> 1]]) {
    const c = col(seed, x, z);
    if (c.h < c.wl || c.h <= SEA) return false;
    lo = Math.min(lo, c.h); hi = Math.max(hi, c.h);
  }
  return hi - lo <= max;
};

function planWonder(seed, cx, cz) {
  const G = genOf(seed);
  if (!G || G.v < 3) return null;
  const roll = hash2(seed + 1401, cx, cz);
  let kind = null, acc = 0;
  for (const [k, set, p] of ROLLS) { acc += p * (G[set] ?? 1) * (G.wkinds?.[k] ?? 1); if (roll < acc) { kind = k; break; } }   // (wkinds: a recipe's weights)
  if (!kind) return null;
  if (smallSite(seed, cx, cz) || bigSitesTouching(seed, cx, cz, true).length || hamletRoll(seed, cx, cz) || ruinRoll(seed, cx, cz) || vaultAt(seed, cx, cz)) return null;
  const pick = hash2(seed + 1402, cx, cz), pick2 = hash2(seed + 1403, cx, cz);
  const x = cx * CHUNK + 6 + Math.floor(pick * 4), z = cz * CHUNK + 6 + Math.floor(pick2 * 4);
  const c = col(seed, x, z), dir = Math.floor(hash2(seed + 1404, cx, cz) * 4);
  const out = (k, o = {}) => ({ kind: k, key: `${k}:${cx},${cz}`, x, y: c.h, z, cx, cz, dir, ...o });
  const dry = c.h >= c.wl && c.h > SEA;
  switch (kind) {
    case 'geyser':
      if (!dry || ![K.TUNDRA, K.SNOWY, K.HIGH, K.MOOR, K.SAVANNA, K.MEADOW, K.BADLANDS, K.VOLCANO, K.TAIGA, K.GLACIER].includes(c.kind) || !flat(seed, x - 4, z - 4, x + 4, z + 4, 3)) return null;
      return out('geyser', { period: 45 + Math.floor(pick * 50), phase: Math.floor(pick2 * 97) });
    case 'vent':
      if (!dry || ![K.HIGH, K.GLACIER, K.VOLCANO, K.BADLANDS, K.MOOR, K.SNOWY, K.TUNDRA, K.STONY, K.SAVANNA].includes(c.kind) || !flat(seed, x - 3, z - 3, x + 3, z + 3, 4)) return null;
      return out('vent');
    case 'sinkhole': {
      if (!dry || !LAND.has(c.kind) || c.h < SEA + 10 || !flat(seed, x - 5, z - 5, x + 5, z + 5, 3)) return null;
      const cenote = [K.JUNGLE, K.SAVANNA, K.FOREST, K.FLOWERS, K.MEADOW, K.CHERRY, K.BIRCH].includes(c.kind) && pick < 0.75;
      const depth = Math.min(c.h - 8, 10 + Math.floor(pick2 * 10));
      return out(cenote ? 'cenote' : 'sinkhole', { r: 3 + Math.floor(pick * 2.5), depth });
    }
    case 'arch': {
      if (!dry || ![K.DESERT, K.BADLANDS, K.DUNES, K.MOOR, K.HIGH, K.SAVANNA, K.MEADOW, K.SALT, K.SNOWY, K.TUNDRA].includes(c.kind)) return null;
      const [dx, dz] = DIRS[dir & 1];
      if (!flat(seed, x - 7 * dx - 2 * dz, z - 7 * dz - 2 * dx, x + 7 * dx + 2 * dz, z + 7 * dz + 2 * dx, 3)) return null;
      return out('arch', { span: 4 + Math.floor(pick * 3), tall: 5 + Math.floor(pick2 * 5) });
    }
    case 'bridge': {
      // across a river: water in the middle, dry banks either side at about the same height
      if (c.kind !== K.RIVER) return null;
      for (const d of [0, 1]) {
        const [dx, dz] = DIRS[d];
        const a = col(seed, x - 7 * dx, z - 7 * dz), b = col(seed, x + 7 * dx, z + 7 * dz);
        if (a.h > SEA && b.h > SEA && a.h >= a.wl && b.h >= b.wl && Math.abs(a.h - b.h) <= 5) return out('bridge', { dir: d, deck: Math.max(a.h, b.h, SEA + 3) + 1 });
      }
      return null;
    }
    case 'stack': {
      if (![K.SEA, K.REEF, K.STONY, K.BASALT].includes(c.kind) || c.h > SEA - 3 || c.h < SEA - 14) return null;
      let near = false;
      for (let a = 0; a < 8 && !near; a++) for (const r of [14, 22]) { const q = col(seed, x + Math.round(Math.cos(a * Math.PI / 4) * r), z + Math.round(Math.sin(a * Math.PI / 4) * r)); if (q.h >= SEA) near = true; }
      if (!near) return null;
      const basalt = c.kind === K.BASALT || [[12, 0], [-12, 0], [0, 12], [0, -12]].some(([dx, dz]) => col(seed, x + dx, z + dz).kind === K.BASALT);
      return out(pick < 0.3 ? 'seaarch' : 'stack', { tall: SEA + 7 + Math.floor(pick2 * 12), rock: basalt ? 'basalt' : c.temp > 0.3 ? 'sandstone' : 'stone' });
    }
    case 'falls': {
      // a cliff: the highest column of a few, with a drop of 6 or more right beside it
      let best = null;
      for (let i = 0; i < 6; i++) {
        const px = cx * CHUNK + 3 + Math.floor(hash2(seed + 1410 + i, cx, cz) * 10), pz = cz * CHUNK + 3 + Math.floor(hash2(seed + 1420 + i, cx, cz) * 10);
        const top = col(seed, px, pz);
        if (top.h < SEA + 8 || top.h < top.wl || top.kind === K.VOLCANO) continue;
        for (let d = 0; d < 4; d++) {
          const [dx, dz] = DIRS[d], lo = col(seed, px + dx, pz + dz), lo2 = col(seed, px + 2 * dx, pz + 2 * dz);
          const drop = top.h - Math.max(lo.h, lo2.h - 1);
          if (drop >= 6 && lo.h >= lo.wl && (!best || drop > best.drop)) best = { x: px, z: pz, y: top.h, dir: d, drop, bottom: lo.h };
        }
      }
      if (!best) return null;
      return { kind: 'falls', key: `falls:${cx},${cz}`, cx, cz, ...best };
    }
    case 'boulder':
      if (!dry || ![K.TUNDRA, K.SNOWY, K.MOOR, K.TAIGA, K.MEADOW, K.HIGH, K.BIRCH, K.FLOWERS, K.GLACIER, K.SPIKES].includes(c.kind)) return null;
      return out('boulder', { n: 1 + Math.floor(pick2 * 3) });
    case 'log': {
      const wood = { [K.FOREST]: 'ashlog', [K.BIRCH]: 'birchlog', [K.GLOAM]: 'darklog', [K.TAIGA]: 'pinelog', [K.JUNGLE]: 'ashlog', [K.CHERRY]: 'cherrylog', [K.SWAMP]: 'mangrovelog' }[c.kind];
      if (!dry || !wood) return null;
      const len = 4 + Math.floor(pick * 4), [dx, dz] = DIRS[dir & 1];
      const hs = []; for (let i = -1; i <= len; i++) hs.push(col(seed, x + dx * i, z + dz * i).h);
      if (Math.max(...hs) - Math.min(...hs) > 1) return null;
      return out('log', { wood, len, dir: dir & 1 });
    }
    default: return null;
  }
}

// The wonder kinds you can see (the collection book's Wonders set, geysers.js): each one's key and name.
export const WONDER_KINDS = ['geyser', 'vent', 'sinkhole', 'cenote', 'arch', 'bridge', 'stack', 'seaarch', 'falls'];

// ---------------------------------------------------------------- building
const AIRY = (b) => b === 0 || b === B.tuft || b === B.tallgrass || b === B.snow || b === B.heather || b === B.petals || b === B.deadbush || (b > 0 && LEAVES.has(b));
// Fill from y down to the ground (stone deeper than 3).
function under(w, x, y, z, id, deep = 24) { for (let yy = y; yy > 1 && yy > y - deep; yy--) { const b = w.get(x, yy, z); if (b < 0) return; if (b !== 0 && b !== B.water && !AIRY(b)) return; w.set(x, yy, z, yy > y - 3 ? id : B.stone); } }

export function buildWonder(w, s, colAt) {
  const r = rng((s.x * 7919 + s.z * 104729 + 0x77) | 0);
  BUILD[s.kind]?.(w, s, r, colAt);
}
const BUILD = {
  geyser(w, s, r) {
    const { x, y, z } = s;
    // a low mound of sinter, terraced, with the vent in the middle full of hot water
    for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.hypot(dx, dz) + r() * 0.5;
      if (d > 4.3) continue;
      const top = y + (d < 1.6 ? 1 : d < 3 ? 1 : 0);
      for (let yy = top + 1; yy <= y + 4; yy++) w.set(x + dx, yy, z + dz, 0);
      w.set(x + dx, top, z + dz, B.sinter);
      for (let yy = top - 1; yy >= y - 2; yy--) w.set(x + dx, yy, z + dz, B.sinter);
      if (d > 1.6 && d < 3 && r() < 0.3) w.set(x + dx, top, z + dz, B.water);           // little pools on the terraces
    }
    for (let yy = y - 6; yy <= y + 1; yy++) w.set(x, yy, z, B.water);
    w.set(x, y - 7, z, B.magma);
  },
  vent(w, s, r) {
    const { x, y, z } = s, [dx, dz] = DIRS[s.dir & 1];
    for (let i = -3; i <= 3; i++) {
      const px = x + dx * i, pz = z + dz * i, deep = 2 + Math.floor(r() * 3);
      for (const o of [-1, 1]) { w.set(px + dz * o, y, pz + dx * o, r() < 0.6 ? B.sinter : B.basalt); }
      if (Math.abs(i) === 3) { w.set(px, y, pz, B.sinter); continue; }
      for (let yy = y; yy > y - deep; yy--) w.set(px, yy, pz, 0);
      w.set(px, y - deep, pz, i === 0 ? B.magma : B.basalt);
    }
  },
  sinkhole(w, s, r) { hole(w, s, r, false); },
  cenote(w, s, r) { hole(w, s, r, true); },
  arch(w, s, r, colAt) {
    const { x, y, z, span, tall } = s, [dx, dz] = DIRS[s.dir & 1];
    const c = colAt(x, z), rock = c.kind === K.BADLANDS ? B.bandclay : c.kind === K.DESERT || c.kind === K.DUNES || c.kind === K.SALT || c.kind === K.SAVANNA ? B.sandstone : c.kind === K.MOOR ? B.granite : B.stone;
    const legW = 2;
    for (let i = -(span + legW); i <= span + legW; i++) {
      const leg = Math.abs(i) > span;
      const t = Math.abs(i) / (span + legW);
      const bottom = leg ? y - 2 : y + 1 + Math.round(Math.sqrt(Math.max(0, 1 - (i / (span + 0.5)) ** 2)) * (tall - 4));     // the underside: highest in the middle
      const topY = y + tall + (Math.abs(i) < span * 0.6 ? 0 : -1) - (t > 0.9 ? 1 : 0);
      for (let o = -1; o <= 1; o++) {
        if (Math.abs(o) === 1 && (r() < 0.3 || (!leg && Math.abs(i) < 2 && r() < 0.5))) continue;
        const px = x + dx * i + dz * o, pz = z + dz * i + dx * o;
        for (let yy = bottom; yy <= topY - (Math.abs(o) === 1 ? 1 : 0); yy++) w.set(px, yy, pz, rock, rock === B.bandclay ? (yy >> 1) & 3 : 0);
        if (leg) under(w, px, bottom - 1, pz, rock);
      }
    }
  },
  bridge(w, s, r) {
    const { x, z, deck } = s, [dx, dz] = DIRS[s.dir];
    for (let i = -7; i <= 7; i++) for (let o = -1; o <= 1; o++) {
      const px = x + dx * i + dz * o, pz = z + dz * i + dx * o, a = Math.abs(i);
      const bottom = deck - Math.max(1, Math.round(4 - Math.sqrt(Math.max(0, 1 - (i / 6.5) ** 2)) * 4 + (a > 5 ? 3 : 0)));
      const stone = () => (r() < 0.25 ? B.mossrubble : B.stone);
      for (let yy = Math.min(bottom, deck); yy <= deck; yy++) w.set(px, yy, pz, stone());
      if (a >= 6) under(w, px, bottom - 1, pz, B.stone);
      for (let yy = deck + 1; yy <= deck + 3; yy++) if (w.get(px, yy, pz) > 0 && !AIRY(w.get(px, yy, pz))) w.set(px, yy, pz, 0);
      if (o === 0 && a < 6 && r() < 0.5) w.set(px, deck + 1, pz, B.tuft);
    }
  },
  stack(w, s, r) {
    const { x, y, z, tall } = s, rock = B[s.rock];
    for (let yy = y - 2; yy <= tall; yy++) {
      const rad = 2.6 - (yy > tall - 3 ? 0.8 : 0) + (yy < SEA ? 0.6 : 0) + Math.sin(yy * 1.7) * 0.25;
      for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) if (Math.hypot(dx, dz) < rad + r() * 0.4) w.set(x + dx, yy, z + dz, rock);
    }
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (w.get(x + dx, tall, z + dz) === rock && Math.hypot(dx, dz) < 1.8) { w.set(x + dx, tall, z + dz, B.turf); if (r() < 0.4) w.set(x + dx, tall + 1, z + dz, B.tuft); }
  },
  seaarch(w, s, r) {
    const { x, y, z, tall } = s, rock = B[s.rock], [dx, dz] = DIRS[s.dir & 1];
    for (let i = -5; i <= 5; i++) for (let o = -1; o <= 1; o++) {
      const px = x + dx * i + dz * o, pz = z + dz * i + dx * o, a = Math.abs(i);
      const bottom = a >= 3 ? y - 2 : tall - 3;
      for (let yy = bottom; yy <= tall - (a === 5 ? 1 : 0); yy++) if (r() > 0.05) w.set(px, yy, pz, rock);
      if (o === 0 && a < 4) { w.set(px, tall, pz, B.turf); if (r() < 0.3) w.set(px, tall + 1, pz, B.tuft); }
    }
  },
  falls(w, s, r) {
    const { x, z, y, dir, bottom } = s, [dx, dz] = DIRS[dir];
    // a notch in the cliff top holding the spring, walls round it, then the water falling down the face
    for (const o of [-1, 1]) { w.set(x + dz * o, y, z + dx * o, B.stone); w.set(x + dz * o, y + 1, z + dx * o, B.stone); }
    w.set(x - dx, y, z - dz, B.stone); w.set(x - dx, y + 1, z - dz, B.stone);
    w.set(x, y, z, B.water); w.set(x, y - 1, z, B.stone); w.set(x, y + 1, z, 0);
    const fx = x + dx, fz = z + dz;
    for (let yy = y; yy > bottom; yy--) { const b = w.get(fx, yy, fz); if (b < 0) break; if (b !== 0 && b !== B.water && !AIRY(b)) break; w.set(fx, yy, fz, B.water, 8); }
    // the pool below, lined with gravel and mossy stone
    for (let pz = -1; pz <= 1; pz++) for (let px = -1; px <= 1; px++) {
      const qx = fx + dx + px, qz = fz + dz + pz;
      if (Math.abs(px) + Math.abs(pz) === 2 && r() < 0.5) continue;
      w.set(qx, bottom, qz, B.water); w.set(qx, bottom - 1, qz, B.gravel);
      for (let yy = bottom + 1; yy <= bottom + 2; yy++) if (AIRY(w.get(qx, yy, qz))) w.set(qx, yy, qz, 0);
    }
    w.set(fx, bottom, fz, B.water); w.set(fx, bottom - 1, fz, B.gravel);
    void r;
  },
  boulder(w, s, r, colAt) {
    for (let n = 0; n < s.n; n++) {
      const bx = s.x + (n ? Math.round((r() - 0.5) * 8) : 0), bz = s.z + (n ? Math.round((r() - 0.5) * 8) : 0);
      const c = colAt(bx, bz);
      if (!w.inside(bx, bz) || c.h < c.wl) continue;
      const rad = 1.2 + r() * 1.6, cy = c.h + rad * 0.5, rock = r() < 0.5 ? B.granite : B.stone, mossy = c.kind === K.TAIGA || c.kind === K.MOOR || c.kind === K.MEADOW;
      for (let dy = -2; dy <= 3; dy++) for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
        if (Math.hypot(dx * 0.95, dy * 1.15, dz) > rad + r() * 0.35) continue;
        const yy = Math.round(cy + dy);
        if (yy <= c.h - 1) continue;
        w.set(bx + dx, yy, bz + dz, mossy && dy >= rad * 0.7 && r() < 0.6 ? B.mossrubble : rock);
      }
    }
  },
  log(w, s, r, colAt) {
    const { x, z, len } = s, [dx, dz] = DIRS[s.dir], id = B[s.wood], axis = dx ? 1 : 2;
    for (let i = 0; i < len; i++) {
      const px = x + dx * i, pz = z + dz * i, c = colAt(px, pz), y = c.h + 1;
      w.set(px, y, pz, id, axis);
      if (r() < 0.3) w.set(px, y + 1, pz, r() < 0.5 ? B.woodcap : B.tuft);
    }
  },
};
// A sinkhole: a round shaft with ragged sides, rubble and moss at the bottom; a cenote's bottom is clear water
// with vines and roots hanging over it.
function hole(w, s, r, cenote) {
  const { x, y, z } = s, R = s.r, bottom = y - s.depth;
  for (let dz = -R - 1; dz <= R + 1; dz++) for (let dx = -R - 1; dx <= R + 1; dx++) {
    const d = Math.hypot(dx, dz);
    for (let yy = bottom; yy <= y + 3; yy++) {
      const rad = R + Math.sin(yy * 0.9 + dx) * 0.4 + (yy < y - 2 ? 0.6 : 0) - (yy > y - 1 ? 0.4 : 0);
      if (d > rad) continue;
      w.set(x + dx, yy, z + dz, 0);
    }
    if (d <= R + 0.6) {
      if (cenote) {
        for (let yy = bottom - 3; yy <= bottom + 1; yy++) w.set(x + dx, yy, z + dz, B.water);
        w.set(x + dx, bottom - 4, z + dz, r() < 0.5 ? B.sand : B.gravel);
      } else {
        w.set(x + dx, bottom - 1, z + dz, r() < 0.4 ? B.gravel : r() < 0.5 ? B.mossrubble : B.moss);
        if (r() < 0.15 && d < R - 1) w.set(x + dx, bottom, z + dz, B.mossrubble);
      }
    }
  }
  if (cenote) {
    // vines and roots hanging from the rim
    for (let a = 0; a < 16; a++) {
      if (r() < 0.45) continue;
      const vx = x + Math.round(Math.cos(a * Math.PI / 8) * (R + 0.4)), vz = z + Math.round(Math.sin(a * Math.PI / 8) * (R + 0.4));
      const len = 3 + Math.floor(r() * (s.depth - 3));
      for (let k = 1; k <= len; k++) { const yy = y + 1 - k; if (w.get(vx, yy, vz) !== 0) break; w.set(vx, yy, vz, r() < 0.7 ? B.vine : B.roots); }
    }
  }
}
