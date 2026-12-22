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

  // tap the Textures row on the game screen (the mouse works as a finger)
  const canvas = await p.evaluate(() => { const r = document.querySelector('#fa-game canvas:not(.fa-gl)').getBoundingClientRect(); return { x: r.x, y: r.y, s: r.width / 320 }; });
  const tapRow = async (label) => {
    const gy = await dbg('return d.optionY(a)', label);
    await p.mouse.click(canvas.x + 150 * canvas.s, canvas.y + gy * canvas.s);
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
  await dbg('d.S.ui = null;');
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

  // the block-breaking crack is one crack that grows: each stage keeps every pixel of the one before, in every pack
  const cracks = await p.evaluate(async () => {
    const m = await import('/games/cragmoor/game.js'), { tile } = await import('/games/cragmoor/defs.js'), out = {};
    for (const [name, pk] of Object.entries(m._debug.R.packs)) {
      const n = pk.tile, g = pk.canvas.getContext('2d'), stages = [];
      for (let s = 0; s < 8; s++) { const t = tile('crack' + s), d = g.getImageData((t % 16) * n, Math.floor(t / 16) * n, n, n).data, on = new Set(); for (let i = 0; i < n * n; i++) if (d[i * 4 + 3] > 0) on.add(i); stages.push(on); }
      out[name] = stages.map((on, s) => ({ n: on.size, kept: s === 0 || [...stages[s - 1]].every((i) => on.has(i)) }));
    }
    return out;
  });
  for (const [name, st] of Object.entries(cracks)) check(`${name}: every crack stage keeps the pixels of the one before, and the crack grows`, st.length === 8 && st[0].n > 0 && st.every((x, i) => x.kept && (i === 0 || x.n >= st[i - 1].n)) && st[7].n > st[0].n * 4, JSON.stringify(st));
  // saved per phone: after a reload it's still Relief
  let saved = null;   // (the game saves it on its next frame, which a busy machine can take a while over)
  await until(async () => (saved = await p.evaluate(() => JSON.parse(localStorage.getItem('fa:cragmoor/device/opts') || '{}').v?.textures)) === 'relief', 20000);
  await p.reload();
  let after = null;
  for (let i = 0; i < 40 && !(after && after[1] === 'relief'); i++) { await p.waitForTimeout(500); after = await pack(); }
  check('the choice is saved on the phone and comes back after a reload', saved === 'relief' && after && after[0] === 'relief' && after[1] === 'relief', `${saved} → ${after}`);
  check('no errors', !p.errors.length, p.errors.join('; '));
  await ctx.close(); await b.close();
  done();
})();
