// Mud Monster's menus through folding and unfolding the iPhone Duo (lib/folds.cjs): never cut off, and the controller
// reaches the bottom.
//
//   node games/trucks/tests/layout-folds.cjs      (server: tools/test-server.sh start)

const { BASE, launch, check, done, gameReady } = require('../../../tools/tests/lib/browser.cjs');
const { CLOSED, CLOSED_FULL, OPEN, SERVER, snap, reachesBottom, notCut, open, settle } = require('../../../tools/tests/lib/folds.cjs');

(async () => {
  const b = await launch(), game = 'trucks';
  const pauseOpen = async (p) => { await p.keyboard.press('Escape'); await settle(p, 600); };
  // its own menu, and the pause menu on every size
  const { ctx, p } = await open(BASE, b, game, CLOSED_FULL, { query: SERVER });   // (a server address with no platform server behind it: the menu offers Scan code)
  await gameReady(p, 30000); await settle(p, 800);
  const s0 = await snap(p);
  check(`trucks: its own menu (if any) fits at the cold closed size`, !s0.menu || notCut(s0), JSON.stringify(s0.menu));
  await pauseOpen(p);
  for (const [label, vp] of [['closed-cold', CLOSED], ['open', OPEN], ['closed-again', CLOSED], ['open-again', OPEN], ['closed-final', CLOSED]]) {
    await p.setViewportSize(vp); await settle(p, 1800);
    let s = await snap(p);
    if (!s.menu) { await pauseOpen(p); s = await snap(p); }       // (folding paused it; or a key closed it)
    check(`${game} pause menu, ${label}: fits, controller reaches the bottom`, notCut(s) && reachesBottom(s), JSON.stringify(s));
  }
  const errs = p.errors.filter((e) => !/Failed to load resource/.test(e));   // (the server address above refuses: those are the only ones expected)
  check(`${game}: no errors`, !errs.length, errs.join('; '));
  await ctx.close();
  await b.close();
  done();
})();
