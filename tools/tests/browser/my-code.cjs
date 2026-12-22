// The two codes people share, on two phones against the platform server started here (needs uv). My code on the home
// screen only adds a friend: scanned from a picture or typed, no question, "Added <name>" on both phones, no game
// joined; New code; someone removed is back once shown the code again. Invite in a game joins it, for anyone in the
// world, and adds each other as friends when the setting is on. The two cards say what they do and don't look alike,
// in both looks, light and dark. Screenshots: out/mycode-*.png.
//
//   node tools/tests/browser/my-code.cjs    (server: tools/test-server.sh start)

const { BASE, OUT, DUO_OPEN, launch, page, menu, check, done, until, gameReady } = require('../lib/browser.cjs');

(async () => {
  let srv;
  try {
    const { startServer } = await import('../lib/platform-server.mjs');
    srv = await startServer({ env: { RATE_CODES: '500' } });
  } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }
  const b = await launch();
  const q = `server=${encodeURIComponent(srv.url)}`;
  const cloud = (P, src, arg) => P.p.evaluate(async ([src, arg]) => {
    const { cloud } = await import('/kit/vault-cloud.js'), { vault } = await import('/kit/vault.js');
    return new Function('cloud', 'vault', 'arg', `return (async () => { ${src} })()`)(cloud, vault, arg);
  }, [src, arg]);
  const card = (P) => P.p.evaluate(() => { const s = document.querySelector('.fa-share:not([hidden])'); return s ? s.innerText.replace(/\s+/g, ' ') : ''; }).catch(() => '');
  const words = (P) => until(() => P.p.evaluate(() => document.querySelector('.fa-share:not([hidden]) .fa-sh-words')?.textContent || null), 8000);
  const pill = (P, re) => until(() => P.p.evaluate((re) => new RegExp(re).test(document.getElementById('fa-notices')?.innerText || ''), re), 8000);
  const press = (P, label) => P.p.locator(`button:visible:has-text("${label}")`).first().click({ timeout: 4000 });
  const shut = (P) => P.p.evaluate(() => { for (let i = 0; i < 4; i++) document.querySelector('.fa-share:not([hidden]) .fa-sh-close')?.click(); });
  const friends = (P) => cloud(P, 'return (await cloud.friends()).map((f) => f.name).sort().join()');
  const type = async (P, code) => { await press(P, '⌖ Scan'); await P.p.locator('.fa-share .fa-textbox-input').fill(code); await P.p.keyboard.press('Enter'); };
  // how a card looks: its line, its fill
  const look = (P) => P.p.evaluate(() => { const c = getComputedStyle(document.querySelector('.fa-share:not([hidden]) .fa-sh-card')); return `${c.borderTopStyle} ${c.borderTopColor} ${c.backgroundColor}`; });
  const errors = (P) => P.p.errors.filter((e) => !/status of 40[49]/.test(e));      // (codes that don't work, on purpose)
  async function phone(name, vp = { width: 390, height: 844 }, o = {}) {
    const P = await page(b, vp, o);
    await P.p.goto(`${BASE}index.html?${q}`);
    await until(() => card(P).then((t) => /Welcome/.test(t)), 15000);
    await cloud(P, 'await cloud.setName(arg); await cloud.syncNow();', name);
    await shut(P);
    return P;
  }
  try {
    const A = await phone('Ann'), B = await phone('Bob');
    // ---------------------------------------------------------------- My code
    await press(A, 'My code');
    const code = await words(A), said = await card(A);
    check('My code: five words, "Add me as a friend", and that it joins no game', code?.split('-').length === 5 && /Add me as a friend/i.test(said) && /doesn’t join a game/.test(said) && /Ann/.test(said), said);
    await A.p.screenshot({ path: `${OUT}/mycode-paper-light.png` });
    const pic = Buffer.from((await A.p.evaluate(() => document.querySelector('.fa-share .fa-qr').toDataURL('image/png'))).split(',')[1], 'base64');
    await press(B, '⌖ Scan');
    await B.p.setInputFiles('.fa-share .fa-sh-file', { name: 'code.png', mimeType: 'image/png', buffer: pic });
    check('scanned from a picture: "Added Ann" on one phone, no question', await pill(B, 'Added Ann') && !(await card(B)), await card(B));
    check('…"Added Bob" on the other', await pill(A, 'Added Bob'));
    check('…friends on both, still on the home screen', await friends(A) === 'Bob' && await friends(B) === 'Ann' && /index\.html/.test(B.p.url()));
    await type(B, code);
    check('…again: friends already', await pill(B, 'friends already'));

    // removed, then shown the code again
    await cloud(A, 'const f = (await cloud.friends())[0]; await cloud.removeFriend(f.id);');
    await type(B, code);
    check('removed: the code they had doesn’t bring them back', await until(async () => /isn’t active any more/.test(await card(B)), 6000) && await friends(A) === '', await card(B));
    await shut(B); await shut(A);
    await press(A, 'My code');
    const now = await words(A);
    await type(B, now);
    check('…shown My code after that: friends again', now !== code && await until(async () => (await friends(A)) === 'Bob', 8000) && await pill(B, 'Added Ann'));
    await press(A, 'New code'); await press(A, 'New code');
    const newer = await until(async () => { const w = await words(A); return w && w !== now && w; }, 6000);
    check('New code: asks, then a new one; friends stay', !!newer && await friends(A) === 'Bob', newer);
    await shut(A);
    await type(A, newer);
    check('your own code: said so', await until(async () => /your own code/.test(await card(A)), 6000), await card(A));
    await shut(A);

    // ---------------------------------------------------------------- the empty friends strip
    const C = await phone('Cat', DUO_OPEN, { duo: true, standalone: true, inner: 869 });
    const strip = await until(() => C.p.evaluate(() => { const t = document.getElementById('friends').innerText; return /No friends yet/.test(t) && t; }), 8000);
    check('no friends yet: the strip points to My code and Scan', /My code/.test(strip) && /Scan/.test(strip), strip);

    // ---------------------------------------------------------------- Invite: anyone in a world, and the setting
    const wid = await cloud(A, 'const id = crypto.randomUUID(); await vault.write("cragmoor", "world." + id, "meta", { name: "Misty Heath" }); await cloud.worldName("cragmoor", id, "Misty Heath"); await cloud.worldInfo("cragmoor", id); return id;');
    const inv = await cloud(A, 'return (await cloud.invite(arg)).code', wid);
    await cloud(B, 'await cloud.joinInvite(arg)', inv);
    const invite = async (P) => {
      await P.p.evaluate(async (wid) => {
        const { createShare } = await import('/kit/share.js'), { cloud } = await import('/kit/vault-cloud.js');
        (window.__sh ||= createShare({ cloud })).invite({ world: { space: 'cragmoor', id: wid, name: 'Misty Heath' } });
      }, wid);
      return P.p.waitForSelector('.fa-share:not([hidden]) .fa-sh-words', { timeout: 8000 }).then(() => card(P));
    };
    const owners = await invite(A), members = await invite(B);
    check('Invite says "Join my game", for the owner and for a friend in the world, with the same code', /Join my game/i.test(owners) && /Join my game/i.test(members) && owners.includes(inv) && members.includes(inv), members);
    check('…New code and playing while they’re away are the owner’s alone', /New code/.test(owners) && /play without me/.test(owners) && !/New code|play without me/.test(members), members);
    await A.p.screenshot({ path: `${OUT}/mycode-invite.png` });
    check('…a friend can’t remove anyone', await until(async () => /Ann/.test((await card(B)).split('everyone.')[1] || ''), 5000) && await B.p.evaluate(() => !document.querySelector('.fa-share .fa-sh-people button')), await card(B));
    // the two cards never look alike
    for (const theme of ['paper', 'classic']) for (const scheme of ['light', 'dark']) {
      await A.p.evaluate(async (t) => (await import('/kit/theme.js')).setTheme(t), theme);
      await A.p.evaluate(async (s) => (await import('/kit/theme.js')).setShade(s), scheme);
      await A.p.evaluate(() => window.__sh.close());
      await invite(A); const one = await look(A);
      await A.p.evaluate(() => { window.__sh.close(); window.__sh.myCode(); }); await words(A); const two = await look(A);
      await A.p.screenshot({ path: `${OUT}/mycode-${theme}-${scheme}.png` });
      check(`${theme}, ${scheme}: Invite and My code don’t look alike`, one !== two, `${one} / ${two}`);
    }
    await A.p.evaluate(() => window.__sh.close()); await B.p.evaluate(() => window.__sh.close());
    // the setting off: in, and nobody added
    await cloud(C, 'await cloud.setPrefs({ auto_friends: false });');
    const got = await cloud(C, 'const w = await cloud.joinInvite(arg); return { role: w.role, added: w.added };', inv);
    check('"Add people I play with" off: they join, and nobody is added', got.role === 'member' && !got.added && await friends(C) === '', JSON.stringify(got));

    // ---------------------------------------------------------------- the first code opened as a link asks once
    await C.p.goto('about:blank'); await C.p.goto(`${BASE}index.html?${q}#f=${newer}`);
    check('My code opened as a link: one question', await until(async () => /Add Ann as a friend\?/.test(await card(C)), 10000), await card(C));
    await C.p.locator('.fa-share button.main').click();
    check('…then friends, even with the setting off (that’s about playing)', await pill(C, 'Added Ann') && await friends(C) === 'Ann');
    // a game's pause menu: Invite is there for a world, My code is not
    await C.p.goto(`${BASE}play.html?g=snake&${q}`); await gameReady(C.p); await C.p.keyboard.press('Escape');
    const m = await until(async () => { const t = await menu(C.p); return /Scan code/.test(t || '') && t; }, 8000);
    check('in a game: no My code', !!m && !/My code/.test(m), m);
    check('no errors', ![A, B, C].some((P) => errors(P).length), [A, B, C].flatMap(errors).join('; ').slice(0, 300));
  } catch (e) { check('the test ran to its end', false, e.stack.slice(0, 500)); }
  await b.close();
  await srv.stop();
  done();
})();
