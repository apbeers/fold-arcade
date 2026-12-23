// Opening the app or a game never ends in a black or silent screen (kit/opening.js): whatever stops answering
// (the phone's storage, the files, the service worker, the 3D picture), within 15 seconds there is the game or a
// plain message with Try again, and what was saved is never replaced by a new game or an empty save.
//
//   node tools/tests/browser/opening.cjs       (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, check, done, press, until, gameReady, savedGame } = require('../lib/browser.cjs');

const LIMIT = 15000;
const PLAY = BASE + 'play.html?g=snake';
// What the player sees: 'playing', a message (its text), 'opening', or 'blank'
const seen = (p) => p.evaluate(() => {
  const o = document.getElementById('fa-opening');
  if (o) return o.querySelector('button') ? o.innerText.replace(/\n+/g, ' | ') : 'opening';
  if (/couldn’t (start|be read)/.test(document.getElementById('fa-menu')?.innerText || '')) return document.getElementById('fa-menu').innerText.replace(/\n+/g, ' | ');
  return document.querySelector('#fa-game canvas') || document.querySelectorAll('#games .game').length ? 'playing' : 'blank';
}).catch(() => 'loading');
const settled = async (p, ms = LIMIT) => { const t0 = Date.now(); const v = await until(async () => { const s = await seen(p); return /^(opening|blank|loading)$/.test(s) ? null : s; }, ms, 100); return { v: v || await seen(p), ms: Date.now() - t0 }; };
// (gone if the page got through by itself meanwhile, which is fine too)
const tryAgain = (p) => p.evaluate(() => { [...document.querySelectorAll('#fa-opening button')].find((x) => x.textContent === 'Try again')?.click(); });
const log = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('fa:platform/device/debuglog') || '{"v":[]}').v);

// The phone's storage stops answering, on the first `loads` loads of the page (counted in the tab): 'open': the
// database never opens; 'read': it opens, and nothing asked of it ever comes back; 'first': only the first
// connection of each page is dead; 'slow': everything takes 5 s but does come
const hang = (ctx, how, loads = 99) => ctx.addInitScript(({ how, loads }) => {
  if (!/play\.html|index\.html|\/$/.test(location.pathname)) return;
  const n = +(sessionStorage.getItem('t.loads') || 0) + 1;
  sessionStorage.setItem('t.loads', n);
  if (window.name === 'well' || n > loads) return;
  const never = () => new EventTarget();
  const open = indexedDB.open.bind(indexedDB);
  let opens = 0;
  indexedDB.open = (...a) => {
    opens++;
    if (how === 'open') return never();
    const q = open(...a);
    q.addEventListener('success', () => { if (how === 'read' || (how === 'first' && opens === 1)) q.result.transaction = () => { const s = new Proxy({}, { get: (_, k) => (k === 'index' ? () => s : never) }); return { objectStore: () => s, abort() {} }; }; });
    return q;
  };
  if (how === 'slow') {
    const get = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function (k) {
      // (keeps the transaction busy for 5 s before the answer, as a big world on an old phone does)
      const s = this, out = {}, t0 = performance.now();
      Object.defineProperty(out, 'result', { get: () => q?.result });
      let q;
      (function more() { if (performance.now() - t0 > 5000) { q = get.call(s, k); return; } get.call(s, ' ').onsuccess = more; })();
      return out;
    };
  }
}, { how, loads });

// A phone with a snake game saved
async function withSave(b, o = { duo: true }) {
  const { ctx, p } = await page(b, DUO_OPEN, o);
  await p.goto(PLAY); await gameReady(p);
  await press(p, 'z'); await press(p, 'z'); await p.waitForTimeout(400); await press(p, 'Enter');
  const save = await until(() => savedGame(p, 'snake'), 8000);
  await p.goto(BASE + 'probe/none.txt').catch(() => {});
  return { ctx, p, save };
}
// what's really stored, read by a page whose storage works
async function stored(ctx) {
  const q = await ctx.newPage();
  await q.addInitScript(() => { window.name = 'well'; });
  await q.goto(BASE + 'settings.html');
  const s = await savedGame(q, 'snake');
  const index = await q.evaluate(() => localStorage.getItem('fa:snake/stats/save'));
  await q.close();
  return { s, index };
}

(async () => {
  const b = await launch();
  // Each part has a phone of its own and mostly waits out the page's own limits, for real: four at a time, each
  // part's checks printed together
  const parts = [];

  // ---------------------------------------------------------------- from the first moment
  parts.push(async (check) => {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    await p.route('**/kit/*', () => {});       // no file of the kit ever arrives (a dead service worker)
    const t0 = Date.now();
    await p.goto(PLAY, { waitUntil: 'commit' });
    const first = await until(async () => (await seen(p)) === 'opening', 3000, 20);
    check('something is on screen from the first moment', first, `${Date.now() - t0} ms`);
    const drawn = await until(() => p.evaluate(() => new Promise((r) => { requestAnimationFrame(() => r(performance.getEntriesByName('first-contentful-paint').length > 0)); })), 5000);
    check('…and really drawn, though the look’s own files never come', drawn);
    const r = await settled(p);
    check('files that never arrive: a message, with Try again and Home', /files are slow/.test(r.v) && /Try again/.test(r.v) && /Home/.test(r.v) && r.ms < LIMIT, `${r.v} (${r.ms} ms)`);
    await p.unroute('**/kit/*');
    await tryAgain(p);
    check('…and Try again opens the game once they do', await until(async () => (await seen(p)) === 'playing', 10000));
    await ctx.close();
  });
  parts.push(async (check) => {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    await p.route('**/kit/vault.js', (r) => r.abort());
    await p.goto(PLAY);
    const r = await settled(p);
    check('files that fail: said at once', /didn’t load/.test(r.v) && r.ms < 5000, `${r.v} (${r.ms} ms)`);
    await p.unroute('**/kit/vault.js');
    await p.route('**/games/snake/game.js', (r) => r.abort());
    await p.goto(PLAY);
    const g = await settled(p);
    check('…a game’s own files too', /couldn’t start/.test(g.v) && /Try again/.test(g.v), g.v);
    await ctx.close();
  });
  parts.push(async (check) => {   // a very slow network: every file takes a while, nothing is wrong
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    let loads = 0;
    p.on('domcontentloaded', () => { loads++; });
    await p.route('**/kit/*.js', async (r) => { await new Promise((x) => setTimeout(x, 700)); await r.continue().catch(() => {}); });
    await p.goto(PLAY, { waitUntil: 'commit' });
    const r = await until(async () => (await seen(p)) === 'playing', 30000);
    check('a very slow network: it opens, never started over', r && loads === 1, `${loads} loads`);
    await ctx.close();
  });

  // ---------------------------------------------------------------- storage that doesn't answer
  for (const how of ['open', 'read']) parts.push(async (check) => {
    const { ctx, p, save } = await withSave(b);
    check('(a game is saved)', !!save);
    await hang(ctx, how);
    let loads = 0;
    p.on('domcontentloaded', () => { loads++; });
    const t0 = Date.now();
    await p.goto(PLAY, { waitUntil: 'commit' });
    const r = await settled(p, LIMIT + 5000), ms = Date.now() - t0;
    check(`storage dead (${how}): a message within 15 s that says so`, /storage isn’t answering/.test(r.v) && /save is safe|saves are safe/.test(r.v) && ms < LIMIT, `${r.v} (${ms} ms)`);
    check('…it tried once more by itself, and only once', loads === 2, `${loads} loads`);
    await p.waitForTimeout(9000);
    check('…and never again, nor a new game', loads === 2 && !/playing/.test(await seen(p)), `${loads} loads, ${await seen(p)}`);
    const now = await stored(ctx);
    check('…the save is untouched', now.s === save && !/cleared/.test(now.index), String(now.s).slice(0, 80));
    await p.evaluate(() => { window.name = 'well'; });
    await tryAgain(p);
    const back = await until(async () => (await seen(p)) === 'playing', 15000);
    check('…and once storage answers, the saved game is there', back && /Resume/.test(await until(() => p.evaluate(() => document.getElementById('fa-menu')?.innerText), 5000) || '') && (await savedGame(p, 'snake')) === save);
    await ctx.close();
  });
  parts.push(async (check) => {   // the usual iOS case: the page's first connection is dead, a new one works
    const { ctx, p, save } = await withSave(b);
    await hang(ctx, 'first');
    let loads = 0;
    p.on('domcontentloaded', () => { loads++; });
    await p.goto(`${PLAY}&server=${encodeURIComponent('http://127.0.0.1:9')}`, { waitUntil: 'commit' });
    const r = await settled(p);
    check('a dead first connection: a fresh one opens the game, with its save', r.v === 'playing' && /Resume/.test(await p.evaluate(() => document.getElementById('fa-menu').innerText)), `${r.v} (${r.ms} ms, ${loads} loads)`);
    check('…without opening the page again', loads === 1, loads);
    check('…and the save is what it was', (await savedGame(p, 'snake')) === save);
    const l = await until(async () => (await log(p)).find((e) => e.kind === 'page.opened' || e.k === 'page.opened'), 4000);
    check('…its steps and times are in the debug log', /save \d+/.test(JSON.stringify(l || '')), JSON.stringify(l || (await log(p)).slice(-2)).slice(0, 300));
    await ctx.close();
  });
  parts.push(async (check) => {   // dead for one load: opening the page again helps
    const { ctx, p, save } = await withSave(b);
    await hang(ctx, 'open', 1);
    await p.goto(PLAY, { waitUntil: 'commit' });
    const r = await settled(p);
    check('storage that comes back when the page is opened again: it does so by itself', r.v === 'playing' && (await savedGame(p, 'snake')) === save, `${r.v} (${r.ms} ms)`);
    await ctx.close();
  });
  parts.push(async (check) => {   // slow, but working
    const { ctx, p, save } = await withSave(b);
    await hang(ctx, 'slow');
    let loads = 0;
    p.on('domcontentloaded', () => { loads++; });
    await p.goto(PLAY, { waitUntil: 'commit' });
    const r = await until(async () => (await seen(p)) === 'playing', 30000);
    check('storage that is only slow isn’t taken for dead: it opens in its own time, with its save', r && loads === 1 && (await stored(ctx)).s === save, `${loads} loads`);
    await ctx.close();
  });
  parts.push(async (check) => {   // storage that refuses
    const { ctx, p, save } = await withSave(b);
    await ctx.addInitScript(() => { { const get = IDBObjectStore.prototype.get; IDBObjectStore.prototype.get = function (k) { if (window.name !== 'well' && /save/.test(k)) throw new DOMException('broken', 'DataError'); return get.call(this, k); }; } });
    await p.goto(PLAY);
    const r = await settled(p);
    check('storage that refuses: the page says the save couldn’t be read', /couldn’t be read/.test(r.v) && /Play without saving/.test(r.v), r.v);
    await p.locator('#fa-menu button', { hasText: 'Play without saving' }).click();
    await until(async () => (await seen(p)) === 'playing', 8000);
    await press(p, 'z'); await press(p, 'z'); await p.waitForTimeout(400); await press(p, 'Enter'); await p.waitForTimeout(500);
    check('…Play without saving plays, and writes nothing over it', (await stored(ctx)).s === save);
    await ctx.close();
  });

  // ---------------------------------------------------------------- the home screen
  parts.push(async (check) => {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    await hang(ctx, 'open');
    await p.goto(BASE + 'index.html', { waitUntil: 'commit' });
    const r = await settled(p);
    check('the home screen with dead storage: the games are there', r.v === 'playing' && r.ms < LIMIT, `${r.v} (${r.ms} ms)`);
    await ctx.close();
  });
  parts.push(async (check) => {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    await p.route('**/kit/*', () => {});
    await p.goto(BASE + 'index.html', { waitUntil: 'commit' });
    const r = await settled(p);
    check('the home screen with no files: a message', /files are slow/.test(r.v) && /Try again/.test(r.v) && r.ms < LIMIT, `${r.v} (${r.ms} ms)`);
    await ctx.close();
  });

  // ---------------------------------------------------------------- a service worker whose storage is stuck
  parts.push(async (check) => {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true, sw: true });
    await p.goto(BASE + 'index.html');
    await until(() => p.evaluate(async () => { const m = await (await caches.open('fa-meta')).match('__fa/meta.json').catch(() => null); return !!(m && (await m.json()).groups.snake) && !!navigator.serviceWorker.controller; }), 40000, 300);
    const sw = ctx.serviceWorkers()[0];
    await sw.evaluate(() => { const never = () => new Promise(() => {}); caches.open = never; caches.match = never; metaReady = never(); });
    let r;
    const go = p.goto(PLAY, { waitUntil: 'commit', timeout: LIMIT }).catch(() => {});
    r = await settled(p, LIMIT + 3000); await go;
    check('a service worker that’s stuck: the game or a message, not a blank page', r.v !== 'blank' && r.v !== 'loading' && r.ms < LIMIT, `${r.v} (${r.ms} ms)`);
    await sw.evaluate(() => { self.fetch = () => Promise.reject(new TypeError('offline')); });
    await p.goto(PLAY, { waitUntil: 'commit', timeout: LIMIT + 5000 }).catch(() => {});
    const t = await until(() => p.evaluate(() => (/can’t be opened|slow|Try again/.test(document.body?.innerText + document.documentElement.innerText) ? document.documentElement.innerText : null)), LIMIT);
    check('…and offline as well: a plain page with Try again', /Try again/.test(t || ''), String(t).replace(/\n+/g, ' | ').slice(0, 160));
    await ctx.close();
  });

  // ---------------------------------------------------------------- the 3D picture lost
  parts.push(async (check) => {
    const g = await launch({ gl: true });
    const { ctx, p } = await page(g, DUO_OPEN, { duo: true, draws: 'asked' });
    await p.goto(BASE + 'play.html?g=karts3d'); await gameReady(p, 40000);
    await until(async () => (await seen(p)) === 'playing', 15000);
    let loads = 0;
    p.on('domcontentloaded', () => { loads++; });
    const lose = () => p.evaluate(() => { const c = document.querySelector('canvas.fa-gl'); (c.getContext('webgl2') || c.getContext('webgl')).getExtension('WEBGL_lose_context').loseContext(); });
    await lose();
    await until(async () => loads === 1, 10000);
    check('the 3D picture lost while playing: the page opens again by itself', loads === 1, loads);
    await gameReady(p, 40000); await until(async () => (await seen(p)) === 'playing', 15000);
    await lose();
    const r = await settled(p, 200) && await until(async () => { const s = await seen(p); return /picture/.test(s) && s; }, 8000);
    check('…lost again right after: a message, no loop', /picture was lost/.test(r || '') && loads === 1, `${r} ${loads}`);
    await g.close();
  });

  const next = parts[Symbol.iterator]();
  await Promise.all([1, 2, 3, 4].map(async () => {
    for (const part of next) { const said = []; try { await part((...a) => said.push(a)); } finally { for (const a of said) check(...a); } }
  }));
  await b.close();
  done();
})();
