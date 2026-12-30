// Opens every game on the Duo, takes screenshots of the title and of play (2D games folded shut too) into tools/tests/out/, and fails on any
// page error. Kart Rally 3D and Cragmoor run on software WebGL here (a few frames a second; Cragmoor with Shaders
// and Shadows off: games/cragmoor/tests/play.cjs tests it in depth), so this is a "does it render" check, not a speed test.
// The same page, once the title is up, is also each game on a computer (but Cragmoor, which games/cragmoor/tests/play.cjs checks
// in depth): turned into a 1440 × 900 window with no touch
// screen (asComputer, lib/browser.cjs), the game fills it with no touch controller, Space moves it on from the
// title, Esc goes back from a menu of its own and then pauses, with its keys shown; then back to the Duo.
//
//   node tools/tests/smoke/screens.cjs     (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, menu, frame, draw3d, press, check, done, until, gameReady, savedGame, asComputer } = require('../lib/browser.cjs');

const TOP = { x: 0, y: 0, width: 669, height: 471 };   // the game half
// Checked on a computer in depth by games/cragmoor/tests/play.cjs: not here too.
const NOT_COMPUTER = ['cragmoor'];

// The game on a computer, from its title: returns its checks.
async function computer(p, g, screenOf) {
  const out = [];
  const check = (...c) => out.push(c);
  const st = () => p.evaluate(async ([g, fn]) => new Function(`return (${fn})`)()((await import(`/games/${g}/game.js`))._debug), [g, String(screenOf)]);
  const s0 = await st();
  check(`${g}: its _debug export says which screen it is on (lib/games.mjs screenOf)`, s0 != null, String(s0));
  const laid = await asComputer(p);
  const look = await p.evaluate(() => ({ mode: document.body.dataset.mode, pad: !document.getElementById('fa-pad').hidden }));
  // (a screen that changes shape mid-game pauses it, as when a phone is turned: back to the game first)
  if (/Resume/.test(await menu(p))) { await p.keyboard.press('Escape'); await until(async () => (await menu(p)) === 'closed', 3000); }
  await press(p, 'Space');
  // (a big game may still be opening its world: the platform's wait is on screen, and then it goes on)
  await until(() => p.evaluate(() => !window.__FA_TEST__.k.going.on), 60000);
  const s1 = await until(async () => { const s = await st(); return s !== s0 ? s : null; }, 3000) || await st();
  check(`${g}: on a computer, fills the window with no touch controller, and Space moves it on from ${s0}`, laid && look.mode === 'desktop' && !look.pad && s1 !== s0, `${s0} → ${s1} · ${JSON.stringify(look)}`);
  if (g === 'karts3d') { await draw3d(p); await p.screenshot({ path: path.join(OUT, 'desktop-karts3d.png') }); }
  // a game's own menu on the kit's frame (Strumline's): Esc goes back a page first, as Esc does in a game's own screens
  const own = await p.evaluate(() => !document.getElementById('fa-frame')?.hidden);
  if (own) {
    await p.keyboard.press('Escape');
    const back = await until(() => p.evaluate(() => document.getElementById('fa-frame').hidden && document.getElementById('fa-menu').hidden), 3000);
    check(`${g}: Esc on its own menu goes back (to its title)`, !!back);
  }
  await p.keyboard.press('Escape');
  const m = await until(async () => { const t = await menu(p); return /Resume/.test(t) ? t : null; }, 3000) || await menu(p);
  const hint = await p.evaluate(() => document.getElementById('fa-keyhint').textContent);
  check(`${g}: Esc pauses, with Controls and its keys shown`, /Resume/.test(m) && /Controls/.test(m) && /Esc: menu/.test(hint), `${m} · ${hint}`);
  await p.keyboard.press('Escape'); await until(async () => (await menu(p)) === 'closed', 3000);
  await asComputer(p, false);
  return out;
}

// One game in a page of its own: title, play, its checks (returned, so they print in order).
async function one(b, g, screenOf, threeD = false) {
  const out = [];
  const check = (...c) => out.push(c);
  // (Cragmoor without Shaders and Shadows: software WebGL draws them very slowly; games/cragmoor/tests/play.cjs checks Shaders)
  const { ctx, p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, ...(g === 'cragmoor' ? { fast3d: true } : {}), ...(threeD ? { draws: 'asked' } : {}) });
  // (3D: drawn for the screenshots only, or a slow machine is still drawing old frames when they are due)
  const shot = async (name) => { if (threeD) await draw3d(p, 2); await p.screenshot({ path: path.join(OUT, `${g}-${name}.png`), clip: TOP }); };
  await p.goto(BASE + 'play.html?g=' + g); await gameReady(p, 30000);
  // the title drawn: Cragmoor's world behind it, the other games a few frames in
  if (g === 'cragmoor') await until(() => p.evaluate(async () => (await import('/games/cragmoor/game.js'))._debug.world?.chunks.size >= 9), 30000, 250);
  for (let i = 0; i < 3; i++) await frame(p);
  await shot('title');
  if (!NOT_COMPUTER.includes(g)) out.push(...await computer(p, g, screenOf));
  await p.keyboard.press('z'); await p.waitForTimeout(g === 'karts3d' ? 3800 : 300);
  await p.keyboard.down('z'); await p.waitForTimeout(1800); await p.keyboard.up('z');
  await shot('play');
  if (!threeD) {                    // …and folded shut, where the status bar covers more of it (to look at)
    await p.evaluate(() => Object.defineProperty(window, 'innerHeight', { value: 596, configurable: true }));      // (page() said the open one's)
    await p.setViewportSize({ width: 466, height: 596 });
    await until(async () => (await menu(p)) !== 'closed', 1500);
    if ((await menu(p)) !== 'closed') { await p.keyboard.press('Escape'); await until(async () => (await menu(p)) === 'closed', 3000); }
    await frame(p);
    await p.screenshot({ path: path.join(OUT, `${g}-closed.png`), clip: { x: 0, y: 0, width: 466, height: 328 } });
  }
  if (g === 'karts3d') {
    await p.keyboard.press('Enter'); await until(async () => /Resume/.test(await menu(p)), 5000);   // pausing saves:
    await until(() => savedGame(p, 'karts3d'), 5000);                                              // wait until it has landed
    await p.reload(); await until(async () => /Resume/.test(await menu(p)), 10000);
    check('karts3d: reload resumes on the pause menu', /Resume/.test(await menu(p)));
  }
  check(`${g}: runs with no errors`, !p.errors.length, p.errors.join('; ') || `screenshots in tools/tests/out/${g}-*.png`);
  await ctx.close();
  return out;
}

(async () => {
  const { gameIds, is3d, screenOf } = await import('../lib/games.mjs');
  const GAMES = gameIds();
  // (software WebGL only for the 3D games: it slows a whole browser down)
  const flat = await launch(), b = await launch({ gl: true });
  // the 2D games all at once (each page mostly waits), then the two 3D ones side by side
  const results = [
    ...await Promise.all(GAMES.filter((g) => !is3d(g)).map((g) => one(flat, g, screenOf))),
    ...await Promise.all(GAMES.filter(is3d).map((g) => one(b, g, screenOf, true))),
  ];
  for (const r of results) for (const c of r) check(...c);
  await flat.close(); await b.close();
  done();
})();
