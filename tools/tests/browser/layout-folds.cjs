// Folding and unfolding the iPhone Duo, in the orders and with the in-between sizes iOS fires (lib/folds.cjs): after
// every sequence the screen must look exactly as a cold start at the final size does (so no history matters), the
// controller must reach the bottom edge of the layout, and no menu may be cut off (a game's main menu, the pause
// menu, the Share screen), also when the stylesheet comes late on a cold start. Screenshots: tools/tests/out/folds-*.png.
//
//   node tools/tests/browser/layout-folds.cjs      (server: tools/test-server.sh start)

const { BASE, OUT, launch, check, done, until, gameReady } = require('../../../kit/tests/lib/arcade.cjs');
const { CLOSED, CLOSED_FULL, OPEN, SERVER, sz, snap, sameLayout, sameMenu, reachesBottom, notCut, open, settle, SEQUENCES, finalOf } = require('../lib/folds.cjs');

(async () => {
  const b = await launch();
  const cold = new Map();     // final size -> {game: snapshot} of a cold start there
  const coldAt = async (game, vp, after, query = '') => {
    const key = `${game}${sz(vp)}${after ? '+' + after.name : ''}`;
    if (!cold.has(key)) {
      const { ctx, p } = await open(BASE, b, game, vp, { query });
      await gameReady(p, 60000); await settle(p, 2000);
      if (after) await after(p);
      cold.set(key, await snap(p));
      await ctx.close();
    }
    return cold.get(key);
  };
  const pauseOpen = async (p) => { await p.keyboard.press('Escape'); await settle(p, 600); };
  Object.defineProperty(pauseOpen, 'name', { value: 'pause' });

  // 1. A game's main menu, up at the start, through every sequence: the cold start in a page of its
  // own, the rest one after another in one (what came before must not matter, so starting afresh each time shows less)
  let one = null;
  for (const [name, seq] of Object.entries(SEQUENCES)) {
    const start = name.startsWith('cold') ? CLOSED_FULL : CLOSED;
    if (!one) { one = await open(BASE, b, 'meet', start); await gameReady(one.p, 60000); one.once = start !== CLOSED; } else await one.p.setViewportSize(start);
    const { p } = one, before = p.errors.length;
    await settle(p, 1200);
    await seq(p); await settle(p, 1800);
    const got = await snap(p), want = await coldAt('meet', finalOf(name));
    check(`a game’s menu, ${name}: same as a cold start at ${sz(finalOf(name))}`, sameLayout(got, want) && sameMenu(got, want), JSON.stringify({ got, want }));
    check(`a game’s menu, ${name}: menu not cut off, controller reaches the bottom`, notCut(got) && reachesBottom(got), JSON.stringify(got));
    check(`a game’s menu, ${name}: no errors`, p.errors.length === before, p.errors.join('; '));
    if (one.once) { await one.ctx.close(); one = null; }
  }
  await one.ctx.close();

  // 2. the stylesheet arriving late on a cold start (the first fit measured an unstyled panel)
  {
    const { ctx, p } = await open(BASE, b, 'meet', CLOSED, { late: 2500 });
    await gameReady(p, 60000); await settle(p, 800);
    await until(() => p.evaluate(() => !!document.querySelector('link[data-fa-frame]')?.sheet), 10000, 200); await settle(p, 800);
    const got = await snap(p), want = await coldAt('meet', CLOSED);
    check('a game’s menu, stylesheet late: fits once it arrives, as a cold start does', notCut(got) && sameMenu(got, want), JSON.stringify({ got: got.menu, want: want.menu }));
    await ctx.close();
  }

  // 3. screenshots: cold closed, open, closed again; main menu, pause menu, Share screen
  {
    const { ctx, p } = await open(BASE, b, 'meet', CLOSED_FULL);
    await gameReady(p, 60000); await settle(p, 500); await p.setViewportSize(CLOSED); await settle(p, 1500);
    await p.screenshot({ path: `${OUT}/folds-kit-menu-1-closed-cold.png` });
    await p.setViewportSize(OPEN); await settle(p); await p.screenshot({ path: `${OUT}/folds-kit-menu-2-open.png` });
    await p.setViewportSize(CLOSED); await settle(p); await p.screenshot({ path: `${OUT}/folds-kit-menu-3-closed-again.png` });
    await ctx.close();
  }
  for (const game of ['dots', 'menus']) {
    // 4. the pause menu and a game's own menu, on every size, and the Share screen
    const { ctx, p } = await open(BASE, b, game, CLOSED_FULL, { query: SERVER });   // (a server address with no platform server behind it: the menu offers Scan code)
    await gameReady(p, 30000); await settle(p, 800);
    if (game === 'menus') {
      const s0 = await snap(p);
      check(`menus: its own menu (if any) fits at the cold closed size`, !s0.menu || notCut(s0), JSON.stringify(s0.menu));
    }
    await pauseOpen(p);
    for (const [label, vp] of [['closed-cold', CLOSED], ['open', OPEN], ['closed-again', CLOSED], ['open-again', OPEN], ['closed-final', CLOSED]]) {
      await p.setViewportSize(vp); await settle(p, 1800);
      let s = await snap(p);
      if (!s.menu) { await pauseOpen(p); s = await snap(p); }       // (folding paused it; or a key closed it)
      check(`${game} pause menu, ${label}: fits, controller reaches the bottom`, notCut(s) && reachesBottom(s), JSON.stringify(s));
      if (game === 'dots') {
        await p.screenshot({ path: `${OUT}/folds-pause-${label}.png` });
        const ref = await coldAt('dots', vp, pauseOpen, SERVER);
        check(`dots pause menu, ${label}: same as a cold start at ${sz(vp)}`, sameLayout(s, ref) && sameMenu(s, ref), JSON.stringify({ s: s.menu, ref: ref.menu }));
      }
    }
    if (game === 'dots') {
      for (const [label, vp] of [['closed', CLOSED], ['open', OPEN], ['closed-again', CLOSED]]) {
        await p.setViewportSize(vp); await settle(p, 1500);
        if (!(await snap(p)).menu) await pauseOpen(p);
        const my = p.locator('#fa-menu .fa-frame-item', { hasText: 'Scan code' }).first();
        check(`share screen, ${label}: the pause menu offers Scan code`, (await my.count()) > 0);
        if (await my.count()) { await my.click(); await settle(p, 1200); }
        const s = await snap(p);
        await p.screenshot({ path: `${OUT}/folds-share-${label}.png` });
        const share = await p.evaluate(() => { const e = document.querySelector('.fa-share:not([hidden]) .fa-sh-panel'); if (!e) return null; const b = e.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right), innerW: innerWidth, layoutBottom: Math.max(innerHeight, parseFloat(document.body.style.height) || 0) }; });
        check(`share screen, ${label}: opens, on screen, controller reaches the bottom`, reachesBottom(s) && !!share && share.left >= -1 && share.right <= share.innerW + 1 && share.top >= -1 && share.bottom <= share.layoutBottom + 1, JSON.stringify(share));
        await p.keyboard.press('Escape'); await settle(p, 400);
      }
    }
    const errs = p.errors.filter((e) => !/Failed to load resource/.test(e));   // (the server address above refuses: those are the only ones expected)
    check(`${game}: no errors`, !errs.length, errs.join('; '));
    await ctx.close();
  }
  await b.close();
  done();
})();
