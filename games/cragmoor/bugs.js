// Cragmoor: bugs to catch with a net. Butterflies over flowers by day, fireflies glowing over the grass at
// night, beetles on tree trunks, dragonflies darting over water, and a few rare ones (in the rain, at dawn, at
// dusk, in the desert). The kinds are in collect.js (BUGS); render.js draws them.
//
// Bugs are only scenery until caught, so each phone keeps its own few around its player (never more than
// BUG_MAX, never saved, nothing sent): a guest catches bugs exactly like the host. Hold a Bug Net and press X
// (or tap) at one within reach: it goes in your bag as a specimen (collect.js) and into your book (book.js).
// Running scares them off: walk up to them.

import { S, world, R, EYE, give, toast, lookDir } from './state.js';
import { B, BLOCKS } from './defs.js';
import { column, BIOMES } from './gen.js';
import { wear } from './inventory.js';
import { wetness } from './weather.js';
import { BUGS, SPECIMEN } from './collect.js';
import { snd } from './sounds.js';
import { WX } from './weather/hooks.js';
import { tune } from './tune.js';

export const BUG_MAX = 8;
const REACH = 3.6;
let bugs = [], spawnT = 0, nextId = 1;
export const bugList = () => bugs;
export function clearBugs() { bugs = []; }

// The time of day a bug wants (S.time 0 is six in the morning).
export function bugTime(when) {
  const t = S.time, light = S.daylight;
  if (when === 'day') return light > 0.6;
  if (when === 'night') return light < 0.2;
  if (when === 'dawn') return t > 0.95 || t < 0.06;
  if (when === 'dusk') return t > 0.44 && t < 0.56;
  if (when === 'rain') return wetness() > 0.3;
  return true;
}

const FLOWERS = new Set([B.redbloom, B.goldbloom, B.frostbell]);
const LOG_OF = { ash: B.ashlog, pine: B.pinelog };

// Where a kind of bug could live at column (x, z): a spot { x, y, z, face } or null.
function habitat(b, x, z, top, y) {
  const above = world.get(x, y + 1, z);
  if (b.home === 'water') return top === B.water && above === 0 ? { x: x + 0.5, y: y + 1.4, z: z + 0.5 } : null;
  if (b.home === 'marsh' && top === B.water) return above === 0 ? { x: x + 0.5, y: y + 1.5, z: z + 0.5 } : null;
  if (top === B.water || top < 0) return null;
  if (b.home === 'sand') return top === B.sand && above === 0 ? { x: x + 0.5, y: y + 1.03, z: z + 0.5, ground: true } : null;
  if (b.home === 'marsh') return (top === B.turf || top === B.mud || top === B.lilypad || top === B.water) && (above === 0 || above === B.tuft) ? { x: x + 0.5, y: y + 1.5, z: z + 0.5 } : null;
  if (b.home === 'grass') return (top === B.turf) && (above === 0 || above === B.tuft) ? { x: x + 0.5, y: y + 1.2, z: z + 0.5 } : null;
  if (b.home === 'any') return above === 0 || BLOCKS[above]?.shape === 'cross' ? { x: x + 0.5, y: y + 1.5, z: z + 0.5 } : null;
  if (b.home === 'flowers') {
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (FLOWERS.has(world.get(x + dx, y + 1, z + dz))) return { x: x + dx + 0.5, y: y + 1.6, z: z + dz + 0.5 };
    return null;
  }
  if (b.home === 'trunk') {
    // down through the leaves to a trunk, and a side of it out in the open
    const log = LOG_OF[b.tree];
    for (let ly = y; ly > y - 10 && ly > 1; ly--) {
      if (world.get(x, ly, z) !== log) continue;
      if (world.get(x, ly - 1, z) !== log && world.get(x, ly - 2, z) !== log) continue;    // not the first block: off the ground
      for (let d = 0, s = Math.floor(Math.random() * 4); d < 4; d++) {
        const [dx, dz] = [[0, -1], [1, 0], [0, 1], [-1, 0]][(d + s) % 4];
        if (world.get(x + dx, ly, z + dz) === 0) return { x: x + 0.5 + dx * 0.53, y: ly + 0.4, z: z + 0.5 + dz * 0.53, face: [dx, dz] };
      }
    }
  }
  return null;
}

// Try once to bring a bug in near the player.
function trySpawn() {
  const P = S.player;
  const a = Math.random() * Math.PI * 2, r = 5 + Math.random() * 15;
  const x = Math.floor(P.x + Math.cos(a) * r), z = Math.floor(P.z + Math.sin(a) * r);
  const y = world.surface(x, z);
  if (y <= 0) return null;
  const c = column(S.seed, x, z), top = world.get(x, y, z), biome = BIOMES[c.biome];
  const options = [];
  BUGS.forEach((b, i) => {
    if (!bugTime(b.when) || (b.biome && !b.biome.includes(biome)) || (b.kinds && !b.kinds.includes(c.kind))) return;
    if (b.when === 'rain' && biome === 'Tundra') return;
    if (b.home === 'trunk' && !(top === B.ashleaves || top === B.pineleaves || top === LOG_OF[b.tree])) return;
    const w = (b.rare ? 0.22 : b.kinds ? 4 : 1) * WX.bugWeather(b);   // in its own land, a land's bug is the common one; the weather counts too
    if (w > 0) options.push([i, w]);
  });
  if (!options.length) return null;
  let roll = Math.random() * options.reduce((n, [, w]) => n + w, 0), kind = options[0][0];
  for (const [i, w] of options) if ((roll -= w) <= 0) { kind = i; break; }
  const at = habitat(BUGS[kind], x, z, top, y);
  return at ? addBug(kind, at) : null;
}

export function addBug(kind, at) {
  const b = { id: 'bug' + nextId++, kind, x: at.x, y: at.y, z: at.z, home: { ...at }, vx: 0, vy: 0, vz: 0, yaw: Math.random() * 6.28, pitch: 0, flap: 0, glow: 0,
    t: Math.random() * 10, life: 70 + Math.random() * 60, aim: null, aimT: 0, face: at.face || null, ground: !!at.ground };
  if (b.face) { b.yaw = Math.atan2(b.face[0], b.face[1]); b.pitch = Math.PI / 2; }
  bugs.push(b);
  return b;
}

// Every frame, on every phone: bugs come and go round the player and flutter about.
export function tickBugs(dt) {
  if (S.phase !== 'play' || !world) return;
  const P = S.player;
  const many = tune('collecting', 'bugs');               // the world's: 0 no bugs, 2 twice as many
  if ((spawnT -= dt) <= 0) { spawnT = 0.7 / Math.max(0.05, many); if (bugs.length < Math.round(BUG_MAX * many)) trySpawn(); }
  bugs = bugs.filter((b) => {
    b.t += dt; b.life -= dt;
    const t = BUGS[b.kind], d = Math.hypot(b.x - P.x, b.z - P.z);
    if (d > 34 || b.life < -6) return false;
    if (b.life > 0 && !bugTime(t.when)) b.life = Math.min(b.life, 0);      // their time is over: off they go
    // running near scares them off
    if (P.sprinting && d < 3 && !b.fleeing) { b.fleeing = true; b.life = Math.min(b.life, 0); }
    if (b.life <= 0) {                                    // flying away, up and out
      if (b.face || b.ground) { b.face = null; b.ground = false; b.pitch = 0; }
      b.vy = 1.8; b.vx += (b.x - P.x) / (d || 1) * dt * 4; b.vz += (b.z - P.z) / (d || 1) * dt * 4;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      b.flap = Math.sin(b.t * 30) * 0.9;
      return b.life > -6;
    }
    if (b.face) {                                          // a beetle on a trunk: crawls up and down a little
      b.y = b.home.y + Math.sin(b.t * 0.4) * 0.3;
      b.pitch = Math.PI / 2 + Math.sin(b.t * 0.4 + 1) * 0.15;
      return true;
    }
    if (b.ground) {                                        // a beetle on the sand: a slow wander
      if ((b.aimT -= dt) <= 0) { b.aimT = 1 + Math.random() * 2; b.aim = { x: b.home.x + (Math.random() - 0.5) * 3, z: b.home.z + (Math.random() - 0.5) * 3 }; }
      const ax = b.aim.x - b.x, az = b.aim.z - b.z, l = Math.hypot(ax, az);
      if (l > 0.1) { b.x += ax / l * 0.4 * dt; b.z += az / l * 0.4 * dt; b.yaw = Math.atan2(-ax, -az); }
      return true;
    }
    // flyers: a point to go to round home, changed now and then
    const dart = t.shape === 'dragonfly', glowy = t.shape === 'firefly';
    if ((b.aimT -= dt) <= 0 || !b.aim) {
      const rad = dart ? 4 : glowy ? 3 : 2.5;
      b.aimT = dart ? 0.8 + Math.random() * 1.6 : 1.2 + Math.random() * 2;
      b.aim = { x: b.home.x + (Math.random() - 0.5) * rad * 2, y: b.home.y + (dart ? 0.4 : 0) + Math.random() * (glowy ? 1.6 : 1.1), z: b.home.z + (Math.random() - 0.5) * rad * 2 };
      if (world.isSolid(b.aim.x, b.aim.y, b.aim.z)) b.aim.y += 1;
    }
    const sp = dart ? (b.aimT > 0.5 ? 0 : 7) : glowy ? 0.6 : 1.3;
    const ax = b.aim.x - b.x, ay = b.aim.y - b.y, az = b.aim.z - b.z, l = Math.hypot(ax, ay, az) || 1;
    const want = Math.min(sp, l * 3);
    const k = Math.min(1, dt * (dart ? 8 : 3));
    b.vx += (ax / l * want - b.vx) * k; b.vy += (ay / l * want - b.vy) * k; b.vz += (az / l * want - b.vz) * k;
    const bob = dart ? 0 : Math.sin(b.t * (glowy ? 2 : 7)) * (glowy ? 0.15 : 0.6);
    const nx = b.x + b.vx * dt, ny = b.y + (b.vy + bob) * dt, nz = b.z + b.vz * dt;
    if (!world.isSolid(nx, ny, nz)) { b.x = nx; b.y = ny; b.z = nz; } else b.aimT = 0;
    if (Math.hypot(b.vx, b.vz) > 0.15) b.yaw = Math.atan2(-b.vx, -b.vz);
    b.flap = t.shape === 'moth' ? Math.sin(b.t * 12) * 0.8 : dart ? Math.sin(b.t * 70) * 0.25 : glowy ? Math.sin(b.t * 25) * 0.3 : Math.sin(b.t * 16) * 1.0;
    if (glowy) b.glow = Math.sin(b.t * 1.7 + b.kind) > -0.2 ? 1 : 0;
    return true;
  });
}

// What render.js draws.
export const bugsView = () => bugs.map((b) => ({ id: b.id, kind: b.kind, x: b.x, y: b.y, z: b.z, yaw: b.yaw, pitch: b.pitch, flap: b.flap, glow: b.glow }));

// The nearest bug in front of you, within reach, or null.
export function bugInReach() {
  const P = S.player, [dx, dy, dz] = lookDir(P), ex = P.x, ey = P.y + EYE, ez = P.z;
  let best = null, bestD = REACH;
  for (const b of bugs) {
    if (b.life <= 0) continue;
    const vx = b.x - ex, vy = b.y - ey, vz = b.z - ez, d = Math.hypot(vx, vy, vz);
    if (d > bestD || d < 0.01) continue;
    if ((vx * dx + vy * dy + vz * dz) / d < 0.8) continue;
    best = b; bestD = d;
  }
  return best;
}

// X with a net in hand: swing it. true if the press is used up (a catch, or a swing at nothing at all).
export function swingNet(k, blockInReach = false) {
  const P = S.player, b = bugInReach();
  if (!b) {
    if (blockInReach) return false;
    R?.doSwing(); if (k) snd.swing(k);
    return true;
  }
  bugs = bugs.filter((x) => x !== b);
  const kind = BUGS[b.kind];
  give(SPECIMEN, 1, b.kind);
  toast(`You caught a ${kind.name}!`, '#c8f0a0');
  S.stats.bugs = (S.stats.bugs || 0) + 1;
  if (!S.creative && wear(P.inv, P.hand)) toast('Your net broke', '#ff9a8a');
  R?.doSwing();
  if (k) { snd.swing(k); k.sound.tone({ freq: 660, to: 990, dur: 0.1, type: 'sine', vol: 0.06, delay: 0.05 }); }
  return true;
}
