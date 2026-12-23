// Joining, leaving and opening a shared world again (kit/going.js, Cragmoor): the owner's story from 2026-12-22, on
// real pages against the platform server started here (needs uv): a phone owns the world and hosts, a computer with
// another player joins, the phone leaves, the computer leaves, the phone opens the world again. Then the same with
// the tab closed, the screen locked, the app killed. Each ends in
// playing or in a plain message within 15 seconds; every wait has a Cancel.
//
//   node games/cragmoor/tests/slow/leave-rejoin.cjs    (server: tools/test-server.sh start)

const { page, check, until } = require('../../../../tools/tests/lib/browser.cjs');
const { LIMIT, start } = require('../lib/leave-rejoin.cjs');

(async () => {
  const { b, srv, COMPUTER, dbg, said, playing, at, title, openIt, ends, waiting, leave, hosting, host, run } = await start();
  await run(async () => {
    const A = await host(), B = await page(b, ...COMPUTER), { name } = A;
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
  });
})();
