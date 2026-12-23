// Every game made for testing the platform opens, starts, plays with buttons held, makes its sounds, pauses, goes on, and
// says nothing went wrong: the quick look at the whole kit that a change to any small part of it gets.
//
//   node kit/tests/play.cjs       (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, check, done, until, gameReady } = require('./lib/arcade.cjs');

(async () => {
  const b = await launch({ gl: true });
  const games = Object.keys((await (await fetch(BASE + 'files.json')).json()).games);
  check('the test games are served', games.length >= 5, games.join(', '));
  const { ctx, p } = await page(b, DUO_OPEN, { duo: true, standalone: true });
  for (const id of games) {
    p.errors.length = 0;
    await p.goto(`${BASE}play.html?g=${id}`); await gameReady(p);
    const state = () => p.evaluate(async (id) => { const { default: g } = await import(`/games/${id}/game.js`); return g.inMenu ? !g.inMenu() : (await import(`/games/${id}/game.js`))._debug.state.state === 'play'; }, id);
    const playing = await until(async () => { if (await state()) return true; await p.keyboard.press('z'); await p.waitForTimeout(200); return state(); }, 15000);
    check(`${id}: starts from its title with A`, playing);
    for (const key of ['ArrowRight', 'ArrowDown', 'z']) { await p.keyboard.down(key); await p.waitForTimeout(250); await p.keyboard.up(key); }
    await p.keyboard.press('Escape');
    const menu = () => p.evaluate(() => { const m = document.getElementById('fa-menu'); return m && !m.hidden ? m.innerText : ''; });
    check(`${id}: pauses`, await until(async () => /Resume/.test(await menu()), 5000));
    await p.locator('#fa-menu button', { hasText: 'Resume' }).click();
    check(`${id}: …and goes on, with no errors`, !!(await until(async () => !(await menu()), 5000)) && !p.errors.length, p.errors.join('; '));
  }
  await ctx.close(); await b.close();
  done();
})();
