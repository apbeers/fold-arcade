// Cragmoor's simulation worker (games/cragmoor/sim/) in a real browser, both ways it runs: copy mode (the
// page not cross-origin isolated: service workers off, as in most tests) and shared memory (the service
// worker's COOP/COEP headers: the page is isolated). Each way: the worker answers jobs (leaves, a route, a
// chunk packed byte for byte as the main thread would), its answers come within a bound, its load reaches
// k.perf; and with shared memory, asking for a chunk's mesh costs the main thread less (no copies of the
// 9 chunks' blocks). The worker breaking leaves the game working on the main thread.
//
//   node tools/tests/browser/cragmoor-sim.cjs    (server: tools/test-server.sh start)

const { BASE, launch, page, check, done, until, frame } = require('../lib/browser.cjs');

async function play(b, sw) {
  const { p } = await page(b, { width: 800, height: 600 }, { desktop: true, sw, fast3d: true });
  const dbg = (src) => p.evaluate(async (s) => {
    const m = await import('/games/cragmoor/game.js');
    const AsyncFunction = (async () => {}).constructor;
    try { return await new AsyncFunction('d', 'm', s)(m._debug, m); } catch (e) { return 'ERR ' + e.message; }
  }, src);
  await p.goto(BASE + 'play.html?g=cragmoor');
  if (sw) {
    // the service worker takes the page on its next load: from then on it's isolated
    await until(() => p.evaluate(() => !!navigator.serviceWorker?.controller), 30000, 300);
    await p.goto(BASE + 'play.html?g=cragmoor');
  }
  await until(() => dbg('return d.world && d.world.chunks.size >= 9'), 30000, 300);
  await p.keyboard.press('z'); await frame(p); await p.keyboard.press('z'); await frame(p); await p.keyboard.press('z');     // Singleplayer → New world: Plain → Create
  await until(() => dbg("return !d.S.player.frozen && d.S.phase === 'play' && d.world.chunks.size >= 25"), 40000, 300);
  return { p, dbg };
}

// a job through the page's world.sim, answered as a promise: [result, ms from asking to the answer]
const job = (kind, args) => `const t0 = performance.now(); return new Promise((res) => d.world.sim.run(${JSON.stringify(kind)}, ${args}, (r) => res(JSON.stringify([r && (r.length !== undefined ? Array.from(r) : r), performance.now() - t0]))))`;

async function checks(p, dbg, want) {
  const mode = await dbg('return d.world.sim.mode');
  const iso = await p.evaluate(() => crossOriginIsolated === true);
  check(`${want}: the page is ${want === 'shared' ? '' : 'not '}isolated and the simulation runs in its worker that way`, mode === want && iso === (want === 'shared'), `${mode}, isolated ${iso}`);
  // a felled tree's leaves, from the worker, are what the main thread finds itself
  const at = await dbg(`const P = d.S.player, w = d.world, { B } = await import('/games/cragmoor/defs.js');
    const x = Math.floor(P.x) + 4, z = Math.floor(P.z) + 4, y = 112;     // (in the open sky: no tree's logs near)
    for (let dy = 0; dy < 3; dy++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) w.set(x + dx, y + dy, z + dz, B.ashleaves, 0);
    w.set(x, y, z, B.ashlog, 0); w.set(x, y, z, 0, 0);
    return [x, y, z]`);
  const [wr, wms] = JSON.parse(await dbg(job('wither', JSON.stringify({ x: at[0], y: at[1], z: at[2] }))));
  const local = await dbg(`const j = await import('/games/cragmoor/sim/jobs.js'); return Array.from(j.wither(d.world, { x: ${at[0]}, y: ${at[1]}, z: ${at[2]} })).join()`);
  check(`${want}: the worker's leaves answer is the main thread's`, wr && wr.length > 30 && wr.join() === local, `${wr?.length / 3} vs ${local.split(',').length / 3} leaves`);
  // a route a few blocks across open ground
  const [rt, rms] = JSON.parse(await dbg(`const P = d.S.player; ${job('route', '{ from: [P.x, P.y, P.z], to: [P.x + 6, null, P.z + 2], near: 1 }').replace('return ', 'return ')}`));
  check(`${want}: a route comes back`, Array.isArray(rt) || rt === null, JSON.stringify(rt)?.slice(0, 80));
  // a chunk edited, then packed by the worker: the same bytes the main thread packs
  const same = await dbg(`const w = d.world, P = d.S.player, x = Math.floor(P.x), z = Math.floor(P.z), y = Math.floor(P.y) + 3;
    for (let i = 0; i < 12; i++) w.set(x + (i % 4), y + (i >> 2), z, 4, 0);
    const c = w.chunkAt(x, z), { rle } = await import('/games/cragmoor/sim/rle.js');
    const r = await new Promise((res) => w.sim.run('pack', { keys: [c.key] }, res));
    const a = r[c.key], b = rle(c.blocks), mm = rle(c.meta);
    return a.b.length === b.length && a.b.every((v, i) => v === b[i]) && a.m.length === mm.length && a.m.every((v, i) => v === mm[i])`);
  check(`${want}: a chunk packed in the worker is byte for byte the main thread's (after changes)`, same === true, String(same));
  check(`${want}: answers come back quickly (leaves ${wms.toFixed(1)} ms, route ${rms.toFixed(1)} ms, under 1.5 s on a busy test machine; a few ms on a phone at rest)`, wms < 1500 && rms < 1500);
  // its numbers in the stats overlay and the Performance report
  const rep = await dbg('d.world.sim.frame(d.kk.perf, 1); return d.kk.perf.report()');
  check(`${want}: its load reaches the Performance report`, /sim .*jobs.*answers/.test(rep) && new RegExp(`sim ${want}`).test(rep), rep.split('\n').filter((l) => /sim/.test(l)).join(' | '));
  // asking for a mesh: the main thread's part (copies of 9 chunks' blocks, or none with shared memory)
  const meshMs = JSON.parse(await dbg(`const w = d.world, out = [];
    const cs = [...w.chunks.values()].filter((c) => c.blocks && !c.meshing && w.neighboursReady(c)).slice(0, 12);
    for (const c of cs) { const t = performance.now(); w.mesh(c); out.push(performance.now() - t); }
    out.sort((a, b) => a - b); return JSON.stringify(out[out.length >> 1] ?? 0)`));
  return meshMs;
}

(async () => {
  const b = await launch({ gl: true });
  const copy = await play(b, false);
  const copyMesh = await checks(copy.p, copy.dbg, 'copy');
  // the worker breaking: everything carries on, on the main thread
  const after = await copy.dbg(`d.world.sim.fail('test'); const P = d.S.player;
    const r = await new Promise((res) => d.world.sim.run('wither', { x: Math.floor(P.x), y: Math.floor(P.y), z: Math.floor(P.z) }, res));
    return d.world.sim.mode + ' ' + Array.isArray(r)`);
  check('a worker that breaks: jobs run on the main thread, as before', after === 'inline true', after);
  check('copy mode: no errors', !copy.p.errors.length, copy.p.errors.join(' | '));
  await copy.p.context().close();

  const shared = await play(b, true);
  const sharedMesh = await checks(shared.p, shared.dbg, 'shared');
  console.log(`  asking for a chunk's mesh, main thread: ${copyMesh.toFixed(3)} ms copying, ${sharedMesh.toFixed(3)} ms with shared memory`);
  check('with shared memory, asking for a mesh costs the main thread less (nothing copied)', sharedMesh < copyMesh, `${sharedMesh.toFixed(3)} vs ${copyMesh.toFixed(3)} ms`);
  // the world still draws and plays: a block placed shows in the worker's view at once (the same memory)
  const seen = await shared.dbg(`const w = d.world, P = d.S.player, x = Math.floor(P.x) + 2, z = Math.floor(P.z), y = Math.floor(P.y) + 4;
    w.set(x, y, z, 4, 0); const c = w.chunkAt(x, z); return c.blocks.buffer instanceof SharedArrayBuffer`);
  check('shared: the loaded chunks live in shared memory', seen === true, String(seen));
  check('shared: no errors', !shared.p.errors.length, shared.p.errors.join(' | '));
  await b.close();
  done();
})();
