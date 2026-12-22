// A friend's Join (the home screen's friends strip) opens a game on its lobby, whatever the phone was playing: Kart
// Rally with your own race saved on the phone (which is still there afterwards), and a game straight from
// `npm run new`, both ways in (Join, a scanned invite). Real pages, served from a copy of the checkout with the new
// game in it (lib/scaffold.mjs), against the platform server started here (needs uv).
//
//   node tools/tests/browser/launch-join.cjs

const { spawn } = require('node:child_process');
const { launch, page, check, done, until, gameReady, savedGame, OUT } = require('../lib/browser.cjs');

(async () => {
  const { scaffold } = await import('../lib/scaffold.mjs');
  const { startServer } = await import('../lib/platform-server.mjs');
  const s = scaffold();
  const srv = await startServer();
  const port = await new Promise((r) => { const n = require('node:net').createServer().listen(0, '127.0.0.1', () => { const { port } = n.address(); n.close(() => r(port)); }); });
  const web = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: s.dir, stdio: 'ignore' });
  const site = `http://127.0.0.1:${port}/`, server = encodeURIComponent(srv.url);
  await until(async () => (await fetch(site)).ok, 10000);
  const b = await launch();
  const PHONE = { width: 390, height: 844 };
  const text = (P) => P.p.evaluate(() => [...document.querySelectorAll('.fa-frame')].filter((e) => e.getClientRects().length).map((e) => e.innerText).join(' ').replace(/\s+/g, ' ')).catch(() => '');
  const press = (P, label) => P.p.locator('.fa-frame button:visible', { hasText: new RegExp(`^${label}`) }).first().click({ timeout: 8000 });
  const open = (P, q) => P.p.goto(`${site}play.html?${q}&server=${server}`);
  try {
    for (const [g, play, invite] of [['karts', null, 'Race friends'], [s.id, 'Play', 'Play a friend']]) {
      const host = await page(b, PHONE, {}), guest = await page(b, PHONE, {});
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
  await b.close(); web.kill(); s.remove(); await srv.stop();
  done();
})();
