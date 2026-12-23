// Screen layout on every kind of phone. The kit plays on an iPhone Duo held upright: open
// (game on the top half, controller on the bottom, split exactly mid-screen) or closed (the
// outer screen: the game as wide as the screen, the controller below), and on any other
// phone or tablet held upright (like the outer screen). Sideways gets a notice. Also checks
// that folding mid-game saves and pauses, and plays on outside, without the canvas being
// cleared over and over (which flickered).
//
//   node tools/tests/browser/layout.cjs      (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, menu, check, done, until, savedGame, gameReady } = require('../../../kit/tests/lib/arcade.cjs');

const layout = (p) => p.evaluate(() => {
  const blk = document.getElementById('fa-block');
  if (!blk.hidden) return 'BLOCK: ' + blk.innerText.split('\n')[0];
  const r = (id) => { const s = document.getElementById(id).style; return `${Math.round(parseFloat(s.top))}+${Math.round(parseFloat(s.height))}`; };
  return `game ${r('fa-game')} | pad ${document.getElementById('fa-pad').hidden ? 'hidden' : r('fa-pad')} | hinge ${document.getElementById('fa-hinge').hidden ? '-' : r('fa-hinge')}`;
});

const CASES = [
  // name, viewport, options, what the play screen should look like
  ['Duo open, installed app', DUO_OPEN, { duo: true, standalone: true, inner: 869 }, /^game 0\+471 \| pad 481\+471 \| hinge 471\+10$/],
  ['Duo open, Safari tab', { width: 669, height: 867 }, { duo: true }, /^game 0\+\d+ \| pad \d+\+\d+ \| hinge \d+\+10$/],
  ['Duo closed, installed app', { width: 466, height: 596 }, { duo: true, standalone: true }, /^game 0\+328 \| pad 328\+350 \| hinge -$/],
  ['Duo closed, Safari tab', { width: 382, height: 600 }, { duo: true }, /^game 0\+269 \| pad 269\+331 \| hinge -$/],
  ['Duo open, sideways', { width: 951, height: 669 }, { duo: true }, /Turn the phone upright/],
  ['iPhone 16', { width: 393, height: 659 }, {}, /^game 0\+276 \| pad 276\+383 \| hinge -$/],
  ['iPhone 16, sideways', { width: 852, height: 393 }, {}, /Turn the phone upright/],
  ['iPad', { width: 820, height: 1180 }, {}, /^game 0\+577 \| pad 577\+603 \| hinge -$/],
  ['Computer', { width: 1280, height: 800 }, { desktop: true }, /^game \d+\+\d+ \| pad hidden/],
];

(async () => {
  const b = await launch();
  for (const [name, vp, o, want] of CASES) {
    const { ctx, p } = await page(b, vp, o);
    await p.goto(BASE + 'play.html?g=dots'); await gameReady(p); await p.waitForTimeout(400);
    const got = await layout(p);
    check(`play screen: ${name}`, want.test(got) && !p.errors.length, got + (p.errors.length ? ' | errors: ' + p.errors.join('; ') : ''));
    if (name === 'Duo open, installed app') await p.screenshot({ path: path.join(OUT, 'layout-duo.png') });
    if (name === 'Duo closed, installed app') {
      await p.screenshot({ path: path.join(OUT, 'layout-duo-outer.png') });
      const d = await p.evaluate(() => ({ ...document.body.dataset }));
      check('outer screen: the top HUD stops left of the status bar', d.screen === 'outer' && +d.hudRight > 240 && +d.hudRight < 280, JSON.stringify(d));
    }
    if (name === 'Duo open, installed app') {
      const d = await p.evaluate(() => ({ ...document.body.dataset }));
      check('inner screen: the top HUD runs to the edge', d.screen === 'inner' && +d.hudRight === 320, JSON.stringify(d));
    }
    await p.goto(BASE); await p.waitForTimeout(300);
    const notice = await p.evaluate(() => { const n = document.getElementById('notice'); return n.hidden ? '' : n.textContent; });
    const wantNotice = /sideways/.test(name) || name === 'Computer';
    check(`arcade notice: ${name}`, wantNotice ? notice.length > 0 : !notice, notice || '(none)');
    await ctx.close();
  }

  // The build line on the arcade screen shows the split at mid-screen.
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869 });
    await p.goto(BASE); await p.waitForTimeout(300);
    const line = await p.evaluate(() => document.body.innerText.match(/kit (?:\d+|dev).*split \d+[^\n]*/)?.[0] || '');
    check('arcade build line shows the split at 476', /split 476/.test(line), line);
    await ctx.close();
  }

  // Fold mid-game: the game saves and carries on, paused, on the outer screen; unfolding
  // brings it back paused on the inner one.
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    await p.goto(BASE + 'play.html?g=dots'); await gameReady(p); await p.waitForTimeout(300);
    await p.keyboard.press('z'); await p.waitForTimeout(800);
    // count how often the game canvas gets cleared by resizing it
    await p.evaluate(() => {
      const d = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width');
      window.__resets = 0;
      Object.defineProperty(HTMLCanvasElement.prototype, 'width', { get: d.get, set(v) { window.__resets++; d.set.call(this, v); }, configurable: true });
    });
    for (let i = 0; i < 5; i++) { await p.evaluate(() => dispatchEvent(new Event('resize'))); await p.waitForTimeout(60); }
    await p.waitForTimeout(500);
    const idle = await p.evaluate(() => window.__resets);
    check('resize events with no change in size leave the canvas alone', idle === 0, `${idle} resets`);
    // fold in steps, the way the phone reports it (an in-between size on the way, within a frame or two).
    // The page's frames are held meanwhile: on a busy machine the next step can take longer to arrive than
    // the kit's wait for the size to settle (3 frames), which a phone never does
    await p.evaluate(() => { const raf = window.requestAnimationFrame.bind(window), q = [];
      window.requestAnimationFrame = (f) => { q.push(f); return 0; };
      window.__release = () => { window.requestAnimationFrame = raf; for (const f of q.splice(0)) raf(f); }; });
    await p.setViewportSize({ width: 669, height: 678 }); await p.waitForTimeout(16);
    await p.setViewportSize({ width: 382, height: 678 });
    await until(() => p.evaluate(() => innerWidth === 382));
    await p.evaluate(() => window.__release()); await p.waitForTimeout(800);
    const folds = await p.evaluate(() => window.__resets);
    check('folding resizes the canvas once, not on every step', folds === 1, `${folds} resets`);
    const closed = await layout(p);
    const saved = !!(await until(() => savedGame(p, 'dots'), 2000));
    const pausedOutside = /Resume/.test(await menu(p));
    check('folding mid-game saves and pauses on the outer screen', saved && /^game 0\+269/.test(closed) && pausedOutside, `${closed}, saved ${saved}, paused ${pausedOutside}`);
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.setViewportSize(DUO_OPEN); await p.waitForTimeout(500);
    const m = await menu(p);
    check('unfolding brings the game back paused', /Resume/.test(m), m.slice(0, 80));
    check('no errors while folding', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }
  await b.close();
  done();
})();
