// Cragmoor in the browser, on the Duo with real touch events: the world loads and renders
// (software WebGL, so slowly), dragging on the look pad turns the view, holding it still mines
// the block in the crosshair, and a block changed in the world is still there after a reload
// (edited chunks are kept in IndexedDB through k.db).
//
//   node tools/tests/browser/cragmoor.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, menu, check, done } = require('../lib/browser.cjs');

const TOP = { x: 0, y: 0, width: 669, height: 471 };

(async () => {
  const b = await launch({ gl: true });
  const { ctx, p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869 });
  const dbg = (fn, arg) => p.evaluate(async ([src, a]) => {
    const m = await import('/games/cragmoor/game.js');
    return new Function('d', 'a', src)(m._debug, a);
  }, [fn, arg]);
  await p.goto(BASE + 'play.html?g=cragmoor');
  let loaded = 0;
  for (let i = 0; i < 40 && loaded < 9; i++) { await p.waitForTimeout(500); loaded = await dbg('return d.world.chunks.size'); }
  check('the world loads chunks behind the title', loaded >= 9, `${loaded} chunks`);
  await p.screenshot({ path: path.join(OUT, 'cragmoor-title.png'), clip: TOP });

  await p.keyboard.press('z');
  let ph = '';
  for (let i = 0; i < 20 && ph !== 'play'; i++) { await p.waitForTimeout(500); ph = await dbg('return d.S.player.frozen ? \'frozen\' : d.S.phase'); }
  check('A starts the game', ph === 'play', ph);
  await p.screenshot({ path: path.join(OUT, 'cragmoor-play.png'), clip: TOP });

  const cdp = await ctx.newCDPSession(p);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const look = await p.evaluate(() => { const r = document.querySelector('.pad-look').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width }; });

  // Drag sideways: the view turns.
  const yaw0 = await dbg('return d.S.player.yaw');
  await touch('touchStart', [{ x: look.x, y: look.y }]);
  for (let i = 1; i <= 8; i++) { await touch('touchMove', [{ x: look.x + i * 10, y: look.y }]); await p.waitForTimeout(40); }
  await touch('touchEnd', []); await p.waitForTimeout(300);
  const yaw1 = await dbg('return d.S.player.yaw');
  check('dragging the look pad turns the view', Math.abs(yaw1 - yaw0) > 0.2, `yaw ${yaw0.toFixed(2)} → ${yaw1.toFixed(2)}`);

  // Look straight down at the ground and hold still: that mines.
  await dbg('d.S.player.pitch = -1.5; d.S.player.frozen = false;');
  await p.waitForTimeout(400);
  const before = await dbg('const t = d.S.target; return t ? [t.x, t.y, t.z, d.world.get(t.x, t.y, t.z)] : null');
  await touch('touchStart', [{ x: look.x, y: look.y }]);
  let mined = false;
  for (let i = 0; i < 20 && !mined; i++) {
    await p.waitForTimeout(400);
    mined = await dbg('const [x,y,z,id] = a; return id > 0 && (d.world.get(x, y, z) !== id || (d.S.player.mine && d.S.player.mine.progress > 0.3));', before || [0, 0, 0, 0]);
  }
  await touch('touchEnd', []);
  check('holding still on the look pad mines the block in the crosshair', !!before && mined, JSON.stringify(before));

  // Change a block next to the player, save through the pause menu, reload: it's still there.
  const spot = await dbg(`const P = d.S.player; const x = Math.floor(P.x) + 2, z = Math.floor(P.z) + 2;
    let y = 120; while (y > 1 && d.world.get(x, y, z) <= 0) y--; y += 3;
    d.world.set(x, y, z, 38, 0); return [x, y, z, d.world.get(x, y, z)];`);
  await p.keyboard.press('Enter'); await p.waitForTimeout(800);
  await p.reload(); await p.waitForTimeout(1500);
  check('reload resumes on the pause menu', /Resume/.test(await menu(p)));
  await p.keyboard.press('Enter');
  let got = -1;
  for (let i = 0; i < 30 && got !== spot[3]; i++) { await p.waitForTimeout(500); got = await dbg('return d.world.get(a[0], a[1], a[2])', spot); }
  check('a changed block survives a reload (IndexedDB)', got === spot[3] && spot[3] > 0, `wanted ${spot[3]}, got ${got}`);
  check('no errors', !p.errors.length, p.errors.join('; '));
  await ctx.close(); await b.close();
  done();
})();
