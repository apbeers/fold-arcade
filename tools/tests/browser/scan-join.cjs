// Scan a friend's invite and be in the game: no questions. Real pages against the platform server started here (needs
// uv). Each phone that scans has never opened the arcade before; its camera is a stand-in stream showing the code's
// QR, read by the arcade's own scanner. From the moment the camera sees the code nothing is tapped: Cragmoor with the
// friend in it, Cragmoor with nobody there, and Kart Rally's lobby. Also the problems that do stop you: one plain
// sentence each. Screenshots: out/scan-*.png.
//
//   node tools/tests/browser/scan-join.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, until } = require('../lib/browser.cjs');

(async () => {
  let srv;
  try {
    const { startServer } = await import('../lib/platform-server.mjs');
    srv = await startServer({ env: { RATE_CODES: '500' } });
  } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }
  const server = encodeURIComponent(srv.url);
  const b = await launch({ gl: true });
  const PHONE = { width: 390, height: 844 };
  const shot = (P, what) => P.p.screenshot({ path: path.join(OUT, `scan-${what}.png`) });
  const dbg = (P, src) => P.p.evaluate(async (src) => new Function('d', src)((await import('/games/cragmoor/game.js'))._debug), src).catch(() => null);
  const title = (P) => P.p.evaluate(() => document.querySelector('.fa-share:not([hidden]) .fa-sh-panel')?.innerText.replace(/\s+/g, ' ').trim() || '').catch(() => '');
  const api = async (P, method, url, body) => P.p.evaluate(async ([m, u, d]) => (await import('/kit/vault-cloud.js')).cloud.request(m, u, d), [method, url, body]);

  // A phone that has never been here, at the scanner, its camera seeing nothing yet. Taps are counted from then on.
  async function freshPhone(slow = 0) {
    const P = await page(b, PHONE, { draws: 'asked', low: true });
    await P.p.addInitScript((slow) => {
      const real = window.fetch;                 // slow: the game takes a while to download
      if (slow) window.fetch = async (u, o) => { if (/games\/cragmoor\/.*check=/.test(String(u))) await new Promise((r) => setTimeout(r, slow)); return real(u, o); };
      addEventListener('pointerdown', () => { sessionStorage.taps = 1 + Number(sessionStorage.taps || 0); }, true);
      addEventListener('keydown', () => { sessionStorage.taps = 1 + Number(sessionStorage.taps || 0); }, true);
      // every screen of the share panel, as the page itself sees it (one that comes and goes between two looks counts)
      new MutationObserver(() => {
        const t = document.querySelector('.fa-share:not([hidden]) .fa-sh-panel')?.innerText.replace(/\s+/g, ' ').trim(), seen = JSON.parse(sessionStorage.seen || '[]');
        if (t && !seen.includes(t)) { seen.push(t); sessionStorage.seen = JSON.stringify(seen); }
      }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
      const c = document.createElement('canvas'); c.width = c.height = 480;
      const g = c.getContext('2d');
      window.__camera = null;
      setInterval(() => { g.fillStyle = '#ddd'; g.fillRect(0, 0, 480, 480); if (window.__camera) g.drawImage(window.__camera, 90, 90, 300, 300); }, 60);
      const devices = navigator.mediaDevices || {};
      devices.getUserMedia = async () => c.captureStream(15);
      if (!navigator.mediaDevices) Object.defineProperty(navigator, 'mediaDevices', { value: devices });
    }, slow);
    await P.p.goto(`${BASE}index.html?server=${server}`);
    await P.p.click('.fa-share button:has-text("That’s me")', { timeout: 15000 });
    await P.p.click('.people-btn:has-text("Scan")');
    await P.p.waitForFunction(() => document.querySelector('.fa-sh-video')?.videoWidth > 0, null, { timeout: 8000 });
    return P;
  }
  const see = (P, code) => P.p.evaluate(async (t) => {
    const { qrCanvas } = await import('/kit/qr.js');
    sessionStorage.taps = 0; delete sessionStorage.seen;
    window.__camera = qrCanvas(`https://andrewbeers.me/fold-arcade/#w=${t}`, { px: 6 });
  }, code);
  const taps = (P) => P.p.evaluate(() => Number(sessionStorage.taps));
  const notices = (P) => P.p.evaluate(async () => (await import('/kit/notice.js')).notices()).catch(() => []);
  // Every screen that comes by on the way (the share panel's words, then the notices)
  async function watch(P, until_, ms) {
    const seen = new Set(), said = new Set(), end = Date.now() + ms;
    let ok = false, shown = false;
    while (Date.now() < end && !(ok = await until_())) {
      const t = await title(P);
      if (t && !seen.has(t.replace(/\d+/g, '#'))) { seen.add(t.replace(/\d+/g, '#')); if (/Getting/.test(t) && !shown) { shown = true; await shot(P, 'joining').catch(() => {}); } }
      for (const n of await notices(P)) said.add(n);
      await new Promise((r) => setTimeout(r, 80));
    }
    for (const t of JSON.parse(await P.p.evaluate(() => sessionStorage.seen || '[]').catch(() => '[]'))) if (!seen.has(t.replace(/\d+/g, '#'))) seen.add(t.replace(/\d+/g, '#'));
    return { ok, seen: [...seen], said: [...said] };
  }

  try {
    // ---------------------------------------------------------------- the friend, playing their world
    const A = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, draws: 'asked', low: true });
    await A.p.goto(`${BASE}play.html?g=cragmoor&server=${server}`);
    await until(() => dbg(A, 'return !!d.S && !!d.world'), 20000);
    await dbg(A, 'Object.assign(d.force, { shaders: false, shadows: false, view: 3 });');
    for (let i = 0; i < 4 && (await dbg(A, 'return d.S.phase')) === 'title'; i++) { await A.p.keyboard.press('z'); await A.p.waitForTimeout(500); }
    const playing = (P) => dbg(P, 'return d.S.phase === "play" && !d.S.player.frozen && !d.S.ui && !!d.S.worldId');
    check('the friend is playing a world', await until(() => playing(A), 120000, 500));
    await dbg(A, 'd.T.goOnline(); return 1');
    await until(async () => (await dbg(A, 'return d.T.role')) === 'host', 30000, 250);
    const id = await dbg(A, 'return d.T.online');
    const code = (await api(A, 'GET', `/api/worlds/${id}/invite`)).invite.code;

    // ---------------------------------------------------------------- Cragmoor, the friend in it
    const B = await freshPhone();
    await shot(B, 'scanner');
    await see(B, code);
    const joined = async () => (await dbg(B, 'return !!d.T?.welcomed')) && (await playing(B));
    const way = await watch(B, joined, 150000);
    check('Cragmoor: scanned on a brand-new phone, and playing', way.ok, JSON.stringify({ way: way.seen, at: await dbg(B, 'return { p: d.S.phase, ui: d.S.ui, role: d.T.role, w: d.T.welcomed }'), url: B.p.url() }));
    check('…with no taps at all', (await taps(B)) === 0, String(await taps(B)));
    check('…the screens on the way ask nothing', way.seen.every((t) => !/\b(Cancel|Yes|No|OK|Try again|Join)\b(?!ing)/.test(t.replace(/^✕/, '')) || /^✕? ?Scan a code/.test(t)), JSON.stringify(way.seen));
    const apart = await dbg(B, 'const o = d.S.others[0], p = d.S.player; return o ? Math.hypot(o.x - p.x, o.z - p.z) : null');
    check('…next to the friend', apart != null && apart < 6, String(apart));
    const pill = await until(() => B.p.evaluate(() => [...document.querySelectorAll('#fa-notices .fa-notice-text')].map((n) => n.textContent).find((t) => /^Added /.test(t))), 6000);
    const friends = (await api(B, 'GET', '/api/me/friends')).friends;
    check('…and they’re friends now', friends.length === 1, `${pill} ${friends.map((f) => f.name)}`);
    await B.p.waitForTimeout(1500); await shot(B, 'cragmoor');
    check('no errors', !B.p.errors.length, B.p.errors.join('; '));
    await B.ctx.close();

    // ---------------------------------------------------------------- Cragmoor, nobody there: in all the same
    await dbg(A, 'd.T.end("bye"); return 1');
    await until(() => dbg(A, 'return !d.T.s'), 10000);
    await A.p.keyboard.press('Escape');            // (they pause: it's saved, and goes online)
    await A.p.waitForTimeout(1000);
    const up = await until(() => A.p.evaluate(async () => { const { vault } = await import('/kit/vault.js'); const c = vault.status().cloud; return c.state === 'ok' && !c.pending || (window.__st = JSON.stringify(c), false); }), 60000, 500);
    check('the friend’s world is online', !!up, await A.p.evaluate(() => window.__st));
    const C = await freshPhone(150);
    await see(C, code);
    const alone = await watch(C, async () => (await dbg(C, `return d.T.online === '${id}' && d.T.role === 'host'`)) && (await playing(C)), 150000);
    check('nobody in the world: straight in on your own, no taps', alone.ok && (await taps(C)) === 0, JSON.stringify({ way: alone, at: await dbg(C, 'return { p: d.S.phase, ui: d.S.ui, role: d.T.role, online: d.T.online }'), }));
    check('…its download was shown on the way', alone.seen.some((t) => /Joining .*… Getting Cragmoor first/.test(t)), JSON.stringify(alone.seen));
    await shot(C, 'cragmoor-alone');
    await C.ctx.close();

    // ---------------------------------------------------------------- what does stop you, said plainly, with a way back
    await A.p.waitForTimeout(1500);
    await api(A, 'PATCH', `/api/worlds/${id}`, { open_without_owner: false });
    const D = await freshPhone();
    await see(D, code);
    const words = () => D.p.evaluate(async () => { const n = (await import('/kit/notice.js')).notices().join(' | '); const s = await import('/games/cragmoor/game.js').then((m) => m._debug.S.notice?.text || '').catch(() => ''); return `${n} ${s}`; }).catch(() => '');
    const away = await until(async () => { const t = await words(); return /isn’t there now/.test(t) ? t : null; }, 60000);
    check('only with the owner, and they’re away: says so, on the game’s own menu', !!away && (await dbg(D, 'return d.S.phase')) === 'title', away || await words());
    await shot(D, 'owner-away');
    await D.ctx.close();
    await api(A, 'POST', `/api/worlds/${id}/invites/reset`);
    const E = await freshPhone();
    await see(E, code);
    const dead = await until(async () => { const t = await title(E); return /isn’t active any more/.test(t) ? t : null; }, 10000);
    check('a code that was replaced: says so, and Try again', !!dead && /Try again/.test(dead), dead);
    await shot(E, 'dead-code');
    await E.p.click('.fa-share button:has-text("Try again")');
    check('…which is the scanner again', await until(async () => /^✕? ?Scan a code/.test(await title(E)), 4000));
    await A.ctx.close();

    // ---------------------------------------------------------------- Kart Rally: the lobby
    const K = await page(b, PHONE, {});
    await K.p.goto(`${BASE}play.html?g=karts&server=${server}`);
    await K.p.waitForFunction(() => document.querySelector('.fa-frame button'), null, { timeout: 20000 });
    await K.p.locator('.fa-frame button', { hasText: 'Race friends' }).click();
    await K.p.locator('.fa-frame button', { hasText: 'Invite a friend' }).click();
    const race = await until(() => K.p.evaluate(() => document.querySelector('.fa-frame-words4')?.textContent), 15000);
    await see(E, race);
    const lobby = await watch(E, () => E.p.evaluate(() => /Waiting for .* to start/.test([...document.querySelectorAll('.fa-frame')].map((e) => e.innerText).join(' '))).catch(() => false), 60000);
    check('Kart Rally: scanned, and in the friend’s lobby with no taps', lobby.ok && (await taps(E)) === 0, JSON.stringify({ race, way: lobby.seen, url: E.p.url(), text: await E.p.evaluate(() => document.body.innerText.slice(0, 200)) }));
    await shot(E, 'karts');
    check('…the friend can start', await until(() => K.p.evaluate(() => /Start race/.test([...document.querySelectorAll('.fa-frame')].map((e) => e.innerText).join(' '))), 8000));
    await K.p.locator('.fa-frame button', { hasText: 'Start race' }).click();
    check('…and both race', await until(async () => (await Promise.all([K, E].map((P) => P.p.evaluate(() => ![...document.querySelectorAll('.fa-frame')].some((e) => e.getClientRects().length))))).every(Boolean), 10000));
    await shot(E, 'karts-race');
    check('no errors', ![...E.p.errors, ...K.p.errors].filter((e) => !/status of 40/.test(e)).length, [...E.p.errors, ...K.p.errors].join('; '));
  } catch (e) { check('no surprises', false, e.stack); }
  await b.close();
  await srv.stop();
  done();
})();
