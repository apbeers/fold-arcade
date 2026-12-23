// Ask (kit/ask.js, ask-chat.js, ask-model.js) in a real browser, in the test game Meet: the "?" button and the pause
// menu open it, the game waits; without the model the guide answers, with its pictures and buttons; nothing of the model
// is loaded where it can't run; where it can, it comes in the background from the home screen on, waits while friends
// play, and shows how far it is; it stops and stays stopped, carries on at a tap and can be removed; the
// answer of a stand-in engine shows as it is written; its memory goes when Ask closes; no question leaves the page.
// (The real model and WebGPU can't run here: the download is of made-up files, the engine a stand-in.)
//
//   node kit/tests/ask.cjs       (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, check, done, gameReady, until } = require('./lib/arcade.cjs');

const HELPER = /huggingface\.co|raw\.githubusercontent\.com|web-llm|ask-model|ask-chat|ask-worker/;
const URL_ = BASE + 'play.html?g=meet';
const gpu = () => Object.defineProperty(navigator, 'gpu', { configurable: true, value: { requestAdapter: async () => ({ features: new Set(['shader-f16']), limits: {} }) } });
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
  // ---------------------------------------------------------------- a phone that can't run the model: the guide answers
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    const seen = [];
    ctx.on('request', (r) => seen.push(r.url() + (r.postData() || '')));
    await start(p);
    check('nothing of Ask but its button is loaded at the start', !seen.some((u) => HELPER.test(u)), seen.filter((u) => HELPER.test(u)).join());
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
    check('…and offers no download this phone can’t use', (await text(p, '.fa-ask-helper')) === '', await text(p, '.fa-ask-helper'));
    await ask(p, 'zebra crossing'); await until(async () => !(await last(p)).wait, 5000);
    check('a question it has nothing on shows the topics', /nothing about that/.test((await last(p)).text) && /Friends/.test((await last(p)).text));
    await p.click('.fa-ask-it:last-child button:has-text("Friends")');
    check('…and a topic’s name opens it', /Up to four can meet/.test((await last(p)).text));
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
  // ---------------------------------------------------------------- the download (made-up files)
  {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    await ctx.addInitScript(gpu);
    const got = [];
    let slow = true, broken = false;
    await ctx.route(/huggingface\.co|raw\.githubusercontent\.com/, async (route) => {
      const url = route.request().url(), cors = { 'access-control-allow-origin': '*' };
      got.push(url.split('/').pop());
      if (/shard_1/.test(url)) { if (broken) return route.fulfill({ status: 503, headers: cors, body: 'busy' }); if (slow) await new Promise((r) => setTimeout(r, 4000)); }
      const json = (o) => route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(o) });
      if (url.endsWith('mlc-chat-config.json')) return json({});
      if (url.endsWith('tensor-cache.json')) return json({ records: [0, 1, 2].map((i) => ({ dataPath: `params_shard_${i}.bin`, nbytes: 50000 })) });
      return route.fulfill({ status: 200, headers: cors, body: Buffer.alloc(/shard/.test(url) ? 50000 : 1000) }).catch(() => {});
    });
    const bar = () => text(p, '.fa-ask-helper'), state = () => p.evaluate(() => document.getElementById('fa-ask').dataset.helper);
    const row = () => text(p, '#helper');
    // a connection that says it's a phone plan's, or saving data: not by itself
    await ctx.addInitScript(() => { if (localStorage.getItem('test:plan')) Object.defineProperty(navigator, 'connection', { configurable: true, value: { type: 'cellular' } }); });
    await p.goto(BASE); await p.evaluate(() => localStorage.setItem('test:plan', '1'));
    got.length = 0;
    await start(p);
    await p.click('.fa-ask-open');
    check('on a phone plan it is only offered, with its size', await until(async () => /291 MB/.test(await bar()) && /Get it/.test(await bar()), 5000), await bar());
    await ask(p, 'berries'); await until(async () => !(await last(p)).wait, 5000);
    check('…and the guide answers until then', !got.length && /Racing/.test((await last(p)).text), got.join());
    await p.click('.fa-ask-helper button:has-text("Not now")');
    check('“Not now” leaves a small button', /Get the helper/.test(await bar()) && !/Wi-Fi/.test(await bar()));
    // otherwise the home screen gets it, with nobody asking
    await p.evaluate(() => localStorage.removeItem('test:plan'));
    await p.goto(BASE);
    check('the home screen gets it in the background', await until(async () => got.includes('params_shard_1.bin'), 15000), got.join());
    await p.goto(BASE + 'settings.html');
    check('Settings carries on with it, and says how far it is', await until(async () => /Downloading: \d+ MB of \d+ MB/.test(await p.evaluate(() => document.getElementById('helper').textContent)), 10000), await row());
    await start(p);
    await p.click('.fa-ask-open');
    check('a game carries on with it: Ask shows how far it is, and a Stop', await until(async () => /Getting the helper: \d+ of \d+ MB/.test(await bar()) && /Stop/.test(await bar()), 8000), await bar());
    check('…what it has isn’t fetched again', got.filter((f) => f === 'params_shard_0.bin').length === 1, got.join());
    await p.click('.fa-ask-helper button:has-text("Stop")');
    check('Stop stops it', await until(async () => (await state()) === 'part', 5000) && !got.includes('params_shard_2.bin'), await state());
    const n0 = got.length;
    await p.goto(BASE); await p.evaluate(async () => { await (await import('/kit/updates.js')).checkForUpdates(); await (await import('/kit/ask-ahead.js')).helperAhead(); });
    check('…and it stays stopped', got.length === n0, got.slice(n0).join());
    slow = false; broken = true;
    await start(p); await p.click('.fa-ask-open'); await until(async () => /Carry on/.test(await bar()), 5000);
    await p.click('.fa-ask-helper button:has-text("Carry on")');
    check('a file that fails says so', await until(async () => /stopped/.test(await bar()), 5000), await bar());
    broken = false;
    // friends playing: it waits, and goes on after
    await start(p);
    const waits = await p.evaluate(async () => { const m = await import('/kit/ask-model.js'); let busy = true; m.ahead(() => busy); await new Promise((r) => setTimeout(r, 1500)); const was = m.status().state; busy = false; return was; });
    check('while friends play it waits', waits === 'getting', waits);
    await p.click('.fa-ask-open');
    check('…and then goes on to the end', await until(async () => (await state()) === 'ready', 10000), await state());
    const kept = await p.evaluate(async () => { const has = async (c, u) => !!(await (await caches.open(c)).match(u)); const at = 'https://huggingface.co/mlc-ai/Qwen2.5-0.5B-Instruct-q4f16_1-MLC/resolve/main/';
      return [await has('webllm/model', `${at}params_shard_2.bin`), await has('webllm/config', `${at}mlc-chat-config.json`), await has('fa-runtime', new URL('kit/vendor/web-llm/index.js', location.href).href), await has('fa-runtime', new URL('kit/ask-worker.js', location.href).href)]; });
    check('its files are where the engine looks, and the engine is kept for offline', kept.every(Boolean), kept.join());
    // starting it closed the game last time: not tried again by itself
    await p.evaluate(async () => { (await import('./kit/vault.js')).vault.set('platform', 'device', 'ask.starting', 1); });
    await p.click('.fa-ask-close'); await p.click('.fa-ask-open');
    check('a helper that closed the game last time isn’t started by itself', await until(async () => /too much for this phone/.test(await bar()), 5000), await bar());
    await ask(p, 'berries'); await until(async () => !(await last(p)).wait, 5000);
    check('…the guide answers', /Racing/.test((await last(p)).text));
    await p.click('.fa-ask-helper button:has-text("Remove")');
    check('Remove gives the space back', await until(async () => (await state()) === 'none', 5000) && await p.evaluate(async () => !(await (await caches.open('webllm/model')).keys()).length && !(await (await caches.open('fa-runtime')).keys()).some((r) => /web-llm/.test(r.url))));
    check('no errors', !p.errors.filter((e) => !/503/.test(e)).length, p.errors.join('; '));
    await ctx.close();
  }
  // ---------------------------------------------------------------- the helper's own words (a stand-in engine), on a computer
  {
    const { ctx, p } = await page(b, { width: 1280, height: 800 }, { desktop: true });
    await ctx.addInitScript(() => {
      window.told = [];
      window.__FA_ASK_ENGINE__ = { async chat(messages, { signal, onText }) {
        window.told.push(messages); window.halted = false;
        signal.addEventListener('abort', () => { window.halted = true; });
        if (/break/.test(messages.at(-1).content)) throw new Error('out of memory');
        let t = '';
        for (const w of (/how/.test(messages.at(-1).content) ? '**Red Berry** gives a push. Press X to use it.' : 'Take two berries to the moon.').split(/(?= )/)) { t += w; onText?.(t); await new Promise((r) => setTimeout(r, /slowly/.test(messages.at(-1).content) ? 400 : 20)); if (signal.aborted) break; }
        return t;
      } };
    });
    await start(p);
    await p.keyboard.press('Slash');
    check('a computer: the / key opens it, ready to type', await until(() => p.evaluate(() => document.activeElement?.closest?.('#fa-ask') != null), 5000));
    await p.keyboard.type('how do I use a berry?'); await p.keyboard.press('Enter');
    check('the guide answers, and the helper’s sentence goes above it', await until(async () => /^Red Berry gives a push\. Press .*\n+Racing[^]*Berries grow back/.test((await last(p)).text.replace(/ +/g, ' ')), 5000), JSON.stringify(await last(p)));
    const a = await last(p);
    check('…its **bold** shown bold, with the pictures put in, and the key instead of the button', !/\*/.test(a.text) && await p.evaluate(() => /Red Berry/.test(document.querySelector('.fa-ask-gist strong')?.innerText)) && a.pics === 2 && a.signs && !/X/.test(a.signs), JSON.stringify(a));
    const told = await p.evaluate(() => window.told[0]);
    check('…told the guide’s part that fits, beside the question', told[0].role === 'system' && /Red Berry gives a push/.test(told[1].content) && /how do I use a berry\?/.test(told[1].content));
    await ask(p, 'moon berries'); await until(() => p.evaluate(() => window.told.length === 2), 5000); await p.waitForTimeout(400);
    check('what it made up is never shown', /gives a push/.test((await last(p)).text) && !/moon/.test((await last(p)).text), (await last(p)).text);
    await ask(p, 'break the berries'); await until(() => p.evaluate(() => window.told.length === 3), 5000);
    check('it fails: the guide answers instead', /gives a push/.test((await last(p)).text), (await last(p)).text);
    await ask(p, 'slowly, berries'); await until(() => p.evaluate(() => window.told.length === 4), 5000);
    await p.keyboard.press('Escape');
    check('Esc closes it and stops the answer', !(await open(p)) && await until(() => p.evaluate(() => window.halted), 3000));
    check('no errors', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }
  await b.close();
  done();
})();
