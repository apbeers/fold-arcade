// Online play in real pages: three Kart Rally pages (each its own phone: own storage, own device) against
// the platform server started here (lib/platform-server.mjs; needs uv), with real WebRTC between them.
// Ann hosts a race from the menus, Bob and Cat type its code into the kit's code box, they link directly,
// chat (a quick message, and a mute), start the race, and then Ann's page closes mid-race: one of the
// others takes the race over and it goes on.
//
//   node tools/tests/browser/online.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, press, until } = require('../lib/browser.cjs');

const TOP = { x: 0, y: 0, width: 669, height: 471 };

(async () => {
  let srv;
  try {
    const { startServer } = await import('../lib/platform-server.mjs');
    srv = await startServer({ env: { LEASE_SECS: '3', HOST_GONE_SECS: '1', RATE_CODES: '500' } });
  } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }
  const b = await launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  try {
    const open = async (name) => {
      const P = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869 });
      await P.p.goto(`${BASE}play.html?g=karts&server=${encodeURIComponent(srv.url)}`);
      P.name = name;
      await until(() => dbg(P, 'return !!d.state'), 15000);
      // a player's name (set long before, on a phone): sent now, so the others see it from the start
      await P.p.evaluate(async (n) => { const { cloud } = await import('/kit/vault-cloud.js'); cloud.setName(n); await cloud.request('PATCH', '/api/me', { name: n }); }, name);
      return P;
    };
    const dbg = (P, src) => P.p.evaluate(async (src) => new Function('d', src)((await import('/games/karts/race.js'))._debug), src);
    const st = (P) => dbg(P, 'return { state: d.state.state, host: !!d.state.on?.host, code: d.state.on?.code || null, slots: Object.keys(d.state.on?.slots || {}).length, via: d.state.on?.room?.isHost ? "host" : d.state.on?.room?.via(0), time: d.state.time }');
    const A = await open('Ann'), B = await open('Bob'), C = await open('Cat');
    const all = [A, B, C];

    // Ann: Online → Host a race
    await press(A.p, 'ArrowDown'); await press(A.p, 'z'); await press(A.p, 'z');
    await until(async () => (await st(A)).code && (await st(A)).host, 15000);
    const code = (await st(A)).code;
    check('Ann hosts an online race from the menus and gets a code', !!code && (await st(A)).state === 'olobby', code);
    await A.p.screenshot({ path: path.join(OUT, 'online-lobby.png'), clip: TOP });
    // the host's code screen ("Race with me"): QR, words and buttons all on screen
    await A.p.locator('.fa-frame button', { hasText: 'Show code' }).click();
    await A.p.waitForSelector('#fa-net:not([hidden]) .fa-net-panel', { timeout: 8000 });
    const own = await A.p.evaluate(() => { const pn = document.querySelector('.fa-net-panel').getBoundingClientRect(), x = document.querySelector('.fa-net-close').getBoundingClientRect(); return { inside: pn.y >= 0 && pn.bottom <= innerHeight + 1 && pn.x >= 0 && pn.right <= innerWidth + 1, xLeft: x.x < innerWidth / 2 }; });
    check('Race with me (the host’s code screen) fits on screen, ✕ at the left', own.inside && own.xLeft, JSON.stringify(own));
    await A.p.screenshot({ path: path.join(OUT, 'online-host-code.png') });
    await A.p.click('.fa-net-close');
    await A.p.waitForSelector('#fa-net', { state: 'hidden', timeout: 8000 });

    // Bob and Cat: Online → Join with a code, typed into the kit's box
    for (const P of [B, C]) {
      await press(P.p, 'ArrowDown'); await press(P.p, 'z'); await press(P.p, 'ArrowDown'); await press(P.p, 'z');
      await P.p.waitForSelector('#fa-net:not([hidden]) .fa-net-paste', { timeout: 8000 });
      if (P === B) {
        // the code screen is one column on the kit's card, each part with its own room, all on screen
        const col = await P.p.evaluate(() => { const R = (s) => document.querySelector(s)?.getBoundingClientRect(); const pn = R('.fa-net-panel'), t = R('.fa-net-title'), st = R('.fa-net-stage'), hp = R('.fa-net-help'), rw = R('.fa-net-row'), x = R('.fa-net-close');
          return { inside: pn.y >= 0 && pn.bottom <= innerHeight + 1 && pn.x >= 0 && pn.right <= innerWidth + 1, order: t.bottom <= st.y + 1 && st.bottom <= hp.y + 1 && hp.bottom <= rw.y + 1, xLeft: x.x < innerWidth / 2 }; });
        check('the code screen is a column on the kit’s card, with nothing on top of anything, ✕ at the left', col.inside && col.order && col.xLeft, JSON.stringify(col));
        await P.p.screenshot({ path: path.join(OUT, 'online-code-screen.png') });
      }
      await P.p.fill('.fa-net-paste', P === B ? code : code.replace(/-/g, ' ').toUpperCase());
      await P.p.press('.fa-net-paste', 'Enter');
    }
    const lobby = await until(async () => (await Promise.all(all.map(st))).every((s) => s.state === 'olobby' && s.slots === 3), 20000);
    check('Bob and Cat join with the code and everyone is in the lobby', lobby, JSON.stringify(await Promise.all(all.map(st))));
    const direct = await until(async () => (await st(B)).via === 'direct' && (await st(C)).via === 'direct', 15000);
    check('their phones link to Ann’s directly (WebRTC)', direct, `${(await st(B)).via} ${(await st(C)).via}`);

    // chat: Bob sends a quick message; Ann sees it fade in over the game; Cat mutes Bob
    await B.p.click('.fa-talk-btn');
    await B.p.click('#fa-talk-panel .fa-talk-quick button:has-text("Thanks!")');
    const heard = await until(() => A.p.evaluate(() => [...document.querySelectorAll('.fa-talk-lines .fa-talk-line')].some((e) => /Bob.*Thanks!/.test(e.textContent))), 8000);
    check('a chat message from Bob shows over Ann’s game', heard, heard ? '' : await dbg(A, 'return JSON.stringify([d.state.on?.room?.chat, d.state.on?.room?.here.map((e) => e.name)])'));
    await A.p.screenshot({ path: path.join(OUT, 'online-chat.png'), clip: TOP });
    await C.p.click('.fa-talk-btn');
    await C.p.click('#fa-talk-panel .fa-talk-person:has-text("Bob") button');
    await C.p.click('#fa-talk-panel .fa-help-close');
    await B.p.waitForTimeout(1100);                                   // (one line a second from each phone)
    await B.p.fill('#fa-talk-panel .fa-talk-input', 'only Ann hears this');
    await B.p.press('#fa-talk-panel .fa-talk-input', 'Enter');
    await until(() => A.p.evaluate(() => document.body.textContent.includes('only Ann hears this')), 8000);
    check('…Cat muted Bob: his next message reaches Ann, not Cat', await A.p.evaluate(() => document.body.textContent.includes('only Ann hears this')) && !(await C.p.evaluate(() => document.body.textContent.includes('only Ann hears this'))));
    await B.p.click('#fa-talk-panel .fa-help-close');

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
