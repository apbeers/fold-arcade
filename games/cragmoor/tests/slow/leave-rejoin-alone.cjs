// Cragmoor: your own world opens again when something else is wrong: no network, a server that never answers, or a phone
// whose storage is dead. Each ends in playing or in a plain message within 15 seconds; every wait has a Cancel. Leaving
// a world others are in: leave-rejoin.cjs.
//
//   node games/cragmoor/tests/slow/leave-rejoin-alone.cjs    (server: tools/test-server.sh start)

const { check, until } = require('../../../../tools/tests/lib/browser.cjs');
const { LIMIT, start } = require('../lib/leave-rejoin.cjs');

(async () => {
  const { srv, said, at, openIt, ends, waiting, leave, hosting, host, run } = await start();
  await run(async () => {
    const A = await host(), { name } = A;
    let r, t0;
    // a refusal (409) is an answer the game expects only about who hosts; the console line has no address, so by the request
    const refused = [];
    A.p.on('response', (x) => { if (x.status() === 409 && !/\/host(\/|$)/.test(new URL(x.url()).pathname)) refused.push(`409 ${x.request().method()} ${x.url()}`); });
    // ---------------------------------------------------------------- no network
    await leave(A);
    await A.ctx.setOffline(true);
    r = await ends(A, await openIt(A, name));
    check('no network: your own world opens all the same', r.ok === 'playing', JSON.stringify({ ...r, at: await at(A) }));
    // (what can't be fetched while the network is off says so on the console: no error of the game's. Only here)
    A.p.errors = A.p.errors.filter((e) => !/ERR_INTERNET_DISCONNECTED|world worker undefined/.test(e));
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
    const errors = A.p.errors.filter((e) => !/status of 409/.test(e));
    check('no errors', !errors.length && !refused.length, [...errors, ...refused].join('; ').slice(0, 400));
  });
})();
