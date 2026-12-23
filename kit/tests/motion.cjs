// Going from page to page is one movement, everywhere (kit/motion.js): home, a game, Settings and Achievements, by a
// link, a button or a menu, fade and zoom in on the way in and out on the way back; quick; not for a player who asked for
// less motion; and a next page that is slow to come never leaves an empty screen.
//
//   node kit/tests/motion.cjs       (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, check, done, until, gameReady, settled } = require('./lib/arcade.cjs');

// Every whole-page animation, noted across pages: 'out body', 'out main 1>1.05', 'in body', 'in main 0.95>1'
const spy = (ctx) => ctx.addInitScript(() => {
  // (a page slower than 0.4 s shows itself and doesn't appear: right for a player, but here it would be about how busy
  // this machine is. That a page always shows in the end: opening.cjs)
  addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = 'html:not([data-shown]) body { animation: none !important; }'; document.head.append(s); });
  const real = Element.prototype.animate;
  Element.prototype.animate = function (f, o) {
    if (this === document.body || this.matches('main, #fa-game')) {
      const list = JSON.parse(sessionStorage.getItem('t.moves') || '[]'), what = this.id || this.localName;
      list.push(`${o.fill ? 'out' : 'in'} ${what}${what === 'body' ? '' : ` ${f.map((x) => x.scale).join('>')}`}`);
      sessionStorage.setItem('t.moves', JSON.stringify(list));
      sessionStorage.setItem('t.longest', Math.max(+(sessionStorage.getItem('t.longest') || 0), o.duration));
    }
    return real.call(this, f, o);
  };
});
const moves = (p) => p.evaluate(() => { const m = sessionStorage.getItem('t.moves'); sessionStorage.removeItem('t.moves'); return JSON.parse(m || '[]').join(', '); });
const DEEPER = 'out body, out main 1>1.05, in body', BACK = 'in body, in main 1.05>1';

(async () => {
  const b = await launch();
  const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
  await spy(ctx);
  const at = (re) => until(async () => re.test(p.url()), 10000, 30);
  await p.goto(BASE + 'index.html'); await settled(p);
  check('the arcade opens: home appears', (await moves(p)) === BACK);

  await p.locator('#games a[data-id=dots]').click(); await at(/play\.html/); await gameReady(p); await settled(p);
  let m = await moves(p);
  check('a game: home zooms away and the game appears', m === DEEPER, m);
  await p.keyboard.press('Escape'); await p.locator('#fa-menu button', { hasText: 'Home' }).click(); await at(/\/(index\.html)?$/); await settled(p);
  m = await moves(p);
  check('…and Home goes back the other way', m === `out body, out fa-game 1>0.95, ${BACK}`, m);

  for (const [name, sel, url] of [['Settings', 'a[href="settings.html"]', /settings/], ['Achievements', '#awards', /achievements/]]) {
    await p.locator(sel).first().click(); await at(url); await settled(p);
    m = await moves(p);
    check(`${name}: the same`, m === `${DEEPER}, in main 0.95>1`, m);
    await p.locator('a.back').click(); await at(/\/(index\.html)?$/); await settled(p);
    m = await moves(p);
    check('…and back', m === `out body, out main 1>0.95, ${BACK}`, m);
  }
  const longest = await p.evaluate(() => +sessionStorage.getItem('t.longest'));
  check('each is a moment, 0.2 s at most', longest > 50 && longest <= 200, `${longest} ms`);

  // the next page takes 2 s to come (the page notes how visible it is: nobody else can look while it waits)
  await p.route('**/settings.html', async (r) => { await new Promise((x) => setTimeout(x, 2000)); await r.continue(); });
  await p.evaluate(() => { const seen = []; setInterval(() => { seen.push(+getComputedStyle(document.body).opacity); sessionStorage.setItem('t.seen', JSON.stringify(seen)); }, 50); });
  await p.locator('a[href="settings.html"]').first().click({ noWaitAfter: true }); await at(/settings/); await settled(p);
  const seen = await p.evaluate(() => JSON.parse(sessionStorage.getItem('t.seen'))), gone = seen.indexOf(0);
  check('a next page that is slow to come: this one goes, and is there again, not an empty screen', gone > 0 && seen.at(-1) === 1, seen.join(' '));

  const { ctx: c2, p: q } = await page(b, DUO_OPEN, { duo: true });
  await spy(c2); await q.emulateMedia({ reducedMotion: 'reduce' });
  await q.goto(BASE + 'index.html'); await settled(q);
  await q.locator('a[href="settings.html"]').first().click(); await until(async () => /settings/.test(q.url()), 10000); await settled(q);
  m = await moves(q);
  check('a player who asked for less motion gets none', m === '', m);
  check('no errors', !p.errors.length && !q.errors.length, [...p.errors, ...q.errors].join('; '));
  await b.close();
  done();
})();
