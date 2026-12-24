// Shardfront's land: where the rocks are, how high the ground is, and finding a way round. No drawing here (view.js).
//
// Metres, x to the right and z down the map, 0,0 in the middle. The map is the same turned half round, so both sides
// have the same ways to go. Rocks are circles, and too tall to see or shoot over; the ground's height is only for the eye
// and for a buggy to jump off.

export const HX = 60, HZ = 44;            // half the map's width and depth
export const PAD = { x: -46, z: 30 };     // the crew's landing pad

// [x, z, radius], one half; the other is the same turned round
const HALF = [
  [-30, 8, 5], [-26, 2, 4.5], [-24, -5, 4], [-8, 14, 4], [-2, 18, 4.5], [-14, 35, 4.5], [-44, -10, 4], [-38, -15, 3.5], [-6, -4, 3],
];
export const ROCKS = [[0, 0, 5], ...HALF, ...HALF.map(([x, z, r]) => [-x, -z, r])].map(([x, z, r]) => ({ x, z, r }));
// Mounds to drive over: [x, z, height, width]
const MOUNDS = [[-36, 24, 1.7, 5], [-16, 24, 2.1, 5], [-15, 5, 1.8, 5], [-34, -26, 2, 6]].flatMap(([x, z, h, w]) => [[x, z, h, w], [-x, -z, h, w]]);

export function height(x, z) {
  let y = Math.sin(x * 0.11 + z * 0.05) * 0.35 + Math.sin(z * 0.13 - x * 0.07) * 0.35;
  for (const [mx, mz, h, w] of MOUNDS) { const d = ((x - mx) ** 2 + (z - mz) ** 2) / (w * w); if (d < 6) y += h * Math.exp(-d); }
  const out = Math.max(Math.abs(x) - HX, Math.abs(z) - HZ, 0);      // past the edge the ground climbs: cliffs all round
  return y + (out > 0 ? Math.min(16, out * 2.2) + Math.sin(x * 0.4) * Math.sin(z * 0.37) * Math.min(2, out * 0.4) : 0);
}

// ---------------------------------------------------------------- walking and seeing

// Moves p out of the rocks and back onto the map. True if it had to.
export function keepOff(p, r) {
  let hit = false;
  for (const o of ROCKS) {
    const dx = p.x - o.x, dz = p.z - o.z, min = o.r + r, d2 = dx * dx + dz * dz;
    if (d2 >= min * min) continue;
    const d = Math.sqrt(d2) || 0.01;
    p.x = o.x + (d2 ? dx / d : 1) * min; p.z = o.z + dz / d * min;
    hit = true;
  }
  const x = Math.max(r - HX, Math.min(HX - r, p.x)), z = Math.max(r - HZ, Math.min(HZ - r, p.z));
  if (x !== p.x || z !== p.z) { p.x = x; p.z = z; hit = true; }
  return hit;
}

// How far along a line from a to b (0..1) the first rock is, each rock `wide` metres wider; 1 when nothing is in the way.
export function firstRock(ax, az, bx, bz, wide = 0) {
  const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz;
  let first = 1;
  if (len2 < 1e-6) return first;
  for (const o of ROCKS) {
    const fx = ax - o.x, fz = az - o.z, R = o.r + wide;
    const b = fx * dx + fz * dz, c = fx * fx + fz * fz - R * R;
    if (c <= 0) { if (b < 0) return 0; continue; }      // (already against it: only going further in is blocked)
    const disc = b * b - len2 * c;
    if (disc <= 0) continue;
    const t = (-b - Math.sqrt(disc)) / len2;
    if (t >= 0 && t < first) first = t;
  }
  return first;
}
export const clear = (ax, az, bx, bz, wide = 0) => firstRock(ax, az, bx, bz, wide) >= 1;

// ---------------------------------------------------------------- the way round (a flow field)
// For one place to go: which way to walk from every square of the map. Everyone going there uses the same one, so sixty
// units cost little more than one. Made when first asked for, and the last few are kept.

const CELL = 2, NX = HX * 2 / CELL, NZ = HZ * 2 / CELL, ROOM = 1.6;
const cellOf = (x, z) => Math.max(0, Math.min(NZ - 1, Math.floor((z + HZ) / CELL))) * NX + Math.max(0, Math.min(NX - 1, Math.floor((x + HX) / CELL)));
const midX = (c) => (c % NX + 0.5) * CELL - HX, midZ = (c) => (Math.floor(c / NX) + 0.5) * CELL - HZ;
const shut = new Uint8Array(NX * NZ);
for (let c = 0; c < NX * NZ; c++) shut[c] = ROCKS.some((o) => Math.hypot(midX(c) - o.x, midZ(c) - o.z) < o.r + ROOM) ? 1 : 0;

const AROUND = [[1, 0, 10], [-1, 0, 10], [0, 1, 10], [0, -1, 10], [1, 1, 14], [1, -1, 14], [-1, 1, 14], [-1, -1, 14]];
const FAR = 65535;

function openNear(c) {               // the nearest square one can stand in
  if (!shut[c]) return c;
  let best = c, d = Infinity;
  for (let i = 0; i < shut.length; i++) if (!shut[i]) { const e = (midX(i) - midX(c)) ** 2 + (midZ(i) - midZ(c)) ** 2; if (e < d) { d = e; best = i; } }
  return best;
}

function build(goal) {
  const cost = new Uint16Array(NX * NZ).fill(FAR), next = new Int16Array(NX * NZ).fill(-1);
  // Dijkstra, with a list of squares for each cost (steps are 10 or 14)
  const lists = [[goal]];
  cost[goal] = 0; next[goal] = goal;
  for (let at = 0; at < lists.length; at++) for (const c of lists[at] || []) {
    if (cost[c] !== at) continue;
    const cx = c % NX, cz = (c / NX) | 0;
    for (const [dx, dz, step] of AROUND) {
      const x = cx + dx, z = cz + dz;
      if (x < 0 || z < 0 || x >= NX || z >= NZ) continue;
      const n = z * NX + x;
      if (shut[n] || (dx && dz && (shut[cz * NX + x] || shut[z * NX + cx]))) continue;       // (not through a corner)
      if (at + step < cost[n]) { cost[n] = at + step; next[n] = c; (lists[at + step] ||= []).push(n); }
    }
  }
  return next;
}

const ways = new Map();               // goal square -> field, the last used at the end
let made = 0;
export const newStep = () => { made = 0; };

// Which way to walk from (x, z) to (gx, gz): { x, z } of length 1, or null: there. Past a few new ways in one step the
// rest wait for the next (they walk on as they were).
export function wayTo(x, z, gx, gz, wide = 1.2) {
  const dx = gx - x, dz = gz - z, d = Math.hypot(dx, dz);
  if (d < 0.05) return null;
  if (clear(x, z, gx, gz, wide)) return { x: dx / d, z: dz / d };
  const goal = openNear(cellOf(gx, gz));
  let next = ways.get(goal);
  if (next) ways.delete(goal);
  else { if (made >= 3) return undefined; made++; next = build(goal); }
  ways.set(goal, next);
  if (ways.size > 40) ways.delete(ways.keys().next().value);
  let c = openNear(cellOf(x, z));
  // the furthest of the next squares that can be walked to straight: smooth, not along the squares
  let to = next[c] < 0 ? c : next[c];
  for (let i = 0; i < 6 && next[to] >= 0 && next[to] !== to; i++) { if (!clear(x, z, midX(next[to]), midZ(next[to]), wide)) break; to = next[to]; }
  const ex = midX(to) - x, ez = midZ(to) - z, e = Math.hypot(ex, ez) || 1;
  return { x: ex / e, z: ez / e };
}
export const reachable = (x, z, gx, gz) => build(openNear(cellOf(gx, gz)))[openNear(cellOf(x, z))] >= 0;
