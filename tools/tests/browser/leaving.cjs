// Leaving a page lets go of the phone's storage (kit/leaving.js), so the next page never waits behind the one before
// (on the iPhone Duo a game → Home → the game again hung until the app was closed). Whatever way out: no database connection
// and no unfinished write stays behind, and the last seconds of play are there again.
//
//   node tools/tests/browser/leaving.cjs       (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, check, done, press, until, gameReady, savedGame } = require('../../../kit/tests/lib/arcade.cjs');
const { spy, behind, ready, menuItem, atHome, none } = require('../lib/leaving.cjs');

const PLAY = BASE + 'play.html?g=dots';
const how = (p, h) => p.evaluate((h) => { if (h) sessionStorage.setItem('t.how', h); else sessionStorage.removeItem('t.how'); }, h);
const log = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('fa:platform/device/debuglog') || '{"v":[]}').v);
const steps = (p) => p.evaluate(async () => { const k = (await import('/kit/vault.js')).vault; return JSON.stringify(await k.read('dots', 'save', 'slot')); });

(async () => {
  const b = await launch();
  const { ctx, p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869 });
  await spy(ctx);
  // Dots, played on until its save is being written (in storage as `h` says), with the menu open
  async function play(h) {
    await p.goto(PLAY); await gameReady(p);
    await press(p, 'z'); await press(p, 'z'); await p.waitForTimeout(300);
    const menu = () => until(() => p.evaluate(() => /Home/.test(document.getElementById('fa-menu')?.innerText || '')), 5000);
    await p.keyboard.press('Escape'); await menu(); await ready(p);
    await how(p, h);
    await menuItem(p, 'Resume'); await press(p, 'z'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await menu();
  }

  // ---------------------------------------------------------------- Home, with storage quick, slow and stuck
  for (const h of [null, 'slow', 'never']) {
    await play(h);
    const t0 = Date.now();
    await menuItem(p, 'Home');
    const ok = await atHome(p), ms = Date.now() - t0, x = await behind(p);
    check(`Home, storage ${h || 'quick'}: there within ${h === 'never' ? 6 : 5} s, nothing left open behind`, ok && ms < (h === 'never' ? 6000 : 5000) && ms > (h ? 700 : 0) && none(x) && /play/.test(x.from), `${ms} ms ${JSON.stringify(x)}`);
    await how(p, null);
    const save = await steps(p);
    check('…and the game is saved', /data/.test(save), String(save).slice(0, 80));
    await p.goto(PLAY); await gameReady(p);
    check('…and opens again, to resume', await until(() => p.evaluate(() => /Resume|Continue/.test(document.getElementById('fa-menu')?.innerText || '')), 8000));
  }
  // ---------------------------------------------------------------- a way out that can't wait
  await play('never');
  await p.evaluate(() => { location.href = 'settings.html'; });
  await until(() => p.evaluate(() => /settings/.test(location.pathname) && document.readyState === 'complete').catch(() => 0), 10000);
  check('a link, in the middle of a write that never ends: nothing left open behind', none(await behind(p)), JSON.stringify(await behind(p)));
  await how(p, null);
  await ready(p);
  await p.goto(BASE + 'index.html'); await atHome(p);
  check('Settings → home: nothing left open', none(await behind(p)), JSON.stringify(await behind(p)));
  await ready(p);
  await p.goto(PLAY); await gameReady(p);
  check('home → a game: nothing left open', none(await behind(p)), JSON.stringify(await behind(p)));
  await ready(p);
  await p.reload(); await gameReady(p);
  check('opened again: nothing left open', none(await behind(p)), JSON.stringify(await behind(p)));
  // ---------------------------------------------------------------- back from the browser's cache
  await p.waitForTimeout(1500);
  let loads = 0; p.on('domcontentloaded', () => { loads++; });
  await p.evaluate(() => { dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); });
  check('a page kept by the browser is opened anew when it’s shown again', await until(async () => loads === 1, 5000), loads);
  await gameReady(p);
  {
    const W = await page(b, DUO_OPEN, { duo: true, sw: true });
    await W.p.goto(BASE + 'settings.html');
    await until(() => W.p.evaluate(() => !!navigator.serviceWorker.controller), 10000);
    const cc = (await W.p.goto(BASE + 'index.html')).headers()['cache-control'];
    check('…and the pages ask the browser not to keep them', /no-store/.test(cc || ''), cc);
    await W.ctx.close();
  }
  // ---------------------------------------------------------------- a 3D game with a world open: its world is there again
  {
    const C = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, draws: 'asked' });
    await spy(C.ctx);
    const dbg = (src) => C.p.evaluate(async (src) => new Function('d', src)((await import('/games/cube/game.js'))._debug), src).catch(() => null);
    await C.p.goto(BASE + 'play.html?g=cube');
    await until(() => dbg('return d.S?.listed'), 20000);
    await C.p.keyboard.press('z');
    await until(() => dbg('return d.S.phase === "play"'), 30000);
    const name = await dbg('return d.S.name');
    await ready(C.p);
    await C.p.keyboard.press('Escape');
    await until(() => menuItem(C.p, 'Home'), 5000);
    check('Cube → Home', await atHome(C.p) && none(await behind(C.p)), JSON.stringify(await behind(C.p)));
    await ready(C.p);
    await C.p.evaluate(() => { location.href = 'play.html?g=cube'; });
    const t0 = Date.now();
    const back = await until(() => dbg(`return d.S?.phase === "title" && d.S.list.some((w) => w.name === ${JSON.stringify(name)})`), 15000);
    check('…→ Cube: open, with the world there', back && none(await behind(C.p)), `${Date.now() - t0} ms ${JSON.stringify(await behind(C.p))}`);
    await C.ctx.close();
  }

  // ---------------------------------------------------------------- held up all the same (a page of an older version)
  const q = await ctx.newPage(); await q.goto(`${BASE}robots.none`).catch(() => {});
  // (with a write of the last page still to do, which waits behind it too)
  await p.evaluate(() => localStorage.setItem('fa:platform/device/unfinished.x', JSON.stringify({ v: [['dots/keep/x', { v: 1, at: 1 }]] })));
  await q.evaluate(() => new Promise((r) => { const o = indexedDB.open('fold-arcade-vault'); o.onsuccess = () => { const s = o.result.transaction('pieces', 'readwrite').objectStore('pieces'); window.held = true; (function l() { if (window.held) s.count('?').onsuccess = l; })(); r(); }; }));
  await p.bringToFront(); await p.goto(`${PLAY}&server=${encodeURIComponent('http://127.0.0.1:9')}`, { waitUntil: 'commit' });
  const t1 = Date.now();
  const msg = await until(() => p.evaluate(() => { const o = document.getElementById('fa-opening'); return o?.querySelector('button') ? o.innerText.replace(/\n+/g, ' | ') : null; }).catch(() => null), 16000);
  check('another page holds the storage: within 15 s, the message leads with what helps', /^Close the app all the way and open it again/.test(msg || '') && /save is safe/.test(msg) && !/by itself/.test(msg) && Date.now() - t1 < 15000, `${msg} (${Date.now() - t1} ms)`);
  await p.screenshot({ path: require('node:path').join(require('../../../kit/tests/lib/arcade.cjs').OUT, 'leaving-stuck.png') });
  const ev = await until(async () => { const l = await log(p); return l.some((e) => e.kind === 'page.storage') && l; }, 8000) || await log(p);
  const s1 = ev.filter((e) => e.kind === 'page.stuck').pop(), s2 = ev.filter((e) => e.kind === 'page.storage').pop();
  check('…and the debug log says which step, how the page before was left, and what still answers', s1?.detail.step === 'save' && 'left' in s1.detail && !!s1.detail.way && /meta yes, pieces no/.test(s2?.detail.storage || ''), JSON.stringify([s1?.detail, s2?.detail]));
  await q.evaluate(() => { window.held = false; });
  check('…and nothing wrong is said about saving', await p.evaluate(() => !/Couldn’t save/.test(document.getElementById('fa-notices')?.innerText || '')));
  check('…let go: the game opens by itself', await until(() => p.evaluate(() => !document.getElementById('fa-opening') && !!document.querySelector('#fa-game canvas')), 12000));
  check('no errors', !p.errors.filter((e) => !/404|ERR_CONNECTION|ERR_UNSAFE_PORT/.test(e)).length, p.errors.join('; ').slice(0, 300));
  await b.close();
  done();
})();
