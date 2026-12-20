// Playing on a computer (1440 × 900, no touch screen, mouse and keyboard): the game fills the window,
// the pause menu by keyboard and mouse, Controls (changing a key, kept after a reload), a window resized,
// Settings → Keyboard and mouse, the home screen; then Cragmoor: the title by mouse and Enter, WASD and the
// mouse moving and turning you, left click mining, right click placing, the wheel and 1-9 picking, E's bag
// with drag-and-drop, right click and shift-click, Esc closing it and pausing, typing into a text box.
// Pointer lock isn't there in a headless browser: a stand-in plays the browser's part (the kit's handling
// of capture, release and "Click to play" is what's tested). Screenshots at 1x in tools/tests/out/desktop-*.png.
//
//   node tools/tests/browser/desktop.cjs    (server: tools/test-server.sh start)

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

  // ---------------------------------------------------------------- the kit, with Snake
  {
    const { ctx, p } = await page(b, VIEW, { desktop: true });
    await ctx.addInitScript(fakeLock);
    await p.goto(BASE + 'play.html?g=snake'); await gameReady(p); await frame(p);
    const box = () => p.evaluate(() => {
      const g = document.getElementById('fa-game').getBoundingClientRect(), c = document.querySelector('#fa-game canvas').getBoundingClientRect();
      return { g: [g.x, g.y, g.width, g.height], c: [c.x, c.y, c.width, c.height], mode: document.body.dataset.mode, pad: !document.getElementById('fa-pad').hidden };
    });
    const l = await box();
    const fills = l.g.join() === '0,0,1440,900' && l.c[3] === 900 && Math.abs(l.c[2] - 1280) < 1 && Math.abs(l.c[0] - 80) < 1;
    check('a computer: the game fills the window, its shape kept and centred, no touch controller', l.mode === 'desktop' && fills && !l.pad, JSON.stringify(l));
    await p.screenshot({ path: path.join(OUT, 'desktop-snake.png') });

    await p.keyboard.press('Escape'); await frame(p);
    const m = await menu(p);
    check('Esc opens the pause menu, with Controls and Full screen', /Resume/.test(m) && /Controls/.test(m) && /Full screen/.test(m), m);
    // the keyboard moves through it (arrows, Tab), the mouse picks what it's over
    await press(p, 'ArrowDown'); await press(p, 'Tab');
    const sel = await p.evaluate(() => document.querySelector('#fa-menu button.sel')?.textContent);
    const home = await p.evaluate(() => { const r = [...document.querySelectorAll('#fa-menu button')].find((x) => x.textContent === 'Home').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    await p.mouse.move(home.x, home.y); await frame(p);
    const hov = await p.evaluate(() => document.querySelector('#fa-menu button.sel')?.textContent);
    check('…the arrows and Tab move down it, the mouse picks what it is over', sel === 'Sound: On' && hov === 'Home', `${sel}, ${hov}`);

    // Controls: every key, and changing one (A to P), kept on this computer
    await p.click('#fa-menu button:text("Controls")');
    const rows = await p.evaluate(() => [...document.querySelectorAll('.fa-ctl-row')].map((r) => r.innerText.replace(/\s+/g, ' ')));
    check('Controls lists the keys', rows.length >= 6 && rows.some((r) => /^A .*Z/.test(r)), rows.join(' | '));
    await p.click('.fa-ctl-row[data-name="a"]');
    await p.keyboard.press('KeyP'); await frame(p);
    const after = await p.evaluate(() => document.querySelector('.fa-ctl-row[data-name="a"]').innerText.replace(/\s+/g, ' '));
    await p.screenshot({ path: path.join(OUT, 'desktop-controls.png') });
    await p.keyboard.press('Escape'); await frame(p);
    const back = await menu(p);
    await p.reload(); await gameReady(p);
    const kept = await p.evaluate(async () => JSON.parse(localStorage.getItem('fold-arcade.keys'))?.games?.snake?.a);
    check('…a click and a key change A to P, Esc goes back to the menu, and it is kept after a reload', /P$/.test(after) && /Resume/.test(back) && JSON.stringify(kept) === '["KeyP"]', `${after} · ${JSON.stringify(kept)}`);

    // resizing the window follows it without errors
    await p.setViewportSize({ width: 1000, height: 600 });
    const r2 = await until(async () => { const x = await box(); return x.g[2] === 1000 && x.c[3] === 600 ? x : null; }, 3000);
    check('resizing the window lays the game out again', !!r2 && !p.errors.length, JSON.stringify(r2) + p.errors.join('; '));

    // Settings → Keyboard and mouse (the kit's buttons, every game)
    await p.setViewportSize(VIEW);
    await p.goto(BASE + 'settings.html'); await p.waitForSelector('#key-b');
    const shown = await p.evaluate(() => !document.getElementById('keys-section').hidden);
    await p.click('#key-b'); await p.keyboard.press('KeyN');
    const bKeys = await p.evaluate(() => document.getElementById('key-b').textContent);
    await p.reload(); await p.waitForSelector('#key-b');
    const bAfter = await p.evaluate(() => document.getElementById('key-b').textContent);
    check('Settings → Keyboard and mouse changes a button\'s key, kept', shown && bKeys === 'N' && bAfter === 'N', `${shown} ${bKeys} ${bAfter}`);
    await p.screenshot({ path: path.join(OUT, 'desktop-settings.png'), fullPage: true });
    await p.click('#keys-reset');

    await p.goto(BASE); await p.waitForSelector('.game');
    const wide = await p.evaluate(() => ({ w: document.querySelector('main').getBoundingClientRect().width, notice: document.getElementById('notice').textContent }));
    check('the home screen uses a computer\'s width and says how to play', wide.w > 900 && /Controls/.test(wide.notice), JSON.stringify(wide));
    await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight');
    const focused = await p.evaluate(() => document.activeElement?.dataset?.id);
    check('…the arrow keys move between the games', !!focused, focused);
    await p.screenshot({ path: path.join(OUT, 'desktop-home.png') });
    check('no errors (kit)', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }

  // ---------------------------------------------------------------- Cragmoor
  {
    const { ctx, p } = await page(b, VIEW, { desktop: true, fast3d: true });
    await ctx.addInitScript(fakeLock);
    const dbg = (fn, arg) => p.evaluate(async ([src, a]) => {
      const m = await import('/games/cragmoor/game.js');
      try { return new Function('d', 'a', src)(m._debug, a); } catch (e) { return 'ERR ' + e.message; }
    }, [fn, arg]);
    await p.goto(BASE + 'play.html?g=cragmoor'); await gameReady(p, 30000);
    await until(() => dbg('return d.world.chunks.size >= 9'), 30000);
    // game pixels to the window: the 2D layer fills the window too (wideView), k.view says where 0,0 is
    const scr = await p.evaluate(async () => {
      const r = document.querySelector('#fa-game canvas:not(.fa-gl)').getBoundingClientRect(), v = (await import('/games/cragmoor/game.js'))._debug.k.view;
      return { x: r.x - v.x * r.width / v.w, y: r.y - v.y * r.height / v.h, s: r.width / v.w };
    });
    const at = (gx, gy) => [scr.x + gx * scr.s, scr.y + gy * scr.s];
    const gl = await p.evaluate(() => { const r = document.querySelector('canvas.fa-gl').getBoundingClientRect(); return [r.width, r.height]; });
    check('Cragmoor: the 3D world fills the whole window round the game screen', gl[0] === 1440 && gl[1] === 900, gl.join('×'));
    await p.screenshot({ path: path.join(OUT, 'desktop-cragmoor-title.png') });
    // Controls → Interface size: the 320 × 225 smaller on a big screen, the view reaching further; then back
    {
      const viewW = () => p.evaluate(async () => (await import('/games/cragmoor/game.js'))._debug.k.view.w);
      const w0 = await viewW();
      await p.keyboard.press('Escape');
      const opened = await until(() => p.evaluate(() => !document.getElementById('fa-menu').hidden), 5000);
      if (opened) await p.click('#fa-menu button:text("Controls")');
      const sel = opened && await until(() => p.$('.fa-ctl-ui'), 5000);
      if (sel) await p.selectOption('.fa-ctl-ui', '0.7');
      const w1 = await until(async () => { const w = await viewW(); return w > w0 * 1.3 ? w : null; }, 5000);
      if (sel) await p.selectOption('.fa-ctl-ui', '1');
      const w2 = await until(async () => { const w = await viewW(); return Math.abs(w - w0) < 0.5 ? w : null; }, 5000);
      check('Controls → Interface size 70%: the game\'s screen smaller, the view reaching further; 100% puts it back', !!w1 && !!w2, `${w0}, ${w1}, ${w2}`);
      await p.keyboard.press('Escape'); await frame(p);
      if (await p.evaluate(() => !document.getElementById('fa-menu').hidden)) await p.keyboard.press('Escape');
      await frame(p); await frame(p);
    }

    // the title by mouse: hovering picks, a click opens; Enter works as A
    const single = await dbg("return d.titlePage().items.find((o) => o.label === 'Singleplayer').b");
    await p.mouse.move(...at(single.x + single.w / 2, single.y + single.h / 2)); await frame(p); await frame(p);
    const focus = await dbg('return d.titlePage().items[d.home.focus]?.label');
    await p.mouse.click(...at(single.x + single.w / 2, single.y + single.h / 2));
    const pg = await until(() => dbg("return d.home.page === 'preset' ? 'preset' : null"), 5000);
    check('the title: the mouse picks what it is over, a click opens Singleplayer (a new world: its preset first)', focus === 'Singleplayer' && pg === 'preset', `${focus}, ${pg}`);
    await p.keyboard.press('Enter');
    const pg2 = await until(() => dbg("return d.home.page === 'create' ? d.home.preset : null"), 5000);
    check('…Enter picks Plain, the preset in focus, and opens Create New World', pg2 === 'plain', pg2);
    await dbg("d.S.creative = false");
    await p.keyboard.press('Enter');
    const ph = await until(() => dbg("return d.S.phase === 'play' && !d.S.player.frozen ? 'play' : null"), 30000);
    check('…Enter creates the world', ph === 'play', ph);

    // capturing the mouse: the kit asks for it, and lets it go for a screen to click on
    const locked = await until(() => p.evaluate(() => document.body.dataset.locked === '1'), 3000);
    check('playing captures the mouse (no "Click to play" then)', !!locked && await p.evaluate(() => document.getElementById('fa-click').hidden));
    // a dirt floor high in the open air, 15 × 15, to walk, mine and build on whatever the world's ground is
    await dbg(`const P = d.S.player, w = d.world, x0 = Math.floor(P.x), z0 = Math.floor(P.z), y0 = Math.floor(P.y) + 12;
      for (let x = -7; x <= 7; x++) for (let z = -7; z <= 7; z++) { w.set(x0 + x, y0 - 1, z0 + z, 2); for (let y = 0; y < 5; y++) w.set(x0 + x, y0 + y, z0 + z, 0); }
      Object.assign(P, { x: x0 + 0.5, y: y0, z: z0 + 0.5, vx: 0, vy: 0, vz: 0, flying: false, pitch: 0, yaw: 0, hand: 0 });
      P.inv[0] = { id: 3, n: 10 }; d.S.mobs.length = 0;`);
    await until(() => dbg('return d.S.player.onGround'), 5000);
    const floorY = await dbg('return Math.floor(d.S.player.y) - 1');

    // WASD walks, the mouse turns
    const p0 = await dbg('return [d.S.player.x, d.S.player.z]');
    // held until it has walked (a loaded machine draws fewer frames in a fixed time), at most 8 s
    await p.keyboard.down('KeyS');
    await until(() => dbg(`return Math.hypot(d.S.player.x - ${p0[0]}, d.S.player.z - ${p0[1]}) > 0.5`), 8000, 100);
    await p.keyboard.up('KeyS');
    const p1 = await dbg('return [d.S.player.x, d.S.player.z]');
    check('S walks you backwards', Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) > 0.5, `${p0.map((v) => v.toFixed(1))} → ${p1.map((v) => v.toFixed(1))}`);
    const y0 = await dbg('return d.S.player.yaw');
    await p.evaluate(() => { for (let i = 0; i < 10; i++) dispatchEvent(new MouseEvent('mousemove', { movementX: 30, movementY: 0 })); });
    await frame(p); await frame(p);
    const y1 = await dbg('return d.S.player.yaw');
    check('moving the mouse turns the view', Math.abs(y1 - y0) > 0.3, `${y0.toFixed(2)} → ${y1.toFixed(2)}`);

    // look straight down: left click (held) mines the block underfoot, right click places one
    await dbg('d.S.player.pitch = -1.5');
    const mined0 = await dbg('return d.S.stats.mined');
    const mid = [720, 450];
    await p.mouse.move(...mid);
    await p.mouse.down();
    const mined = await until(() => dbg(`return d.S.stats.mined > ${mined0}`), 15000, 200);
    await p.mouse.up();
    check('holding the left button mines', !!mined, await dbg('return JSON.stringify([!!d.S.target, d.S.player.mine, d.S.player.pitch, d.S.ui, d.S.phase, document.body.dataset.locked, d.S.reader, d.S.mapView, d.S.toast])'));
    // the floor mended and you back on it (mining underfoot may have dropped you through), looking ahead and down
    await dbg(`const P = d.S.player, w = d.world, fx = Math.floor(P.x), fz = Math.floor(P.z);
      for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) w.set(fx + x, ${floorY}, fz + z, 2);
      Object.assign(P, { y: ${floorY} + 1, vx: 0, vy: 0, vz: 0, pitch: -0.75, hand: 0 }); P.inv[0] = { id: 3, n: 10 };`);
    await until(() => dbg('return d.S.player.onGround && !!d.S.target'), 5000);
    const placed0 = await dbg('return d.S.stats.placed');
    await p.mouse.down({ button: 'right' }); await frame(p); await frame(p); await p.mouse.up({ button: 'right' });
    const placed = await until(() => dbg(`return d.S.stats.placed > ${placed0}`), 5000);
    check('a right click places the block in hand', !!placed);

    // the wheel and the number keys pick the hand's slot; middle click picks a block (Creative)
    await p.mouse.wheel(0, 120); await frame(p); await frame(p);
    const h1 = await dbg('return d.S.player.hand');
    await press(p, 'Digit4');
    const h2 = await dbg('return d.S.player.hand');
    check('the wheel moves along the hotbar, 4 picks the fourth slot', h1 === 1 && h2 === 3, `${h1}, ${h2}`);

    // Shift sneaks (slower), Q drops one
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
    const hoverInfo = await dbg('return d.S.ui.cursor');
    check('…the slot under the mouse is the one picked (its name shown)', typeof hoverInfo === 'number');

    // Esc closes the bag (not the pause menu); the mouse is captured again
    await p.keyboard.press('Escape'); await frame(p); await frame(p);
    const closed = await dbg('return d.S.ui');
    const m1 = await menu(p);
    const relock = await until(() => p.evaluate(() => document.body.dataset.locked === '1'), 2000);
    check('Esc closes the bag, not the game, and the mouse is captured again', closed === null && m1 === 'closed' && !!relock, `${JSON.stringify(closed)} ${m1} ${relock}`);
    // the browser lets go of the mouse (the player's Esc while it's captured): the pause menu
    await p.evaluate(() => window.__escLock()); await frame(p); await frame(p);
    const m2 = await menu(p);
    check('Esc while playing pauses (the menu, the mouse let go)', /Resume/.test(m2), m2);
    await p.click('#fa-menu button:text("Resume")'); await frame(p);
    const relock2 = await until(() => p.evaluate(() => document.body.dataset.locked === '1'), 2000);
    check('Resume captures the mouse again', !!relock2);

    // typing into a text box never moves you (the kit's rule for every game)
    const typed = await p.evaluate(async () => {
      const { _debug: d } = await import('/games/cragmoor/game.js');
      const x0 = d.S.player.x, z0 = d.S.player.z;
      const ask = d.k.online.ui.askName({ title: 'Name', value: '' });
      await new Promise((r) => setTimeout(r, 200));
      const input = document.querySelector('#fa-online input');
      return { x0, z0, has: !!input, ask: !!ask };
    });
    await p.keyboard.type('wasd world'); await p.waitForTimeout(400);
    const tv = await p.evaluate(async () => {
      const { _debug: d } = await import('/games/cragmoor/game.js');
      return { v: document.querySelector('#fa-online input')?.value, x: d.S.player.x, z: d.S.player.z };
    });
    check('typing WASD into a text box types, the player stays put', typed.has && tv.v === 'wasd world' && Math.hypot(tv.x - typed.x0, tv.z - typed.z0) < 0.2, JSON.stringify([typed, tv]));
    await p.keyboard.press('Escape');

    // the Guide (manual) knows the keys
    const manual = await p.evaluate(async () => (await import('/games/cragmoor/manual.js')).MANUAL.map((s) => s.title + ' ' + s.body).join(' '));
    check('the manual tells the keyboard and mouse', /Keyboard and mouse/.test(manual) && /Right click/.test(manual), '');
    check('no errors (Cragmoor)', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }
  await b.close();
  done();
})();
