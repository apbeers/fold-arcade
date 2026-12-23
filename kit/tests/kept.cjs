// A game played together that is kept (kit/kept.js), in real pages against the platform server started here: Ann and Bob
// play and both close their page without leaving; another day Ann goes on with it from Continue, and Bob from the list.
// The rules are tested in kept.mjs; here it is that the app saves it by itself, and that the screens fit.
//
//   node kit/tests/kept.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, until } = require('./lib/arcade.cjs');

const TOP = { x: 0, y: 0, width: 669, height: 471 };

(async () => {
  const { startServer } = await import('../../tools/tests/lib/platform-server.mjs');
  let srv;
  try { srv = await startServer({ env: { LEASE_SECS: '3', HOST_GONE_SECS: '1' } }); } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }
  const b = await launch();
  try {
    const url = (more = '') => `${BASE}play.html?g=meet&keep=1&server=${encodeURIComponent(srv.url)}${more}`;
    const dbg = (P, src) => P.p.evaluate(async (s) => new Function('d', s)((await import('/games/meet/game.js'))._debug), src);
    const go = async (P, more) => { await P.p.goto(url(more)); await until(() => dbg(P, 'return !!d.state'), 15000); };
    const open = async (name) => {
      const P = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869 });
      await go(P);
      await P.p.evaluate(async (n) => { const { cloud } = await import('/kit/vault-cloud.js'); cloud.setName(n); await cloud.request('PATCH', '/api/me', { name: n }); }, name);
      return P;
    };
    const A = await open('Ann'), B = await open('Bob');
    await dbg(A, 'd.together.invite()');
    await until(() => dbg(A, 'return !!d.together.room?.code && d.together.at === "lobby"'), 15000);
    const code = await dbg(A, 'return d.together.room.code.code');
    const world = await B.p.evaluate(async (c) => { const { cloud } = await import('/kit/vault-cloud.js'); return cloud.joinInvite(c); }, code);
    await go(B, `&world=${world.id}`);
    await until(() => dbg(A, 'return d.together.players().length === 2'), 15000);
    await A.p.click('.fa-frame :text("Start race")');
    check('both play', await until(async () => (await dbg(A, 'return d.state.state')) === 'race' && (await dbg(B, 'return d.state.state')) === 'race', 15000));
    await dbg(A, 'd.state.x = 200; d.together.ask("flag", 3)');
    await dbg(B, 'd.state.x = 120; d.together.ask("flag", 4)');
    await until(() => dbg(B, 'return d.state.flags === 7'));

    // Closed, not left: Ann's first, then Bob's (the app saves by itself as it goes)
    await A.p.goto('about:blank');
    check('one closes the app: the other keeps it', await until(() => dbg(B, 'return d.together.host && d.state.flags === 7'), 20000));
    await dbg(B, 'd.together.ask("flag", 1)');
    await B.p.waitForTimeout(300);
    await B.p.goto(`${BASE}index.html?server=${encodeURIComponent(srv.url)}`);
    const card = await until(() => B.p.evaluate(async () => { const { continueList } = await import('/kit/continue.js'); return (await continueList(['meet']))[0]; }), 10000);
    const saved = await B.p.evaluate(async (id) => { const { vault } = await import('/kit/vault.js'); return vault.read('meet', `world.${id}`, 'meta'); }, world.id);
    check('the other closes it: it is saved, and on the home screen to continue', saved?.shared.flags === 8 && card?.title === 'Ann’s race' && card.line === 'With Ann' && card.world === world.id, JSON.stringify([saved, card]));
    await until(() => B.p.evaluate(async () => { const { vault } = await import('/kit/vault.js'); return !vault.status().cloud.pending; }), 15000);

    // another day
    await go(A);
    await dbg(A, 'd.together.open()');
    const row = await until(() => A.p.evaluate(() => [...document.querySelectorAll('.fa-frame-item')].find((e) => /Ann’s race/.test(e.textContent))?.innerText), 10000);
    await A.p.waitForTimeout(400);
    await A.p.screenshot({ path: path.join(OUT, 'kept-list.png'), clip: TOP });
    check('the list has it, with whom', /With Bob/.test(row || ''), row);
    await go(B, '&continue=1');
    check('Continue goes on with it at once, as it was', await until(() => dbg(B, 'return d.state.state === "race" && d.state.flags === 8 && Math.round(d.state.x) === 120'), 20000), JSON.stringify(await dbg(B, 'return d.state')));
    await until(() => A.p.evaluate(() => /Bob is playing now/.test(document.querySelector('.fa-frame')?.innerText || '')) , 1000);
    await A.p.click('.fa-frame-item:has-text("Ann’s race")');
    check('…and so does the other, picking it from the list', await until(() => dbg(A, 'return d.state.state === "race" && d.state.flags === 8 && Math.round(d.state.x) === 200 && d.together.players().length === 2'), 20000), JSON.stringify(await dbg(A, 'return d.state')));
    // (409: another phone hosts it already, an answer the kit asks for; the browser logs it by itself)
    const errors = [A, B].flatMap((P) => P.p.errors).filter((e) => !/409.*\/host\/claim/.test(e));
    check('no errors on either page', !errors.length, errors.slice(0, 3).join(' | '));
  } catch (e) { check('no errors', false, e.stack); } finally { await b.close(); await srv.stop(); }
  done();
  process.exit();
})();
