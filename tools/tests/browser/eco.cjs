// Battery saver (kit/eco.js) in the browser: Settings → Battery saver (Off, On, Auto) is kept; with it on a
// game draws at most 30 frames a second while it still steps 60 times a second (the game keeps its speed),
// the pause menu says Eco is on and its Eco button turns it off for that game only (until Settings changes
// again), a paused game isn't redrawn, the stats overlay says so; Auto follows a low battery where the
// browser reports one.
//
//   node tools/tests/browser/eco.cjs       (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, check, done, gameReady, until, menu } = require('../lib/browser.cjs');

const loop = (p) => p.evaluate(() => ({ ...window.__faLoop, t: performance.now() }));
async function rate(p, ms = 2500) {
  const a = await loop(p); await p.waitForTimeout(ms); const b = await loop(p);
  const s = (b.t - a.t) / 1000;
  return { fps: (b.frames - a.frames) / s, steps: (b.steps - a.steps) / s, skipped: b.skipped - a.skipped };
}

(async () => {
  const b = await launch();
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    // ---------------------------------------------------------------- Settings
    await p.goto(BASE + 'settings.html');
    await until(() => p.evaluate(() => !!document.getElementById('eco')));
    const opts = await p.evaluate(() => [...document.getElementById('eco').options].map((o) => o.value).join(','));
    check('Settings has Battery saver: Off, On, Auto (Off at first)', opts === 'off,on,auto' && await p.evaluate(() => document.getElementById('eco').value) === 'off', opts);
    await p.selectOption('#eco', 'on');
    check('…choosing On keeps it', await p.evaluate(() => JSON.parse(localStorage.getItem('fold-arcade.settings')).eco) === 'on');

    // ---------------------------------------------------------------- a game, eco off then on
    await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('fold-arcade.settings')); s.eco = 'off'; localStorage.setItem('fold-arcade.settings', JSON.stringify(s)); });
    await p.goto(BASE + 'play.html?g=trucks'); await gameReady(p); await p.waitForTimeout(500);
    const off = await rate(p);
    // (a busy test machine may refresh under 60 times a second: what's checked is that no refresh is skipped)
    check('battery saver off: the game draws at every screen refresh', off.skipped === 0 && off.fps > 10, `${off.fps.toFixed(1)} fps, ${off.steps.toFixed(1)} steps/s, ${off.skipped} skipped`);
    await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('fold-arcade.settings')); s.eco = 'on'; s.ecoGen = (s.ecoGen || 0) + 1; localStorage.setItem('fold-arcade.settings', JSON.stringify(s)); });
    await p.goto(BASE + 'play.html?g=trucks'); await gameReady(p); await p.waitForTimeout(500);
    check('battery saver on: the page says so', await p.evaluate(() => document.body.dataset.eco) === '1');
    const on = await rate(p);
    check('…the game draws at most 30 frames a second', on.fps <= 32 && on.fps > 15, `${on.fps.toFixed(1)} fps`);
    check('…and still steps 60 times a second: the game runs at the same speed', Math.abs(on.steps - 60) < 6 && Math.abs(on.steps - off.steps) < 6, `${on.steps.toFixed(1)} steps/s on, ${off.steps.toFixed(1)} off`);
    // the pause menu: the indicator, and the game's own override
    await p.keyboard.press('Enter');
    await until(() => menu(p).then((m) => m !== 'closed'));
    const m = await menu(p);
    check('the pause menu says battery saver is on, with an Eco: On button', /battery saver is on/.test(m) && /Eco: On/.test(m), m);
    const f0 = (await loop(p)).frames; await p.waitForTimeout(800); const f1 = (await loop(p)).frames;
    check('a paused game is drawn once and then left (no idle redraws)', f1 - f0 <= 1, `${f1 - f0} frames drawn in 0.8 s paused`);
    await p.evaluate(() => [...document.querySelectorAll('#fa-menu button')].find((x) => /^Eco:/.test(x.textContent)).click());
    await until(() => menu(p).then((x) => /Eco: Off/.test(x)));
    check('Eco in the pause menu turns it off for this game', await p.evaluate(() => document.body.dataset.eco) === '' && /Eco: Off/.test(await menu(p)) && !/battery saver is on/.test(await menu(p)));
    await p.goto(BASE + 'play.html?g=trucks'); await gameReady(p);
    check('…and it stays off for this game', await p.evaluate(() => document.body.dataset.eco) === '');
    await p.goto(BASE + 'play.html?g=snake'); await gameReady(p);
    check('…while other games still follow Settings (on)', await p.evaluate(() => document.body.dataset.eco) === '1');
    // Settings changed again: the game's override ends
    await p.goto(BASE + 'settings.html'); await until(() => p.evaluate(() => !!document.getElementById('eco')));
    await p.selectOption('#eco', 'off'); await p.selectOption('#eco', 'on');
    await p.goto(BASE + 'play.html?g=trucks'); await gameReady(p);
    check('changing Settings again ends a game\'s own choice', await p.evaluate(() => document.body.dataset.eco) === '1');
    // the stats overlay
    await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('fold-arcade.settings')); s.stats = true; s.statsGen = (s.statsGen || 0) + 1; localStorage.setItem('fold-arcade.settings', JSON.stringify(s)); });
    await p.goto(BASE + 'play.html?g=trucks'); await gameReady(p);
    const st = await until(() => p.evaluate(() => { const t = document.getElementById('fa-stats')?.textContent || ''; return /fps/.test(t) && t; }), 8000);
    check('the stats overlay says Eco', /Eco \(battery saver, 30 fps\)/.test(st || ''), (st || '').split('\n')[0]);
    check('no errors', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }
  // ---------------------------------------------------------------- Auto with a low battery
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    await ctx.addInitScript(() => {
      navigator.getBattery = () => Promise.resolve({ level: 0.12, charging: false, addEventListener() {} });
      localStorage.setItem('fold-arcade.settings', JSON.stringify({ eco: 'auto' }));
    });
    await p.goto(BASE + 'play.html?g=trucks'); await gameReady(p);
    check('Auto: on while the battery is low and not charging', await until(() => p.evaluate(() => document.body.dataset.eco === '1'), 5000));
    await p.keyboard.press('Enter');
    await until(() => menu(p).then((x) => x !== 'closed'));
    check('…and the menu says why', /battery low/.test(await menu(p)), await menu(p));
    await ctx.close();
  }
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    await ctx.addInitScript(() => {
      delete Navigator.prototype.getBattery; delete navigator.getBattery;   // as on an iPhone
      localStorage.setItem('fold-arcade.settings', JSON.stringify({ eco: 'auto' }));
    });
    await p.goto(BASE + 'settings.html'); await until(() => p.evaluate(() => !!document.getElementById('eco')));
    check('Auto where the browser can\'t tell the battery (iPhones): off, and Settings says so', /doesn’t tell the battery/.test(await p.evaluate(() => document.getElementById('eco-note').textContent)));
    await p.goto(BASE + 'play.html?g=trucks'); await gameReady(p);
    check('…and games run as normal', await p.evaluate(() => document.body.dataset.eco) === '');
    await ctx.close();
  }
  await b.close();
  done();
})();
