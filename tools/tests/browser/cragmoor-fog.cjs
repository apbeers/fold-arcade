// Cragmoor's fog in the browser: a fog bank lying on the land (the weather's low clouds, render/clouds.js) doesn't
// flicker where it meets the ground (its faces used to lie exactly in the ground's and fought it), and fog stays out
// of caves: in a closed stone room deep underground, foggy weather draws the same picture as clear weather (weather
// fog, fog banks and valley mist fade out under no sky, render/looks.js skyOpenAt). With Shaders on and off.
// Pictures in tools/tests/out/fog-*.png.
//
//   node tools/tests/browser/cragmoor-fog.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const fs = require('node:fs');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, until, frame } = require('../lib/browser.cjs');

(async () => {
  const b = await launch({ gl: true });
  const { p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, fast3d: { shadows: false } });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const dbg = (src) => p.evaluate(async (s) => {
    const m = await import('/games/cragmoor/game.js');
    const AF = (async () => {}).constructor;
    try { return await new AF('d', s)(m._debug); } catch (e) { return 'ERR ' + e.message; }
  }, src);
  await p.goto(BASE + 'play.html?g=cragmoor');
  await until(() => dbg('return d.world && d.world.chunks.size >= 9'), 60000, 300);
  await p.keyboard.press('z'); await frame(p); await p.keyboard.press('z'); await frame(p); await p.keyboard.press('z');   // Singleplayer → New world: Plain → Create
  await until(() => dbg("return !d.S.player.frozen && d.S.phase === 'play'"), 60000, 300);
  // a still world; the game's frames draw nothing (software WebGL is slow): only the pictures taken here are drawn
  await dbg(`d.S.setMode('creative'); d.S.timeLock = true; d.S.time = 0.3;
    for (const s of d.sched.systems('host')) s.when = () => false;
    d.S.mobs.length = 0; d.S.player.flying = true; d.S.banner = null;
    const R = d.R, draw = R.render, fr = R.frame; R.render = function () {};
    // the shaders' clock held still, and the clouds' drift once window.__drift is set: two pictures differ only by the camera
    R.frame = function (v, w) { this.U.uTime.value = 40; const r = fr.call(this, v, w); if (window.__drift) this.clouds.userData.own.uDrift.value.copy(window.__drift); return r; };
    window.__pics = {};
    window.__cap = (name) => { const r = R.renderer, gl = r.getContext(); draw.call(R);
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); window.__pics[name] = { px, w, h }; return name; };
    window.__diff = (a, b) => { const A = window.__pics[a].px, B = window.__pics[b].px; let sum = 0, n = 0, ch = 0;
      for (let i = 0; i < A.length; i += 4) { const dd = Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]); sum += dd; n++; if (dd > 24) ch++; }
      return { mean: sum / n / 3, changed: ch / n * 100 }; };
    window.__png = (name) => { const { px, w, h } = window.__pics[name], W = w >> 1, H = h >> 1, c = document.createElement('canvas'); c.width = W; c.height = H;
      const x = c.getContext('2d'), im = x.createImageData(W, H);
      for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) { const s = ((h - 1 - y * 2) * w + i * 2) * 4, o = (y * W + i) * 4; im.data[o] = px[s]; im.data[o + 1] = px[s + 1]; im.data[o + 2] = px[s + 2]; im.data[o + 3] = 255; }
      x.putImageData(im, 0, 0); return c.toDataURL('image/png').slice(22); };
    return 1`);
  const save = async (pic, name) => fs.writeFileSync(path.join(OUT, `fog-${name}.png`), Buffer.from(await dbg(`return window.__png('${pic}')`), 'base64'));
  const diff = async (a, c) => JSON.parse(await dbg(`return JSON.stringify(window.__diff('${a}', '${c}'))`));
  const put = (o) => dbg(`Object.assign(d.S.player, ${JSON.stringify(o)}, { vx: 0, vy: 0, vz: 0 }); return 1`);
  const frames = async (n) => { for (let i = 0; i < n; i++) await frame(p); };
  const weather = (k) => dbg(`d.setWeather('${k}', { now: true }); d.S.weather.wind = d.S.weather.windT = 0; d.settleWeatherView(); return 1`);
  const shaders = async (on) => { await dbg(`d.S.opts.shaders = ${on}; d.S.optsChanged = true; return 1`); await frames(3); };

  // ---- a fog bank on flat land: ground whose top lies where the bank's faces would (y 44: its first layer's top)
  const at = JSON.parse(await dbg(`const P = d.S.player, w = d.world, x0 = Math.floor(P.x), z0 = Math.floor(P.z);
    for (let x = -14; x <= 14; x++) for (let z = -14; z <= 14; z++) { for (let y = 30; y <= 43; y++) w.set(x0 + x, y, z0 + z, 1, 0); for (let y = 44; y <= 70; y++) w.set(x0 + x, y, z0 + z, 0, 0); }
    return JSON.stringify([x0, z0])`));
  await weather('fog');
  const cam = { x: at[0] + 0.5, y: 47.2, z: at[1] + 9.5, yaw: 0, pitch: -0.32 };
  await put(cam); await frames(6);
  // (the weather's new field of clouds is made over a few frames: wait for its fog banks)
  await until(async () => { await put(cam); await frame(p); return dbg('return d.R.clouds.userData.banks.geometry.instanceCount > 0'); }, 30000, 100);
  const banks = JSON.parse(await dbg(`const C = d.R.clouds.userData, g = C.banks.geometry, A = g.attributes.iB.array, B = C.boxes.geometry.attributes.iB.array;
    let low = 0; for (let i = 0; i < C.boxes.geometry.instanceCount; i++) if (B[i * 4] < 100) low++;
    const Aa = g.attributes.iA.array, dr = C.own.uDrift.value; let under = 0, over = 0;
    for (let i = 0; i < g.instanceCount; i++) { const cx = Aa[i * 4] + dr.x + Aa[i * 4 + 2] / 2, cz = Aa[i * 4 + 1] + dr.y + Aa[i * 4 + 3] / 2; if (Math.abs(cx - ${at[0]}) < 8 && Math.abs(cz - ${at[1]}) < 8) { over++; if (A[i * 4] < 43) under++; } }
    return JSON.stringify({ n: g.instanceCount, low, under, over, see: C.bankMat.transparent && !C.bankMat.depthWrite })`));
  check(`foggy weather lays fog banks on the land (${banks.n}), drawn as a see-through haze, none among the solid clouds`, banks.n > 0 && banks.low === 0 && banks.see, JSON.stringify(banks));
  check('…lifted over the ground they lie on (none sunk into this flat land, whose top is at 44)', banks.under === 0, JSON.stringify(banks));
  for (const rich of [false, true]) {
    await shaders(rich);
    // the camera creeps forward a hair a frame (as when you walk): a face fighting the ground flickers then
    // (a new field of clouds made part way through changes the whole sky once: that's not flicker, so the creep is
    // taken again, on the same field throughout)
    const creep = async (tag) => {
      for (let tries = 0; ; tries++) {
        const ver = await dbg('return d.R.clouds.userData.ver');
        let worst = { changed: 0 };
        for (let i = 0; i < 6; i++) {
          await put({ ...cam, z: cam.z - i * 0.004 }); await frame(p);
          await dbg(`window.__cap('${tag}${i}'); return 1`);
          if (i) { const dd = await diff(`${tag}${i - 1}`, `${tag}${i}`); if (dd.changed > worst.changed) worst = dd; }
        }
        if (tries >= 4 || ver === await dbg('return d.R.clouds.userData.ver')) return worst;
      }
    };
    // (the same creep in clear weather first: what moving alone changes)
    // (the field of clouds settled, then held still)
    const settled = async () => { await dbg('window.__drift = null; return 1'); let last = -1, same = 0;
      for (let i = 0; i < 60 && same < 4; i++) { await frame(p); const ver = await dbg('return d.R.clouds.userData.ver'); same = ver === last ? same + 1 : 0; last = ver; }
      await dbg('window.__drift = d.R.clouds.userData.own.uDrift.value.clone(); return 1'); };
    await weather('clear'); await settled(); const calm = await creep('calm');
    await weather('fog'); await settled(); const worst = await creep('bank');
    worst.clear = calm.changed;
    await save('bank5', `bank-${rich ? 'shaders' : 'plain'}`);
    await dbg('window.__drift = null; return 1');
    check(`Shaders ${rich ? 'on' : 'off'}: a fog bank meeting the ground doesn't flicker as you move (${worst.changed.toFixed(2)}% of pixels change a frame, ${calm.changed.toFixed(2)}% in clear weather)`, worst.changed < calm.changed * 1.5 + 0.3, JSON.stringify(worst));
  }

  // ---- standing on the land in fog, looking up: no solid layer overhead hiding the sky (the banks near you fade)
  for (const rich of [false, true]) {
    await shaders(rich);
    await put({ ...cam, y: 45.6, pitch: 0.75 }); await frame(p);
    await dbg("d.R.clouds.userData.banks.material.visible = false; window.__cap('nobank'); d.R.clouds.userData.banks.material.visible = true; window.__cap('bank'); return 1");
    await save('bank', `up-${rich ? 'shaders' : 'plain'}`);
    const dd = await diff('nobank', 'bank');
    check(`Shaders ${rich ? 'on' : 'off'}: looking up in fog, the banks overhead are a faint haze at most (${dd.mean.toFixed(2)} mean, ${dd.changed.toFixed(2)}% of pixels changed by them)`, dd.mean < 3 && dd.changed < 5, JSON.stringify(dd));
  }

  // ---- a closed stone room deep underground, lit by a torch: foggy weather and clear draw the same
  await dbg(`const P = d.S.player, w = d.world, x0 = Math.floor(P.x) + 40, z0 = Math.floor(P.z);
    for (let x = -7; x <= 7; x++) for (let z = -7; z <= 7; z++) for (let y = 10; y <= 20; y++) { const edge = Math.abs(x) === 7 || Math.abs(z) === 7 || y === 10 || y === 20; w.set(x0 + x, y, z0 + z, edge ? 1 : 0, 0); }
    for (let y = 21; y <= 30; y++) for (let x = -7; x <= 7; x++) for (let z = -7; z <= 7; z++) w.set(x0 + x, y, z0 + z, 1, 0);
    w.set(x0, 11, z0 - 6, 20, 0); w.set(x0 + 5, 11, z0 + 5, 20, 0);
    Object.assign(P, { x: x0 + 0.5, y: 13, z: z0 + 5.5, yaw: 0, pitch: -0.15, vx: 0, vy: 0, vz: 0 }); window.__cave = { x: P.x, y: P.y, z: P.z, yaw: 0, pitch: -0.15 }; return 1`);
  const cave = JSON.parse(await dbg('return JSON.stringify(window.__cave)'));
  await until(() => dbg(`const P = d.S.player; return d.world.light(Math.floor(P.x), Math.floor(P.y), Math.floor(P.z) - 6).blk > 8 && d.world.light(Math.floor(P.x), Math.floor(P.y) + 1, Math.floor(P.z)).sky === 0`), 30000, 300);
  for (const rich of [false, true]) {
    await shaders(rich);
    await weather('clear'); await put(cave); await frames(8); await put(cave); await frame(p); await dbg("window.__cap('clear'); return 1");
    await weather('fog'); await put(cave); await frames(8); await put(cave); await frame(p); await dbg("window.__cap('fog'); return 1");
    await save('clear', `cave-clear-${rich ? 'shaders' : 'plain'}`); await save('fog', `cave-${rich ? 'shaders' : 'plain'}`);
    const dd = await diff('clear', 'fog');
    const fogNow = JSON.parse(await dbg('return JSON.stringify({ open: d.R.skyOpen, fog: d.R.lastView?.fog })'));
    check(`Shaders ${rich ? 'on' : 'off'}: no fog in a cave in foggy weather (${dd.mean.toFixed(2)} mean difference from clear, ${dd.changed.toFixed(2)}% of pixels)`, dd.changed < 0.5 && dd.mean < 1, JSON.stringify({ ...dd, ...fogNow }));
  }
  check('no errors', !errors.length, errors.slice(0, 3).join(' | '));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
