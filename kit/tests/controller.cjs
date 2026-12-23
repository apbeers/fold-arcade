// A real controller (kit/controller.js) does everything with nobody touching the screen, as an Xbox, PlayStation or
// Nintendo one, on a phone and on a computer: Home, a game's details, a game, its pause menu, Home again, Settings, the
// scanner; the line that says what its buttons do; the game waits when it disconnects. Screenshots: out/pad-*.png.
//
//   node kit/tests/controller.cjs       (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, launch, page, check, done, until, gameReady } = require('./lib/arcade.cjs');

// A stand-in for the browser's gamepad: __pad.id is what is connected (kept from page to page, as a real one)
const standIn = (id) => {
  if (!localStorage.getItem('fa:platform/device/hello')) localStorage.setItem('fa:platform/device/hello', JSON.stringify({ v: true, at: 1 }));      // (not a first launch)
  const pad = { id: sessionStorage.pad ?? id, index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  window.__pad = pad;
  navigator.getGamepads = () => [pad.id ? pad : null];
  window.__plug = (now) => { pad.id = sessionStorage.pad = now; dispatchEvent(new Event(now ? 'gamepadconnected' : 'gamepaddisconnected')); };
};
const N = { a: 0, b: 1, x: 2, y: 3, start: 9, up: 12, down: 13, left: 14, right: 15 };
const push = async (p, ...names) => { for (const n of names) {
  // (long enough for the page to have looked, however slow the machine: two of its frames)
  const two = () => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))))).catch(() => {});
  await p.evaluate((i) => { __pad.buttons[i] = { pressed: true, value: 1 }; }, N[n]); await two();
  await p.evaluate((i) => { if (window.__pad) __pad.buttons[i] = { pressed: false, value: 0 }; }, N[n]).catch(() => {}); await two();
} };
const at = (p) => p.evaluate(() => { const e = document.querySelector('.pad-at'); return e ? e.dataset.id || e.id || e.getAttribute('aria-label') || e.textContent.trim().slice(0, 40) : ''; });
const shown = (p, id) => p.evaluate((i) => { const e = document.getElementById(i); return !e || e.hidden ? '' : e.innerText; }, id);
// pushes one way until it is there
const reach = async (p, way, want, most = 40) => { for (let i = 0; i < most && !(await want()); i++) await push(p, way); return want(); };

(async () => {
  const b = await launch();
  await Promise.all([
    ['phone', { width: 393, height: 852 }, { standalone: true }, 'DualSense Wireless Controller Extended Gamepad', '✕', '○'],
    ['sideways', { width: 852, height: 393 }, { standalone: true }, 'Xbox Wireless Controller Extended Gamepad', 'A', 'B'],
    ['computer', { width: 1280, height: 800 }, { desktop: true }, 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', 'A', 'B'],
  ].map(async ([name, vp, o, id, A, B]) => {
    const { ctx, p } = await page(b, vp, o); p.setDefaultTimeout(12000); p.setDefaultNavigationTimeout(12000);
    await ctx.addInitScript(standIn, id);
    // (Nintendo's own places: what says A is the one to the right)
    const press = (...n) => push(p, ...n.map((x) => (name === 'computer' ? { a: 'b', b: 'a', x: 'y', y: 'x' }[x] || x : x)));
    const shot = (what) => p.screenshot({ path: path.join(OUT, `pad-${name}-${what}.png`) });
    await p.goto(BASE); await p.waitForSelector('#games .game');
    check(`${name}: Home says what its buttons do, and doesn't ask to turn the phone`, await until(() => p.evaluate((a) => document.querySelector('.pad-line')?.textContent.startsWith(`${a} pick`), A)) && !/Turn the phone/.test(await p.innerText('main')), await p.evaluate(() => document.querySelector('.pad-line')?.textContent));
    await press('down');
    const first = await at(p);
    await press('right');
    const second = await at(p);
    check(`${name}: the d-pad goes from game to game`, first === 'dots' && second === 'menus', `${first} ${second}`);
    await shot('home');
    check(`${name}: …and up to the buttons at the top`, await reach(p, 'up', async () => /Settings|status|code|Scan/i.test(await at(p)), 6), await at(p));
    await press('down'); await reach(p, 'left', async () => (await at(p)) === 'dots', 4); await reach(p, 'right', async () => (await at(p)) === 'meet', 4);
    const went = await at(p);
    await press('x');
    check(`${name}: X shows a game's details`, await until(async () => /Add to favorites/.test(await shown(p, 'fa-game-info'))), went);
    await press('b');
    check(`${name}: B closes them, and stays Home`, await until(async () => !(await shown(p, 'fa-game-info'))) && !(await p.evaluate(() => !!document.querySelector('a.back'))));
    check(`${name}: …on the game it was on`, await until(async () => (await at(p)) === went), await at(p));
    // a game: started, paused, home
    await press('a'); await p.waitForURL(/play\.html/); await gameReady(p);
    check(`${name}: A opens the game, which says what its buttons do`, await until(async () => (await shown(p, 'fa-keyhint')).includes(`${A}: Go`)), await shown(p, 'fa-keyhint'));
    await p.waitForTimeout(100); await shot('game');
    check(`${name}: no touch controller in the way`, await p.evaluate(() => { const e = document.getElementById('fa-pad') || document.querySelector('.pad'); return !e || e.getClientRects().length === 0; }));
    await press('start');
    check(`${name}: Start pauses`, await until(async () => /Resume/.test(await shown(p, 'fa-menu'))));
    await shot('pause');
    await press('b');
    check(`${name}: B goes on`, await until(async () => !(await shown(p, 'fa-menu'))));
    // (one with no menu of its own up: that is already waiting)
    await p.goto(`${BASE}play.html?g=dots`); await gameReady(p); await press('a');
    await p.evaluate(() => __plug(''));
    check(`${name}: it disconnects: the game waits, and says why`, await until(async () => (name === 'sideways' ? /Turn the phone upright/.test(await p.innerText('body')) : /The controller disconnected/.test(await shown(p, 'fa-menu'))), 4000), await shown(p, 'fa-menu'));
    await p.evaluate((i) => __plug(i), id);
    await until(async () => /Home/.test(await shown(p, 'fa-menu')));
    await press('up'); await press('a');
    check(`${name}: Home from the pause menu`, await p.waitForURL((u) => !/play\.html/.test(u.href), { timeout: 10000 }).then(() => true, () => false));
    // Settings
    await p.waitForSelector('#games .game'); await p.goto(`${BASE}settings.html`); await p.waitForSelector('.fa-fold-head');
    await until(() => p.evaluate(() => !!document.querySelector('.pad-line')));
    check(`${name}: Settings says it is connected`, await p.evaluate(() => document.getElementById('pad-state').textContent) === { phone: 'PlayStation controller', sideways: 'Xbox controller', computer: 'Nintendo controller' }[name]);
    const on = () => p.evaluate(() => document.getElementById('sound').checked), was = await on();
    const sound = () => p.evaluate(() => !!document.querySelector('.pad-at #sound'));
    check(`${name}: down to a switch`, await reach(p, 'down', sound), await at(p));
    await press('a');
    check(`${name}: …A turns it`, (await on()) === !was);
    check(`${name}: a folded section opens`, await reach(p, 'down', async () => /^Controls/.test(await at(p)), 5) && (await press('a'), await until(() => p.evaluate(() => document.querySelector('.pad-at')?.getAttribute('aria-expanded') === 'true'))), await at(p));
    check(`${name}: …down to a choice, right changes it, and it is still there`, await reach(p, 'down', async () => (await at(p)) === 'remap-a', 5) && (await press('right'), await p.evaluate(() => document.getElementById('remap-a').value)) === 'b' && (await press('left'), await p.evaluate(() => document.getElementById('remap-a').value)) === 'a', await at(p));
    await p.waitForTimeout(350); await shot('settings');
    await press('b');
    check(`${name}: B goes back to the arcade`, await p.waitForURL((u) => !/settings/.test(u.href), { timeout: 10000 }).then(() => true, () => false));
    // something open over the page has it to itself
    await p.waitForSelector('#games .game'); await until(() => p.evaluate(() => !!document.querySelector('.pad-line')));
    await p.evaluate(async () => {
      const { createShare } = await import('/kit/share.js');
      createShare({ cloud: {} }).ask({ from: { name: 'Ada', icon: 'owl', color: '#2e86ab' }, world: { name: 'Misty Heath', game: 'dots' } }, { answer: async (_, yes) => { window.__said = yes; } });
    });
    await press('down'); await shot('question');
    check(`${name}: a question over the page keeps the controller to itself`, await p.evaluate(() => !!document.activeElement.closest('.fa-share')), await at(p));
    await reach(p, 'right', () => p.evaluate(() => document.activeElement.textContent === 'No'), 4); await press('a');
    check(`${name}: …and is answered with it`, await until(() => p.evaluate(() => window.__said === false)));
    check(`${name}: no errors`, !p.errors.filter((e) => !/Failed to load resource|ERR_|WebSocket|camera|NotFound|NotAllowed/i.test(e)).length, p.errors.join(' | '));
    await ctx.close();
  }));
  await b.close();
  done();
})();
