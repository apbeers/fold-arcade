// Hosting online with the pause menu up (where Invite lives): the host's game goes on under it, so
// a friend who joins then is let in, instead of waiting until they give up. Two Kart Rally pages, each its own
// phone, against the platform server started here (lib/platform-server.mjs; needs uv).
//
//   node kit/tests/online-paused-host.cjs    (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, check, done, press, until, joinByCode } = require('../../../tools/tests/lib/browser.cjs');

(async () => {
  let srv;
  try {
    const { startServer } = await import('../../../tools/tests/lib/platform-server.mjs');
    srv = await startServer({ env: { RATE_CODES: '500' } });
  } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }
  const b = await launch({ gl: true });
  try {
    const dbg = (P, src) => P.p.evaluate(async (src) => new Function('d', src)((await import('/games/karts3d/race.js'))._debug), src);
    const st = (P) => dbg(P, 'return { state: d.state.state, host: d.together.host, code: d.together.room?.code?.code || null, here: (d.together.on ? d.together.players().length : 0) }');
    const open = async () => {
      const P = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, draws: 'asked' });
      await P.p.goto(`${BASE}play.html?g=karts3d&server=${encodeURIComponent(srv.url)}`);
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

    await press(B.p, 'ArrowDown'); await press(B.p, 'z');
    await joinByCode(B.p, code);
    const inLobby = await until(async () => (await st(B)).state === 'olobby' && (await st(B)).here === 2, 20000);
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
