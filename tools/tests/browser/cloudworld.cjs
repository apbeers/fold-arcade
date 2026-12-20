// Worlds backed up to the cloud in parts (kit/online.js, Settings → Back up worlds to the cloud), against a
// pretend server: off unless turned on; a world over 5 MB goes up in parts by region; sent again, only the part
// that changed goes; a run cut short carries on where it stopped; a second phone with the recovery file gets the
// world back whole.
//
//   node tools/tests/browser/cloudworld.cjs       (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, check, done, until } = require('../lib/browser.cjs');

const ME = '11111111-2222-4333-8444-555555555555';
const MOCK = BASE + 'mock';

function mockServer() {
  const s = { saves: {}, puts: [], failAfter: Infinity };
  s.handle = async (route) => {
    const req = route.request(), url = new URL(req.url()), p = url.pathname.replace(/^.*\/mock/, ''), m = req.method();
    const json = (v, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(v) });
    let r;
    if (m === 'POST' && p === '/api/devices') return json({ id: ME, name: 'Mossy Wren', prefs: {}, created: '2026-12-01T00:00:00Z' }, 201);
    if ((r = p.match(/^\/api\/devices\/([^/]+)$/))) return json({ id: ME, name: 'Mossy Wren', prefs: {}, created: '2026-12-01T00:00:00Z' });
    if (p.endsWith('/saves')) return json(Object.keys(s.saves).map((k) => ({ game: k.split('/')[0], slot: k.slice(k.indexOf('/') + 1), version: 1, updated: '2026-12-01T00:00:00Z', size: 10 })));
    if ((r = p.match(/^\/api\/devices\/([^/]+)\/saves\/([^/]+)\/([^/]+)$/))) {
      const key = `${r[2]}/${decodeURIComponent(r[3])}`;
      if (m === 'PUT') {
        if (s.puts.length >= s.failAfter) return route.abort();         // the connection drops mid-way
        s.puts.push(key);
        s.saves[key] = { ...JSON.parse(req.postData()), updated: new Date().toISOString() };
        return json({ updated: new Date().toISOString() });
      }
      return s.saves[key] ? json(s.saves[key]) : json({ error: 'not found' }, 404);
    }
    return json({ error: 'no such thing' }, 404);
  };
  return s;
}
const setup = (mock) => { try { localStorage.setItem('fold-arcade.online-url', mock); } catch {} };

(async () => {
  const b = await launch();
  const mock = mockServer();
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true, standalone: true });
    await ctx.route(/\/mock\/api\//, mock.handle);
    await ctx.addInitScript(setup, MOCK);
    await p.goto(BASE + 'settings.html');
    await until(() => p.evaluate(() => /^[0-9a-f-]{36}$/.test(document.getElementById('acct-id').value)), 8000);
    check('world backup is off until turned on', !(await p.isChecked('#acct-wb')));
    await p.click('label:has(#acct-wb)');
    check('…and turns on', await p.isChecked('#acct-wb'));
    // a world of 3 regions, 7 MB of chunks (over the 5 MB single-snapshot limit)
    const r1 = await p.evaluate(async () => {
      const { kitDB } = await import('./kit/db.js');
      let x = 3;
      const chunk = (n) => { const a = new Uint16Array(n); for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; a[i] = x >> 8; } return a; };
      const rows = [];
      for (let i = 0; i < 40; i++) rows.push([`cragmoor:wc:${i % 20},${i < 20 ? 0 : 9}`, { b: chunk(64000), m: new Uint16Array([i]) }]);
      rows.push(['cragmoor:wc:-3,-3', { b: chunk(1000), m: new Uint16Array([99]) }]);
      rows.push(['cragmoor:save:wc', { seed: 9, name: 'Cloud Moor', worldId: 'wc', sv: 1 }]);
      await kitDB.putMany(rows);
      const online = await import('./kit/online.js');
      return online.pushWorldParts('cragmoor', { id: 'wc', prefixes: ['wc:', 'save:wc'] });
    });
    const parts = Object.keys(mock.saves).filter((k) => k.startsWith('cragmoor/wb:wc:'));
    const bytes = Object.values(mock.saves).reduce((n, v) => n + JSON.stringify(v).length, 0);
    check('a 7 MB world goes up in parts by region, then its index', r1.sent >= 5 && !r1.pending && parts.some((k) => /r-1,-1\.0$/.test(k)) && parts.some((k) => /meta\.0$/.test(k)) && !!mock.saves['cragmoor/wb:wc'], `${parts.length} parts, ${(bytes / 1e6).toFixed(1)} MB, ${JSON.stringify(r1)}`);
    check('…each part under 2 MB', Object.entries(mock.saves).every(([, v]) => JSON.stringify(v).length < 2.1e6));

    // one chunk changes: only its part goes up again (and the index)
    mock.puts.length = 0;
    const r2 = await p.evaluate(async () => {
      const { kitDB } = await import('./kit/db.js');
      await kitDB.put('cragmoor:wc:-3,-3', { b: new Uint16Array([5, 5, 5]), m: new Uint16Array([100]) });
      return (await import('./kit/online.js')).pushWorldParts('cragmoor', { id: 'wc', prefixes: ['wc:', 'save:wc'] });
    });
    check('sent again: only the part that changed goes up', r2.sent === 1 && mock.puts.length === 2 && mock.puts.some((k) => /r-1,-1\.0$/.test(k)) && mock.puts.includes('cragmoor/wb:wc'), JSON.stringify(mock.puts));

    // a run cut short (the connection drops after two parts) carries on next time
    mock.puts.length = 0;
    const r3 = await p.evaluate(async () => {
      const { kitDB } = await import('./kit/db.js');
      for (let i = 0; i < 20; i++) await kitDB.put(`cragmoor:wc:${i},9`, { b: new Uint16Array([i, 1]), m: new Uint16Array([1]) });
      for (let i = 0; i < 20; i++) await kitDB.put(`cragmoor:wc:${i},0`, { b: new Uint16Array([i, 2]), m: new Uint16Array([2]) });
      return 1;
    });
    mock.failAfter = 1;
    const cut = await p.evaluate(async () => { try { await (await import('./kit/online.js')).pushWorldParts('cragmoor', { id: 'wc', prefixes: ['wc:', 'save:wc'] }); return 'finished'; } catch (e) { return e.message; } });
    const firstRun = mock.puts.slice();
    mock.failAfter = Infinity;
    const r4 = await p.evaluate(async () => (await import('./kit/online.js')).pushWorldParts('cragmoor', { id: 'wc', prefixes: ['wc:', 'save:wc'] }));
    check('a run cut short carries on where it stopped (what landed isn’t sent again)', cut !== 'finished' && firstRun.length === 1 && r4.sent >= 1 && !mock.puts.slice(1).includes(firstRun[0]), `${cut}; first ${JSON.stringify(firstRun)}, then ${JSON.stringify(mock.puts.slice(1))}`);
    const errs = p.errors.filter((e) => !/ERR_FAILED/.test(e));        // (the connection dropped on purpose)
    check('no errors', !errs.length, errs.join('; '));
    await ctx.close();
  }
  // another phone, with the recovery file: the world comes back whole
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true, standalone: true });
    await ctx.route(/\/mock\/api\//, mock.handle);
    await ctx.addInitScript(setup, MOCK);
    await p.goto(BASE + 'settings.html');
    const got = await p.evaluate(async (id) => {
      const online = await import('./kit/online.js');
      const r = await online.importRecovery(JSON.stringify({ id }));
      const { kitDB } = await import('./kit/db.js');
      const keys = await kitDB.keys('cragmoor:wc:');
      return { saves: r.saves, keys: keys.length, save: (await kitDB.get('cragmoor:save:wc'))?.name, small: [...((await kitDB.get('cragmoor:wc:-3,-3'))?.b || [])], edited: [...((await kitDB.get('cragmoor:wc:7,9'))?.b || [])] };
    }, ME);
    check('a second phone with the recovery file gets the world back whole', got.saves >= 1 && got.keys === 41 && got.save === 'Cloud Moor' && got.small.join() === '5,5,5' && got.edited.join() === '7,1', JSON.stringify(got));
    check('no errors', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }
  await b.close();
  done();
})();
