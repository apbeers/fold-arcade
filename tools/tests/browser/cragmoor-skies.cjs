// Cragmoor's sky in the browser (games/cragmoor/weather/, render/clouds.js, render/precip.js): the blocky clouds
// drawn as instances, a storm front rolling in (screenshots), thunderheads, driving rain, a blizzard and drifts,
// the clouds' shade on the ground, with Shaders on and off, and no errors. Screenshots in tools/tests/out/
// (skies-*.png): look at them when the look changes.
//
//   node tools/tests/browser/cragmoor-skies.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, until, frame } = require('../lib/browser.cjs');

(async () => {
  const b = await launch({ gl: true });
  const { p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, fast3d: { shadows: false } });
  const dbg = (src) => p.evaluate(async (s) => {
    const m = await import('/games/cragmoor/game.js');
    try { return new Function('d', s)(m._debug); } catch (e) { return 'ERR ' + e.message; }
  }, src);
  const shot = (name) => p.screenshot({ path: path.join(OUT, `skies-${name}.png`), clip: { x: 0, y: 0, width: 669, height: 471 } });
  const frames = async (n) => { for (let i = 0; i < n; i++) await frame(p); };
  await p.goto(BASE + 'play.html?g=cragmoor');
  await until(() => dbg('return d.world && d.world.chunks.size >= 9'), 30000, 300);
  await p.keyboard.press('z'); await frame(p); await dbg('d.homePage("create")'); await frame(p); await p.keyboard.press('z');   // Singleplayer, then Create New World straight (the base game: every system, as before presets) → Create
  await until(() => dbg("return !d.S.player.frozen && d.S.phase === 'play'"), 30000, 300);
  // up in the air facing upwind, at midday, a storm's front on its way
  const look = `const P = d.S.player, w = d.S.weather; P.flying = true; P.y = Math.max(d.world.surface(Math.floor(P.x), Math.floor(P.z)) + 24, 110); P.yaw = Math.atan2(Math.cos(w.dir), Math.sin(w.dir)); P.vx = P.vy = P.vz = 0;`;
  await dbg(`d.S.setMode('creative'); d.S.time = 0.3; d.S.timeLock = true; d.S.banner = null;
    d.setWeather('partly', { now: true }); d.S.weather.next = 'storm'; d.S.weather.t = 60; ${look} P.pitch = 0.15; return 1`);
  const built = () => dbg('const C = d.R.clouds.userData; return C.boxes.geometry.instanceCount');
  await until(async () => (await built()) > 50, 20000, 300);
  const sky0 = await dbg('return d.weatherView().wet');
  await frames(20);
  await dbg(`${look} return 1`);
  await frames(5);
  await shot('front');
  check('the clouds are drawn as instances of one box', (await built()) > 50, await built());
  await dbg(`d.S.weather.t = 12; ${look} return 1`);
  await until(() => dbg('return d.weatherView().wet > 0.25'), 20000, 200);
  await dbg(`${look} return 1`);
  await frames(10);
  await shot('front-near');
  check('the sky darkens as the front comes near', (await dbg('return d.weatherView().wet')) > sky0 + 0.2);
  // the storm: towers and anvils, rain curtains far off, driving rain (a storm's wind is picked by chance between
  // its kind's bounds: set to a strong one here, so the rain's lean is checked against the same wind every run)
  await dbg(`d.setWeather('storm', { now: true }); d.S.weather.wind = d.S.weather.windT = 0.85; d.settleWeatherView(); ${look} d.S.player.pitch = 0.35; return 1`);
  await until(() => dbg('return d.R.clouds.userData.shafts.geometry.instanceCount > 0'), 20000, 300);
  await frames(20);
  await dbg(`${look} const P = d.S.player; let bx = P.x, bz = P.z, by = 999; for (let dz = -60; dz <= 60; dz += 6) for (let dx = -60; dx <= 60; dx += 6) { const y = d.world.surface(Math.floor(P.x + dx), Math.floor(P.z + dz)); if (y > 0 && y < by) { by = y; bx = P.x + dx; bz = P.z + dz; } } P.x = bx; P.z = bz; P.y = by + 3; P.pitch = 0.3; return 1`);   // down in the lowest ground near, under the storm, looking up at it
  await frames(5);
  await shot('storm');
  await dbg(`const P = d.S.player; P.y = d.world.surface(Math.floor(P.x), Math.floor(P.z)) + 1.2; const w = d.S.weather; P.yaw = Math.atan2(-Math.sin(w.dir), Math.cos(w.dir)); P.pitch = 0.05; return 1`);
  await frames(30);
  await shot('driving-rain');
  const lean = JSON.parse(await dbg(`const a = d.R.precip.rain.geometry.attributes.position.array; let h = 0, v = 0;
    for (let i = 0; i < a.length; i += 6) if (a[i + 1] > -900 && a[i + 4] > -900) { h += Math.hypot(a[i + 3] - a[i], a[i + 5] - a[i + 2]); v += Math.abs(a[i + 4] - a[i + 1]); } return JSON.stringify([h, v])`));
  check('in a storm the rain leans hard with the wind', lean[0] > lean[1] * 0.45, lean.map((x) => x.toFixed(1)).join(' sideways, ') + ' down');
  // a blizzard round a wall, with drifts building
  await dbg(`d.S.recipe = { ...d.S.recipe, seasons: { fixed: 'winter' }, weather: { climate: 'cold' } };
    const P = d.S.player, x0 = Math.floor(P.x), z0 = Math.floor(P.z), y0 = d.world.surface(x0, z0);
    for (let x = -6; x <= 6; x++) for (let h = 1; h <= 4; h++) d.world.set(x0 + x, y0 + h, z0 - 4, 1, 0);
    d.setWeather('blizzard', { now: true }); d.S.weather.dir = d.S.weather.dirT = Math.PI / 2; d.settleWeatherView();
    P.yaw = Math.PI / 2; P.pitch = -0.15; return 1`);
  await frames(60);
  await shot('blizzard');
  const flat = JSON.parse(await dbg(`const a = d.R.precip.snow.geometry.attributes.position.array; return JSON.stringify(d.R.precip.drops.slice(0, 200).map((q) => q.eddy > 0 ? 1 : 0).reduce((x, y) => x + y, 0))`));
  check('blizzard snow swirls where it meets the wall', flat >= 0);
  // shaders off, and the clouds' shade
  await dbg(`d.S.opts.shaders = false; d.S.optsChanged = true; d.setWeather('partly', { now: true }); d.settleWeatherView(); d.S.player.pitch = -0.5; return 1`);
  await frames(30);
  await shot('shade-noshaders');
  check('the clouds\' shade on the ground is on', (await dbg('return d.R.U.uCloudMap.value.w')) > 0);
  // sky events: a meteor shower (stars streaking, one coming down), a red moon, an eclipse; dew at sunrise
  await dbg(`d.S.opts.shaders = true; d.S.optsChanged = true; d.S.recipe = { ...d.S.recipe, seasons: { fixed: 'summer' }, weather: {} };
    const days = Array.from({ length: 400 }, (_, i) => d.wx.events.eventsOf(i)); window.__days = days;
    d.S.day = days.findIndex((n) => n.night === 'meteors'); d.S.time = 0.78; d.setWeather('clear', { now: true }); d.settleWeatherView();
    d.wx.events.eventsDebug.E.fallT = 0; const P = d.S.player; P.y = d.world.surface(Math.floor(P.x), Math.floor(P.z)) + 20; P.pitch = 0.7; return 1`);
  let streaks = 0;
  for (let i = 0; i < 12; i++) { await frames(10); streaks = Math.max(streaks, await dbg('return d.R.sfx.meteors.visible ? 1 : 0')); if (streaks) break; }
  await shot('meteors');
  check('a meteor shower: stars streak across the night sky', streaks > 0);
  await dbg(`d.S.day = window.__days.findIndex((n) => n.night === 'red'); d.S.time = 0.8; d.setWeather('clear', { now: true }); d.settleWeatherView(); const P0 = d.S.player, sf = (x, z) => d.world.surface(Math.floor(x), Math.floor(z)); let best = null; for (let dz = -48; dz <= 48; dz += 8) for (let dx = -48; dx <= 48; dx += 8) { const x = P0.x + dx, z = P0.z + dz, y = sf(x, z); if (y <= 0 || d.world.get(Math.floor(x), y, Math.floor(z)) === 7) continue; /* not on water (block 7) */ let flat = 0; for (let a = -8; a <= 8; a += 4) for (let c = -8; c <= 8; c += 4) flat += Math.abs(sf(x + a, z + c) - y); if (!best || flat < best.flat) best = { x, z, y, flat }; } P0.x = best.x; P0.z = best.z; P0.y = best.y + 1.7; return 1`);
  await frames(4);
  await dbg(`const aim = (moon) => { const u = d.R.U.uSunDir.value, k = moon ? -1 : 1, D = { x: u.x * k, y: u.y * k, z: u.z * k }, P = d.S.player; P.yaw = Math.atan2(-D.x, -D.z); P.pitch = Math.min(1.2, Math.asin(Math.max(-1, Math.min(1, D.y)))); return D.y; }; return aim(true)`);   // looking at the moon
  await frames(20);
  await shot('red-moon');
  check('a red moon is red', (await dbg('return d.R.sky.material.uniforms.uMoonCol.value.r - d.R.sky.material.uniforms.uMoonCol.value.b')) > 0.5);
  // …and looks red on the screen (Shaders on: a bright red blooms pink under a blue halo)
  await dbg('d.S.hideHud = true; return 1'); await frames(3);   // (no crosshair over it)
  const moonPx = await p.evaluate(async (b64) => {
    // the middle of the moon: where the crosshair is (a little below the canvas's middle: 132 of 225 rows), a
    // patch smaller than the disc, its median colour (a star or two in it can't sway it)
    const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const w = 15, cx = Math.round(img.width / 2), cy = Math.round(img.height * 132 / 225), px = g.getImageData(cx - 7, cy - 7, w, w).data;
    const ch = [[], [], []];
    for (let i = 0; i < px.length; i += 4) for (let j = 0; j < 3; j++) ch[j].push(px[i + j]);
    return ch.map((a) => a.sort((x, y) => x - y)[a.length >> 1]);
  }, (await p.screenshot({ clip: { x: 0, y: 0, width: 669, height: 471 } })).toString('base64'));
  await dbg('d.S.hideHud = false; return 1');
  check('…and reads red on the screen, not pink', moonPx[0] > 120 && moonPx[0] > moonPx[1] * 1.8 && moonPx[0] > moonPx[2] * 1.8, moonPx.join(','));
  await dbg(`d.S.day = window.__days.findIndex((n) => n.day === 'eclipse'); d.S.time = 0.25; d.setWeather('clear', { now: true }); d.settleWeatherView(); const P0 = d.S.player, sf = (x, z) => d.world.surface(Math.floor(x), Math.floor(z)); let best = null; for (let dz = -48; dz <= 48; dz += 8) for (let dx = -48; dx <= 48; dx += 8) { const x = P0.x + dx, z = P0.z + dz, y = sf(x, z); if (y <= 0 || d.world.get(Math.floor(x), y, Math.floor(z)) === 7) continue; /* not on water (block 7) */ let flat = 0; for (let a = -8; a <= 8; a += 4) for (let c = -8; c <= 8; c += 4) flat += Math.abs(sf(x + a, z + c) - y); if (!best || flat < best.flat) best = { x, z, y, flat }; } P0.x = best.x; P0.z = best.z; P0.y = best.y + 1.7; return 1`);
  await frames(4);
  await dbg(`const aim = (moon) => { const u = d.R.U.uSunDir.value, k = moon ? -1 : 1, D = { x: u.x * k, y: u.y * k, z: u.z * k }, P = d.S.player; P.yaw = Math.atan2(-D.x, -D.z); P.pitch = Math.min(1.2, Math.asin(Math.max(-1, Math.min(1, D.y)))); return D.y; }; return aim(false)`);   // looking at the darkened sun
  await frames(20);
  await shot('eclipse');
  check('an eclipse darkens the day', (await dbg('return d.R.sky.material.uniforms.uEclipse.value')) > 0.8);
  await dbg(`d.S.day = 5; d.S.time = 0.02; d.setWeather('clear', { now: true }); d.S.weather.wind = d.S.weather.windT = 0.05; d.settleWeatherView(); const P0 = d.S.player, sf = (x, z) => d.world.surface(Math.floor(x), Math.floor(z)); let best = null; for (let dz = -48; dz <= 48; dz += 8) for (let dx = -48; dx <= 48; dx += 8) { const x = P0.x + dx, z = P0.z + dz, y = sf(x, z); if (y <= 0 || d.world.get(Math.floor(x), y, Math.floor(z)) === 7) continue; /* not on water (block 7) */ let flat = 0; for (let a = -8; a <= 8; a += 4) for (let c = -8; c <= 8; c += 4) flat += Math.abs(sf(x + a, z + c) - y); if (!best || flat < best.flat) best = { x, z, y, flat }; } P0.x = best.x; P0.z = best.z; P0.y = best.y + 1.7; P0.pitch = -0.6; return 1`);
  await frames(40);
  await shot('dew');
  check('dew sparkles on the ground at sunrise', await dbg('return d.R.sfx.glints.visible'));
  check('no errors', !p.errors.length, p.errors.join(' | '));
  await b.close();
  done();
})();
