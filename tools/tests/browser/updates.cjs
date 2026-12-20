// Offline play and updates (kit/offline.js, kit/updates.js, sw.js), with a real service worker:
// the first visit downloads every game, then with the network off every page and game opens;
// a changed game downloads on its own; a failed download keeps the old copy; a new platform
// reloads the home screen once; Settings lists versions and checks.
//
//   node tools/tests/browser/updates.cjs     (server: tools/test-server.sh start)

const fs = require('node:fs');
const path = require('node:path');
const { BASE, DUO_OPEN, launch, page, check, done, frame, until, gameReady } = require('../lib/browser.cjs');

const ROOT = path.join(__dirname, '..', '..', '..');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'files.json'), 'utf8'));
const GAME_IDS = Object.keys(manifest.games);
const state = (p) => p.evaluate(async () => (await import('/kit/offline.js')).offlineState());
const waitAll = async (p, ms = 45000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const st = await state(p).catch(() => null);
    if (st && ['platform', ...GAME_IDS].every((g) => st.groups[g])) return st;
    await p.waitForTimeout(500);
  }
  return state(p);
};
// a game page is up and has drawn frames since
const gameUp = async (p) => { await gameReady(p); await frame(p); };
// pages may log the expected failed requests while offline
const realErrors = (p) => p.errors.filter((e) => !/ERR_INTERNET_DISCONNECTED|ERR_FAILED|build\.json|Failed to fetch|files\.json/.test(e));

(async () => {
  const b = await launch({ gl: true });
  const { ctx, p } = await page(b, DUO_OPEN, { duo: true, sw: true, fast3d: true });
  let manifestOverride = null;
  await ctx.route('**/files.json*', (r) => manifestOverride
    ? r.fulfill({ contentType: 'application/json', body: JSON.stringify(manifestOverride) })
    : r.continue());

  // ---- first launch downloads everything, with rings on the tiles meanwhile
  await p.goto(BASE);
  const st = await waitAll(p);
  check('first launch downloads the platform and every game', ['platform', ...GAME_IDS].every((g) => st.groups[g]?.hash === (g === 'platform' ? manifest.platform : manifest.games[g]).hash),
    Object.keys(st.groups).join(', '));
  const ringsShowing = () => p.evaluate(() => [...document.querySelectorAll('.game .dl')].filter((r) => !r.hidden).length);
  await until(async () => (await ringsShowing()) === 0, 5000);
  const rings = await ringsShowing();
  check('download rings are gone once everything is on the phone', rings === 0, `${rings} rings showing`);
  check('the platform was downloaded first, no reload', p.errors.length === 0, p.errors.join('; '));

  // ---- airplane mode: every page and game opens
  await ctx.setOffline(true);
  await p.goto(BASE);
  await until(() => p.evaluate((n) => document.querySelectorAll('#games a').length === n, GAME_IDS.length), 8000);
  const cards = await p.evaluate(() => document.querySelectorAll('#games a').length);
  check('offline: the home screen opens', cards === GAME_IDS.length, `${cards} games`);
  await p.goto(BASE + 'settings.html');
  await until(() => p.evaluate(() => !!document.getElementById('versions')), 8000);
  check('offline: Settings opens', await p.evaluate(() => !!document.getElementById('versions')));
  // served by the service worker, pages are cross-origin isolated (its COOP/COEP headers: workers may share memory)
  check('pages served from the phone are cross-origin isolated (SharedArrayBuffer for workers)', await p.evaluate(() => crossOriginIsolated === true && typeof SharedArrayBuffer === 'function'));
  for (const id of GAME_IDS) {
    p.errors.length = 0;
    await p.goto(`${BASE}play.html?g=${id}`);
    await gameUp(p);
    // Cragmoor builds its world in workers that load their own files: wait until it has
    if (id === 'cragmoor') await until(() => p.evaluate(async () => (await import('/games/cragmoor/game.js'))._debug?.world?.chunks.size >= 9), 30000, 250);
    await p.waitForTimeout(300);   // (an error would show by now)
    const ok = await p.evaluate(() => !!document.querySelector('#fa-game canvas, canvas') && !document.getElementById('fa-block')?.textContent?.includes('rror'));
    const errs = realErrors(p);
    check(`offline: ${id} opens and runs`, ok && !errs.length, errs.join('; ').slice(0, 200));
  }
  if (GAME_IDS.includes('cragmoor')) {
    await p.goto(`${BASE}play.html?g=cragmoor`); await gameUp(p);
    for (let i = 0; i < 3; i++) { await p.keyboard.press('z'); await frame(p); await p.waitForTimeout(300); }
    const world = await until(() => p.evaluate(async () => { const m = await import('/games/cragmoor/game.js'); return !!m._debug?.world; }), 20000, 250);
    check('offline: Cragmoor builds its world', world);
  }
  await ctx.setOffline(false);

  // ---- one game changes: only it downloads again, and the new file is what plays
  const snakeFile = manifest.games.snake.files[0][0];
  const changed = JSON.parse(JSON.stringify(manifest));
  changed.games.snake.files[0][2] = 'newhash00001';
  changed.games.snake.hash = 'snakehash002';
  changed.games.snake.rev = 99;
  await ctx.route(`**/${snakeFile}?check=newhash00001`, async (r) => {
    const res = await r.fetch({ url: BASE + snakeFile });
    r.fulfill({ response: res, body: (await res.text()) + '\n// updated copy\n' });
  });
  manifestOverride = changed;
  await p.goto(BASE);
  await until(async () => (await state(p))?.groups.snake?.hash === 'snakehash002', 15000, 250);
  let s2 = await state(p);
  check('a changed game downloads by itself', s2.groups.snake?.hash === 'snakehash002' && s2.groups.snake?.rev === 99, s2.groups.snake?.hash);
  check('other games are left alone', s2.groups.breakout?.hash === manifest.games.breakout.hash);
  const served = await p.evaluate(async (f) => (await fetch(f)).text(), '/' + snakeFile);
  check('the updated file is what the phone now serves', served.endsWith('// updated copy\n'));

  // ---- a download that fails halfway keeps the old copy
  const broken = JSON.parse(JSON.stringify(changed));
  broken.games.snake.files[0][2] = 'brokenhash01';
  broken.games.snake.hash = 'snakehash003';
  await ctx.route(`**/${snakeFile}?check=brokenhash01`, (r) => r.fulfill({ status: 500, body: 'nope' }));
  manifestOverride = broken;
  const r3 = await p.evaluate(async () => (await import('/kit/updates.js')).checkForUpdates({ reason: 'manual' }));
  s2 = await state(p);
  check('a failed download keeps the working copy', r3.status === 'error' && s2.groups.snake?.hash === 'snakehash002', `${r3.status}: ${s2.groups.snake?.hash}`);
  await ctx.setOffline(true);
  p.errors.length = 0;
  await p.goto(`${BASE}play.html?g=snake`); await gameUp(p); await p.waitForTimeout(300);
  check('…and that copy still plays offline', !realErrors(p).length, realErrors(p).join('; '));
  await ctx.setOffline(false);

  // ---- a new platform: the home screen reloads once, while showing
  const plat = JSON.parse(JSON.stringify(changed));
  plat.platform.hash = 'platformnew1';
  manifestOverride = plat;
  let loads = 0;
  const onLoad = () => loads++;
  p.on('load', onLoad);
  await p.goto(BASE);
  await until(async () => loads >= 2 && (await state(p))?.groups.platform?.hash === 'platformnew1', 15000, 250);
  await p.waitForTimeout(1500);   // and no more reloads after that one
  p.off('load', onLoad);
  s2 = await state(p);
  check('a new platform reloads the home screen once', loads === 2 && s2.groups.platform?.hash === 'platformnew1', `${loads} loads`);

  // ---- Settings: versions of the platform and every game, Check now
  manifestOverride = plat;
  await p.goto(BASE + 'settings.html');
  await p.click('#upd-check');
  await until(() => p.evaluate(() => /Everything is up to date/.test(document.querySelector('section:has(#upd-check)')?.innerText || '')), 10000);
  const text = await p.innerText('section:has(#upd-check)');
  check('Settings lists the platform and every game with versions', /Platform/.test(text) && /Snake[\s\S]*v99/.test(text) && GAME_IDS.length <= (text.match(/Up to date|On this phone/g) || []).length,
    text.replace(/\n+/g, ' | ').slice(0, 200));
  check('Check now reports up to date', /Everything is up to date/.test(text));
  const used = (await until(async () => { const t = await p.innerText('#games'); return /Game \d/.test(t) && t; }, 5000)) || await p.innerText('#games');   // (sizes are measured after the page shows)
  check('Settings shows how much each game and its saves take', /Game \d+(\.\d)? (KB|MB) · saves/.test(used), used.replace(/\n+/g, ' | ').slice(0, 120));
  const rep = await p.evaluate(async () => (await import('/kit/diagnostics.js')).fullReport());
  check('diagnostics report includes recent update checks', Array.isArray(rep.updates) && rep.updates.length > 0);
  check('no page errors', !realErrors(p).length, realErrors(p).join('; '));
  await ctx.close(); await b.close();
  done();
})();
