// The phone's storage, in a real browser: a save the phone refuses (storage full, in localStorage or
// IndexedDB) shows a notice over the game and in Copy report, the game keeps running, and the save lands
// once there's room again (the notice says so).
//
//   node tools/tests/browser/storage.cjs       (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, check, done, press, until, gameReady } = require('../lib/browser.cjs');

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

  // localStorage refuses the game's save: notice, game still running, the save lands later
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    await p.goto(BASE + 'play.html?g=snake'); await gameReady(p);
    await p.evaluate(() => {
      const set = Storage.prototype.setItem;
      window.__unblock = () => { Storage.prototype.setItem = set; };
      Storage.prototype.setItem = function (k, v) {
        if (/\.save/.test(k)) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
        return set.call(this, k, v);
      };
    });
    await press(p, 'z'); await press(p, 'z'); await p.waitForTimeout(500);
    await press(p, 'Enter');                       // pause: saves
    const t = await until(() => noteText(p), 4000);
    check('a save the phone refuses shows a notice', /Couldn’t save/.test(t || ''), t);
    const stored = await p.evaluate(() => localStorage.getItem('fold-arcade.snake.save'));
    check('…nothing half-written meanwhile', !stored);
    await p.evaluate(() => window.__unblock());
    const landed = await until(() => p.evaluate(() => localStorage.getItem('fold-arcade.snake.save')), 8000);
    check('…and the save lands by itself once there’s room', !!landed, landed ? `${landed.length} bytes` : 'still not saved');
    check('no errors', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }

  await b.close();
  done();
})();
