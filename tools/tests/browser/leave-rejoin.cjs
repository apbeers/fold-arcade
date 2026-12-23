// Joining, leaving and opening a shared world again (kit/going.js, Cragmoor): the owner's story from 2026-12-22, on
// real pages against the platform server started here (needs uv): a phone owns the world and hosts, a computer with
// another player joins, the phone leaves, the computer leaves, the phone opens the world again. Then the same with
// the tab closed, the screen locked, no network, the app killed, and a phone whose storage is dead. Each ends in
// playing or in a plain message within 15 seconds; every wait has a Cancel.
//
//   node tools/tests/browser/leave-rejoin.cjs    (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, check, done, side, until, frame } = require('../lib/browser.cjs');

const LIMIT = 15000;
(async () => {
  let srv;
  try {
    const { startServer } = await import('../lib/platform-server.mjs');
    srv = await startServer({ env: { RATE_CODES: '500' } });
  } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }
  const b = await launch({ gl: true });
  const URL_ = `${BASE}play.html?g=cragmoor&server=${encodeURIComponent(srv.url)}`;
  const PHONE = [DUO_OPEN, { duo: true, standalone: true, inner: 869, draws: 'asked', low: true }];
  const COMPUTER = [{ width: 1280, height: 800 }, { desktop: true, draws: 'asked', low: true }];
  const dbg = (P, src) => P.p.evaluate(async (src) => new Function('d', src)((await import('/games/cragmoor/game.js'))._debug), src).catch(() => null);
  const said = (P) => P.p.evaluate(async () => (await import('/kit/notice.js')).notices()).catch(() => []);
  const playing = (P) => dbg(P, 'return d.S.phase === "play" && !d.S.player.frozen');
  const at = (P) => dbg(P, 'return { p: d.S.phase, role: d.T.role, room: !!d.T.s, w: d.T.welcomed, note: d.S.notice?.text || null }');
  const title = async (P) => { await P.p.goto(URL_); await until(() => dbg(P, 'return !!d.S && !!d.world && d.S.phase === "title"'), 20000); await dbg(P, 'd.force.view = 3; return 1'); };
  // The world picked in Select World, as a player does: Play
  async function openIt(P, name) {
    await dbg(P, 'd.homePage("single"); return 1');
    await until(() => dbg(P, `return d.savedWorlds().some((w) => w.name === ${JSON.stringify(name)})`), 10000);
    await dbg(P, `d.home.sel = d.savedWorlds().findIndex((w) => w.name === ${JSON.stringify(name)}); d.home.focus = -1; return 1`);
    await frame(P.p);
    await P.p.keyboard.press(P.desk ? 'Space' : 'z');      // (A)
    return Date.now();
  }
  // Playing it (and online), or a plain message on the menu: within the limit
  async function ends(P, t0, want = () => playing(P)) {
    let msg = null;
    const ok = await until(async () => { if (await want()) return 'playing'; msg = (await at(P))?.note || (await waiting(P)).failed; return msg && 'message'; }, LIMIT, 100);
    const st = ok ? undefined : await dbg(P, 'return { frozen: d.S.player.frozen, playT: d.S.playT, writes: d.world?.pendingWrites.size, ready: d.world?.ready }');
    return { ok, ms: Date.now() - t0, msg, st, page: ok ? undefined : await P.p.evaluate(() => document.body.innerText.split('✕').pop().slice(0, 200)).catch(() => null) };
  }
  const waiting = (P) => P.p.evaluate(() => { const f = document.getElementById('fa-frame'), t = f && !f.hidden ? f.innerText.replace(/\s+/g, ' ') : ''; return { text: t, cancel: /Cancel/.test(t), failed: /Try again/.test(t) ? t : null }; }).catch(() => ({ text: '' }));
  const leave = (P) => dbg(P, 'd.S.toTitle(); return 1');
  const hosting = (P) => async () => (await playing(P)) && (await dbg(P, 'return d.T.role === "host"'));

  // A phone that makes a world and hosts it: { ctx, p, name }
  async function host(check) {
    const A = await page(b, ...PHONE);
    await title(A);
    for (let i = 0; i < 4 && (await dbg(A, 'return d.S.phase')) === 'title'; i++) { await A.p.keyboard.press('z'); await A.p.waitForTimeout(400); }
    check('the phone plays a world of its own', await until(() => playing(A), 60000, 300));
    A.name = await dbg(A, 'return d.S.name');
    await dbg(A, 'd.T.goOnline(); return 1');
    await until(hosting(A), 30000, 200);
    return A;
  }

  try {
   await side([async (check) => {
    const A = await host(check), B = await page(b, ...COMPUTER), { name } = A;
    B.desk = true;
    const code = await A.p.evaluate(async () => { const { T } = (await import('/games/cragmoor/game.js'))._debug; return (await (await import('/kit/vault-cloud.js')).cloud.request('GET', `/api/worlds/${T.online}/invite`)).invite.code; });
    await title(B);
    await dbg(B, `d.T.joinCode('${code}'); return 1`);
    const joined = (P) => async () => (await playing(P)) && (await dbg(P, 'return d.T.welcomed || d.T.role === "host"'));
    check('the computer joins with another player', await until(joined(B), 60000, 200), JSON.stringify(await at(B)));

    // ---------------------------------------------------------------- the owner's story
    await leave(A);
    const took = await until(async () => (await dbg(B, 'return d.T.role')) === 'host', LIMIT, 100);
    check('the phone leaves: the computer carries on', took, JSON.stringify(await at(B)));
    await leave(B);
    let r = await ends(A, await openIt(A, name), hosting(A));
    check('the computer leaves, the phone opens the world again: playing', r.ok === 'playing', JSON.stringify({ ...r, at: await at(A), w: await waiting(A), said: await said(A) }));

    // the computer joins again from its list, and the phone comes back while the computer is still in
    let t0 = await openIt(B, name);
    r = await ends(B, t0, joined(B));
    check('the computer comes back from its list', r.ok === 'playing', JSON.stringify({ ...r, at: await at(B) }));
    await leave(A);
    r = await ends(A, await openIt(A, name), joined(A));
    check('the phone leaves and comes straight back, the computer still in', r.ok === 'playing', JSON.stringify({ ...r, at: await at(A), said: await said(A) }));

    // ---------------------------------------------------------------- the tab closed, the app killed
    const url = B.p.url();
    await B.p.close({ runBeforeUnload: false });
    B.p = await B.ctx.newPage(); B.p.errors = [];
    await leave(A);
    r = await ends(A, await openIt(A, name), hosting(A));
    check('the other’s tab closed: the phone opens it again', r.ok === 'playing', JSON.stringify({ ...r, at: await at(A), said: await said(A) }));
    // ---------------------------------------------------------------- the screen locked
    const lock = (P, on) => P.p.evaluate((on) => { Object.defineProperty(document, 'hidden', { value: on, configurable: true }); Object.defineProperty(document, 'visibilityState', { value: on ? 'hidden' : 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, on);
    await lock(A, true);
    const c2 = await A.ctx.newCDPSession(A.p);
    await c2.send('Page.setWebLifecycleState', { state: 'frozen' }).catch(() => {});
    await new Promise((x) => setTimeout(x, 12000));
    await c2.send('Page.setWebLifecycleState', { state: 'active' }).catch(() => {});
    await lock(A, false);
    await leave(A);
    r = await ends(A, await openIt(A, name), hosting(A));
    check('the screen locked for a while, then left and opened again', r.ok === 'playing', JSON.stringify({ ...r, at: await at(A), said: await said(A) }));

    // ---------------------------------------------------------------- the app killed
    const cdp = await A.ctx.newCDPSession(A.p);
    cdp.send('Page.crash').catch(() => {});                 // the app killed while hosting
    A.p = await A.ctx.newPage(); A.p.errors = [];
    await title(A);
    r = await ends(A, await openIt(A, name), hosting(A));
    check('the app killed while hosting: opened again, it hosts again', r.ok === 'playing', JSON.stringify({ ...r, at: await at(A), said: await said(A) }));


    check('no errors', !A.p.errors.length && !B.p.errors.length, [...A.p.errors, ...B.p.errors].join('; ').slice(0, 300));
   }, async (check) => {   // (another phone, with a world of its own)
    const A = await host(check), { name } = A;
    let r, t0;
    // ---------------------------------------------------------------- no network
    await leave(A);
    await A.ctx.setOffline(true);
    r = await ends(A, await openIt(A, name));
    check('no network: your own world opens all the same', r.ok === 'playing', JSON.stringify({ ...r, at: await at(A) }));
    await A.ctx.setOffline(false);
    // a server that takes everything and answers nothing
    await leave(A);
    await A.p.route(`${srv.url}/**`, () => {});
    r = await ends(A, await openIt(A, name));
    check('a server that never answers: it opens all the same', r.ok === 'playing', JSON.stringify({ ...r, at: await at(A) }));
    await A.p.unroute(`${srv.url}/**`);

    // ---------------------------------------------------------------- storage that dies while the app is open
    await leave(A);
    await A.p.evaluate(() => {
      const never = () => new EventTarget(), real = IDBDatabase.prototype.transaction, open = IDBFactory.prototype.open;
      IDBDatabase.prototype.transaction = () => { const s = new Proxy({}, { get: (_, k) => (k === 'index' ? () => s : never) }); return { objectStore: () => s, abort() {} }; };
      IDBFactory.prototype.open = never;
      window.__well = () => { IDBDatabase.prototype.transaction = real; IDBFactory.prototype.open = open; };
    });
    t0 = await openIt(A, name);
    const w = await until(async () => { const x = await waiting(A); return x.cancel && x; }, 3000);
    check('storage dead: it says what it’s doing, with a Cancel', w && w.text.includes(name), JSON.stringify(w));
    r = await ends(A, t0);
    check('…and then a plain message, within 15 s', r.ok === 'message' && /safe/.test(r.msg) && r.ms < LIMIT, JSON.stringify(r));
    await A.p.keyboard.press('z');                 // Try again
    await until(async () => (await waiting(A)).cancel, 3000);
    await A.p.keyboard.press('x');                 // Cancel
    check('…Try again tries again; Cancel (B) is back on the menu at once', await until(async () => !(await waiting(A)).text && (await at(A)).p === 'title', 2000), JSON.stringify(await waiting(A)));
    await A.p.evaluate(() => window.__well());
    r = await ends(A, await openIt(A, name), hosting(A));
    check('…and when storage answers again, the world opens, a cancelled try in nobody’s way', r.ok === 'playing', JSON.stringify({ ...r, at: await at(A), said: await said(A) }));
    const errs = A.p.errors.filter((e) => !/ERR_INTERNET_DISCONNECTED|status of 409/.test(e));   // (the network taken away above; the world's lease still held for a moment)
    check('no errors', !errs.length, errs.join('; ').slice(0, 300));
   }]);
  } catch (e) { check('the test ran to its end', false, e.stack.slice(0, 400)); }
  await b.close();
  await srv.stop();
  done();
})();
