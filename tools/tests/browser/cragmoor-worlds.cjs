// Cragmoor's worlds in the browser, on the Duo: a block changed in the world is written to the phone as soon as
// you pause and is still there after a reload (edited chunks are kept in IndexedDB through k.db); reopening shows
// the main menu with Continue, Singleplayer's worlds list plays it again; the pause menu has no New game and its
// ✕ closes it; Options → Save and quit shows Select World, Y there Create New World, and Creative starts a
// creative world. (Its controls, every way to play: browser/cragmoor.cjs.) The 3D view is drawn only for the
// screenshots (draws: 'asked', lib/browser.cjs). Screenshots: tools/tests/out/cragmoor-*.png.
//
//   node tools/tests/browser/cragmoor-worlds.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, menu, check, done, frame, draw3d, press, until } = require('../lib/browser.cjs');

const TOP = { x: 0, y: 0, width: 669, height: 471 };

(async () => {
  const b = await launch({ gl: true });
  const { ctx, p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, fast3d: { shaders: false, shadows: false }, draws: 'asked' });
  const dbg = (fn, arg) => p.evaluate(async ([src, a]) => {
    const m = await import('/games/cragmoor/game.js');
    try { return new Function('d', 'a', src)(m._debug, a); } catch { return null; }   // the world may not be up yet
  }, [fn, arg]);
  await p.goto(BASE + 'play.html?g=cragmoor');
  await until(async () => (await dbg('return d.world.chunks.size')) >= 9, 20000, 250);
  // main menu → Singleplayer → Create New World → create, each press seen landing on the next page
  const where = () => dbg('return d.S.phase + ":" + d.home.page');
  for (let i = 0; i < 4 && (await dbg("return d.S.phase")) === 'title'; i++) { const was = await where(); await press(p, 'z'); await until(async () => (await where()) !== was, 3000, 50); }
  await until(() => dbg('return !d.S.player.frozen && d.S.phase === "play"'), 10000, 250);
  check('a new world to play in', await dbg('return d.S.phase') === 'play');

  const cdp = await ctx.newCDPSession(p);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  // a button of the kit's menu frame (Options, the main menu), by its text, tapped with a finger
  const tapFrame = async (label, sel = '.fa-frame-item') => {
    const pt = await p.evaluate(([l, s]) => { const el = [...document.querySelectorAll(`#fa-frame ${s}`)].find((e) => e.offsetParent && e.textContent.trim().startsWith(l)); if (!el) return null; el.scrollIntoView({ block: 'nearest' }); const r = el.getBoundingClientRect(); return { x: r.x + r.width * 0.3, y: r.y + r.height / 2 }; }, [label, sel]);
    if (!pt) return false;
    await touch('touchStart', [pt]); await touch('touchEnd', []); await frame(p); await frame(p);   // (a quick tap: a slow frame between down and up would be a long press)
    return true;
  };
  const frameTitle = () => p.evaluate(() => { const f = document.getElementById('fa-frame'); return f && !f.hidden ? f.querySelector('.fa-frame-title, .fa-frame-logo')?.textContent || '?' : null; });

  // Change a block next to the player, save through the pause menu, reload: it's still there.
  const spot = await dbg(`const P = d.S.player; const x = Math.floor(P.x) + 2, z = Math.floor(P.z) + 2;
    let y = 120; while (y > 1 && d.world.get(x, y, z) <= 0) y--; y += 3;
    d.world.set(x, y, z, 38, 0); return [x, y, z, d.world.get(x, y, z)];`);
  await p.keyboard.press('Enter');                 // pausing saves everything at once; wait until it's stored
  const stored = await until(() => dbg(`const w = d.world, key = Math.floor(a[0] / 16) + ',' + Math.floor(a[2] / 16);
      return import('/kit/vault.js').then((m) => m.vault.idle()).then(() => w.db.get(key)).then((r) => !!r)`, spot), 10000, 250);
  check('pausing writes the changed ground to the phone at once', !!stored);
  const wid = await dbg('return d.S.worldId');
  await p.reload();
  await until(() => dbg('return d.S.phase === "title" && d.home.page === "main" && d.savedWorlds().length > 0'), 15000, 250);
  const opened = await dbg('return [d.S.phase, d.home.page, d.savedWorlds()[0]?.id]');
  check('reopening shows the main menu with Continue for that world, not the pause menu', !/Resume/.test(await menu(p)) && opened[0] === 'title' && opened[1] === 'main' && opened[2] === wid, `${opened} (world ${wid})`);
  await draw3d(p); await p.screenshot({ path: path.join(OUT, 'cragmoor-main-menu.png'), clip: TOP });
  check('…on the kit\'s menu frame, Continue first', (await frameTitle()) === 'CRAGMOOR' && /^Continue/.test(await p.evaluate(() => document.querySelector('#fa-frame .fa-frame-item.sel')?.textContent || '')));
  await press(p, 'ArrowDown'); await press(p, 'z');                // Singleplayer: the worlds list
  await until(() => dbg('return d.home.page === "single"'), 5000);
  const listed = await dbg('return [d.home.page, d.savedWorlds().length]');
  await draw3d(p); await p.screenshot({ path: path.join(OUT, 'cragmoor-worlds.png'), clip: TOP });
  check('A on Singleplayer shows the worlds list with that world', listed[0] === 'single' && listed[1] >= 1, String(listed));
  await p.keyboard.press('z');                                     // A plays the selected world
  const back = await until(() => dbg('return d.S.phase === "play" ? "play" : null'), 5000, 250);
  check('A plays it again from the list', back === 'play' && await dbg('return d.S.worldId') === wid);
  const got = await until(async () => { const g = await dbg('return d.world.get(a[0], a[1], a[2])', spot); return g === spot[3] ? g : null; }, 15000, 250);
  check('a changed block survives a reload (IndexedDB)', got === spot[3] && spot[3] > 0, `wanted ${spot[3]}, got ${await dbg('return d.world.get(a[0], a[1], a[2])', spot)}`);

  // The pause menu has no New game: a new world (Creative here) is made on the main menu
  await press(p, 'Enter'); await until(async () => (await menu(p)) !== 'closed');
  const pm = await menu(p);
  check('the pause menu has no New game and no Adjust split', /Resume/.test(pm) && !/New game|Adjust split/.test(pm), pm);
  const x = await p.evaluate(() => { const r = document.querySelector('#fa-menu .fa-frame-close').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await touch('touchStart', [x]); await touch('touchEnd', []); await until(async () => (await menu(p)) === 'closed', 10000);
  check('its ✕ closes it', (await menu(p)) === 'closed');
  await until(() => dbg('return !d.kk.menu.open && d.S.phase === "play"'), 5000);
  await dbg('d.openOptions()'); await frame(p);                     // Options (the tab's page, on the kit's frame)
  await until(async () => (await frameTitle()) === 'Options', 15000);
  const st = () => dbg('return [d.S.phase, d.S.ui?.screen || "-", d.kk.menu.open, d.kk.menu.page()?.title || "-", d.home.page].join(" ")');
  const steps = [await st()];
  const quit = await tapFrame('Save and quit');                    // save, and the main menu
  steps.push(quit, await st());
  await until(async () => (await frameTitle()) === 'Select World', 20000);
  const listTitle = await frameTitle();
  steps.push(await st());
  await p.keyboard.down('v'); await frame(p); await frame(p); await p.keyboard.up('v');   // Y: Create New World
  await until(async () => /Create New World/.test(await frameTitle() || ''), 15000);
  check('Options → Save and quit shows Select World; Y there opens Create New World', listTitle === 'Select World' && /Create New World/.test(await frameTitle() || ''), `${listTitle} → ${await frameTitle()} · ${steps.join(' | ')}`);
  const modeNow = () => p.evaluate(() => [...document.querySelectorAll('#fa-frame .fa-frame-item')].find((e) => /Game mode/.test(e.textContent))?.textContent || '');
  for (const want of ['Peaceful', 'Creative']) { await tapFrame('Game mode'); await until(async () => (await modeNow()).includes(want), 10000); }   // Survival → Peaceful → Creative
  const mode = await modeNow();
  await draw3d(p); await p.screenshot({ path: path.join(OUT, 'cragmoor-new-creative.png'), clip: TOP });
  await tapFrame('Create New World');
  const fresh = (await until(async () => { const f = await dbg('return [d.S.phase, d.S.creative]'); return f[0] === 'play' && f; }, 20000)) || await dbg('return [d.S.phase, d.S.creative]');
  check('main menu → Create New World → Creative starts a creative world', /Creative/.test(mode) && fresh[0] === 'play' && fresh[1] === true, `${mode} → ${fresh}`);
  check('no errors', !p.errors.length, p.errors.join('; '));
  await ctx.close(); await b.close();
  done();
})();
