// The launch-time update check (kit/updates.js), against a fake deploy: build.json is
// served by the test, so it can pretend a newer version went live, or that the CDN still
// serves old files, or that the network is down.
//
//   node tools/tests/browser/updates.cjs     (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, check, done } = require('../lib/browser.cjs');

(async () => {
  const b = await launch();

  // served.plain: what the page loads as build.json. served.check: what the update check sees.
  async function scenario(name, served, during) {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    let loads = 0;
    await ctx.route('**/build.json*', (r) => {
      const check = new URL(r.request().url()).searchParams.has('check');
      if (check && served.offline) return r.abort('internetdisconnected');
      const sha = check ? served.check : served.plain;
      return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ sha, date: '2026-12-17T20:00Z' }) });
    });
    p.on('load', () => loads++);
    await p.goto(BASE); await p.waitForTimeout(800);
    if (during) await during(p, served);
    await p.waitForTimeout(1500);
    const log = await p.evaluate(() => JSON.parse(localStorage.getItem('fold-arcade.updates') || '[]'));
    const cards = await p.evaluate(() => document.querySelectorAll('#games a').length);
    await ctx.close();
    return { loads, log, cards, errors: p.errors };
  }
  const manualCheck = (p) => p.evaluate(async () => {
    localStorage.removeItem('fold-arcade.updates');
    return (await import('/kit/updates.js')).checkForUpdates({ reason: 'manual' });
  }).catch(() => {});   // the page may reload under us

  let r = await scenario('same', { plain: 'aaa1111', check: 'aaa1111' });
  check('same version: no reload', r.loads === 1 && r.log[0]?.result === 'up to date', `${r.loads} loads, last: ${r.log[0]?.result}`);

  r = await scenario('newer', { plain: 'aaa1111', check: 'aaa1111' }, async (p, s) => {
    s.check = 'bbb2222'; await manualCheck(p); s.plain = 'bbb2222';
  });
  check('newer version: reloads once, then up to date', r.loads === 2 && r.log[0]?.result === 'up to date' && r.log.some((e) => e.result === 'updating'),
    `${r.loads} loads, log: ${r.log.map((e) => e.result).join(', ')}`);

  r = await scenario('stuck', { plain: 'aaa1111', check: 'aaa1111' }, async (p, s) => {
    s.check = 'ccc3333'; await manualCheck(p); await p.waitForTimeout(2500);
  });
  check('old files still served: one reload, then an error, no loop', r.loads === 2 && r.log[0]?.result === 'error',
    `${r.loads} loads, log: ${r.log.map((e) => e.result).join(', ')}`);

  r = await scenario('offline', { plain: 'aaa1111', check: 'aaa1111', offline: true });
  check('check unreachable: app works normally', r.loads === 1 && r.cards >= 5 && ['offline', 'error'].includes(r.log[0]?.result),
    `${r.loads} loads, ${r.cards} games listed, last: ${r.log[0]?.result}`);
  // Chromium logs the deliberately failed request as a console error: that one is expected.
  const real = r.errors.filter((e) => !/ERR_INTERNET_DISCONNECTED/.test(e));
  check('no page errors when offline', !real.length, real.join('; '));

  // Settings → Updates: the Check button and the log.
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    await ctx.route('**/build.json*', (r) => r.fulfill({ contentType: 'application/json', body: '{"sha":"aaa1111","date":"2026-12-17T20:00Z"}' }));
    await p.goto(BASE + 'settings.html'); await p.waitForTimeout(800);
    await p.click('#upd-check'); await p.waitForTimeout(800);
    await p.click('#upd-show'); await p.waitForTimeout(300);
    const text = await p.evaluate(() => document.querySelector('section:has(#upd-check)').innerText);
    check('Settings → Updates checks and shows the log', /up to date/i.test(text) && /aaa1111/.test(text), text.replace(/\n+/g, ' | ').slice(0, 120));
    const rep = await p.evaluate(async () => (await import('/kit/diagnostics.js')).fullReport());
    check('diagnostics report includes recent update checks', Array.isArray(rep.updates) && rep.updates.length > 0, `${rep.updates?.length} entries`);
    check('no errors on Settings', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }
  await b.close();
  done();
})();
