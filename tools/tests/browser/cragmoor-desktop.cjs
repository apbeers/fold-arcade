// Cragmoor on a computer (1440 × 900, no touch screen): the 3D world fills the window, the main menu by mouse
// (hover picks, a click opens) and Enter; playing captures the mouse; WASD walks, the mouse turns (and Invert mouse
// turns it the other way), left click mines, right click places, the wheel and 1-9 pick, Shift sneaks, Q drops;
// E's bag with drag-and-drop, right click and shift-click; Esc closes the bag first, then pauses; T opens Ask and
// typing there never moves you, Esc closes it; Graphics → Resolution on a computer only, the phone's Options list unchanged.
// Pointer lock isn't there in a headless browser: a stand-in plays the browser's part (the kit's handling of
// capture, release and "Click to play" is what's tested). Screenshots: tools/tests/out/desktop-cragmoor-*.png.
//
//   node tools/tests/browser/cragmoor-desktop.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, launch, page, menu, check, done, frame, press, until, gameReady } = require('../lib/browser.cjs');

const VIEW = { width: 1440, height: 900 };
// The browser's pointer lock, played by a stand-in: request captures at once, exit (or the player's Esc,
// __escLock()) lets go, both with the pointerlockchange event a real browser sends.
const fakeLock = () => {
  let el = null;
  Object.defineProperty(document, 'pointerLockElement', { get: () => el, configurable: true });
  const changed = () => setTimeout(() => document.dispatchEvent(new Event('pointerlockchange')), 0);
  Element.prototype.requestPointerLock = function () { window.__lockAsks = (window.__lockAsks || 0) + 1; if (el !== this) { el = this; changed(); } return Promise.resolve(); };
  document.exitPointerLock = () => { if (el) { el = null; changed(); } };
  window.__escLock = () => document.exitPointerLock();
};

(async () => {
  const b = await launch({ gl: true });
  const { ctx, p } = await page(b, VIEW, { desktop: true });
  await ctx.addInitScript(fakeLock);
  const dbg = (fn, arg) => p.evaluate(async ([src, a]) => {
    const m = await import('/games/cragmoor/game.js');
    try { return new Function('d', 'a', src)(m._debug, a); } catch (e) { return 'ERR ' + e.message; }
  }, [fn, arg]);
  await p.goto(BASE + 'play.html?g=cragmoor'); await gameReady(p, 30000);
  await until(() => dbg('return d.world.chunks.size >= 9'), 30000);
  // software WebGL is slow at this size: the lowest graphics and half sharpness (Options → Graphics, Resolution)
  const fast = () => dbg("Object.assign(d.S.opts, { graphics: 'low', render: 0.5, shadows: false, shaders: false, farLand: 0 })");
  await fast();
  // game pixels to the window: the 2D layer fills the window too (wideView), k.view says where 0,0 is
  const scr = await p.evaluate(async () => {
    const r = document.querySelector('#fa-game canvas:not(.fa-gl)').getBoundingClientRect(), v = (await import('/games/cragmoor/game.js'))._debug.kk.view;
    return { x: r.x - v.x * r.width / v.w, y: r.y - v.y * r.height / v.h, s: r.width / v.w };
  });
  const at = (gx, gy) => [scr.x + gx * scr.s, scr.y + gy * scr.s];
  const gl = await p.evaluate(() => { const r = document.querySelector('canvas.fa-gl').getBoundingClientRect(); return [r.width, r.height]; });
  const hint = await p.evaluate(() => document.getElementById('fa-keyhint').textContent);
  check('the 3D world fills the whole window round the game screen, the keys shown across the top', gl[0] === 1440 && gl[1] === 900 && /Space: Jump/.test(hint) && /Left click: Mine/.test(hint), `${gl.join('×')} · ${hint}`);
  await p.screenshot({ path: path.join(OUT, 'desktop-cragmoor-title.png') });

  // Controls → Interface size: the 320 × 225 smaller on a big screen, the view reaching further; then back
  {
    const viewW = () => dbg('return d.kk.view.w');
    const w0 = await viewW();
    await p.keyboard.press('Escape');
    const opened = await until(() => p.evaluate(() => !document.getElementById('fa-menu').hidden), 5000);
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
    await frame(p); await frame(p);
  }

  // the title by mouse: hovering picks, a click opens; Enter works as A
  const single = await p.evaluate(() => { const el = [...document.querySelectorAll('#fa-frame .fa-frame-item')].find((e) => e.textContent.trim().startsWith('Singleplayer')); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await p.mouse.move(single.x, single.y); await frame(p); await frame(p);
  const focus = await p.evaluate(() => document.querySelector('#fa-frame .fa-frame-item.sel .fa-frame-label')?.textContent);
  await p.mouse.click(single.x, single.y);
  const pg = await until(() => dbg("return d.home.page === 'create' ? 'create' : null"), 5000);
  check('the main menu: the mouse picks what it is over, a click opens Singleplayer (no worlds yet: Create New World)', focus === 'Singleplayer' && pg === 'create', `${focus}, ${pg}`);
  await p.mouse.move(5, 5);
  await p.keyboard.press('Enter');
  const ph = await until(() => dbg("return d.S.phase === 'play' && !d.S.player.frozen ? 'play' : null"), 30000);
  check('…Enter creates the world', ph === 'play', ph);
  await fast();

  // capturing the mouse: the kit asks for it, and lets it go for a screen to click on
  const locked = await until(() => p.evaluate(() => document.body.dataset.locked === '1'), 3000);
  check('playing captures the mouse (no "Click to play" then)', !!locked && await p.evaluate(() => document.getElementById('fa-click').hidden));
  // a dirt floor high in the open air, 15 × 15, to walk, mine and build on whatever the world's ground is
  await dbg(`const P = d.S.player, w = d.world, x0 = Math.floor(P.x), z0 = Math.floor(P.z), y0 = Math.floor(P.y) + 12;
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
  await frame(p); await frame(p);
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
  check('moving the mouse down looks down, and with Invert mouse up', down < -0.05 && up > 0.05, `${down.toFixed(2)} ${up.toFixed(2)}`);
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
  const mined = await until(() => dbg(`return d.S.stats.mined > ${mined0}`), 15000, 200);
  await p.mouse.up();
  check('holding the left button mines', !!mined, await dbg('return JSON.stringify([!!d.S.target, d.S.player.mine, d.S.ui, d.S.phase, document.body.dataset.locked])'));
  await dbg(`const P = d.S.player, w = d.world, fx = Math.floor(P.x), fz = Math.floor(P.z);
    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) w.set(fx + x, ${floorY}, fz + z, 2);
    Object.assign(P, { y: ${floorY} + 1, vx: 0, vy: 0, vz: 0, pitch: -0.75, hand: 0 }); P.inv[0] = { id: 3, n: 10 };`);
  await until(() => dbg('return d.S.player.onGround && !!d.S.target'), 5000);
  const placed0 = await dbg('return d.S.stats.placed');
  await p.mouse.down({ button: 'right' }); await frame(p); await frame(p); await p.mouse.up({ button: 'right' });
  const placed = await until(() => dbg(`return d.S.stats.placed > ${placed0}`), 5000);
  check('a right click places the block in hand', !!placed);

  // the wheel and the number keys pick the hand's slot
  await p.mouse.wheel(0, 120); await frame(p); await frame(p);
  const h1 = await dbg('return d.S.player.hand');
  await press(p, 'Digit4');
  const h2 = await dbg('return d.S.player.hand');
  check('the wheel moves along the hotbar, 4 picks the fourth slot', h1 === 1 && h2 === 3, `${h1}, ${h2}`);

  // Q drops one
  const n0 = await dbg('d.S.player.hand = 0; return d.S.player.inv[0]?.n');
  await press(p, 'KeyQ');
  const n1 = await dbg('return [d.S.player.inv[0]?.n, d.S.loose.length]');
  check('Q drops one of what you hold', n1[0] === n0 - 1 && n1[1] > 0, JSON.stringify([n0, n1]));
  await p.screenshot({ path: path.join(OUT, 'desktop-cragmoor-play.png') });

  // E: the bag, the mouse free; drag an item to another slot, right click takes half, shift-click moves
  await press(p, 'KeyE');
  const bag = await dbg('return d.S.ui && d.S.ui.screen');
  const freed = await until(() => p.evaluate(() => document.body.dataset.locked !== '1'), 2000);
  check('E opens the bag and lets go of the mouse', bag === 'bag' && !!freed, `${bag} ${freed}`);
  await dbg('const P = d.S.player; d.S.loose.length = 0; P.inv.fill(null); P.inv[0] = { id: 3, n: 10 };');
  const cells = await dbg("return d.cellsFor().map((c) => ({ kind: c.kind, i: c.i, x: c.x + c.s / 2, y: c.y + c.s / 2 }))");
  // (the bag is drawn through fitMenu: on a computer that's 1:1 with game pixels)
  const cell = (kind, i) => { const c = cells.find((q) => q.kind === kind && q.i === i); return at(c.x, c.y); };
  await p.mouse.move(...cell('bag', 0)); await p.mouse.down(); await frame(p);
  for (let t = 1; t <= 6; t++) { const [ax, ay] = cell('bag', 0), [bx, by] = cell('bag', 5); await p.mouse.move(ax + (bx - ax) * t / 6, ay + (by - ay) * t / 6); await frame(p); }
  await p.mouse.up(); await frame(p); await frame(p);
  const dragged = await dbg('return [d.S.player.inv[0], d.S.player.inv[5]]');
  check('…dragging moves the stack to another slot', !dragged[0] && dragged[1]?.n === 10, JSON.stringify(dragged));
  await p.mouse.click(...cell('bag', 5), { button: 'right' }); await frame(p); await frame(p);
  const half = await dbg('return [d.S.player.inv[5]?.n, d.S.ui.held?.n]');
  await p.mouse.move(...cell('bag', 20)); await frame(p); await frame(p);
  await p.screenshot({ path: path.join(OUT, 'desktop-cragmoor-bag.png') });
  await p.mouse.click(...cell('bag', 20)); await frame(p); await frame(p);
  const put = await dbg('return [d.S.player.inv[20]?.n, d.S.ui.held]');
  check('…a right click takes half, and what you hold follows the mouse to a click that puts it down', half[0] === 5 && half[1] === 5 && put[0] === 5 && !put[1], JSON.stringify([half, put]));
  await p.keyboard.down('ShiftLeft'); await p.mouse.click(...cell('bag', 20)); await p.keyboard.up('ShiftLeft'); await frame(p); await frame(p);
  const moved = await dbg('return [d.S.player.inv[20], d.S.player.inv[5]?.n === 10]');
  check('…shift-click moves a stack from the bag onto the same in the hotbar', !moved[0] && moved[1], JSON.stringify(moved));

  // Esc closes the bag (not the pause menu); the mouse is captured again
  await p.keyboard.press('Escape'); await frame(p); await frame(p);
  const closed = await dbg('return d.S.ui');
  const m1 = await menu(p);
  const relock = await until(() => p.evaluate(() => document.body.dataset.locked === '1'), 2000);
  check('Esc closes the bag, not the game, and the mouse is captured again', closed === null && m1 === 'closed' && !!relock, `${JSON.stringify(closed)} ${m1} ${relock}`);
  // the browser lets go of the mouse (the player's Esc while it's captured): the pause menu
  await p.evaluate(() => window.__escLock()); await frame(p); await frame(p);
  const m2 = await menu(p);
  check('Esc while playing pauses (the menu, the mouse let go)', /Resume/.test(m2) && /Controls/.test(m2), m2);
  await p.click('#fa-menu button:has-text("Resume")'); await frame(p);
  const relock2 = await until(() => p.evaluate(() => document.body.dataset.locked === '1'), 2000);
  check('Resume captures the mouse again', !!relock2);

  // T: Ask; typing there types, and never moves you
  const x0 = await dbg('return [d.S.player.x, d.S.player.z]');
  await press(p, 'KeyT');
  const chat = await until(() => p.evaluate(() => { const c = document.getElementById('fa-chat'); return c && !c.hidden ? 'open' : null; }), 3000);
  await p.click('.fa-chat-input');
  await p.keyboard.type('wasd world'); await p.waitForTimeout(400);
  const typed = await p.evaluate(() => document.querySelector('.fa-chat-input')?.value);
  const x1 = await dbg('return [d.S.player.x, d.S.player.z]');
  check('T opens Ask; typing WASD into it types, the player stays put', chat === 'open' && typed === 'wasd world' && Math.hypot(x1[0] - x0[0], x1[1] - x0[1]) < 0.2, JSON.stringify([chat, typed, x0, x1]));
  await p.keyboard.press('Escape'); await frame(p);
  const askGone = await p.evaluate(() => [document.getElementById('fa-chat').hidden, document.getElementById('fa-menu').hidden]);
  check('Esc (even while typing) closes Ask, straight back to the game it was opened from', askGone[0] && askGone[1], JSON.stringify(askGone));
  if (await p.evaluate(() => !document.getElementById('fa-menu').hidden)) await p.click('#fa-menu button:has-text("Resume")');

  // Graphics on a computer: Resolution too (the kit's selector, kept for Cragmoor on this computer); Options
  // keeps Debug info, with the stick's speed and invert (the mouse's are the kit's Controls)
  const opts = await dbg('return d.optionRows().map((r) => r.label)');
  check('Options on a computer: Stick speed and Invert stick, Debug info; Resolution is in Graphics', !opts.includes('Resolution') && opts.includes('Debug info') && opts.includes('Stick speed') && opts.includes('Invert stick'), opts.join(', '));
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
  check('…and F3 turns Debug info on', debug1 === !debug0, `${debug0} ${debug1} ${await menu(p)} ${await dbg('return JSON.stringify([d.S.ui, d.S.phase, d.kk.input.enabled])')} ${await p.evaluate(() => document.getElementById('fa-chat')?.hidden + ' ' + document.getElementById('fa-chat')?.dataset.mode)}`);

  const manual = await p.evaluate(async () => (await import('/games/cragmoor/manual.js')).MANUAL.map((s) => s.title + ' ' + s.body).join(' '));
  check('the Guide (and so the manual) tells the keyboard and mouse', /Keyboard and mouse/.test(manual) && /Right click/.test(manual));
  check('no errors (Cragmoor on a computer)', !p.errors.length, p.errors.join('; '));
  await ctx.close();

  // a phone: the same Options list as before (Look speed, Invert look, Debug info; no Resolution)
  {
    const { ctx: c2, p: p2 } = await page(b);
    await p2.goto(BASE + 'play.html?g=cragmoor'); await gameReady(p2, 30000);
    const labels = await until(() => p2.evaluate(async () => { const d = (await import('/games/cragmoor/game.js'))._debug; return d.S ? d.optionRows().map((r) => r.label) : null; }), 20000);
    check('a phone keeps its Options list (Look speed, Invert look, Debug info; no Resolution)', !!labels && labels.includes('Debug info') && labels.includes('Look speed') && labels.includes('Invert look') && !labels.includes('Resolution'), labels?.join(', '));
    await c2.close();
  }
  await b.close();
  done();
})();
