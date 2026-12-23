// The owner's story: Cragmoor → Home → Cragmoor on the iPhone Duo hung until the app was closed. No database connection
// and no unfinished write stays behind, and the world is there again. (The kit's side: kit/tests/leaving.cjs)
//
//   node games/cragmoor/tests/leaving.cjs       (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, check, done, until } = require('../../../tools/tests/lib/browser.cjs');
const { spy, behind, ready, menuItem, atHome, none } = require('../../../tools/tests/lib/leaving.cjs');

(async () => {
  const b = await launch();
  // ---------------------------------------------------------------- the owner's story: Cragmoor, Home, Cragmoor
  {
    const C = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, draws: 'asked', low: true });
    await spy(C.ctx);
    const dbg = (src) => C.p.evaluate(async (src) => new Function('d', src)((await import('/games/cragmoor/game.js'))._debug), src).catch(() => null);
    await C.p.goto(BASE + 'play.html?g=cragmoor');
    await until(() => dbg('return d.S?.phase === "title" && !!d.world'), 20000);
    for (let i = 0; i < 4 && (await dbg('return d.S.phase')) === 'title'; i++) { await C.p.keyboard.press('z'); await C.p.waitForTimeout(400); }
    await until(() => dbg('return d.S.phase === "play" && !d.S.player.frozen'), 30000);
    const name = await dbg('return d.S.name');
    await ready(C.p);
    await C.p.keyboard.press('Escape');
    await until(() => menuItem(C.p, 'Home'), 5000);
    check('Cragmoor → Home', await atHome(C.p) && none(await behind(C.p)), JSON.stringify(await behind(C.p)));
    await ready(C.p);
    await C.p.evaluate(() => { location.href = 'play.html?g=cragmoor'; });
    const t0 = Date.now();
    const back = await until(() => dbg(`return d.S?.phase === "title" && d.savedWorlds().some((w) => w.name === ${JSON.stringify(name)})`), 15000);
    check('…→ Cragmoor: open, with the world there', back && none(await behind(C.p)), `${Date.now() - t0} ms ${JSON.stringify(await behind(C.p))}`);
    await C.ctx.close();
  }
  await b.close();
  done();
})();
