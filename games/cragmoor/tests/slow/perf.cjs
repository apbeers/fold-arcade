// Cragmoor's stress scene in the browser: night in a thunderstorm with a crowd of creatures about. The main
// thread's time a frame (the game's update and the 3D frame's own work, each timed one by one, the middle
// counted: a frame the busy machine paused says nothing) and the draw calls stay within budgets, with Shaders
// off and on, and nothing errors. Budgets sit well above today's numbers on software WebGL: a failure means
// something got several times slower. Cave culling (visibility.js) draws fewer triangles and the same picture;
// the chunks' vertices are packed; the shadow map is drawn again only when something in it moved. (Budgets in
// Node: games/cragmoor/tests/perf.mjs; the meshes and the culling's correctness: games/cragmoor/tests/mesh.mjs.)
// What's timed and counted is the main thread's work and the frame's own choices (what to draw, whether the shadow
// map needs drawing): the GPU's drawing itself is software here, a CPU core most of a second a frame, and is not
// what's measured, so the game's frames lay out their picture without drawing it (draws: 'asked',
// lib/browser.cjs), and the pictures and draw calls compared are drawn by hand.
//
//   node games/cragmoor/tests/slow/perf.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, draw3d } = require('../../../../tools/tests/lib/browser.cjs');

const until = async (fn, ms, every = 200) => { const end = Date.now() + ms; while (Date.now() < end) { const r = await fn(); if (r === true) return true; await new Promise((res) => setTimeout(res, every)); } return false; };
const frame = (p) => p.evaluate(() => new Promise((res) => requestAnimationFrame(() => res())));

(async () => {
  const b = await launch({ gl: true });
  const { ctx, p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, draws: 'asked' });
  const dbg = (src) => p.evaluate(async (s) => {
    const m = await import('/games/cragmoor/game.js');
    const AsyncFunction = (async () => {}).constructor;
    try { return await new AsyncFunction('d', 'm', s)(m._debug, m); } catch (e) { return 'ERR ' + e.message; }
  }, src);
  const middle = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
  await p.goto(BASE + 'play.html?g=cragmoor');
  // shadows and Shaders off to start with (software WebGL draws a frame in a fraction of the time)
  await dbg('Object.assign(d.force, { shaders: false, shadows: false }); return 1');
  await until(() => dbg('return d.world && d.world.chunks.size >= 9'), 30000, 300);
  // main menu → Singleplayer → Create New World → create, each press seen landing on the next page
  const where = () => dbg('return d.S.phase + ":" + d.home.page');
  for (let i = 0; i < 4 && (await dbg("return d.S.phase")) === 'title'; i++) { const was = await where(); await p.keyboard.press('z'); await until(async () => (await where()) !== was, 3000, 50); }
  await until(() => dbg("return !d.S.player.frozen && d.S.phase === 'play'"), 30000, 300);
  // night, a thunderstorm
  await dbg("d.S.setMode('creative'); d.setTime(0.9); d.S.timeLock = true; d.setWeather('storm', { now: true }); return true");
  await until(() => dbg('return d.world.chunks.size >= 40'), 30000, 300);
  // a crowd round the player: 40 creatures
  await dbg(`const P = d.S.player, w = d.world, x0 = Math.floor(P.x), z0 = Math.floor(P.z), y0 = w.surface(x0, z0) + 1;
    const kinds = ['cow', 'sheep', 'hen', 'pig', 'shambler', 'skitter'];
    for (let i = 0; i < 40; i++) d.S.mobs.push(d.spawnMob(kinds[i % 6], x0 - 15 + (i % 10) * 3, y0 + 1, z0 - 15 + Math.floor(i / 10) * 3));
    Object.assign(P, { x: x0 + 0.5, y: y0 + 6, z: z0 + 0.5, flying: true, pitch: -0.3, yaw: 2.5, vx: 0, vy: 0, vz: 0 });
    // time the game's update and the 3D frame one by one
    const t = window.__perf = { update: [], frame: [] };
    const g = m.default, upd = g.update, R = d.R, fr = R.frame;
    g.update = function (...a) { const s = performance.now(); try { return upd.apply(this, a); } finally { t.update.push(performance.now() - s); } };
    R.frame = function (...a) { const s = performance.now(); try { return fr.apply(this, a); } finally { t.frame.push(performance.now() - s); } };
    return true`);
  for (let i = 0; i < 30; i++) await frame(p);
  await dbg('const t = window.__perf; for (const k in t) t[k].length = 0; return true');
  for (let i = 0; i < 60; i++) await frame(p);
  // the scene's draw calls: drawn once more by hand, counted whole
  const drawn = JSON.parse(await dbg(`const R = d.R, r = R.renderer, i = r.info, auto = i.autoReset; i.autoReset = false; i.reset();
    r.setRenderTarget(null); r.render(R.scene, R.camera); const out = [i.render.calls, i.render.triangles]; i.autoReset = auto; i.reset(); return JSON.stringify(out)`));
  const r = JSON.parse(await dbg('return JSON.stringify({ ...window.__perf, mobs: d.S.mobs.length, weather: d.S.weather?.kind })'));
  const u = middle(r.update), f = middle(r.frame), [calls, tris] = drawn;
  await draw3d(p); await p.screenshot({ path: path.join(OUT, 'cragmoor-perf.png'), clip: { x: 0, y: 0, width: 669, height: 471 } });
  console.log(`  stress scene: update ${u.toFixed(2)} ms, 3D frame ${f.toFixed(2)} ms (main thread), ${calls} draw calls, ${Math.round(tris / 1000)}k triangles; ${r.mobs} creatures, ${r.weather}`);
  check('the scene is busy: a storm at night, 40 creatures', r.weather === 'storm' && r.mobs >= 40, `${r.weather}, ${r.mobs}`);
  check(`the game's update stays under 5 ms a frame (${u.toFixed(2)} ms, the middle of ${r.update.length})`, u < 5);
  check(`the 3D frame's main-thread work stays under 8 ms (${f.toFixed(2)} ms)`, f < 8);
  check(`draw calls stay under 600 (${calls}), triangles under 3 million (${Math.round(tris / 1000)}k)`, calls < 600 && tris < 3e6);
  // the same scene with Shaders on: still within the same budgets
  await dbg('d.force.shaders = true; return true');
  for (let i = 0; i < 20; i++) await frame(p);
  await dbg('const t = window.__perf; for (const k in t) t[k].length = 0; return true');
  for (let i = 0; i < 40; i++) await frame(p);
  const all = JSON.parse(await dbg('return JSON.stringify({ ...window.__perf, rich: !!d.R.rich, mobs: d.S.mobs.length })'));
  const ua = middle(all.update), fa = middle(all.frame);
  console.log(`  Shaders on: update ${ua.toFixed(2)} ms, 3D frame ${fa.toFixed(2)} ms`);
  check(`Shaders on: the 3D frame stays under 8 ms (${fa.toFixed(2)} ms), the update under 5 ms (${ua.toFixed(2)} ms)`, all.rich && fa < 8 && ua < 5);
  // a snowstorm over ground deep in snow (settle.js), Shaders still on
  await dbg("d.setWeather('snow', { now: true, hard: 1 }); d.S.weather.lay = 0.9; return true");
  // (the chunks get their snow one after another: on a busy machine that takes more than these few frames)
  await until(() => dbg('return [...d.R.chunkMeshes.values()].filter((m) => m.snow?.visible).length > 5'), 20000);
  for (let i = 0; i < 20; i++) await frame(p);
  await dbg('const t = window.__perf; for (const k in t) t[k].length = 0; return true');
  for (let i = 0; i < 40; i++) await frame(p);
  const sn = JSON.parse(await dbg(`const R = d.R, r = R.renderer, i = r.info, auto = i.autoReset; i.autoReset = false; i.reset();
    r.setRenderTarget(null); r.render(R.scene, R.camera); const calls = i.render.calls, tris = i.render.triangles; i.autoReset = auto; i.reset();
    return JSON.stringify({ calls, tris, fr: window.__perf.frame, snowy: [...R.chunkMeshes.values()].filter((m) => m.snow?.visible).length })`));
  check(`a snowstorm on deep snow: the frame under 8 ms (${middle(sn.fr).toFixed(2)} ms), under 700 draw calls (${sn.calls}), ${Math.round(sn.tris / 1000)}k triangles`, sn.snowy > 5 && middle(sn.fr) < 8 && sn.calls < 700 && sn.tris < 3e6);
  // …and its flakes don't each look for the ground every frame (counted, so the machine's speed doesn't matter)
  await dbg("const w = d.world, real = w.surface; window.__looks = 0; w.surface = function (...a) { window.__looks++; return real.apply(this, a); }; return true");
  await dbg('window.__perf.frame.length = 0; return true');
  for (let i = 0; i < 30; i++) await frame(p);
  const looked = JSON.parse(await dbg('const n = [window.__looks, window.__perf.frame.length]; delete d.world.surface; return JSON.stringify(n)'));
  check('…its flakes look for the ground under 100 times a frame between them (370 when each looked for itself)', looked[0] / looked[1] < 100, `${Math.round(looked[0] / looked[1])} a frame`);
  await dbg("d.setWeather('storm', { now: true }); d.S.weather.lay = 0; d.S.weather.cold = 0; return true");
  await dbg('d.force.shaders = false; return true');
  for (let i = 0; i < 5; i++) await frame(p);
  // cave culling (visibility.js): the same frame drawn with it and without it, into a picture each: fewer
  // triangles and no more draw calls, and not one pixel different. Looking down from over the land, where
  // the caves under it are left out.
  await dbg('Object.assign(d.S.player, { pitch: -0.9 }); return true');
  for (let i = 0; i < 4; i++) await frame(p);
  const draws = `const R = d.R, r = R.renderer, T = R.T, i = r.info, auto = i.autoReset, c = R.camera;
    const rt = new T.WebGLRenderTarget(320, 225), W = 320 * 225 * 4;
    const draw = (on) => { R.cullingEnabled = on; R.cullDirty = true; R.cullSections(c.position.x, c.position.y, c.position.z, c.rotation.y, c.rotation.x);
      r.shadowMap.needsUpdate = false; i.reset(); r.setRenderTarget(rt); r.render(R.scene, c); const px = new Uint8Array(W); r.readRenderTargetPixels(rt, 0, 0, 320, 225, px); r.setRenderTarget(null);
      return { calls: i.render.calls, tris: i.render.triangles, px }; };
    i.autoReset = false;
    const off = draw(false), on = draw(true);
    i.autoReset = auto; i.reset(); rt.dispose();
    let diff = 0; for (let k = 0; k < W; k += 4) if (Math.abs(on.px[k] - off.px[k]) + Math.abs(on.px[k + 1] - off.px[k + 1]) + Math.abs(on.px[k + 2] - off.px[k + 2]) > 6) diff++;`;
  const cull = JSON.parse(await dbg(`${draws}
    let bytes = 0, verts = 0; for (const m of R.chunkMeshes.values()) if (m.solid) { for (const a of Object.values(m.solid.geometry.attributes)) bytes += a.array.byteLength; verts += m.solid.geometry.attributes.position.count; }
    return JSON.stringify({ on: [on.calls, on.tris], off: [off.calls, off.tris], seen: R.cullSeen, sections: R.secInfo.size * 8, perVert: bytes / verts })`));
  console.log(`  cave culling: ${cull.on[0]} draw calls and ${Math.round(cull.on[1] / 1000)}k triangles (${cull.off[0]} and ${Math.round(cull.off[1] / 1000)}k without), ${cull.seen} of ${cull.sections} sections; ${cull.perVert} bytes a vertex`);
  check('cave culling draws fewer triangles (a fifth fewer at least) and no more draw calls', cull.on[1] < cull.off[1] * 0.8 && cull.on[0] <= cull.off[0], JSON.stringify({ on: cull.on, off: cull.off }));
  // The pixels are compared with every face its own quad (mesh.js { greedy: false }). Joined faces meet
  // other faces' corners part way along an edge, and there the GPU leaves gaps under a pixel wide: now and
  // then a single pixel sees through solid ground to whatever lies behind, which culling rightly leaves out.
  // Faces of their own share every corner, so nothing shows through and any pixel that differs is culling's.
  const remesh = (greedy) => dbg(`const w = d.world, be = w.backend, { meshChunk } = await import('/games/cragmoor/mesh.js');
    if (!be.run0) be.run0 = be.run.bind(be);
    be.run = ${greedy} ? be.run0 : (msg, tr, cb) => msg.op === 'mesh' ? setTimeout(() => cb(meshChunk(msg.chunks, msg.meta, { greedy: false }))) : be.run0(msg, tr, cb);
    for (const c of w.chunks.values()) if (c.meshed === c.version) { c.again = true; c.version++; } return true`);   // (those with a mesh now)
  const left = () => dbg('let n = 0; for (const c of d.world.chunks.values()) if (c.again && c.meshed !== c.version) n++; return n');
  const meshed = () => until(async () => (await left()) === 0, 90000, 200);
  let t0 = Date.now();
  await remesh(false);
  const allOwn = await meshed();
  console.log(`  every chunk meshed again with a quad for each face in ${((Date.now() - t0) / 1000).toFixed(1)} s${allOwn ? '' : ` (${await left()} not yet)`}`);
  for (let i = 0; i < 4; i++) await frame(p);
  const px = JSON.parse(await dbg(`${draws} return JSON.stringify({ diff })`));
  check('…and the picture is the same, pixel for pixel (every face its own quad)', allOwn && px.diff === 0, allOwn ? `${px.diff} pixels differ` : 'the chunks were not all meshed again in 90 s');
  await remesh(true);
  await meshed();
  check('…and the chunks\' vertices are packed (19 bytes each)', cull.perVert <= 19, `${cull.perVert}`);
  // shadows: drawn again only when something in them moved. A still scene (no creatures, the sun stopped,
  // high over the land where nothing comes to be) with shadows on: the map is drawn on few frames. The game's
  // frame (R.render) runs every frame now and decides; only the GPU's drawing is left out
  await draw3d(p, Infinity);
  await dbg('const r = d.R.renderer; r.drawGL = r.render; r.render = function () {}; return true');
  await dbg(`d.setWeather('clear', { now: true }); d.setTime(0.3); d.force.shadows = true;
    d.S.mobs.length = 0; d.S.loose.length = 0; Object.assign(d.S.player, { y: 118, vx: 0, vy: 0, vz: 0, pitch: -0.6 }); return true`);
  for (let i = 0; i < 20; i++) await frame(p);
  // a new chunk shown draws the shadows again (rightly): on a busy machine chunks still arrive, so wait
  // till none has come for 10 frames (at most 300 frames)
  for (let i = 0, gen = -1, same = 0; i < 300 && same < 10; i++) {
    await frame(p);
    const g = +(await dbg('d.S.mobs.length = 0; return d.R.shadowGen || 0'));
    same = g === gen ? same + 1 : 0; gen = g;
  }
  const still = JSON.parse(await dbg('const R = d.R; return JSON.stringify([R.shadowDraws, R.drawn, R.shadowGen || 0])'));
  const keys = new Set();          // what the shadow map's key was (box, sun, chunks, casters): says what moved
  for (let i = 0; i < 40; i++) { await frame(p); if (keys.size < 4) keys.add(await dbg('return d.R.shadowKey')); }
  const still2 = JSON.parse(await dbg('return JSON.stringify([d.R.shadowDraws, d.R.drawn, d.R.shadowGen || 0])'));
  const sd = still2[0] - still[0], fd = still2[1] - still[1], gd = still2[2] - still[2];
  console.log(`  shadows in a still scene: drawn on ${sd} of ${fd} frames (every frame before); ${gd} chunks came or went meanwhile`);
  await dbg('const r = d.R.renderer; r.render = r.drawGL; return true');
  check('the shadow map was drawn when shadows were turned on (so it is not simply never drawn)', still[0] > 0, `${still[0]} draws`);
  check('with nothing moving, the shadow map is drawn on under a quarter of the frames', fd > 20 && sd < fd / 4, `${sd} of ${fd}, ${gd} chunks came or went; keys: ${[...keys].join(' / ')}`);
  check('no errors', !p.errors.length, p.errors.join(' | '));
  await b.close();
  done();
})();
