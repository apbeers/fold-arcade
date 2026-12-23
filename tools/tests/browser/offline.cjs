// Every real game on a phone other than ours, and with no connection: laid out on Android phones and foldables, the
// game on top and the controller below; all of them downloaded by the service worker at the first visit, and each
// opening and running in airplane mode. (How the kit does it, with the test games: browser/android.cjs, updates.cjs)
//
//   node tools/tests/browser/offline.cjs     (server: tools/test-server.sh start)

const fs = require('node:fs');
const path = require('node:path');
const { BASE, OUT, launch, page, check, done, draw3d, press, until, gameReady } = require('../lib/browser.cjs');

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
    const bad = [];
    for (const g of GAMES) {
      await p.goto(`${BASE}play.html?g=${g}`); await gameReady(p); await p.waitForTimeout(700);   // (the layout settles)
      const [game, pad, mode] = [await box(p, '#fa-game'), await box(p, '#fa-pad'), await p.evaluate(() => document.body.dataset.mode)];
      const ratio = game && game.w / game.h;
      if (mode !== 'split' || !game || !pad || game.y + game.h > pad.y + 1 || pad.y + pad.h > vp.height + 1 || game.w > vp.width + 1 || Math.abs(ratio - 320 / 225) > 0.15)
        bad.push(`${g} ${mode} game ${JSON.stringify(game)} pad ${JSON.stringify(pad)}`);
    }
    check(`${name}: every game fits, game on top and controller below`, !bad.length, bad.join('; ').slice(0, 300));
    check(`${name}: no errors`, !p.errors.length, p.errors.join('; ').slice(0, 200));
    await ctx.close();
    return out;
  };
  for (const r of await Promise.all(PHONES.map(phone))) for (const c of r) check(...c);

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
    const real = () => p.errors.filter((e) => !/ERR_INTERNET_DISCONNECTED|ERR_FAILED|build\.json|Failed to fetch|files\.json/.test(e));
    for (const id of Object.keys(manifest.games)) {
      p.errors.length = 0;
      await p.goto(`${BASE}play.html?g=${id}`); await gameReady(p);
      // Cragmoor builds its world in workers that load their own files: wait until it has
      if (id === 'cragmoor') await until(() => p.evaluate(async () => (await import('/games/cragmoor/game.js'))._debug?.world?.chunks.size >= 9), 30000, 250);
      await p.waitForTimeout(300);   // (an error would show by now)
      const ok = await p.evaluate(() => !!document.querySelector('#fa-game canvas, canvas') && !document.getElementById('fa-block')?.textContent?.includes('rror'));
      check(`offline: ${id} opens and runs`, ok && !real().length, real().join('; ').slice(0, 200));
    }
    p.errors.length = 0;
    await p.goto(`${BASE}play.html?g=cragmoor`);
    await until(() => p.evaluate(async () => !!(await import('/games/cragmoor/game.js'))._debug?.world), 15000, 250);
    for (let i = 0; i < 3; i++) { await press(p, 'z'); await p.waitForTimeout(200); }
    let phase = null;
    for (let i = 0; i < 40 && phase !== 'play'; i++) { await p.waitForTimeout(500); phase = await p.evaluate(async () => (await import('/games/cragmoor/state.js')).S?.phase).catch(() => null); }
    const errs = real();
    check('Pixel, airplane mode: Cragmoor (3D) builds its world and plays', phase === 'play' && !errs.length, `${phase}; ${errs.join('; ').slice(0, 200)}`);
    await draw3d(p);
    await p.screenshot({ path: path.join(OUT, 'android-cragmoor-offline.png') });
    await ctx.close();
  }
  await b.close();
  done();
})();
