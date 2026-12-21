// Who you are, sharing and friends in a real browser, against the real platform server (lib/platform-server.mjs;
// needs uv), on the open Duo, the outer screen and a computer: the first launch says hello and lets you change
// your name; the home screen's My code (the FRIEND card: QR and five words, Copy and Share, none of the private
// words) and Scan (a private code gets a strong warning, a friend code "Add Ann as a friend?") (no camera here: the
// box under it takes typed codes; not a code says so; an invite gets "Join Misty Heath, Bob's world?", then
// "You're in"); a friend online shows in the strip at the top with the game, the world and Join; a friend's
// ask to join shows Yes / No; Settings → Your player (name, colour and picture, devices, friends and their
// two options); a game's pause menu has My QR code and Scan code in the same place, and its player card opens
// over the game. Screenshots: out/people-<layout>-*.png.
//
//   node tools/tests/browser/people.cjs       (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, gameReady, until, frame } = require('../lib/browser.cjs');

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
  const { startServer } = await import('../lib/platform-server.mjs');
  let srv;
  try { srv = await startServer({ env: { RATE_CODES: '500', RATE_FRIEND_ADD: '500' } }); } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); return; }
  const api = async (token, method, p, body) => {
    const r = await fetch(srv.url + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return r.json();
  };
  const b = await launch();
  const sockets = [];
  try {
    for (const [name, vp, o] of LAYOUTS) {
      const shot = (p, what) => p.screenshot({ path: path.join(OUT, `people-${name}-${what}.png`) });
      // Bob, a friend on another phone (the server's API directly), with a world
      const bob = await api(null, 'POST', '/api/players', { name: 'Bob', label: 'Phone' });
      const { world } = await api(bob.token, 'POST', '/api/worlds', { game: 'cragmoor', name: 'Misty Heath' });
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
      check(`${name}: with no friends the strip says "No friends yet" and how to add them`, !!empty && /My code/.test(empty) && /Scan/.test(empty) && /added automatically/.test(empty), empty);
      // ---------------------------------------------------------------- the saved / synced dot beside the buttons
      check(`${name}: the save status dot sits beside My code and Scan`, await p.evaluate(() => !!document.querySelector('#people-btns .status-dot') && !!document.querySelector('#people-btns .people-btn')));
      // the page never gets wider than the screen, and the row of buttons scrolls sideways so every button can be reached
      check(`${name}: the home page fits the screen width`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && document.body.scrollWidth <= innerWidth + 1));
      check(`${name}: every header button can be reached (the row scrolls sideways)`, await p.evaluate(() => {
        const row = document.getElementById('people-btns'); row.scrollLeft = row.scrollWidth;
        const gear = row.querySelector('.icon-link').getBoundingClientRect(), box = row.getBoundingClientRect();
        row.scrollLeft = 0;
        const first = row.firstElementChild.getBoundingClientRect();
        return gear.right <= box.right + 1 && first.left >= box.left - 1 && getComputedStyle(row).overflowX === 'auto';
      }));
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

      // ---------------------------------------------------------------- My code
      check(`${name}: the home screen has My code and Scan`, (await text(p, '#people-btns'))?.includes('My code') && (await text(p, '#people-btns')).includes('Scan'));
      await p.evaluate(() => { window.__shared = null; navigator.share = async (d) => { window.__shared = d; }; });
      await click(p, '.people-btn', '▦');
      const words = await until(() => text(p, '.fa-sh-player .fa-sh-words'));
      check(`${name}: My code: the friend card with a QR and five words`, words?.split('-').length === 5 && await p.evaluate(() => !!document.querySelector('.fa-sh-player canvas.fa-qr')), words);
      const card1 = await text(p, '.fa-sh-player');
      check(`${name}: …says it is safe to share, with Copy and Share`, /Friend code: safe to share\. It only lets people add you as a friend\./.test(card1 || '') && /Ann/.test(card1 || ''), card1);
      check(`${name}: …inside the screen`, await fits(p));
      await shot(p, 'friend-card');
      const priv = await p.evaluate(async () => (await import('/kit/vault-cloud.js')).cloud.playerCode());
      const privWords = priv.split('-');
      check(`${name}: …none of the private code's words appear on the card (a Share button would only carry the friend link)`, !(await p.evaluate((w) => { const t = document.querySelector('.fa-share').innerText.toLowerCase(); return w.every((x) => t.includes(x)); }, privWords)) && !(card1 || '').includes(priv));
      check(`${name}: Copy and Share buttons are on the card`, await p.evaluate(() => { const t = [...document.querySelectorAll('.fa-sh-player button')].map((b) => b.textContent); return t.includes('Copy') && t.includes('Share'); }));
      await click(p, '.fa-sh-player button', 'Share');
      const sharedData = await until(() => p.evaluate(() => window.__shared));
      check(`${name}: Share offers "Add me as a friend on Fold Arcade: <link>" and nothing private`, !!sharedData && /^Add me as a friend on Fold Arcade: https:\/\/andrewbeers\.me\/fold-arcade\/#f=[a-z]+(-[a-z]+){4}$/.test(sharedData.text) && !JSON.stringify(sharedData).includes(priv), JSON.stringify(sharedData));
      await click(p, '.fa-share button', 'Done');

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
      await p.fill('.fa-share .fa-textbox-input', invite.code.toUpperCase().replace(/-/g, ' '));
      await p.press('.fa-share .fa-textbox-input', 'Enter');
      const ask = await until(() => text(p, '.fa-share .fa-sh-title').then((t) => (/^Join/.test(t) ? t : null)));
      check(`${name}: an invite: one confirm card, "Join Misty Heath, Bob’s world?"`, ask === 'Join Misty Heath, Bob’s world?', ask);
      check(`${name}: …inside the screen`, await fits(p));
      await shot(p, 'confirm');
      await click(p, '.fa-share button', 'Join');
      const inn = await until(() => text(p, '.fa-share .fa-sh-title').then((t) => (/You’re in/.test(t) ? t : null)));
      check(`${name}: …Join: "You’re in Misty Heath" with Play now`, !!inn && (await text(p, '.fa-share .fa-sh-row')).includes('Play now'), inn);
      await shot(p, 'joined');
      await click(p, '.fa-share button', 'Later');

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
      await p.setInputFiles('.fa-share .fa-sh-file', { name: 'code.png', mimeType: 'image/png', buffer: await pic(`https://andrewbeers.me/fold-arcade/#w=${invite.code}`) });
      const fromPic = await until(() => text(p, '.fa-share .fa-sh-title').then((t) => (t && !/Scan a code/.test(t) && !/Checking/.test(t) ? t : null)));
      check(`${name}: a picture of an invite QR gets the confirm card, read on the device`, !!fromPic && !/not a Fold Arcade/.test(fromPic), fromPic);
      await click(p, '.fa-share button', 'Cancel') || await click(p, '.fa-share button', 'Try again') || await click(p, '.fa-share button', 'OK');
      await until(() => p.evaluate(() => document.querySelector('.fa-share').hidden));

      // ---------------------------------------------------------------- scanning a private code, a friend code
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

      const cy = await api(null, 'POST', '/api/players', { name: 'Cy', label: 'Phone' });
      const cyFriend = (await api(cy.token, 'GET', '/api/me/friend-code')).code;
      await typeCode(`https://andrewbeers.me/fold-arcade/#f=${cyFriend}`);
      const addT = await until(() => text(p, '.fa-share .fa-sh-title').then((t) => (/^Add Cy/.test(t || '') ? t : null)));
      check(`${name}: a friend code (link): "Add Cy as a friend?"`, addT === 'Add Cy as a friend?', addT);
      check(`${name}: …nothing added until yes`, !(await api(cy.token, 'GET', '/api/me/friends')).friends.some((f) => f.name === 'Ann'));
      await shot(p, 'friend-confirm');
      await click(p, '.fa-share button', 'Add friend');
      const added = await until(() => text(p, '.fa-share .fa-sh-title').then((t) => (/are friends/.test(t || '') ? t : null)));
      check(`${name}: …yes: they are friends`, !!added && (await api(cy.token, 'GET', '/api/me/friends')).friends.some((f) => f.name === 'Ann'), added);
      await click(p, '.fa-share button', 'OK');
      const dee = await api(null, 'POST', '/api/players', { name: 'Dee', label: 'Phone' });
      const deeFriend = (await api(dee.token, 'GET', '/api/me/friend-code')).code;
      await typeCode(deeFriend.toUpperCase().replace(/-/g, ' '));
      const typed = await until(() => text(p, '.fa-share .fa-sh-title').then((t) => (/^Add Dee/.test(t || '') ? t : null)));
      check(`${name}: a friend code typed as plain words reads the same`, !!typed, typed);
      await click(p, '.fa-share button', 'Cancel');
      await click(p, '.people-btn', '⌖');
      await until(() => p.evaluate(() => !!document.querySelector('.fa-share .fa-sh-file')));
      await p.setInputFiles('.fa-share .fa-sh-file', { name: 'friend.png', mimeType: 'image/png', buffer: await pic(`https://andrewbeers.me/fold-arcade/#f=${deeFriend}`) });
      const picF = await until(() => text(p, '.fa-share .fa-sh-title').then((t) => (/^Add Dee/.test(t || '') ? t : null)));
      check(`${name}: a picture of a friend code gets "Add Dee as a friend?"`, !!picF, picF);
      await click(p, '.fa-share button', 'Cancel');
      await until(() => p.evaluate(() => document.querySelector('.fa-share').hidden));

      // ---------------------------------------------------------------- the friends strip
      const ws = new WebSocket(srv.url.replace('http', 'ws') + '/ws');
      sockets.push(ws);
      await new Promise((r) => { ws.onopen = r; });
      ws.send(JSON.stringify({ t: 'hello', token: bob.token }));
      await new Promise((r) => setTimeout(r, 300));
      ws.send(JSON.stringify({ t: 'status', game: 'cragmoor', detail: 'Misty Heath' }));
      ws.send(JSON.stringify({ t: 'enter', world: world.id }));
      const strip = await until(() => text(p, '#friends').then((t) => (t && t.includes('Bob') && t.includes('Join') ? t : null)), 12000);
      check(`${name}: a friend online at the top: Bob · Cragmoor · Misty Heath · Join`, !!strip && strip.includes('Cragmoor · Misty Heath'), strip);
      const above = await p.evaluate(() => document.getElementById('friends').getBoundingClientRect().top < document.getElementById('games').getBoundingClientRect().top);
      check(`${name}: …above the games`, above);
      await shot(p, 'friends');

      // a friend asks to join a world of Ann's
      const annWorld = await p.evaluate(async () => { const { cloud } = await import('/kit/vault-cloud.js'); return (await cloud.request('POST', '/api/worlds', { game: 'cragmoor', name: 'Amber Fen' })).world.id; });
      await api(bob.token, 'POST', '/api/asks', { world: annWorld });
      const askCard = await until(() => text(p, '.fa-share .fa-sh-title').then((t) => (/asks to join/.test(t) ? t : null)), 8000);
      check(`${name}: a friend’s ask: "Bob asks to join Amber Fen" with Yes / No`, askCard === 'Bob asks to join Amber Fen' && (await text(p, '.fa-share .fa-sh-row')) === 'Yes No', askCard);
      await shot(p, 'ask');
      await click(p, '.fa-share button', 'Yes');
      check(`${name}: …Yes: Bob is in`, await until(async () => (await api(bob.token, 'GET', '/api/worlds')).worlds.some((w) => w.id === annWorld)));

      // ---------------------------------------------------------------- Settings → Your player
      await p.goto(`${BASE}settings.html`);
      const sect = await until(() => text(p, '#player-section').then((t) => (t && t.includes('Bob') ? t : null)), 10000);
      check(`${name}: Settings → Your player: name, card, devices, friends and their two options`, !!sect && ['My friend code', 'New friend code', 'Sign in on another device (private)', 'Never share this. Anyone with it can play as you and use your saves.', 'Show my private code', 'Reset private code', 'Your devices', 'this one', 'Add players I play with', 'Show me online', 'Bob'].every((w) => sect.toLowerCase().includes(w.toLowerCase())), sect?.slice(0, 200));
      // ---- the private code: hidden, guarded, no Share, auto-hides
      const secText = () => p.evaluate(() => document.getElementById('player-section').innerText.toLowerCase());
      const privCode = await p.evaluate(async () => (await import('/kit/vault-cloud.js')).cloud.playerCode());
      check(`${name}: the private code is hidden by default (no QR, none of its words)`, !(await secText()).includes(privCode.split('-').slice(0, 3).join('-')) && await p.evaluate(() => !document.querySelector('#player-section canvas')));
      check(`${name}: …a red lock marks its section`, await p.evaluate(() => { const h = document.querySelector('.fa-priv-h'); return !!h && h.textContent.includes('🔒') && getComputedStyle(h).color.startsWith('rgb(255'); }));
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
      // New friend code (confirm first): the old one stops working
      const oldFc = await p.evaluate(async () => (await import('/kit/vault-cloud.js')).cloud.friendCode());
      await click(p, '#player-section button', 'New friend code');
      await until(() => text(p, '#player-section .fa-priv-ask'));
      await p.evaluate(() => { [...document.querySelectorAll('#player-section .fa-priv-ask button')].find((b) => b.textContent.trim() === 'New friend code')?.click(); });
      check(`${name}: Settings → New friend code (after a confirm) replaces the code`, await until(async () => (await p.evaluate(async () => (await import('/kit/vault-cloud.js')).cloud.friendCode())) !== oldFc));
      await p.evaluate(() => [...document.querySelectorAll('.icon-btn')].find((x) => x.textContent === '🦉')?.click());
      check(`${name}: …picking a picture changes it`, await until(() => p.evaluate(async () => (await import('/kit/vault-cloud.js')).cloud.player()?.icon === 'owl')));
      // the name box has a Save button that fits on screen; Save changes the name and the pill says "Saved"
      const sv = await p.evaluate(() => { const b = document.querySelector('.save-btn')?.getBoundingClientRect(); return b ? { ok: b.right <= innerWidth && b.x >= 0 && b.width > 40, t: document.querySelector('.save-btn').textContent } : null; });
      check(`${name}: the name box has a Save button that fits`, sv?.ok && sv.t === 'Save', JSON.stringify(sv));
      await p.evaluate(() => document.querySelectorAll('.fa-notice-close').forEach((x) => x.click()));
      await p.fill('.player-name input', 'Annie'); await p.click('.save-btn');
      check(`${name}: …Save changes the name and the pill says Saved`, await until(async () => (await p.evaluate(async () => (await import('/kit/vault-cloud.js')).cloud.player()?.name)) === 'Annie' && (await p.evaluate(() => [...document.querySelectorAll('.fa-notice:not(.out) .fa-notice-text')].some((n) => n.textContent === 'Saved')))), await p.evaluate(() => [...document.querySelectorAll('.fa-notice-text')].map((n) => n.textContent).join(' | ')));
      await shot(p, 'settings');
      check(`${name}: Settings has Two-phone play, off until switched on`, await p.evaluate(() => document.getElementById('localplay')?.checked === false));
      await p.evaluate(() => document.getElementById('localplay').click());
      check(`${name}: …switching it on is kept`, await until(() => p.evaluate(async () => (await import('/kit/storage.js')).settings.get('localPlay') === true)));

      // ---------------------------------------------------------------- a game's pause menu
      await p.goto(`${BASE}play.html?g=snake`);
      await gameReady(p);
      await p.keyboard.press('Escape'); await frame(p);
      const m = await until(() => p.evaluate(() => { const e = document.getElementById('fa-menu'); return e && !e.hidden ? e.innerText : null; }));
      check(`${name}: the pause menu has My QR code and Scan code`, /My QR code/.test(m || '') && /Scan code/.test(m || ''), m?.replace(/\n+/g, ' | '));
      await p.evaluate(() => { navigator.share = async () => {}; });
      await p.evaluate(() => [...document.querySelectorAll('#fa-menu button')].find((x) => x.textContent.includes('My QR code'))?.click());
      const card = await until(() => text(p, '.fa-sh-player .fa-sh-words'));
      check(`${name}: …My QR code over the game: the friend card (five words)`, card?.split('-').length === 5);
      const gameCard = await text(p, '.fa-sh-player');
      check(`${name}: …with the safe-to-share line, Copy and Share, and none of the private words`, /Friend code: safe to share\. It only lets people add you as a friend\./.test(gameCard || '') && !(await p.evaluate((w) => w.every((x) => document.querySelector('.fa-share').innerText.toLowerCase().includes(x)), privWords)) && await p.evaluate(() => { const t = [...document.querySelectorAll('.fa-sh-player button')].map((b) => b.textContent); return t.includes('Copy') && t.includes('Share'); }), gameCard);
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
    }
  } catch (e) {
    check('no surprises', false, e.stack);
  } finally {
    for (const s of sockets) try { s.close(); } catch { /* closed */ }
    await b.close();
    await srv.stop();
  }
  done();
})();
