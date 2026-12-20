// Sharing a Cragmoor world (share.js, title.js's Share… and Import…) in a real browser: Edit World → Share… →
// Share as a file (the kit's saveFile, a real download), Select World → Import… → From a file (the kit's
// openFile with that file, then a name), the imported world opening with the build in it; a world code shown
// (text and QR) and typed into Import… → From a world code, making the same world.
//
//   node tools/tests/browser/cragmoor-share.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const fs = require('node:fs');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, press, until } = require('../lib/browser.cjs');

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
  const shot = (name) => p.screenshot({ path: path.join(OUT, `cragmoor-share-${name}.png`), clip: TOP });
  const overlay = (re) => p.evaluate((src) => { const o = document.querySelector('#fa-online'); return !!o && !o.hidden && new RegExp(src).test(o.textContent); }, re.source);
  await p.goto(BASE + 'play.html?g=cragmoor');
  await until(() => dbg('return d.world.chunks.size >= 9'), 20000);
  await press(p, 'z', 3);                                 // Singleplayer → New world: Plain → Create
  await until(() => dbg("return !d.S.player.frozen && d.S.phase === 'play'"), 20000);
  // a build: a column of gold over where you stand
  const spot = await dbg(`const P = d.S.player, x = Math.floor(P.x) + 2, z = Math.floor(P.z), y = Math.floor(P.y) + 3;
    d.world.set(x, y, z, 1); return [x, y, z, d.world.get(x, y, z), d.S.worldId, d.S.name];`);
  await dbg('d.S.toTitle()');
  await until(() => dbg("return d.S.phase === 'title'"), 8000);
  await p.waitForTimeout(500);
  // Select World → Edit → Share…
  await dbg(`d.homePage('single'); const w = d.savedWorlds().find((w) => w.id === '${spot[4]}'); d.home.sel = d.savedWorlds().indexOf(w);`);
  await p.waitForTimeout(200);
  await shot('select');
  await dbg(`d.homePage('share', { target: '${spot[4]}', edit: { name: '${spot[5]}' }, fresh: false })`);
  await p.waitForTimeout(300);
  await shot('page');
  const dl = p.waitForEvent('download', { timeout: 15000 }).catch(() => null);
  await dbg(`d.share.shareFile('${spot[4]}')`);
  check('Share as a file offers the packed world', await until(() => overlay(/Share this world/), 15000));
  await p.locator('#fa-online button', { hasText: 'Save' }).click();
  const file = await dl;
  const where = path.join(OUT, 'shared-world.cragworld.json');
  if (file) await file.saveAs(where);
  const text = file ? fs.readFileSync(where, 'utf8') : '';
  check('it downloads a world file', /"kind":"cragmoor-world"/.test(text) && text.length > 200, String(text.length));
  // Import… → From a file
  await dbg(`d.homePage('import')`);
  await p.waitForTimeout(200);
  await shot('import');
  const imp = dbg('return d.share.importFile().then((e) => e && e.id)');
  await until(() => overlay(/Import a world/), 5000);
  await p.setInputFiles('#fa-online input[type=file]', where);
  check('it asks what to call it, “(shared)”', await until(() => p.evaluate(() => document.querySelector('#fa-online input.fa-online-input')?.value || ''), 8000).then((v) => /\(shared\)$/.test(v || '')));
  await p.locator('#fa-online button', { hasText: 'Import' }).click();
  const newId = await imp;
  check('the world is imported with a new id', !!newId && newId !== spot[4], String(newId));
  const opened = await dbg(`return d.switchWorld('${newId}')`);
  await until(() => dbg("return d.S.phase !== 'title' && !d.S.player.frozen"), 20000);
  await p.waitForTimeout(500);
  const got = await dbg(`return [d.S.worldId, d.S.name, d.world.get(${spot[0]}, ${spot[1]}, ${spot[2]})]`);
  check('it opens with the build in place', opened && got?.[0] === newId && got[2] === spot[3] && /\(shared\)/.test(got[1]), JSON.stringify(got));
  // a world code: shown (text and QR), then typed
  await dbg('d.S.toTitle()');
  await until(() => dbg("return d.S.phase === 'title'"), 8000);
  dbg(`d.share.shareCode('${spot[4]}')`);
  check('World code… shows the code and its QR code', await until(() => p.evaluate(() => { const o = document.querySelector('#fa-online'); return !!o && !o.hidden && /CRAG1\./.test(o.querySelector('textarea')?.value || '') && !!o.querySelector('canvas'); }), 8000));
  await shot('code');
  const code = await p.evaluate(() => document.querySelector('#fa-online textarea').value);
  await p.locator('#fa-online button', { hasText: 'Done' }).click();
  const seed = await dbg(`return d.worldList().find((w) => w.id === '${spot[4]}').seed`);
  const made = dbg(`return d.share.importCode((c) => d.createFromRecipe(c.recipe, { seed: c.seed, name: 'Coded' })).then((c) => !!c)`);
  await until(() => overlay(/Enter a world code/), 5000);
  await p.fill('#fa-online input.fa-online-input', `  ${code}  `);
  await p.locator('#fa-online button', { hasText: 'Make world' }).click();
  check('a typed code makes the world from the same seed', await made && await until(() => dbg(`return d.S.phase !== 'title' && d.S.seed === ${seed} && d.S.name === 'Coded'`), 20000));
  check('no page errors', errors.length === 0, errors.join(' | '));
  await b.close();
  done();
})();
