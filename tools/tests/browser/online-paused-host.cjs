// Hosting online with the pause menu up (where the Share QR code lives): the host's game goes on under it, so
// a friend who joins then is let in, instead of waiting until they give up. Two Kart Rally pages, each its own
// phone, against the platform server started here (lib/platform-server.mjs; needs uv).
//
//   node tools/tests/browser/online-paused-host.cjs    (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, check, done, press, until } = require('../lib/browser.cjs');

(async () => {
  let srv;
  try {
    const { startServer } = await import('../lib/platform-server.mjs');
    srv = await startServer({ env: { RATE_CODES: '500' } });
  } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }
  const b = await launch();
  try {
    const dbg = (P, src) => P.p.evaluate(async (src) => new Function('d', src)((await import('/games/karts/race.js'))._debug), src);
    const st = (P) => dbg(P, 'return { state: d.state.state, host: !!d.state.on?.host, code: d.state.on?.code || null, slots: Object.keys(d.state.on?.slots || {}).length }');
    const open = async () => {
      const P = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869 });
      await P.p.goto(`${BASE}play.html?g=karts&server=${encodeURIComponent(srv.url)}`);
      await until(() => dbg(P, 'return !!d.state'), 15000);
      return P;
    };
    const A = await open(), B = await open();
    await press(A.p, 'ArrowDown'); await press(A.p, 'z'); await press(A.p, 'z');
    await until(async () => (await st(A)).code && (await st(A)).host, 15000);
    const code = (await st(A)).code;
    check('Ann hosts an online race', !!code, code);
    const paused = () => A.p.evaluate(() => !![...document.querySelectorAll('.fa-frame button')].some((e) => /Resume/.test(e.textContent) && e.offsetParent));
    const m = await A.p.locator('.pad-menu').boundingBox();              // the ☰ button on the pad
    await A.p.mouse.click(m.x + m.width / 2, m.y + m.height / 2);
    check('Ann has the pause menu up', await until(paused, 5000));

    await press(B.p, 'ArrowDown'); await press(B.p, 'z'); await press(B.p, 'ArrowDown'); await press(B.p, 'z');
    await B.p.waitForSelector('#fa-net:not([hidden]) .fa-net-paste', { timeout: 8000 });
    await B.p.fill('.fa-net-paste', code);
    await B.p.press('.fa-net-paste', 'Enter');
    const inLobby = await until(async () => (await st(B)).state === 'olobby' && (await st(B)).slots === 2, 20000);
    check('Bob is let in while Ann’s menu is still up', inLobby && (await paused()), JSON.stringify([await st(A), await st(B)]));
  } catch (e) {
    check('no errors', false, e.stack);
  } finally {
    await b.close();
    await srv.stop();
  }
  done();
  process.exit();
})();
