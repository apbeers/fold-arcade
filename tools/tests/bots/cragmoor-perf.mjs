// Cragmoor's performance budgets, in plain Node: what a frame's simulation costs with many creatures, a big
// fire and a town's people; what a chunk costs to make and mesh; that the scheduler times every system,
// defers the ones that may wait (and gives them the time they missed) and caps creatures by device tier.
// Times are CPU time (cpuMs: other tests running alongside don't count), the middle of many runs, and the
// budgets sit well above today's numbers: a check that fails here means something got several times
// slower. Every new per-frame system adds its numbers here (games/cragmoor/AGENTS.md → "Performance").
import { check, done, cpuMs } from '../lib/kit-stub.mjs';
import { startGame, run, flatSpot, levelGround, SEED, LAND } from '../lib/cragmoor.mjs';
import { generateChunk } from '../../../games/cragmoor/gen.js';
import { meshChunk } from '../../../games/cragmoor/mesh.js';
import { B } from '../../../games/cragmoor/defs.js';

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const g = await startGame(), d = g.debug, S = () => d.S;
run(g, 2);
const spot = flatSpot(d, { clear: 6 });
levelGround(d, spot, 12);
const [X, Y, Z] = spot;
const report = [];
// ms of CPU per frame (one update at 60 a second), the mean of `n` frames after a warm-up (a mean, not a
// middle: fire and villagers do their work in steps a few times a second, which the middle would miss)
function frameMs(n = 180) {
  run(g, 0.5);
  const t0 = cpuMs();
  for (let i = 0; i < n; i++) g.game.update(1 / 60, g.k);
  return (cpuMs() - t0) / n;
}

// ---------------------------------------------------------------- the scheduler
{
  const sch = d.sched, host = sch.systems('host'), frame = sch.systems('frame');
  const names = [...host, ...frame].map((s) => s.name);
  check('every system has a name, a budget and a tick, and no two share a name', [...host, ...frame].every((s) => s.name && s.budget > 0 && typeof s.tick === 'function') && new Set(names).size === names.length, names.join(' '));
  check('the host step runs creatures, villagers, fire, weather and crops through the scheduler', ['mobs', 'villagers', 'fire', 'weather', 'growers'].every((n) => names.includes(n)));
  run(g, 1);
  const timed = g.k.perf.systems().map((s) => s.name);
  check('each system\'s time reaches k.perf (the stats overlay, the Performance report)', ['mobs', 'fire', 'villagers', 'story'].every((n) => timed.includes(n)), timed.join(' '));
  check('the Performance report lists the systems and counts', /mobs/.test(g.k.perf.report()) && g.k.perf.counts().chunks > 0, g.k.perf.report().slice(0, 200));
  // a spent frame: the deferrable systems wait, and get the time they missed next time
  const growers = host.find((s) => s.name === 'growers');
  let got = 0; const tick = growers.tick;
  growers.tick = (dt, k) => { got += dt; tick(dt, k); };
  sch.setSlicing(true); sch.forceBudget(0);
  run(g, 0.5);
  const during = got;
  sch.forceBudget(null);
  run(g, 1 / 60);
  sch.setSlicing(false);
  growers.tick = tick;
  check('a spent frame defers what may wait (crops), and it gets the missed time back next frame', during === 0 && Math.abs(got - 31 / 60) < 1e-6, `${during}, ${got.toFixed(4)}`);
  check('…while creatures still ran every frame', !host.find((s) => s.name === 'mobs').defer);
  // the creature cap by device tier
  sch.setTier('low');
  const cap = sch.limits().mobs;
  const before = S().mobs.length;
  for (let i = S().mobs.length; i < cap; i++) S().mobs.push(d.spawnMob('hen', X + (i % 10), Y + 1, Z + Math.floor(i / 10) % 10));
  check('no creature spawns past the tier\'s cap', d.trySpawn(S().player) == null && S().mobs.length === cap, `${S().mobs.length}/${cap}`);
  S().mobs.length = before;
  sch.setTier(null);
}

// ---------------------------------------------------------------- simulation per frame
{
  d.setWeather?.('clear', { now: true });
  S().mobs.length = 0;
  const quiet = frameMs();
  // 60 farm animals and 20 monsters round the player (Peaceful players aren't hunted: Survival here)
  S().setMode?.('survival');
  const kinds = ['cow', 'sheep', 'hen', 'pig', 'tusker', 'horse'];
  for (let i = 0; i < 60; i++) S().mobs.push(d.spawnMob(kinds[i % kinds.length], X - 10 + (i % 10) * 2, Y + 1, Z - 10 + Math.floor(i / 10) * 3));
  for (let i = 0; i < 20; i++) S().mobs.push(d.spawnMob(i % 2 ? 'shambler' : 'skitter', X + 20 + (i % 5) * 2, Y + 1, Z + 20 + Math.floor(i / 5) * 2));
  const crowd = frameMs();
  const mobsMs = g.k.perf.get('mobs')?.ms ?? 0;
  report.push(`quiet ${quiet.toFixed(2)} ms, 80 creatures ${crowd.toFixed(2)} ms (mobs system ${mobsMs.toFixed(2)} ms)`);
  check('a quiet frame\'s simulation costs under 1.5 ms', quiet < 1.5, `${quiet.toFixed(2)} ms`);
  check('80 creatures: a frame\'s simulation under 4 ms', crowd < 4, `${crowd.toFixed(2)} ms`);
  S().mobs.length = 0;
  S().setMode?.('peaceful');
  // a fire: 200 burning blocks on a plank floor
  for (let dz = 0; dz < 20; dz++) for (let dx = 0; dx < 20; dx++) d.world.set(X - 10 + dx, Y + 1, Z - 10 + dz, B.ashplanks ?? 5, 0);
  for (let i = 0; i < 200; i++) d.fire.setFire(X - 10 + (i % 20), Y + 2, Z - 10 + Math.floor(i / 20) * 2);
  // fire.js times its own steps; with performance.now reading CPU time, that is the work it did. (The whole
  // frame here also meshes the burning chunks again, which a phone does in its world workers, not here.)
  const clock = performance.now; performance.now = cpuMs;
  const ms0 = d.fire.stats.ms, f0 = cpuMs();
  let burning;
  try { burning = frameMs(); } finally { performance.now = clock; }
  const fireMs = (d.fire.stats.ms - ms0) / (180 + 30);
  report.push(`a 200-block fire: fire ${fireMs.toFixed(2)} ms a frame (whole frame with Node's inline meshing ${burning.toFixed(2)} ms, ${(cpuMs() - f0).toFixed(0)} ms in all)`);
  check('a big fire costs the main thread under 1 ms a frame', fireMs < 1, `${fireMs.toFixed(2)} ms`);
  for (const k of [...d.fire.queue()]) { const [x, y, z] = k.split(',').map(Number); d.world.set(x, y, z, 0, 0); }
  run(g, 1);
}

// ---------------------------------------------------------------- distance tiers
{
  // 60 hens 60 blocks off (past the near tier), one beside you: with tiers on, the far ones think every 2nd
  // step and cost less, and still age as much (the time they missed comes with their next turn)
  S().mobs.length = 0;
  const P = S().player;
  for (let i = 0; i < 60; i++) { const m = d.spawnMob('hen', P.x + 58 + (i % 6), P.y, P.z + Math.floor(i / 6) - 5); m.kept = false; S().mobs.push(m); }
  const near = d.spawnMob('hen', P.x + 2, P.y, P.z); S().mobs.push(near);
  const spawning = d.sched.systems('host').find((x) => x.name === 'spawning'), when = spawning.when;
  spawning.when = () => false;
  const mobsMs = (on, n = 120) => { d.setFarTiers(on); run(g, 0.25); const t0 = cpuMs(); for (let i = 0; i < n; i++) g.game.update(1 / 60, g.k); return (cpuMs() - t0) / n; };
  const turns = [];
  for (let r = 0; r < 3; r++) turns.push([mobsMs(false), mobsMs(true)]);
  const off = Math.min(...turns.map((t) => t[0])), on = Math.min(...turns.map((t) => t[1]));
  const far = S().mobs.find((m) => m !== near && m.type === 'hen');
  d.setFarTiers(true); const a0 = far?.age ?? 0, n0 = near.age; run(g, 1); const fa = (far?.age ?? 0) - a0, na = near.age - n0;
  d.setFarTiers(false);
  spawning.when = when;
  report.push(`60 creatures far away: ${off.toFixed(2)} ms a frame, ${on.toFixed(2)} ms with distance tiers`);
  check('far creatures with distance tiers cost less a frame', on < off, `${on.toFixed(2)} vs ${off.toFixed(2)} ms`);
  check('…and lose no time: a far creature ages as much as a near one', far && Math.abs(fa - na) < 0.05, `${fa?.toFixed(3)} vs ${na.toFixed(3)}`);
  S().mobs.length = 0;
}

// ---------------------------------------------------------------- crops far away (sim/tiers.js)
{
  // 3000 growers (crops, saplings, leaves counting down) far from the player: with tiers on they count down
  // once a second, not every frame; the frame's growers time drops, and they lose no time
  const P = S().player, keys = [];
  for (let i = 0; i < 3000; i++) { const k = `${Math.floor(P.x) + 200 + (i % 60)},70,${Math.floor(P.z) + Math.floor(i / 60)}`; S().growers[k] = 1e6; keys.push(k); }
  const growers = d.sched.systems('host').find((x) => x.name === 'growers');
  const per = (on, n = 120) => { d.setTiers(on); const t0 = cpuMs(); for (let i = 0; i < n; i++) growers.tick(1 / 60, g.k); return (cpuMs() - t0) / n; };
  const turns = [];
  for (let r = 0; r < 3; r++) turns.push([per(false), per(true)]);
  const off = Math.min(...turns.map((t) => t[0])), on = Math.min(...turns.map((t) => t[1]));
  const left = S().growers[keys[0]];
  d.setTiers(false);
  for (const k of keys) delete S().growers[k];
  report.push(`3000 crops far away: growers ${off.toFixed(3)} ms a frame, ${on.toFixed(3)} ms with distance tiers`);
  check('far crops with distance tiers cost the frame less (under half)', on < off / 2, `${on.toFixed(3)} vs ${off.toFixed(3)} ms`);
  check('…and lose no time (a far crop counted down the same seconds, give or take one)', Math.abs((1e6 - left) - 6 * 120 / 60) <= 1.01, `${(1e6 - left).toFixed(2)} s of ${6 * 120 / 60}`);
}

// ---------------------------------------------------------------- chunks: making and meshing
{
  const gen = [], mesh = [], tris = [], plain = [], bytes = [];
  for (let i = 0; i < 24; i++) {
    const cx = 40 + i * 3, cz = -20;
    let t0 = cpuMs();
    const c = generateChunk(SEED, cx, cz);
    gen.push(cpuMs() - t0);
    const around = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) around.push(dx || dz ? generateChunk(SEED, cx + dx, cz + dz).blocks : c.blocks.slice());
    t0 = cpuMs();
    const m = meshChunk(around, c.meta);
    mesh.push(cpuMs() - t0);
    tris.push((m.solid.index.length + m.water.index.length) / 3);
    const p0 = meshChunk(around, c.meta, null, { greedy: false });
    plain.push((p0.solid.index.length + p0.water.index.length) / 3);
    const verts = m.solid.tile.length + m.water.tile.length;
    if (verts) bytes.push(['solid', 'water'].reduce((n, k) => n + ['pos', 'uv', 'tile', 'light', 'normal', 'tint'].reduce((q, a) => q + m[k][a].byteLength, 0), 0) / verts);
  }
  report.push(`land ${LAND}: a chunk made in ${median(gen).toFixed(1)} ms, meshed and lit in ${median(mesh).toFixed(1)} ms (middles of 24)`);
  check('a chunk is made in under 15 ms (the middle of 24)', median(gen) < 15, `${median(gen).toFixed(1)} ms`);
  check('a chunk is lit and meshed in under 40 ms (the middle of 24)', median(mesh) < 40, `${median(mesh).toFixed(1)} ms`);
  // greedy meshing and packed vertices (mesh.js): a chunk's triangles and its bytes a vertex for the GPU
  report.push(`a chunk's mesh: ${median(tris)} triangles (the middle of 24), ${Math.max(...bytes)} bytes a vertex`);
  check('a chunk\'s mesh stays under 5000 triangles, faces alike joined: 7% fewer at least', median(tris) < 5000 && median(tris) < median(plain) * 0.93, `${median(tris)}, ${median(plain)} face by face`);
  check('a chunk\'s vertices are packed: 22 bytes each (they were 30)', Math.max(...bytes) <= 22, `${Math.max(...bytes)}`);
}

for (const l of report) console.log(`  ${l}`);
done();
