// Screen layout on every kind of phone. The kit only plays on an open iPhone Duo held
// upright: game on the top half, controller on the bottom, split exactly mid-screen.
// Everything else gets a notice. Also checks that folding mid-game saves and pauses.
//
//   node tools/tests/browser/layout.cjs      (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, menu, check, done } = require('../lib/browser.cjs');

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
  ['Duo closed', { width: 382, height: 678 }, { duo: true, standalone: true, inner: 586 }, /Unfold to play/],
  ['Duo open, sideways', { width: 951, height: 669 }, { duo: true }, /Turn the phone upright/],
  ['iPhone 16', { width: 393, height: 659 }, {}, /Made for iPhone Duo/],
  ['Computer', { width: 1280, height: 800 }, { desktop: true }, /^game \d+\+\d+ \| pad hidden/],
];

(async () => {
  const b = await launch();
  for (const [name, vp, o, want] of CASES) {
    const { ctx, p } = await page(b, vp, o);
    await p.goto(BASE + 'play.html?g=snake'); await p.waitForTimeout(400);
    const got = await layout(p);
    check(`play screen: ${name}`, want.test(got) && !p.errors.length, got + (p.errors.length ? ' | errors: ' + p.errors.join('; ') : ''));
    if (name === 'Duo open, installed app') await p.screenshot({ path: path.join(OUT, 'layout-duo.png') });
    await p.goto(BASE); await p.waitForTimeout(300);
    const notice = await p.evaluate(() => { const n = document.getElementById('notice'); return n.hidden ? '' : n.textContent; });
    check(`arcade notice: ${name}`, name.startsWith('Duo open') || name === 'Computer' ? true : notice.length > 0, notice || '(none)');
    await ctx.close();
  }

  // The build line on the arcade screen shows the split at mid-screen.
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869 });
    await p.goto(BASE); await p.waitForTimeout(300);
    const line = await p.evaluate(() => document.body.innerText.match(/kit \d+.*split \d+[^\n]*/)?.[0] || '');
    check('arcade build line shows the split at 476', /split 476/.test(line), line);
    await ctx.close();
  }

  // Fold mid-game: the game saves; unfolding brings it back on the pause menu.
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    await p.goto(BASE + 'play.html?g=snake'); await p.waitForTimeout(300);
    await p.keyboard.press('z'); await p.waitForTimeout(800);
    await p.setViewportSize({ width: 382, height: 678 }); await p.waitForTimeout(500);
    const closed = await layout(p);
    const saved = !!(await p.evaluate(() => localStorage.getItem('fold-arcade.snake.save')));
    check('folding mid-game saves and shows "Unfold to play"', saved && /Unfold/.test(closed), `${closed}, saved ${saved}`);
    await p.setViewportSize(DUO_OPEN); await p.waitForTimeout(500);
    const m = await menu(p);
    check('unfolding brings the game back paused', /Resume/.test(m), m.slice(0, 80));
    check('no errors while folding', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }
  await b.close();
  done();
})();
