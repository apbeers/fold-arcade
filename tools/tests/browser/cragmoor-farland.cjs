// Cragmoor's distant land (games/cragmoor/farland.js) in the browser: with Options → Distant land on, the far
// tiles come from their worker and are drawn past the chunks, the fog and the camera reach out to them, it
// costs few draw calls and little main-thread time a frame, Off takes it all away, and nothing errors.
// (Heights against the real chunks, the tiles and sampling speed: bots/cragmoor-farland.mjs.)
//
//   node tools/tests/browser/cragmoor-farland.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, until, frame } = require('../lib/browser.cjs');

(async () => {
  const b = await launch({ gl: true });
  const { p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, fast3d: { shadows: false } });
  // The far land's draw calls and triangles: the same frame drawn twice at once, with it and without it, so
  // nothing else (chunks still loading, creatures, the kit drawing twice in a frame) is in the difference
  const drawCost = async () => JSON.parse(await dbg(`const R = d.R, r = R.renderer, i = r.info, g = R.farland.group, vis = g.visible, auto = i.autoReset;
    i.autoReset = false;
    const draw = (on) => { g.visible = on; i.reset(); r.setRenderTarget(null); r.render(R.scene, R.camera); return [i.render.calls, i.render.triangles]; };
    const [c1, t1] = draw(true), [c0, t0] = draw(false);
    g.visible = vis; i.autoReset = auto; i.reset();
    return JSON.stringify({ calls: c1 - c0, tris: t1 - t0 })`));
  // its main-thread time: each frame's and each tile's, timed one by one, the middle one counted (a frame
  // the busy machine paused in the middle of says nothing about the far land)
  const timeIt = () => dbg(`const f = d.R.farland; if (f.__timed) return true; f.__timed = { frame: [], got: [] };
    for (const name of ['frame', 'got']) { const fn = f[name]; f[name] = function (...a) { const t = performance.now(); try { return fn.apply(this, a); } finally { f.__timed[name].push(performance.now() - t); } }; }
    return true`);
  const middle = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
  const dbg = (src) => p.evaluate(async (s) => {
    const m = await import('/games/cragmoor/game.js');
    try { return new Function('d', s)(m._debug); } catch (e) { return 'ERR ' + e.message; }
  }, src);
  await p.goto(BASE + 'play.html?g=cragmoor');
  await until(() => dbg('return !!d.R?.farland'), 30000, 50);
  await timeIt();                                  // before its first tiles come
  await until(() => dbg('return d.world && d.world.chunks.size >= 9'), 30000, 300);
  await p.keyboard.press('z'); await frame(p); await p.keyboard.press('z');     // Singleplayer → Create
  await until(() => dbg("return !d.S.player.frozen && d.S.phase === 'play'"), 30000, 300);
  check('Distant land is on (Far) by default', await dbg('return d.S.opts.farLand') === 2);
  await dbg("d.S.setMode('creative'); Object.assign(d.S.player, { y: d.S.player.y + 20, flying: true, pitch: -0.05, vx: 0, vy: 0, vz: 0 }); d.S.time = 0.25; d.S.timeLock = true;");
  const ready = await until(() => dbg('const f = d.R.farland; return f.shown.size > 0 && f.want.every((w) => f.tiles.get(w.key)?.mesh) && f.shown.size'), 60000, 300);
  check('the far tiles are made in their worker and shown', ready > 10, `${ready} tiles`);
  await until(() => dbg('return d.world.chunks.size >= 60'), 30000, 300);
  // steady: count a few frames' main-thread cost and the draw calls with it on
  await dbg('const s = d.R.farland.stats; s.frameMs = 0; s.frames = 0; d.R.farland.__timed.frame.length = 0;');
  for (let i = 0; i < 20; i++) await frame(p);
  const on = JSON.parse(await dbg(`const f = d.R.farland, s = f.stats; return JSON.stringify({ mean: s.frameMs / Math.max(1, s.frames), frames: f.__timed.frame, builds: f.__timed.got,
    drawn: s.drawn, vis: f.group.visible, far: d.R.camera.far, fog: d.R.scene.fog.far, view: d.viewDistance ? d.viewDistance(d.S.opts) : 0 })`));
  on.ms = middle(on.frames); on.build = middle(on.builds);
  Object.assign(on, await drawCost());
  await p.screenshot({ path: path.join(OUT, 'cragmoor-farland-on.png'), clip: { x: 0, y: 0, width: 669, height: 471 } });
  check('the camera and the fog reach out to it', on.vis && on.far >= 1200 && on.fog > 600, `camera ${Math.round(on.far)}, fog ${Math.round(on.fog)}`);
  check(`little main-thread time a frame (${on.ms.toFixed(3)} ms), a tile built in ${on.build.toFixed(2)} ms`, on.ms < 0.5 && on.build < 3,
    `middle of ${on.frames.length} frames and ${on.builds.length} tiles; mean frame ${on.mean.toFixed(3)} ms`);
  await dbg('d.S.opts.farLand = 0; d.S.optsChanged = true;');
  for (let i = 0; i < 6; i++) await frame(p);
  const off = JSON.parse(await dbg('const f = d.R.farland; return JSON.stringify({ vis: f.group.visible, tiles: f.tiles.size, far: d.R.camera.far, fog: d.R.scene.fog.far })'));
  check(`few draw calls: ${on.calls} more (of ${on.drawn} tiles in range), ${Math.round(on.tris / 1000)}k triangles`, on.calls > 0 && on.calls <= 30 && on.tris < 120000);
  check('Off: none drawn, the fog and camera as before', !off.vis && off.tiles === 0 && off.far === 1200 && off.fog < 200, JSON.stringify(off));
  await dbg('d.S.opts.farLand = 3; d.S.optsChanged = true;');
  const very = await until(() => dbg('const f = d.R.farland; return f.dist === 2048 && f.shown.size > 0 && f.want.every((w) => f.tiles.get(w.key)?.mesh) && f.shown.size'), 60000, 300);
  check('Very far: two kilometres of tiles', very > 10, `${very} tiles`);
  check('no errors', !p.errors.length, p.errors.slice(0, 3).join(' | '));
  await b.close();
  done();
})();
