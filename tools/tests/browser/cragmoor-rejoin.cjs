// Cragmoor: opening a world again from the main menu, as a phone does it. Playing a world from Select
// World shows "Opening …" while it loads; a read iOS leaves hanging (after the app was in the background)
// is given up on and tried again, so the world still opens; a world that can't open says why on the menu
// (never nothing at all) and the reason goes into Settings → Copy report; turning or folding the phone
// on the menu comes back to that menu, not the pause menu (while playing it still pauses).
//
//   node tools/tests/browser/cragmoor-rejoin.cjs    (server: tools/test-server.sh start)

const { BASE, launch, page, menu, check, done, press, until, gameReady } = require('../lib/browser.cjs');

(async () => {
  const b = await launch({ gl: true });
  const { ctx, p } = await page(b, { width: 669, height: 951 }, { duo: true, standalone: true, fast3d: true });
  await ctx.addInitScript(() => {
    // every text drawn on the game screen since the test last looked
    window.__drawn = new Set();
    const fill = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (t, ...a) { window.__drawn.add(String(t)); return fill.call(this, t, ...a); };
    // iOS after the background: a read whose transaction never answers (window.__hang reads of a world's save)
    window.__hang = 0;
    const get = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function (key) {
      const req = get.call(this, key);
      if (window.__hang > 0 && /^cragmoor:save:[a-z0-9]+$/i.test(String(key))) {
        window.__hang--;
        const tx = this.transaction;
        for (const ev of ['oncomplete', 'onerror', 'onabort']) Object.defineProperty(tx, ev, { set() {}, get() { return null; } });
        Object.defineProperty(tx, 'abort', { value() {} });
      }
      return req;
    };
  });
  const dbg = (fn, arg) => p.evaluate(async ([src, a]) => {
    const m = await import('/games/cragmoor/game.js');
    try { return await new Function('d', 'a', src)(m._debug, a); } catch { return null; }
  }, [fn, arg]);
  const drawn = (re) => p.evaluate((src) => [...window.__drawn].find((t) => new RegExp(src).test(t)) || null, re.source);
  const clearDrawn = () => p.evaluate(() => window.__drawn.clear());
  const phase = () => dbg('return d.S.player.frozen ? "frozen" : d.S.phase');

  await p.goto(BASE + 'play.html?g=cragmoor');
  await gameReady(p);
  await until(() => dbg('return d.world && d.world.chunks.size >= 4'), 30000);
  await press(p, 'z');                                   // Singleplayer: no worlds yet, so a new world
  await press(p, 'z');                                   // Plain → Create New World
  await press(p, 'z');                                   // Create
  await until(async () => (await phase()) === 'play', 30000);
  const wid = await dbg('return d.S.worldId');
  await dbg('return d.stashWorld()');
  await p.reload();
  await gameReady(p);
  await until(() => dbg('return d.S.phase === "title" && d.home.page === "main"'), 20000);

  // turning the phone (or folding it) and back while on the main menu: still the main menu
  await p.setViewportSize({ width: 951, height: 669 });
  await until(() => p.evaluate(() => !document.getElementById('fa-block').hidden), 5000);
  await p.setViewportSize({ width: 669, height: 951 });
  await until(() => p.evaluate(() => document.getElementById('fa-block').hidden), 5000);
  await p.waitForTimeout(600);                           // (the kit lays out again after the size holds still)
  const m1 = await menu(p), h1 = await dbg('return [d.S.phase, d.home.page]');
  check('turning the phone on the main menu comes back to the main menu, not the pause menu', m1 === 'closed' && h1[0] === 'title' && h1[1] === 'main', `${m1}; ${h1}`);

  // Select World → Play, with the save's read hanging once: "Opening …" shows, and the world opens anyway
  await press(p, 'z');                                   // Singleplayer: Select World, the newest picked
  await p.evaluate(() => { window.__hang = 1; window.__drawn.clear(); });
  await press(p, 'z');                                   // Play Selected World
  const opening = await until(() => drawn(/^Opening /), 4000);
  check('Play shows that the world is opening', !!opening, opening);
  const opened = await until(async () => (await dbg('return d.S.worldId')) === wid && (await phase()) !== 'title', 20000);
  check('a read that never answers is tried again, and the world opens', !!opened, `${await dbg('return [d.S.phase, d.S.worldId]')} (wanted ${wid})`);
  await until(async () => (await phase()) === 'play', 30000);

  // while playing, turning the phone still pauses (the kit's pause menu)
  await p.setViewportSize({ width: 951, height: 669 });
  await until(() => p.evaluate(() => !document.getElementById('fa-block').hidden), 5000);
  await p.setViewportSize({ width: 669, height: 951 });
  const m2 = await until(async () => { const m = await menu(p); return /Resume/.test(m) && m; }, 5000);
  check('turning the phone while playing still pauses', !!m2, String(m2));
  await press(p, 'Enter');                               // Resume

  // a world that can't be opened says why on the main menu, and the report keeps it
  await dbg('d.toTitle()');
  await until(() => dbg('return d.S.phase === "title"'), 10000);
  await dbg('return d.vault.del("save:" + a)', wid);
  await dbg('d.homePage("single")');
  await clearDrawn();
  await press(p, 'z');                                   // Play Selected World
  const said = await until(() => drawn(/isn’t on this phone/), 5000);
  check('a world that can’t open says why on the main menu', !!said, String(said));
  const report = await p.evaluate(async () => (await import('/kit/diagnostics.js')).fullReport().then((r) => r.problems || []));
  check('…and it is noted for Settings → Copy report', report.some((x) => x.game === 'cragmoor' && /isn’t on this phone/.test(x.text)), JSON.stringify(report).slice(0, 200));

  // a read that hangs every time: a plain message, not silence
  await p.evaluate(() => { window.__hang = 2; window.__drawn.clear(); });
  await dbg('return d.vault.set("save:" + a, { seed: 1 })', wid);     // (anything: the reads never answer)
  await press(p, 'z');
  const stuck = await until(() => drawn(/storage isn’t answering/), 20000);
  check('storage that never answers says so', !!stuck, String(stuck));

  check('no errors', !p.errors.length, p.errors.join('; '));
  await ctx.close(); await b.close();
  done();
})();
