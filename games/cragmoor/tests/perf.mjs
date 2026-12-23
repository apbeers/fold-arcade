// Cragmoor's performance budgets, in plain Node: what a frame's simulation costs, quiet and with a crowd of
// creatures and a thunderstorm; what a chunk costs to make and to light and mesh; a chunk's triangles (faces
// alike joined, mesh.js) and its bytes a vertex for the GPU. Times are CPU time (cpuMs: other tests running
// alongside don't count, but a crowded machine is slower too: a chunk's times are taken beside a fixed piece of work, and
// told as on a machine that does that in YARD ms), and the budgets sit well above today's numbers: a check that fails here means
// something got several times slower. The 3D view's own budgets: games/cragmoor/tests/slow/perf.cjs.
//
//   node games/cragmoor/tests/perf.mjs
import { check, done } from '../../../tools/tests/lib/kit-stub.mjs';
import { startGame, run, flatSpot, SEED } from './lib/cragmoor.mjs';
import { generateChunk } from '../gen.js';
import { meshChunk } from '../mesh.js';

const cpuMs = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const g = await startGame({ land: 'real' }), d = g.debug, S = () => d.S;
run(g, 2);
const spot = flatSpot(d);
const [X, Y, Z] = spot;
const report = [];
const YARD = 13, field = new Uint8Array(1 << 18), heap = new Int32Array(1 << 16);
function yard() {          // the fixed work: look round in a field of bytes and write down, as lighting and meshing do
  const t0 = cpuMs();
  let n = 0;
  for (let r = 0; r < 12; r++) for (let i = 600; i < field.length - 600; i++) { const v = field[i - 1] + field[i + 1] + field[i - 16] + field[i + 16] + field[i - 512] + field[i + 512]; if (v < 7) heap[n++ & 0xffff] = i; field[i] = (v + r) & 15; }
  return cpuMs() - t0;
}
for (let i = 0; i < 5; i++) yard();
// ms of CPU for fn(), as on a machine that does the yard in YARD ms
function fairMs(fn) { const a = yard(), t0 = cpuMs(); fn(); const t = cpuMs() - t0; return t * YARD / ((a + yard()) / 2); }
// ms of CPU per frame (one update at 60 a second), the mean of `n` frames after a warm-up (a mean, not a
// middle: creatures and the world do some of their work a few times a second, which the middle would miss)
function frameMs(n = 180) {
  run(g, 0.5);
  const t0 = cpuMs();
  for (let i = 0; i < n; i++) g.game.update(1 / 60, g.k);
  return (cpuMs() - t0) / n;
}

// ---------------------------------------------------------------- simulation per frame
{
  d.setWeather('clear', { now: true });
  S().mobs.length = 0;
  const quiet = frameMs();
  // 60 farm animals and 20 monsters round the player, in a thunderstorm at night
  S().setMode('survival');
  d.setTime(0.9);
  d.setWeather('storm', { now: true });
  const kinds = ['cow', 'sheep', 'hen', 'pig', 'tusker', 'horse'];
  for (let i = 0; i < 60; i++) S().mobs.push(d.spawnMob(kinds[i % kinds.length], X - 10 + (i % 10) * 2, Y + 1, Z - 10 + Math.floor(i / 10) * 3));
  for (let i = 0; i < 20; i++) S().mobs.push(d.spawnMob(i % 2 ? 'shambler' : 'skitter', X + 20 + (i % 5) * 2, Y + 1, Z + 20 + Math.floor(i / 5) * 2));
  const crowd = frameMs();
  report.push(`a frame's simulation: quiet ${quiet.toFixed(2)} ms, 80 creatures in a storm at night ${crowd.toFixed(2)} ms`);
  check('a quiet frame\'s simulation costs under 1.5 ms', quiet < 1.5, `${quiet.toFixed(2)} ms`);
  check('80 creatures in a storm: a frame\'s simulation under 4 ms', crowd < 4, `${crowd.toFixed(2)} ms`);
  S().mobs.length = 0;
  d.setWeather('clear', { now: true });
  S().setMode('peaceful');
}

// ---------------------------------------------------------------- chunks: making and meshing
{
  const gen = [], mesh = [], tris = [], plain = [], bytes = [];
  for (let i = 0; i < 24; i++) {
    const cx = 40 + i * 3, cz = -20;
    let c, m;
    gen.push(fairMs(() => { c = generateChunk(SEED, cx, cz); }));
    const around = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) around.push(dx || dz ? generateChunk(SEED, cx + dx, cz + dz).blocks : c.blocks.slice());
    mesh.push(fairMs(() => { m = meshChunk(around, c.meta); }));
    tris.push((m.solid.index.length + m.water.index.length) / 3);
    const p0 = meshChunk(around, c.meta, { greedy: false });
    plain.push((p0.solid.index.length + p0.water.index.length) / 3);
    const verts = m.solid.tile.length + m.water.tile.length;
    if (verts) bytes.push(['solid', 'water'].reduce((n, k) => n + ['pos', 'uv', 'tile', 'light', 'normal'].reduce((q, a) => q + m[k][a].byteLength, 0), 0) / verts);
  }
  report.push(`(the yard takes ${median([1, 2, 3, 4, 5].map(yard)).toFixed(1)} ms here)`);
  report.push(`a chunk made in ${median(gen).toFixed(1)} ms, meshed and lit in ${median(mesh).toFixed(1)} ms (middles of 24)`);
  check('a chunk is made in under 15 ms (the middle of 24)', median(gen) < 15, `${median(gen).toFixed(1)} ms`);
  check('a chunk is lit and meshed in under 20 ms (the middle of 24)', median(mesh) < 20, `${median(mesh).toFixed(1)} ms`);
  // greedy meshing and packed vertices (mesh.js): a chunk's triangles and its bytes a vertex for the GPU
  report.push(`a chunk's mesh: ${median(tris)} triangles (the middle of 24; ${median(plain)} face by face), ${Math.max(...bytes)} bytes a vertex`);
  check('a chunk\'s mesh stays under 5000 triangles, faces alike joined: 7% fewer at least', median(tris) < 5000 && median(tris) < median(plain) * 0.93, `${median(tris)}, ${median(plain)} face by face`);
  check('a chunk\'s vertices are packed: 19 bytes each (they were 27)', Math.max(...bytes) <= 19, `${Math.max(...bytes)}`);
}

for (const l of report) console.log(`  ${l}`);
done();
