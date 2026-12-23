// Cragmoor's Shaders looks in the browser, by lamplight: coloured block light and glowing blocks, in a stone room at
// night, each changing the picture when on and within its budget (games/cragmoor/tests/lib/looks.cjs); and with Shaders off the picture
// is the same whatever the looks would be, and the same as before them (no wind, no colours). Pictures:
// tools/tests/out/looks-*.png. The ground, water and wind: cragmoor-looks.cjs; the sky: cragmoor-looks-sky.cjs.
//
//   node games/cragmoor/tests/slow/looks-lamps.cjs    (server: tools/test-server.sh start)

const { check, done, until } = require('../../../../tools/tests/lib/browser.cjs');
const { all, openLooks } = require('../lib/looks.cjs');

(async () => {
  const { b, dbg, errors, save, force, scene, settle, shot, diff, shaders, effect, ground } = await openLooks();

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
  // (the room just built is still being lit and meshed by the workers, for longer on a slow machine: wait until two
  // pictures of the same thing are the same, or this would compare two moments, not two settings)
  await force(all(1)); await settle(4);
  const still = await until(async () => { await shot('still-a', true); await new Promise((r) => setTimeout(r, 400)); await settle(3); await shot('still-b', true); return (await diff('still-a', 'still-b')).mean === 0; }, 60000, 100);
  if (!still) console.log('the scene never came to rest');
  await shot('shadersoff-a', true);
  await force(all(0)); await settle(3); await shot('shadersoff-b', true);
  await save('shadersoff-a');
  const so = await diff('shadersoff-a', 'shadersoff-b');
  check('Shaders off: the looks change nothing, pixel for pixel', so.mean === 0, JSON.stringify(so));
  check('…and nothing of theirs is drawn (no fireflies), and the leaves sway as they always did', await dbg('const U = d.R.U; return !(d.R.motes?.p.visible) && U.uSway.value.y === 1 && U.uSway.value.z === 0 && U.uSway.value.x === U.uTime.value'));
  await shaders(true);
  await effect('lamps', 'Coloured light: magma red-orange, glowgel green, sunstone gold');
  await effect('glow', 'Glowing blocks bloom');
  await force(all(1)); await settle(2); await shot('room'); await save('room');

  check('no errors, and every shader compiled', !errors.length, errors.slice(0, 3).join(' | '));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
