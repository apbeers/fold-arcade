// Cragmoor's photo mode and Photo Album (photo.js) in a real browser: the pause menu's Photo mode, the shutter
// keeping the drawn frame (no HUD) as a JPEG in the album (IndexedDB), the album showing it with Save to phone
// (the kit's saveFile) and Delete, and the way out of each.
//
//   node tools/tests/browser/cragmoor-photo.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, press, until, menu } = require('../lib/browser.cjs');

const TOP = { x: 0, y: 0, width: 669, height: 471 };

(async () => {
  const b = await launch();
  const { p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, fast3d: true });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const dbg = (src) => p.evaluate(async (s) => {
    const m = await import('/games/cragmoor/game.js');
    try { return await new Function('d', s)(m._debug); } catch (e) { return null; }
  }, src);
  const shot = (name) => p.screenshot({ path: path.join(OUT, `cragmoor-photo-${name}.png`), clip: TOP });
  await p.goto(BASE + 'play.html?g=cragmoor');
  await until(() => dbg('return d.world.chunks.size >= 9'), 20000);
  await press(p, 'z', 3);                                 // Singleplayer → New world: Plain → Create
  await until(() => dbg("return !d.S.player.frozen && d.S.phase === 'play'"), 20000);
  await p.keyboard.press('Escape');
  await until(() => menu(p).then((m) => m !== 'closed'), 4000);
  const items = await menu(p);
  check('the pause menu offers Photo mode and Photo album', items?.includes('Photo mode') && items?.includes('Photo album'), String(items));
  await p.locator('#fa-menu button', { hasText: 'Photo mode' }).click({ timeout: 4000 }).catch(() => {});
  check('Photo mode opens from the pause menu', await until(() => dbg('return !!d.S.photo'), 4000));
  await shot('mode');
  await press(p, 'z');                                    // A: the shutter
  const kept = await until(() => dbg('return d.photo.albumList().length'), 8000);
  check('the shutter keeps a picture in the album', kept === 1);
  const rec = await dbg("const e = d.photo.albumList()[0]; return d.k.db.get(e.id).then((r) => ({ n: r.jpg.length, w: r.w, h: r.h, jpeg: r.jpg[0] === 0xff && r.jpg[1] === 0xd8 }))");
  check('it is a JPEG of the game screen', rec?.jpeg && rec.n > 2000 && rec.w > 300, JSON.stringify(rec));
  await press(p, 'x');                                    // B: out
  check('B leaves photo mode', await until(() => dbg('return !d.S.photo'), 3000));
  await dbg("d.photo.openAlbum()");
  check('the album opens and shows the photo', await until(() => dbg('return !!d.S.album?.pic'), 6000));
  await shot('album');
  await press(p, 'c');                                    // X: Save to phone
  const saveOpen = await until(() => p.evaluate(() => { const o = document.querySelector('#fa-online'); return o && !o.hidden && /Save the photo/.test(o.textContent); }), 4000);
  check('Save to phone offers the photo to share or download', !!saveOpen);
  await p.locator('#fa-online button', { hasText: 'Cancel' }).click().catch(() => {});
  await until(() => dbg('return !d.S.album.busy'), 3000);
  await press(p, 'v'); await press(p, 'v');   // Y twice: Delete
  check('Delete (asked twice) empties the album', await until(() => dbg('return d.photo.albumList().length === 0'), 4000));
  await p.keyboard.press('x');
  check('B closes the album', await until(() => dbg('return !d.S.album'), 3000));
  check('no page errors', errors.length === 0, errors.join(' | '));
  await b.close();
  done();
})();
