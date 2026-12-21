// Opens every game on the Duo, takes screenshots of the title and of play into
// tools/tests/out/, and fails on any page error. Kart Rally 3D runs on software WebGL
// here (a few frames a second), as does Cragmoor (browser/cragmoor.cjs tests it in depth), so this is a "does it render" check, not a speed test.
//
//   node tools/tests/browser/screens.cjs     (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, menu, check, done, until, savedGame, onlyGames } = require('../lib/browser.cjs');

const GAMES = onlyGames(['snake', 'breakout', 'karts', 'trucks', 'rivet', 'karts3d', 'cragmoor', 'knockabout', 'strumline']);
const GL = ['karts3d', 'cragmoor'];
const TOP = { x: 0, y: 0, width: 669, height: 471 };   // the game half

// One game in a page of its own: title, play, its checks (returned, so they print in order).
async function one(b, g) {
  const out = [];
  const check = (...c) => out.push(c);
  const { ctx, p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869 });
  await p.goto(BASE + 'play.html?g=' + g); await p.waitForTimeout(g === 'cragmoor' ? 4000 : GL.includes(g) ? 1500 : 500);
  await p.screenshot({ path: path.join(OUT, `${g}-title.png`), clip: TOP });
  await p.keyboard.press('z'); await p.waitForTimeout(g.startsWith('karts') ? 3800 : 300);
  await p.keyboard.down('z'); await p.waitForTimeout(1800); await p.keyboard.up('z');
  await p.screenshot({ path: path.join(OUT, `${g}-play.png`), clip: TOP });
  if (g === 'karts3d') {
    await p.keyboard.press('Enter'); await until(async () => /Resume/.test(await menu(p)), 5000);   // pausing saves:
    await until(() => savedGame(p, 'karts3d'), 5000);                                              // wait until it has landed
    await p.reload(); await until(async () => /Resume/.test(await menu(p)), 10000);
    check('karts3d: reload resumes on the pause menu', /Resume/.test(await menu(p)));
  }
  check(`${g}: runs with no errors`, !p.errors.length, p.errors.join('; ') || `screenshots in tools/tests/out/${g}-*.png`);
  await ctx.close();
  return out;
}

(async () => {
  const b = await launch({ gl: true });
  // the 2D games all at once (each page mostly waits), then the two 3D ones side by side
  const results = [
    ...await Promise.all(GAMES.filter((g) => !GL.includes(g)).map((g) => one(b, g))),
    ...await Promise.all(GAMES.filter((g) => GL.includes(g)).map((g) => one(b, g))),
  ];
  for (const r of results) for (const c of r) check(...c);
  await b.close();
  done();
})();
