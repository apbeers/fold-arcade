// Cragmoor's stress scene in the browser: a village at night in a thunderstorm with a fire burning, its people
// and a crowd of creatures about. The main thread's time a frame (the game's update and the 3D frame's own
// work, each timed one by one, the middle counted: a frame the busy machine paused says nothing) and the draw
// calls stay within budgets, the scheduler's numbers reach the stats overlay and the Performance report, and
// nothing errors. Budgets sit well above today's numbers on software WebGL: a failure means something got
// several times slower. Cave culling draws fewer triangles and the same picture. (Per-system budgets in Node:
// bots/cragmoor-perf.mjs; the meshes and the culling's correctness: bots/cragmoor-mesh.mjs.)
//
//   node tools/tests/browser/cragmoor-perf.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, until, frame } = require('../lib/browser.cjs');

(async () => {
  const b = await launch({ gl: true });
  const { p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, fast3d: { shadows: false } });
  const dbg = (src) => p.evaluate(async (s) => {
    const m = await import('/games/cragmoor/game.js');
    const AsyncFunction = (async () => {}).constructor;     // (a snippet may await: the simulation worker's answers)
    try { return await new AsyncFunction('d', 'm', s)(m._debug, m); } catch (e) { return 'ERR ' + e.message; }
  }, src);
  const middle = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
  await p.goto(BASE + 'play.html?g=cragmoor');
  await until(() => dbg('return d.world && d.world.chunks.size >= 9'), 30000, 300);
  await p.keyboard.press('z'); await frame(p); await dbg('d.homePage("create")'); await frame(p); await p.keyboard.press('z');   // Singleplayer, then Create New World straight (the base game: every system, as before presets) → Create
  await until(() => dbg("return !d.S.player.frozen && d.S.phase === 'play'"), 30000, 300);
  // night, a thunderstorm
  await dbg("d.S.setMode('creative'); d.S.time = 0.9; d.S.timeLock = true; d.setWeather('storm', { now: true }); return true");
  await until(() => dbg('return d.world.chunks.size >= 40'), 30000, 300);
  // a crowd round the player: 24 villagers, 40 creatures, a burning plank floor
  await dbg(`const P = d.S.player, w = d.world, x0 = Math.floor(P.x), z0 = Math.floor(P.z), y0 = w.surface(x0, z0) + 1;
    for (let i = 0; i < 24; i++) d.S.mobs.push(d.spawnMob('villager', x0 - 12 + (i % 6) * 4, y0 + 1, z0 + 6 + Math.floor(i / 6) * 3));
    const kinds = ['cow', 'sheep', 'hen', 'pig', 'shambler', 'skitter'];
    for (let i = 0; i < 40; i++) d.S.mobs.push(d.spawnMob(kinds[i % 6], x0 - 15 + (i % 10) * 3, y0 + 1, z0 - 15 + Math.floor(i / 10) * 3));
    // the crowd is fire-proof (it still walks through the fire, which still burns): a creature burning to death
    // would thin the crowd the scene is measured with
    for (const mob of d.S.mobs) Object.defineProperty(mob, 'burnT', { get: () => 0, set() {}, configurable: true });
    // a plank hall (12: ash planks) with a roof (rain puts out fires under the open sky)
    for (let dz = 0; dz < 10; dz++) for (let dx = 0; dx < 10; dx++) { w.set(x0 + 8 + dx, y0, z0 - 5 + dz, 12, 0); for (let h = 1; h <= 3; h++) w.set(x0 + 8 + dx, y0 + h, z0 - 5 + dz, 0, 0); w.set(x0 + 8 + dx, y0 + 4, z0 - 5 + dz, 12, 0); }
    for (let i = 0; i < 30; i++) d.fire.setFire(x0 + 8 + (i % 10), y0 + 1, z0 - 5 + Math.floor(i / 10) * 3);
    Object.assign(P, { x: x0 + 0.5, y: y0 + 6, z: z0 + 0.5, flying: true, pitch: -0.3, yaw: 2.5, vx: 0, vy: 0, vz: 0 });
    // time the game's update and the 3D frame one by one
    const t = window.__perf = { update: [], frame: [], calls: [], tris: [] };
    const g = m.default, upd = g.update, R = d.R, fr = R.frame;
    g.update = function (...a) { const s = performance.now(); try { return upd.apply(this, a); } finally { t.update.push(performance.now() - s); } };
    R.frame = function (...a) { const s = performance.now(); try { return fr.apply(this, a); } finally { t.frame.push(performance.now() - s); } };
    return true`);
  for (let i = 0; i < 30; i++) await frame(p);
  await dbg('const t = window.__perf; for (const k in t) t[k].length = 0; return true');
  for (let i = 0; i < 60; i++) await frame(p);
  // the scene's draw calls: drawn once more by hand, counted whole (the kit's later passes reset the count)
  const drawn = JSON.parse(await dbg(`const R = d.R, r = R.renderer, i = r.info, auto = i.autoReset; i.autoReset = false; i.reset();
    r.setRenderTarget(null); r.render(R.scene, R.camera); const out = [i.render.calls, i.render.triangles]; i.autoReset = auto; i.reset(); return JSON.stringify(out)`));
  const r = JSON.parse(await dbg(`return JSON.stringify({ ...window.__perf, mobs: d.S.mobs.length, fires: d.fireCount(), weather: d.S.weather?.kind,
    lines: d.kk?.perf?.lines(6) || null, report: d.kk?.perf?.report() || '' })`));
  const u = middle(r.update), f = middle(r.frame), [calls, tris] = drawn;
  await p.screenshot({ path: path.join(OUT, 'cragmoor-perf.png'), clip: { x: 0, y: 0, width: 669, height: 471 } });
  console.log(`  stress scene: update ${u.toFixed(2)} ms, 3D frame ${f.toFixed(2)} ms (main thread), ${calls} draw calls, ${Math.round(tris / 1000)}k triangles; ${r.mobs} creatures, ${r.fires} fires, ${r.weather}`);
  check('the scene is busy: a storm at night, a fire, 60 creatures and people', r.weather === 'storm' && r.fires > 0 && r.mobs >= 60, `${r.weather}, ${r.fires} fires, ${r.mobs}`);
  check(`the game's update stays under 5 ms a frame (${u.toFixed(2)} ms, the middle of ${r.update.length})`, u < 5);
  check(`the 3D frame's main-thread work stays under 8 ms (${f.toFixed(2)} ms)`, f < 8);
  check(`draw calls stay under 600 (${calls}), triangles under 3 million (${Math.round(tris / 1000)}k)`, calls < 600 && tris < 3e6);
  check('the scheduler\'s numbers reach the Performance report', /mobs/.test(r.report) && /villagers/.test(r.report), r.report.slice(0, 160));
  // the same scene with every effect on (Shaders, the looks at Full: coloured light, water, mist, sun rays, the
  // night sky, wet ground, fireflies, glow, grading, grass): still within the same budgets
  await dbg("d.S.opts.shaders = true; d.S.opts.looks = 'full'; d.S.optsChanged = true; return true");
  for (let i = 0; i < 30; i++) await frame(p);
  await dbg('const t = window.__perf; for (const k in t) t[k].length = 0; return true');
  for (let i = 0; i < 60; i++) await frame(p);
  const all = JSON.parse(await dbg(`const R = d.R, r = R.renderer, i = r.info, auto = i.autoReset; i.autoReset = false; i.reset();
    r.setRenderTarget(null); r.render(R.scene, R.camera); const out = [i.render.calls, i.render.triangles]; i.autoReset = auto; i.reset();
    return JSON.stringify({ ...window.__perf, drawn: out, rich: !!R.rich, grass: R.grassCount?.() || 0, mobs: d.S.mobs.length })`));
  const ua = middle(all.update), fa = middle(all.frame), [callsA, trisA] = all.drawn;
  console.log(`  every effect on: update ${ua.toFixed(2)} ms, 3D frame ${fa.toFixed(2)} ms (+${(fa - f).toFixed(2)}), ${callsA} draw calls (+${callsA - calls}), ${Math.round(trisA / 1000)}k triangles, ${all.grass} grass tufts`);
  check(`every effect on: the 3D frame stays under 8 ms (${fa.toFixed(2)} ms), the update under 5 ms (${ua.toFixed(2)} ms)`, all.rich && fa < 8 && ua < 5, all);
  check(`every effect on: draw calls under 600 (${callsA}), triangles under 3 million (${Math.round(trisA / 1000)}k)`, callsA < 600 && trisA < 3e6);
  check('…and the crowd is all still there', all.mobs >= 60, all.mobs);
  // Auto graphics quality (kit/quality.js, games/cragmoor/quality.js): the kit measures the frames of play, the
  // game's ladder is defined, and the level in use shows in the Performance report and the stats overlay
  const q = JSON.parse(await dbg(`const q = d.kk.quality; return JSON.stringify({ i: q.info(), n: q.levels.length, report: d.kk.perf ? (await import('/games/cragmoor/perfreport.js')).perfReport?.() || '' : '' })`));
  check(`Auto graphics: the kit measures play (${q.i.fps} fps, target ${q.i.target}), Cragmoor's ${q.n} levels, now ${q.i.name}`, q.i.mode === 'auto' && q.n >= 8 && q.i.fps > 0 && q.i.target >= 60, JSON.stringify(q.i));
  check('…and the Performance report says which', /graphics Auto: /.test(q.report), q.report.split('\n').find((l) => /graphics/.test(l)) || q.report.slice(0, 200));
  await dbg("d.S.opts.shaders = false; d.S.opts.looks = undefined; d.S.optsChanged = true; return true");
  for (let i = 0; i < 5; i++) await frame(p);
  // cave culling (render/visibility.js): the same frame drawn with it and without it, into a picture each: fewer
  // triangles and draw calls, and not one pixel different; its search is timed by the scheduler ('culling')
  const cull = JSON.parse(await dbg(`const R = d.R, r = R.renderer, T = R.T, i = r.info, auto = i.autoReset, c = R.camera;
    const rt = new T.WebGLRenderTarget(320, 225), W = 320 * 225 * 4;
    const draw = (on) => { R.cullingEnabled = on; R.cullDirty = true; R.cullSections(c.position.x, c.position.y, c.position.z, c.rotation.y, c.rotation.x);
      r.shadowMap.needsUpdate = false; i.reset(); r.setRenderTarget(rt); r.render(R.scene, c); const px = new Uint8Array(W); r.readRenderTargetPixels(rt, 0, 0, 320, 225, px); r.setRenderTarget(null);
      return { calls: i.render.calls, tris: i.render.triangles, px }; };
    i.autoReset = false;
    const off = draw(false), on = draw(true);
    i.autoReset = auto; i.reset(); rt.dispose();
    let diff = 0; for (let k = 0; k < W; k += 4) if (Math.abs(on.px[k] - off.px[k]) + Math.abs(on.px[k + 1] - off.px[k + 1]) + Math.abs(on.px[k + 2] - off.px[k + 2]) > 6) diff++;
    let bytes = 0, verts = 0; for (const m of R.chunkMeshes.values()) if (m.solid) { for (const a of Object.values(m.solid.geometry.attributes)) bytes += a.array.byteLength; verts += m.solid.geometry.attributes.position.count; }
    return JSON.stringify({ on: [on.calls, on.tris], off: [off.calls, off.tris], diff, seen: R.cullSeen, sections: R.secInfo.size * 8, perVert: bytes / verts, timed: d.kk.perf.systems().some((s) => s.name === 'culling') })`));
  console.log(`  cave culling: ${cull.on[0]} draw calls and ${Math.round(cull.on[1] / 1000)}k triangles (${cull.off[0]} and ${Math.round(cull.off[1] / 1000)}k without), ${cull.seen} of ${cull.sections} sections; ${cull.perVert} bytes a vertex`);
  check('cave culling draws fewer triangles (a fifth fewer at least) and no more draw calls', cull.on[1] < cull.off[1] * 0.8 && cull.on[0] <= cull.off[0], JSON.stringify(cull));
  check('…and the picture is the same, pixel for pixel', cull.diff === 0, `${cull.diff} pixels differ`);
  check('…its search is timed by the scheduler, and the chunks\' vertices are packed (22 bytes each)', cull.timed && cull.perVert <= 22, `${cull.timed}, ${cull.perVert}`);
  // the simulation worker (games/cragmoor/sim/) under the same load: 20 jobs (leaves round felled trees, routes),
  // every answer back within a bound while the scene plays on, its load in the report
  const sim = JSON.parse(await dbg(`const w = d.world, P = d.S.player, t0 = performance.now(), waits = [];
    await Promise.all(Array.from({ length: 20 }, (_, i) => new Promise((res) => {
      const a = performance.now(), kind = i % 2 ? 'route' : 'wither';
      const args = kind === 'route' ? { from: [P.x, P.y, P.z], to: [P.x + 8 - i, null, P.z + i - 8], near: 1 } : { x: Math.floor(P.x) + i, y: Math.floor(P.y), z: Math.floor(P.z) };
      w.sim.run(kind, args, () => { waits.push(performance.now() - a); res(); });
    })));
    waits.sort((a, b) => a - b);
    w.sim.frame(d.kk.perf, 1);
    return JSON.stringify({ mode: w.sim.mode, mid: waits[waits.length >> 1], worst: waits[waits.length - 1], report: d.kk.perf.report() })`));
  console.log(`  simulation worker (${sim.mode}): 20 jobs asked at once, all answered within ${sim.worst.toFixed(1)} ms (${(sim.worst / 20).toFixed(1)} ms a job)`);
  check(`the simulation worker answers 20 jobs asked at once within a bound under load (${sim.worst.toFixed(0)} ms, under 3 s on a busy test machine)`, sim.worst < 3000);
  check('…and its load reaches the Performance report', /sim .*jobs/.test(sim.report));
  // shadows: drawn again only when something in them moved. A still scene (no creatures, no fire, the
  // sun stopped) with shadows on: the map is drawn on few frames; creatures walking: on most
  await dbg(`d.S.mobs.length = 0; for (const k of [...d.fire.queue()]) { const [x, y, z] = k.split(',').map(Number); d.world.set(x, y, z, 0, 0); }
    d.setWeather('clear', { now: true }); d.S.time = 0.3; d.S.opts.shadows = true; d.S.optsChanged = true; Object.assign(d.S.player, { vx: 0, vy: 0, vz: 0 }); return true`);
  // nothing wanders in or drops: the host's systems paused (spawning, and the others that bring creatures: villages
  // filling up again, bees, travellers...), then the creatures and loose things gone
  await dbg("for (const s of d.sched.systems('host')) s.when = () => false; d.S.mobs.length = 0; d.S.loose.length = 0; return true");
  for (let i = 0; i < 20; i++) await frame(p);
  // a new chunk shown draws the shadows again (rightly): on a busy machine chunks still arrive, so wait
  // till none has come for 10 frames (at most 300 frames)
  for (let i = 0, gen = -1, same = 0; i < 300 && same < 10; i++) {
    await frame(p);
    const g = +(await dbg('return d.R.shadowGen || 0'));
    same = g === gen ? same + 1 : 0; gen = g;
  }
  const still = JSON.parse(await dbg(`const R = d.R, s0 = R.shadowDraws, f0 = R.drawn; return JSON.stringify([s0, f0, R.shadowGen || 0])`));
  const keys = new Set();          // what the shadow map's key was (frame.js: box, sun, chunks, casters): says what moved
  for (let i = 0; i < 40; i++) { await frame(p); if (keys.size < 4) keys.add(await dbg('return d.R.shadowKey')); }
  const still2 = JSON.parse(await dbg('return JSON.stringify([d.R.shadowDraws, d.R.drawn, d.R.shadowGen || 0])'));
  const sd = still2[0] - still[0], fd = still2[1] - still[1], gd = still2[2] - still[2];
  console.log(`  shadows in a still scene: drawn on ${sd} of ${fd} frames (every frame before); ${gd} chunks came or went meanwhile`);
  check('with nothing moving, the shadow map is drawn on under a quarter of the frames', fd > 20 && sd < fd / 4, `${sd} of ${fd}, ${gd} chunks came or went; keys: ${[...keys].join(' / ')}`);
  check('no errors', !p.errors.length, p.errors.join(' | '));
  await b.close();
  done();
})();
