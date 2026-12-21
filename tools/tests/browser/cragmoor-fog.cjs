// Cragmoor's distance fog in the browser, with Shaders on: it is plain, clear and constant. In a closed stone room
// deep underground rain draws the same picture as clear weather; out in the open the fog starts and ends at the same
// distances in clear weather, rain and a storm (weather never thickens or greys it), with Shaders
// on or off.
// Pictures in tools/tests/out/fog-*.png.
//
//   node tools/tests/browser/cragmoor-fog.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const fs = require('node:fs');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, until, frame } = require('../lib/browser.cjs');

(async () => {
  const b = await launch({ gl: true });
  const { ctx, p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, draws: 'asked' });   // (nothing drawn till the pictures)
  await ctx.addInitScript(() => { try { if (!sessionStorage.getItem('set')) { sessionStorage.setItem('set', '1'); localStorage.setItem('fa:cragmoor/device/opts', JSON.stringify({ v: { v: 4, shaders: true, shadows: false }, at: 0 })); } } catch {} });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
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
  // a still world; the game's frames draw nothing (software WebGL is slow): only the pictures taken here are drawn
  await dbg(`d.S.setMode('creative'); d.S.timeLock = true; d.S.time = 0.3;
    d.S.mobs.length = 0; d.S.player.flying = true;
    const R = d.R, draw = R.render, fr = R.frame; R.render = function () {};
    R.frame = function (v, w) { d.S.mobs.length = 0; this.U.uTime.value = 40; const r = fr.call(this, v, w); this.clouds.visible = false; return r; };
    window.__pics = {};
    window.__cap = (name) => { const r = R.renderer, gl = r.getContext(); const pts = R.scene.children.filter((o) => o.isPoints || o.isLineSegments), vis = pts.map((o) => o.visible); pts.forEach((o) => { o.visible = false; }); draw.call(R);
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); pts.forEach((o, i) => { o.visible = vis[i]; }); window.__pics[name] = { px, w, h }; return name; };
    window.__diff = (a, b) => { const A = window.__pics[a].px, B = window.__pics[b].px; let sum = 0, n = 0, ch = 0;
      for (let i = 0; i < A.length; i += 4) { const dd = Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]); sum += dd; n++; if (dd > 24) ch++; }
      return { mean: sum / n / 3, changed: ch / n * 100 }; };
    window.__png = (name) => { const { px, w, h } = window.__pics[name], W = w >> 1, H = h >> 1, c = document.createElement('canvas'); c.width = W; c.height = H;
      const x = c.getContext('2d'), im = x.createImageData(W, H);
      for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) { const s = ((h - 1 - y * 2) * w + i * 2) * 4, o = (y * W + i) * 4; im.data[o] = px[s]; im.data[o + 1] = px[s + 1]; im.data[o + 2] = px[s + 2]; im.data[o + 3] = 255; }
      x.putImageData(im, 0, 0); return c.toDataURL('image/png').slice(22); };
    return 1`);
  const save = async (pic) => fs.writeFileSync(path.join(OUT, `fog-${pic}.png`), Buffer.from(await dbg(`return window.__png('${pic}')`), 'base64'));
  const diff = async (a, c) => JSON.parse(await dbg(`return JSON.stringify(window.__diff('${a}', '${c}'))`));
  let cam = null;
  const put = () => dbg(`Object.assign(d.S.player, ${JSON.stringify(cam)}, { vx: 0, vy: 0, vz: 0 }); return 1`);
  const frames = async (n) => { for (let i = 0; i < n; i++) { await put(); await frame(p); } };
  const weather = async (k) => { await dbg(`d.setWeather('${k}', { now: true }); return 1`); await frames(40); };
  const shot = async (name) => { await frames(2); return dbg(`return window.__cap('${name}')`); };
  const fogNow = async () => JSON.parse(await dbg('const f = d.R.scene.fog, u = d.R.U; return JSON.stringify([f.near, f.far, u.uFogNear.value, u.uFogFar.value, d.R.rich])'));

  // ---- a closed stone room deep underground, lit by torches
  const at = JSON.parse(await dbg(`const P = d.S.player, w = d.world, x0 = Math.floor(P.x), z0 = Math.floor(P.z), y0 = 12;
    for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) for (let h = -1; h <= 6; h++) { const edge = Math.abs(x) === 5 || Math.abs(z) === 5 || h === -1 || h === 6; w.set(x0 + x, y0 + h, z0 + z, edge ? 1 : 0, 0); }
    w.set(x0 - 3, y0, z0 - 4, 20, 0); w.set(x0 + 3, y0, z0 - 4, 20, 0); w.set(x0, y0, z0 + 4, 20, 0);
    return JSON.stringify([x0, y0, z0])`));
  cam = { x: at[0] + 0.5, y: at[1] + 1, z: at[2] + 3.5, yaw: 0, pitch: -0.15 };
  await frames(10);
  await until(async () => { await put(); return dbg(`return d.world.light(${at[0]}, ${at[1] + 1}, ${at[2] - 3}).blk > 6`); }, 30000, 300);
  await weather('clear'); await shot('cave-clear'); await save('cave-clear');
  await weather('rain'); await shot('cave-rain'); await save('cave-rain');
  const rain = await diff('cave-clear', 'cave-rain');
  check(`in a closed cave, rain draws the same picture as clear weather (no fog underground: ${rain.mean.toFixed(2)} mean)`, rain.mean < 0.5 && rain.changed < 0.5, JSON.stringify(rain));
  await weather('clear');

  // ---- the same in the open: the rain's haze and the mist are there
  const top = JSON.parse(await dbg(`return JSON.stringify(d.world.surface(${at[0] + 30}, ${at[2]}))`));
  cam = { x: at[0] + 30.5, y: top + 6, z: at[2] + 0.5, yaw: 0, pitch: -0.2 };
  await frames(10);
  await weather('clear'); await shot('open-clear'); await save('open-clear');
  const fogs = [];
  for (const k of ['clear', 'rain', 'storm']) { await weather(k); fogs.push(await fogNow()); }
  const same = fogs.every((f) => f[0] === fogs[0][0] && f[1] === fogs[0][1] && f[2] === f[0] && f[3] === f[1]);
  check(`out in the open the fog is the same in clear weather, rain and a storm (${fogs.map((f) => Math.round(f[0]) + '-' + Math.round(f[1])).join(', ')})`, same && fogs[0][1] > 40, JSON.stringify(fogs));
  await weather('clear');
  await dbg('d.R.setRich(false); return 1'); await frames(3);
  const plain = await fogNow();
  check('…and the same with Shaders off', plain[0] === fogs[0][0] && plain[1] === fogs[0][1], JSON.stringify(plain));
  check('no errors', !errors.length, errors.slice(0, 3).join(' | '));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
