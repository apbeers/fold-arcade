// The phone's storage, in a real browser: a save the phone refuses (storage full, in localStorage or
// IndexedDB) shows a notice over the game and in Copy report, the game keeps running, and the save lands
// once there's room again (the notice says so). Saves move from localStorage to IndexedDB safely (copied,
// read back, the old copy kept; a broken one kept aside; a move cut short done again next time); a save
// write cut short never loses the save before it; the same game in two tabs: one writes, the other is
// read only and can take over.
//
//   node tools/tests/browser/storage.cjs       (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, menu, check, done, press, until, gameReady, savedGame } = require('../lib/browser.cjs');

const noteText = (p) => p.evaluate(() => { const n = document.getElementById('fa-storage-note'); return n && !n.hidden ? n.textContent : ''; });

(async () => {
  const b = await launch();

  // IndexedDB refuses a write (a Cragmoor chunk, a photo): the notice shows and the write rejects (the game keeps it)
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    await p.goto(BASE + 'play.html?g=snake'); await gameReady(p);
    const r = await p.evaluate(async () => {
      const { makeDB } = await import('./kit/db.js');
      const db = makeDB('snake');
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function () { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); };
      let rejected = false;
      try { await db.set('chunk:1,2', { a: 1 }); } catch { rejected = true; }
      IDBObjectStore.prototype.put = put;
      return { rejected, problems: localStorage.getItem('fold-arcade.problems') || '' };
    });
    check('IndexedDB full: the write rejects, so the game keeps its data', r.rejected);
    check('…it is in Copy report’s problems', /Couldn’t save/.test(r.problems) && /full/.test(r.problems), r.problems.slice(0, 160));
    const t = await until(() => noteText(p), 3000);
    check('…and a notice over the game says so', /Couldn’t save/.test(t || '') && /full/.test(t || ''), t);
    await p.evaluate(async () => { const { makeDB } = await import('./kit/db.js'); await makeDB('snake').set('chunk:1,2', { a: 2 }); });
    const t2 = await until(async () => /works again/.test(await noteText(p)) && noteText(p), 3000);
    check('…which says when saving works again', /works again/.test(t2 || ''), t2);
    check('no errors', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }

  // the phone refuses the game's save (IndexedDB full): notice, game still running, the save lands later
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    await p.goto(BASE + 'play.html?g=snake'); await gameReady(p);
    await p.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      window.__unblock = () => { IDBObjectStore.prototype.put = put; };
      IDBObjectStore.prototype.put = function (v, k) {
        if (/^@save\//.test(k)) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
        return put.call(this, v, k);
      };
    });
    await press(p, 'z'); await press(p, 'z'); await p.waitForTimeout(500);
    await press(p, 'Enter');                       // pause: saves
    const t = await until(() => noteText(p), 4000);
    check('a save the phone refuses shows a notice', /Couldn’t save/.test(t || ''), t);
    check('…nothing half-written meanwhile', !(await savedGame(p, 'snake')));
    await p.evaluate(() => window.__unblock());
    const landed = await until(() => savedGame(p, 'snake'), 8000);
    check('…and the save lands by itself once there’s room', !!landed, landed ? `${landed.length} bytes` : 'still not saved');
    check('no errors', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }

  // ---- saves from before (localStorage) move to IndexedDB
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    await p.goto(BASE + 'play.html?g=snake'); await gameReady(p);
    await press(p, 'z'); await press(p, 'z'); await p.waitForTimeout(400);
    await press(p, 'Enter');
    const text = await until(() => savedGame(p, 'snake'), 4000);
    // make it a phone from before: the save only in localStorage
    const asBefore = (t) => p.evaluate(async (t) => {
      const { kitDB } = await import('./kit/db.js');
      await kitDB.delPrefix('@save/snake/');
      for (const k of Object.keys(localStorage)) if (k.startsWith('fold-arcade.snake.save')) localStorage.removeItem(k);
      localStorage.setItem('fold-arcade.snake.save', t);
    }, t);
    const state = () => p.evaluate(async () => {
      const { kitDB } = await import('./kit/db.js');
      const rows = Object.fromEntries((await kitDB.entries('@save/snake/')).map(([k, v]) => [k.slice(12), v]));
      return { rows: Object.keys(rows), ptr: rows.ptr || null, ls: localStorage.getItem('fold-arcade.snake.save'), moved: localStorage.getItem('fold-arcade.snake.save.moved'), corrupt: rows['corrupt.ls']?.text || null };
    });
    // (resuming opens the pause menu, which saves again: compare what's saved, not when)
    const same = (t) => { try { return JSON.stringify(JSON.parse(t).data) === JSON.stringify(JSON.parse(text).data); } catch { return false; } };
    await asBefore(text);
    await p.goto(BASE); await p.goto(BASE + 'play.html?g=snake'); await gameReady(p);
    let m = await until(async () => /Resume/.test(await menu(p)) && menu(p), 5000);
    let st = await state();
    check('a save from before (localStorage) still resumes', /Resume/.test(m || ''), m);
    check('…moved into IndexedDB, read back and marked moved', same(await savedGame(p, 'snake')) && !!st.moved && st.ptr && !st.ptr.cleared, JSON.stringify(st.rows));
    check('…and the localStorage copy is kept as a fallback', st.ls === text);

    // a move cut short (IndexedDB refuses mid-way): the game still resumes from localStorage, and the move happens next time
    await asBefore(text);
    await p.goto(BASE);
    await p.evaluate(() => sessionStorage.setItem('__failSave', '1'));
    await ctx.addInitScript(() => {
      if (sessionStorage.getItem('__failSave') !== '1') return;
      sessionStorage.removeItem('__failSave');
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (v, k) { if (/^@save\//.test(k)) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); return put.call(this, v, k); };
    });
    await p.goto(BASE + 'play.html?g=snake'); await gameReady(p);
    m = await until(async () => /Resume/.test(await menu(p)) && menu(p), 5000);
    st = await state();
    check('a move that fails mid-way: the game still resumes (from localStorage)', /Resume/.test(m || ''), m);
    check('…not marked moved, the save still in localStorage', !st.moved && same(st.ls) && !st.ptr, JSON.stringify(st));
    await p.goto(BASE); await p.goto(BASE + 'play.html?g=snake'); await gameReady(p);
    await until(async () => /Resume/.test(await menu(p)), 5000);
    st = await state();
    check('…and moved the next time', !!st.moved && same(await savedGame(p, 'snake')) && !!st.ptr, JSON.stringify(st.rows));

    // a save write cut short: a half-written newer copy never replaces the good one
    const cut = await p.evaluate(async () => {
      const { kitDB } = await import('./kit/db.js');
      const ptr = await kitDB.get('@save/snake/ptr');
      const other = ptr.slot === 'a' ? 'b' : 'a';
      await kitDB.put(`@save/snake/${other}`, { n: ptr.n + 5, v: 1, at: Date.now(), json: '{"v":1,"at":1,"data":{"snake":[[1,' });
      return other;
    });
    await p.goto(BASE); await p.goto(BASE + 'play.html?g=snake'); await gameReady(p);
    m = await until(async () => /Resume/.test(await menu(p)) && menu(p), 5000);
    st = await state();
    check('a save write cut short: the save before it still resumes', /Resume/.test(m || ''), m);
    check('…and the broken copy is kept aside', st.rows.includes(`broken.${cut}`), JSON.stringify(st.rows));

    // a localStorage save that can't be read: kept aside, never dropped, the game starts
    await asBefore('{"v":1,"data":{"snake":');
    await p.goto(BASE); await p.goto(BASE + 'play.html?g=snake'); await gameReady(p);
    st = await state();
    check('a localStorage save that can’t be read is copied aside and left where it was', st.corrupt === '{"v":1,"data":{"snake":' && st.ls === '{"v":1,"data":{"snake":', JSON.stringify(st));
    check('no errors', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }

  // ---- the same game in two tabs: one writes, the other is read only and can take over
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    await p.goto(BASE + 'play.html?g=snake'); await gameReady(p);
    const p2 = await ctx.newPage();
    p2.errors = []; p2.on('pageerror', (e) => p2.errors.push(e.message));
    await p2.goto(BASE + 'play.html?g=snake'); await gameReady(p2);
    const writerNote = (q) => q.evaluate(() => { const n = document.getElementById('fa-writer-note'); return n && !n.hidden ? n.textContent : ''; });
    check('the first tab writes (no notice)', !(await writerNote(p)));
    const n2 = await until(() => writerNote(p2), 3000);
    check('the second tab says it is open elsewhere and won’t save', /another tab or window/.test(n2 || '') && /Play here instead/.test(n2 || ''), n2);
    const before = await savedGame(p, 'snake');
    await press(p2, 'z'); await press(p2, 'z'); await p2.waitForTimeout(300); await press(p2, 'Enter');
    await p2.waitForTimeout(500);
    check('…and saves nothing', (await savedGame(p, 'snake')) === before);
    await press(p, 'z'); await press(p, 'z'); await p.waitForTimeout(300);
    await p2.click('#fa-writer-note button:not(.fa-note-close)');
    await p2.waitForLoadState('load'); await gameReady(p2);
    const n1 = await until(() => writerNote(p), 8000);
    check('Play here instead: the first tab stops saving and says so', /stopped saving/.test(n1 || ''), n1);
    check('…after saving its game first', !!(await savedGame(p, 'snake')) && (await savedGame(p, 'snake')) !== before);
    await until(async () => !(await writerNote(p2)), 6000);
    check('…and the second tab is the one writing now', !(await writerNote(p2)));
    const after = await savedGame(p, 'snake');
    await p2.waitForTimeout(20);
    await press(p2, 'Escape'); await press(p2, 'z'); await p2.waitForTimeout(300); await press(p2, 'Enter');
    const changed = await until(async () => { const t = await savedGame(p2, 'snake'); return t && t !== after; }, 4000);
    check('…and it saves', !!changed);
    check('no errors', !p.errors.length && !p2.errors.length, [...p.errors, ...p2.errors].join('; '));
    await ctx.close();
  }

  // ---- big saves are compressed, big k.store values go to IndexedDB, and both read back after a reopen
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    await p.goto(BASE + 'settings.html');
    const r = await p.evaluate(async () => {
      const { openSaves } = await import('./kit/saves.js');
      const { makeStore, makeSave } = await import('./kit/storage.js');
      const { kitDB } = await import('./kit/db.js');
      let x = 1; const junk = (n) => { let s = ''; while (s.length < n) { x = (x * 48271) % 2147483647; s += x.toString(36); } return s.slice(0, n); };
      const big = junk(100000), world = Array.from({ length: 4000 }, (_, i) => ({ i, name: 'stone wall', at: [i, i * 2, 7] }));
      const w = await openSaves('bigtest');
      makeStore('bigtest', w).set('photos', big);
      makeSave('bigtest', 1, {}, w).write({ world });
      await makeSave('bigtest', 1, {}, w).flushed();
      await new Promise((r) => setTimeout(r, 300));
      const stub = localStorage.getItem('fold-arcade.bigtest.photos');
      const w2 = await openSaves('bigtest');
      const ptr = await kitDB.get('@save/bigtest/ptr'), rec = await kitDB.get(`@save/bigtest/${ptr.slot}`);
      const back = makeSave('bigtest', 1, {}, w2).read();
      return { stub, store: makeStore('bigtest', w2).get('photos') === big, save: back?.data.world.length === 4000 && back.data.world[3999].at[1] === 7998, gz: !!rec.gz, bytes: rec.gz?.byteLength };
    });
    check('a k.store value over 48 KB goes to IndexedDB (localStorage keeps a small note)', /^\{"\$idb":\d+\}$/.test(r.stub || '') && r.store, JSON.stringify(r).slice(0, 120));
    check('a big save is kept compressed and reads back whole', r.gz && r.save, `${r.bytes} bytes compressed`);
    await ctx.close();
  }

  await b.close();
  done();
})();
