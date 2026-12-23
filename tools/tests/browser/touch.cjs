// Real touch input (Chrome DevTools touch events, like a finger): tapping and holding A
// moves, nothing on the page gets text-selected (iOS shows a magnifier when it
// does), and the pause menu works by touch.
//
//   node tools/tests/browser/touch.cjs       (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, check, done, gameReady } = require('../../../kit/tests/lib/arcade.cjs');

(async () => {
  const b = await launch();
  const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
  await p.goto(BASE + 'play.html?g=dots'); await gameReady(p); await p.waitForTimeout(600);
  const now = () => p.evaluate(async () => { const s = (await import('/games/dots/game.js'))._debug.state; return { state: s.state, x: s.x }; });
  const cdp = await ctx.newCDPSession(p);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const centre = (fn) => p.evaluate(fn);
  const a = await centre(() => {
    const el = [...document.querySelectorAll('.pad *')].find((e) => e.textContent.trim() === 'A' && e.children.length === 0);
    const r = (el.closest('[class*=btn]') || el).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });

  await touch('touchStart', [a]); await p.waitForTimeout(120); await touch('touchEnd', []); await p.waitForTimeout(300);
  const t1 = await now();
  check('tapping A starts the game', t1.state === 'play', t1.state);
  await touch('touchStart', [a]); await p.waitForTimeout(1500);
  const t2 = await now();
  check('holding A moves', t2.x > t1.x + 100, `x ${Math.round(t1.x)} → ${Math.round(t2.x)}`);
  const sel = await p.evaluate(() => String(getSelection()));
  check('holding a button selects no text', sel === '', JSON.stringify(sel));
  await touch('touchEnd', []);

  await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  const resume = await centre(() => {
    const el = [...document.querySelectorAll('#fa-menu button')].find((e) => e.textContent.includes('Resume'));
    const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  await touch('touchStart', [resume]); await p.waitForTimeout(80); await touch('touchEnd', []); await p.waitForTimeout(300);
  check('tapping Resume closes the pause menu', await p.evaluate(() => document.getElementById('fa-menu').hidden));
  check('no errors', !p.errors.length, p.errors.join('; '));
  await ctx.close(); await b.close();
  done();
})();
