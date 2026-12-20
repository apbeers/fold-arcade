// Cragmoor in the browser, on the Duo with real touch events: the world loads and renders
// (software WebGL, so slowly), dragging on the look pad turns the view, holding it still mines
// the block in the crosshair, and a block changed in the world is still there after a reload
// (edited chunks are kept in IndexedDB through k.db). Tapping the game screen works its menus.
// Texture packs: browser/cragmoor-textures.cjs.
//
//   node tools/tests/browser/cragmoor.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, menu, check, done, until } = require('../lib/browser.cjs');

const TOP = { x: 0, y: 0, width: 669, height: 471 };

(async () => {
  const b = await launch({ gl: true });
  // Shadows off (nothing here looks at them), Shaders on by default and checked below
  const { ctx, p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, fast3d: { shadows: false } });
  const dbg = (fn, arg) => p.evaluate(async ([src, a]) => {
    const m = await import('/games/cragmoor/game.js');
    try { return new Function('d', 'a', src)(m._debug, a); } catch { return null; }   // the world may not be up yet
  }, [fn, arg]);
  await p.goto(BASE + 'play.html?g=cragmoor');
  let loaded = 0;
  for (let i = 0; i < 40 && loaded < 9; i++) { await p.waitForTimeout(500); loaded = await dbg('return d.world.chunks.size'); }
  check('the world loads chunks behind the title', loaded >= 9, `${loaded} chunks`);
  await p.screenshot({ path: path.join(OUT, 'cragmoor-title.png'), clip: TOP });
  // Shaders (on by default) draws through its own passes, the title's world too: check it's really
  // in use, then turn it off for the rest, since software WebGL here is far too slow for it.
  const rich = await dbg('return d.S.opts.shaders === true && !!(d.R && d.R.rich && d.R.post && d.R.post.rt)');
  check('Shaders mode renders through post-processing', rich);
  await dbg('d.S.opts.shaders = false; d.S.optsChanged = true;');

  await p.keyboard.press('z'); await p.waitForTimeout(150);   // Singleplayer: no worlds yet, so a new world: its preset first
  const presetPage = await dbg('const pg = d.titlePage(); return [d.home.page, d.home.focus, pg.items.filter((o) => o.card).map((o) => o.key)]');
  await p.screenshot({ path: path.join(OUT, 'cragmoor-preset.png'), clip: TOP });
  check('a new world asks how much is in it first: Plain picked, then the presets with more', presetPage && presetPage[0] === 'preset' && presetPage[1] === 0 && presetPage[2][0] === 'plain' && presetPage[2].length >= 5, JSON.stringify(presetPage));
  await p.keyboard.press('z'); await p.waitForTimeout(300);   // A: Plain → Create New World
  const onPlain = await dbg('return [d.home.page, d.home.preset]');
  check('…A takes Plain to Create New World', onPlain && onPlain[0] === 'create' && onPlain[1] === 'plain', JSON.stringify(onPlain));
  await p.screenshot({ path: path.join(OUT, 'cragmoor-create.png'), clip: TOP });
  const gen0 = await dbg('return JSON.stringify(d.S.gen)');

  // Customise land (Y): drag the Villages slider with a real finger on the game screen, then look at the
  // kinds of land, then Reset (the rest of this test plays the default land)
  const cdp0 = await ctx.newCDPSession(p);
  const finger = (type, pts) => cdp0.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const scr = await p.evaluate(() => { const r = document.querySelector('#fa-game canvas:not(.fa-gl)').getBoundingClientRect(); return { x: r.x, y: r.y, s: r.width / 320 }; });
  const at = (gx, gy) => ({ x: scr.x + gx * scr.s, y: scr.y + gy * scr.s });
  await p.keyboard.press('v'); await p.waitForTimeout(150);
  const onLand = await dbg('return d.home.page');
  const row = 57 + 4 * 16.5 + 8;                                 // Villages and people: right column, fifth row
  await finger('touchStart', [at(172, row)]); await p.waitForTimeout(60);
  for (let x = 180; x <= 300; x += 20) { await finger('touchMove', [at(x, row)]); await p.waitForTimeout(40); }
  await finger('touchEnd', []); await p.waitForTimeout(150);
  const vill = await dbg('return d.home.custom && d.home.custom.villages');
  await p.screenshot({ path: path.join(OUT, 'cragmoor-land.png'), clip: TOP });
  check('Create New World → Y: Customise land, and a finger drags a slider', onLand === 'land' && vill === 3, `${onLand}, villages ${vill}`);
  await p.keyboard.press('v'); await p.waitForTimeout(150);
  await p.screenshot({ path: path.join(OUT, 'cragmoor-biomes.png'), clip: TOP });
  await p.keyboard.press('x'); await p.waitForTimeout(100);   // B: back to the sliders
  await finger('touchStart', [at(100, 199)]); await p.waitForTimeout(60); await finger('touchEnd', []); await p.waitForTimeout(150);   // Reset
  await p.keyboard.press('x'); await p.waitForTimeout(300);   // B: back to Create New World, the world behind remade
  const reset = await dbg('return [d.home.page, d.home.custom, JSON.stringify(d.S.gen)]');
  check('…Reset and back: Plain’s own land again', reset && reset[0] === 'create' && reset[1] === null && reset[2] === gen0, JSON.stringify(reset).slice(0, 200));
  await p.keyboard.press('z');                                  // Create
  let ph = '';
  for (let i = 0; i < 20 && ph !== 'play'; i++) { await p.waitForTimeout(500); ph = await dbg('return d.S.player.frozen ? \'frozen\' : d.S.phase'); }
  check('Singleplayer → Create New World → A starts the game', ph === 'play', ph);
  const music = await p.evaluate(async () => (await import('/kit/music.js')).playing());
  check('calm music is playing', music === true);
  await p.screenshot({ path: path.join(OUT, 'cragmoor-play.png'), clip: TOP });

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
  await p.waitForTimeout(400);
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
    await touch('touchStart', [pt]); await p.waitForTimeout(120); await touch('touchEnd', []); await p.waitForTimeout(700);
  };
  const ui = () => dbg('return d.S.ui ? d.S.ui.screen : null');
  await tapGame(70 + 0 * 20 + 10, 215);
  const bag = await ui();
  await tapGame(160 - 4 * 24 + 2 * 48 + 23, 48);          // Bag, Craft, Options, Guide
  const opts = await ui();
  const fps0 = await dbg('return d.S.opts.debug');
  await tapGame(150, await dbg("return d.optionY('Debug')"));
  const fps1 = await dbg('return d.S.opts.debug');
  await p.screenshot({ path: path.join(OUT, 'cragmoor-options.png'), clip: TOP });
  await tapGame(302, 48);
  const closed = await ui();
  check('touching the game screen: hotbar → bag → Options → a setting → ✕', bag === 'bag' && opts === 'options' && fps1 === !fps0 && closed === null, `${bag} → ${opts} → debug ${fps0}→${fps1} → ${closed}`);

  // Change a block next to the player, save through the pause menu, reload: it's still there.
  const spot = await dbg(`const P = d.S.player; const x = Math.floor(P.x) + 2, z = Math.floor(P.z) + 2;
    let y = 120; while (y > 1 && d.world.get(x, y, z) <= 0) y--; y += 3;
    d.world.set(x, y, z, 38, 0); return [x, y, z, d.world.get(x, y, z)];`);
  await p.keyboard.press('Enter');                 // pausing saves everything at once; wait until it's stored
  const stored = !!await until(() => dbg(`const w = d.world, key = Math.floor(a[0] / 16) + ',' + Math.floor(a[2] / 16);
      return w.db.get(w.worldId + ':' + key).then((r) => !!r)`, spot), 30000, 250);
  check('pausing writes the changed ground to the phone at once', stored);
  const wid = await dbg('return d.S.worldId');
  // reopening: a busy machine can take a while to load the page and the game (software WebGL), so wait for it
  await p.reload({ timeout: 120000 });
  await until(() => dbg("return d.S?.phase === 'title' && d.home?.page === 'main' && d.savedWorlds().length > 0"), 60000, 250);
  const opened = await dbg('return [d.S.phase, d.home.page, d.savedWorlds()[0]?.id]');
  check('reopening shows the main menu, that world first in Singleplayer, not the pause menu', !/Resume/.test(await menu(p)) && opened[0] === 'title' && opened[1] === 'main' && opened[2] === wid, `${opened} (world ${wid})`);
  await p.screenshot({ path: path.join(OUT, 'cragmoor-title-main.png'), clip: TOP });
  await p.keyboard.press('z'); await p.waitForTimeout(200);    // Singleplayer: Select World, the newest picked
  await p.screenshot({ path: path.join(OUT, 'cragmoor-select-world.png'), clip: TOP });
  await p.keyboard.press('z');                                 // Play Selected World
  const back = await until(async () => (await dbg('return d.S.phase')) === 'play' && 'play', 30000, 250);
  check('Singleplayer → A goes back into it', back === 'play' && await dbg('return d.S.worldId') === wid);
  const got = await until(async () => { const v = await dbg('return d.world.get(a[0], a[1], a[2])', spot); return v === spot[3] ? v : null; }, 60000, 500) ?? await dbg('return d.world.get(a[0], a[1], a[2])', spot);
  check('a changed block survives a reload (IndexedDB)', got === spot[3] && spot[3] > 0, `wanted ${spot[3]}, got ${got}`);

  // Menu → New game asks Survival, Peaceful or Creative.
  // (each step waits for what it leads to, never a fixed time: a busy machine can take seconds to start a world)
  await p.keyboard.press('Enter'); await until(async () => (await menu(p)) !== 'closed');
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter');
  const sub = (await until(async () => { const m = await menu(p); return /New Creative game/.test(m) && m; })) || await menu(p);
  // (down to New Creative game, seeing each press land: a key pressed and let go within one slow frame is missed)
  const selected = () => p.evaluate(() => document.querySelector('#fa-menu button.sel')?.textContent || '');
  for (let i = 0; i < 6 && !/New Creative game/.test(await selected()); i++) { const was = await selected(); await p.keyboard.press('ArrowDown'); await until(async () => (await selected()) !== was, 3000, 50); }
  await p.keyboard.press('Enter');
  const isFresh = (f) => f[0] === 'title' && f[1] === true;
  const fresh = (await until(async () => { const f = await dbg('return [d.S.phase, d.S.creative]'); return isFresh(f) && f; }, 20000)) || await dbg('return [d.S.phase, d.S.creative]');
  await p.screenshot({ path: path.join(OUT, 'cragmoor-new-creative.png'), clip: TOP });
  check('menu → New game → New Creative game starts a creative world', /New Survival game/.test(sub) && /New Peaceful game/.test(sub) && /New Creative game/.test(sub) && isFresh(fresh), `${sub.replace(/\s+/g, ' ').slice(0, 120)} → ${fresh}`);
  check('no errors', !p.errors.length, p.errors.join('; '));
  await ctx.close(); await b.close();
  done();
})();
