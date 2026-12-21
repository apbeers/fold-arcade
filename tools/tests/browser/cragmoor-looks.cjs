// Cragmoor's Shaders looks in the browser, near the ground (games/cragmoor/looks.js and the files it names): coloured
// block light, glowing blocks, water's depth, foam and caustics, wet ground and puddles, grass tufts and the wind in a
// storm. Each one, in a scene built for it, changes the picture when on; its main-thread time a frame (R.frame alone,
// called by hand, the middle of many) and its draw calls stay within budget; the Light level draws less grass; with
// Shaders off the picture is the same whatever the looks would be, and the same as before them (no wind, no
// colours); no shader fails to compile. The sky's looks, the colour grade, fireflies, everything on at once and
// Options → Graphics: cragmoor-looks-sky.cjs (a file of its own, so the two run side by side). The shared start:
// lib/cragmoor-looks.cjs. Pictures in tools/tests/out/looks-*.png: look at them when the look changes. (The sums:
// bots/cragmoor-looks.mjs.)
//
//   node tools/tests/browser/cragmoor-looks.cjs    (server: tools/test-server.sh start)

const { check, done, until, frame } = require('../lib/browser.cjs');
const { all, openLooks } = require('../lib/cragmoor-looks.cjs');

(async () => {
  const { b, p, dbg, errors, save, force, scene, settle, shot, diff, shaders, costs, effect, ground } = await openLooks();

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

  check('no errors, and every shader compiled', !errors.length, errors.slice(0, 3).join(' | '));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
