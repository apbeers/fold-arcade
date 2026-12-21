// Cragmoor's controls, every way to play, on one world in one page: the world loads and renders behind the
// title, A starts it (Shaders draws through its post-processing); on the Duo with real touch events, dragging
// the look pad turns the view, B held and dragged off still looks, holding still mines, tapping the game screen
// works its menus, and the phone's Options list; with a controller (a stand-in for the browser's gamepad), the
// touch controller goes, the left stick walks, the right stick turns, B mines; then the same page as a computer
// (1440 × 900, the kit's desktop layout): the 3D world fills the window, Controls → Interface size, the main menu
// by mouse and Enter, the mouse captured (pointer lock, a stand-in: headless browsers have none; the kit's
// capture, release and "Click to play" are what's tested), WASD and the mouse, Invert mouse, Shift sneaks, left
// click mines, right click places, wheel and 1-9, Q drops, E's bag with drag-and-drop, right click and
// shift-click, Esc closes the bag then pauses, T's Ask never moves you, Graphics → Resolution, F3. The world's
// saving, reloading and menus: browser/cragmoor-worlds.cjs.
// The 3D view is drawn only for the screenshots and the checks of what's drawn (draws: 'asked', lib/browser.cjs):
// the rest is the game's own doing. Screenshots: tools/tests/out/cragmoor-*.png, desktop-cragmoor-*.png.
//
//   node tools/tests/browser/cragmoor.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, asComputer, page, menu, check, done, frame, draw3d, press, until } = require('../lib/browser.cjs');

const TOP = { x: 0, y: 0, width: 669, height: 471 };
// Stand-ins for what a headless browser lacks. The browser's pointer lock: request captures at once, exit (or the
// player's Esc, __escLock()) lets go, both with the pointerlockchange event a real browser sends. A controller:
// window.__pad (null: none), connected with __plugPad(true).
const standIns = () => {
  let el = null;
  Object.defineProperty(document, 'pointerLockElement', { get: () => el, configurable: true });
  const changed = () => setTimeout(() => document.dispatchEvent(new Event('pointerlockchange')), 0);
  Element.prototype.requestPointerLock = function () { window.__lockAsks = (window.__lockAsks || 0) + 1; if (el !== this) { el = this; changed(); } return Promise.resolve(); };
  document.exitPointerLock = () => { if (el) { el = null; changed(); } };
  window.__escLock = () => document.exitPointerLock();
  window.__pad = null;
  navigator.getGamepads = () => [window.__pad];
  window.__plugPad = (on) => {
    window.__pad = on ? { id: 'Test controller', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) } : null;
    dispatchEvent(new Event(on ? 'gamepadconnected' : 'gamepaddisconnected'));
  };
};

(async () => {
  const b = await launch({ gl: true });
  const { ctx, p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, draws: 'asked' });
  await ctx.addInitScript(standIns);
  const dbg = (fn, arg) => p.evaluate(async ([src, a]) => {
    const m = await import('/games/cragmoor/game.js');
    try { return new Function('d', 'a', src)(m._debug, a); } catch { return null; }   // the world may not be up yet
  }, [fn, arg]);
  await p.goto(BASE + 'play.html?g=cragmoor');
  const chunks = () => dbg('return d.world.chunks.size');
  await until(async () => (await chunks()) >= 9, 20000, 250);
  const loaded = await chunks();
  check('the world loads chunks behind the title', loaded >= 9, `${loaded} chunks`);
  await draw3d(p); await p.screenshot({ path: path.join(OUT, 'cragmoor-title.png'), clip: TOP });

  // main menu → Singleplayer → Create New World → create, each press seen landing on the next page
  const where = () => dbg('return d.S.phase + ":" + d.home.page');
  for (let i = 0; i < 4 && (await dbg("return d.S.phase")) === 'title'; i++) { const was = await where(); await press(p, 'z'); await until(async () => (await where()) !== was, 3000, 50); }
  const phase = () => dbg('return d.S.player.frozen ? \'frozen\' : d.S.phase');
  await until(async () => (await phase()) === 'play', 10000, 250);
  const ph = await phase();
  check('A starts the game', ph === 'play', ph);
  const music = await p.evaluate(async () => (await import('/kit/music.js')).playing());
  check('calm music is playing', music === true);
  // Shaders (on by default) draws through its own passes: check it's really in use, then turn it off for the
  // rest (software WebGL is far too slow for it)
  await draw3d(p); await p.screenshot({ path: path.join(OUT, 'cragmoor-play.png'), clip: TOP });
  const rich = await dbg('return !!(d.R && d.R.rich && d.R.post && d.R.post.rt)');
  check('Shaders mode renders through post-processing', rich);
  await dbg('d.S.opts.shaders = false; d.S.optsChanged = true;');
  await until(() => dbg('return !d.R.rich && !d.S.optsChanged'), 5000);

  // ---------------------------------------------------------------- touch (the Duo)
  const cdp = await ctx.newCDPSession(p);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const look = await p.evaluate(() => { const r = document.querySelector('.pad-look').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width }; });

  // Drag sideways: the view turns (each move seen by the game before the next).
  const yaw0 = await dbg('return d.S.player.yaw');
  await touch('touchStart', [{ x: look.x, y: look.y }]);
  for (let i = 1; i <= 8; i++) { await touch('touchMove', [{ x: look.x + i * 10, y: look.y }]); await frame(p); }
  await touch('touchEnd', []); await frame(p);
  const yaw1 = await dbg('return d.S.player.yaw');
  check('dragging the look pad turns the view', Math.abs(yaw1 - yaw0) > 0.2, `yaw ${yaw0.toFixed(2)} → ${yaw1.toFixed(2)}`);

  // Press B and drag off it: B stays held and the drag turns the view.
  const bBtn = await p.evaluate(() => { const r = document.querySelector('.pad-btn-b').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  const yawB0 = await dbg('return d.S.player.yaw');
  await touch('touchStart', [bBtn]); await frame(p);
  for (let i = 1; i <= 8; i++) { await touch('touchMove', [{ x: bBtn.x - i * 10, y: bBtn.y }]); await frame(p); }
  const bHeld = await p.evaluate(() => document.querySelector('.pad-btn-b').classList.contains('on'));
  await touch('touchEnd', []); await frame(p);
  const yawB1 = await dbg('return d.S.player.yaw');
  check('holding B and dragging off it keeps B held and looks around', bHeld && Math.abs(yawB1 - yawB0) > 0.2, `B held ${bHeld}, yaw ${yawB0.toFixed(2)} → ${yawB1.toFixed(2)}`);

  // Look straight down at the ground and hold still: that mines.
  const lookDown = async () => {
    await dbg('d.S.player.pitch = -1.5; d.S.player.frozen = false;');
    await until(() => dbg('const t = d.S.target; return !!t && t.y < d.S.player.y'), 5000);
    return dbg('const t = d.S.target; return t ? [t.x, t.y, t.z, d.world.get(t.x, t.y, t.z)] : null');
  };
  const mines = (at) => until(() => dbg('const [x,y,z,id] = a; return id > 0 && (d.world.get(x, y, z) !== id || (d.S.player.mine && d.S.player.mine.progress > 0.3));', at || [0, 0, 0, 0]), 8000, 100);
  const before = await lookDown();
  await touch('touchStart', [{ x: look.x, y: look.y }]);
  const mined = await mines(before);
  await touch('touchEnd', []);
  check('holding still on the look pad mines the block in the crosshair', !!before && !!mined, JSON.stringify(before));

  // The game screen is a touch screen too: tap the held hotbar slot for the bag, the Options tab, a setting,
  // then ✕ to close.
  const canvas = await p.evaluate(() => { const r = document.querySelector('#fa-game canvas:not(.fa-gl)').getBoundingClientRect(); return { x: r.x, y: r.y, s: r.width / 320 }; });
  const tapGame = async (gx, gy) => {
    const pt = { x: canvas.x + gx * canvas.s, y: canvas.y + gy * canvas.s };
    await touch('touchStart', [pt]); await frame(p); await touch('touchEnd', []); await frame(p); await frame(p);   // (each seen by the game)
  };
  const ui = () => dbg('return d.S.ui ? d.S.ui.screen : null');
  const tapFrame = async (label, sel = '.fa-frame-item') => {
    const pt = await p.evaluate(([l, s]) => { const el = [...document.querySelectorAll(`#fa-frame ${s}`)].find((e) => e.offsetParent && e.textContent.trim().startsWith(l)); if (!el) return null; el.scrollIntoView({ block: 'nearest' }); const r = el.getBoundingClientRect(); return { x: r.x + r.width * 0.3, y: r.y + r.height / 2 }; }, [label, sel]);
    if (!pt) return false;
    await touch('touchStart', [pt]); await touch('touchEnd', []); await frame(p); await frame(p);   // (a quick tap: a slow frame between down and up would be a long press)
    return true;
  };
  const frameTitle = () => p.evaluate(() => { const f = document.getElementById('fa-frame'); return f && !f.hidden ? f.querySelector('.fa-frame-title, .fa-frame-logo')?.textContent || '?' : null; });
  await tapGame(70 + 0 * 20 + 10, 215);
  const bag = await ui();
  await frame(p); await frame(p);
  await tapFrame('Options');                              // the tabs (Bag, Craft, Options, Guide) are buttons on the kit's frame
  const opts = await frameTitle();
  const fps0 = await dbg('return d.S.opts.debug');
  await tapFrame('Debug info');
  const fps1 = await dbg('return d.S.opts.debug');
  await draw3d(p); await p.screenshot({ path: path.join(OUT, 'cragmoor-options.png'), clip: TOP });
  await tapFrame('✕', '.fa-frame-close');
  const closed = [await ui(), await frameTitle()];
  check('touching the game screen: hotbar → bag → the Options tab (the kit\'s menu) → a setting → ✕', bag === 'bag' && opts === 'Options' && fps1 === !fps0 && closed[0] === null && closed[1] === null, `${bag} → ${opts} → debug ${fps0}→${fps1} → ${closed}`);
  const phoneOpts = await dbg('return d.optionRows().map((r) => r.label)');
  check('a phone\'s Options list: Look speed, Invert look, Debug info; no Resolution', !!phoneOpts && phoneOpts.includes('Debug info') && phoneOpts.includes('Look speed') && phoneOpts.includes('Invert look') && !phoneOpts.includes('Resolution'), phoneOpts?.join(', '));
  if (fps1 !== fps0) await dbg('d.S.opts.debug = a', fps0);

  // ---------------------------------------------------------------- a controller
  const pad = (fn) => p.evaluate(fn);
  await pad(() => window.__plugPad(true));
  const ctl = await until(() => p.evaluate(() => (document.body.dataset.controller === '1' && document.getElementById('fa-pad').hidden ? 'on' : null)), 5000);
  check('a controller connected: the touch controller goes away', ctl === 'on', await p.evaluate(() => `${document.body.dataset.controller} ${document.body.dataset.mode} ${document.getElementById('fa-pad').hidden}`));
  await dbg('const P = d.S.player; P.pitch = 0; P.vx = P.vz = 0;');
  const at0 = await dbg('return [d.S.player.x, d.S.player.z]');
  await pad(() => { window.__pad.axes[1] = -1; });
  const walked = await until(async () => { const q = await dbg('return [d.S.player.x, d.S.player.z]'); return Math.hypot(q[0] - at0[0], q[1] - at0[1]) > 0.5 ? q : null; }, 8000);
  await pad(() => { window.__pad.axes[1] = 0; });
  check('…its left stick walks', !!walked, JSON.stringify([at0, walked]));
  const cy0 = await dbg('return d.S.player.yaw');
  await pad(() => { window.__pad.axes[2] = 0.9; });
  const turned = await until(async () => { const y = await dbg('return d.S.player.yaw'); return Math.abs(y - cy0) > 0.3 ? y : null; }, 5000, 50);
  await pad(() => { window.__pad.axes[2] = 0; });
  check('…its right stick turns the view', turned !== null, `${cy0} → ${turned}`);
  const below = await lookDown();
  await pad(() => { window.__pad.buttons[1] = { pressed: true, value: 1 }; });
  const padMined = await mines(below);
  await pad(() => { window.__pad.buttons[1] = { pressed: false, value: 0 }; });
  check('…holding its B mines the block in the crosshair', !!below && !!padMined, JSON.stringify(below));
  await pad(() => window.__plugPad(false));
  const back = await until(() => p.evaluate(() => (!document.getElementById('fa-pad').hidden ? 'back' : null)), 5000);
  check('…and unplugged, the touch controller is back', back === 'back');

  // ---------------------------------------------------------------- a computer (keyboard and mouse)
  // The same page as a computer: 1440 × 900, the kit's desktop layout (asComputer, lib/browser.cjs).
  await asComputer(p);
  // software WebGL is slow at this size: the lowest graphics and half sharpness (Options → Graphics, Resolution)
  const fast = () => dbg("Object.assign(d.S.opts, { graphics: 'low', render: 0.5, shadows: false, shaders: false })");
  // Options → Save and quit (a click): Select World; Esc back to the main menu (a world kept, so Continue first)
  // (a screen that changes shape mid-game pauses it, as when a phone is turned: Resume)
  if (await until(async () => /Resume/.test(await menu(p)), 3000)) await p.click('#fa-menu button:has-text("Resume")');
  await until(async () => (await menu(p)) === 'closed', 3000);
  await dbg('d.openOptions()');
  await until(async () => (await frameTitle()) === 'Options', 10000);
  await p.click('#fa-frame .fa-frame-item:has-text("Save and quit")');
  await until(async () => (await frameTitle()) === 'Select World', 15000);
  await p.keyboard.press('Escape');
  const mainMenu = () => p.evaluate(() => [...document.querySelectorAll('#fa-frame .fa-frame-item')].some((e) => e.offsetParent && e.textContent.trim().startsWith('Singleplayer')));
  await until(mainMenu, 10000);
  await fast();
  // game pixels to the window: the 2D layer fills the window too (wideView), k.view says where 0,0 is
  const scr = await p.evaluate(async () => {
    const r = document.querySelector('#fa-game canvas:not(.fa-gl)').getBoundingClientRect(), v = (await import('/games/cragmoor/game.js'))._debug.kk.view;
    return { x: r.x - v.x * r.width / v.w, y: r.y - v.y * r.height / v.h, s: r.width / v.w };
  });
  const at = (gx, gy) => [scr.x + gx * scr.s, scr.y + gy * scr.s];
  const gl = await p.evaluate(() => { const r = document.querySelector('canvas.fa-gl').getBoundingClientRect(); return [r.width, r.height]; });
  check('a computer: the 3D world fills the whole window round the game screen', gl[0] === 1440 && gl[1] === 900, gl.join('×'));
  await draw3d(p); await p.screenshot({ path: path.join(OUT, 'desktop-cragmoor-title.png') });

  // Controls → Interface size: the 320 × 225 smaller on a big screen, the view reaching further; then back
  {
    const viewW = () => dbg('return d.kk.view.w');
    const w0 = await viewW();
    // (Esc goes back through the title's pages first, then opens the pause menu)
    let opened = null;
    const seen = () => p.evaluate(() => (document.getElementById('fa-menu').hidden ? 'page ' + [...document.querySelectorAll('#fa-frame .fa-frame-item')].map((e) => e.textContent).join() : 'menu'));
    for (let i = 0; i < 3 && !opened; i++) {
      const was = await seen();
      await p.keyboard.press('Escape');
      opened = (await until(async () => { const s = await seen(); return s !== was && s; }, 5000)) === 'menu';
    }
    const hint = await until(() => p.evaluate(() => document.getElementById('fa-keyhint').textContent), 3000);
    check('…the keys shown across the top while paused', /Space: Jump/.test(hint) && /Left click: Mine/.test(hint), hint);
    if (opened) await p.click('#fa-menu button:has-text("Controls")');
    const sel = opened && await until(() => p.$('.fa-ctl-ui'), 5000);
    const mouseRow = await p.evaluate(() => [!!document.querySelector('.fa-ctl-sens'), document.querySelector('.fa-ctl-mouse input[type=checkbox]')?.checked]);
    if (sel) await p.selectOption('.fa-ctl-ui', '0.7');
    const w1 = await until(async () => { const w = await viewW(); return w > w0 * 1.3 ? w : null; }, 5000);
    if (sel) await p.selectOption('.fa-ctl-ui', '1');
    const w2 = await until(async () => { const w = await viewW(); return Math.abs(w - w0) < 0.5 ? w : null; }, 5000);
    check('Controls: mouse speed, Invert mouse (off), and Interface size 70% makes the game\'s screen smaller, 100% puts it back', mouseRow[0] && mouseRow[1] === false && !!w1 && !!w2, `${JSON.stringify(mouseRow)} ${w0}, ${w1}, ${w2}`);
    await p.keyboard.press('Escape'); await frame(p);
    if (await p.evaluate(() => !document.getElementById('fa-menu').hidden)) await p.keyboard.press('Escape');
    await until(() => p.evaluate(() => document.getElementById('fa-menu').hidden), 3000);
  }

  // the main menu by mouse: hovering picks, a click opens (Singleplayer: the worlds list); Enter works as A
  const single = await p.evaluate(() => { const el = [...document.querySelectorAll('#fa-frame .fa-frame-item')].find((e) => e.textContent.trim().startsWith('Singleplayer')); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await p.mouse.move(single.x, single.y);
  const focus = await until(() => p.evaluate(() => { const t = document.querySelector('#fa-frame .fa-frame-item.sel .fa-frame-label')?.textContent; return t === 'Singleplayer' ? t : null; }), 3000);
  await p.mouse.click(single.x, single.y);
  const pg = await until(() => dbg("return d.home.page === 'single' ? 'single' : null"), 5000);
  check('the main menu: the mouse picks what it is over, a click opens Singleplayer (the worlds list)', focus === 'Singleplayer' && pg === 'single', `${focus}, ${pg}`);
  await p.mouse.move(5, 5);
  await p.keyboard.press('Enter');
  const ph2 = await until(() => dbg("return d.S.phase === 'play' && !d.S.player.frozen ? 'play' : null"), 30000);
  check('…Enter plays the world', ph2 === 'play', ph2);
  await fast();

  // capturing the mouse: the kit asks for it, and lets it go for a screen to click on
  const locked = await until(() => p.evaluate(() => document.body.dataset.locked === '1'), 3000);
  check('playing captures the mouse (no "Click to play" then)', !!locked && await p.evaluate(() => document.getElementById('fa-click').hidden));
  // a dirt floor high in the open air, 15 × 15, to walk, mine and build on whatever the world's ground is
  // (over the highest ground near by: the floor's edge must be open air)
  await dbg(`const P = d.S.player, w = d.world, x0 = Math.floor(P.x), z0 = Math.floor(P.z);
    let top = Math.floor(P.y); for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) top = Math.max(top, w.surface(x0 + x, z0 + z));
    const y0 = top + 4;
    for (let x = -7; x <= 7; x++) for (let z = -7; z <= 7; z++) { w.set(x0 + x, y0 - 1, z0 + z, 2); for (let y = 0; y < 5; y++) w.set(x0 + x, y0 + y, z0 + z, 0); }
    Object.assign(P, { x: x0 + 0.5, y: y0, z: z0 + 0.5, vx: 0, vy: 0, vz: 0, flying: false, pitch: 0, yaw: 0, hand: 0 });
    P.inv[0] = { id: 3, n: 10 }; d.S.mobs.length = 0; d.S.creative = false;`);
  await until(() => dbg('return d.S.player.onGround'), 5000);
  const floorY = await dbg('return Math.floor(d.S.player.y) - 1');

  // WASD walks, the mouse turns; Invert mouse turns up and down the other way
  const walk = async (key) => {
    const p0 = await dbg('return [d.S.player.x, d.S.player.z]');
    await p.keyboard.down(key);
    await until(() => dbg(`return Math.hypot(d.S.player.x - ${p0[0]}, d.S.player.z - ${p0[1]}) > 0.5`), 8000, 100);
    await p.keyboard.up(key);
    const p1 = await dbg('return [d.S.player.x, d.S.player.z]');
    return Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
  };
  check('S walks you backwards', await walk('KeyS') > 0.5);
  const y0 = await dbg('return d.S.player.yaw');
  await p.evaluate(() => { for (let i = 0; i < 10; i++) dispatchEvent(new MouseEvent('mousemove', { movementX: 30, movementY: 0 })); });
  await frame(p);
  const y1 = await dbg('return d.S.player.yaw');
  check('moving the mouse turns the view', Math.abs(y1 - y0) > 0.3, `${y0.toFixed(2)} → ${y1.toFixed(2)}`);
  const pitchBy = () => p.evaluate(async () => {
    const d = (await import('/games/cragmoor/game.js'))._debug, a = d.S.player.pitch = 0;
    for (let i = 0; i < 5; i++) dispatchEvent(new MouseEvent('mousemove', { movementX: 0, movementY: 20 }));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return d.S.player.pitch - a;
  });
  const down = await pitchBy();
  // pause menu → Controls → Invert mouse
  await p.keyboard.press('Escape'); await until(() => p.evaluate(() => !document.getElementById('fa-menu').hidden), 3000);
  await p.click('#fa-menu button:has-text("Controls")'); await frame(p);
  await p.click('.fa-ctl-mouse input[type=checkbox]');
  await p.keyboard.press('Escape'); await frame(p);
  await p.click('#fa-menu button:has-text("Resume")'); await until(() => p.evaluate(() => document.body.dataset.locked === '1'), 2000);
  const up = await pitchBy();
  await p.evaluate(() => { const r = JSON.parse(localStorage.getItem('fa:platform/device/keys')); r.v.invert = false; localStorage.setItem('fa:platform/device/keys', JSON.stringify(r)); });
  check('moving the mouse down looks down, and with Controls\' Invert mouse up', down < -0.05 && up > 0.05, `${down.toFixed(2)} ${up.toFixed(2)}`);
  await dbg('d.S.player.pitch = 0; d.kk.input.mouseInvert = false');

  // Shift sneaks: slower, and you stop at the edge of the floor
  await dbg(`const P = d.S.player; P.x = Math.floor(P.x) + 0.5; P.z = Math.floor(P.z) + 0.5; P.yaw = 0;`);
  const edge = await dbg('return Math.floor(d.S.player.z)');
  await p.keyboard.down('ShiftLeft'); await p.keyboard.down('KeyW');
  const zStart = await dbg('return d.S.player.z');
  let zLast = zStart;   // walked a way and then stopped (at the edge)
  await until(async () => { const z = await dbg('return d.S.player.z'), still = Math.abs(z - zLast) < 0.02 && zStart - z > 2; zLast = z; return still; }, 12000, 500);
  const sneak = await dbg('return [d.S.player.sneaking, d.S.player.onGround, d.S.player.y]');
  await p.keyboard.up('KeyW'); await p.keyboard.up('ShiftLeft');
  check('Shift sneaks: walking forward stops you at the floor\'s edge', sneak[0] && sneak[1] && Math.floor(sneak[2]) === floorY + 1, JSON.stringify([edge, sneak, floorY]));
  // back to the middle of the floor
  await dbg(`const P = d.S.player; P.z += 6; P.vx = P.vz = 0; P.y = ${floorY} + 1;`);

  // look straight down: left click (held) mines the block underfoot, right click places one
  await dbg('d.S.player.pitch = -1.5');
  const mined0 = await dbg('return d.S.stats.mined');
  await p.mouse.move(720, 450);
  await p.mouse.down();
  const minedK = await until(() => dbg(`return d.S.stats.mined > ${mined0}`), 15000, 200);
  await p.mouse.up();
  check('holding the left button mines', !!minedK, await dbg('return JSON.stringify([!!d.S.target, d.S.player.mine, d.S.ui, d.S.phase, document.body.dataset.locked])'));
  await dbg(`const P = d.S.player, w = d.world, fx = Math.floor(P.x), fz = Math.floor(P.z);
    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) w.set(fx + x, ${floorY}, fz + z, 2);
    Object.assign(P, { y: ${floorY} + 1, vx: 0, vy: 0, vz: 0, pitch: -0.75, hand: 0 }); P.inv[0] = { id: 3, n: 10 };`);
  await until(() => dbg('return d.S.player.onGround && !!d.S.target'), 5000);
  const placed0 = await dbg('return d.S.stats.placed');
  await p.mouse.down({ button: 'right' }); await frame(p); await p.mouse.up({ button: 'right' });
  const placed = await until(() => dbg(`return d.S.stats.placed > ${placed0}`), 5000);
  check('a right click places the block in hand', !!placed);

  // the wheel and the number keys pick the hand's slot
  await p.mouse.wheel(0, 120); await frame(p);
  const h1 = await dbg('return d.S.player.hand');
  await press(p, 'Digit4');
  const h2 = await dbg('return d.S.player.hand');
  check('the wheel moves along the hotbar, 4 picks the fourth slot', h1 === 1 && h2 === 3, `${h1}, ${h2}`);

  // Q drops one
  const n0 = await dbg('d.S.player.hand = 0; return d.S.player.inv[0]?.n');
  await press(p, 'KeyQ');
  const n1 = await dbg('return [d.S.player.inv[0]?.n, d.S.loose.length]');
  check('Q drops one of what you hold', n1[0] === n0 - 1 && n1[1] > 0, JSON.stringify([n0, n1]));
  await draw3d(p); await p.screenshot({ path: path.join(OUT, 'desktop-cragmoor-play.png') });

  // E: the bag, the mouse free; drag an item to another slot, right click takes half, shift-click moves
  await press(p, 'KeyE');
  const bagD = await dbg('return d.S.ui && d.S.ui.screen');
  const freed = await until(() => p.evaluate(() => document.body.dataset.locked !== '1'), 2000);
  check('E opens the bag and lets go of the mouse', bagD === 'bag' && !!freed, `${bagD} ${freed}`);
  await dbg('const P = d.S.player; d.S.loose.length = 0; P.inv.fill(null); P.inv[0] = { id: 3, n: 10 };');
  const cells = await dbg("return d.cellsFor().map((c) => ({ kind: c.kind, i: c.i, x: c.x + c.s / 2, y: c.y + c.s / 2 }))");
  // (the bag is a canvas on the kit's menu frame, game pixels from row 56 down, stretched to the canvas's size)
  await frame(p); await frame(p);
  const cv = await p.evaluate(() => { const r = document.querySelector('#fa-frame .fa-frame-canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  const cell = (kind, i) => { const c = cells.find((q) => q.kind === kind && q.i === i); return [cv.x + c.x / 320 * cv.w, cv.y + (c.y - 56) / 168 * cv.h]; };
  await p.mouse.move(...cell('bag', 0)); await p.mouse.down(); await frame(p);
  for (let t = 1; t <= 6; t++) { const [ax, ay] = cell('bag', 0), [bx, by] = cell('bag', 5); await p.mouse.move(ax + (bx - ax) * t / 6, ay + (by - ay) * t / 6); await frame(p); }
  await p.mouse.up(); await frame(p);
  const dragged = await dbg('return [d.S.player.inv[0], d.S.player.inv[5]]');
  check('…dragging moves the stack to another slot', !dragged[0] && dragged[1]?.n === 10, JSON.stringify(dragged));
  await p.mouse.click(...cell('bag', 5), { button: 'right' }); await frame(p);
  const half = await dbg('return [d.S.player.inv[5]?.n, d.S.ui.held?.n]');
  await p.mouse.move(...cell('bag', 20)); await frame(p);
  await draw3d(p); await p.screenshot({ path: path.join(OUT, 'desktop-cragmoor-bag.png') });
  await p.mouse.click(...cell('bag', 20)); await frame(p);
  const put = await dbg('return [d.S.player.inv[20]?.n, d.S.ui.held]');
  check('…a right click takes half, and what you hold follows the mouse to a click that puts it down', half[0] === 5 && half[1] === 5 && put[0] === 5 && !put[1], JSON.stringify([half, put]));
  await p.keyboard.down('ShiftLeft'); await p.mouse.click(...cell('bag', 20)); await p.keyboard.up('ShiftLeft'); await frame(p);
  const moved = await dbg('return [d.S.player.inv[20], d.S.player.inv[5]?.n === 10]');
  check('…shift-click moves a stack from the bag onto the same in the hotbar', !moved[0] && moved[1], JSON.stringify(moved));

  // Esc closes the bag (not the pause menu); the mouse is captured again
  await p.keyboard.press('Escape'); await frame(p);
  const closedBag = await dbg('return d.S.ui');
  const m1 = await menu(p);
  const relock = await until(() => p.evaluate(() => document.body.dataset.locked === '1'), 2000);
  check('Esc closes the bag, not the game, and the mouse is captured again', closedBag === null && m1 === 'closed' && !!relock, `${JSON.stringify(closedBag)} ${m1} ${relock}`);
  // the browser lets go of the mouse (the player's Esc while it's captured): the pause menu
  await p.evaluate(() => window.__escLock());
  const m2 = await until(async () => { const m = await menu(p); return /Resume/.test(m) ? m : null; }, 3000) || await menu(p);
  check('Esc while playing pauses (the menu, the mouse let go)', /Resume/.test(m2) && /Controls/.test(m2), m2);
  await p.click('#fa-menu button:has-text("Resume")'); await frame(p);
  const relock2 = await until(() => p.evaluate(() => document.body.dataset.locked === '1'), 2000);
  check('Resume captures the mouse again', !!relock2);

  // T: Ask; typing there types, and never moves you
  const x0 = await dbg('return [d.S.player.x, d.S.player.z]');
  await press(p, 'KeyT');
  const chat = await until(() => p.evaluate(() => { const c = document.getElementById('fa-chat'); return c && !c.hidden ? 'open' : null; }), 3000);
  await p.click('.fa-chat-input');
  await p.keyboard.type('wasd world');
  const typed = await until(() => p.evaluate(() => { const v = document.querySelector('.fa-chat-input')?.value; return v === 'wasd world' ? v : null; }), 3000);
  for (let i = 0; i < 10; i++) await frame(p);   // (time for the game to have moved, if the keys reached it)
  const x1 = await dbg('return [d.S.player.x, d.S.player.z]');
  check('T opens Ask; typing WASD into it types, the player stays put', chat === 'open' && typed === 'wasd world' && Math.hypot(x1[0] - x0[0], x1[1] - x0[1]) < 0.2, JSON.stringify([chat, typed, x0, x1]));
  await p.keyboard.press('Escape'); await frame(p);
  const askGone = await p.evaluate(() => [document.getElementById('fa-chat').hidden, document.getElementById('fa-menu').hidden]);
  check('Esc (even while typing) closes Ask, straight back to the game it was opened from', askGone[0] && askGone[1], JSON.stringify(askGone));
  if (await p.evaluate(() => !document.getElementById('fa-menu').hidden)) await p.click('#fa-menu button:has-text("Resume")');

  // Graphics on a computer: Resolution too (the kit's selector, kept for Cragmoor on this computer); Options
  // keeps Debug info, with the stick's speed and invert (the mouse's are the kit's Controls)
  const optsD = await dbg('return d.optionRows().map((r) => r.label)');
  check('Options on a computer: Stick speed and Invert stick, Debug info; Resolution is in Graphics', !optsD.includes('Resolution') && optsD.includes('Debug info') && optsD.includes('Stick speed') && optsD.includes('Invert stick'), optsD.join(', '));
  await p.evaluate(() => (document.body.dataset.locked === '1' ? window.__escLock() : document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' }))));
  await until(() => p.evaluate(() => !document.getElementById('fa-menu').hidden), 3000);
  await p.evaluate(() => [...document.querySelectorAll('#fa-menu button')].find((e) => /Graphics/.test(e.textContent))?.click()); await frame(p);
  const gp = await menu(p);
  check('…the pause menu\'s Graphics: Auto, Low, Medium, High, Ultra and Resolution, kept on this device', ['Auto', 'Low', 'Medium', 'High', 'Ultra', 'Resolution'].every((w) => gp.includes(w)) && /this device/.test(gp), gp);
  await p.keyboard.press('Escape'); await frame(p);
  if (await p.evaluate(() => !document.getElementById('fa-menu').hidden)) await p.click('#fa-menu button:has-text("Resume")');
  await dbg('d.kk.graphics.setResolution(0.75)');
  const rs = await until(() => dbg('return d.kk.renderScale === 0.75 ? 0.75 : null'), 3000);
  await dbg("d.kk.graphics.setResolution('auto')");
  const auto = await until(() => dbg('return d.kk.renderScale !== 0.75 ? d.kk.graphics.resolutionLabel() : null'), 3000);
  check('…Resolution 75% draws the 3D view at three quarters sharpness, Auto follows Graphics', rs === 0.75 && /^Auto/.test(auto), `${rs} ${auto}`);
  const debug0 = await dbg('return d.S.opts.debug');
  await press(p, 'F3');
  const debug1 = await dbg('return d.S.opts.debug');
  check('…and F3 turns Debug info on', debug1 === !debug0, `${debug0} ${debug1} ${await menu(p)} ${await dbg('return JSON.stringify([d.S.ui, d.S.phase, d.kk.input.enabled])')}`);

  const manual = await p.evaluate(async () => (await import('/games/cragmoor/manual.js')).MANUAL.map((s) => s.title + ' ' + s.body).join(' '));
  check('the Guide (and so the manual) tells the keyboard and mouse', /Keyboard and mouse/.test(manual) && /Right click/.test(manual));
  check('no errors', !p.errors.length, p.errors.join('; '));
  await ctx.close(); await b.close();
  done();
})();
