// Opens every game on the Duo, takes screenshots of the title and of play into tools/tests/out/, and fails on any
// page error. Kart Rally 3D and Cragmoor run on software WebGL here (a few frames a second; Cragmoor with Shaders
// and Shadows off: browser/cragmoor.cjs tests it in depth), so this is a "does it render" check, not a speed test.
// The same page, once the title is up, is also each game on a computer (but Snake and Cragmoor, which
// browser/desktop.cjs and browser/cragmoor.cjs check in depth): turned into a 1440 × 900 window with no touch
// screen (asComputer, lib/browser.cjs), the game fills it with no touch controller, Space moves it on from the
// title, Esc goes back from a menu of its own and then pauses, with its keys shown; then back to the Duo.
//
//   node tools/tests/browser/screens.cjs     (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, menu, frame, press, check, done, until, gameReady, savedGame, onlyGames, asComputer } = require('../lib/browser.cjs');

const GAMES = onlyGames(['snake', 'breakout', 'karts', 'trucks', 'rivet', 'karts3d', 'cragmoor', 'knockabout', 'strumline']);
const GL = ['karts3d', 'cragmoor'];
const TOP = { x: 0, y: 0, width: 669, height: 471 };   // the game half
// on a computer too: each game's state for "its keys did something" (the title or menu it starts on, left after Space)
const COMPUTER = {
  breakout: ['/games/breakout/game.js', 'd.state.state'],
  karts: ['/games/karts/race.js', 'd.state.state'],
  karts3d: ['/games/karts/race.js', 'd.state.state'],
  trucks: ['/games/trucks/game.js', 'd.state.state'],
  rivet: ['/games/rivet/game.js', 'd.S.phase'],
  knockabout: ['/games/knockabout/game.js', 'd.s.screen'],
  strumline: ['/games/strumline/game.js', 'd.s.screen'],
};

// The game on a computer, from its title: returns its checks.
async function computer(p, g) {
  const out = [];
  const check = (...c) => out.push(c);
  const [mod, expr] = COMPUTER[g];
  const st = () => p.evaluate(async ([mod, expr]) => new Function('d', `return ${expr}`)((await import(mod))._debug), [mod, expr]);
  const s0 = await st();
  const laid = await asComputer(p);
  const look = await p.evaluate(() => ({ mode: document.body.dataset.mode, pad: !document.getElementById('fa-pad').hidden }));
  // (a screen that changes shape mid-game pauses it, as when a phone is turned: back to the game first)
  if (/Resume/.test(await menu(p))) { await p.keyboard.press('Escape'); await until(async () => (await menu(p)) === 'closed', 3000); }
  await press(p, 'Space');
  const s1 = await until(async () => { const s = await st(); return s !== s0 ? s : null; }, 3000) || await st();
  check(`${g}: on a computer, fills the window with no touch controller, and Space moves it on from ${s0}`, laid && look.mode === 'desktop' && !look.pad && s1 !== s0, `${s0} → ${s1} · ${JSON.stringify(look)}`);
  if (g === 'karts3d') await p.screenshot({ path: path.join(OUT, 'desktop-karts3d.png') });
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
async function one(b, g) {
  const out = [];
  const check = (...c) => out.push(c);
  // (Cragmoor without Shaders and Shadows: software WebGL draws them very slowly; browser/cragmoor.cjs checks Shaders)
  const { ctx, p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, ...(g === 'cragmoor' ? { fast3d: true } : {}) });
  await p.goto(BASE + 'play.html?g=' + g); await gameReady(p, 30000);
  // the title drawn: Cragmoor's world behind it, the other games a few frames in
  if (g === 'cragmoor') await until(() => p.evaluate(async () => (await import('/games/cragmoor/game.js'))._debug.world?.chunks.size >= 9), 30000, 250);
  for (let i = 0; i < 3; i++) await frame(p);
  await p.screenshot({ path: path.join(OUT, `${g}-title.png`), clip: TOP });
  if (COMPUTER[g]) out.push(...await computer(p, g));
  await p.keyboard.press('z'); await p.waitForTimeout(g.startsWith('karts') ? 3800 : 300);
  await p.keyboard.down('z'); await p.waitForTimeout(1800); await p.keyboard.up('z');
  await p.screenshot({ path: path.join(OUT, `${g}-play.png`), clip: TOP });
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
  const b = await launch({ gl: true });
  // the 2D games all at once (each page mostly waits), then the two 3D ones side by side
  const results = [
    ...await Promise.all(GAMES.filter((g) => !GL.includes(g)).map((g) => one(b, g))),
    ...await Promise.all(GAMES.filter((g) => GL.includes(g)).map((g) => one(b, g))),
  ];
  for (const r of results) for (const c of r) check(...c);
  await b.close();
  done();
})();
