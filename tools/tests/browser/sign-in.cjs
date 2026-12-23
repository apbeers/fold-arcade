// Signing in by the private code from another device (Settings → Scan a code), on real pages against the platform
// server started here (needs uv): it says what it's doing, and always ends, within 15 seconds, in being that player
// or in a plain message with Try again: a slow network, a server that takes the call and never answers, no network,
// storage that never answers, the app closed half way.
//
//   node tools/tests/browser/sign-in.cjs    (server: tools/test-server.sh start)

const { BASE, OUT, launch, page, check, done, side, until } = require('../../../kit/tests/lib/arcade.cjs');

const LIMIT = 15000;
(async () => {
  let srv;
  try {
    const { startServer } = await import('../lib/platform-server.mjs');
    srv = await startServer({ env: { RATE_CODES: '500' } });
  } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }
  const b = await launch();
  const PHONE = { width: 390, height: 844 }, q = `server=${encodeURIComponent(srv.url)}`;
  const cloud = (P, src, arg) => P.p.evaluate(async ([src, arg]) => {
    const { cloud } = await import('/kit/vault-cloud.js'), { vault } = await import('/kit/vault.js');
    return new Function('cloud', 'vault', 'arg', `return (async () => { ${src} })()`)(cloud, vault, arg);
  }, [src, arg]).catch(() => null);
  const card = (P) => P.p.evaluate(() => { const s = document.querySelector('.fa-share'); return s && !s.hidden ? s.innerText.replace(/\s+/g, ' ') : ''; }).catch(() => '');
  const press = (P, label) => P.p.locator(`.fa-share button:has-text("${label}")`).first().click({ timeout: 3000 });
  const settings = async (P) => { await P.p.goto(`${BASE}settings.html?${q}`); await until(() => cloud(P, 'return !!cloud.player()'), 15000); };
  async function fresh() { const P = await page(b, PHONE, {}); await settings(P); return P; }
  // A code typed into the scanner, up to "Play as Robin on this phone?"
  async function typed(P, code) {
    await P.p.locator('button:has-text("Scan")').first().click();
    await P.p.locator('.fa-share .fa-textbox-input').fill(code);
    await P.p.keyboard.press('Enter');
    if (!await until(async () => /private sign-in code/.test(await card(P)), 10000)) return false;
    await press(P, 'Continue');
    return until(async () => /Play as Robin on this/.test(await card(P)), 3000);
  }
  // Pressed: every word said, until it's Robin after the page has opened again, or a message
  async function ends(P) {
    const t0 = Date.now(), said = new Set();
    const how = await until(async () => {
      const t = await card(P);
      if (t) said.add((/One moment…|Checking the code…|Saving what’s here first…|Getting this device ready…/.exec(t) || [t.slice(0, 120)])[0]);
      if (/didn’t|Connect to/.test(t)) return 'message';
      return !t && (await cloud(P, 'return cloud.player()?.name')) === 'Robin' && 'robin';
    }, LIMIT + 3000, 60);
    return { how, ms: Date.now() - t0, said: [...said] };
  }
  try {
    const A = await fresh();
    await cloud(A, 'await cloud.setName("Robin"); vault.set("dots", "store", "speed", 7); await cloud.syncNow();');
    const code = await cloud(A, 'return cloud.playerCode()');

    await side([async (check) => {
    const P = await fresh();
    check('a code from the other device: what it will do, asked first', await typed(P, code), await card(P));
    await press(P, 'Play as Robin');
    const r = await ends(P);
    check('signed in: Robin, and it says each step', r.how === 'robin' && r.ms < LIMIT && r.said.some((w) => /Checking|Saving|Getting/.test(w)), JSON.stringify(r));
    check('…with Robin’s things on this phone', await until(() => cloud(P, 'return vault.get("dots", "store", "speed") === 7'), 8000));
    }, async (check) => {
    const P = await fresh(); await typed(P, code);
    await P.p.route(`${srv.url}/**`, async (route) => { await new Promise((r) => setTimeout(r, 1500)); route.continue().catch(() => {}); });
    await press(P, 'Play as Robin');
    let r = await ends(P);
    check('a very slow network: signed in, in time', r.how === 'robin' && r.ms < LIMIT, JSON.stringify(r));
    }, async (check) => {
    const P = await fresh(); await typed(P, code);
    await P.p.route(`${srv.url}/**`, () => {});
    await press(P, 'Play as Robin');
    let r = await ends(P);
    check('a server that never answers: a plain message', r.how === 'message' && r.ms < LIMIT && /server didn’t answer/.test(r.said.join()), JSON.stringify(r));
    await P.p.screenshot({ path: `${OUT}/sign-in-failed.png` });
    await P.p.unroute(`${srv.url}/**`);
    await press(P, 'Try again');
    check('…Try again starts over', await until(async () => /private sign-in code/.test(await card(P)), 10000), await card(P));
    await press(P, 'Continue'); await press(P, 'Play as Robin');
    r = await ends(P);
    check('…and signs in', r.how === 'robin', JSON.stringify(r));
    }, async (check) => {
    const P = await fresh(); await typed(P, code);
    await P.ctx.setOffline(true);
    await press(P, 'Play as Robin');
    let r = await ends(P);
    check('no network: a plain message', r.how === 'message' && r.ms < 5000, JSON.stringify(r));
    await P.ctx.setOffline(false);
    }, async (check) => {
    const P = await fresh(); await typed(P, code);
    await P.p.evaluate(() => {
      const never = () => new EventTarget();
      IDBDatabase.prototype.transaction = () => { const s = new Proxy({}, { get: (_, k) => (k === 'index' ? () => s : never) }); return { objectStore: () => s, abort() {} }; };
      IDBFactory.prototype.open = never;
    });
    await press(P, 'Play as Robin');
    let r = await ends(P);
    check('storage that never answers: signed in, in time', r.how === 'robin' && r.ms < LIMIT, JSON.stringify(r));
    check('…and Robin’s things come once it does (the app opened again)', await until(() => cloud(P, 'return vault.get("dots", "store", "speed") === 7 && !vault.get("platform", "device", "cloud.moving", null)'), 10000));
    }, async (check) => {
    const P = await fresh(); await typed(P, code);
    await P.p.evaluate(() => { IDBFactory.prototype.open = () => new EventTarget(); IDBDatabase.prototype.transaction = () => { const s = new Proxy({}, { get: () => () => new EventTarget() }); return { objectStore: () => s, abort() {} }; }; });
    await press(P, 'Play as Robin');
    await until(async () => /Getting this device ready/.test(await card(P)), 8000);
    await P.p.close(); P.p = await P.ctx.newPage();                                  // closed half way
    await settings(P);
    check('closed half way: Robin at the next start, things and all', await until(() => cloud(P, 'return cloud.player()?.name === "Robin" && vault.get("dots", "store", "speed") === 7'), 10000));
    }]);
  } catch (e) { check('the test ran to its end', false, e.stack.slice(0, 400)); }
  await b.close();
  await srv.stop();
  done();
})();
