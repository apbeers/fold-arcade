// Taking a world back to an earlier day, in a real browser against the real platform server. Cube plays a world of
// the player's own on this device while another device of theirs takes it back: the game says so, saves nothing more of
// the old one and opens it as it was then; so does a start of the app with the last save still in its slot. Then
// Settings → Earlier days: Choose a day, Restore, and the look on four screens: out/days-kit-<screen>.png.
//
//   node kit/tests/earlier-days.cjs       (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, until, openFolds } = require('./lib/arcade.cjs');
const SCREENS = [['duo-open', DUO_OPEN], ['duo-closed', { width: 466, height: 596 }], ['phone', { width: 390, height: 844 }], ['computer', { width: 1280, height: 800 }]];

(async () => {
  const { startServer } = await import('../../tools/tests/lib/platform-server.mjs');
  let srv;
  try { srv = await startServer({ env: { RATE_CODES: '500' } }); } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); return; }
  const b = await launch({ gl: true });
  const server = `server=${encodeURIComponent(srv.url)}`;
  try {
    const { p } = await page(b, DUO_OPEN, { duo: true });
    p.on('dialog', (d) => d.accept());
    const dbg = (src, a) => p.evaluate(async ([s, x]) => { const m = await import('/games/cube/game.js'); const AF = Object.getPrototypeOf(async () => {}).constructor; try { return await new AF('d', 'a', s)(m._debug, x); } catch (e) { return `ERR ${e.message}`; } }, [src, a]);
    const playing = () => until(() => dbg("return d.S && d.S.phase === 'play' ? 1 : null"), 60000, 200);
    const api = async (m, u, body) => { const token = await p.evaluate(async () => JSON.parse(localStorage.getItem('fa:platform/device/cloud') || 'null')?.v?.token).catch(() => null); const r = await fetch(srv.url + u, { method: m, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) }); return r.json(); };
    const sync = () => p.evaluate(async () => { await (await import('/kit/vault.js')).vault.idle(); await (await import('/kit/vault-cloud.js')).cloud.syncNow(); });
    await p.goto(`${BASE}play.html?g=cube&${server}`);
    await until(() => dbg('return d.S && d.S.listed ? 1 : null'), 60000, 300);
    await dbg('await d.create("Misty Heath"); return 1');
    await playing();
    const id = await dbg('return d.S.worldId');
    await dbg('d.S.day = 1; await d.stash(); return 1'); await sync();
    const { worlds } = await api('GET', '/api/worlds');
    const w = worlds.find((x) => x.game === 'cube');
    check('the world is online', !!w, JSON.stringify(worlds).slice(0, 200));
    // a point of day 2 (as an update would make), then day 9
    await p.evaluate(async (wid) => (await import('/kit/vault-cloud.js')).cloud.converting('cube', wid), id);
    await dbg('d.S.day = 8; await d.stash(); return 1'); await sync();
    const days = (await api('GET', `/api/worlds/${w.id}/points`)).points;
    check('there is a day to go back to', days?.length === 1, JSON.stringify(days));
    // the other device takes it back while it's played here (this one, not in the room, isn't known to be in it)
    await dbg('d.S.day = 9; return 1');
    const back = await api('POST', `/api/worlds/${w.id}/points/${days[0].id}/restore`);
    check('taken back from another device', back.ok === true, JSON.stringify(back));
    await sync();
    const told = await until(() => p.evaluate(() => (/This world went back/.test(document.body.innerText) ? 1 : null)), 10000);
    await p.screenshot({ path: path.join(OUT, 'days-kit-told.png') });
    check('the game says the world went back', !!told);
    await Promise.all([p.waitForNavigation({ timeout: 20000 }).catch(() => {}), p.evaluate(() => [...document.querySelectorAll('button')].find((x) => /Open it again/.test(x.textContent) && x.getClientRects().length)?.click())]);
    await until(() => dbg('return d.S && d.S.listed ? 1 : null'), 60000, 300);
    await sync();
    await dbg('await d.open(a); return 1', id); await playing();
    const day = await dbg('return [d.S.worldId, d.S.day].join()');
    check('opened again, it is that day’s world, not the one played last', day === `${id},1`, String(day));
    await dbg('await d.stash(); return 1'); await sync();
    check('…online too', (await api('GET', `/api/worlds/${w.id}/saves?since=0`)).pieces.find((x) => x.key === 'meta').data.v.day === 1);

    await p.goto(`${BASE}settings.html?${server}`); await openFolds(p); await sync();
    await p.reload(); await openFolds(p);
    const rows = () => p.evaluate(() => [...document.querySelectorAll('#days .row')].map((r) => r.innerText.replace(/\s+/g, ' ')));
    const press = (label) => p.evaluate((l) => { const x = [...document.querySelectorAll('#days button')].find((q) => q.textContent === l && !q.disabled); x?.click(); return !!x; }, label);
    await until(async () => (await press('Choose a day')) || null, 8000);
    const list = await until(async () => { const r = await rows(); return r.length > 2 ? r : null; }, 8000);
    check('Settings lists the world and its days, with why each was kept', !!list && /Choose a day/.test(list[0]) && /Before you restored Restore$/.test(list[1]) && /Before an update Restore$/.test(list[2]), JSON.stringify(list));
    for (const [name, vp] of SCREENS) {
      await p.setViewportSize(vp); await p.waitForTimeout(500);
      await p.evaluate(() => document.querySelector('[data-fold="days"]').scrollIntoView());
      const out = await p.evaluate(() => [...document.querySelectorAll('[data-fold="days"] *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).map((e) => e.innerText.slice(0, 40)));
      check(`${name}: nothing runs off the screen`, !out.length, out.join(' | '));
      await p.screenshot({ path: path.join(OUT, `days-kit-${name}.png`) });
    }
    await press('Restore');
    const undone = await until(async () => { const x = (await api('GET', `/api/worlds/${w.id}/saves?since=0`)).pieces.find((q) => q.key === 'meta').data.v.day; return x === 8 ? 1 : null; }, 12000);
    check('Restore: the world is as it was before that', !!undone);
    // a game that knows nothing of days: left yesterday, opened today
    await p.evaluate(async () => { const { vault } = await import('/kit/vault.js'), at = Date.now() - 864e5; vault.set('dots', 'stats', 'save', { at, v: 1 }); await vault.sync.applyCloud('dots/save/slot', { v: { v: 1, at, data: { yesterday: true } }, at }, true); await vault.idle(); });
    await p.goto(`${BASE}play.html?g=dots&${server}`);
    const kept = await until(() => p.evaluate(async () => (await (await import('/kit/days.js')).gameDays('dots')).length || null), 15000);
    await p.goto(`${BASE}settings.html?${server}`); await openFolds(p);
    const dots = await until(async () => (await rows()).find((r) => /^Dots Choose a day$/.test(r)) || null, 8000);
    check('opening a game keeps how it was left the day before, and Settings lists it', kept === 1 && !!dots, `${kept} ${(await rows()).join(' | ')}`);
    await press('Choose a day');
    await until(async () => (await rows()).some((r) => / Restore$/.test(r)) || null, 5000);
    await p.screenshot({ path: path.join(OUT, 'days-kit-game.png') });
    check('no errors on the pages', !p.errors.length, p.errors.join(' | '));
  } catch (e) { check('no surprises', false, e.stack); } finally { await b.close(); await srv.stop(); }
  done();
})();
