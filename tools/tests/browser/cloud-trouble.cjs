// What a player sees when saves can't go online for a reason they have to do something about: this phone was signed
// out from another one (Settings says of whom, and signs in again; nothing here is lost and no new player is made),
// and online storage that's full (said in plain words, with what to do). Real pages against the platform server
// started here (needs uv), with little room for each player. The syncing itself: bots/kit-save-safety.
//
//   node tools/tests/browser/cloud-trouble.cjs    (server: tools/test-server.sh start)

const { BASE, OUT, launch, page, menu, check, done, until, gameReady } = require('../../../kit/tests/lib/arcade.cjs');

(async () => {
  const { startServer } = await import('../lib/platform-server.mjs');
  const srv = await startServer({ env: { PLAYER_QUOTA_BYTES: '20000' } });
  const b = await launch();
  const PHONE = { width: 390, height: 844 }, q = `server=${encodeURIComponent(srv.url)}`;
  const cloud = (P, src, arg) => P.p.evaluate(async ([src, arg]) => {
    const { cloud } = await import('/kit/vault-cloud.js'), { vault } = await import('/kit/vault.js');
    return new Function('cloud', 'vault', 'arg', `return (async () => { ${src} })()`)(cloud, vault, arg);
  }, [src, arg]);
  const words = (P, sel) => P.p.evaluate((sel) => document.querySelector(sel)?.innerText.replace(/\s+/g, ' ') || '', sel).catch(() => '');
  try {
    const A = await page(b, PHONE, {}), B = await page(b, PHONE, {});
    for (const P of [A, B]) { await P.p.goto(`${BASE}settings.html?${q}`); await until(() => cloud(P, 'return !!cloud.player()'), 15000); }
    await cloud(A, 'await cloud.setName("Robin"); vault.set("dots", "store", "speed", 7); await cloud.syncNow();');
    const code = await cloud(A, 'return cloud.playerCode()');
    await cloud(B, 'await cloud.signIn(arg);', code);

    // ---------------------------------------------------------------- signed out from the other phone
    await cloud(B, 'for (const d of await cloud.devices()) if (!d.current) await cloud.signOutDevice(d.id);');
    await A.p.goto(`${BASE}settings.html?${q}`);
    const said = await until(async () => { const t = await words(A, 'body'); return /was signed out of Robin/.test(t) ? t : null; }, 15000);
    check('signed out from another phone: Settings says so, and of whom', !!said, said || await words(A, 'body'));
    check('…with the two ways on: sign in again, or a new player', /Sign in again/.test(said) && /New player/.test(said) && !/Your devices/i.test(said));
    check('…no new player was made, and nothing here is lost', await cloud(A, 'return cloud.player() === null && vault.get("dots", "store", "speed") === 7'));
    await A.p.locator('button:has-text("Scan or type")').first().scrollIntoViewIfNeeded();
    await A.p.screenshot({ path: `${OUT}/cloud-signed-out.png` });
    await A.p.goto(`${BASE}play.html?g=dots&${q}`); await gameReady(A.p);
    await A.p.keyboard.press('Escape');
    check('…the pause menu says it isn’t syncing', !!(await until(async () => /Signed out: not syncing/.test(await menu(A.p)), 8000)), await menu(A.p));
    await cloud(A, 'await cloud.signIn(arg);', code);
    await A.p.goto(`${BASE}settings.html?${q}`);
    check('signed in again: Robin, as before', !!(await until(() => cloud(A, 'return cloud.player()?.name === "Robin" && !cloud.signedOut()'), 8000)) && !/was signed out/.test(await words(A, 'body')));

    // ---------------------------------------------------------------- no room left online
    await cloud(A, 'await vault.write("zebra", "db", "big", "x".repeat(40000)); await cloud.syncNow().catch(() => {});');
    await A.p.goto(`${BASE}play.html?g=dots&${q}`); await gameReady(A.p);
    await A.p.keyboard.press('Escape');
    const full = await until(async () => { const t = await menu(A.p); return /Online storage is full/.test(t) ? t : null; }, 15000);
    check('online storage full: the pause menu says so', !!full, full || await menu(A.p));
    await A.p.waitForTimeout(200); await A.p.screenshot({ path: `${OUT}/cloud-full.png` });
    const why = await A.p.evaluate(async () => { const s = await import('/kit/save-status.js'); return s.statusWords(s.saveStatus()[1]); });
    check('…and the home screen’s dot says what to do', /safe on this device: delete/.test(why), why);
    check('…while other saves still go up', await cloud(A, 'vault.set("dots", "store", "speed", 8); await cloud.syncNow().catch(() => {}); return vault.status().cloud.pending') === 1);
    await cloud(A, 'await vault.remove("zebra", "db", "big"); await cloud.syncNow();');
    check('…and it’s synced again once there’s room', !!(await until(async () => !/storage is full/.test(await menu(A.p)), 8000)), await menu(A.p));
  } catch (e) { check('no surprises', false, e.stack); }
  await b.close(); await srv.stop();
  done();
})();
