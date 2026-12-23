// Cragmoor's main menu (its own, drawn on the game's canvas) through folding and unfolding in iOS's odd orders
// (lib/folds.cjs): after every sequence it looks exactly as a cold start at the final size does, nothing is cut off and
// the controller reaches the bottom, also when the stylesheet comes late. (The kit's menus: kit/tests/layout-folds.cjs)
// Screenshots: tools/tests/out/folds-*.png.
//
//   node games/cragmoor/tests/layout-folds.cjs      (server: tools/test-server.sh start)

const { BASE, OUT, launch, check, done, until, gameReady } = require('../../../tools/tests/lib/browser.cjs');
const { CLOSED, CLOSED_FULL, OPEN, sz, snap, sameLayout, sameMenu, reachesBottom, notCut, open, settle, SEQUENCES, finalOf } = require('../../../tools/tests/lib/folds.cjs');

const LOOKS = { ownMenu: true, fast3d: true, draws: 'asked' };

(async () => {
  const b = await launch({ gl: true });
  const cold = new Map();     // final size -> {game: snapshot} of a cold start there
  const coldAt = async (game, vp, after, query = '') => {
    const key = `${game}${sz(vp)}${after ? '+' + after.name : ''}`;
    if (!cold.has(key)) {
      const { ctx, p } = await open(BASE, b, game, vp, { query, ...LOOKS });
      await gameReady(p, 60000); await settle(p, 2000);
      if (after) await after(p);
      cold.set(key, await snap(p));
      await ctx.close();
    }
    return cold.get(key);
  };

  // 1. Cragmoor's main menu (its own menu, up at the start), through every sequence: the cold start in a page of its
  // own, the rest one after another in one (what came before must not matter, so starting afresh each time shows less)
  let one = null;
  for (const [name, seq] of Object.entries(SEQUENCES)) {
    const start = name.startsWith('cold') ? CLOSED_FULL : CLOSED;
    if (!one) { one = await open(BASE, b, 'cragmoor', start, LOOKS); await gameReady(one.p, 60000); one.once = start !== CLOSED; } else await one.p.setViewportSize(start);
    const { p } = one, before = p.errors.length;
    await settle(p, 1200);
    await seq(p); await settle(p, 1800);
    const got = await snap(p), want = await coldAt('cragmoor', finalOf(name));
    check(`Cragmoor menu, ${name}: same as a cold start at ${sz(finalOf(name))}`, sameLayout(got, want) && sameMenu(got, want), JSON.stringify({ got, want }));
    check(`Cragmoor menu, ${name}: menu not cut off, controller reaches the bottom`, notCut(got) && reachesBottom(got), JSON.stringify(got));
    check(`Cragmoor menu, ${name}: no errors`, p.errors.length === before, p.errors.join('; '));
    if (one.once) { await one.ctx.close(); one = null; }
  }
  await one.ctx.close();

  // 2. the stylesheet arriving late on a cold start (the first fit measured an unstyled panel)
  {
    const { ctx, p } = await open(BASE, b, 'cragmoor', CLOSED, { late: 2500, ...LOOKS });
    await gameReady(p, 60000); await settle(p, 800);
    await until(() => p.evaluate(() => !!document.querySelector('link[data-fa-frame]')?.sheet), 10000, 200); await settle(p, 800);
    const got = await snap(p), want = await coldAt('cragmoor', CLOSED);
    check('Cragmoor menu, stylesheet late: fits once it arrives, as a cold start does', notCut(got) && sameMenu(got, want), JSON.stringify({ got: got.menu, want: want.menu }));
    await ctx.close();
  }

  // 3. screenshots: cold closed, open, closed again
  {
    const { ctx, p } = await open(BASE, b, 'cragmoor', CLOSED_FULL, LOOKS);
    await gameReady(p, 60000); await settle(p, 500); await p.setViewportSize(CLOSED); await settle(p, 1500);
    await p.screenshot({ path: `${OUT}/folds-menu-1-closed-cold.png` });
    await p.setViewportSize(OPEN); await settle(p); await p.screenshot({ path: `${OUT}/folds-menu-2-open.png` });
    await p.setViewportSize(CLOSED); await settle(p); await p.screenshot({ path: `${OUT}/folds-menu-3-closed-again.png` });
    await ctx.close();
  }
  await b.close();
  done();
})();
