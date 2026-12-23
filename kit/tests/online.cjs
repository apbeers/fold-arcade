// Online play in real pages: three Meet pages (each its own phone: own storage, own device) against
// the platform server started here (lib/platform-server.mjs; needs uv), everything between them through it.
// Ann hosts a race from the menus, Bob and Cat type its code into the scanner, they're in,
// chat (a quick message, and a mute), start the race, and then Ann's page closes mid-race: one of the
// others takes the race over and it goes on.
//
//   node kit/tests/online.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, press, until, joinByCode } = require('./lib/arcade.cjs');

const TOP = { x: 0, y: 0, width: 669, height: 471 };

(async () => {
  let srv;
  try {
    const { startServer } = await import('../../tools/tests/lib/platform-server.mjs');
    srv = await startServer({ env: { LEASE_SECS: '3', HOST_GONE_SECS: '1', RATE_CODES: '500' } });
  } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }
  const b = await launch();
  try {
    const open = async (name) => {
      const P = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869 });
      await P.p.goto(`${BASE}play.html?g=meet&server=${encodeURIComponent(srv.url)}`);
      P.name = name;
      await until(() => dbg(P, 'return !!d.state'), 15000);
      // a player's name (set long before, on a phone): sent now, so the others see it from the start
      await P.p.evaluate(async (n) => { const { cloud } = await import('/kit/vault-cloud.js'); cloud.setName(n); await cloud.request('PATCH', '/api/me', { name: n }); }, name);
      return P;
    };
    const dbg = (P, src) => P.p.evaluate(async (src) => new Function('d', src)((await import('/games/meet/game.js'))._debug), src);
    const st = (P) => dbg(P, 'return { state: d.state.state, host: d.together.host, code: d.together.room?.code?.code || null, here: (d.together.on ? d.together.players().length : 0), via: d.together.room?.isHost ? "host" : d.together.room?.via(0), time: d.state.time }');
    const A = await open('Ann'), B = await open('Bob'), C = await open('Cat');
    const all = [A, B, C];

    // Ann: Race friends → Invite a friend
    await press(A.p, 'ArrowDown'); await press(A.p, 'z'); await press(A.p, 'z');
    await until(async () => { const a = await st(A); return a.code && a.host && a.state === 'olobby'; }, 15000);
    const code = (await st(A)).code;
    check('Ann hosts an online race from the menus and gets a code', !!code && (await st(A)).state === 'olobby', code);
    await A.p.screenshot({ path: path.join(OUT, 'online-lobby.png'), clip: TOP });
    // the lobby: the QR, the words, who's here and the buttons, all on screen and clear of the status bar pill
    const fits = (P) => P.p.evaluate(() => {
      const g = document.getElementById('fa-game').getBoundingClientRect(), q = document.querySelector('.fa-frame .fa-frame-qr')?.getBoundingClientRect(), ls = [...document.querySelectorAll('.fa-frame .fa-frame-item')].map((e) => e.getBoundingClientRect());
      return { qr: !!q && q.width > 80 && q.top >= g.top && q.bottom <= g.bottom, words: document.querySelector('.fa-frame-words4')?.innerText, items: ls.every((r) => r.top >= g.top - 1 && r.bottom <= g.bottom + 1), people: document.querySelector('.fa-frame-people')?.innerText.replace(/\s+/g, ' ') };
    });
    const own = await fits(A);
    check('the lobby fits: the QR and the words to share, who is here, every button', own.qr && own.items && /Ann/.test(own.people || ''), JSON.stringify(own));

    // Bob and Cat: Race friends → Join a friend, typed into the scanner's box
    for (const P of [B, C]) {
      await press(P.p, 'ArrowDown'); await press(P.p, 'z');
      if (P === B) await P.p.screenshot({ path: path.join(OUT, 'online-choose.png'), clip: TOP });
      await joinByCode(P.p, P === B ? code : code.replace(/-/g, ' ').toUpperCase());
    }
    const lobby = await until(async () => (await Promise.all(all.map(st))).every((s) => s.state === 'olobby' && s.here === 3), 20000);
    check('Bob and Cat join with the code and everyone is in the lobby', lobby, JSON.stringify(await Promise.all(all.map(st))));
    for (const P of [A, B]) await P.p.screenshot({ path: path.join(OUT, `online-lobby-${P === A ? 'host' : 'guest'}.png`), clip: TOP });
    const linked = await until(async () => (await st(B)).via === 'relay' && (await st(C)).via === 'relay', 15000);
    check('their phones talk to Ann’s through the server', linked, `${(await st(B)).via} ${(await st(C)).via}`);

    // the corner: chat nearest it, the game's own button beside it, neither over the other; a tap lights it
    const corner = await A.p.evaluate(() => [...document.querySelectorAll('.fa-corner-btn:not([hidden])')].map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.corner, Math.round(r.left), Math.round(r.right), Math.round(r.top), Math.round(r.bottom)]; }));
    check('chat and the game’s own button share the corner', corner.map((q) => q[0]).join() === 'chat,horn' && (corner[1][2] <= corner[0][1] || corner[1][4] <= corner[0][3]), JSON.stringify(corner));
    await A.p.click('[data-corner="horn"]');
    check('…and light up when the game says so', await A.p.evaluate(() => document.querySelector('[data-corner="horn"]').classList.contains('lit')));

    // chat: Bob sends a quick message; Ann sees it fade in over the game; Cat mutes Bob
    await B.p.click('.fa-talk-btn');
    await B.p.click('#fa-talk-panel .fa-talk-quick button:has-text("Thanks!")');
    const heard = await until(() => A.p.evaluate(() => [...document.querySelectorAll('.fa-talk-lines .fa-talk-line')].some((e) => /Bob.*Thanks!/.test(e.textContent))), 8000);
    check('a chat message from Bob shows over Ann’s game', heard, heard ? '' : await dbg(A, 'return JSON.stringify([d.together.room?.chat, d.together.room?.here.map((e) => e.name)])'));
    await A.p.screenshot({ path: path.join(OUT, 'online-chat.png'), clip: TOP });
    await C.p.click('.fa-talk-btn');
    await C.p.click('#fa-talk-panel .fa-talk-person:has-text("Bob") button');
    await C.p.click('#fa-talk-panel .fa-talk-close');
    await B.p.waitForTimeout(1100);                                   // (one line a second from each phone)
    await B.p.fill('#fa-talk-panel .fa-talk-input', 'only Ann hears this');
    await B.p.press('#fa-talk-panel .fa-talk-input', 'Enter');
    await until(() => A.p.evaluate(() => document.body.textContent.includes('only Ann hears this')), 8000);
    check('…Cat muted Bob: his next message reaches Ann, not Cat', await A.p.evaluate(() => document.body.textContent.includes('only Ann hears this')) && !(await C.p.evaluate(() => document.body.textContent.includes('only Ann hears this'))));
    await B.p.click('#fa-talk-panel .fa-talk-close');

    // the race
    await A.p.bringToFront();
    await press(A.p, 'z');                                           // Start race (it is the highlighted button once friends are in)
    const racing = await until(async () => (await Promise.all(all.map(st))).every((s) => s.state === 'race' || s.state === 'countdown'), 15000);
    check('Ann starts the race for everyone', racing, (await Promise.all(all.map(st))).map((s) => s.state).join());
    for (const P of [B, C]) await P.p.keyboard.down('z');             // gas
    await until(async () => (await st(B)).state === 'race', 10000);
    await B.p.waitForTimeout(2000);
    const t0 = (await st(B)).time;

    // Ann's page closes mid-race
    await A.ctx.close();
    const took = await until(async () => [await st(B), await st(C)].filter((s) => s.host).length === 1, 20000);
    const [sb, sc] = [await st(B), await st(C)];
    check('Ann’s phone is gone: one of the others takes the race over', took, `${sb.host} ${sc.host}`);
    await B.p.waitForTimeout(2000);
    const [b2, c2] = [await st(B), await st(C)];
    check('…and the race goes on for both', b2.state === 'race' && c2.state === 'race' && b2.time > t0 + 1 && Math.abs(b2.time - c2.time) < 1, `${t0.toFixed(1)} → ${b2.time.toFixed(1)} / ${c2.time.toFixed(1)}`);
    await B.p.screenshot({ path: path.join(OUT, 'online-swap.png'), clip: TOP });
    // (the server's 409 answers are expected: a claim while someone else hosts is told host_taken)
    for (const P of [B, C]) { const errs = P.p.errors.filter((e) => !/status of 409/.test(e)); check(`no page errors (${P.name})`, !errs.length, errs.slice(0, 3).join(' | ')); }
  } catch (e) {
    check('no errors', false, e.stack);
  } finally {
    await b.close();
    await srv.stop();
  }
  done();
})();
