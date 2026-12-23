// Newer progress from another device while a game is open here (kit/kit.js newerProgress): the game asks which
// to go on with, saves nothing over it meanwhile, loads the newer one or keeps this one, and whichever isn't
// picked is put aside on the phone.
//
//   node tools/tests/browser/newer-save.cjs       (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, menu, check, done, press, until, gameReady, savedGame, openFolds } = require('../../../kit/tests/lib/arcade.cjs');

// what the sync does when another device's save arrives (vault-cloud.js takeServer)
const arrives = (p, mark) => p.evaluate(async (mark) => {
  const { vault } = await import('./kit/vault.js');
  const s = structuredClone(await vault.read('dots', 'save', 'slot'));
  s.at = Date.now(); s.data.score = mark;
  await vault.sync.applyCloud('dots/save/slot', { v: s, at: Date.now(), r: 9 });
}, mark);
const slot = async (p) => JSON.parse(await savedGame(p, 'dots')).data;
const kept = (p) => p.evaluate(async () => { const { vault } = await import('./kit/vault.js'); await vault.idle(); return (await vault.entries('dots', 'keep', 'sync.save/slot.')).map(([, s]) => (s.data.score === 777 ? 'tablet' : 'mine')); });
const pick = (p, label) => p.evaluate((label) => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes(label) && x.offsetParent); b?.click(); return !!b; }, label);

(async () => {
  const b = await launch();
  for (const load of [true, false]) {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    await p.goto(BASE + 'play.html?g=dots&autosave=1'); await gameReady(p);
    await press(p, 'z'); await press(p, 'z'); await p.waitForTimeout(500);
    await press(p, 'Enter'); await until(() => savedGame(p, 'dots'), 4000);
    await arrives(p, 777);
    const m = await until(async () => /Newer progress/.test(await menu(p)) && menu(p), 4000);
    check('a newer save from another device: the game asks', /Load the newer one/.test(m || '') && /Keep playing this one/.test(m || ''), m);
    await p.evaluate(() => dispatchEvent(new Event('pagehide')));
    check('…and saves nothing over it meanwhile', (await slot(p)).score === 777);
    if (load) {
      await Promise.all([p.waitForNavigation(), pick(p, 'Load the newer one')]);
      await gameReady(p);
      check('Load the newer one: that’s the game now', (await slot(p)).score === 777 && /Resume/.test(await until(async () => /Resume/.test(await menu(p)) && menu(p), 5000) || ''));
      check('…and this phone’s is put aside', (await kept(p)).includes('mine'), (await kept(p)).join());
    } else {
      await pick(p, 'Keep playing this one');
      check('Keep playing this one: it’s saved', !!(await until(async () => (await slot(p)).score !== 777, 4000)));
      check('…and the other device’s is put aside', (await kept(p)).includes('tablet'), (await kept(p)).join());
      p.on('dialog', (d) => d.accept());
      await p.goto(BASE + 'settings.html'); await openFolds(p);
      const row = await until(() => p.evaluate(() => [...document.querySelectorAll('#games .row')].find((r) => /put aside/.test(r.textContent))?.textContent), 5000);
      check('Settings lists the save put aside', /Put back/.test(row || ''), row);
      await pick(p, 'Put back');
      check('…and puts it back, putting the other aside', !!(await until(async () => (await slot(p)).score === 777, 4000)) && (await kept(p)).includes('mine'));
    }
    check('no errors', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }
  await b.close();
  done();
})();
