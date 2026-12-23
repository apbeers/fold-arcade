// Scan a friend's invite to a Kart Rally race on a phone that has never opened the arcade: in the friend's lobby with no
// taps (lib/scan.cjs), and both race. Real pages against the platform server started here (needs uv).
//
//   node games/karts3d/tests/scan-join.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, launch, page, check, done, until } = require('../../../tools/tests/lib/browser.cjs');
const { scanner, PHONE } = require('../../../tools/tests/lib/scan.cjs');

(async () => {
  let srv;
  try {
    const { startServer } = await import('../../../tools/tests/lib/platform-server.mjs');
    srv = await startServer({ env: { RATE_CODES: '500' } });
  } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }
  const server = encodeURIComponent(srv.url);
  const b = await launch({ gl: true });
  const shot = (P, what) => P.p.screenshot({ path: path.join(OUT, `scan-${what}.png`) });
  const { freshPhone, see, taps, watch } = scanner({ b, base: BASE, server, shot, o: { draws: 'asked' } });

  try {
    const K = await page(b, PHONE, { draws: 'asked' });
    await K.p.goto(`${BASE}play.html?g=karts3d&server=${server}`);
    await K.p.waitForFunction(() => document.querySelector('.fa-frame button'), null, { timeout: 20000 });
    await K.p.locator('.fa-frame button', { hasText: 'Race friends' }).click();
    await K.p.locator('.fa-frame button', { hasText: 'Invite a friend' }).click();
    const race = await until(() => K.p.evaluate(() => document.querySelector('.fa-frame-words4')?.textContent), 15000);
    const E = await freshPhone();
    await see(E, race);
    const lobby = await watch(E, () => E.p.evaluate(() => /Waiting for .* to start/.test([...document.querySelectorAll('.fa-frame')].map((e) => e.innerText).join(' '))).catch(() => false), 60000);
    check('Kart Rally: scanned, and in the friend’s lobby with no taps', lobby.ok && (await taps(E)) === 0, JSON.stringify({ race, way: lobby.seen, url: E.p.url(), text: await E.p.evaluate(() => document.body.innerText.slice(0, 200)) }));
    await shot(E, 'karts');
    check('…the friend can start', await until(() => K.p.evaluate(() => /Start race/.test([...document.querySelectorAll('.fa-frame')].map((e) => e.innerText).join(' '))), 8000));
    await K.p.locator('.fa-frame button', { hasText: 'Start race' }).click();
    check('…and both race', await until(async () => (await Promise.all([K, E].map((P) => P.p.evaluate(() => ![...document.querySelectorAll('.fa-frame')].some((e) => e.getClientRects().length))))).every(Boolean), 10000));
    await shot(E, 'karts-race');
    check('no errors', ![...E.p.errors, ...K.p.errors].filter((e) => !/status of 40/.test(e)).length, [...E.p.errors, ...K.p.errors].join('; '));
  } catch (e) { check('no surprises', false, e.stack); }
  await b.close();
  await srv.stop();
  done();
})();
