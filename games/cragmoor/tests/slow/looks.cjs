// Cragmoor's Shaders looks in the browser, near the ground (games/cragmoor/looks.js and the files it names): water's
// depth, foam and caustics, wet ground and puddles, and the wind in a storm. Each one, in a scene built for it, changes
// the picture when on; its main-thread time a frame (R.frame alone, called by hand, the middle of many) and its draw
// calls stay within budget; no shader fails to compile. Files of their own, so they run side by side: lamplight and
// Shaders off (cragmoor-looks-lamps.cjs); the sky, the colour grade, fireflies, everything on at once and Options →
// Graphics (cragmoor-looks-sky.cjs). The shared start: games/cragmoor/tests/lib/looks.cjs. Pictures in tools/tests/out/looks-*.png:
// look at them when the look changes. (The sums: games/cragmoor/tests/looks.mjs.)
//
//   node games/cragmoor/tests/slow/looks.cjs    (server: tools/test-server.sh start)

const { check, done } = require('../../../../tools/tests/lib/browser.cjs');
const { openLooks } = require('../lib/looks.cjs');

(async () => {
  const { b, dbg, errors, save, scene, settle, shot, effect, ground } = await openLooks();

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
  // ---- a lawn of turf away from the pool and the room, with nothing on it
  await scene(`${ground.replace('Math.floor(P.z)', 'Math.floor(P.z) + 24')} for (let x = -21; x <= 21; x++) for (let z = -21; z <= 21; z++) { w.set(x0 + x, y0, z0 + z, 3, 0); for (let h = 1; h <= 6; h++) w.set(x0 + x, y0 + h, z0 + z, 0, 0); }
    d.S.time = 0.3; Object.assign(P, { x: x0 + 0.5, y: y0 + 2.6, z: z0 + 0.5, yaw: 2.2, pitch: -0.45 })`);
  await settle(4);
  // ---- the same lawn in a storm: the grass and leaves bend and lean in the wind (Shaders on)
  await dbg('d.setWeather(\'storm\', { now: true }); return 1'); await settle(30);
  const wind = JSON.parse(await dbg('const q = d.R.U.uSway.value, w = d.R.U.uWind.value; return JSON.stringify({ amp: q.y, lean: q.z, wind: w.z })'));
  check(`In a storm the wind bends the leaves and grass farther and leans them (swing ${wind.amp.toFixed(2)}, lean ${wind.lean.toFixed(2)}, wind ${wind.wind.toFixed(2)})`, wind.wind > 0.9 && wind.amp > 1.5 && wind.lean > 0.1, JSON.stringify(wind));
  await shot('storm'); await save('storm');
  await dbg('d.setWeather(\'clear\', { now: true }); return 1'); await settle(3);

  check('no errors, and every shader compiled', !errors.length, errors.slice(0, 3).join(' | '));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
