// Leaving a page lets go of the phone's storage (kit/leaving.js), so the next page never waits behind the one before
// (iPhone Duo: Cragmoor → Home → Cragmoor hung until the app was closed). Whatever way out: no database connection
// and no unfinished write stays behind, and the last seconds of play are there again.
//
//   node tools/tests/browser/leaving.cjs       (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, check, done, press, until, gameReady, savedGame } = require('../lib/browser.cjs');

const PLAY = BASE + 'play.html?g=snake';
// Counts what the page still has open once everything has heard that it's going. t.slow: a write takes 1.5 s;
// t.never: none is ever finished (both kept busy, as an old phone's storage)
const spy = (ctx) => ctx.addInitScript(() => {
  const open = new Set(), txs = new Set(), O = IDBFactory.prototype.open, T = IDBDatabase.prototype.transaction, C = IDBDatabase.prototype.close, M = sessionStorage;
  IDBFactory.prototype.open = function (...a) { const q = O.apply(this, a); q.addEventListener('success', () => open.add(q.result)); return q; };
  IDBDatabase.prototype.close = function () { open.delete(this); return C.call(this); };
  IDBDatabase.prototype.transaction = function (s, mode, ...r) {
    const t = T.call(this, s, mode, ...r);
    txs.add(t);
    for (const e of ['complete', 'abort']) t.addEventListener(e, () => txs.delete(t));
    const abort = t.abort.bind(t); t.abort = () => { txs.delete(t); abort(); };
    const how = /play/.test(location.pathname) && M.getItem('t.how');
    if (mode === 'readwrite' && how) { const t0 = performance.now(), st = t.objectStore([].concat(s)[0]); (function more() { if (how === 'never' || performance.now() - t0 < 1500) { try { st.count('?').onsuccess = more; } catch { /* over */ } } })(); }
    return t;
  };
  addEventListener('pagehide', () => { M.setItem('t.open', JSON.stringify({ conns: open.size, txs: txs.size, from: location.pathname })); });
  // (after every listener of the page's own: ready(p) puts it last, just before a page is left)
  const mine = () => M.setItem('t.open', JSON.stringify({ conns: open.size, txs: txs.size, last: true, from: location.pathname }));
  window.__last = () => { removeEventListener('pagehide', mine); addEventListener('pagehide', mine); };
});
const behind = (p) => p.evaluate(() => JSON.parse(sessionStorage.getItem('t.open')));
// what the page was saving is saved, and the count is taken last of all when it's left
const ready = (p) => p.evaluate(async () => { await (await import('/kit/vault.js')).vault.idle(); window.__last(); });
const how = (p, h) => p.evaluate((h) => { if (h) sessionStorage.setItem('t.how', h); else sessionStorage.removeItem('t.how'); }, h);
const log = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('fa:platform/device/debuglog') || '{"v":[]}').v);
const menuItem = (p, label) => p.evaluate((l) => { const b = [...document.querySelectorAll('#fa-menu button')].find((x) => x.textContent.includes(l)); b?.click(); return !!b; }, label);
const steps = (p) => p.evaluate(async () => { const k = (await import('/kit/vault.js')).vault; return JSON.stringify(await k.read('snake', 'save', 'slot')); });
const atHome = (p) => until(() => p.evaluate(() => document.querySelectorAll('#games .game').length > 0).catch(() => 0), 15000);

(async () => {
  const b = await launch();
  const { ctx, p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869 });
  await spy(ctx);
  // Snake, played on until its save is being written (in storage as `h` says), with the menu open
  async function play(h) {
    await p.goto(PLAY); await gameReady(p);
    await press(p, 'z'); await press(p, 'z'); await p.waitForTimeout(300);
    const menu = () => until(() => p.evaluate(() => /Home/.test(document.getElementById('fa-menu')?.innerText || '')), 5000);
    await p.keyboard.press('Escape'); await menu(); await ready(p);
    await how(p, h);
    await menuItem(p, 'Resume'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await menu();
  }
  const none = (x) => x && x.last && x.conns === 0 && x.txs === 0;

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
  // ---------------------------------------------------------------- the owner's story: Cragmoor, Home, Cragmoor
  {
    const C = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, draws: 'asked', low: true });
    await spy(C.ctx);
    const dbg = (src) => C.p.evaluate(async (src) => new Function('d', src)((await import('/games/cragmoor/game.js'))._debug), src).catch(() => null);
    await C.p.goto(BASE + 'play.html?g=cragmoor');
    await until(() => dbg('return d.S?.phase === "title" && !!d.world'), 20000);
    for (let i = 0; i < 4 && (await dbg('return d.S.phase')) === 'title'; i++) { await C.p.keyboard.press('z'); await C.p.waitForTimeout(400); }
    await until(() => dbg('return d.S.phase === "play" && !d.S.player.frozen'), 30000);
    const name = await dbg('return d.S.name');
    await ready(C.p);
    await C.p.keyboard.press('Escape');
    await until(() => menuItem(C.p, 'Home'), 5000);
    check('Cragmoor → Home', await atHome(C.p) && none(await behind(C.p)), JSON.stringify(await behind(C.p)));
    await ready(C.p);
    await C.p.evaluate(() => { location.href = 'play.html?g=cragmoor'; });
    const t0 = Date.now();
    const back = await until(() => dbg(`return d.S?.phase === "title" && d.savedWorlds().some((w) => w.name === ${JSON.stringify(name)})`), 15000);
    check('…→ Cragmoor: open, with the world there', back && none(await behind(C.p)), `${Date.now() - t0} ms ${JSON.stringify(await behind(C.p))}`);
    await C.ctx.close();
  }

  // ---------------------------------------------------------------- held up all the same (a page of an older version)
  const q = await ctx.newPage(); await q.goto(`${BASE}robots.none`).catch(() => {});
  // (with a write of the last page still to do, which waits behind it too)
  await p.evaluate(() => localStorage.setItem('fa:platform/device/unfinished.x', JSON.stringify({ v: [['snake/keep/x', { v: 1, at: 1 }]] })));
  await q.evaluate(() => new Promise((r) => { const o = indexedDB.open('fold-arcade-vault'); o.onsuccess = () => { const s = o.result.transaction('pieces', 'readwrite').objectStore('pieces'); window.held = true; (function l() { if (window.held) s.count('?').onsuccess = l; })(); r(); }; }));
  await p.bringToFront(); await p.goto(`${PLAY}&server=${encodeURIComponent('http://127.0.0.1:9')}`, { waitUntil: 'commit' });
  const t1 = Date.now();
  const msg = await until(() => p.evaluate(() => { const o = document.getElementById('fa-opening'); return o?.querySelector('button') ? o.innerText.replace(/\n+/g, ' | ') : null; }).catch(() => null), 16000);
  check('another page holds the storage: within 15 s, the message leads with what helps', /^Close the app all the way and open it again/.test(msg || '') && /save is safe/.test(msg) && !/by itself/.test(msg) && Date.now() - t1 < 15000, `${msg} (${Date.now() - t1} ms)`);
  await p.screenshot({ path: require('node:path').join(require('../lib/browser.cjs').OUT, 'leaving-stuck.png') });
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
