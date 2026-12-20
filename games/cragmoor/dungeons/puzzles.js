// Dungeons: the puzzle in front of each vault (host; gen/dungeons.js puzzleRoom plans it). Its door can't be
// pushed open and the vault's chests stay sealed until it's done (index.js's use hook), then both open for good
// (S.dungeons.p):
//   - levers: three on the wall, gold marks above each; pull them fewest marks first. A wrong one and they all
//     snap back.
//   - braziers: four stone bowls in the dark; a flame on each (a torch, a lantern, a campfire, fire).
//   - weights: three gilded tiles in the floor, all borne down at once (a block set on each, or someone on it).

import { B, SOLID } from '../defs.js';
import { S, world, toast, kk } from '../state.js';
import { snd } from '../sounds.js';
import { DG, near, players } from './store.js';

const seq = new Map();          // dungeon key -> the levers pulled so far, in order (host)
let scanT = 0, list = [];
const FLAMES = new Set([B.torch, B.lantern, B.campfire, B.fire].filter((x) => x != null));

const leverOn = ([x, y, z]) => world.get(x, y, z) === B.lever && !!(world.getMeta(x, y, z) & 8);
const lit = ([x, y, z]) => FLAMES.has(world.get(x, y, z));
const weighed = ([x, y, z]) => !!SOLID[world.get(x, y + 1, z)] || players().some((p) => Math.floor(p.x) === x && Math.floor(p.z) === z && p.y >= y + 0.9 && p.y < y + 1.6)
  || S.mobs.some((m) => Math.floor(m.x) === x && Math.floor(m.z) === z && m.y >= y + 0.9 && m.y < y + 1.6);

// How far along a puzzle is: [done, of]
export function progress(s) {
  const P = s.puzzle;
  if (!P) return [0, 0];
  if (P.kind === 'levers') return [(seq.get(s.key) || []).length, 3];
  if (P.kind === 'braziers') return [P.bowls.filter(lit).length, P.bowls.length];
  return [P.tiles.filter(weighed).length, P.tiles.length];
}

export function tickPuzzles(dt, k = kk) {
  if ((scanT -= dt) <= 0) {
    scanT = 1;
    const seen = new Map();
    for (const p of players()) for (const s of near(p.x, p.z, 140)) if (s.puzzle && !DG().p[s.key]) seen.set(s.key, s);
    list = [...seen.values()];
  }
  for (const s of list) {
    if (DG().p[s.key] || world.get(...s.door) < 0) continue;
    const P = s.puzzle;
    if (P.kind === 'levers') {
      const was = seq.get(s.key) || [], now = P.levers.map(leverOn);
      const order = P.order.map((n, i) => [n, i]).sort((a, b) => a[0] - b[0]).map(([, i]) => i);
      let cur = was.filter((i) => now[i]);
      now.forEach((on, i) => { if (on && !cur.includes(i)) cur.push(i); });
      if (cur.some((i, n) => order[n] !== i)) {
        // wrong: they all snap back
        for (const L of P.levers) if (leverOn(L)) world.set(...L, B.lever, world.getMeta(...L) & ~8);
        cur = [];
        near1(s) && toast('Clunk. The levers snap back.', '#ffd08a');
        k?.sound?.tone({ freq: 120, to: 70, dur: 0.4, type: 'square', vol: 0.05 });
      } else if (cur.length > was.length) k?.sound?.tone({ freq: 300 + cur.length * 120, dur: 0.15, type: 'triangle', vol: 0.06 });
      seq.set(s.key, cur);
      if (cur.length === 3) solve(s, k);
    } else {
      const [d, n] = progress(s);
      const was = P._d ?? 0;
      if (d > was) k?.sound?.tone({ freq: 260 + d * 110, dur: 0.2, type: 'triangle', vol: 0.06 });
      P._d = d;
      if (d === n) solve(s, k);
    }
  }
}
const near1 = (s) => Math.hypot(S.player.x - s.rooms[s.puzzle.room].x, S.player.z - s.rooms[s.puzzle.room].z) < 14;

// Done: the vault's door swings open for good and its chests unseal
export function solve(s, k = kk) {
  DG().p[s.key] = 1;
  openDoor(s);
  if (near1(s)) toast('Something grinds open: the vault!', '#ffe6a0');
  k?.sound?.tone({ freq: 70, to: 140, dur: 1, type: 'sawtooth', vol: 0.06 });
  k?.sound?.tone({ freq: 523, dur: 0.25, type: 'triangle', vol: 0.07, delay: 0.5 });
  k?.sound?.tone({ freq: 784, dur: 0.4, type: 'triangle', vol: 0.07, delay: 0.7 });
  S.stats.dungeonPuzzles = (S.stats.dungeonPuzzles || 0) + 1;
  (k || kk)?.achieve?.('dungeon_puzzle');
}
export function openDoor(s) {
  const [x, y, z] = s.door;
  if (world.get(x, y, z) !== B.doorlo) return;
  const m = world.getMeta(x, y, z);
  if (m & 4) return;
  world.set(x, y, z, B.doorlo, m | 4);
  world.set(x, y + 1, z, B.doorhi, m | 4);
}
export const puzzlesDebug = { seq, get list() { return list; } };
