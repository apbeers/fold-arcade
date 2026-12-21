// Cragmoor's Shaders looks in the browser (games/cragmoor/looks.js and the files it names): coloured block light,
// water's depth, foam and caustics, valley mist, light shafts, the night sky (turning stars, the Milky Way, the
// moon's phase), wet ground and puddles, fireflies, glowing blocks, the colour grade and grass tufts. Each one, in
// a scene built for it, changes the picture when on; its main-thread time a frame (R.frame alone, called by hand,
// the middle of many) and its draw calls stay within budget; the Light level draws less; with Shaders off the
// picture is the same whatever the looks would be, and the same as before them (no wind, no colours); Options →
// Graphics steps Auto, Low, Medium, High, Ultra and a fixed level caps the options; no shader fails to compile.
// Pictures in tools/tests/out/looks-*.png: look at them when the look changes. (The sums: bots/cragmoor-looks.mjs.)
//
//   node tools/tests/browser/cragmoor-looks.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const fs = require('node:fs');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, until, frame } = require('../lib/browser.cjs');

const EFFECTS = ['lamps', 'water', 'mist', 'rays', 'night', 'wet', 'fireflies', 'glow', 'grade', 'grass'];
const all = (v) => Object.fromEntries(EFFECTS.map((e) => [e, v]));

(async () => {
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

  // ---- a stone room at night lit by magma, glowgel, sunstone and a torch (coloured light, glowing blocks)
  await scene(`${ground} d.S.time = 0.9;
    for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) for (let h = 0; h <= 6; h++) { const edge = Math.abs(x) === 5 || Math.abs(z) === 5 || h === 0 || h === 6; w.set(x0 + x, y0 + 20 + h, z0 + z, edge ? 1 : 0, 0); }
    w.set(x0 - 3, y0 + 21, z0 - 4, 37, 0); w.set(x0 - 2, y0 + 21, z0 - 4, 37, 0); w.set(x0 + 3, y0 + 21, z0 - 4, 43, 0); w.set(x0 + 4, y0 + 21, z0 - 3, 18, 0); w.set(x0, y0 + 21, z0 - 4, 20, 0);
    w.set(x0 + 2, y0 + 23, z0 - 5, 19, 0);
    Object.assign(P, { x: x0 + 0.5, y: y0 + 22, z: z0 + 3.5, yaw: 0, pitch: -0.25 })`);
  await until(() => dbg('const P = d.S.player; await new Promise((r) => setTimeout(r, 200)); return d.world.light(Math.floor(P.x) + 3, Math.floor(P.y) - 1, Math.floor(P.z) - 6).blk > 6'), 30000, 300);
  await settle(6);
  // Shaders off: the same picture whatever the looks (players who turn effects off keep the old look)
  await shaders(false);
  await force(all(1)); await settle(4); await shot('shadersoff-a', true);
  await force(all(0)); await settle(3); await shot('shadersoff-b', true);
  await save('shadersoff-a');
  const so = await diff('shadersoff-a', 'shadersoff-b');
  check('Shaders off: the looks change nothing, pixel for pixel', so.mean === 0, JSON.stringify(so));
  check('…and nothing of theirs is drawn (no grass, no fireflies), and the leaves sway as they always did', await dbg('const U = d.R.U; return !(d.R.grass?.mesh.visible) && !(d.R.motes?.p.visible) && U.uSway.value.y === 1 && U.uSway.value.z === 0 && U.uSway.value.x === U.uTime.value'));
  await shaders(true);
  await effect('lamps', 'Coloured light: magma red-orange, glowgel green, sunstone gold');
  await effect('glow', 'Glowing blocks bloom');
  await force(all(1)); await settle(2); await shot('room'); await save('room');

  // ---- a pool dug in the ground, deepening from the shore, by day (water's depth, foam, caustics)
  await scene(`${ground} d.S.time = 0.3;
    for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) { const dep = Math.min(4, 1 + Math.floor((x + 6) / 3)); for (let h = 1; h <= 12; h++) w.set(x0 + x, y0 + h, z0 + z, 0, 0);
      for (let h = 0; h > -dep; h--) w.set(x0 + x, y0 + h, z0 + z, 7, 0); w.set(x0 + x, y0 - dep, z0 + z, 1, 0); }
    for (let x = -7; x <= 7; x++) for (let z = -7; z <= 7; z++) if (Math.abs(x) === 7 || Math.abs(z) === 7) w.set(x0 + x, y0, z0 + z, 1, 0);
    Object.assign(P, { x: x0 + 0.5, y: y0 + 7, z: z0 + 9.5, yaw: 0, pitch: -0.7 })`);
  await settle(6);
  await effect('water', 'Water: clear in the shallows, dark in the deep, foam at the edge, light dancing on the floor');

  // ---- wet ground after rain, by day; puddles (away from the pool: open land again)
  await scene(`${ground.replace('Math.floor(P.x)', 'Math.floor(P.x) + 24')} for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) { w.set(x0 + x, y0, z0 + z, Math.abs(x) < 3 ? 1 : 3, 0); for (let h = 1; h <= 8; h++) w.set(x0 + x, y0 + h, z0 + z, 0, 0); }
    d.S.time = 0.32; Object.assign(P, { x: x0 + 0.5, y: y0 + 3, z: z0 + 6.5, yaw: 0.3, pitch: -0.4 })`, { groundWet: 1 });
  await settle(4);
  await effect('wet', 'Wet ground and leaves after rain, and puddles');
  // ---- grass and flowers near you (a lawn of turf away from the pool and the room, with nothing on it)
  await scene(`${ground.replace('Math.floor(P.z)', 'Math.floor(P.z) + 24')} for (let x = -21; x <= 21; x++) for (let z = -21; z <= 21; z++) { w.set(x0 + x, y0, z0 + z, 3, 0); for (let h = 1; h <= 6; h++) w.set(x0 + x, y0 + h, z0 + z, 0, 0); }
    d.S.time = 0.3; Object.assign(P, { x: x0 + 0.5, y: y0 + 2.6, z: z0 + 0.5, yaw: 2.2, pitch: -0.45 })`);
  await settle(4);
  await until(() => dbg('d.R.lastView && window.__cpu(1); return (d.R.grassCount?.() || 0) > 0'), 30000, 200);
  await effect('grass', 'Grass tufts and flowers on the turf near you');
  const tufts = JSON.parse(await dbg('return JSON.stringify([d.R.grassCount(), d.R.grass.at.R])'));
  check(`…a few thousand at most, out to ${tufts[1]} blocks (${tufts[0]} now)`, tufts[0] > 50 && tufts[0] <= 6000);
  await force({ ...all(1), grass: 0.4 }); await settle(2);
  await until(() => dbg('window.__cpu(1); return d.R.grass.at.R < 20'), 20000, 200);
  const light = await dbg('return d.R.grassCount()');
  check(`Light draws fewer, nearer (${light} for ${tufts[0]})`, light < tufts[0] * 0.6 && light > 0);
  await force(all(1));
  // ---- the same lawn in a storm: the grass and leaves bend and lean in the wind (Shaders on)
  await dbg('d.setWeather(\'storm\', { now: true }); return 1'); await settle(30);
  const wind = JSON.parse(await dbg('const q = d.R.U.uSway.value, w = d.R.U.uWind.value; return JSON.stringify({ amp: q.y, lean: q.z, wind: w.z })'));
  check(`In a storm the wind bends the leaves and grass farther and leans them (swing ${wind.amp.toFixed(2)}, lean ${wind.lean.toFixed(2)}, wind ${wind.wind.toFixed(2)})`, wind.wind > 0.9 && wind.amp > 1.5 && wind.lean > 0.1, JSON.stringify(wind));
  await shot('storm'); await save('storm');
  await dbg('d.setWeather(\'clear\', { now: true }); return 1'); await settle(3);

  // ---- the night sky: turning stars, the Milky Way, the moon's phase
  await scene(`${ground} d.S.time = 0.95; d.S.day = 3; Object.assign(P, { x: x0 + 0.5, y: y0 + 30, z: z0 + 0.5, yaw: 0, pitch: 0.55 })`);
  await settle(4);
  await effect('night', 'The night sky: stars turning with the hours, the Milky Way', 0.1);
  // the moon, a few days from full: a lit side and a dark side (looking at it)
  await scene(`${ground} d.S.time = 0.75; d.S.day = 2; const an = 0.75 * Math.PI * 2, s = { x: -Math.cos(an), y: -Math.sin(an), z: -0.3 }; const l = Math.hypot(s.x, s.y, s.z);
    Object.assign(P, { x: x0 + 0.5, y: y0 + 30, z: z0 + 0.5, yaw: Math.atan2(-s.x, -s.z), pitch: Math.asin(s.y / l) })`);
  await settle(4); await shot('moon'); await save('moon');
  // ---- mist in the valleys at dawn, seen from above
  await scene(`${ground} d.S.time = 0.02; Object.assign(P, { x: x0 + 0.5, y: y0 + 30, z: z0 + 0.5, yaw: 1, pitch: -0.35 })`, { mist: 1, mistBase: +(await dbg(`${ground} return y0`)) + 6 });
  await settle(4);
  await effect('mist', 'Mist lying in the low ground at dawn');
  // ---- light shafts, toward the low sun (time 0 is sunrise, 0.25 noon, 0.5 sunset)
  await scene(`${ground} d.S.time = 0.43; const an = 0.43 * Math.PI * 2, s = { x: Math.cos(an), z: 0.3 }; Object.assign(P, { x: x0 + 0.5, y: y0 + 30, z: z0 + 0.5, yaw: Math.atan2(-s.x, -s.z), pitch: 0.3 })`);
  await settle(4);
  await effect('rays', 'Light shafts round the sun, through leaves and clouds', 0.1);
  // (the grade at blue hour: the sun just under the horizon, where it's strongest)
  await dbg('d.S.time = 0.512; return 1'); await settle(3);
  await effect('grade', 'The colour grade: blue hour');
  // ---- fireflies at dusk over grass (on a warm evening)
  await scene(`${ground} d.S.time = 0.76; Object.assign(P, { x: x0 + 0.5, y: y0 + 2.6, z: z0 + 0.5, yaw: 0, pitch: -0.1 })`, { dusk: 1, warm: 1 });
  await force(all(1));
  const ff = await until(() => dbg('window.__cpu(3); return (d.R.motesShown?.fireflies || 0) > 3'), 20000, 100);
  check(`Fireflies at dusk over the grass (${await dbg('return d.R.motesShown?.fireflies')})`, ff === true);
  await force({ ...all(1), fireflies: 0 });
  await dbg('window.__cpu(3); return 1');
  check('…none with the effect off', await dbg('return (d.R.motesShown?.fireflies || 0) === 0 && !d.R.motes.p.visible'));
  const ffCost = JSON.parse(await dbg('const a = window.__cpu(15); d.R.looksForce = null; const b = window.__cpu(15); return JSON.stringify(b - a)'));
  costs.fireflies = { ms: +ffCost.toFixed(3) };
  check(`…costing little (${costs.fireflies.ms} ms a frame)`, ffCost < 0.6);
  await force(all(1)); await frame(p); await frame(p); await shot('fireflies'); await save('fireflies');

  // ---- everything on: the main thread's time a frame and draw calls, against all off
  const sum = JSON.parse(await dbg(`d.R.looksForce = ${JSON.stringify(all(0))}; window.__cpu(3); const a = window.__cpu(21), ca = window.__calls();
    d.R.looksForce = ${JSON.stringify(all(1))}; window.__cpu(3); const b = window.__cpu(21), cb = window.__calls(); return JSON.stringify({ off: a, on: b, calls: cb[0] - ca[0] })`));
  console.log('  costs a frame (main thread, ms; draw calls):', JSON.stringify(costs));
  check(`Everything on costs ${(sum.on - sum.off).toFixed(2)} ms a frame more on the main thread (${sum.on.toFixed(2)} for ${sum.off.toFixed(2)}) and ${sum.calls} draw calls`, sum.on - sum.off < 1.5 && sum.calls <= 3, JSON.stringify(sum));

  // ---- Options → Graphics: Auto, Low, Medium, High, Ultra; a fixed level caps the options in effect
  await dbg('d.R.looksForce = null; d.R.looksOverride = null; return 1');
  const opts = JSON.parse(await dbg(`const o = d.S.opts; o.farLand = 3; o.shaders = true; const g = d.kk.graphics;
    d.openOptions(); const m = d.kk.menu, row = m.items().find((it) => it.label === 'Graphics'); m.choose('Graphics');
    const seen = []; for (const w of ['Low', 'Medium', 'High', 'Ultra', 'Auto']) { m.choose(w); seen.push(g.label()); }
    const page = m.page().title; m.close();
    return JSON.stringify({ seen, row: !!row, page })`));
  check(`Options → Graphics (the kit's selector) steps through ${opts.seen.join(', ')}`, opts.row && opts.page === 'Graphics' && opts.seen.join() === 'Low,Medium,High,Ultra,Auto (Ultra)', JSON.stringify(opts));
  await dbg("d.kk.graphics.set('low'); d.S.optsChanged = true; return 1"); await settle(3);
  const low = JSON.parse(await dbg('return JSON.stringify({ rich: d.R.rich, far: d.R.farland?.level, scale: d.kk.renderScale, mine: d.S.opts.shaders, farMine: d.S.opts.farLand })'));
  check('Graphics Low: Shaders off, distant land Near, a little less sharpness; your own options kept', !low.rich && low.far === 1 && low.scale === 0.8 && low.mine === true && low.farMine === 3, JSON.stringify(low));
  await dbg("d.kk.graphics.set('auto'); d.S.opts.farLand = 2; d.S.optsChanged = true; return 1"); await settle(3);
  const back = JSON.parse(await dbg('return JSON.stringify({ rich: d.R.rich, far: d.R.farland?.level, scale: d.kk.renderScale })'));
  check('…Auto again: all back as you chose', back.rich && back.far === 2 && back.scale === 1, JSON.stringify(back));
  check('no errors, and every shader compiled', !errors.length, errors.slice(0, 3).join(' | '));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
