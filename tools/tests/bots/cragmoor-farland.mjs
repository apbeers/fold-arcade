// Distant land (games/cragmoor/farland.js, farsample.js): the far land is made of big blocks sampled from the
// world's own generator. Their heights match the ground the chunks are really made with (several seeds),
// sampling never changes what generates, every face is a flat
// block face on its big block's grid (nothing slopes), no gap shows between big blocks, between tiles of one
// size or of two sizes, the tiles reach the distance asked in few batches without overlapping, a changed
// chunk's real heights are used, only the tiles in view are drawn, and the costs (triangles, memory, time to
// build a tile in the worker) stay in budget.
//
//   node tools/tests/bots/cragmoor-farland.mjs

import { createHash } from 'node:crypto';
import { check, done } from '../lib/kit-stub.mjs';
import { generateChunk, column } from '../../../games/cragmoor/gen.js';
import { B, BLOCKS, CHUNK, HEIGHT } from '../../../games/cragmoor/defs.js';
import { sampleTile, farTiles, farEdges, farPlan, farCell, farStep, farSkirt, joinTiles, farRun, FAR_UNIT, FAR_EDGE, FAR_CHUNKS, FAR_MIN, WATER_TOP, WATER_LEVEL } from '../../../games/cragmoor/farsample.js';

const cpuMs = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };

const IDX = (x, y, z) => x + z * CHUNK + y * CHUNK * CHUNK;
const hash = (ch) => createHash('sha256').update(Buffer.from(ch.blocks.buffer)).update(Buffer.from(ch.meta.buffer)).digest('hex').slice(0, 16);
// A column's top block in a generated chunk, as the far land means it: ground or water, not trees or plants.
const SKIP = new Set([B.ashleaves, B.pineleaves, B.ashlog, B.pinelog, B.cactus, B.hive]);
function realTop(ch, x, z) {
  for (let y = HEIGHT - 1; y > 0; y--) {
    const id = ch.blocks[IDX(x, y, z)];
    if (!id) continue;
    const b = BLOCKS[id];
    if (SKIP.has(id) || (b?.shape && b.shape !== 'cube' && b.shape !== 'liquid')) continue;
    return y;
  }
  return 0;
}
// A tile's quads: [{ f (face 0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z), s, v: [[x, y, z] x 4] }], in blocks, tile-local.
function quadsOf(m) {
  const out = [];
  for (let q = 0; q < m.quads; q++) {
    const v = [];
    for (let k = 0; k < 4; k++) { const o = q * 16 + k * 4; v.push([m.pos[o] / FAR_UNIT, m.pos[o + 1] / FAR_UNIT, m.pos[o + 2] / FAR_UNIT]); }
    const w = m.pos[q * 16 + 3];
    out.push({ f: w & 7, s: 2 ** (w >> 3), v });
  }
  return out;
}
const AXIS = [0, 0, 1, 1, 2, 2];

// ---------------------------------------------------------------- heights match the real chunks
for (const seed of [12345, 777, 4242]) {
  let n = 0, near = 0, worst = 0, tops = 0, topsOk = 0;
  const cache = new Map();
  for (const [x0, z0] of [[-320, 128], [896, -640], [2560, 2112]]) {
    const t = sampleTile(seed, x0, z0, 64), s = t.s, vs = t.v;
    for (let j = 0; j < t.n; j += 3) for (let i = 0; i < t.n; i += 3) {
      const wx = x0 + i * s + s / 2, wz = z0 + j * s + s / 2, cx = Math.floor(wx / CHUNK), cz = Math.floor(wz / CHUNK);
      const key = cx + ',' + cz;
      if (!cache.has(key)) cache.set(key, generateChunk(seed, cx, cz));
      const real = realTop(cache.get(key), wx - cx * CHUNK, wz - cz * CHUNK), far = t.ground[i + j * t.n];
      const d = Math.abs(real - far);
      n++; if (d <= 2) near++;
      worst = Math.max(worst, d);
      // the big block's top: the ground's top stepped to the big block's grid (or the water's surface, or forest)
      const c = column(seed, wx, wz), wl = WATER_LEVEL, T = t.tops[i + j * t.n];
      tops++;
      if (Math.abs(T - (wl + WATER_TOP)) < 1e-6 || Math.abs(T - Math.max(Math.round((c.h + 1) / vs) * vs, wl + 1)) < 1e-6) topsOk++;
    }
  }
  // ruins and hamlets build on the ground here and there; the land itself must match
  check(`seed ${seed}: far land's heights match the real ground`, near / n >= 0.9, `${near}/${n} within 2 blocks, worst ${worst}`);
  check(`seed ${seed}: big blocks' tops are the ground stepped to their grid`, topsOk === tops, `${topsOk}/${tops}`);
}

// ---------------------------------------------------------------- reading the land never changes it
{
  const seed = 4242;
  const before = [[0, 0], [37, -12], [-80, 51]].map(([cx, cz]) => hash(generateChunk(seed, cx, cz)));
  for (let i = 0; i < 6; i++) sampleTile(seed, i * 704 - 2048, 320 - i * 448, 64 << (i % 4));
  const after = [[0, 0], [37, -12], [-80, 51]].map(([cx, cz]) => hash(generateChunk(seed, cx, cz)));
  check('sampling the far land leaves the chunks as they were', before.join() === after.join());
}

// ---------------------------------------------------------------- blocks: every face flat and on its grid
{
  const seed = 12345;
  let bad = 0, offGrid = 0, faces = 0, steps = 0;
  const sizes = [64, 128, 256, 512, 1024, 2048];
  for (const [n, size] of sizes.entries()) {
    const x0 = n * 2048 - 4096, z0 = 1024 - n * 1024, m = sampleTile(seed, x0, z0, size, {}, null, 15 | FAR_CHUNKS), s = farCell(size), vs = farStep(s);
    for (const q of quadsOf(m)) {
      faces++;
      if (q.s !== s) bad++;
      const ax = AXIS[q.f], other = [0, 1, 2].filter((a) => a !== ax);
      // flat: the 4 corners share the face's plane; a rectangle: each of the other two coordinates takes 2 values
      if (!q.v.every((p) => p[ax] === q.v[0][ax])) bad++;
      for (const a of other) if (new Set(q.v.map((p) => p[a])).size !== 2) bad++;
      // on the grid: x and z on the big blocks' lines, heights on their steps (or the water's, the shore's)
      for (const p of q.v) {
        if (p[0] % s || p[2] % s) offGrid++;
        const y = p[1], frac = ((y % 1) + 1) % 1;
        if (frac && Math.abs(frac - WATER_TOP) > 1e-6) offGrid++;
        else if (!frac && y % vs) steps++;
      }
    }
  }
  check(`big blocks: ${faces} faces, every one flat, square to the axes, none sloped`, faces > 1000 && !bad, `${bad} bad`);
  check('big blocks: every corner on its big block\'s grid', !offGrid, `${offGrid} off the grid`);
  check('big blocks: heights step by the big block\'s size (shores and water aside)', steps < faces * 0.15, `${steps} corners off their step`);
}

// ---------------------------------------------------------------- no gaps
// Is the side of the column (x or z = plane, along a0..a1) from y0 to y1 closed by walls facing `face`?
function closed(quads, face, plane, a0, a1, y0, y1) {
  if (y1 <= y0) return true;
  const ax = AXIS[face], al = ax === 0 ? 2 : 0;
  const spans = [];
  for (const q of quads) {
    if (q.f !== face || q.v[0][ax] !== plane) continue;
    const lo = Math.min(...q.v.map((p) => p[al])), hi = Math.max(...q.v.map((p) => p[al]));
    if (lo <= a0 && hi >= a1) spans.push([Math.min(...q.v.map((p) => p[1])), Math.max(...q.v.map((p) => p[1]))]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  let y = y0;
  for (const [lo, hi] of spans) { if (lo > y + 1e-6) break; y = Math.max(y, hi); }
  return y >= y1 - 1e-6;
}
// Between two side-by-side columns of big blocks (a's top Ta, b's Tb; a's side faces +face toward b), the
// higher one's wall must close the step. qa, qb: the tiles' quads in world coordinates.
function gaps(qa, qb, Ta, Tb, face, plane, a0, a1) {
  if (Ta > Tb) return closed(qa, face, plane, a0, a1, Tb, Ta) ? 0 : 1;
  if (Tb > Ta) return closed(qb, face ^ 1, plane, a0, a1, Ta, Tb) ? 0 : 1;
  return 0;
}
const world = (m, x0, z0) => quadsOf(m).map((q) => ({ ...q, v: q.v.map(([x, y, z]) => [x + x0, y, z + z0]) }));
{
  const seed = 12345;
  // inside a tile, and across the edge of two tiles of one size (no walls hang down there: they don't need to)
  const a = sampleTile(seed, 0, 0, 64), b = sampleTile(seed, 64, 0, 64), qa = world(a, 0, 0), qb = world(b, 64, 0);
  let inside = 0, across = 0, steps = 0;
  for (let j = 0; j < a.n; j++) for (let i = 0; i < a.n - 1; i++) {
    const Ta = a.tops[i + j * a.n], Tb = a.tops[i + 1 + j * a.n];
    if (Ta !== Tb) steps++;
    inside += gaps(qa, qa, Ta, Tb, 0, (i + 1) * a.s, j * a.s, (j + 1) * a.s);
  }
  for (let j = 0; j < a.n; j++) across += gaps(qa, qb, a.tops[a.n - 1 + j * a.n], b.tops[j * b.n], 0, 64, j * a.s, (j + 1) * a.s);
  check(`no gap between big blocks (${steps} steps in a tile)`, steps > 50 && !inside, `${inside} open`);
  check('no gap where two tiles of one size meet', !across, `${across} open`);
  // a finer tile beside a coarser one: both hang their walls down that side, so the step closes either way
  const f = sampleTile(seed, 128, 0, 64, {}, null, FAR_EDGE[0]), c = sampleTile(seed, 192, 0, 128, {}, null, FAR_EDGE[1]);
  const qf = world(f, 128, 0), qc = world(c, 192, 0);
  let mixed = 0;
  for (let j = 0; j < f.n; j++) mixed += gaps(qf, qc, f.tops[f.n - 1 + j * f.n], c.tops[Math.floor(j * f.s / c.s) * c.n], 0, 192, j * f.s, (j + 1) * f.s);
  check('no gap where a finer tile meets a coarser one', !mixed, `${mixed} open`);
  // along the chunk lines next to the loaded land, walls hang down below both sides' tops
  const e = sampleTile(seed, 256, 0, 64, {}, null, FAR_CHUNKS), qe = world(e, 256, 0);
  let short = 0, lines = 0;
  for (let j = 0; j < e.n; j++) for (let i = 0; i < e.n - 1; i++) {
    const x = 256 + (i + 1) * e.s;
    if (x % CHUNK) continue;
    lines++;
    const Ta = e.tops[i + j * e.n], Tb = e.tops[i + 1 + j * e.n], low = Math.min(Ta, Tb) - farSkirt(e.s);
    if (!closed(qe, 0, x, j * e.s, (j + 1) * e.s, low, Ta) || !closed(qe, 1, x, j * e.s, (j + 1) * e.s, low, Tb)) short++;
  }
  check(`walls hang down along the chunk lines near you (${lines} places)`, lines > 0 && !short, `${short} short`);
}

// ---------------------------------------------------------------- the tiles: reach, count, no overlaps
for (const dist of [512, 1024, 2048]) {
  const px = 137.5, pz = -911.2, tiles = farTiles(px, pz, dist);
  let missing = 0, overlap = 0;
  for (let k = 0; k < 600; k++) {
    const a = k * 2.399, r = Math.sqrt((k + 0.5) / 600) * dist * 0.98, x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r;
    const inside = tiles.filter((t) => x >= t.x0 && x < t.x0 + t.size && z >= t.z0 && z < t.z0 + t.size).length;
    if (!inside) missing++;
    if (inside > 1) overlap++;
  }
  const here = tiles.filter((t) => Math.max(t.x0 - px, 0, px - t.x0 - t.size) < 1 && Math.max(t.z0 - pz, 0, pz - t.z0 - t.size) < 1);
  const batches = farPlan(px, pz, dist, 64);
  check(`${dist} blocks: the tiles cover it all once`, !missing && !overlap, `${missing} missing, ${overlap} twice`);
  check(`${dist} blocks: few meshes (${batches.length} batches of ${tiles.length} tiles)`, batches.length <= 20);
  check(`${dist} blocks: the smallest big blocks where you are`, here.length === 1 && here[0].size === FAR_MIN && farCell(FAR_MIN) === 2);
  // a side meeting another size of tile is marked, and only then
  const edged = farEdges(tiles);
  let wrong = 0;
  for (const t of edged) for (let side = 0; side < 4; side++) {
    const x = side === 0 ? t.x0 + t.size + 1 : side === 1 ? t.x0 - 1 : t.x0 + 1, z = side === 2 ? t.z0 + t.size + 1 : side === 3 ? t.z0 - 1 : t.z0 + 1;
    const nb = edged.find((u) => x >= u.x0 && x < u.x0 + u.size && z >= u.z0 && z < u.z0 + u.size);
    if (nb && nb.size !== t.size && !(t.flags & FAR_EDGE[side])) wrong++;
  }
  check(`${dist} blocks: tiles know which sides meet another size`, !wrong, `${wrong} unmarked`);
}

// ---------------------------------------------------------------- a changed chunk's real heights
{
  const seed = 12345;
  const plain = sampleTile(seed, 576, 640, 64);
  const built = sampleTile(seed, 576, 640, 64, {}, new Map([['600,640', 120]]));
  const k = (600 - 576) / 2 + ((640 - 640) / 2) * 32;
  check('a tower someone built shows in the far land', built.tops[k] === 122 && plain.tops[k] < 110, `${plain.tops[k]} -> ${built.tops[k]}`);
}

// ---------------------------------------------------------------- only the tiles in view are drawn
// A batch's tiles go round you in order (joinTiles with where you are), so those in view are one run of its
// quads, or two for the batch round you (farRun): looking each way, every tile in view is in what's drawn, and
// much less than all of it is.
{
  const seed = 12345, px = 100, pz = 100;
  const batches = farPlan(px, pz, 1024, 64).map((b) => {
    const list = b.tiles.map((t) => ({ m: sampleTile(seed, t.x0, t.z0, t.size, {}, null, t.flags), x0: t.x0, z0: t.z0, size: t.size }));
    return { ...joinTiles(list, b.bx, b.bz, [px, pz]), round: px >= b.bx && px < b.bx + b.size && pz >= b.bz && pz < b.bz + b.size, all: list.reduce((n, t) => n + t.m.quads, 0) };
  });
  let missed = 0, kept = 0, worst = 0, total = 0, runs2 = 0;
  for (const b of batches) { total += b.quads; kept += b.all === b.quads ? 1 : 0; }
  for (let d = 0; d < 16; d++) {
    const a = d * Math.PI / 8, fx = Math.cos(a), fz = Math.sin(a);
    // in view: a corner or the middle of the tile within 50 degrees of where you look, or the tile round you
    const inView = (x0, z0, size) => (px >= x0 && px < x0 + size && pz >= z0 && pz < z0 + size) ||
      [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5]].some(([u, v]) => { const x = x0 + u * size - px, z = z0 + v * size - pz, l = Math.hypot(x, z); return (x * fx + z * fz) / l > Math.cos(50 * Math.PI / 180); });
    let drawn = 0;
    for (const b of batches) {
      const n = b.parts.length / 7, seen = new Uint8Array(n);
      for (let i = 0; i < n; i++) seen[i] = inView(b.parts[i * 7 + 2], b.parts[i * 7 + 3], b.parts[i * 7 + 4]) ? 1 : 0;
      const runs = farRun(b.parts, seen, b.round).slice(0, b.round ? 2 : 1);
      if (runs.length > 1) runs2++;
      for (const [q0, q1] of runs) drawn += q1 - q0;
      for (let i = 0; i < n; i++) if (seen[i] && b.parts[i * 7 + 1] > b.parts[i * 7] && !runs.some(([q0, q1]) => b.parts[i * 7] >= q0 && b.parts[i * 7 + 1] <= q1)) missed++;
    }
    worst = Math.max(worst, drawn / total);
  }
  check('the tiles in view are always drawn, looking every way', missed === 0 && kept === batches.length, `${missed} missed; ${runs2} views drew a batch in two runs`);
  check(`looking any way, at most ${Math.round(worst * 100)}% of the far land is drawn`, worst < 0.7);
}

// ---------------------------------------------------------------- costs: triangles, memory, time
{
  let worst = { tris: 0 }, worstVery = { tris: 0 };
  for (const [seed, px, pz] of [[12345, 100, 100], [777, -1500, 900], [31337, 2600, -400]]) {
    for (const dist of [1024, 2048]) {
      let quads = 0;
      for (const b of farPlan(px, pz, dist, 64)) {
        const list = b.tiles.map((t) => ({ m: sampleTile(seed, t.x0, t.z0, t.size, {}, null, t.flags), x0: t.x0, z0: t.z0 }));
        quads += joinTiles(list, b.bx, b.bz).quads;
      }
      const r = { tris: quads * 2, mb: quads * 48 / 1e6, where: `seed ${seed}` };
      if (dist === 1024 && r.tris > worst.tris) worst = r;
      if (dist === 2048 && r.tris > worstVery.tris) worstVery = r;
    }
  }
  // the whole ring round you (about half is in view at once: browser/cragmoor-farland.cjs counts what's drawn)
  check(`Far: ${Math.round(worst.tris / 1000)}k triangles, ${worst.mb.toFixed(1)} MB all round (${worst.where})`, worst.tris < 180000 && worst.mb < 4.5);
  check(`Very far: ${Math.round(worstVery.tris / 1000)}k triangles, ${worstVery.mb.toFixed(1)} MB all round (${worstVery.where})`, worstVery.tris < 230000 && worstVery.mb < 5.5);
  for (const seed of [31337, 12345]) {
    sampleTile(seed, -5120, 0, 64);
    const t0 = cpuMs();
    for (let i = 0; i < 12; i++) sampleTile(seed, i * 512 - 2048, i * 256, 64 << (i % 6), {}, null, i % 2 ? 15 | FAR_CHUNKS : 0);
    const per = (cpuMs() - t0) / 12;
    check(`seed ${seed}: a far tile builds in ${per.toFixed(1)} ms (under 15)`, per < 15);
  }
}

done();
