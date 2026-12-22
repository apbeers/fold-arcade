// The Guide (kit/manual.js, kit/help.js) in a real browser: every game's manual loads; the pause menu has Guide;
// it opens, moves with the keyboard (controller buttons), searches (words, whole questions, the arcade's own
// pages, offline) and closes with B, ✕ and Escape, or straight back to the game when a game opened it.
//
//   node tools/tests/browser/manual.cjs       (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, menu, check, done, until, gameReady } = require('../lib/browser.cjs');

const vis = (p, sel) => p.evaluate((sel) => { const e = document.querySelector(sel); return !!e && !e.hidden && e.getBoundingClientRect().height > 0; }, sel);
const text = (p, sel) => p.evaluate((sel) => document.querySelector(sel)?.innerText || '', sel);
// Wait (up to 5 s) for what a step should bring: a click or key lands when the page has handled it, however busy
// the machine (never a fixed wait, which a slow frame outlasts). The check that follows reads the state either way.
const settle = (fn, ms = 5000) => until(async () => !!(await fn()), ms, 50);

(async () => {
  const b = await launch();
  const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
  // a key, then (when given) what it should bring about
  const press = async (key, then) => { await p.keyboard.press(key); if (then) await settle(then); else await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); };
  const menuOpen = async () => /Resume/.test(await menu(p));
  const pauseMenu = async () => { await press('Enter', menuOpen); return menu(p); };
  const selTopic = () => p.evaluate(() => document.querySelector('.fa-manual-topic.sel .fa-manual-topic-title')?.textContent);

  // ---------------------------------------------------------------- every manual
  await p.goto(BASE + 'play.html?g=snake'); await gameReady(p);
  const manuals = await p.evaluate(async () => {
    const { GAMES } = await import('./games/games.js');
    const { loadManual } = await import('./kit/manual-data.js');
    const out = {};
    for (const g of GAMES) { const m = await loadManual(g.id); out[g.id] = m ? m.length : 0; }
    return out;
  });
  for (const [id, n] of Object.entries(manuals)) check(`${id}: manual loads with sections`, n >= 3, `${n} sections`);

  // ---------------------------------------------------------------- the menu
  let m = await pauseMenu();
  check('pause menu has Guide, and no Ask', /Guide/.test(m) && !/Ask/.test(m), m);
  // To Manual with the d-pad: down to the row, A.
  const items = await p.evaluate(() => [...document.querySelectorAll('#fa-menu button')].map((x) => x.textContent));
  for (let i = 0; i < items.indexOf('Guide') - 1; i++) await press('ArrowDown');   // (rows: the ✕ is first among the buttons)
  await press('KeyZ', () => vis(p, '#fa-manual'));
  check('A on Guide opens the manual over the game', await vis(p, '#fa-manual') && (await menu(p)) === 'closed');
  const topics = await p.$$eval('.fa-manual-topic', (x) => x.map((n) => n.querySelector('.fa-manual-topic-title').textContent));
  check('the manual lists its topics', topics.length >= 5 && topics[0] === 'The goal', topics.join(' | '));
  const pausedT = await p.evaluate(() => performance.now());
  await press('ArrowDown', async () => (await selTopic()) === topics[1]); await press('ArrowDown', async () => (await selTopic()) === topics[2]);
  check('down moves the highlight', await p.evaluate(() => document.querySelector('.fa-manual-topic.sel .fa-manual-topic-title')?.textContent) === topics[2]);
  await press('KeyZ', async () => (await text(p, '.fa-manual-h')) === topics[2]);
  check('A opens the topic', (await text(p, '.fa-manual-h')) === topics[2] && await vis(p, '.fa-manual-page'));
  await press('ArrowRight', async () => (await text(p, '.fa-manual-h')) === topics[3]);
  check('right turns to the next topic', (await text(p, '.fa-manual-h')) === topics[3]);
  const scroll = await p.evaluate(() => { const e = document.querySelector('.fa-manual-page'); return e.scrollHeight >= e.clientHeight && getComputedStyle(e).overflowY; });
  check('pages scroll', scroll === 'auto', String(scroll));
  await press('KeyX', () => vis(p, '.fa-manual-list'));   // B
  check('B goes back to the topic list', await vis(p, '.fa-manual-list') && !(await vis(p, '.fa-manual-page')));
  await press('KeyX', async () => !(await vis(p, '#fa-manual')));   // B again
  m = await menu(p);
  check('B on the list closes the manual, back to the pause menu', !(await vis(p, '#fa-manual')) && /Resume/.test(m), m.slice(0, 60));
  check('the game stayed paused', await p.evaluate(() => document.getElementById('fa-menu').hidden === false) && pausedT > 0);

  // ✕ and Escape; search.
  await p.click('#fa-menu >> text=Guide'); await settle(() => vis(p, '#fa-manual'));
  await p.fill('.fa-help-search', 'gold'); await settle(() => p.$$eval('.fa-manual-topic-title', (x) => x[0]?.textContent === 'Gold apples'));
  const found = await p.$$eval('.fa-manual-topic-title', (x) => x.map((n) => n.textContent));
  check('search finds a known term', found[0] === 'Gold apples', found.join(' | '));
  await p.keyboard.press('Enter'); await settle(async () => (await text(p, '.fa-manual-h')) === 'Gold apples');
  check('Enter in the search box opens the first match', (await text(p, '.fa-manual-h')) === 'Gold apples');
  await p.click('#fa-manual .fa-help-close'); await settle(async () => !(await vis(p, '#fa-manual')) && await menuOpen());
  check('✕ closes the manual', !(await vis(p, '#fa-manual')) && /Resume/.test(await menu(p)));
  await p.click('#fa-menu >> text=Guide'); await settle(() => vis(p, '#fa-manual'));
  await press('Escape', async () => !(await vis(p, '#fa-manual')) && await menuOpen());
  check('Escape closes the manual too', !(await vis(p, '#fa-manual')) && /Resume/.test(await menu(p)));

  // ---------------------------------------------------------------- the one place for help
  await ctx.setOffline(true);
  await p.click('#fa-menu >> text=Guide'); await settle(() => vis(p, '#fa-manual'));
  const rows = () => p.$$eval('.fa-manual-topic', (x) => x.map((n) => [n.querySelector('.fa-manual-topic-title').textContent, n.querySelector('.fa-manual-topic-snip').textContent]));
  const ask = async (q, want) => { await p.fill('.fa-help-search', q); await settle(async () => (await rows())[0]?.[0] === want); const r = await rows(); check(`offline: "${q}" finds “${want}”`, r[0]?.[0] === want, r.slice(0, 3).map((x) => x[0]).join(' | ')); return r; };
  const r1 = await ask('how do I play with a friend', 'Friends');
  check('…a page about the arcade says so on its line, and pages that don’t fit are left out', /^Fold Arcade · /.test(r1[0][1]) && r1.length < topics.length, `${r1.length} of ${topics.length}: ${r1[0][1].slice(0, 60)}`);
  await ask('is my game saved', 'Saving your game');
  await ask('change the sound', 'Pausing and saving');
  await p.fill('.fa-help-search', 'zzqx wibble'); await settle(async () => (await rows()).length === 0);
  check('words that are nowhere say so', /Nothing in the Guide/.test(await text(p, '.fa-help-empty')), await text(p, '.fa-help-empty'));
  await p.fill('.fa-help-search', ''); await settle(async () => (await rows()).length === topics.length);
  check('an empty box lists everything again', (await rows()).length === topics.length);
  await p.click('#fa-manual .fa-help-close'); await settle(menuOpen);
  await ctx.setOffline(false);
  check('no errors', !p.errors.length, p.errors.join('; '));
  await ctx.close();

  // ---------------------------------------------------------------- a plain phone, and another game
  {
    const { ctx, p } = await page(b, { width: 393, height: 659 }, {});
    await p.goto(BASE + 'play.html?g=breakout'); await gameReady(p);
    await p.keyboard.press('Enter'); await settle(async () => /Guide/.test(await menu(p)));
    check('breakout: Guide in its menu too', /Guide/.test(await menu(p)));
    await p.click('#fa-menu >> text=Guide'); await settle(() => vis(p, '#fa-manual'));
    const fits = await p.evaluate(() => { const r = document.getElementById('fa-manual').getBoundingClientRect(); const t = document.querySelector('.fa-manual-topic-title'); return r.width <= innerWidth && r.height > 150 && parseFloat(getComputedStyle(t).fontSize) >= 14; });
    check('plain phone: the manual fits the game screen with readable text', fits);
    check('no errors (plain phone)', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }
  await b.close();
  done();
})();
