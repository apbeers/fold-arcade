// Who you are, sharing and friends in a real browser, against the real platform server (lib/platform-server.mjs;
// needs uv), on the open Duo, the outer screen and a computer: the first launch says hello and lets you change
// your name; the home screen's Scan (no camera here: the box under it takes typed codes, and a picture of a code
// works; not a code says so; a friend's code that isn't active says so (My code itself: my-code.cjs); a private code gets a strong
// warning; an invite goes straight into the game, "Added Bob" said there; the same invite opened as a link asks
// once); a friend online shows in the strip at the top with the game, the world and Join; a friend's ask to join
// shows Yes / No; Settings → Your player (name, colour and picture, devices, friends and their two options); a
// game's pause menu has Scan code, which opens over the game. Screenshots: out/people-<layout>-*.png.
//
//   node kit/tests/people.cjs       (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, side, gameReady, until, frame, openFolds } = require('./lib/arcade.cjs');

const LAYOUTS = [
  ['phone', DUO_OPEN, { duo: true, standalone: true, inner: 869 }],
  ['outer', { width: 466, height: 596 }, { duo: true, standalone: true }],
  ['computer', { width: 1280, height: 800 }, { desktop: true }],
];
const text = (p, sel) => p.evaluate((s) => { const e = [...document.querySelectorAll(s)].find((x) => !x.closest('[hidden]')); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; }, sel);
const click = (p, sel, label) => p.evaluate(([s, l]) => {
  const b = [...document.querySelectorAll(s)].find((e) => !e.closest('[hidden]') && e.getClientRects().length && (!l || e.textContent.trim().startsWith(l)));
  if (!b) return false; b.click(); return true;
}, [sel, label]);
// panel inside the window (and below the status bar on phones)
const fits = (p) => p.evaluate(() => {
  const r = document.querySelector('.fa-share:not([hidden]) .fa-sh-panel')?.getBoundingClientRect();
  return !!r && r.x >= -1 && r.y >= -1 && r.right <= innerWidth + 1 && r.bottom <= Math.max(innerHeight, parseFloat(document.body.style.height) || 0) + 1;   // (the page is stretched over iOS's short-viewport band: see layoutHeight)
});

(async () => {
  const { startServer } = await import('../../tools/tests/lib/platform-server.mjs');
  let srv;
  try { srv = await startServer({ env: { RATE_CODES: '500' } }); } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); return; }
  const api = async (token, method, p, body) => {
    const r = await fetch(srv.url + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return r.json();
  };
  const b = await launch();
  const sockets = [];
  try {
    await side(LAYOUTS.map(([name, vp, o]) => async (check) => {
      const shot = (p, what) => p.screenshot({ path: path.join(OUT, `people-${name}-${what}.png`) });
      // Bob, a friend on another phone (the server's API directly), with a world
      const bob = await api(null, 'POST', '/api/players', { name: 'Bob', label: 'Phone' });
      const { world } = await api(bob.token, 'POST', '/api/worlds', { game: 'cube', name: 'Misty Heath' });
      const { invite } = await api(bob.token, 'GET', `/api/worlds/${world.id}/invite`);

      const { ctx, p } = await page(b, vp, o);
      await p.goto(`${BASE}index.html?server=${encodeURIComponent(srv.url)}`);
      // ---------------------------------------------------------------- first launch: hello
      const hello = await until(() => text(p, '.fa-share .fa-sh-title'), 12000);
      check(`${name}: the first launch says hello with your player`, /Welcome/.test(hello || ''), hello);
      await shot(p, 'hello');
      await p.fill('.fa-share .fa-textbox-input', 'Ann');
      await click(p, '.fa-share button', 'That’s me');
      check(`${name}: …and the name changes there`, await until(() => p.evaluate(async () => (await import('/kit/vault-cloud.js')).cloud.player()?.name === 'Ann')));

      // ---------------------------------------------------------------- the friends strip starts out showing how to add friends
      const empty = await until(() => text(p, '#friends').then((t) => (t && t.includes('No friends yet') ? t : null)), 8000);
      check(`${name}: with no friends the strip says "No friends yet" and how they come`, !!empty && /My code/.test(empty) && /Scan/.test(empty) && /play with/.test(empty), empty);
      // ---------------------------------------------------------------- the saved / synced dot beside the buttons
      check(`${name}: the save status dot sits beside Scan`, await p.evaluate(() => !!document.querySelector('#people-btns .status-dot') && !!document.querySelector('#people-btns .people-btn')));
      // the page never gets wider than the screen, (the header's own checks: home-header.cjs)
      check(`${name}: the home page fits the screen width`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && document.body.scrollWidth <= innerWidth + 1));
      await click(p, '.status-dot');
      const said = await until(() => p.evaluate(() => document.getElementById('fa-notices')?.innerText.trim() || null), 4000);
      check(`${name}: tapping the dot says what it means in words`, !!said && /saved|synced|offline/i.test(said), said);
      // a real tap on the pill (not a scripted click) closes it, and so does a real tap on its ✕
      await p.click('#fa-notices .fa-notice', { timeout: 3000 });
      check(`${name}: tapping the status pill closes it`, await until(() => p.evaluate(() => !document.querySelector('#fa-notices .fa-notice:not(.out)')), 3000));
      await click(p, '.status-dot');
      await until(() => p.evaluate(() => !!document.querySelector('#fa-notices .fa-notice:not(.out) .fa-notice-close')), 3000);
      await p.click('#fa-notices .fa-notice:not(.out) .fa-notice-close', { timeout: 3000 });
      check(`${name}: the pill's ✕ closes it`, await until(() => p.evaluate(() => !document.querySelector('#fa-notices .fa-notice:not(.out)')), 3000));

      check(`${name}: the home screen has My code and Scan`, /My code.*Scan/.test(await text(p, '#people-btns')));
      // ---------------------------------------------------------------- Scan
      await click(p, '.people-btn', '⌖');
      const camMsg = await until(() => p.evaluate(() => { const m = document.querySelector('.fa-sh-cammsg'); return m && /camera/i.test(m.textContent) && !/Starting/.test(m.textContent) ? m.textContent : null; }), 6000);
      check(`${name}: Scan: no camera here, so the box under it is the way`, !!camMsg && await p.evaluate(() => !!document.querySelector('.fa-share .fa-textbox-input')), camMsg);
      await shot(p, 'scan');
      await p.fill('.fa-share .fa-textbox-input', 'hello there');
      await p.press('.fa-share .fa-textbox-input', 'Enter');
      const bad = await until(() => text(p, '.fa-share .fa-sh-title').then((t) => (/not a Fold Arcade/.test(t) ? t : null)));
      check(`${name}: not a code: "That’s not a Fold Arcade code"`, !!bad, bad);
      await click(p, '.fa-share button', 'Try again');
      await until(() => p.evaluate(() => !!document.querySelector('.fa-share .fa-textbox-input')));
      await click(p, '.fa-share .fa-sh-close');
      const joinedIn = async () => (await api(bob.token, 'GET', `/api/worlds/${world.id}/members`)).members.some((m) => m.name === 'Ann');

      // ---------------------------------------------------------------- Scan from a picture: a screenshot of a code
      const pic = async (text) => Buffer.from((await p.evaluate(async (t) => { const { qrCanvas } = await import('/kit/qr.js'); return qrCanvas(t, { px: 6 }).toDataURL('image/png'); }, text)).split(',')[1], 'base64');
      const blank = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
      await click(p, '.people-btn', '⌖');
      await until(() => p.evaluate(() => !!document.querySelector('.fa-share .fa-sh-file')));
      await p.setInputFiles('.fa-share .fa-sh-file', { name: 'blank.png', mimeType: 'image/png', buffer: blank });
      const none = await until(() => text(p, '.fa-sh-picnote').then((t) => (/No QR code/.test(t || '') ? t : null)));
      check(`${name}: a picture with no code says so`, !!none, none);
      await p.setInputFiles('.fa-share .fa-sh-file', { name: 'text.png', mimeType: 'image/png', buffer: await pic('hello there') });
      const notFa = await until(() => text(p, '.fa-sh-picnote').then((t) => (/isn’t a Fold Arcade code/.test(t || '') ? t : null)));
      check(`${name}: a picture of some other QR code says it isn't ours`, !!notFa, notFa);
      await p.setInputFiles('.fa-share .fa-sh-file', { name: 'friend.png', mimeType: 'image/png', buffer: await pic('https://andrewbeers.me/fold-arcade/#f=otter-maple-ruby-cedar-owl') });
      const old = await until(() => text(p, '.fa-share .fa-sh-title').then((t) => (/didn’t work/.test(t || '') ? t : null)));
      check(`${name}: a friend's code that was replaced says it isn't active`, !!old && /isn’t active any more/.test(await text(p, '.fa-share')), old);
      check(`${name}: …inside the screen`, await fits(p));
      await shot(p, 'old-friend-code');
      await click(p, '.fa-share .fa-sh-close');
      if (!(await p.evaluate(() => document.querySelector('.fa-share').hidden))) await click(p, '.fa-share .fa-sh-close');

      // ---------------------------------------------------------------- scanning a private code
      const typeCode = async (code) => {
        await click(p, '.people-btn', '⌖');
        await until(() => p.evaluate(() => !!document.querySelector('.fa-share .fa-textbox-input')));
        await p.fill('.fa-share .fa-textbox-input', code);
        await p.press('.fa-share .fa-textbox-input', 'Enter');
      };
      await typeCode(`https://andrewbeers.me/fold-arcade/#p=${bob.code}`);
      const warnTitle = await until(() => text(p, '.fa-share .fa-sh-title').then((t) => (/private sign-in code/.test(t || '') ? t : null)));
      const warnText = await text(p, '.fa-share');
      check(`${name}: a private player code gets the strong warning card first`, !!warnTitle && /Continuing makes this \w+ become that player\. Only go on if it is YOUR code, from your other device\./.test(warnText || ''), warnText);
      check(`${name}: …nothing has happened yet (still Ann), and the card is inside the screen`, (await p.evaluate(async () => (await import('/kit/vault-cloud.js')).cloud.player()?.name)) === 'Ann' && await fits(p));
      await shot(p, 'private-warning');
      await click(p, '.fa-share button', 'Continue');
      const usual = await until(() => text(p, '.fa-share .fa-sh-title').then((t) => (/^Play as Bob/.test(t || '') ? t : null)));
      check(`${name}: …Continue shows the usual "Play as Bob" card (flow unchanged)`, !!usual, usual);
      await click(p, '.fa-share button', 'Cancel');
      await until(() => p.evaluate(() => document.querySelector('.fa-share').hidden));
      check(`${name}: …Cancel: still Ann`, (await p.evaluate(async () => (await import('/kit/vault-cloud.js')).cloud.player()?.name)) === 'Ann');

      // ---------------------------------------------------------------- an invite: a link asks once, a code goes straight in
      await p.goto('about:blank'); await p.goto(`${BASE}index.html#w=${invite.code}`);
      const ask = await until(() => text(p, '.fa-share .fa-sh-title').then((t) => (/^Join/.test(t || '') ? t : null)));
      check(`${name}: an invite opened as a link: one card, "Join Misty Heath, Bob’s world?"`, ask === 'Join Misty Heath, Bob’s world?', ask);
      check(`${name}: …inside the screen`, await fits(p));
      await shot(p, 'confirm');
      await click(p, '.fa-share button', 'Cancel');
      check(`${name}: …Cancel: not joined`, !(await joinedIn()));
      const inGame = () => p.url().includes(`play.html?g=cube&world=${world.id}&by=code`);
      await typeCode(invite.code.toUpperCase().replace(/-/g, ' '));
      check(`${name}: an invite typed as plain words: nothing asked, the game opens`, await until(async () => inGame(), 60000) && await joinedIn(), p.url());
      const pill = (re) => until(() => p.evaluate((s) => [...document.querySelectorAll('#fa-notices .fa-notice-text')].map((n) => n.textContent).find((t) => new RegExp(s).test(t)), re).catch(() => null), 20000);
      check(`${name}: …"Added Bob" there`, !!await pill('^Added Bob$'));
      await shot(p, 'added');
      await p.goto(`${BASE}index.html`);
      await until(() => p.evaluate(() => !!document.querySelector('.people-btn')));
      await click(p, '.people-btn', '⌖');
      await until(() => p.evaluate(() => !!document.querySelector('.fa-share .fa-sh-file')));
      await p.setInputFiles('.fa-share .fa-sh-file', { name: 'code.png', mimeType: 'image/png', buffer: await pic(`https://andrewbeers.me/fold-arcade/#w=${invite.code}`) });
      check(`${name}: …from a picture of it too`, await until(async () => inGame(), 60000), p.url());
      await p.goto(`${BASE}index.html`);
      await until(() => p.evaluate(() => !!document.querySelector('.people-btn')));

      // ---------------------------------------------------------------- the friends strip
      const ws = new WebSocket(srv.url.replace('http', 'ws') + '/ws');
      sockets.push(ws);
      await new Promise((r) => { ws.onopen = r; });
      ws.send(JSON.stringify({ t: 'hello', token: bob.token }));
      await new Promise((r) => setTimeout(r, 300));
      ws.send(JSON.stringify({ t: 'status', game: 'cube', detail: 'Misty Heath' }));
      ws.send(JSON.stringify({ t: 'enter', world: world.id }));
      const strip = await until(() => text(p, '#friends').then((t) => (t && t.includes('Bob') && t.includes('Join') ? t : null)), 12000);
      check(`${name}: a friend online at the top: Bob · Cube · Misty Heath · Join`, !!strip && strip.includes('Cube · Misty Heath'), strip);
      const above = await p.evaluate(() => document.getElementById('friends').getBoundingClientRect().top < document.getElementById('games').getBoundingClientRect().top);
      check(`${name}: …above the games`, above);
      await shot(p, 'friends');

      // a friend asks to join a world of Ann's
      const annWorld = await p.evaluate(async () => { const { cloud } = await import('/kit/vault-cloud.js'); return (await cloud.request('POST', '/api/worlds', { game: 'cube', name: 'Amber Fen' })).world.id; });
      await api(bob.token, 'POST', '/api/asks', { world: annWorld });
      const askCard = await until(() => text(p, '.fa-share .fa-sh-title').then((t) => (/asks to join/.test(t) ? t : null)), 8000);
      check(`${name}: a friend’s ask: "Bob asks to join Amber Fen" with Yes / No`, askCard === 'Bob asks to join Amber Fen' && (await text(p, '.fa-share .fa-sh-row')) === 'Yes No', askCard);
      await shot(p, 'ask');
      await click(p, '.fa-share button', 'Yes');
      check(`${name}: …Yes: Bob is in`, await until(async () => (await api(bob.token, 'GET', '/api/worlds')).worlds.some((w) => w.id === annWorld)));

      // ---------------------------------------------------------------- Settings → Your player
      await p.goto(`${BASE}settings.html`); await openFolds(p);
      const sect = await until(() => text(p, '#player-section').then((t) => (t && t.includes('Bob') ? t : null)), 10000);
      check(`${name}: Settings → Your player: name, card, devices, friends and their two options`, !!sect && ['Sign in on another device (private)', 'Never share this. Anyone with it can play as you and use your saves.', 'Show my private code', 'Reset private code', 'Your devices', 'this one', 'Add people I play with as friends', 'Show me online', 'Bob'].every((w) => sect.toLowerCase().includes(w.toLowerCase())) && !/My code/.test(sect), sect?.slice(0, 200));
      // ---- the private code: hidden, guarded, no Share, auto-hides
      const secText = () => p.evaluate(() => document.getElementById('player-section').innerText.toLowerCase());
      const privCode = await p.evaluate(async () => (await import('/kit/vault-cloud.js')).cloud.playerCode());
      check(`${name}: the private code is hidden by default (no QR, none of its words)`, !(await secText()).includes(privCode.split('-').slice(0, 3).join('-')) && await p.evaluate(() => !document.querySelector('#player-section canvas')));
      check(`${name}: …a red lock marks its section`, await p.evaluate(() => { const h = document.querySelector('.fa-priv-h'); return !!h && h.textContent.includes('🔒') && (([r, g, b]) => r > 150 && r > g * 1.3 && r > b * 1.3)(getComputedStyle(h).color.match(/\d+/g).map(Number)); }));
      await p.evaluate(() => { window.__timers = []; const st = window.setTimeout; window.setTimeout = (fn, ms, ...r) => { if (ms === 60000) window.__timers.push(fn); return st(fn, ms, ...r); }; });
      await click(p, '#player-section button', 'Show my private code');
      const ask1 = await until(() => text(p, '#player-section .fa-priv-ask'));
      check(`${name}: "Show my private code" asks first, and shows nothing yet`, /Show your private code\?/.test(ask1 || '') && !(await secText()).includes(privCode.split('-')[0] + '-' + privCode.split('-')[1] + '-' + privCode.split('-')[2]), ask1);
      await click(p, '#player-section button', 'Cancel');
      check(`${name}: …Cancel leaves it hidden`, !(await p.evaluate(() => !!document.querySelector('#player-section canvas'))));
      await click(p, '#player-section button', 'Show my private code');
      await click(p, '#player-section button', 'Show it');
      const shownWords = await until(() => text(p, '#player-section .fa-priv-words'));
      check(`${name}: …yes: the QR and six words show, marked private`, shownWords === privCode && await p.evaluate(() => !!document.querySelector('#player-section .fa-priv-show canvas')) && /Never share this/.test(await text(p, '#player-section .fa-priv-show')), shownWords);
      await shot(p, 'private-shown');
      check(`${name}: …no Share button anywhere in it`, await p.evaluate(() => ![...document.querySelectorAll('#player-section button')].some((b) => /share/i.test(b.textContent))));
      await p.evaluate(() => { window.__copied = null; try { navigator.clipboard.writeText = async (t) => { window.__copied = t; }; } catch { /* readonly */ } });
      await click(p, '#player-section .fa-priv-acts button', 'Copy');
      const ask2 = await until(() => text(p, '#player-section .fa-priv-ask'));
      check(`${name}: Copy asks "This code works like your password. Copy it?" first`, /works like your password\. Copy it\?/.test(ask2 || '') && (await p.evaluate(() => window.__copied)) === null, ask2);
      await click(p, '#player-section button', 'Cancel');
      await click(p, '#player-section button', 'Hide');
      check(`${name}: Hide puts it away`, !(await p.evaluate(() => !!document.querySelector('#player-section canvas'))) && !(await secText()).includes(privCode.split('-').slice(0, 3).join('-')));
      await click(p, '#player-section button', 'Show my private code'); await click(p, '#player-section button', 'Show it');
      await until(() => text(p, '#player-section .fa-priv-words'));
      await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
      check(`${name}: …it hides when the page goes to the background`, !(await p.evaluate(() => !!document.querySelector('#player-section canvas'))) && !(await secText()).includes(privCode.split('-').slice(0, 3).join('-')));
      await p.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
      await click(p, '#player-section button', 'Show my private code'); await click(p, '#player-section button', 'Show it');
      await until(() => text(p, '#player-section .fa-priv-words'));
      await p.evaluate(() => { for (const f of window.__timers) f(); });
      check(`${name}: …and by itself after 60 seconds`, !(await p.evaluate(() => !!document.querySelector('#player-section canvas'))) && (await p.evaluate(() => window.__timers.length)) >= 1);
      await p.evaluate(() => [...document.querySelectorAll('.icon-btn')].find((x) => x.textContent === '🦉')?.click());
      check(`${name}: …picking a picture changes it`, await until(() => p.evaluate(async () => (await import('/kit/vault-cloud.js')).cloud.player()?.icon === 'owl')));
      // the name box has a Save button that fits on screen; Save changes the name and the pill says "Saved"
      const sv = await p.evaluate(() => { const b = document.querySelector('.save-btn')?.getBoundingClientRect(); return b ? { ok: b.right <= innerWidth && b.x >= 0 && b.width > 40, t: document.querySelector('.save-btn').textContent } : null; });
      check(`${name}: the name box has a Save button that fits`, sv?.ok && sv.t === 'Save', JSON.stringify(sv));
      await p.evaluate(() => document.querySelectorAll('.fa-notice-close').forEach((x) => x.click()));
      const nextPicture = async () => { const was = await p.evaluate(async () => (await import('/kit/vault-cloud.js')).cloud.player()?.icon);
        await p.evaluate(() => [...document.querySelectorAll('.icon-btn')].find((x) => x.getAttribute('aria-pressed') !== 'true' && !x.classList.contains('on') && x.textContent !== '🦉')?.click());
        await until(() => p.evaluate(async (w) => (await import('/kit/vault-cloud.js')).cloud.player()?.icon !== w, was)); await p.waitForTimeout(100); };
      await p.evaluate(() => { const i = window.__box = document.querySelector('.player-name input'); i.focus(); i.select(); });
      await nextPicture();
      const sel = await p.evaluate(() => { const i = document.querySelector('.player-name input'); return { again: i !== window.__box, all: document.activeElement === i && i.value.length > 0 && i.selectionStart === 0 && i.selectionEnd === i.value.length }; });
      check(`${name}: the page draws itself again: what was selected in the name box still is`, sel.again && sel.all, JSON.stringify(sel));
      await p.evaluate(() => [...document.querySelectorAll('.icon-btn')].find((x) => x.textContent === '🦉')?.click());
      await until(() => p.evaluate(async () => (await import('/kit/vault-cloud.js')).cloud.player()?.icon === 'owl')); await p.waitForTimeout(100);
      await p.fill('.player-name input', 'Annie');
      await p.evaluate(() => [...document.querySelectorAll('.icon-btn')].find((x) => x.textContent !== '🦉')?.click());
      await until(() => p.evaluate(async () => (await import('/kit/vault-cloud.js')).cloud.player()?.icon !== 'owl'));
      await p.waitForTimeout(100);
      check(`${name}: a name being typed stays when the page draws itself again`, await p.inputValue('.player-name input') === 'Annie', await p.inputValue('.player-name input'));
      await p.click('.save-btn');
      check(`${name}: …Save changes the name and the pill says Saved`, await until(async () => (await p.evaluate(async () => (await import('/kit/vault-cloud.js')).cloud.player()?.name)) === 'Annie' && (await p.evaluate(() => [...document.querySelectorAll('.fa-notice:not(.out) .fa-notice-text')].some((n) => n.textContent === 'Saved')))), await p.evaluate(() => [...document.querySelectorAll('.fa-notice-text')].map((n) => n.textContent).join(' | ')));
      await shot(p, 'settings');
      check(`${name}: Settings has no Two-phone play switch (playing together is always online)`, await p.evaluate(() => !document.getElementById('localplay')));

      // ---------------------------------------------------------------- a game's pause menu
      await p.goto(`${BASE}play.html?g=dots`);
      await gameReady(p);
      await p.keyboard.press('Escape'); await frame(p);
      const m = await until(() => p.evaluate(() => { const e = document.getElementById('fa-menu'); return e && !e.hidden ? e.innerText : null; }));
      check(`${name}: the pause menu has Scan code, and not My code (that's the home screen's)`, !/My code/.test(m || '') && /Scan code/.test(m || ''), m?.replace(/\n+/g, ' | '));
      await p.evaluate(() => [...document.querySelectorAll('#fa-menu button')].find((x) => x.textContent.includes('Scan code'))?.click());
      check(`${name}: …it opens over the game`, await until(() => text(p, '.fa-share .fa-sh-title').then((t) => t === 'Scan a code')));
      check(`${name}: …inside the screen`, await fits(p));
      // on the open Duo the cards grow over the controller half (nothing cut off, the ✕ top-left, the pill clear)
      const grown = await p.evaluate(() => { const r = document.querySelector('.fa-share:not([hidden])').getBoundingClientRect(), g = document.getElementById('fa-game').getBoundingClientRect(), x = document.querySelector('.fa-share:not([hidden]) .fa-sh-close').getBoundingClientRect(), pn = document.querySelector('.fa-share:not([hidden]) .fa-sh-panel'); return { split: document.body.dataset.mode === 'split', over: r.height > g.height + 50, xLeft: x.x < innerWidth / 2, scrolls: pn.scrollHeight > pn.clientHeight + 1 }; });
      if (grown.split) check(`${name}: …the card grows over the controller half, ✕ at the left`, grown.over && grown.xLeft, JSON.stringify(grown));
      if (grown.split) check(`${name}: …and the whole card shows without scrolling`, !grown.scrolls, JSON.stringify(grown));
      await shot(p, 'game-card');
      await p.keyboard.press('Escape'); await frame(p);
      check(`${name}: …Esc goes back to the pause menu`, await until(() => p.evaluate(() => document.querySelector('.fa-share').hidden && !document.getElementById('fa-menu').hidden)));
      check(`${name}: no errors on the pages`, !p.errors.length, p.errors.join(' | '));
      ws.close();
      await ctx.close();
    }));
  } catch (e) {
    check('no surprises', false, e.stack);
  } finally {
    for (const s of sockets) try { s.close(); } catch { /* closed */ }
    await b.close();
    await srv.stop();
  }
  done();
})();
