// The phone's storage, in a real browser (kit/vault.js on IndexedDB and localStorage): a write the phone
// refuses (storage full) shows a notice over the game and in Copy report, the game keeps running, and the
// write lands once there's room again (the notice says so); a world's save reads at once even with hundreds of
// chunk writes still on their way (they go in a few transactions, and reads answer from the queue); data left
// by older versions of the arcade doesn't get in the way; the same game in two tabs: one writes, the other is
// read only and can take over.
//
//   node kit/tests/storage.cjs       (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, menu, check, done, press, until, gameReady, savedGame } = require('./lib/arcade.cjs');

const noteText = (p) => p.evaluate(() => { const n = document.getElementById('fa-storage-note'); return n && !n.hidden ? n.textContent : ''; });
// make every IndexedDB write for names matching `re` fail as "storage full" (window.__unblock() undoes it)
const refuse = (p, re) => p.evaluate((re) => {
  const put = IDBObjectStore.prototype.put;
  window.__unblock = () => { IDBObjectStore.prototype.put = put; };
  IDBObjectStore.prototype.put = function (v, k) {
    if (new RegExp(re).test(k)) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    return put.call(this, v, k);
  };
}, re);

(async () => {
  const b = await launch();

  // a game's big data (k.db) the phone refuses: the notice shows, Copy report has it, and it lands later
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    await p.goto(BASE + 'play.html?g=dots'); await gameReady(p);
    await refuse(p, '^dots/db/');
    await p.evaluate(async () => { const { makeDB } = await import('./kit/storage.js'); makeDB('dots').set('chunk:1,2', { a: 1 }).catch(() => {}); });
    const t = await until(() => noteText(p), 4000);
    check('storage full: a notice over the game says so', /Couldn’t save/.test(t || '') && /full/.test(t || ''), t);
    const problems = await p.evaluate(() => localStorage.getItem('fa:platform/device/problems') || '');
    check('…it is in Copy report’s problems', /Couldn’t save/.test(problems) && /full/.test(problems), problems.slice(0, 160));
    await p.evaluate(() => window.__unblock());
    const t2 = await until(async () => /works again/.test(await noteText(p)) && noteText(p), 8000);
    check('…which says when saving works again', /works again/.test(t2 || ''), t2);
    const landed = await p.evaluate(async () => { const { vault } = await import('./kit/vault.js'); await vault.idle(); return (await import('./kit/storage.js')).makeDB('dots').get('chunk:1,2'); });
    check('…and the write was kept and landed by itself', landed?.a === 1, JSON.stringify(landed));
    check('no errors', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }

  // the phone refuses the game's save: notice, game still running, the save lands later
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    await p.goto(BASE + 'play.html?g=dots'); await gameReady(p);
    await refuse(p, '^dots/save/');
    await press(p, 'z'); await press(p, 'z'); await p.waitForTimeout(500);
    await press(p, 'Enter');                       // pause: saves
    const t = await until(() => noteText(p), 4000);
    check('a save the phone refuses shows a notice', /Couldn’t save/.test(t || ''), t);
    check('…nothing half-written meanwhile', !(await savedGame(p, 'dots')));
    await p.evaluate(() => window.__unblock());
    const landed = await until(() => savedGame(p, 'dots'), 8000);
    check('…and the save lands by itself once there’s room', !!landed, landed ? `${landed.length} bytes` : 'still not saved');
    await p.goto(BASE); await p.goto(BASE + 'play.html?g=dots'); await gameReady(p);
    const m = await until(async () => /Resume/.test(await menu(p)) && menu(p), 5000);
    check('…and resumes after the app is opened again', /Resume/.test(m || ''), m);
    check('no errors', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }

  // a world opens at once while hundreds of its chunk writes are still on their way (the bug where a world
  // wouldn't open: "The phone's storage isn't answering")
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    await p.goto(BASE + 'settings.html');
    const r = await p.evaluate(async () => {
      const { vault } = await import('./kit/vault.js');
      const w = 'world.0b0e0a1c-3a4b-4c5d-8e6f-123456789abc';
      await vault.write('cube', w, 'meta', { name: 'Amber Mere', seed: 3 });
      await vault.idle();
      const chunk = { b: new Uint8Array(4096).fill(7), m: new Uint8Array(4096) };
      const writes = [];
      for (let i = 0; i < 400; i++) writes.push(vault.write('cube', 'world.other', `${i},0`, chunk));
      const t0 = performance.now();
      const meta = await vault.read('cube', w, 'meta', { timeout: 10000 });
      const readMs = performance.now() - t0;
      const t1 = performance.now();
      await Promise.all(writes);
      return { name: meta?.name, readMs, writeMs: performance.now() - t1, keys: (await vault.list('cube', 'world.other')).length };
    });
    check('a world’s save reads at once with 400 chunk writes on their way', r.name === 'Amber Mere' && r.readMs < 1500, `${Math.round(r.readMs)} ms (the writes took ${Math.round(r.writeMs)} ms)`);
    check('…and every write lands', r.keys === 400, r.keys);
    check('no errors', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }

  // what older versions kept (fold-arcade.* in localStorage, their database) doesn't get in the way
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    await ctx.addInitScript(() => {
      try {
        localStorage.setItem('fold-arcade.dots.save', '{"v":1,"data":{"dots":');
        localStorage.setItem('fold-arcade.settings', '{"sound":false');
        localStorage.setItem('fold-arcade.keys', 'not json');
        indexedDB.open('fold-arcade', 1).onupgradeneeded = (e) => e.target.result.createObjectStore('kv');
      } catch { /* about:blank */ }
    });
    await p.goto(BASE); await p.waitForTimeout(500);
    await p.goto(BASE + 'play.html?g=dots'); await gameReady(p);
    await press(p, 'z'); await press(p, 'z'); await p.waitForTimeout(300); await press(p, 'Enter');
    check('the arcade opens and saves with an older version’s data still on the phone', !!(await until(() => savedGame(p, 'dots'), 5000)));
    check('no errors', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }

  // ---- the same game in two tabs: one writes, the other is read only and can take over
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    await p.goto(BASE + 'play.html?g=dots'); await gameReady(p);
    const p2 = await ctx.newPage();
    p2.errors = []; p2.on('pageerror', (e) => p2.errors.push(e.message));
    await p2.goto(BASE + 'play.html?g=dots'); await gameReady(p2);
    const writerNote = (q) => q.evaluate(() => { const n = document.getElementById('fa-writer-note'); return n && !n.hidden ? n.textContent : ''; });
    check('the first tab writes (no notice)', !(await writerNote(p)));
    const n2 = await until(() => writerNote(p2), 3000);
    check('the second tab says it is open elsewhere and won’t save', /another tab or window/.test(n2 || '') && /Play here instead/.test(n2 || ''), n2);
    const before = await savedGame(p, 'dots');
    await press(p2, 'z'); await press(p2, 'z'); await p2.waitForTimeout(300); await press(p2, 'Enter');
    await p2.waitForTimeout(500);
    check('…and saves nothing', (await savedGame(p, 'dots')) === before);
    await press(p, 'z'); await press(p, 'z'); await p.waitForTimeout(300);
    await p2.evaluate(() => { window.__before = true; });
    await p2.click('#fa-writer-note button:not(.fa-note-close)');
    await until(() => p2.evaluate(() => !window.__before), 15000); await gameReady(p2);          // (it opens again)
    const n1 = await until(() => writerNote(p), 8000);
    check('Play here instead: the first tab stops saving and says so', /stopped saving/.test(n1 || ''), n1);
    check('…after saving its game first', !!(await savedGame(p, 'dots')) && (await savedGame(p, 'dots')) !== before);
    await until(async () => !(await writerNote(p2)), 6000);
    check('…and the second tab is the one writing now', !(await writerNote(p2)));
    const after = await savedGame(p, 'dots');
    await p2.waitForTimeout(20);
    await press(p2, 'Escape'); await press(p2, 'z'); await p2.waitForTimeout(300); await press(p2, 'Enter');
    const changed = await until(async () => { const t = await savedGame(p2, 'dots'); return t && t !== after; }, 4000);
    check('…and it saves', !!changed);
    check('no errors', !p.errors.length && !p2.errors.length, [...p.errors, ...p2.errors].join('; '));
    await ctx.close();
  }

  // ---- a big save reads back whole after the app is opened again
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    await p.goto(BASE + 'settings.html');
    const ok = await p.evaluate(async () => {
      const { makeSave, openSaves } = await import('./kit/storage.js');
      const world = Array.from({ length: 4000 }, (_, i) => ({ i, name: 'stone wall', at: [i, i * 2, 7] }));
      const s = makeSave('bigtest', 1, {}, await openSaves('bigtest'));
      s.write({ world });
      await s.flushed();
      return true;
    });
    await p.reload();
    const back = await p.evaluate(async () => {
      const { makeSave, openSaves } = await import('./kit/storage.js');
      const s = makeSave('bigtest', 1, {}, await openSaves('bigtest')).read();
      return s?.data.world.length === 4000 && s.data.world[3999].at[1] === 7998;
    });
    check('a big save reads back whole after a reopen', ok && back);
    await ctx.close();
  }

  await b.close();
  done();
})();
