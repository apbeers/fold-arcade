// Scan a friend's invite and be in the game: no questions. Real pages against the platform server started here (needs
// uv). Each phone that scans has never opened the arcade before; its camera is a stand-in stream showing the code's
// QR, read by the arcade's own scanner. From the moment the camera sees the code nothing is tapped: Cragmoor with the
// friend in it, and with nobody there. Also the problems that do stop you: one plain sentence each. Screenshots:
// out/scan-*.png.
//
//   node games/cragmoor/tests/scan-join.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, until } = require('../../../tools/tests/lib/browser.cjs');
const { scanner, title, api } = require('../../../tools/tests/lib/scan.cjs');

(async () => {
  let srv;
  try {
    const { startServer } = await import('../../../tools/tests/lib/platform-server.mjs');
    srv = await startServer({ env: { RATE_CODES: '500' } });
  } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }
  const server = encodeURIComponent(srv.url);
  const b = await launch({ gl: true });
  const shot = (P, what) => P.p.screenshot({ path: path.join(OUT, `scan-${what}.png`) });
  const dbg = (P, src) => P.p.evaluate(async (src) => new Function('d', src)((await import('/games/cragmoor/game.js'))._debug), src).catch(() => null);
  const { freshPhone, see, taps, watch } = scanner({ b, base: BASE, server, shot, o: { draws: 'asked', low: true } });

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
    await until(() => dbg(B, 'return d.S.others[0]?.y > -50'), 15000);       // (the friend's phone says where they are a moment after the join)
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
    const dead = await until(async () => { const t = await title(E); return /isn’t active any more/.test(t) ? t : null; }, 30000);
    check('a code that was replaced: says so, and Try again', !!dead && /Try again/.test(dead), dead);
    await shot(E, 'dead-code');
    await E.p.click('.fa-share button:has-text("Try again")');
    check('…which is the scanner again', await until(async () => /^✕? ?Scan a code/.test(await title(E)), 15000));
    await A.ctx.close();
  } catch (e) { check('no surprises', false, e.stack); }
  await b.close();
  await srv.stop();
  done();
})();
