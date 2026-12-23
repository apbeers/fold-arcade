// Scan a friend's invite and be in the game: no questions. Real pages against the platform server started here (needs
// uv). Each phone that scans has never opened the arcade before; its camera is a stand-in stream showing the code's
// QR, read by the arcade's own scanner (lib/scan.cjs). From the moment the camera sees the code nothing is tapped. Also a
// code that isn't active any more. Screenshots: out/scan-*.png. (Into a Cragmoor world: games/cragmoor/tests/scan-join.cjs)
//
//   node kit/tests/scan-join.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, launch, page, check, done, until } = require('./lib/arcade.cjs');
const { scanner, title, api, PHONE } = require('../../tools/tests/lib/scan.cjs');

(async () => {
  let srv;
  try {
    const { startServer } = await import('../../tools/tests/lib/platform-server.mjs');
    srv = await startServer({ env: { RATE_CODES: '500' } });
  } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }
  const server = encodeURIComponent(srv.url);
  const b = await launch();
  const shot = (P, what) => P.p.screenshot({ path: path.join(OUT, `scan-${what}.png`) });
  const { freshPhone, see, taps, watch } = scanner({ b, base: BASE, server, shot });

  try {
    // ---------------------------------------------------------------- the friend, in a lobby
    const K = await page(b, PHONE, {});
    await K.p.goto(`${BASE}play.html?g=meet&server=${server}`);
    await K.p.waitForFunction(() => document.querySelector('.fa-frame button'), null, { timeout: 20000 });
    await K.p.locator('.fa-frame button', { hasText: 'Race friends' }).click();
    await K.p.locator('.fa-frame button', { hasText: 'Invite a friend' }).click();
    const code = await until(() => K.p.evaluate(() => document.querySelector('.fa-frame-words4')?.textContent), 15000);

    // ---------------------------------------------------------------- scanned while the game is still to be downloaded
    const E = await freshPhone(400);
    await shot(E, 'scanner');
    await see(E, code);
    const lobby = await watch(E, () => E.p.evaluate(() => /Waiting for .* to start/.test([...document.querySelectorAll('.fa-frame')].map((e) => e.innerText).join(' '))).catch(() => false), 60000);
    check('scanned on a brand-new phone, and in the friend’s lobby with no taps', lobby.ok && (await taps(E)) === 0, JSON.stringify({ code, way: lobby.seen, url: E.p.url() }));
    check('…its download was shown on the way', lobby.seen.some((t) => /Joining .*… Getting Meet first/.test(t)), JSON.stringify(lobby.seen));
    check('…the screens on the way ask nothing', lobby.seen.every((t) => !/\b(Cancel|Yes|No|OK|Try again|Join)\b(?!ing)/.test(t.replace(/^✕/, '')) || /^✕? ?Scan a code/.test(t)), JSON.stringify(lobby.seen));
    const friends = (await api(E, 'GET', '/api/me/friends')).friends;
    check('…and they’re friends now', friends.length === 1, friends.map((f) => f.name).join());
    await shot(E, 'lobby');
    check('…the friend can start', await until(() => K.p.evaluate(() => /Start race/.test([...document.querySelectorAll('.fa-frame')].map((e) => e.innerText).join(' '))), 8000));
    await K.p.locator('.fa-frame button', { hasText: 'Start race' }).click();
    check('…and both play', await until(async () => (await Promise.all([K, E].map((P) => P.p.evaluate(() => ![...document.querySelectorAll('.fa-frame')].some((e) => e.getClientRects().length))))).every(Boolean), 10000));
    check('no errors', ![...E.p.errors, ...K.p.errors].filter((e) => !/status of 40/.test(e)).length, [...E.p.errors, ...K.p.errors].join('; '));

    // ---------------------------------------------------------------- a code that was replaced: said plainly, with a way back
    const D = await freshPhone();
    await see(D, 'otter-maple-ruby-cedar');
    const dead = await until(async () => { const t = await title(D); return /isn’t active any more/.test(t) ? t : null; }, 30000);
    check('a code that isn’t active: says so, and Try again', !!dead && /Try again/.test(dead), dead);
    await D.p.click('.fa-share button:has-text("Try again")');
    check('…which is the scanner again', await until(async () => /^✕? ?Scan a code/.test(await title(D)), 15000));
  } catch (e) { check('no surprises', false, e.stack); }
  await b.close();
  await srv.stop();
  done();
})();
