// Two phones, for real WebRTC: two Duo pages in one browser pair through the kit's
// pairing screen (by pasting codes, as a computer would instead of the camera), then play
// a Knockabout match in lockstep. Both must show the same match, frame for frame.
//
//   node tools/tests/browser/twophones.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done } = require('../lib/browser.cjs');

const TOP = { x: 0, y: 0, width: 669, height: 471 };

(async () => {
  // Real local addresses instead of mDNS names, so the two pages can find each other here.
  const b = await launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const A = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869 });
  const B = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869 });
  for (const P of [A, B]) { await P.p.goto(BASE + 'play.html?g=knockabout'); await P.p.waitForTimeout(800); }
  const dbg = (P, src) => P.p.evaluate(async (src) => new Function('d', src)((await import('/games/knockabout/game.js'))._debug), src);
  const key = async (P, k, n = 1) => { for (let i = 0; i < n; i++) { await P.p.keyboard.press(k); await P.p.waitForTimeout(70); } };

  // title → menu → Two phones → Host / Join
  await key(A, 'z'); await key(A, 'ArrowDown', 2); await key(A, 'z'); await key(A, 'z');
  await key(B, 'z'); await key(B, 'ArrowDown', 2); await key(B, 'z'); await key(B, 'ArrowDown'); await key(B, 'z');
  await A.p.waitForSelector('#fa-net:not([hidden]) .fa-net-qr', { timeout: 8000 });
  const offer = await A.p.$eval('.fa-net-code', (t) => t.value);
  await A.p.screenshot({ path: path.join(OUT, 'twophones-host-qr.png'), clip: TOP });
  check('the host shows a QR code and a code', /^FA1O/.test(offer) && offer.length < 900, `${offer.length} characters`);

  await B.p.fill('.fa-net-paste', offer); await B.p.dispatchEvent('.fa-net-paste', 'change');
  await B.p.waitForSelector('#fa-net:not([hidden]) .fa-net-qr', { timeout: 8000 });
  const answer = await B.p.$eval('.fa-net-code', (t) => t.value);
  check('the joining phone answers with its own code', /^FA1A/.test(answer), `${answer.length} characters`);

  await A.p.click('text=Scan their reply');
  await A.p.fill('.fa-net-paste', answer); await A.p.dispatchEvent('.fa-net-paste', 'change');
  let screens = [];
  for (let i = 0; i < 40; i++) {
    await A.p.waitForTimeout(250);
    screens = [await dbg(A, 'return d.s.screen'), await dbg(B, 'return d.s.screen')];
    if (screens[0] === 'netsetup' && screens[1] === 'netsetup') break;
  }
  check('the phones connect and both show the match setup', screens.join() === 'netsetup,netsetup', screens.join());
  await A.p.screenshot({ path: path.join(OUT, 'twophones-setup.png'), clip: TOP });

  // guest picks Fern and says ready; host starts
  await key(B, 'ArrowRight', 3); await key(B, 'ArrowDown'); await key(B, 'z');
  await A.p.waitForTimeout(500);
  const seen = await dbg(A, 'return [d.s.net.otherFighter, d.s.net.otherReady]');
  check('the host sees the other phone’s fighter and Ready', seen[0] === 3 && seen[1] === true, JSON.stringify(seen));
  await key(A, 'ArrowDown', 4); await key(A, 'z');
  await A.p.waitForTimeout(600);
  const inMatch = [await dbg(A, 'return d.s.screen'), await dbg(B, 'return d.s.screen')];
  check('Fight! starts the match on both phones', inMatch.join() === 'match,match', inMatch.join());

  // both players do things for a few seconds
  await A.p.keyboard.down('ArrowRight'); await B.p.keyboard.down('ArrowLeft');
  for (let i = 0; i < 12; i++) { await key(A, i % 3 ? 'z' : 'x'); await key(B, i % 2 ? 'z' : 'c'); }
  await A.p.keyboard.up('ArrowRight'); await B.p.keyboard.up('ArrowLeft');
  await A.p.waitForTimeout(1500);
  // compare at the same frame: each page records its hash history
  const hist = (P) => dbg(P, 'const ls = d.s.net.ls; return [d.s.match.frame, [...ls.hashes.entries()], ls.desync]');
  const [ha, hb] = [await hist(A), await hist(B)];
  const mb = new Map(hb[1]);
  const common = ha[1].filter(([f]) => mb.has(f));
  const agree = common.length > 0 && common.every(([f, h]) => mb.get(f) === h);
  check('both phones play the same match (state hashes agree, no desync)', ha[0] > 200 && common.length >= 4 && agree && ha[2] == null && hb[2] == null, `frames ${ha[0]} / ${hb[0]}, ${common.length} hashes compared, agree ${agree}`);
  let dmg = await dbg(A, 'return d.s.match.fighters.map((f) => Math.round(f.dmg))');
  // whether those first swings land depends on spacing: keep closing in and swinging for a while
  // (by time, not a count of tries: on a busy machine each try moves them less; far apart, they walk longer first)
  for (const end = Date.now() + 25000; Date.now() < end && !dmg.some((v) => v > 0);) {
    const [ax, bx] = await dbg(A, 'return d.s.match.fighters.map((f) => f.x)');
    await A.p.keyboard.down(ax < bx ? 'ArrowRight' : 'ArrowLeft'); await B.p.keyboard.down(ax < bx ? 'ArrowLeft' : 'ArrowRight');
    if (Math.abs(ax - bx) > 30) await A.p.waitForTimeout(250);
    await key(A, 'z'); await key(B, 'z');
    await A.p.keyboard.up('ArrowRight'); await A.p.keyboard.up('ArrowLeft'); await B.p.keyboard.up('ArrowLeft'); await B.p.keyboard.up('ArrowRight');
    await A.p.waitForTimeout(150);
    dmg = await dbg(A, 'return d.s.match.fighters.map((f) => Math.round(f.dmg))');
  }
  await A.p.screenshot({ path: path.join(OUT, 'twophones-match-host.png'), clip: TOP });
  await B.p.screenshot({ path: path.join(OUT, 'twophones-match-guest.png'), clip: TOP });
  const where = await dbg(A, 'return [d.s.screen, d.s.match.frame, ...d.s.match.fighters.map((f) => Math.round(f.x) + "," + Math.round(f.y) + " stocks " + f.stocks)]');
  check('the fighters actually fought', dmg.some((d) => d > 0), `damage ${dmg.join(' / ')}; ${JSON.stringify(where)}`);

  // one phone leaves: the other notices
  await B.p.close();
  let left = '';
  for (let i = 0; i < 40 && left !== 'menu'; i++) { await A.p.waitForTimeout(250); left = await dbg(A, 'return d.s.screen'); }
  check('when the other phone goes away, the host goes back to the menu', left === 'menu', left);
  check('no errors', !A.p.errors.length && !B.p.errors.length, [...A.p.errors, ...B.p.errors].join('; '));
  await b.close();
  done();
})();
