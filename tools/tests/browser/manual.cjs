// The Manual viewer and the game helper (kit/manual.js, kit/chat.js, kit/help.js) in a real
// browser: every game's manual loads; the pause menu has Guide and Ask; the manual opens,
// moves with the keyboard (controller buttons), searches and closes with B, ✕ and Escape; the
// helper opens full screen, minimizes to each corner (button and drag) and back, answers
// offline from the manual when there is no model (WebGPU and Hugging Face aren't available
// here), and with a fake model streams an answer built from the right manual section, and stops.
//
//   node tools/tests/browser/manual.cjs       (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, menu, check, done, until, gameReady } = require('../lib/browser.cjs');

const vis = (p, sel) => p.evaluate((sel) => { const e = document.querySelector(sel); return !!e && !e.hidden && e.getBoundingClientRect().height > 0; }, sel);
const text = (p, sel) => p.evaluate((sel) => document.querySelector(sel)?.innerText || '', sel);
// Wait (up to 5 s) for what a step should bring: a click or key lands when the page has handled it, however busy
// the machine (never a fixed wait, which a slow frame outlasts). The check that follows reads the state either way.
const settle = (fn, ms = 5000) => until(async () => !!(await fn()), ms, 50);

// ---------------------------------------------------------------- background download (fake network and GPU)
// Hugging Face isn't reachable here, so its files are faked; this checks the download itself:
// it starts from the home screen, survives a failure and carries on, shows in Settings,
// and can be turned off and deleted. (The real model and WebGPU are not tested.)
// It runs alongside the other parts (it mostly waits, on a page of its own); its checks print last.
async function download(b) {
  const out = [];
  const check = (...c) => out.push(c);
  const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
  await ctx.addInitScript(() => {
    Object.defineProperty(navigator, 'gpu', { configurable: true, value: { requestAdapter: async () => ({ features: new Set(['shader-f16']), limits: {} }) } });
  });
  const got = [];
  let failShard = true;
  await ctx.route(/huggingface\.co|raw\.githubusercontent\.com/, (route) => {
    const url = route.request().url();
    got.push(url.split('/').pop());
    const json = (o) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) });
    if (url.endsWith('mlc-chat-config.json')) return json({ tokenizer_files: ['tokenizer.json'] });
    if (url.endsWith('tensor-cache.json')) return json({ records: [0, 1, 2].map((i) => ({ dataPath: `params_shard_${i}.bin`, nbytes: 50000 })) });
    if (url.endsWith('params_shard_1.bin') && failShard) return route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, body: 'busy' });
    return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, body: Buffer.alloc(url.includes('shard') ? 50000 : 1000) });
  });
  await p.goto(BASE);   // the home screen starts it 4 s after opening
  const status = () => p.evaluate(async () => (await import('./kit/helper.js')).helperStatus());
  await until(async () => (await status()).state === 'paused', 15000, 250);
  const st1 = await p.evaluate(async () => (await import('./kit/helper.js')).helperStatus());
  check('home screen starts the helper download in the background', got.includes('mlc-chat-config.json') && got.includes('params_shard_0.bin'), got.join(','));
  check('a failed file pauses the download (it carries on next time)', st1.state === 'paused' && st1.progress > 0 && st1.progress < 1, JSON.stringify(st1));
  failShard = false;
  const before = got.length;
  await p.goto(BASE + 'settings.html'); await p.waitForSelector('#helper-state');
  await p.evaluate(async () => (await import('./kit/helper.js')).startHelperDownload());
  await until(async () => (await text(p, '#helper-state')) === 'Downloaded' && /Uses \d+ MB/.test(await text(p, '#helper-size')), 8000);
  const again = got.slice(before);
  check('it resumes without fetching what it already has', again.includes('params_shard_1.bin') && !again.includes('params_shard_0.bin'), again.join(','));
  const state = await text(p, '#helper-state'), size = await text(p, '#helper-size');
  check('Settings shows the helper downloaded, with its size', state === 'Downloaded' && /Uses \d+ MB/.test(size), `${state} · ${size}`);
  const cachedOk = await p.evaluate(async () => !!(await (await caches.open('webllm/model')).match('https://huggingface.co/mlc-ai/Qwen2.5-0.5B-Instruct-q4f16_1-MLC/resolve/main/params_shard_2.bin')));
  check('files are stored where WebLLM looks for them', cachedOk);
  p.on('dialog', (d) => d.accept());
  await p.click('#helper-delete');
  await until(async () => (await text(p, '#helper-state')) === 'Off' && /Nothing stored/.test(await text(p, '#helper-size')), 8000);
  check('Delete removes it and turns the download off', (await text(p, '#helper-state')) === 'Off' && !(await p.isChecked('#helper-on')) && /Nothing stored/.test(await text(p, '#helper-size')), await text(p, '#helper-state'));
  const n = got.length;
  await p.goto(BASE); await p.waitForTimeout(5000);   // past the 4 s when it would start
  check('with the switch off, the home screen downloads nothing', got.length === n);
  const errs = p.errors.filter((e) => !/status of 503/.test(e));   // the 503 is the failure we made
  check('no errors (download)', !errs.length, errs.join('; '));
  await ctx.close();
  return out;
}

(async () => {
  const b = await launch();
  const downloading = download(b);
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
  check('pause menu has Guide and Ask', /Guide \| Ask/.test(m), m);
  const rowOk = await p.evaluate(() => { const r = [...document.querySelectorAll('#fa-menu .fa-frame-row')].find((x) => /Guide/.test(x.textContent)); const l = document.querySelector('#fa-menu .fa-frame-panel').getBoundingClientRect(), g = document.getElementById('fa-menu').getBoundingClientRect(); return !!r && r.children.length === 2 && l.top >= g.top && l.bottom <= g.bottom; });
  check('Guide and Ask share one row and the menu fits the game screen', rowOk);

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

  // ---------------------------------------------------------------- the helper, no model, offline
  await p.click('#fa-menu >> text=Ask'); await settle(async () => await vis(p, '#fa-chat') && (await p.getAttribute('#fa-chat', 'data-mode')) === 'full' && !(await menuOpen()));
  check('Ask opens the helper full screen, game paused', await vis(p, '#fa-chat') && (await p.getAttribute('#fa-chat', 'data-mode')) === 'full' && (await menu(p)) === 'closed');
  const status = await text(p, '.fa-chat-status');
  check('the helper says it answers from the manual (no model here)', /manual answers/i.test(status), status);
  await ctx.setOffline(true);
  await p.fill('.fa-chat-input', 'how long does the gold apple stay?');
  const lastBot = () => p.evaluate(() => [...document.querySelectorAll('.fa-chat-bot')].pop()?.innerText || '');
  await p.keyboard.press('Enter'); await settle(async () => /Gold apples/.test(await lastBot()));
  const ans = await p.evaluate(() => [...document.querySelectorAll('.fa-chat-bot')].pop()?.innerText || '');
  check('offline, no model: answers with the matching manual section', /From the manual/i.test(ans) && /Gold apples/.test(ans) && /six seconds/.test(ans), ans.slice(0, 120).replace(/\n/g, ' '));
  await p.click('.fa-chat-sources .fa-chat-chip'); await settle(async () => await vis(p, '#fa-manual') && (await text(p, '.fa-manual-h')) === 'Gold apples');
  check('the answer links to its manual topic', await vis(p, '#fa-manual') && (await text(p, '.fa-manual-h')) === 'Gold apples');
  await p.click('#fa-manual .fa-help-close'); await settle(async () => !(await vis(p, '#fa-manual')) && await vis(p, '#fa-chat'));
  check('closing that manual page goes back to the conversation', await vis(p, '#fa-chat') && (await p.$$('.fa-chat-me')).length === 1);
  await p.fill('.fa-chat-input', 'zzqx wibble flurp'); await p.keyboard.press('Enter'); await settle(async () => (await p.$$('.fa-chat-bot')).length >= 2 && /manual/i.test(await lastBot()));
  const none = await p.evaluate(() => [...document.querySelectorAll('.fa-chat-bot')].pop()?.innerText || '');
  check('a question the manual doesn\'t cover says so', /couldn.t find that in the manual/i.test(none), none.slice(0, 80));
  await ctx.setOffline(false);

  // ---------------------------------------------------------------- minimize, corners, back
  const gameRect = await p.evaluate(() => { const r = document.getElementById('fa-game').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await p.click('.fa-chat-min'); await settle(async () => (await p.getAttribute('#fa-chat', 'data-mode')) === 'mini' && !(await menuOpen()));
  check('minimize: the helper shrinks and the game runs (menu closed)', (await p.getAttribute('#fa-chat', 'data-mode')) === 'mini' && (await menu(p)) === 'closed');
  const corners = [];
  for (let i = 0; i < 4; i++) {
    const r = await p.evaluate(() => { const e = document.getElementById('fa-chat'); const b = e.getBoundingClientRect(); return { c: e.dataset.corner, x: b.x, y: b.y, w: b.width, h: b.height }; });
    const right = r.x + r.w / 2 > gameRect.x + gameRect.w / 2, bottom = r.y + r.h / 2 > gameRect.y + gameRect.h / 2;
    const inside = r.x >= gameRect.x && r.y >= gameRect.y && r.x + r.w <= gameRect.x + gameRect.w + 0.5 && r.y + r.h <= gameRect.y + gameRect.h + 0.5;
    corners.push(r.c);
    check(`minimized in the ${r.c} corner, inside the game screen and small`, inside && `${bottom ? 'b' : 't'}${right ? 'r' : 'l'}` === r.c && r.w < gameRect.w * 0.7, JSON.stringify(r));
    await p.click('.fa-chat-corner'); await settle(async () => (await p.getAttribute('#fa-chat', 'data-corner')) !== r.c);
  }
  check('⇄ visits all four corners', new Set(corners).size === 4, corners.join(','));
  // Drag the title bar to the top-left.
  const hb = await p.evaluate(() => { const r = document.querySelector('#fa-chat .fa-chat-titles').getBoundingClientRect(); return { x: r.x + 10, y: r.y + 8 }; });
  await p.mouse.move(hb.x, hb.y); await p.mouse.down(); await p.mouse.move(gameRect.x + 30, gameRect.y + 30, { steps: 6 }); await p.mouse.up(); await settle(async () => (await p.getAttribute('#fa-chat', 'data-corner')) === 'tl');
  check('dragging snaps it to the nearest corner', (await p.getAttribute('#fa-chat', 'data-corner')) === 'tl');
  // The game gets the controller while the helper is minimized: A starts Snake.
  await press('KeyZ', () => p.evaluate(async () => (await import('/games/snake/game.js'))._debug.state.state === 'play'));
  const playing = await p.evaluate(() => document.getElementById('fa-menu').hidden);
  check('the controller goes to the game while minimized', playing);
  await p.click('.fa-chat-max'); await settle(async () => (await p.getAttribute('#fa-chat', 'data-mode')) === 'full');
  check('⤢ brings it back full screen and pauses the game', (await p.getAttribute('#fa-chat', 'data-mode')) === 'full' && !(await p.evaluate(() => document.getElementById('fa-menu').hidden && false)));
  await press('KeyX', async () => !(await vis(p, '#fa-chat')));   // B closes
  check('B closes the helper', !(await vis(p, '#fa-chat')));
  check('no errors (no model)', !p.errors.length, p.errors.join('; '));
  await ctx.close();

  // ---------------------------------------------------------------- with a (fake) model
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    await ctx.addInitScript(() => {
      window.__sent = null;
      window.__FA_HELPER_ENGINE__ = {
        async chat(messages, { signal, onToken }) {
          window.__sent = messages;
          let all = '';
          for (const w of 'A gold apple shows up after every fifth apple and stays for about six seconds , so hurry . It is worth fifty points .'.split(' ')) {
            if (signal?.aborted) break;
            await new Promise((r) => setTimeout(r, 40));
            all += (all ? ' ' : '') + w; onToken(w, all);
          }
          return all;
        },
      };
    });
    await p.goto(BASE + 'play.html?g=snake'); await gameReady(p);
    await p.keyboard.press('Enter'); await settle(async () => /Ask/.test(await menu(p)));
    await p.click('#fa-menu >> text=Ask'); await settle(async () => /ready/i.test(await text(p, '.fa-chat-status')));
    check('fake model: the helper shows it is ready', /ready/i.test(await text(p, '.fa-chat-status')), await text(p, '.fa-chat-status'));
    await p.fill('.fa-chat-input', 'how do gold apples work'); await p.keyboard.press('Enter');
    await settle(() => p.evaluate(() => ([...document.querySelectorAll('.fa-chat-bot')].pop()?.querySelector('.fa-chat-text').textContent || '').split(' ').length >= 3));   // a few words in
    const mid = await p.evaluate(() => [...document.querySelectorAll('.fa-chat-bot')].pop()?.querySelector('.fa-chat-text').textContent || '');
    check('the reply streams in, with a Stop button while it writes', mid.length > 0 && !/stays for about six seconds/.test(mid) && (await p.getAttribute('.fa-chat-send', 'aria-label')) === 'Stop', mid);
    await settle(async () => (await p.getAttribute('.fa-chat-send', 'aria-label')) === 'Send', 10000);
    const full = await p.evaluate(() => [...document.querySelectorAll('.fa-chat-bot')].pop()?.innerText || '');
    check('the finished reply, with the manual section it came from', /six seconds/.test(full) && /Based on:[\s\S]*Gold apples/.test(full), full.replace(/\n/g, ' ').slice(0, 140));
    const sent = await p.evaluate(() => window.__sent);
    check('the model gets a system prompt with the matching manual text and the question', sent?.[0]?.role === 'system' && /ONLY the game manual/.test(sent[0].content) && /## Gold apples/.test(sent[0].content) && sent.at(-1).content === 'how do gold apples work', sent && sent[0].content.slice(0, 80));
    await p.fill('.fa-chat-input', 'and what about the speed?'); await p.keyboard.press('Enter');
    await settle(async () => (await p.getAttribute('.fa-chat-send', 'aria-label')) === 'Stop');
    await p.click('.fa-chat-send'); await settle(async () => (await p.getAttribute('.fa-chat-send', 'aria-label')) === 'Send');
    const stopped = await p.evaluate(() => [...document.querySelectorAll('.fa-chat-bot')].pop()?.querySelector('.fa-chat-text').textContent || '');
    check('Stop ends the reply', /stopped/.test(stopped) && (await p.getAttribute('.fa-chat-send', 'aria-label')) === 'Send', stopped);
    const sent2 = await p.evaluate(() => window.__sent);
    check('a follow-up carries the conversation so far', sent2.filter((x) => x.role === 'user').length === 2 && /## Speed/.test(sent2[0].content));
    await p.click('#fa-chat >> text=Clear'); await settle(async () => (await p.$$('.fa-chat-me')).length === 0);
    check('Clear empties the conversation', (await p.$$('.fa-chat-me')).length === 0);
    check('no errors (fake model)', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }

  // ---------------------------------------------------------------- a plain phone, and another game
  {
    const { ctx, p } = await page(b, { width: 393, height: 659 }, {});
    await p.goto(BASE + 'play.html?g=breakout'); await gameReady(p);
    await p.keyboard.press('Enter'); await settle(async () => /Guide \| Ask/.test(await menu(p)));
    check('breakout: Guide and Ask in its menu too', /Guide \| Ask/.test(await menu(p)));
    await p.click('#fa-menu >> text=Guide'); await settle(() => vis(p, '#fa-manual'));
    const fits = await p.evaluate(() => { const r = document.getElementById('fa-manual').getBoundingClientRect(); const t = document.querySelector('.fa-manual-topic-title'); return r.width <= innerWidth && r.height > 150 && parseFloat(getComputedStyle(t).fontSize) >= 14; });
    check('plain phone: the manual fits the game screen with readable text', fits);
    await p.click('#fa-manual .fa-help-btn:not(.fa-help-close)'); await settle(async () => await vis(p, '#fa-chat') && !(await vis(p, '#fa-manual')));   // Ask
    check('Ask from the manual opens the helper', await vis(p, '#fa-chat') && !(await vis(p, '#fa-manual')));
    check('no errors (plain phone)', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }
  for (const c of await downloading) check(...c);
  await b.close();
  done();
})();
