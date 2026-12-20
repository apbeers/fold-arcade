// Distant land (games/cragmoor/farland.js, farsample.js): the far tiles sampled from the world's own generator
// match the ground the chunks are really made with (land 3, the bots' land; land 4, every new world's; and
// land 1), sampling never changes what generates, the tiles reach the distance asked with few meshes and
// without overlapping, the edges of neighbouring tiles meet, a changed chunk's real heights are used, and a
// tile is quick enough to sample in the far-land worker.
//
//   node tools/tests/bots/cragmoor-farland.mjs

import { createHash } from 'node:crypto';
import { check, done, cpuMs } from '../lib/kit-stub.mjs';
import { generateChunk, setGen } from '../../../games/cragmoor/gen.js';
import { B, BLOCKS, CHUNK, HEIGHT, isLeaves } from '../../../games/cragmoor/defs.js';
import { sampleTile, farTiles, farIndex, FAR_N, FAR_VERTS, FAR_PERIM, farSink } from '../../../games/cragmoor/farsample.js';

const IDX = (x, y, z) => x + z * CHUNK + y * CHUNK * CHUNK;
const hash = (ch) => createHash('sha256').update(Buffer.from(ch.blocks.buffer)).update(Buffer.from(ch.meta.buffer)).digest('hex').slice(0, 16);
// A column's top block in a generated chunk, as the far land means it: ground or water, not trees, plants or snow layers.
const LOGS = new Set(Object.values(BLOCKS).filter((b) => b && /log$/.test(b.key || '')).map((b) => b.id));
function realTop(ch, x, z) {
  for (let y = HEIGHT - 1; y > 0; y--) {
    const id = ch.blocks[IDX(x, y, z)];
    if (!id) continue;
    const b = BLOCKS[id];
    if (isLeaves(id) || LOGS.has(id) || b?.shape === 'cross' || id === B.snowlayer || id === B.vine || b?.solid === false && id !== B.water && id !== B.ice && id !== B.lava) continue;
    return y;
  }
  return 0;
}

// ---------------------------------------------------------------- heights match the real chunks
for (const [land, seed] of [[3, 12345], [4, 12345], [4, 777], [1, 12345]]) {
  setGen(seed, land);
  const g = land === 1 ? null : land;
  let n = 0, near = 0, worst = 0;
  const cache = new Map();
  for (const [x0, z0] of [[-300, 140], [900, -620], [2600, 2100]]) {
    const t = sampleTile(seed, g, x0, z0, 8);
    for (let j = 0; j <= FAR_N; j += 3) for (let i = 0; i <= FAR_N; i += 3) {
      const wx = x0 + i * 8, wz = z0 + j * 8, cx = Math.floor(wx / CHUNK), cz = Math.floor(wz / CHUNK);
      const key = cx + ',' + cz;
      if (!cache.has(key)) cache.set(key, generateChunk(seed, cx, cz, g));
      const real = realTop(cache.get(key), wx - cx * CHUNK, wz - cz * CHUNK), far = t.ground[i + j * (FAR_N + 1)];
      const d = Math.abs(real - far);
      n++; if (d <= 2) near++;
      worst = Math.max(worst, d);
    }
  }
  // places and towns level or build on the ground here and there; the land itself must match
  check(`land ${land} (seed ${seed}): far land's heights match the real ground`, near / n >= 0.9, `${near}/${n} within 2 blocks, worst ${worst}`);
}

// ---------------------------------------------------------------- reading the land never changes it
for (const land of [1, 3, 4]) {
  const seed = 4242, g = land === 1 ? null : land;
  setGen(seed, land);
  const before = [[0, 0], [37, -12], [-80, 51]].map(([cx, cz]) => hash(generateChunk(seed, cx, cz, g)));
  for (let i = 0; i < 6; i++) sampleTile(seed, g, i * 700 - 2000, 300 - i * 450, 8 << (i % 4));
  const after = [[0, 0], [37, -12], [-80, 51]].map(([cx, cz]) => hash(generateChunk(seed, cx, cz, g)));
  check(`land ${land}: sampling the far land leaves the chunks as they were`, before.join() === after.join());
}

// ---------------------------------------------------------------- the tiles: reach, count, no overlaps
for (const dist of [512, 1024, 2048]) {
  const px = 137.5, pz = -911.2, tiles = farTiles(px, pz, dist, 0.8);
  let missing = 0, overlap = 0;
  for (let k = 0; k < 600; k++) {
    const a = k * 2.399, r = Math.sqrt((k + 0.5) / 600) * dist * 0.98, x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r;
    const inside = tiles.filter((t) => x >= t.x0 && x < t.x0 + t.size && z >= t.z0 && z < t.z0 + t.size).length;
    if (!inside) missing++;
    if (inside > 1) overlap++;
  }
  const near = tiles.filter((t) => Math.max(t.x0 - px, 0, px - t.x0 - t.size) < 1 && Math.max(t.z0 - pz, 0, pz - t.z0 - t.size) < 1);
  check(`${dist} blocks: the tiles cover it all once`, !missing && !overlap, `${missing} missing, ${overlap} twice`);
  check(`${dist} blocks: few meshes (${tiles.length})`, tiles.length <= 60);
  check(`${dist} blocks: finest detail where you are`, near.length === 1 && near[0].size === 256);
}

// ---------------------------------------------------------------- the edges meet
{
  const seed = 12345; setGen(seed, 3);
  const a = sampleTile(seed, 3, 0, 0, 8), b = sampleTile(seed, 3, 256, 0, 8), c = sampleTile(seed, 3, 256, 256, 16);
  const W = FAR_N + 1;
  let same = true, coarse = true;
  for (let j = 0; j <= FAR_N; j++) if (a.pos[(FAR_N + j * W) * 3 + 1] !== b.pos[(j * W) * 3 + 1]) same = false;     // a's east edge, b's west
  for (let i = 0; i <= FAR_N; i += 2) if (b.ground[i + FAR_N * W] !== c.ground[i / 2]) coarse = false;            // b's south edge, c's north (every other)
  check('neighbouring tiles share their edge heights', same);
  check('a coarser neighbour meets every other vertex', coarse);
  const idx = farIndex();
  check('the shared triangles use only the tile\'s vertices', Math.max(...idx) === FAR_VERTS + FAR_PERIM - 1 && idx.length === (FAR_N * FAR_N * 2 + FAR_PERIM * 2) * 3);
  const skirtLow = [...Array(FAR_PERIM).keys()].every((k) => a.pos[(FAR_VERTS + k) * 3 + 1] < a.ymax);
  check('the skirt hangs below the edge', skirtLow);
}

// ---------------------------------------------------------------- a changed chunk's real heights
{
  const seed = 12345; setGen(seed, 3);
  const plain = sampleTile(seed, 3, 512, 512, 8);
  const known = new Map([['600,640', 120]]);
  const built = sampleTile(seed, 3, 512, 512, 8, {}, known);
  const v = (600 - 512) / 8 + ((640 - 512) / 8) * (FAR_N + 1);
  check('a tower someone built shows in the far land', Math.abs(built.pos[v * 3 + 1] - (121 - farSink(8))) < 0.01 && plain.pos[v * 3 + 1] < 110);
}

// ---------------------------------------------------------------- quick enough for the worker
{
  const seed = 31337;
  for (const land of [3, 4]) {
    setGen(seed, land);
    sampleTile(seed, land, -5000, 0, 8);
    const t0 = cpuMs();
    for (let i = 0; i < 8; i++) sampleTile(seed, land, i * 512 - 2000, i * 300, 8 << (i % 4));
    const per = (cpuMs() - t0) / 8;
    check(`land ${land}: a far tile samples in ${per.toFixed(1)} ms (under 40)`, per < 40);
  }
}

done();
