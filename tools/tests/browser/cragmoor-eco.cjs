// Battery saver in Cragmoor, measured (games/cragmoor/eco.js, kit/eco.js): a busy scene (a village at night in
// a storm, a fire, 60 creatures and people, Shaders and Shadows on as a new phone has them) is timed with eco
// off and on: the game's update and the whole drawn frame (3D and shadow passes, on software WebGL, so the
// GPU's work counts as CPU here), each call timed and the middle one kept, and the draw calls of one frame.
// The work a second is the frame's cost times the frames drawn (60 a second off, the kit's 30 on: browser/eco.cjs
// checks the cap) plus 60 updates; eco must cut it by half at least. Also: Eco shows in the pause menu, the
// stats overlay and the Performance report, and the player's options are kept as they were.
// (What the battery itself saves can't be measured here: only the work.)
//
//   node tools/tests/browser/cragmoor-eco.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, until, frame, menu } = require('../lib/browser.cjs');

(async () => {
  const b = await launch({ gl: true });
  const { p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869 });
  const dbg = (src) => p.evaluate(async (s) => {
    const m = await import('/games/cragmoor/game.js');
    const AsyncFunction = (async () => {}).constructor;
    try { return await new AsyncFunction('d', 'm', s)(m._debug, m); } catch (e) { return 'ERR ' + e.message; }
  }, src);
  const middle = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
  await p.goto(BASE + 'play.html?g=cragmoor');
  await until(() => dbg('return d.world && d.world.chunks.size >= 9'), 40000, 300);
  await p.keyboard.press('z'); await frame(p); await p.keyboard.press('z');     // Singleplayer → Create
  await until(() => dbg("return !d.S.player.frozen && d.S.phase === 'play'"), 40000, 300);
  const optsBefore = await dbg('return JSON.stringify(d.S.opts)');
  await dbg("d.S.setMode('creative'); d.S.time = 0.9; d.S.timeLock = true; d.setWeather('storm', { now: true }); return true");
  await until(() => dbg('return d.world.chunks.size >= 40'), 40000, 300);
  await dbg(`const P = d.S.player, w = d.world, x0 = Math.floor(P.x), z0 = Math.floor(P.z), y0 = w.surface(x0, z0) + 1;
    for (let i = 0; i < 24; i++) d.S.mobs.push(d.spawnMob('villager', x0 - 12 + (i % 6) * 4, y0 + 1, z0 + 6 + Math.floor(i / 6) * 3));
    const kinds = ['cow', 'sheep', 'hen', 'pig', 'shambler', 'skitter'];
    for (let i = 0; i < 40; i++) d.S.mobs.push(d.spawnMob(kinds[i % 6], x0 - 15 + (i % 10) * 3, y0 + 1, z0 - 15 + Math.floor(i / 10) * 3));
    for (let dz = 0; dz < 10; dz++) for (let dx = 0; dx < 10; dx++) { w.set(x0 + 8 + dx, y0, z0 - 5 + dz, 12, 0); for (let h = 1; h <= 3; h++) w.set(x0 + 8 + dx, y0 + h, z0 - 5 + dz, 0, 0); w.set(x0 + 8 + dx, y0 + 4, z0 - 5 + dz, 12, 0); }
    for (let i = 0; i < 30; i++) d.fire.setFire(x0 + 8 + (i % 10), y0 + 1, z0 - 5 + Math.floor(i / 10) * 3);
    Object.assign(P, { x: x0 + 0.5, y: y0 + 6, z: z0 + 0.5, flying: true, pitch: -0.3, yaw: 2.5, vx: 0, vy: 0, vz: 0 });
    const t = window.__eco = { update: [], draw: [] };
    const g = m.default, upd = g.update, k3 = d.kk.three, draw = k3.render;
    g.update = function (...a) { const s = performance.now(); try { return upd.apply(this, a); } finally { t.update.push(performance.now() - s); } };
    k3.render = function (...a) { const s = performance.now(); try { return draw.apply(this, a); } finally { t.draw.push(performance.now() - s); } };
    return true`);

  // One mode's numbers: settle, then time `n` drawn frames; the draw calls of one whole frame (shadow pass too).
  async function measure(eco, n) {
    await dbg(`d.kk.eco.set(${eco}); return true`);
    await until(() => dbg(`return d.eco.ecoOn() === ${eco} && d.world.radius === ${eco ? 4 : 'd.world.radius'}`), 10000, 200);
    for (let i = 0; i < 4; i++) await frame(p);
    await dbg('for (const k in window.__eco) window.__eco[k].length = 0; d.sched.ecoStats.skipped = 0; return true');
    const sys0 = JSON.parse(await dbg('return JSON.stringify(d.kk.perf.systems().reduce((a, s) => a + s.n, 0))'));
    for (let i = 0; i < n; i++) await frame(p);
    const calls = JSON.parse(await dbg(`const R = d.R, r = R.renderer, i = r.info, auto = i.autoReset; i.autoReset = false; i.reset();
      r.shadowMap.needsUpdate = true; R.render(); const out = i.render.calls; i.autoReset = auto; i.reset(); return JSON.stringify(out)`));
    const r = JSON.parse(await dbg(`return JSON.stringify({ ...window.__eco, skipped: d.sched.ecoStats.skipped, ratio: d.R.renderer.getPixelRatio(),
      shadows: d.R.renderer.shadowMap.enabled, rich: !!d.R.rich, far: d.R.farland?.level ?? null, sys: d.kk.perf.systems().reduce((a, s) => a + s.n, 0) })`));
    return { update: middle(r.update), draw: middle(r.draw), calls, ratio: r.ratio, shadows: r.shadows, rich: r.rich, far: r.far, skipped: r.skipped, sysRuns: r.sys - sys0, frames: r.draw.length };
  }
  const off = await measure(false, 8);
  const on = await measure(true, 8);
  await p.screenshot({ path: path.join(OUT, 'cragmoor-eco.png'), clip: { x: 0, y: 0, width: 669, height: 471 } });
  const perSec = (m, fps) => m.draw * fps + m.update * 60;
  const workOff = perSec(off, 60), workOn = perSec(on, 30);
  console.log(`  eco off: update ${off.update.toFixed(2)} ms, frame ${off.draw.toFixed(1)} ms, ${off.calls} draw calls, pixel ratio ${off.ratio} → ${workOff.toFixed(0)} ms of work a second at 60 fps`);
  console.log(`  eco on:  update ${on.update.toFixed(2)} ms, frame ${on.draw.toFixed(1)} ms, ${on.calls} draw calls, pixel ratio ${on.ratio}, ${on.skipped} system runs left out → ${workOn.toFixed(0)} ms a second at 30 fps (${Math.round((1 - workOn / workOff) * 100)}% less)`);
  check('eco off draws as set: shadows, shaders, 2x', off.shadows && off.rich && off.ratio === 2, JSON.stringify(off));
  check('eco on: shadows and shaders off, one pixel per point, distant land Near', !on.shadows && !on.rich && on.ratio === 1 && (on.far == null || on.far <= 1), JSON.stringify(on));
  check('eco on: a drawn frame costs well under half as much', on.draw < off.draw * 0.5, `${on.draw.toFixed(1)} vs ${off.draw.toFixed(1)} ms`);
  check('eco on: fewer draw calls (no shadow pass)', on.calls < off.calls, `${on.calls} vs ${off.calls}`);
  check('eco on: the scheduler leaves out slower and off systems\' runs', on.skipped > 0, `${on.skipped}`);
  check('eco on: the game\'s update costs no more', on.update <= off.update * 1.25 + 0.3, `${on.update.toFixed(2)} vs ${off.update.toFixed(2)} ms`);
  check('eco cuts the work a second by half at least (frames at 30 a second, each cheaper)', workOn <= workOff * 0.5, `${workOn.toFixed(0)} vs ${workOff.toFixed(0)} ms a second`);
  // where it shows
  const lines = await dbg('return JSON.stringify(d.kk.perf.lines(8))');
  check('the Performance report and the stats overlay note eco', /eco on/.test(lines), lines);
  check('the player\'s options are as they were', await dbg('return JSON.stringify(d.S.opts)') === optsBefore);
  await p.keyboard.press('Enter');
  const m = await until(() => menu(p).then((x) => x !== 'closed' && x), 8000);
  check('the pause menu shows Eco is on', /battery saver is on/.test(m || '') && /Eco: On/.test(m || ''), m);
  await dbg('d.kk.eco.set(null); return true');
  check('no errors', !p.errors.length, p.errors.join('; '));
  await b.close();
  done();
})();
