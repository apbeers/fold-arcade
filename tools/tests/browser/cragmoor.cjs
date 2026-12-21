// Cragmoor in the browser, on the Duo with real touch events: the world loads and renders
// (software WebGL, so slowly), dragging on the look pad turns the view, holding it still mines
// the block in the crosshair, and a block changed in the world is still there after a reload
// (edited chunks are kept in IndexedDB through k.db). Tapping the game screen works its menus.
// Texture packs: browser/cragmoor-textures.cjs.
//
//   node tools/tests/browser/cragmoor.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, menu, check, done, frame, press, until } = require('../lib/browser.cjs');

const TOP = { x: 0, y: 0, width: 669, height: 471 };

(async () => {
  const b = await launch({ gl: true });
  const { ctx, p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869 });
  const dbg = (fn, arg) => p.evaluate(async ([src, a]) => {
    const m = await import('/games/cragmoor/game.js');
    try { return new Function('d', 'a', src)(m._debug, a); } catch { return null; }   // the world may not be up yet
  }, [fn, arg]);
  await p.goto(BASE + 'play.html?g=cragmoor');
  const chunks = () => dbg('return d.world.chunks.size');
  await until(async () => (await chunks()) >= 9, 20000, 250);
  const loaded = await chunks();
  check('the world loads chunks behind the title', loaded >= 9, `${loaded} chunks`);
  await p.screenshot({ path: path.join(OUT, 'cragmoor-title.png'), clip: TOP });

  // main menu → Singleplayer → Create New World → create, each press seen landing on the next page
  const where = () => dbg('return d.S.phase + ":" + d.home.page');
  for (let i = 0; i < 4 && (await dbg("return d.S.phase")) === 'title'; i++) { const was = await where(); await press(p, 'z'); await until(async () => (await where()) !== was, 3000, 50); }
  const phase = () => dbg('return d.S.player.frozen ? \'frozen\' : d.S.phase');
  await until(async () => (await phase()) === 'play', 10000, 250);
  const ph = await phase();
  check('A starts the game', ph === 'play', ph);
  const music = await p.evaluate(async () => (await import('/kit/music.js')).playing());
  check('calm music is playing', music === true);
  await p.screenshot({ path: path.join(OUT, 'cragmoor-play.png'), clip: TOP });
  // Shaders (on by default) draws through its own passes: check it's really in use, then turn
  // it off for the rest, since software WebGL here is far too slow for it.
  const rich = await dbg('return !!(d.R && d.R.rich && d.R.post && d.R.post.rt)');
  check('Shaders mode renders through post-processing', rich);
  await dbg('d.S.opts.shaders = false; d.S.optsChanged = true;');
  await until(() => dbg('return !d.R.rich && !d.S.optsChanged'), 5000);

  const cdp = await ctx.newCDPSession(p);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const look = await p.evaluate(() => { const r = document.querySelector('.pad-look').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width }; });

  // Drag sideways: the view turns.
  const yaw0 = await dbg('return d.S.player.yaw');
  await touch('touchStart', [{ x: look.x, y: look.y }]);
  for (let i = 1; i <= 8; i++) { await touch('touchMove', [{ x: look.x + i * 10, y: look.y }]); await p.waitForTimeout(40); }
  await touch('touchEnd', []); await p.waitForTimeout(300);
  const yaw1 = await dbg('return d.S.player.yaw');
  check('dragging the look pad turns the view', Math.abs(yaw1 - yaw0) > 0.2, `yaw ${yaw0.toFixed(2)} → ${yaw1.toFixed(2)}`);

  // Press B and drag off it: B stays held and the drag turns the view.
  const bBtn = await p.evaluate(() => { const r = document.querySelector('.pad-btn-b').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  const yawB0 = await dbg('return d.S.player.yaw');
  await touch('touchStart', [bBtn]); await p.waitForTimeout(100);
  for (let i = 1; i <= 8; i++) { await touch('touchMove', [{ x: bBtn.x - i * 10, y: bBtn.y }]); await p.waitForTimeout(40); }
  const bHeld = await p.evaluate(async () => (await import('/games/cragmoor/game.js')) && document.querySelector('.pad-btn-b').classList.contains('on'));
  await touch('touchEnd', []); await p.waitForTimeout(300);
  const yawB1 = await dbg('return d.S.player.yaw');
  check('holding B and dragging off it keeps B held and looks around', bHeld && Math.abs(yawB1 - yawB0) > 0.2, `B held ${bHeld}, yaw ${yawB0.toFixed(2)} → ${yawB1.toFixed(2)}`);

  // Look straight down at the ground and hold still: that mines.
  await dbg('d.S.player.pitch = -1.5; d.S.player.frozen = false;');
  await until(() => dbg('const t = d.S.target; return !!t && t.y < d.S.player.y'), 5000);
  const before = await dbg('const t = d.S.target; return t ? [t.x, t.y, t.z, d.world.get(t.x, t.y, t.z)] : null');
  await touch('touchStart', [{ x: look.x, y: look.y }]);
  let mined = false;
  for (let i = 0; i < 20 && !mined; i++) {
    await p.waitForTimeout(400);
    mined = await dbg('const [x,y,z,id] = a; return id > 0 && (d.world.get(x, y, z) !== id || (d.S.player.mine && d.S.player.mine.progress > 0.3));', before || [0, 0, 0, 0]);
  }
  await touch('touchEnd', []);
  check('holding still on the look pad mines the block in the crosshair', !!before && mined, JSON.stringify(before));

  // The game screen is a touch screen too: tap the held hotbar slot for the bag, the Options
  // tab, a setting, then ✕ to close.
  const canvas = await p.evaluate(() => { const r = document.querySelector('#fa-game canvas:not(.fa-gl)').getBoundingClientRect(); return { x: r.x, y: r.y, s: r.width / 320 }; });
  const tapGame = async (gx, gy) => {
    const pt = { x: canvas.x + gx * canvas.s, y: canvas.y + gy * canvas.s };
    await touch('touchStart', [pt]); await frame(p); await touch('touchEnd', []); await frame(p); await frame(p);   // (each seen by the game)
  };
  const ui = () => dbg('return d.S.ui ? d.S.ui.screen : null');
  // a button of the kit's menu frame (Options, the main menu), by its text, tapped with a finger
  const tapFrame = async (label, sel = '.fa-frame-item') => {
    const pt = await p.evaluate(([l, s]) => { const el = [...document.querySelectorAll(`#fa-frame ${s}`)].find((e) => e.offsetParent && e.textContent.trim().startsWith(l)); if (!el) return null; el.scrollIntoView({ block: 'nearest' }); const r = el.getBoundingClientRect(); return { x: r.x + r.width * 0.3, y: r.y + r.height / 2 }; }, [label, sel]);
    if (!pt) return false;
    await touch('touchStart', [pt]); await touch('touchEnd', []); await frame(p); await frame(p);   // (a quick tap: a slow frame between down and up would be a long press)
    return true;
  };
  const frameTitle = () => p.evaluate(() => { const f = document.getElementById('fa-frame'); return f && !f.hidden ? f.querySelector('.fa-frame-title, .fa-frame-logo')?.textContent || '?' : null; });
  await tapGame(70 + 0 * 20 + 10, 215);
  const bag = await ui();
  await tapGame(160 - 4 * 24 + 2 * 48 + 23, 48);          // Bag, Craft, Options, Guide
  const opts = await frameTitle();
  const fps0 = await dbg('return d.S.opts.debug');
  await tapFrame('Debug info');
  const fps1 = await dbg('return d.S.opts.debug');
  await p.screenshot({ path: path.join(OUT, 'cragmoor-options.png'), clip: TOP });
  await tapFrame('✕', '.fa-frame-close');
  const closed = [await ui(), await frameTitle()];
  check('touching the game screen: hotbar → bag → the Options tab (the kit\'s menu) → a setting → ✕', bag === 'bag' && opts === 'Options' && fps1 === !fps0 && closed[0] === null && closed[1] === null, `${bag} → ${opts} → debug ${fps0}→${fps1} → ${closed}`);

  // Change a block next to the player, save through the pause menu, reload: it's still there.
  const spot = await dbg(`const P = d.S.player; const x = Math.floor(P.x) + 2, z = Math.floor(P.z) + 2;
    let y = 120; while (y > 1 && d.world.get(x, y, z) <= 0) y--; y += 3;
    d.world.set(x, y, z, 38, 0); return [x, y, z, d.world.get(x, y, z)];`);
  await p.keyboard.press('Enter');                 // pausing saves everything at once; wait until it's stored
  let stored = false;
  for (let i = 0; i < 40 && !stored; i++) {
    await p.waitForTimeout(250);
    stored = !!await dbg(`const w = d.world, key = Math.floor(a[0] / 16) + ',' + Math.floor(a[2] / 16);
      return import('/kit/vault.js').then((m) => m.vault.idle()).then(() => w.db.get(key)).then((r) => !!r)`, spot);
  }
  check('pausing writes the changed ground to the phone at once', stored);
  const wid = await dbg('return d.S.worldId');
  await p.reload();
  await until(() => dbg('return d.S.phase === "title" && d.home.page === "main" && d.savedWorlds().length > 0'), 15000, 250);
  const opened = await dbg('return [d.S.phase, d.home.page, d.savedWorlds()[0]?.id]');
  check('reopening shows the main menu with Continue for that world, not the pause menu', !/Resume/.test(await menu(p)) && opened[0] === 'title' && opened[1] === 'main' && opened[2] === wid, `${opened} (world ${wid})`);
  await p.screenshot({ path: path.join(OUT, 'cragmoor-main-menu.png'), clip: TOP });
  check('…on the kit\'s menu frame, Continue first', (await frameTitle()) === 'CRAGMOOR' && /^Continue/.test(await p.evaluate(() => document.querySelector('#fa-frame .fa-frame-item.sel')?.textContent || '')));
  await press(p, 'ArrowDown'); await press(p, 'z');                // Singleplayer: the worlds list
  await until(() => dbg('return d.home.page === "single"'), 5000);
  const listed = await dbg('return [d.home.page, d.savedWorlds().length]');
  await p.screenshot({ path: path.join(OUT, 'cragmoor-worlds.png'), clip: TOP });
  check('A on Singleplayer shows the worlds list with that world', listed[0] === 'single' && listed[1] >= 1, String(listed));
  await p.keyboard.press('z');                                     // A plays the selected world
  let back = null;
  for (let i = 0; i < 20 && back !== 'play'; i++) { await p.waitForTimeout(250); back = await dbg('return d.S.phase'); }
  check('A plays it again from the list', back === 'play' && await dbg('return d.S.worldId') === wid);
  let got = -1;
  for (let i = 0; i < 30 && got !== spot[3]; i++) { await p.waitForTimeout(500); got = await dbg('return d.world.get(a[0], a[1], a[2])', spot); }
  check('a changed block survives a reload (IndexedDB)', got === spot[3] && spot[3] > 0, `wanted ${spot[3]}, got ${got}`);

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
  const mode = await p.evaluate(() => [...document.querySelectorAll('#fa-frame .fa-frame-item')].find((e) => /Game mode/.test(e.textContent))?.textContent || '');
  await p.screenshot({ path: path.join(OUT, 'cragmoor-new-creative.png'), clip: TOP });
  await tapFrame('Create New World');
  const fresh = (await until(async () => { const f = await dbg('return [d.S.phase, d.S.creative]'); return f[0] === 'play' && f; }, 20000)) || await dbg('return [d.S.phase, d.S.creative]');
  check('main menu → Create New World → Creative starts a creative world', /Creative/.test(mode) && fresh[0] === 'play' && fresh[1] === true, `${mode} → ${fresh}`);
  check('no errors', !p.errors.length, p.errors.join('; '));
  await ctx.close(); await b.close();
  done();
})();
