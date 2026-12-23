// Ask (kit/ask.js, ask-chat.js, ask-ahead.js) in a real browser, in the test game Meet: the "?" button and the pause
// menu open it, the game waits; the guide answers, with its pictures and buttons, by words alone until the small model is
// here; that comes by itself in the background, once, never on a phone plan or while friends play, and then finds
// answers by meaning, also with no connection; a broken one goes and is got again; no question leaves the page.
//
//   node kit/tests/ask.cjs       (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, check, done, gameReady, until } = require('./lib/arcade.cjs');

const LATER = /minilm|ask-chat|ask-meaning|guide\.vec/;
const URL_ = BASE + 'play.html?g=meet';
const text = (p, sel) => p.evaluate((s) => [...document.querySelectorAll(s)].map((e) => e.innerText).join('\n'), sel);
const open = (p) => p.evaluate(() => { const e = document.getElementById('fa-ask'); return !!e && !e.hidden; });
const ask = async (p, q) => { await p.fill('#fa-ask input', q); await p.press('#fa-ask input', 'Enter'); };
const last = (p) => p.evaluate(() => { const e = [...document.querySelectorAll('.fa-ask-it')].pop(); return { text: e.innerText, pics: e.querySelectorAll('img.fa-ask-pic[src^="data:image"]').length, signs: [...e.querySelectorAll('.fa-ask-sign')].map((s) => s.textContent).join(' '), wait: e.classList.contains('fa-ask-wait') }; });
const shown = (p, sel) => p.evaluate((q) => { const m = document.querySelector(q); return !!m && !m.hidden; }, sel);
const start = async (p) => {        // into the race (a second time it is found paused)
  await p.goto(URL_); await gameReady(p);
  await until(async () => (await shown(p, '#fa-frame')) || (await shown(p, '#fa-menu')), 8000);
  await p.click((await shown(p, '#fa-menu')) ? '#fa-menu button:has-text("Resume")' : '#fa-frame button:has-text("Race")');
  await until(() => shown(p, '.fa-ask-open'), 8000);
};

(async () => {
  const b = await launch();
  // ---------------------------------------------------------------- before the model is here (a phone plan): by words
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    const seen = [];
    await ctx.addInitScript(() => Object.defineProperty(navigator, 'connection', { configurable: true, value: { type: 'cellular' } }));
    ctx.on('request', (r) => seen.push(r.url() + (r.postData() || '')));
    await start(p);
    check('nothing of Ask but its button is loaded at the start', !seen.some((u) => LATER.test(u)), seen.filter((u) => LATER.test(u)).join());
    await p.click('.fa-ask-open');
    check('“?” opens it', await until(() => open(p), 5000));
    check('…and the button is away meanwhile', await until(() => p.evaluate(() => document.querySelector('.fa-ask-open').hidden), 3000));
    const y = () => p.evaluate(async () => (await import('/games/meet/game.js'))._debug?.state?.time ?? null);
    const t0 = await y(); await p.waitForTimeout(400);
    check('…the game waits', (await y()) === t0, String(t0));
    await ask(p, 'What do berries do?');
    await until(async () => !(await last(p)).wait, 5000);
    const a = await last(p);
    check('the guide’s topic answers', /Racing/.test(a.text) && /gives a push/.test(a.text) && !/Friends$/.test(a.text), a.text);
    check('…with the game’s own picture beside its thing, and the button drawn', a.pics === 1 && /X/.test(a.signs), JSON.stringify(a));
    check('…found by its words', await p.evaluate(() => document.getElementById('fa-ask').dataset.by) === 'words');
    await ask(p, 'zebra crossing'); await until(async () => !(await last(p)).wait, 5000);
    check('a question it has nothing on shows the topics', /nothing about that/.test((await last(p)).text) && /Friends/.test((await last(p)).text));
    await p.click('.fa-ask-it:last-child button:has-text("Friends")');
    check('…and a topic’s name opens it', /Up to four can meet/.test((await last(p)).text));
    await p.evaluate(async () => { await (await import('/kit/ask-ahead.js')).modelAhead(); });
    check('the model isn’t got on a phone plan', !seen.some((u) => /minilm/.test(u)));
    check('no question left the page', !seen.some((u) => /berries|zebra/i.test(decodeURIComponent(u))));
    await p.click('.fa-ask-close');
    check('✕ goes back to the game', !(await open(p)) && await until(() => p.evaluate(() => document.getElementById('fa-menu').hidden && !document.querySelector('.fa-ask-open').hidden), 3000));
    await p.keyboard.press('Escape'); await p.click('#fa-menu button:has-text("Ask a question")');
    check('the pause menu has it too', await until(() => open(p), 5000));
    await p.keyboard.press('Escape');
    check('…and Back goes back to that menu', !(await open(p)) && await until(() => p.evaluate(() => !document.getElementById('fa-menu').hidden), 3000));
    check('no errors', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }
  // ---------------------------------------------------------------- the model, on a computer
  {
    const { ctx, p } = await page(b, { width: 1280, height: 800 }, { desktop: true, sw: true, askModel: true });
    const got = [];
    ctx.on('request', (r) => { if (/minilm/.test(r.url())) got.push(r.url()); });
    const kept = () => p.evaluate(async () => (await (await (await caches.open('fa-runtime')).match((await import('/kit/ask-ahead.js')).MODEL))?.arrayBuffer())?.byteLength || 0);
    await p.goto(BASE);
    check('the home screen gets the model by itself', await until(async () => (await kept()) > 10e6, 20000), String(await kept()));
    await p.evaluate(async () => { const m = await import('/kit/ask-ahead.js'); await m.modelAhead(); });
    check('…once', got.length === 1, got.join());
    await start(p);
    await p.keyboard.press('Slash');
    check('a computer: the / key opens it, ready to type', await until(() => p.evaluate(() => document.activeElement?.closest?.('#fa-ask') != null), 5000));
    await p.keyboard.type('where is the fruit'); await p.keyboard.press('Enter');
    await until(async () => !(await last(p)).wait, 8000);
    const a = await last(p);
    check('a question that shares no word with the guide finds its answer', /gives a push/.test(a.text) && await p.evaluate(() => document.getElementById('fa-ask').dataset.by) === 'meaning', JSON.stringify(a));
    check('…with the picture, and the key instead of the button', a.pics === 1 && a.signs && !/X/.test(a.signs), JSON.stringify(a));
    await ask(p, 'what is the capital of France'); await until(async () => !(await last(p)).wait, 8000);
    check('one that has nothing to do with the game finds nothing', /nothing about that/.test((await last(p)).text), (await last(p)).text);
    await until(() => p.evaluate(async () => { for (const n of await caches.keys()) if (/meet/.test(n) && await (await caches.open(n)).match(new URL('/games/meet/guide.vec', location.href).href)) return true; return false; }), 20000);
    await ctx.setOffline(true);
    await p.keyboard.press('Escape');
    check('Esc closes it', await until(async () => !(await open(p)), 3000));
    await p.keyboard.press('Slash'); await until(() => open(p), 5000);
    await ask(p, 'how do I get a boost'); await until(async () => !(await last(p)).wait, 8000);
    check('it works with no connection', /gives a push/.test((await last(p)).text) && await p.evaluate(() => document.getElementById('fa-ask').dataset.by) === 'meaning', (await last(p)).text);
    await ctx.setOffline(false);
    const waits = await p.evaluate(async () => { const m = await import('/kit/ask-ahead.js'), c = await caches.open('fa-runtime'); await c.delete(m.MODEL); await m.modelAhead(() => true); return !(await c.match(m.MODEL)); });
    check('while friends play it isn’t got', waits);
    // a broken copy
    await p.evaluate(async () => { const m = await import('/kit/ask-ahead.js'); await (await caches.open('fa-runtime')).put(m.MODEL, new Response('half')); });
    await p.keyboard.press('Escape'); await p.keyboard.press('Slash'); await until(() => open(p), 5000);
    await ask(p, 'berries'); await until(async () => !(await last(p)).wait, 8000);
    check('a broken copy: words answer, and it goes', /gives a push/.test((await last(p)).text) && !(await kept()), (await last(p)).text);
    check('no errors', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }
  await b.close();
  done();
})();
