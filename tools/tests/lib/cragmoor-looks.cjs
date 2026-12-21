// The Cragmoor looks tests' shared start (browser/cragmoor-looks.cjs, cragmoor-looks-sky.cjs): a world opened with
// Shaders on and shadows off, still (the clock stopped, clear skies, no creatures, the shaders' clock held), its
// frames laid out but not drawn, and the tools to build a scene, take a picture of it (straight from the canvas,
// after the bloom and grade), compare two, save one to tools/tests/out/looks-<name>.png, and time an effect's
// main-thread cost and count its draw calls. Each file builds its own scenes on it, so the two run side by side.

const path = require('node:path');
const fs = require('node:fs');
const { BASE, OUT, DUO_OPEN, launch, page, check, until, frame } = require('./browser.cjs');

const EFFECTS = ['lamps', 'water', 'mist', 'rays', 'night', 'wet', 'fireflies', 'glow', 'grade', 'grass'];
const all = (v) => Object.fromEntries(EFFECTS.map((e) => [e, v]));

async function openLooks() {
  const b = await launch({ gl: true });
  const { ctx, p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, draws: 'asked' });   // (nothing drawn till the pictures)
  // shadows off (software WebGL draws a frame in a fraction of the time), as a player can set
  await ctx.addInitScript(() => { try { if (!sessionStorage.getItem('set')) { sessionStorage.setItem('set', '1'); localStorage.setItem('fa:cragmoor/device/opts', JSON.stringify({ v: { v: 4, shaders: true, shadows: false }, at: 0 })); } } catch {} });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/build\.json|404/.test(m.text()) || /shader|program/i.test(m.text()) && m.type() === 'warning') errors.push(m.text().slice(0, 300)); });
  const dbg = (src) => p.evaluate(async (s) => {
    const m = await import('/games/cragmoor/game.js');
    const AF = (async () => {}).constructor;
    try { return await new AF('d', s)(m._debug); } catch (e) { return 'ERR ' + e.message; }
  }, src);
  await p.goto(BASE + 'play.html?g=cragmoor');
  await until(() => dbg('return d.world && d.world.chunks.size >= 9'), 60000, 300);
  // main menu → Singleplayer → Create New World → create, each press seen landing on the next page
  const where = () => dbg('return d.S.phase + ":" + d.home.page');
  for (let i = 0; i < 4 && (await dbg('return d.S.phase')) === 'title'; i++) { const was = await where(); await p.keyboard.press('z'); await until(async () => (await where()) !== was, 3000, 50); }
  await until(() => dbg("return !d.S.player.frozen && d.S.phase === 'play'"), 60000, 300);
  await p.evaluate(() => { window.__faDraws = Infinity; });   // (the pictures below draw through R.render's own)
  // a still world: the clock stopped, clear skies, no creatures; the shaders' clock held still too, so two pictures
  // differ only by what was turned on
  await dbg(`d.S.setMode('creative'); d.S.timeLock = true; d.setWeather('clear', { now: true });
    d.S.mobs.length = 0; d.S.player.flying = true;
    const R = d.R, fr = R.frame, draw = R.render;
    R.frame = function (v, w) { d.S.mobs.length = 0; this.U.uTime.value = 40 - (v.dt || 0); const r = fr.call(this, v, w); this.clouds.visible = false; return r; };
    // the game's own frames run on but draw nothing (software WebGL is slow): only the pictures taken here are drawn
    R.render = function () {};
    window.__pics = {};
    // a picture of what's drawn now (with Shaders: after the bloom and grade), straight from the canvas
    // (still: without the torch flames and points, which flicker by chance)
    window.__cap = (name, still) => { const r = R.renderer, gl = r.getContext();
      const hide = still ? [...(R.flames || []), ...R.scene.children.filter((o) => o.isPoints)] : [], vis = hide.map((o) => o.visible); hide.forEach((o) => { o.visible = false; });
      draw.call(R); const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); hide.forEach((o, i) => { o.visible = vis[i]; }); window.__pics[name] = { px, w, h }; return name; };
    window.__diff = (a, b) => { const A = window.__pics[a].px, B = window.__pics[b].px; let sum = 0, n = 0, ch = 0;
      for (let i = 0; i < A.length; i += 4) { const dd = Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]); sum += dd; n++; if (dd > 12) ch++; }
      return { mean: sum / n / 3, changed: ch / n * 100 }; };
    // a picture as a PNG (flipped the right way up, half size)
    window.__png = (name) => { const { px, w, h } = window.__pics[name], W = w >> 1, H = h >> 1, c = document.createElement('canvas'); c.width = W; c.height = H;
      const x = c.getContext('2d'), im = x.createImageData(W, H);
      for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) { const s = ((h - 1 - y * 2) * w + i * 2) * 4, o = (y * W + i) * 4; im.data[o] = px[s]; im.data[o + 1] = px[s + 1]; im.data[o + 2] = px[s + 2]; im.data[o + 3] = 255; }
      x.putImageData(im, 0, 0); return c.toDataURL('image/png').slice(22); };
    // R.frame alone (no drawing), called by hand on the last frame's view: its middle time over n calls
    window.__cpu = (n) => { const v = R.lastView, w = d.world, t = []; for (let i = 0; i < n; i++) { const s = performance.now(); fr.call(R, v, w); t.push(performance.now() - s); } t.sort((a, b) => a - b); return t[n >> 1]; };
    // draw calls and triangles of the view (no shadow map)
    window.__calls = () => { const r = R.renderer, i = r.info, auto = i.autoReset; i.autoReset = false; i.reset(); r.shadowMap.needsUpdate = false; r.setRenderTarget(null); r.render(R.scene, R.camera); const o = [i.render.calls, i.render.triangles]; i.autoReset = auto; i.reset(); return o; };
    return 1`);
  const save = async (name) => fs.writeFileSync(path.join(OUT, `looks-${name}.png`), Buffer.from(await dbg(`return window.__png('${name}')`), 'base64'));
  const force = (o) => dbg(`d.R.looksForce = ${JSON.stringify(o)}; return 1`);
  // a scene: where the camera is, the hour, and what the looks are told about the world (R.looksOverride)
  const scene = async (setup, over = {}) => {
    const r = await dbg(`d.R.looksOverride = ${JSON.stringify(over)}; { ${setup}; } const Q = d.S.player; Q.vx = Q.vy = Q.vz = 0; window.__cam = { x: Q.x, y: Q.y, z: Q.z, yaw: Q.yaw, pitch: Q.pitch }; return 1`);
    if (r !== 1) throw new Error('scene: ' + r);
  };
  const hold = () => dbg('Object.assign(d.S.player, window.__cam, { vx: 0, vy: 0, vz: 0 }); return 1');
  const settle = async (n = 3) => { for (let i = 0; i < n; i++) { await hold(); await frame(p); } };
  const shot = async (name, still = false) => { await hold(); await frame(p); await hold(); return dbg(`return window.__cap('${name}', ${still})`); };
  const diff = async (a, c) => JSON.parse(await dbg(`return JSON.stringify(window.__diff('${a}', '${c}'))`));
  const shaders = async (on) => { await dbg(`d.S.opts.shaders = ${on}; d.S.optsChanged = true; return 1`); await settle(4); };
  const costs = {};
  // one effect: its picture off and on (the rest on), the difference, and its main-thread time and draw calls
  // (the grass near you gathered first, so it's the same in both pictures)
  const gathered = () => until(async () => { await hold(); await frame(p); return dbg('return !d.R.grassDirty && !d.R.grass?.job'); }, 20000, 50);
  const effect = async (e, label, minMean = 0.4) => {
    await force(all(1)); await settle(2); await gathered();
    await force({ ...all(1), [e]: 0 }); await settle(3); await shot(`${e}-off`);
    await force(all(1)); await settle(3); await shot(`${e}-on`);
    const [off, on] = JSON.parse(await dbg(`const R = d.R, m = () => [window.__cpu(15), window.__calls()];
      R.looksForce = ${JSON.stringify({ ...all(1), [e]: 0 })}; window.__cpu(3); const a = m();
      R.looksForce = ${JSON.stringify(all(1))}; window.__cpu(3); const b = m(); return JSON.stringify([a, b])`));
    await save(`${e}-off`); await save(`${e}-on`);
    const dd = await diff(`${e}-off`, `${e}-on`);
    costs[e] = { ms: +(on[0] - off[0]).toFixed(3), calls: on[1][0] - off[1][0], tris: on[1][1] - off[1][1] };
    check(`${label}: on, the picture changes (${dd.mean.toFixed(2)} mean, ${dd.changed.toFixed(1)}% of pixels)`, dd.mean > minMean, JSON.stringify(dd));
    check(`…costing little: ${costs[e].ms} ms a frame on the main thread, ${costs[e].calls} draw calls, ${costs[e].tris} triangles`, costs[e].ms < 0.6 && costs[e].calls <= 1 && costs[e].tris < 40000, JSON.stringify({ off, on }));
    return dd;
  };
  const ground = 'const P = d.S.player, w = d.world, x0 = Math.floor(P.x), z0 = Math.floor(P.z), y0 = w.surface(x0, z0);';
  return { b, p, dbg, errors, save, force, scene, hold, settle, shot, diff, shaders, costs, gathered, effect, ground };
}

module.exports = { EFFECTS, all, openLooks };
