// Backups and the phone's storage in Settings (kit/archive.js, kit/storage-info.js): a whole-arcade backup of
// a big world is packed and put back within a memory budget (streamed, never one giant string), and comes back
// whole; a game's and a world's own backups; a file cut short or damaged is refused with nothing written; an
// old single-JSON backup still opens; Settings shows whether storage is kept safe, the space used, each world,
// and cleans up only spare copies of game files; Safari on iOS (not installed) warns once about the 7-day wipe.
//
//   node tools/tests/browser/backups.cjs       (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, check, done, until } = require('../lib/browser.cjs');

(async () => {
  const b = await launch({ args: ['--enable-precise-memory-info', '--js-flags=--expose-gc'] });

  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    await p.goto(BASE + 'settings.html');
    // a big world: 320 edited chunks of 128 KB each (40 MB), its save, a saved game in the slot, a setting
    const MB = await p.evaluate(async () => {
      const { kitDB } = await import('./kit/db.js');
      const { openSaves } = await import('./kit/saves.js');
      const { makeSave } = await import('./kit/storage.js');
      let x = 7;
      for (let i = 0; i < 320; i += 32) {
        const batch = [];
        for (let j = i; j < i + 32; j++) {
          const a = new Uint16Array(65536);
          for (let q = 0; q < a.length; q++) { x = (x * 1103515245 + 12345) & 0x7fffffff; a[q] = x >> 8; }
          batch.push([`cragmoor:wbig:${j},0`, { b: a, m: new Uint16Array([j, 1]) }]);
        }
        await kitDB.putMany(batch);
      }
      await kitDB.put('cragmoor:save:wbig', { seed: 5, name: 'Big Moor', worldId: 'wbig', sv: 1 });
      await kitDB.put('cragmoor:wother:0,0', { b: new Uint16Array([9]), m: new Uint16Array([9]) });
      localStorage.setItem('fold-arcade.cragmoor.worlds', JSON.stringify([{ id: 'wbig', name: 'Big Moor', seed: 5 }]));
      const w = await openSaves('snake');
      makeSave('snake', 1, {}, w).write({ body: [1, 2, 3] });
      await makeSave('snake', 1, {}, w).flushed();
      localStorage.setItem('fold-arcade.snake.scores', '[{"score":42,"at":1}]');
      return 40;
    });

    // whole arcade, memory sampled while packing
    const r = await p.evaluate(async () => {
      const { backupFile } = await import('./kit/archive.js');
      if (window.gc) window.gc();
      const base = performance.memory.usedJSHeapSize;
      // memory still held (after collecting garbage) at every step of the way
      let peak = base;
      const steps = [];
      const { blob, name, counts } = await backupFile('all', (f) => { steps.push(f); window.gc(); peak = Math.max(peak, performance.memory.usedJSHeapSize); });
      window.__whole = blob;
      return { name, size: blob.size, counts, extra: (peak - base) / 1e6, progress: steps.length > 3 && steps.at(-1) === 1 };
    });
    check(`a ${MB} MB world backs up as one file`, /\.fabackup$/.test(r.name) && r.size > 30e6 && r.counts.d >= 322, `${(r.size / 1e6).toFixed(1)} MB, ${JSON.stringify(r.counts)}`);
    check('…packed within a memory budget (streamed: under 30 MB held at any step)', r.extra < 30, `${r.extra.toFixed(1)} MB extra`);
    check('…with progress shown', r.progress);

    // wipe, then put it back
    const back = await p.evaluate(async () => {
      const { kitDB } = await import('./kit/db.js');
      const { readBackupFile, restoreBackupFile } = await import('./kit/archive.js');
      const { peekSave } = await import('./kit/saves.js');
      await kitDB.delPrefix('cragmoor:'); await kitDB.delPrefix('@save/snake/');
      localStorage.removeItem('fold-arcade.snake.scores'); localStorage.removeItem('fold-arcade.cragmoor.worlds'); localStorage.removeItem('fold-arcade.snake.save.idb');
      const file = new File([window.__whole], 'x.fabackup');
      const info = await readBackupFile(file);
      if (window.gc) window.gc();
      const base = performance.memory.usedJSHeapSize;
      let peak = base;
      const got = await restoreBackupFile(file, () => { window.gc(); peak = Math.max(peak, performance.memory.usedJSHeapSize); });
      const c = await kitDB.get('cragmoor:wbig:319,0');
      const c0 = await kitDB.get('cragmoor:wbig:0,0');
      return { info, got, extra: (Math.max(peak, performance.memory.usedJSHeapSize) - base) / 1e6, chunk: c && c.b.length === 65536 && c.m[0] === 319 && c.b instanceof Uint16Array, first: c0?.b?.[1] > 0,
        save: JSON.parse(await peekSave('snake') || 'null')?.data, scores: localStorage.getItem('fold-arcade.snake.scores'), list: localStorage.getItem('fold-arcade.cragmoor.worlds') };
    });
    check('the file is checked whole before anything is written', back.info.version === 2 && back.info.counts.d >= 322, JSON.stringify(back.info));
    check('…and everything comes back: chunks (typed arrays), the save slot, scores, the world list', back.chunk && back.first && back.save?.body?.join() === '1,2,3' && /42/.test(back.scores || '') && /Big Moor/.test(back.list || ''), JSON.stringify({ ...back, info: 0 }).slice(0, 200));
    check('…putting back within a memory budget too', back.extra < 30, `${back.extra.toFixed(1)} MB extra`);

    // a world's own backup: only that world; put back on a phone that doesn't have it
    const wr = await p.evaluate(async () => {
      const { kitDB } = await import('./kit/db.js');
      const { backupFile, readBackupFile, restoreBackupFile } = await import('./kit/archive.js');
      const entry = { id: 'wbig', name: 'Big Moor', seed: 5 };
      const { blob, counts } = await backupFile({ game: 'cragmoor', world: { id: 'wbig', name: 'Big Moor', prefixes: ['wbig:', 'save:wbig'], entry, listKey: 'fold-arcade.cragmoor.worlds' } });
      await kitDB.delPrefix('cragmoor:wbig:'); await kitDB.del('cragmoor:save:wbig');
      localStorage.setItem('fold-arcade.cragmoor.worlds', '[]');
      const file = new File([blob], 'w.fabackup');
      const info = await readBackupFile(file);
      await restoreBackupFile(file);
      return { counts, info, has: !!(await kitDB.get('cragmoor:wbig:200,0')), save: (await kitDB.get('cragmoor:save:wbig'))?.name, list: localStorage.getItem('fold-arcade.cragmoor.worlds'), other: counts.d };
    });
    check('a world’s own backup holds just that world', wr.counts.d === 321 && wr.counts.l === 0 && wr.info.scope.kind === 'world' && wr.info.worldExists === false, JSON.stringify(wr.counts));
    check('…and puts it back, in the world list too', wr.has && wr.save === 'Big Moor' && /wbig/.test(wr.list || ''), wr.list);

    // a game's own backup
    const gr = await p.evaluate(async () => {
      const { backupFile, readBackupFile } = await import('./kit/archive.js');
      const { blob, counts } = await backupFile({ game: 'snake' });
      const info = await readBackupFile(new File([blob], 'g.fabackup'));
      return { counts, scope: info.scope };
    });
    check('a game’s own backup holds its save and scores only', gr.counts.s === 1 && gr.counts.l >= 1 && gr.counts.d === 0 && gr.scope.game === 'snake', JSON.stringify(gr));

    // cut short and damaged files: refused, nothing written
    const bad = await p.evaluate(async () => {
      const { backupFile, readBackupFile, restoreBackupFile } = await import('./kit/archive.js');
      const { blob } = await backupFile({ game: 'snake' });
      const text = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text();
      const cut = text.split('\n').slice(0, -2).join('\n') + '\n';
      localStorage.setItem('fold-arcade.snake.scores', '[{"score":7,"at":1}]');
      const out = {};
      try { await restoreBackupFile(new File([cut], 'c.fabackup')); out.cut = 'accepted'; } catch (e) { out.cut = e.message; }
      try { await readBackupFile(new File([new Uint8Array([0x1f, 0x8b, 1, 2, 3, 4])], 'd.fabackup')); out.damaged = 'accepted'; } catch (e) { out.damaged = e.message; }
      try { await readBackupFile(new File(['{"hello":1}'], 'h.json')); out.wrong = 'accepted'; } catch (e) { out.wrong = e.message; }
      out.untouched = localStorage.getItem('fold-arcade.snake.scores') === '[{"score":7,"at":1}]';
      return out;
    });
    check('a backup cut short is refused, nothing written', /cut short/.test(bad.cut) && bad.untouched, JSON.stringify(bad));
    check('a damaged or wrong file is refused', /damaged/.test(bad.damaged) && /isn’t a Fold Arcade backup/.test(bad.wrong), JSON.stringify(bad));

    // an old single-JSON backup (before streaming backups) still opens and restores, its save where saves live now
    const old = await p.evaluate(async () => {
      const { readBackupFile, restoreBackupFile } = await import('./kit/archive.js');
      const { encode } = await import('./kit/backup.js');
      const { kitDB } = await import('./kit/db.js');
      const { peekSave } = await import('./kit/saves.js');
      const text = JSON.stringify({ kind: 'fold-arcade-backup', version: 1, at: '2026-01-02T03:04:05Z',
        local: { 'fold-arcade.breakout.save': '{"v":1,"at":5,"data":{"lvl":4}}', 'fold-arcade.breakout.scores': '[{"score":900,"at":1}]' },
        db: encode([['cragmoor:wold:1,1', { b: new Uint16Array([3, 3]), m: new Uint16Array([0]) }]]) });
      const f = new File([text], 'fold-arcade-backup-2026-01-02.json');
      const info = await readBackupFile(f);
      await restoreBackupFile(f);
      return { info, save: JSON.parse(await peekSave('breakout') || 'null')?.data?.lvl, scores: localStorage.getItem('fold-arcade.breakout.scores'), chunk: (await kitDB.get('cragmoor:wold:1,1'))?.b?.[0] };
    });
    check('an old single-JSON backup still opens and restores', old.info.version === 1 && old.save === 4 && /900/.test(old.scores || '') && old.chunk === 3, JSON.stringify(old));

    // Settings → Storage
    await p.reload();
    const st = await until(() => p.evaluate(() => {
      const t = document.getElementById('storage')?.innerText || '';
      return /Kept safe/.test(t) && !/Checking/.test(t) && /Big Moor/.test(t) && !/Measuring/.test(t) && t;
    }), 15000);
    check('Settings → Storage: kept safe, space used, each world’s size', /Kept safe/.test(st || '') && /Space used/.test(st || '') && /Cragmoor: Big Moor\s*\n?\s*\d/.test(st || ''), (st || '').replace(/\n+/g, ' | ').slice(0, 220));
    const clean = await p.evaluate(async () => {
      await (await caches.open('fa-snake-oldhash')).put('/x', new Response('old'));
      await (await caches.open('webllm/model')).put('/m', new Response('model'));
      const { cleanCaches } = await import('./kit/storage-info.js');
      const n = await cleanCaches();
      const left = await caches.keys();
      const { kitDB } = await import('./kit/db.js');
      return { n, left, world: !!(await kitDB.get('cragmoor:wbig:5,0')), save: !!localStorage.getItem('fold-arcade.snake.scores') };
    });
    check('Clean up removes spare copies of game files only (never the helper, saves or worlds)', clean.n >= 1 && !clean.left.includes('fa-snake-oldhash') && clean.left.includes('webllm/model') && clean.world && clean.save, JSON.stringify(clean));
    check('no errors', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }

  // Safari on iOS, not installed: a one-time note about the 7-day wipe, with Back up now
  const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true, ua: IOS });
    await p.goto(BASE);
    const shown = await until(() => p.evaluate(() => !document.getElementById('tab-warn').hidden && document.getElementById('tab-warn').innerText), 4000);
    check('Safari tab on iOS: a note that data may be wiped after 7 days', /7 days/.test(shown || '') && /Back up now/.test(shown || ''), (shown || '').slice(0, 100));
    const href = await p.getAttribute('#tab-warn a', 'href');
    check('…Back up now goes to the backup', /settings\.html#backup/.test(href || ''), href);
    await p.click('#tab-warn-x');
    await p.reload();
    const again = await p.evaluate(() => !document.getElementById('tab-warn').hidden);
    check('…shown once: closed, it stays closed', !again);
    await ctx.close();
  }
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true, ua: IOS, standalone: true });
    await p.goto(BASE);
    await p.waitForTimeout(300);
    check('…not shown in the installed app', await p.evaluate(() => document.getElementById('tab-warn').hidden));
    await ctx.close();
  }

  await b.close();
  done();
})();
