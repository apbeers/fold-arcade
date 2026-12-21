// Rivet Raid on two phones, for real WebRTC: two Duo pages pair through the kit's pairing
// screen (pasting codes instead of the camera), the host starts mission 1, both players run
// and shoot, and both pages must show the same game (lockstep hashes agree). Then one page
// goes away and the other returns to the title with a message.
//
//   node tools/tests/browser/rivet-twophones.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, press, until } = require('../lib/browser.cjs');

const TOP = { x: 0, y: 0, width: 669, height: 471 };

(async () => {
  const b = await launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const A = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, localPlay: true });
  const B = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, localPlay: true });
  const dbg = (P, src) => P.p.evaluate(async (src) => new Function('d', src)((await import('/games/rivet/game.js'))._debug), src);
  for (const P of [A, B]) { await P.p.goto(BASE + 'play.html?g=rivet'); await until(() => dbg(P, 'return !!d.ui')); }
  // each press seen by the game before the next (a fixed pause can be outlasted by a slow frame)
  const key = (P, k, n = 1) => press(P.p, k, n);

  // title → Two phones → Host / Join
  await key(A, 'ArrowDown'); await key(A, 'z');
  await A.p.screenshot({ path: path.join(OUT, 'rivet-twophones-menu.png'), clip: TOP });
  check('the title opens the Two phones screen', (await dbg(A, 'return d.ui.screen')) === 'net');
  await key(A, 'z');
  await key(B, 'ArrowDown'); await key(B, 'z'); await key(B, 'ArrowDown'); await key(B, 'z');
  await A.p.waitForSelector('#fa-net:not([hidden]) .fa-net-qr', { timeout: 8000 });
  const offer = await A.p.$eval('.fa-net-code', (t) => t.value);
  await B.p.fill('.fa-net-paste', offer); await B.p.dispatchEvent('.fa-net-paste', 'change');
  await B.p.waitForSelector('#fa-net:not([hidden]) .fa-net-qr', { timeout: 8000 });
  const answer = await B.p.$eval('.fa-net-code', (t) => t.value);
  await A.p.click('text=Scan their reply');
  await A.p.fill('.fa-net-paste', answer); await A.p.dispatchEvent('.fa-net-paste', 'change');
  let screens = [];
  for (let i = 0; i < 40; i++) {
    await A.p.waitForTimeout(250);
    screens = [await dbg(A, 'return d.ui.screen'), await dbg(B, 'return d.ui.screen')];
    if (screens[0] === 'lobby' && screens[1] === 'lobby') break;
  }
  check('the phones connect and wait in the lobby', screens.join() === 'lobby,lobby', screens.join());
  await B.p.screenshot({ path: path.join(OUT, 'rivet-twophones-lobby.png'), clip: TOP });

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
  await A.p.screenshot({ path: path.join(OUT, 'rivet-twophones-host.png'), clip: TOP });
  await B.p.screenshot({ path: path.join(OUT, 'rivet-twophones-guest.png'), clip: TOP });

  // the guest goes away: the host goes back to the title and says so
  await B.p.close();
  let left = '';
  for (let i = 0; i < 40 && left !== 'title'; i++) { await A.p.waitForTimeout(250); left = await dbg(A, 'return d.ui.screen'); }
  const toast = await A.p.evaluate(() => [...document.querySelectorAll('#fa-notices .fa-notice-text')].map((n) => n.textContent).join(' | '));   // the kit's notice pill
  check('when the other phone goes away, the host returns to the title with a message', left === 'title' && !!toast, `${left}: ${toast}`);
  await A.p.screenshot({ path: path.join(OUT, 'rivet-twophones-lost.png'), clip: TOP });
  check('no errors', !A.p.errors.length && !B.p.errors.length, [...A.p.errors, ...B.p.errors].join('; '));
  await b.close();
  done();
})();
