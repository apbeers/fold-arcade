// Two phones, for real WebRTC: two Duo pages in one browser pair through the kit's
// pairing screen (by pasting codes, as a computer would instead of the camera), then play
// a Knockabout match in lockstep. Both must show the same match, frame for frame.
//
//   node tools/tests/browser/twophones.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, press, until } = require('../lib/browser.cjs');

const TOP = { x: 0, y: 0, width: 669, height: 471 };

(async () => {
  // Real local addresses instead of mDNS names, so the two pages can find each other here.
  const b = await launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const A = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, localPlay: true });
  const B = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, localPlay: true });
  const dbg = (P, src) => P.p.evaluate(async (src) => new Function('d', src)((await import('/games/knockabout/game.js'))._debug), src);
  for (const P of [A, B]) { await P.p.goto(BASE + 'play.html?g=knockabout'); await until(() => dbg(P, 'return !!d.s'), 30000); }
  // Every wait below ends the moment its condition holds; the limits are only how long a machine busy with other
  // tests may take (two real WebRTC pages, software drawing). A limit that is too short is a flaky test, not a check.
  // each press seen by the game before the next (a fixed pause can be outlasted by a slow frame)
  const key = (P, k, n = 1) => press(P.p, k, n);

  // title → menu → Two phones → Host / Join
  await key(A, 'z'); await key(A, 'ArrowDown', 2); await key(A, 'z'); await key(A, 'z');
  await key(B, 'z'); await key(B, 'ArrowDown', 2); await key(B, 'z'); await key(B, 'ArrowDown'); await key(B, 'z');
  await A.p.waitForSelector('#fa-net:not([hidden]) .fa-net-qr', { timeout: 30000 });
  const offer = await A.p.$eval('.fa-net-code', (t) => t.value);
  await A.p.screenshot({ path: path.join(OUT, 'twophones-host-qr.png'), clip: TOP });
  check('the host shows a QR code and a code', /^FA1O/.test(offer) && offer.length < 900, `${offer.length} characters`);

  await B.p.fill('.fa-net-paste', offer); await B.p.dispatchEvent('.fa-net-paste', 'change');
  await B.p.waitForSelector('#fa-net:not([hidden]) .fa-net-qr', { timeout: 30000 });
  const answer = await B.p.$eval('.fa-net-code', (t) => t.value);
  check('the joining phone answers with its own code', /^FA1A/.test(answer), `${answer.length} characters`);

  await A.p.click('text=Scan their reply');
  await A.p.fill('.fa-net-paste', answer); await A.p.dispatchEvent('.fa-net-paste', 'change');
  let screens = [];
  for (let i = 0; i < 160; i++) {
    await A.p.waitForTimeout(250);
    screens = [await dbg(A, 'return d.s.screen'), await dbg(B, 'return d.s.screen')];
    if (screens[0] === 'netsetup' && screens[1] === 'netsetup') break;
  }
  check('the phones connect and both show the match setup', screens.join() === 'netsetup,netsetup', screens.join());
  await A.p.screenshot({ path: path.join(OUT, 'twophones-setup.png'), clip: TOP });

  // guest picks Fern and says ready; host starts
  await key(B, 'ArrowRight', 3); await key(B, 'ArrowDown'); await key(B, 'z');
  await until(() => dbg(A, 'return d.s.net.otherFighter === 3 && d.s.net.otherReady === true'), 30000);
  const seen = await dbg(A, 'return [d.s.net.otherFighter, d.s.net.otherReady]');
  check('the host sees the other phone’s fighter and Ready', seen[0] === 3 && seen[1] === true, JSON.stringify(seen));
  await key(A, 'ArrowDown', 4); await key(A, 'z');
  await until(async () => (await dbg(A, 'return d.s.screen')) === 'match' && (await dbg(B, 'return d.s.screen')) === 'match', 30000);
  const inMatch = [await dbg(A, 'return d.s.screen'), await dbg(B, 'return d.s.screen')];
  check('Fight! starts the match on both phones', inMatch.join() === 'match,match', inMatch.join());

  // both players do things for a few seconds
  await A.p.keyboard.down('ArrowRight'); await B.p.keyboard.down('ArrowLeft');
  for (let i = 0; i < 12; i++) { await key(A, i % 3 ? 'z' : 'x'); await key(B, i % 2 ? 'z' : 'c'); }
  await A.p.keyboard.up('ArrowRight'); await B.p.keyboard.up('ArrowLeft');
  // compare at the same frame: each page records its hash history (play on until both have
  // 200 frames and four hashes in common: on a busy machine that takes longer)
  const hist = (P) => dbg(P, 'const ls = d.s.net.ls; return [d.s.match.frame, [...ls.hashes.entries()], ls.desync]');
  let ha, hb, mb, common;
  await until(async () => {
    [ha, hb] = [await hist(A), await hist(B)];
    mb = new Map(hb[1]);
    common = ha[1].filter(([f]) => mb.has(f));
    return ha[0] > 200 && common.length >= 4;
  }, 60000, 250);
  const agree = common.length > 0 && common.every(([f, h]) => mb.get(f) === h);
  check('both phones play the same match (state hashes agree, no desync)', ha[0] > 200 && common.length >= 4 && agree && ha[2] == null && hb[2] == null, `frames ${ha[0]} / ${hb[0]}, ${common.length} hashes compared, agree ${agree}`);
  let dmg = await dbg(A, 'return d.s.match.fighters.map((f) => Math.round(f.dmg))');
  // whether those first swings land depends on spacing: keep closing in and swinging for a while.
  // Both down on the main floor (off a thin platform: down drops through), walk together watching
  // the gap (by position, not for a fixed time: on a busy machine a fixed hold carries them past
  // each other), turn to face, then both swing.
  const xs = () => dbg(A, 'return d.s.match.fighters.map((f) => f.x)');
  // (a round takes seconds on a busy machine: stop after the first hit, or after two minutes)
  let rounds = 0;
  for (const end = Date.now() + 120000; Date.now() < end && !dmg.some((v) => v > 0); rounds++) {
    const plats = await dbg(A, 'return d.s.match.fighters.map((f) => f.plat >= 0)');
    if (plats[0]) await key(A, 'ArrowDown');
    if (plats[1]) await key(B, 'ArrowDown');
    if (plats.some(Boolean)) await until(() => dbg(A, 'return d.s.match.fighters.every((f) => f.ground && f.plat < 0)'), 2000);
    let [ax, bx] = await xs();
    const right = ax < bx;
    if (Math.abs(ax - bx) > 24) {
      const ka = right ? 'ArrowRight' : 'ArrowLeft', kb = right ? 'ArrowLeft' : 'ArrowRight';
      await A.p.keyboard.down(ka); await B.p.keyboard.down(kb);
      for (const t = Date.now() + 3000; Date.now() < t && Math.abs(ax - bx) > 24 && (ax < bx) === right;) [ax, bx] = await xs();
      await A.p.keyboard.up(ka); await B.p.keyboard.up(kb);
    }
    [ax, bx] = await xs();
    // on top of each other (a slow poll let them walk into or past each other): a jab reaches over a
    // gap, not into the other fighter, so step apart first
    if (Math.abs(ax - bx) < 8) {
      const ka = ax < bx ? 'ArrowLeft' : 'ArrowRight', kb = ax < bx ? 'ArrowRight' : 'ArrowLeft';
      await A.p.keyboard.down(ka); await B.p.keyboard.down(kb);
      for (const t = Date.now() + 2000; Date.now() < t && Math.abs(ax - bx) < 10;) [ax, bx] = await xs();
      await A.p.keyboard.up(ka); await B.p.keyboard.up(kb);
      [ax, bx] = await xs();
    }
    await key(A, ax < bx ? 'ArrowRight' : 'ArrowLeft'); await key(B, ax < bx ? 'ArrowLeft' : 'ArrowRight');
    await key(A, 'z'); await key(B, 'z');
    await A.p.waitForTimeout(150);
    dmg = await dbg(A, 'return d.s.match.fighters.map((f) => Math.round(f.dmg))');
  }
  await A.p.screenshot({ path: path.join(OUT, 'twophones-match-host.png'), clip: TOP });
  await B.p.screenshot({ path: path.join(OUT, 'twophones-match-guest.png'), clip: TOP });
  const where = await dbg(A, 'return [d.s.screen, d.s.match.frame, ...d.s.match.fighters.map((f) => Math.round(f.x) + "," + Math.round(f.y) + " stocks " + f.stocks)]');
  check('the fighters actually fought', dmg.some((d) => d > 0), `damage ${dmg.join(' / ')}; ${JSON.stringify(where)}; ${rounds} rounds`);

  // one phone leaves: the other notices
  await B.p.close();
  let left = '';
  for (let i = 0; i < 160 && left !== 'menu'; i++) { await A.p.waitForTimeout(250); left = await dbg(A, 'return d.s.screen'); }
  check('when the other phone goes away, the host goes back to the menu', left === 'menu', left);
  check('no errors', !A.p.errors.length && !B.p.errors.length, [...A.p.errors, ...B.p.errors].join('; '));
  await b.close();
  done();
})().catch((e) => { check('no errors', false, String(e.stack || e).slice(0, 600)); done(); process.exit(); });
