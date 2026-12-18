// Makes the home screen's game pictures: a screenshot of each game in play, saved as
// games/<id>/thumb.png (320 x 225). Re-run after a game's look changes:
//
//   tools/test-server.sh start && node tools/thumbs.cjs [id ...]

const path = require('node:path');
const { BASE, launch, page } = require('./tests/lib/browser.cjs');
const { GAMES_LIST } = { GAMES_LIST: ['snake', 'breakout', 'karts', 'karts3d', 'trucks', 'cragmoor', 'rivet', 'knockabout'] };

const SLOW = { cragmoor: 9000, karts3d: 4000 };

(async () => {
  const ids = process.argv.slice(2).length ? process.argv.slice(2) : GAMES_LIST;
  const b = await launch({ gl: true });
  for (const id of ids) {
    const { ctx, p } = await page(b, { width: 374, height: 264 }, { desktop: true });
    await p.goto(BASE + `play.html?g=${id}&layout=desktop`);
    await p.waitForTimeout(SLOW[id] ? SLOW[id] / 2 : 600);
    await p.keyboard.press('z');
    await p.waitForTimeout(id.startsWith('karts') ? 3800 : 400);
    await p.keyboard.down('ArrowRight');
    await p.keyboard.down('z');
    await p.waitForTimeout(SLOW[id] || 1500);
    await p.keyboard.up('z'); await p.keyboard.up('ArrowRight');
    const box = await p.locator('canvas').first().boundingBox();
    await p.screenshot({ path: path.join(__dirname, '..', 'games', id, 'thumb.png'), clip: box });
    console.log(id, Math.round(box.width) + 'x' + Math.round(box.height), p.errors.length ? p.errors.join('; ') : 'ok');
    await ctx.close();
  }
  await b.close();
})();
