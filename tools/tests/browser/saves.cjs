// Save and resume for every game: start a game, pause, reload the page, and the game
// should come back on the pause menu. Also checks the arcade lists every game.
//
//   node tools/tests/browser/saves.cjs       (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, menu, check, done, press, until, gameReady } = require('../lib/browser.cjs');

const GAMES = ['snake', 'breakout', 'karts', 'trucks', 'rivet'];   // karts3d, cragmoor: see screens.cjs and cragmoor.cjs (WebGL)

// One game in a page of its own: start, pause (saves), resume, reload (back on the pause menu).
async function one(b, g) {
  const out = [];
  const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
  await p.goto(BASE + 'play.html?g=' + g); await gameReady(p);
  await press(p, 'z'); await press(p, 'z'); await p.waitForTimeout(1500);   // start (breakout: launch the ball), play a moment
  await press(p, 'Enter');                                    // START opens the pause menu
  const save = await until(() => p.evaluate((g) => localStorage.getItem(`fold-arcade.${g}.save`), g), 3000);
  out.push([`${g}: pausing saves the game`, !!save, save ? `${save.length} bytes` : 'no save']);
  await press(p, 'Enter');                                    // Resume
  await p.reload();
  await until(async () => /Resume/.test(await menu(p)), 5000);
  const m = await menu(p);
  out.push([`${g}: reload resumes on the pause menu`, /Resume/.test(m), m.slice(0, 80)]);
  await press(p, 'Enter');
  out.push([`${g}: no errors`, !p.errors.length, p.errors.join('; ')]);
  await ctx.close();
  return out;
}

(async () => {
  const b = await launch();
  // every game at once, each in its own page (its own storage)
  for (const r of await Promise.all(GAMES.map((g) => one(b, g)))) for (const c of r) check(...c);
  const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
  // The timed save during play (every 3 minutes for players) without pausing: ?autosave=2 shortens it for tests.
  await p.goto(BASE + 'play.html?g=karts&autosave=2'); await gameReady(p);
  await press(p, 'z'); await press(p, 'z');
  const before = await p.evaluate(() => localStorage.getItem('fold-arcade.karts.save'));
  await p.waitForTimeout(2600);
  const after = await p.evaluate(() => localStorage.getItem('fold-arcade.karts.save'));
  check('saves on its own while playing, without pausing (interval shortened for the test)', !before && !!after, `before: ${!!before}, after 2.6 s: ${!!after}`);
  await p.goto(BASE);
  await until(() => p.evaluate(() => document.querySelectorAll('#games a').length > 0), 5000);
  const list = await p.innerText('#games');
  check('arcade lists every game', ['Snake', 'Breakout', 'Kart Rally', 'Kart Rally 3D', 'Mud Monster'].every((t) => list.includes(t)), list.replace(/\n+/g, ' | ').slice(0, 120));
  check('no errors', !p.errors.length, p.errors.join('; '));
  await ctx.close(); await b.close();
  done();
})();
