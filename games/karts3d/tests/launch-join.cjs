// A friend's Join (the home screen's friends strip) opens a game on its lobby, whatever the phone was playing: Kart
// Rally with your own race saved on the phone (which is still there afterwards), both ways in (Join, a scanned
// invite). Real pages against the platform server started here (needs uv).
//
//   node games/karts3d/tests/launch-join.cjs

const { BASE, launch, page, check, done, until, gameReady, savedGame, OUT } = require('../../../tools/tests/lib/browser.cjs');

(async () => {
  const { startServer } = await import('../../../tools/tests/lib/platform-server.mjs');
  const srv = await startServer();
  const server = encodeURIComponent(srv.url);
  const b = await launch({ gl: true });
  const PHONE = { width: 390, height: 844 };
  const text = (P) => P.p.evaluate(() => [...document.querySelectorAll('.fa-frame')].filter((e) => e.getClientRects().length).map((e) => e.innerText).join(' ').replace(/\s+/g, ' ')).catch(() => '');
  const press = (P, label) => P.p.locator('.fa-frame button:visible', { hasText: new RegExp(`^${label}`) }).first().click({ timeout: 8000 });
  const open = (P, q) => P.p.goto(`${BASE}play.html?${q}&server=${server}`);
  try {
    for (const [g, play, invite] of [['karts3d', null, 'Race friends']]) {
      const host = await page(b, PHONE, { draws: 'asked' }), guest = await page(b, PHONE, { draws: 'asked' });
      await open(host, `g=${g}`); await gameReady(host.p);
      await press(host, invite); await press(host, 'Invite a friend');
      const code = await until(() => host.p.evaluate(() => document.querySelector('.fa-frame-words4')?.textContent), 15000);
      check(`${g}: the friend's lobby has a code`, !!code);

      // the guest's own game, in progress
      await open(guest, `g=${g}&autosave=1`); await gameReady(guest.p);
      if (play) await press(guest, play); else { await guest.p.keyboard.press('z'); await guest.p.waitForTimeout(300); if (await text(guest)) await guest.p.locator('.fa-frame button:visible').first().click(); }
      const mine = await until(() => savedGame(guest.p, g), 10000);
      check(`${g}: a game of your own is in progress`, !!mine);

      const world = await guest.p.evaluate(async (code) => (await (await import('./kit/vault-cloud.js')).cloud.joinInvite(code)).id, code);
      for (const by of ['', '&by=code']) {
        await open(guest, `g=${g}&world=${world}${by}`);
        const what = by ? 'a scanned invite' : 'a friend’s Join';
        const there = await until(async () => { const t = await text(guest); return /Waiting for .* to start/.test(t) ? t : null; }, 20000);
        check(`${g}: ${what} opens on the lobby, not your own game`, !!there, there || await text(guest));
        check(`${g}: …and the friend sees you there`, !!(await until(async () => /Start/.test(await text(host)), 8000)), await text(host));
        await guest.p.screenshot({ path: `${OUT}/launch-join-${g}.png` });
        if (!by) check(`${g}: …your own game is still kept`, (await savedGame(guest.p, g)) !== null);
        await guest.p.keyboard.press('x'); await until(async () => /Leave this/.test(await text(guest)), 4000);
        await press(guest, 'Leave');
        if (!by) check(`${g}: …and leaving gives it back`, !!(await until(async () => !/Waiting for/.test(await text(guest)), 8000)) && !!(await savedGame(guest.p, g)), await text(guest));
      }
      check(`${g}: no errors`, ![...host.p.errors, ...guest.p.errors].filter((e) => !/status of 40/.test(e)).length, [...host.p.errors, ...guest.p.errors].join('; '));
      await host.ctx.close(); await guest.ctx.close();
    }
  } catch (e) { check('no surprises', false, e.stack); }
  await b.close(); await srv.stop();
  done();
})();
