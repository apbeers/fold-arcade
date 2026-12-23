// Settings → Archived saves (kit/archive.js) in a real browser, with the real platform server: Clear asks, says where
// things go and leaves a shared world alone; what was cleared or deleted is listed with its game, name and when;
// Restore brings it back; Erase all archives everything and keeps the sign-in. Then the look of it on four screens
// (nothing wider than the screen, every button on it): out/archived-<screen>.png.
//
//   node tools/tests/browser/archived-saves.cjs       (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, until, openFolds } = require('../lib/browser.cjs');
const SCREENS = [['duo-open', DUO_OPEN], ['duo-closed', { width: 466, height: 596 }], ['phone', { width: 390, height: 844 }], ['computer', { width: 1280, height: 800 }]];

(async () => {
  const { startServer } = await import('../lib/platform-server.mjs');
  let srv;
  try { srv = await startServer({ env: { RATE_CODES: '500' } }); } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); return; }
  const b = await launch();
  try {
    const { p } = await page(b, DUO_OPEN, { duo: true });
    const said = [];
    p.on('dialog', async (d) => { said.push(d.message()); await d.accept(); });
    await p.goto(`${BASE}settings.html?server=${encodeURIComponent(srv.url)}`);
    await until(() => p.evaluate(async () => !!(await import('/kit/vault-cloud.js')).cloud.player()), 15000);
    const uuid = await p.evaluate(async () => {
      const { vault } = await import('/kit/vault.js'), { cloud } = await import('/kit/vault-cloud.js'), { makeWorlds, makeScores } = await import('/kit/storage.js');
      const w = makeWorlds('cragmoor'), ids = [];
      for (const name of ['Amber Fen', 'Misty Heath']) { const id = w.newId(); ids.push(id); await w.store(id).set('meta', { name, day: 3 }); await w.name(id, name); }
      vault.set('snake', 'stats', 'save', { at: 1, v: 1 }); await vault.write('snake', 'save', 'slot', { v: 1, at: 1, data: { len: 9 } });
      makeScores('snake').submit(420);
      await vault.idle(); await cloud.syncNow();
      return (await cloud.worldInfo('cragmoor', ids[1])).uuid;
    });
    // Bob joins Misty Heath
    const api = async (token, m, u, body) => (await fetch(srv.url + u, { method: m, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) })).json();
    const code = await p.evaluate(async (u) => (await (await import('/kit/vault-cloud.js')).cloud.invite(u)).code, uuid);
    const bob = await api(null, 'POST', '/api/players', { name: 'Bob', label: 'Phone' });
    const joined = await api(bob.token, 'POST', '/api/join', { code });
    check('Bob is in the shared world', joined.world?.id === uuid || !!joined.world, JSON.stringify(joined).slice(0, 120));

    await p.reload(); await openFolds(p);
    const rows = () => p.evaluate(() => [...document.querySelectorAll('#archive .row')].map((r) => r.innerText.replace(/\s+/g, ' ')));
    const clear = async (title) => { await until(() => p.evaluate((t) => { const r = [...document.querySelectorAll('#games .row')].find((x) => x.innerText.includes(t)); const btn = r?.querySelector('button.danger, button'); return btn && !btn.disabled ? (btn.click(), 1) : null; }, title), 8000); };
    check('nothing archived yet, and it says so', (await rows()).join() === 'Nothing archived', (await rows()).join());
    await clear('Snake');
    await until(async () => (await rows()).some((r) => /^Snake/.test(r)), 8000);
    check('Clear asks and says it can be restored; then it’s in the list, with what it holds and when', /Archived saves/.test(said[0]) && /^Snake Game in progress, best 420 · .*20\d\d.* Restore$/.test((await rows())[0]), `${said[0]} / ${(await rows())[0]}`);
    await clear('Cragmoor');
    await until(async () => (await rows()).some((r) => /Amber Fen/.test(r)), 12000);
    check('Clear Cragmoor: the shared world stays, and it says why', /Not cleared: Misty Heath, because you share it/.test(said.join('\n')) && !(await rows()).some((r) => /Misty/.test(r)), said.slice(1).join(' / '));
    const press = (label) => p.evaluate((l) => { const r = [...document.querySelectorAll('#archive .row')].find((x) => x.innerText.includes(l)); r?.querySelector('button')?.click(); return !!r; }, label);
    await press('Snake'); await until(async () => !(await rows()).some((r) => /^Snake/.test(r)), 8000);
    await press('Amber Fen'); await until(async () => !(await rows()).some((r) => /Amber/.test(r)), 8000);
    const back = await p.evaluate(async () => { const { vault } = await import('/kit/vault.js'), s = await import('/kit/storage.js'); return [(await vault.read('snake', 'save', 'slot'))?.data.len, s.bestScore('snake'), (await s.makeWorlds('cragmoor').ids()).length].join(); });
    check('Restore: the game, its best score and the world are back', back === '9,420,2', back);

    const me = await p.evaluate(async () => (await import('/kit/vault-cloud.js')).cloud.player().id);
    await p.click('#erase-all'); await until(() => p.evaluate(() => (document.getElementById('erase-all').disabled ? null : 1)), 12000);
    await until(async () => (await rows()).length >= 3, 8000);
    const after = await p.evaluate(async () => [(await import('/kit/vault-cloud.js')).cloud.player()?.id, (await (await import('/kit/storage.js')).makeWorlds('cragmoor').ids()).length]);
    check('Erase all: everything archived but the shared world, still signed in', after[0] === me && after[1] === 1 && (await rows()).some((r) => /^Snake/.test(r)) && (await rows()).some((r) => /Amber Fen/.test(r)), JSON.stringify([after, await rows()]));

    for (const [name, vp] of SCREENS) {
      await p.setViewportSize(vp); await p.waitForTimeout(500);
      await p.evaluate(() => document.querySelector('[data-fold="archive"]').scrollIntoView());
      const out = await p.evaluate(() => [...document.querySelectorAll('[data-fold="archive"] *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1 || e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow === 'hidden'); }).map((e) => e.innerText.slice(0, 40)));
      check(`${name}: nothing runs off the screen`, !out.length, out.join(' | '));
      await p.screenshot({ path: path.join(OUT, `archived-${name}.png`) });
    }
    check('no errors on the page', !p.errors.length, p.errors.join(' | '));
  } catch (e) { check('no surprises', false, e.stack); } finally { await b.close(); await srv.stop(); }
  done();
})();
