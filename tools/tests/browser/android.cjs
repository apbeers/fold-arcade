// Android phones and foldables in Chrome (the same engine as these tests): the home screen and its
// install hint, every game laid out with the game on top and the controller below, the Back gesture
// opening and closing the pause menu instead of leaving, sideways asking to turn upright, and offline.
//
//   node tools/tests/browser/android.cjs     (server: tools/test-server.sh start)

const fs = require('node:fs');
const path = require('node:path');
const { BASE, OUT, launch, page, menu, check, done, draw3d, press, until, gameReady } = require('../lib/browser.cjs');

const ROOT = path.join(__dirname, '..', '..', '..');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'files.json'), 'utf8'));
const GAMES = Object.keys(manifest.games).filter((g) => !['cragmoor', 'karts3d'].includes(g));   // 3D: one check below
const UA = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36';
const PHONES = [
  ['Pixel 9', { width: 412, height: 923 }, 2.625],
  ['Galaxy S24', { width: 360, height: 780 }, 3],
  ['Galaxy Z Fold, open', { width: 673, height: 841 }, 2.625],
  ['Galaxy Z Flip', { width: 412, height: 997 }, 2.625],
];

const box = (p, sel) => p.evaluate((sel) => { const r = document.querySelector(sel)?.getBoundingClientRect(); return r && { x: r.x, y: r.y, w: r.width, h: r.height }; }, sel);

(async () => {
  const b = await launch({ gl: true });
  // the phones side by side (each page mostly waits), their checks printed in order
  const phone = async ([name, vp, dpr]) => {
    const out = [];
    const check = (...c) => out.push(c);
    const { ctx, p } = await page(b, vp, { ua: UA, dpr });
    await p.goto(BASE); await p.waitForTimeout(500);
    const hint = await p.evaluate(() => [!document.getElementById('install-android').hidden, document.getElementById('install').hidden]);
    check(`${name}: home screen shows the Android install hint`, hint[0] && hint[1]);
    const bad = [];
    for (const g of GAMES) {
      await p.goto(`${BASE}play.html?g=${g}`); await gameReady(p); await p.waitForTimeout(700);   // (the layout settles)
      const [game, pad, mode] = [await box(p, '#fa-game'), await box(p, '#fa-pad'), await p.evaluate(() => document.body.dataset.mode)];
      const ratio = game && game.w / game.h;
      if (mode !== 'split' || !game || !pad || game.y + game.h > pad.y + 1 || pad.y + pad.h > vp.height + 1 || game.w > vp.width + 1 || Math.abs(ratio - 320 / 225) > 0.15)
        bad.push(`${g} ${mode} game ${JSON.stringify(game)} pad ${JSON.stringify(pad)}`);
    }
    check(`${name}: every game fits, game on top and controller below`, !bad.length, bad.join('; ').slice(0, 300));
    await p.goto(`${BASE}play.html?g=snake`); await gameReady(p); await p.waitForTimeout(300);
    await press(p, 'z');
    await p.goBack();                                           // Android's Back gesture
    await until(async () => /Resume/.test(await menu(p)), 3000);
    const m1 = await menu(p), url1 = p.url();
    await p.goBack();
    await until(async () => (await menu(p)) === 'closed', 3000);
    const m2 = await menu(p), url2 = p.url();
    check(`${name}: Back opens the pause menu, and Back again closes it, without leaving the game`, /Resume/.test(m1) && m2 === 'closed' && /play\.html/.test(url1 + url2) && url2.includes('play.html'), `${m1.slice(0, 30)} → ${m2}`);
    await p.screenshot({ path: path.join(OUT, `android-${name.replace(/\W+/g, '-')}.png`) });
    check(`${name}: no errors`, !p.errors.length, p.errors.join('; ').slice(0, 200));
    await ctx.close();
    return out;
  };
  for (const r of await Promise.all(PHONES.map(phone))) for (const c of r) check(...c);

  // sideways: asks to turn upright (or plays with a Bluetooth controller)
  {
    const { ctx, p } = await page(b, { width: 923, height: 412 }, { ua: UA, dpr: 2.625 });
    await p.goto(`${BASE}play.html?g=snake`); await p.waitForTimeout(600);
    check('Pixel sideways: asks to turn the phone upright', await p.evaluate(() => document.body.dataset.mode) === 'rotate');
    await ctx.close();
  }

  // 3D and offline on a Pixel, with the real service worker
  {
    const { ctx, p } = await page(b, PHONES[0][1], { ua: UA, dpr: 1, sw: true, fast3d: true, draws: 'asked' });
    await p.goto(BASE);
    let st = null;
    for (let i = 0; i < 90; i++) {
      st = await p.evaluate(async () => (await import('/kit/offline.js')).offlineState()).catch(() => null);
      if (st && ['platform', ...Object.keys(manifest.games)].every((g) => st.groups[g])) break;
      await p.waitForTimeout(500);
    }
    check('Pixel: every game downloads to the phone', ['platform', ...Object.keys(manifest.games)].every((g) => st?.groups[g]));
    await ctx.setOffline(true);
    p.errors.length = 0;
    await p.goto(`${BASE}play.html?g=cragmoor`);
    await until(() => p.evaluate(async () => !!(await import('/games/cragmoor/game.js'))._debug?.world), 15000, 250);
    for (let i = 0; i < 3; i++) { await press(p, 'z'); await p.waitForTimeout(200); }
    let phase = null;
    for (let i = 0; i < 40 && phase !== 'play'; i++) { await p.waitForTimeout(500); phase = await p.evaluate(async () => (await import('/games/cragmoor/state.js')).S?.phase).catch(() => null); }
    const errs = p.errors.filter((e) => !/ERR_INTERNET_DISCONNECTED|ERR_FAILED|Failed to fetch|files\.json/.test(e));
    check('Pixel, airplane mode: Cragmoor (3D) builds its world and plays', phase === 'play' && !errs.length, `${phase}; ${errs.join('; ').slice(0, 200)}`);
    await draw3d(p);
    await p.screenshot({ path: path.join(OUT, 'android-cragmoor-offline.png') });
    await ctx.close();
  }
  await b.close();
  done();
})();
