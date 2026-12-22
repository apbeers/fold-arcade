// Playing on a computer (1440 × 900, no touch screen, mouse and keyboard), the kit's side, with Snake: it fills the
// window with no touch controller and shows its keys; the pause menu by Esc, the keyboard (arrows, Tab, Enter) and
// mouse clicks; Controls (a click and a key change one, kept on this computer; mouse speed and Invert mouse, off at
// first); a resized window; Settings → Keyboard and mouse; the home screen. A phone keeps its controller, no key hint
// and no Controls. Elsewhere: which keys press what, kept and reset, and the mouse's speed and invert, without a
// browser (bots/kit-input.mjs); every other game on a computer, in the page that already opens it
// (browser/screens.cjs); Cragmoor's keyboard and mouse (browser/cragmoor.cjs). Screenshots: tools/tests/out/desktop-*.png.
//
//   node tools/tests/browser/desktop.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, launch, page, menu, check, done, frame, press, until, gameReady, openFolds } = require('../lib/browser.cjs');

const VIEW = { width: 1440, height: 900 };
(async () => {
  const b = await launch();

  // ---------------------------------------------------------------- the kit, with Snake
  {
    const { ctx, p } = await page(b, VIEW, { desktop: true });
    await p.goto(BASE + 'play.html?g=snake'); await gameReady(p); await frame(p);
    const box = () => p.evaluate(() => {
      const g = document.getElementById('fa-game').getBoundingClientRect(), c = document.querySelector('#fa-game canvas').getBoundingClientRect();
      return { g: [g.x, g.y, g.width, g.height], c: [c.x, c.y, c.width, c.height], mode: document.body.dataset.mode, pad: !document.getElementById('fa-pad').hidden };
    });
    const l = await box();
    const fills = l.g.join() === '0,0,1440,900' && l.c[3] === 900 && Math.abs(l.c[2] - 1280) < 1 && Math.abs(l.c[0] - 80) < 1;
    check('a computer: the game fills the window, its shape kept and centred, no touch controller', l.mode === 'desktop' && fills && !l.pad, JSON.stringify(l));
    const hint = await p.evaluate(() => ({ on: !document.getElementById('fa-keyhint').hidden, t: document.getElementById('fa-keyhint').textContent }));
    check('…the keys show across the top as the game starts', hint.on && /WASD \/ arrows: move/.test(hint.t) && /Z \/ Space: Start/.test(hint.t) && /Esc: menu/.test(hint.t), JSON.stringify(hint));
    await p.screenshot({ path: path.join(OUT, 'desktop-snake.png') });
    await press(p, 'Space');
    const playing = await p.evaluate(async () => (await import('/games/snake/game.js'))._debug.state.state);
    check('…Space starts Snake', playing === 'play', playing);

    await press(p, 'KeyP');
    const byP = await until(() => p.evaluate(() => !document.getElementById('fa-menu').hidden), 2000);
    await press(p, 'KeyP');
    const goneP = await until(() => p.evaluate(() => document.getElementById('fa-menu').hidden), 2000);
    check('P opens the pause menu and closes it', byP && goneP);
    await p.keyboard.press('Escape'); await frame(p);
    const m = await menu(p);
    check('Esc opens the pause menu, with Controls and Full screen', /Resume/.test(m) && /Controls/.test(m) && /Full screen/.test(m), m);
    const hint2 = await p.evaluate(() => !document.getElementById('fa-keyhint').hidden);
    check('…and the key hint shows while paused', hint2);
    // the keyboard moves through it (arrows, Tab), the mouse picks what it's over
    await press(p, 'ArrowDown'); await press(p, 'Tab');
    const sel = await p.evaluate(() => document.querySelector('#fa-menu button.sel')?.textContent);
    const home = await p.evaluate(() => { const r = [...document.querySelectorAll('#fa-menu button')].find((x) => x.textContent === 'Home').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    await p.mouse.move(home.x, home.y); await frame(p);
    const hov = await p.evaluate(() => document.querySelector('#fa-menu button.sel')?.textContent);
    check('…the arrows and Tab move down it, the mouse picks what it is over', sel === 'Controls' && hov === 'Home', `${sel}, ${hov}`);
    // Enter picks: Resume back to playing; a click on Resume does the same
    const res = await p.evaluate(() => { const r = [...document.querySelectorAll('#fa-menu button')].find((x) => x.textContent === 'Resume').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    await p.mouse.move(res.x, res.y); await frame(p); await p.mouse.move(5, 5); await frame(p);
    const top = await p.evaluate(() => document.querySelector('#fa-menu button.sel')?.textContent);
    await press(p, 'Enter');
    const m2 = await menu(p);
    await p.keyboard.press('Escape'); await frame(p);
    await p.click('#fa-menu button:has-text("Resume")'); await frame(p);
    const m3 = await menu(p);
    check('…Enter on Resume plays on, and so does a click on it', top === 'Resume' && m2 === 'closed' && m3 === 'closed', `${top} ${m2} ${m3}`);

    // Controls: every key, changing one (A to P), kept on this computer; mouse speed and invert (off)
    await p.keyboard.press('Escape'); await frame(p);
    await p.click('#fa-menu button:has-text("Controls")');
    const rows = await p.evaluate(() => [...document.querySelectorAll('.fa-ctl-row')].map((r) => r.innerText.replace(/\s+/g, ' ')));
    check('Controls lists the keys', rows.length >= 5 && rows.some((r) => /^Start .*Z/.test(r)), rows.join(' | '));
    await p.click('.fa-ctl-row[data-name="a"]');
    await p.keyboard.press('KeyP'); await frame(p);
    const after = await p.evaluate(() => document.querySelector('.fa-ctl-row[data-name="a"]').innerText.replace(/\s+/g, ' '));
    await p.screenshot({ path: path.join(OUT, 'desktop-controls.png') });
    await p.keyboard.press('Escape'); await frame(p);
    const back = await menu(p);
    const kept = await p.evaluate(() => JSON.parse(localStorage.getItem('fa:platform/device/keys'))?.v?.games?.snake?.a);
    check('…a click and a key change A to P, kept on this computer, and Esc goes back to the menu', /P$/.test(after) && /Resume/.test(back) && JSON.stringify(kept) === '["KeyP"]', `${after} · ${JSON.stringify(kept)}`);

    // resizing the window follows it without errors
    await p.setViewportSize({ width: 1000, height: 600 });
    const r2 = await until(async () => { const x = await box(); return x.g[2] === 1000 && x.c[3] === 600 ? x : null; }, 3000);
    check('resizing the window lays the game out again', !!r2 && !p.errors.length, JSON.stringify(r2) + p.errors.join('; '));

    // Settings → Keyboard and mouse (the kit's buttons, every game): a key, mouse speed, Invert mouse off at first
    await p.setViewportSize(VIEW);
    await p.goto(BASE + 'settings.html'); await openFolds(p); await p.waitForSelector('#key-b');
    const shown = await p.evaluate(() => !document.getElementById('keys-section').hidden);
    const inv = await p.evaluate(() => [document.getElementById('mouse-invert').checked, +document.getElementById('mouse-sens').value]);
    check('Settings → Keyboard and mouse: mouse speed in the middle, Invert mouse off', shown && inv[0] === false && inv[1] === 5, JSON.stringify(inv));
    await p.click('#key-b'); await p.keyboard.press('KeyN');
    const bKeys = await p.evaluate(() => document.getElementById('key-b').textContent);
    await p.reload(); await p.waitForSelector('#key-b');
    const bAfter = await p.evaluate(() => document.getElementById('key-b').textContent);
    check('…changes a button\'s key, kept', bKeys === 'N' && bAfter === 'N', `${bKeys} ${bAfter}`);
    await p.screenshot({ path: path.join(OUT, 'desktop-settings.png'), fullPage: true });
    await p.click('#keys-reset');

    await p.goto(BASE); await p.waitForSelector('.game');
    const wide = await p.evaluate(() => ({ w: document.querySelector('main').getBoundingClientRect().width, notice: document.getElementById('notice').textContent }));
    check('the home screen uses a computer\'s width and says how to play', wide.w > 900 && /Controls/.test(wide.notice), JSON.stringify(wide));
    await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight');
    const focused = await p.evaluate(() => document.activeElement?.classList?.contains('game'));
    check('…the arrow keys move between the games', !!focused, focused);
    await p.screenshot({ path: path.join(OUT, 'desktop-home.png') });
    check('no errors (kit)', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }

  // ---------------------------------------------------------------- a phone is unchanged
  {
    const { ctx, p } = await page(b);
    await p.goto(BASE + 'play.html?g=snake'); await gameReady(p); await frame(p);
    const ph = await p.evaluate(() => ({ mode: document.body.dataset.mode, pad: !document.getElementById('fa-pad').hidden, hint: !document.getElementById('fa-keyhint').hidden }));
    await p.keyboard.press('Escape'); await frame(p);
    const m = await menu(p);
    check('a phone: the controller, no key hint, no Controls or Full screen in the menu', ph.mode === 'split' && ph.pad && !ph.hint && /Resume/.test(m) && !/Controls|Full screen/.test(m), JSON.stringify(ph) + ' ' + m);
    await ctx.close();
  }
  await b.close();
  done();
})();
