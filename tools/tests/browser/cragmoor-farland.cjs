// Cragmoor's distant land (games/cragmoor/farland.js) in the browser: with Options → Distant land on, the far
// land's big blocks come from their worker in a few batches and are drawn past the chunks, the fog and the camera
// reach out to them, no sky shows through the ground where the far land meets the loaded chunks (looking down
// all round, with nothing but the ground drawn over a magenta sky), it costs few draw calls, few triangles,
// little memory and little main-thread time a frame and a batch, Off takes it all away, and nothing errors.
// (Heights against the real chunks, the blocks' shapes and seams, the tiles and building speed:
// bots/cragmoor-farland.mjs.) Shaders and shadows are off here (software WebGL draws a frame in a quarter of
// the time), as a player can set them; the game's own frames are not drawn (draws: 'asked', lib/browser.cjs): the
// pictures checked are drawn by hand, the screenshot asks for one.
//
//   node tools/tests/browser/cragmoor-farland.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, draw3d } = require('../lib/browser.cjs');

const until = async (fn, ms, every = 200) => { const end = Date.now() + ms; while (Date.now() < end) { const r = await fn(); if (r && !(typeof r === 'string' && r.startsWith('ERR'))) return r; await new Promise((res) => setTimeout(res, every)); } return false; };
const frame = (p) => p.evaluate(() => new Promise((res) => requestAnimationFrame(() => res())));

(async () => {
  const b = await launch({ gl: true });
  const { ctx, p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, draws: 'asked' });
  await ctx.addInitScript(() => { try { if (!sessionStorage.getItem('set')) { sessionStorage.setItem('set', '1'); localStorage.setItem('fa:cragmoor/device/opts', JSON.stringify({ v: { v: 4, shaders: false, shadows: false }, at: 0 })); } } catch {} });
  const dbg = (src) => p.evaluate(async (s) => {
    const m = await import('/games/cragmoor/game.js');
    try { return new Function('d', s)(m._debug); } catch (e) { return 'ERR ' + e.message; }
  }, src);
  // The far land's draw calls and triangles: the same frame drawn twice at once, with it and without it, so
  // nothing else (chunks still loading, creatures, the kit drawing twice in a frame) is in the difference
  const drawCost = async () => JSON.parse(await dbg(`const R = d.R, r = R.renderer, i = r.info, g = R.farland.group, vis = g.visible, auto = i.autoReset;
    i.autoReset = false;
    const draw = (on) => { g.visible = on; i.reset(); r.setRenderTarget(null); r.render(R.scene, R.camera); return [i.render.calls, i.render.triangles]; };
    const [c1, t1] = draw(true), [c0, t0] = draw(false);
    g.visible = vis; i.autoReset = auto; i.reset();
    return JSON.stringify({ calls: c1 - c0, tris: t1 - t0 })`));
  // its main-thread time: each frame's and each batch's, timed one by one, the middle one counted (a frame
  // the busy machine paused in the middle of says nothing about the far land)
  const timeIt = () => dbg(`const f = d.R.farland; if (f.__timed) return true; f.__timed = { frame: [], got: [] };
    for (const name of ['frame', 'got']) { const fn = f[name]; f[name] = function (...a) { const t = performance.now(); try { return fn.apply(this, a); } finally { f.__timed[name].push(performance.now() - t); } }; }
    return true`);
  const middle = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
  const ready = (dist) => until(() => dbg(`const f = d.R.farland; return f.dist === ${dist} && f.changed === false && f.shown.size > 0 && f.shown.size`), 90000, 300);
  // Seams: looking down all round from above the ground, only the chunks and the far land drawn, the sky
  // magenta: any magenta below the horizon is a hole in the ground
  const holes = async () => {
    const out = [];
    for (let a = 0; a < 4; a++) {
      await dbg(`Object.assign(d.S.player, { yaw: ${a} * Math.PI / 2 + 0.3, pitch: -0.55 }); return 1`);
      for (let i = 0; i < 4; i++) await frame(p);
      out.push(await dbg(`const R = d.R, T = R.T, r = R.renderer;
        const keep = new Set([R.farland.group]), opaque = new T.MeshBasicMaterial({ color: 0x2040a0 }), mats = [];
        // (the chunks' water drawn opaque: what's under it is the near land's business)
        for (const m of R.chunkMeshes.values()) { if (m.solid) keep.add(m.solid); if (m.water) { keep.add(m.water); mats.push([m.water, m.water.material]); m.water.material = opaque; } }
        const hidden = R.scene.children.filter((o) => !keep.has(o) && o.visible);
        for (const o of hidden) o.visible = false;
        const bg = R.scene.background, cc = new T.Color(), ca = r.getClearAlpha(); r.getClearColor(cc);
        R.scene.background = null; r.setClearColor(0xff00ff, 1);
        const W = 160, H = 120, rt = new T.WebGLRenderTarget(W, H), px = new Uint8Array(W * H * 4), cam = R.camera, aspect = cam.aspect;
        cam.aspect = W / H; cam.clearViewOffset(); cam.updateProjectionMatrix();
        r.setRenderTarget(rt); r.render(R.scene, cam); r.readRenderTargetPixels(rt, 0, 0, W, H, px);
        // magenta below the horizon, in patches of 3 pixels or more (a lone pixel is the screen rounding where
        // faces meet, near land and far land alike; a gap is a run of them)
        const mag = new Uint8Array(W * H), seen = new Uint8Array(W * H);
        for (let y = 0; y < H * 0.6; y++) for (let x = 0; x < W; x++) { const i = (x + y * W) * 4; if (px[i] > 240 && px[i + 1] < 16 && px[i + 2] > 240) mag[x + y * W] = 1; }
        let n = 0;
        for (let s = 0; s < W * H; s++) {
          if (!mag[s] || seen[s]) continue;
          const st = [s], part = []; seen[s] = 1;
          while (st.length) { const c = st.pop(), x = c % W, y = (c / W) | 0; part.push(c);
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy, q = X + Y * W; if (X >= 0 && Y >= 0 && X < W && Y < H && mag[q] && !seen[q]) { seen[q] = 1; st.push(q); } } }
          if (part.length >= 3) n += part.length;
        }
        r.setRenderTarget(null); rt.dispose(); opaque.dispose();
        cam.aspect = aspect; cam.setViewOffset(320, 265, 0, 0, 320, 225); cam.updateProjectionMatrix();
        R.scene.background = bg; r.setClearColor(cc, ca);
        for (const o of hidden) o.visible = true;
        for (const [m, mat] of mats) m.material = mat;
        return n`));
    }
    return out;
  };
  await p.goto(BASE + 'play.html?g=cragmoor');
  await until(() => dbg('return !!d.R?.farland'), 30000, 50);
  await timeIt();                                  // before its first batches come
  await until(() => dbg('return d.world && d.world.chunks.size >= 9'), 30000, 300);
  // main menu → Singleplayer → Create New World → create, each press seen landing on the next page
  const where = () => dbg('return d.S.phase + ":" + d.home.page');
  for (let i = 0; i < 4 && (await dbg("return d.S.phase")) === 'title'; i++) { const was = await where(); await p.keyboard.press('z'); await until(async () => (await where()) !== was, 3000, 50); }
  await until(() => dbg("return !d.S.player.frozen && d.S.phase === 'play'"), 30000, 300);
  check('Distant land is on (Far) by default', await dbg('return d.S.opts.farLand') === 2);
  await dbg("d.S.setMode('creative'); Object.assign(d.S.player, { y: d.S.player.y + 20, flying: true, pitch: -0.05, vx: 0, vy: 0, vz: 0 }); d.setTime(0.25); d.S.timeLock = true; d.setWeather('clear', { now: true });");
  const shown = await ready(1024);
  check('the far land is built in its worker and shown, in a few batches', shown >= 4 && shown <= 30, `${shown} batches`);
  await until(() => dbg('return d.world.chunks.size >= 60 && d.R.chunkMeshes.size >= 40'), 60000, 300);
  await ready(1024);
  // steady: count a few frames' main-thread cost and the draw calls with it on
  await dbg('const s = d.R.farland.stats; s.frameMs = 0; s.frames = 0; d.R.farland.__timed.frame.length = 0;');
  for (let i = 0; i < 20; i++) await frame(p);
  const on = JSON.parse(await dbg(`const f = d.R.farland, s = f.stats; return JSON.stringify({ mean: s.frameMs / Math.max(1, s.frames), frames: f.__timed.frame,
    shown: s.shown, bytes: s.bytes, quads: s.quads, vis: f.group.visible, far: d.R.camera.far, fog: d.R.scene.fog.far })`));
  on.ms = middle(on.frames);
  Object.assign(on, await drawCost());
  await draw3d(p); await p.screenshot({ path: path.join(OUT, 'cragmoor-farland-on.png'), clip: { x: 0, y: 0, width: 669, height: 471 } });
  check('the camera and the fog reach out to it', on.vis && on.far >= 1200 && on.fog > 600, `camera ${Math.round(on.far)}, fog ${Math.round(on.fog)}`);
  check(`little main-thread time a frame (${on.ms.toFixed(3)} ms)`, on.ms < 0.5, `middle of ${on.frames.length} frames; mean frame ${on.mean.toFixed(3)} ms`);
  check(`little memory: ${(on.bytes / 1e6).toFixed(1)} MB for ${Math.round(on.quads / 1000)}k faces`, on.bytes > 0 && on.bytes < 5e6);
  check(`few draw calls: ${on.calls} more (of ${on.shown} batches), ${Math.round(on.tris / 1000)}k triangles`, on.calls > 0 && on.calls <= 30 && on.tris < 120000);
  const seen = await holes();
  check('no sky through the ground where the far land meets the chunks, all round', Array.isArray(seen) && seen.every((n) => n === 0), JSON.stringify(seen));
  // a slow walk away: the near batches are built again round you, and still no holes
  await dbg('d.S.player.x += 90; d.S.player.z += 40; d.R.farland.__timed.got.length = 0;');
  // (and up to 20 blocks over the ground there, as at the start: in hilly land the move alone can put you inside
  // a hill, where you'd look out through the backs of every block, near land and far)
  await until(() => dbg('const P = d.S.player; let top = -1; for (let z = -2; z <= 2; z++) for (let x = -2; x <= 2; x++) { const y = d.world.surface(Math.floor(P.x) + x, Math.floor(P.z) + z); if (y < 0) return false; top = Math.max(top, y); } P.y = Math.max(P.y, top + 21); return true'), 60000, 100);
  await until(() => dbg('const f = d.R.farland; return f.at && Math.abs(f.at[0] - d.S.player.x) < 1 && f.changed === false'), 90000, 300);
  await until(() => dbg('const R = d.R, P = d.S.player, cx = Math.floor(P.x / 16), cz = Math.floor(P.z / 16); let n = 0; for (let z = -3; z <= 3; z++) for (let x = -3; x <= 3; x++) if (R.chunkMeshes.has((cx + x) + "," + (cz + z))) n++; return n >= 49'), 60000, 300);
  const moved = JSON.parse(await dbg('const f = d.R.farland, s = f.stats; return JSON.stringify({ builds: f.__timed.got, sample: s.sampleMs / Math.max(1, s.sampled) })'));
  check(`moving on: the batches round you are built again, each taken in ${middle(moved.builds).toFixed(2)} ms on the main thread`, moved.builds.length > 0 && middle(moved.builds) < 3,
    `middle of ${moved.builds.length}; a batch built in the worker in ${moved.sample.toFixed(0)} ms`);
  const seen2 = await holes();
  check('after moving on: still no sky through the ground', Array.isArray(seen2) && seen2.every((n) => n === 0), JSON.stringify(seen2));
  await dbg('d.S.opts.farLand = 0; d.S.optsChanged = true;');
  for (let i = 0; i < 6; i++) await frame(p);
  const off = JSON.parse(await dbg('const f = d.R.farland; return JSON.stringify({ vis: f.group.visible, batches: f.batches.size, far: d.R.camera.far, fog: d.R.scene.fog.far })'));
  check('Off: none drawn, the fog and camera as before', !off.vis && off.batches === 0 && off.far === 1200 && off.fog < 200, JSON.stringify(off));
  await dbg('d.S.opts.farLand = 3; d.S.optsChanged = true;');
  const very = await ready(2048);
  const vc = await drawCost();
  check(`Very far: two kilometres in ${very} batches, ${vc.calls} draw calls, ${Math.round(vc.tris / 1000)}k triangles`, very >= 4 && vc.calls <= 30 && vc.tris < 200000);
  check('no errors', !p.errors.length, p.errors.slice(0, 3).join(' | '));
  await b.close();
  done();
})();
