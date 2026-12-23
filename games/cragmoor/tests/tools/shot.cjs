// A screenshot of Cragmoor in a given state, for checking how something looks.
//   node games/cragmoor/tests/tools/shot.cjs <name> "<js run with d = the game's _debug>" ["<more js, after a second>"]
// e.g. node games/cragmoor/tests/tools/shot.cjs guide "d.openScreen(d.S, 'guide')"
// Writes tools/tests/out/shot-<name>.png (the game screen only). Needs the server: tools/test-server.sh start
const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page } = require('../../../../tools/tests/lib/browser.cjs');

(async () => {
  const [name = 'shot', setup = '', later = ''] = process.argv.slice(2);
  const b = await launch({ gl: true });
  const { p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869 });
  const dbg = (src) => p.evaluate(async (s) => {
    const m = await import('/games/cragmoor/game.js');
    try { return new Function('d', s)(m._debug); } catch (e) { return 'ERR ' + e.message; }
  }, src);
  p.on('pageerror', (e) => console.log('PAGE ERROR:', e.message));
  p.on('response', (r) => { if (r.status() >= 400) console.log('HTTP', r.status(), r.url()); });
  p.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE ERROR:', m.text()); });
  await p.goto(BASE + 'play.html?g=cragmoor');
  for (let i = 0; i < 40; i++) { await p.waitForTimeout(500); if ((await dbg('return d.world.chunks.size')) >= 9) break; }
  for (let i = 0; i < 4 && (await dbg("return d.S.phase")) === 'title'; i++) { await p.keyboard.press('z'); await p.waitForTimeout(400); }   // main menu → Singleplayer → Create New World → create
  for (let i = 0; i < 30; i++) { await p.waitForTimeout(500); if ((await dbg("return !d.S.player.frozen && d.S.phase === 'play'")) === true) break; }
  if (setup) console.log('setup:', await dbg(setup));
  await p.waitForTimeout(+process.env.WAIT || 1500);
  if (later) { console.log('later:', await dbg(later)); await p.waitForTimeout(+process.env.WAIT || 1500); }
  const file = path.join(OUT, `shot-${name}.png`);
  await p.screenshot({ path: file, clip: { x: 0, y: 0, width: 669, height: 471 } });
  console.log(file);
  await b.close();
})();
