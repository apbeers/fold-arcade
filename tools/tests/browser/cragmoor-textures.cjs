// Cragmoor's texture packs in the browser (software WebGL): Options → Textures goes Classic →
// Detailed → Relief live, without a reload; Detailed paints 32-pixel tiles, Relief adds a height map
// the world shader lights (with Shaders off and on); the choice is saved on the phone and comes
// back after a reload. Kept apart from browser/cragmoor.cjs so each stays within the time limit.
//
//   node tools/tests/browser/cragmoor-textures.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, press, until } = require('../lib/browser.cjs');

const TOP = { x: 0, y: 0, width: 669, height: 471 };

(async () => {
  const b = await launch({ gl: true });
  // Shaders and shadows off from the start (the test turned Shaders off anyway, and turns it on below)
  const { ctx, p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, fast3d: true });
  const dbg = (fn, arg) => p.evaluate(async ([src, a]) => {
    const m = await import('/games/cragmoor/game.js');
    try { return new Function('d', 'a', src)(m._debug, a); } catch { return null; }
  }, [fn, arg]);
  const pack = () => dbg('return [d.S.opts.textures, d.R.pack, d.R.atlas.image.width, d.R.U.uRelief.value, !!d.R.U.uHeight.value]');
  await p.goto(BASE + 'play.html?g=cragmoor');
  await until(() => dbg('return d.world.chunks.size >= 9'), 20000, 250);
  for (let i = 0; i < 4 && (await dbg("return d.S.phase")) === 'title'; i++) { await press(p, 'z'); await p.waitForTimeout(400); }   // main menu → Singleplayer → Create New World → create
  const playing = await until(() => dbg("return !d.S.player.frozen && d.S.phase === 'play'"), 20000, 250);
  check('the main menu → Singleplayer → Create New World starts the game', !!playing);
  await dbg("d.S.opts.shaders = false; d.S.player.pitch = -0.4; d.openOptions();");
  await p.waitForTimeout(600);

  // tap the Textures row of Options (the kit's menu frame; the mouse works as a finger)
  const tapRow = async (label) => {
    const pt = await p.evaluate((l) => { const el = [...document.querySelectorAll('#fa-frame .fa-frame-item')].find((e) => e.offsetParent && e.textContent.trim().startsWith(l)); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width * 0.3, y: r.y + r.height / 2 }; }, label);
    if (pt) await p.mouse.click(pt.x, pt.y);
    await p.waitForTimeout(700);
  };
  const p0 = await pack();
  await tapRow('Textures');
  const p1 = await pack();
  await tapRow('Textures');
  const p2 = await pack();
  check('Options → Textures starts on Classic', p0.join() === 'classic,classic,256,0,false', `${p0}`);
  check('…then Detailed: a 32-pixel-tile atlas, swapped in live', p1.join() === 'detailed,detailed,512,0,false', `${p1}`);
  check('…then Relief: Classic pixels with a height map for the light', p2.join() === 'relief,relief,256,1,true', `${p2}`);
  const h = await dbg('const t = d.R.U.uHeight.value; return [t.image.width, t.generateMipmaps, t.minFilter === t.magFilter]');
  check('…its height map is read pixel for pixel (no mipmaps, nothing bleeds between tiles)', h && h[0] === 256 && h[1] === false && h[2] === true, `${h}`);

  // the world draws with each pack, Shaders off and on (a shader error would show as a console error)
  await dbg('d.S.ui = null; d.kk.menu.close();');
  await p.waitForTimeout(1200);
  await p.screenshot({ path: path.join(OUT, 'cragmoor-relief.png'), clip: TOP });
  await dbg('d.S.opts.shaders = true;');
  await p.waitForTimeout(2000);
  await p.screenshot({ path: path.join(OUT, 'cragmoor-relief-shaders.png'), clip: TOP });
  await dbg("d.S.opts.shaders = false; d.S.opts.textures = 'detailed';");
  await p.waitForTimeout(1200);
  await p.screenshot({ path: path.join(OUT, 'cragmoor-detailed.png'), clip: TOP });
  await dbg("d.S.opts.textures = 'relief';");
  await p.waitForTimeout(500);
  check('switching packs back and forth reuses what was painted', await dbg('return Object.keys(d.R.packs).sort().join()') === 'classic,detailed,relief');

  // saved per phone: after a reload it's still Relief
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('fa:cragmoor/device/opts') || '{}').v?.textures);
  await p.reload();
  let after = null;
  for (let i = 0; i < 40 && !(after && after[1] === 'relief'); i++) { await p.waitForTimeout(500); after = await pack(); }
  check('the choice is saved on the phone and comes back after a reload', saved === 'relief' && after && after[0] === 'relief' && after[1] === 'relief', `${saved} → ${after}`);
  check('no errors', !p.errors.length, p.errors.join('; '));
  await ctx.close(); await b.close();
  done();
})();
