// Cragmoor: land 3's living wonders, near you only. Geysers spout now and then and hot vents steam
// (wonders.js places them; the clock is the world's day and time, which every phone shares, so a guest
// sees the same eruption as the host without anything sent). Also notices the wonders and caves you
// find, for the collection book's Wonders set (S.wondersSeen, saved with the player).
//
// Cheap: the wonders near you are looked up once a second (wonderAt is cached), and only the few within
// sight make steam; the cave check samples the blocks round you once a second, underground only.

import { localAtBlock } from './edit/history.js';   // (kinds of cave: this land's own, a changed world's)
import { S, world, R, dayLength } from './state.js';
import { CHUNK, B } from './defs.js';
import { wonderAt } from './wonders.js';
import { K } from './land2.js';
import { landOf, genOf } from './worldgen.js';
import { snd } from './sounds.js';
import { saved } from './saved.js';
import { WONDERS } from './collect.js';
import { inLavaTube } from './gen3.js';
import { realmsNear, inRealm } from './gen/realms.js';

// Everything the book's Wonders set counts (collect.js WONDERS): the small wonders (wonders.js), the big ones
// (kinds of land) and the kinds of cave.
export const WONDER_KEYS = Object.keys(WONDERS);
const CAVES = new Set(['lush', 'drip', 'crystal', 'tube', 'cavelake', 'lavapool']);

saved('wondersSeen', { scope: 'player', fresh: () => [], clean: (v) => Array.isArray(v) ? [...new Set(v.filter((n) => typeof n === 'string' && WONDERS[n]))] : [] });

const ERUPT = 7;                 // seconds a geyser spouts
let near = [], scanT = 0, caveT = 0;
const was = new Map();           // geyser key → was erupting (for the whoosh)

// Has the player seen this one? Notes it (with a banner) the first time.
export function noteWonder(key) {
  S.wondersSeen ||= [];
  if (!WONDERS[key] || S.wondersSeen.includes(key) || S.banner) return false;
  S.wondersSeen.push(key);
  S.banner = { title: CAVES.has(key) ? 'You find a' : 'A wonder of nature', name: WONDERS[key], kind: '', t: 4 };
  return true;
}

// Is this geyser spouting now (and how far into it, 0..1)?
export function geyserPhase(s, t = clock()) {
  const p = ((t + s.phase) % s.period + s.period) % s.period;
  return p < ERUPT ? p / ERUPT : -1;
}
const clock = () => ((S.day || 0) + (S.time || 0)) * dayLength();
export const wondersNear = () => near;

export function tickGeysers(dt, k) {
  if (!S || landOf(S.seed) < 3) return;
  const P = S.player;
  if ((scanT -= dt) <= 0) {
    scanT = 1;
    near = [];
    const pcx = Math.floor(P.x / CHUNK), pcz = Math.floor(P.z / CHUNK);
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      const s = wonderAt(S.seed, pcx + dx, pcz + dz);
      if (s) near.push(s);
    }
    for (const s of near) if (Math.hypot(s.x - P.x, s.z - P.z) < 18 && Math.abs(s.y - P.y) < 24) noteWonder(s.kind);
    if (S.biomeKind === K.VOLCANO) noteWonder('volcano');
    if (S.biomeKind === K.CRATER) noteWonder('crater');
  }
  if ((caveT -= dt) <= 0) { caveT = 1; noteCave(P); }
  const t = clock();
  for (const s of near) {
    const d = Math.hypot(s.x + 0.5 - P.x, s.z + 0.5 - P.z);
    if (d > 56) continue;
    if (s.kind === 'vent') { if (R && Math.random() < dt * 6) R.steam(s.x + 0.5, s.y + 0.6, s.z + 0.5, 1, [0.9, 0.9, 0.92], 1.4); continue; }
    if (s.kind !== 'geyser') continue;
    const f = geyserPhase(s, t);
    if (f < 0) {
      was.set(s.key, false);
      if (R && Math.random() < dt * 3) R.steam(s.x + 0.5, s.y + 2, s.z + 0.5, 1, [0.92, 0.95, 1], 0.8);    // a wisp between spouts
      continue;
    }
    if (!was.get(s.key)) { was.set(s.key, true); if (d < 40) snd.geyser(k, d); }
    const fall = f > 0.75 ? (1 - f) / 0.25 : Math.min(1, f * 6);     // up fast, dies away at the end
    if (R) R.steam(s.x + 0.5, s.y + 2, s.z + 0.5, Math.ceil(5 * fall), Math.random() < 0.7 ? [0.95, 0.97, 1] : [0.7, 0.85, 1], 3 + 5 * fall);
    // standing on the vent: up you go
    if (d < 1 && P.y >= s.y + 0.5 && P.y < s.y + 5) { P.vy = Math.max(P.vy, 10 + 6 * fall); P.onGround = false; if (fall > 0.5) k?.achieve?.('geyser_ride'); }
  }
}

// Which kind of cave you're in, from the blocks round you (underground, out of the sky's light).
function noteCave(P) {
  const x = Math.floor(P.x), y = Math.floor(P.y + 1), z = Math.floor(P.z);
  if (y > 70 || world.light(x, y, z).sky > 4) return;
  let lush = 0, drip = 0, crys = 0, lava = 0, water = 0;
  for (let dy = -5; dy <= 5; dy++) for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) {
    const b = world.get(x + dx, y + dy, z + dz);
    if (b === B.glowvine || b === B.roots) lush++;
    else if (b === B.stalactite || b === B.stalagmite) drip++;
    else if (b === B.crystalbud) crys++;
    else if (b === B.lava) lava++;
    else if (b === B.water) water++;
  }
  if (lush >= 3) noteWonder('lush');
  if (drip >= 3) noteWonder('drip');
  if (crys >= 2) noteWonder('crystal');
  if (lava >= 3 && y < 16) noteWonder('lavapool');
  if (water >= 30 && y < 34) noteWonder('cavelake');
  // (a deep realm's caverns are carved through where a lava tube would run: inside one, it's the realm)
  if (inLavaTube(S.seed, x, y, z, localAtBlock(x, z)?.underground ?? genOf(S.seed)?.underground ?? 1) && !realmsNear(S.seed, x, z, genOf(S.seed), 300).some((r) => inRealm(r, x, y, z))) noteWonder('tube');
}

export function resetGeysers() { near = []; scanT = 0; caveT = 0; was.clear(); }
