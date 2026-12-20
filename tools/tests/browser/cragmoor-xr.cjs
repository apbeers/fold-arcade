// Cragmoor in a VR headset (games/cragmoor/vr.js, the kit's k.xr), with an emulated Meta Quest 3 (IWER, tests only):
// Enter VR from the pause menu puts you inside the world (the game's camera in the kit's rig), the right hand's
// ray picks the block it points at, the right trigger breaks it and the left trigger places one where it points,
// and Exit VR gives the camera back to the screen.
//
//   node tools/tests/browser/cragmoor-xr.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { OUT, launch, check, done, until, menu, frame } = require('../lib/browser.cjs');
const { open, xr, ctl, frames, aimAt } = require('./xr.cjs');

(async () => {
  const b = await launch({ gl: true });
  // ---- Cragmoor: inside the world
  {
    const p = await open(b, 'cragmoor', { fast3d: true, hz: 20 });
    await p.evaluate(() => { window.__iwer.stereoEnabled = false; });   // one eye: half the drawing (software WebGL is slow)
    const dbg = (src) => p.evaluate(async (s) => {
      const m = await import('/games/cragmoor/game.js'), { B } = await import('/games/cragmoor/defs.js');
      const AF = Object.getPrototypeOf(async () => {}).constructor;
      try { return await new AF('d', 'B', s)(m._debug, B); } catch (e) { return 'ERR ' + e.message; }
    }, src);
    await until(() => dbg('return d.world.chunks.size >= 9'), 20000);
    await dbg("d.homePage('create')"); await frame(p);
    await p.keyboard.press('Enter');                                              // Create New World
    check('Cragmoor: a world to stand in', await until(() => dbg("return !d.S.player.frozen && d.S.phase === 'play'"), 30000));
    await p.keyboard.press('Escape');
    await until(() => menu(p).then((m) => m.includes('Enter VR')), 4000);
    await p.evaluate(() => [...document.querySelectorAll('#fa-menu button')].find((b) => b.textContent === 'Enter VR').click());
    check('Cragmoor: Enter VR from the pause menu', await until(() => xr(p, 'return X.api.active'), 8000));
    await frames(p, 2);
    const inside = await dbg("const X = window.__FA_XR__; return { immersive: X.api.immersive, rig: d.R.camera.parent?.name, head: !!X.api.head, rich: d.R.rich }");
    check('Cragmoor is played inside: its camera is the headset in the rig', inside.immersive && inside.rig === 'fa-xr-rig' && inside.head, JSON.stringify(inside));
    // a stone block ahead of you, at chest height, and the right hand aimed at it
    const spot = await dbg(`const P = d.S.player; d.S.creative = true; P.yaw = 0; const x = Math.floor(P.x), y = Math.floor(P.y) + 1, z = Math.floor(P.z) - 2;
      for (let dz = -1; dz >= -3; dz--) for (let dy = 0; dy < 3; dy++) d.world.set(x, Math.floor(P.y) + dy, Math.floor(P.z) + dz, 0);
      d.world.set(x, y, z, B.stone); return [x, y, z];`);
    const target = () => dbg('const t = d.S.target; return t && [t.x, t.y, t.z]');
    await aimAt(p, 'right', { world: [spot[0] + 0.5, spot[1] + 0.5, spot[2] + 0.9] });
    const tg = await until(async () => { const t = await target(); return JSON.stringify(t) === JSON.stringify(spot) && t; }, 20000) || await target();
    check('the right hand\u2019s ray picks the block', JSON.stringify(tg) === JSON.stringify(spot), `${JSON.stringify(tg)} vs ${JSON.stringify(spot)}`);
    await ctl(p, 'right', 'trigger', 1);
    const broke = await until(() => dbg(`return d.world.get(${spot.join(',')}) === 0`), 20000);
    await ctl(p, 'right', 'trigger', 0);
    check('the right trigger breaks it', broke);
    // a block in hand, aimed at the face behind (the next stone): the left trigger places one
    await dbg(`d.world.set(${spot[0]}, ${spot[1]}, ${spot[2] - 1}, B.stone); const P = d.S.player; P.inv[P.hand] = { id: B.planks || B.stone, n: 10 }; return true`);
    await aimAt(p, 'right', { world: [spot[0] + 0.5, spot[1] + 0.5, spot[2] - 0.05] });
    const behind = JSON.stringify([spot[0], spot[1], spot[2] - 1]);
    await until(async () => JSON.stringify(await target()) === behind, 20000);
    await ctl(p, 'left', 'trigger', 1);
    const placed = await until(() => dbg(`return d.world.get(${spot.join(',')}) !== 0`), 20000);
    await ctl(p, 'left', 'trigger', 0);
    check('the left trigger places a block where the hand points', placed);
    await p.screenshot({ path: path.join(OUT, 'xr-cragmoor.png') });
    await xr(p, 'X.api.exit(); return true');
    check('Cragmoor: Exit VR gives the camera back', await until(() => dbg('return !window.__FA_XR__.api.active && d.R.camera.parent === d.R.scene'), 10000));
    check('Cragmoor: no page errors', p.errors.length === 0, p.errors.join(' | '));
    await p.context().close();
  }

  await b.close();
  done();
})();
