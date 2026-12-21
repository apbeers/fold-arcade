// Save and resume for every game: start a game, pause, reload the page, and the game
// should come back on the pause menu. Also checks the arcade lists every game.
//
//   node tools/tests/browser/saves.cjs       (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, menu, check, done, until, savedGame, gameReady } = require('../lib/browser.cjs');

const GAMES = ['snake', 'breakout', 'karts', 'trucks', 'rivet'];   // karts3d, cragmoor: see screens.cjs and cragmoor.cjs (WebGL)

(async () => {
  const b = await launch();
  const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
  const press = async (key, ms = 150) => { await p.keyboard.press(key); await p.waitForTimeout(ms); };
  for (const g of GAMES) {
    await p.goto(BASE + 'play.html?g=' + g); await gameReady(p);
    await press('z'); await press('z', 1500);                 // start (breakout: launch the ball)
    await press('Enter');                                      // START opens the pause menu
    const save = await until(() => savedGame(p, g), 3000);
    check(`${g}: pausing saves the game`, !!save, save ? `${save.length} bytes` : 'no save');
    await press('Enter');                                      // Resume
    await p.reload(); await gameReady(p); await until(async () => /Resume/.test(await menu(p)), 3000);
    const m = await menu(p);
    check(`${g}: reload resumes on the pause menu`, /Resume/.test(m), m.slice(0, 80));
    await press('Enter');
  }
  // The timed save during play (every 3 minutes for players) without pausing: ?autosave=2 shortens it for tests.
  await p.evaluate(async () => { localStorage.removeItem('fold-arcade.karts.save'); localStorage.removeItem('fold-arcade.karts.save.idb'); const { kitDB } = await import('./kit/db.js'); await kitDB.delPrefix('@save/karts/'); });
  await p.goto(BASE + 'play.html?g=karts&autosave=2'); await gameReady(p);
  await press('z'); await press('z', 300);
  const before = await savedGame(p, 'karts');
  await p.waitForTimeout(2600);
  const after = await savedGame(p, 'karts');
  check('saves on its own while playing, without pausing (interval shortened for the test)', !before && !!after, `before: ${!!before}, after 2.6 s: ${!!after}`);
  await p.goto(BASE); await p.waitForTimeout(400);
  const list = await p.innerText('#games');
  check('arcade lists every game', ['Snake', 'Breakout', 'Kart Rally', 'Kart Rally 3D', 'Mud Monster'].every((t) => list.includes(t)), list.replace(/\n+/g, ' | ').slice(0, 120));
  check('no errors', !p.errors.length, p.errors.join('; '));
  await ctx.close(); await b.close();
  done();
})();
