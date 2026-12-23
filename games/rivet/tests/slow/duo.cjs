// Rivet Raid on two phones for real: two Duo pages (each its own phone) against the platform server started
// here (lib/platform-server.mjs; needs uv). One invites and shows a code, the other types it, the host starts
// mission 1, both players run and shoot, and both pages must show the same game (lockstep hashes agree). Then
// one page goes away and the other returns to the title with a message.
//
//   node games/rivet/tests/slow/duo.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, press, until, joinByCode } = require('../../../../tools/tests/lib/browser.cjs');

const TOP = { x: 0, y: 0, width: 669, height: 471 };

(async () => {
  let srv;
  try {
    const { startServer } = await import('../../../../tools/tests/lib/platform-server.mjs');
    srv = await startServer({ env: { RATE_CODES: '500' } });
  } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }
  const b = await launch();
  const A = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869 });
  const B = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869 });
  const dbg = (P, src) => P.p.evaluate(async (src) => new Function('d', src)((await import('/games/rivet/game.js'))._debug), src);
  for (const P of [A, B]) { await P.p.goto(`${BASE}play.html?g=rivet&server=${encodeURIComponent(srv.url)}`); await until(() => dbg(P, 'return !!d.ui')); }
  // each press seen by the game before the next (a fixed pause can be outlasted by a slow frame)
  const key = (P, k, n = 1) => press(P.p, k, n);

  // title → Play a friend → Invite / Join a friend
  await key(A, 'ArrowDown'); await key(A, 'z');
  await A.p.screenshot({ path: path.join(OUT, 'rivet-duo-menu.png'), clip: TOP });
  const menu = (P) => P.p.evaluate(() => { const f = document.getElementById('fa-frame'); return f && !f.hidden ? f.innerText.replace(/\s+/g, ' ') : ''; });
  check('the title opens Play together', /Invite a friend.*Join a friend/.test(await menu(A)), await menu(A));
  await key(A, 'z');
  await A.p.waitForSelector('.fa-frame .fa-frame-words4', { timeout: 15000 });
  const code = (await A.p.$eval('.fa-frame .fa-frame-words4', (t) => t.innerText)).trim().split(/[\s-]+/).join('-');
  check('the host shows a code of four words', code.split('-').length === 4, code);
  await A.p.screenshot({ path: path.join(OUT, 'rivet-duo-waiting.png'), clip: TOP });
  await key(B, 'ArrowDown'); await key(B, 'z');
  await joinByCode(B.p, code);
  await until(async () => /Start mission/.test(await menu(A)) && /Waiting for/.test(await menu(B)), 15000);
  check('the phones connect and wait in the lobby', /Start mission/.test(await menu(A)) && /Waiting for/.test(await menu(B)), `${await menu(A)} // ${await menu(B)}`);
  await A.p.screenshot({ path: path.join(OUT, 'rivet-duo-lobby-host.png'), clip: TOP });
  await B.p.screenshot({ path: path.join(OUT, 'rivet-duo-lobby.png'), clip: TOP });

  // the host starts; both run right and shoot
  await key(A, 'z');
  await until(async () => (await dbg(A, 'return d.ui.screen + d.S.phase')) === 'gameplay' && (await dbg(B, 'return d.ui.screen + d.S.phase')) === 'gameplay', 8000);
  const playing = [await dbg(A, 'return d.ui.screen + d.S.phase'), await dbg(B, 'return d.ui.screen + d.S.phase')];
  check('the host starts mission 1 on both phones', playing.join() === 'gameplay,gameplay', playing.join());
  await dbg(A, 'for (const h of d.sim.heroes()) h.inv = 99;');   // nobody dies in this short test…
  await dbg(B, 'for (const h of d.sim.heroes()) h.inv = 99;');   // …the same on both phones
  for (const P of [A, B]) { await P.p.keyboard.down('ArrowRight'); await P.p.keyboard.down('x'); }
  for (let i = 0; i < 10; i++) { await key(A, 'z'); await key(B, i % 3 ? 'z' : 'c'); }
  for (const P of [A, B]) { await P.p.keyboard.up('ArrowRight'); await P.p.keyboard.up('x'); }
  // compare at the same frame: play on until both have 200 frames and four hashes in common
  const hist = (P) => dbg(P, 'const ls = d.ui.net.ls; return [ls.frame, [...ls.hashes.entries()], ls.desync, d.S.cam.x]');
  let ha, hb, mb, common;
  await until(async () => {
    [ha, hb] = [await hist(A), await hist(B)];
    mb = new Map(hb[1]);
    common = ha[1].filter(([f]) => mb.has(f));
    return ha[0] > 200 && common.length >= 4 && ha[3] > 50;   // (and the camera has caught up)
  }, 15000, 250);
  const agree = common.length > 0 && common.every(([f, h]) => mb.get(f) === h);
  check('both phones play the same game (state hashes agree, no desync)', ha[0] > 200 && common.length >= 4 && agree && ha[2] == null && hb[2] == null, `frames ${ha[0]} / ${hb[0]}, ${common.length} hashes compared, agree ${agree}`);
  check('the heroes moved on', ha[3] > 50, `camera ${Math.round(ha[3])}`);
  await A.p.screenshot({ path: path.join(OUT, 'rivet-duo-host.png'), clip: TOP });
  await B.p.screenshot({ path: path.join(OUT, 'rivet-duo-guest.png'), clip: TOP });

  // the guest goes away: the host goes back to the title and says so
  await B.p.close();
  let left = '';
  for (let i = 0; i < 80 && left !== 'title'; i++) { await A.p.waitForTimeout(250); left = await dbg(A, 'return d.ui.screen'); }
  const said = await menu(A);
  check('when the other phone goes away, the host goes back and is told who left', left === 'title' && /left\./.test(said), `${left}: ${said}`);
  await A.p.screenshot({ path: path.join(OUT, 'rivet-duo-lost.png'), clip: TOP });
  check('no errors', !A.p.errors.length && !B.p.errors.length, [...A.p.errors, ...B.p.errors].join('; '));
  await b.close();
  await srv.stop();
  done();
})();
