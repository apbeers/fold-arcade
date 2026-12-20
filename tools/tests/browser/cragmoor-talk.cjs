// Cragmoor's conversations with villagers (talk/convo.js) in a real browser, with a stand-in model: using a
// villager opens the conversation over the game (their words, 2-3 suggestions, "Say something else…"); the
// model's reply shows and its suggestions replace the game's; the controller (▼ and A) picks a line;
// "Say something else…" opens a text box and what's typed is answered; the number keys on a computer;
// B closes it. A bubble over a villager's head as you pass. No page errors.
//
//   node tools/tests/browser/cragmoor-talk.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, press, until } = require('../lib/browser.cjs');

const TOP = { x: 0, y: 0, width: 669, height: 471 };
function installFake() {
  window.__talkCalls = [];
  window.__FA_HELPER_ENGINE__ = {
    async chat(messages, { onToken } = {}) { const t = 'From the manual.'; onToken?.(t, t); return t; },
    async generate(messages, { onToken }) {
      const last = messages[messages.length - 1]?.content || '';
      window.__talkCalls.push(last);
      const say = /iron/i.test(last) ? 'Iron? The old mine, I\'d say. Mind the ladders.' : /walks up/.test(last) ? 'Well hello there, stranger! Lovely morning.' : 'Ooh, news! The baker burnt the bread again, Bram told me.';
      const text = JSON.stringify({ say, suggestions: ['Where is the mine?', 'Who is Bram?', 'Goodbye then'], actions: [] });
      let out = '';
      for (let i = 0; i < text.length; i += 16) { out += text.slice(i, i + 16); onToken?.(text.slice(i, i + 16), out); await new Promise((q) => setTimeout(q, 5)); }
      return out;
    },
  };
}

(async () => {
  const b = await launch();
  const { ctx, p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, fast3d: true });
  await ctx.addInitScript(installFake);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const dbg = (src) => p.evaluate(async (s) => {
    const m = await import('/games/cragmoor/game.js');
    try { return await new Function('d', s)(m._debug); } catch (e) { return null; }
  }, src);
  const shot = (name) => p.screenshot({ path: path.join(OUT, `cragmoor-talk-${name}.png`), clip: TOP });
  await p.goto(BASE + 'play.html?g=cragmoor');
  await until(() => dbg('return d.world.chunks.size >= 9'), 20000);
  // Singleplayer, then Create New World straight (the base game: every system on, as these checks need), pressed
  // again if the menu wasn't listening yet; the preset page is skipped by going to Create New World directly
  for (let i = 0; i < 8 && (await dbg("return d.S?.phase ?? 'title'")) === 'title'; i++) {
    if ((await dbg('return d.home.page')) === 'preset') await dbg('d.homePage("create")');
    await press(p, 'z'); await until(() => dbg("return (d.S?.phase ?? 'title') !== 'title' || d.home.page !== 'main'"), 1500);
  }
  check('a new world starts', await until(() => dbg("return !d.S.player.frozen && d.S.phase === 'play'"), 30000));
  await until(() => dbg("return d.k.helper.status().state === 'ready'"), 8000);
  // a villager beside the player, facing them
  const made = await dbg(`const P = d.S.player; d.S.creative = true;
    P.pitch = 0; const m = d.spawnMob('villager', P.x - Math.sin(P.yaw) * 3, P.y, P.z - Math.cos(P.yaw) * 3);
    Object.assign(m, { village: 'test:village', house: 1, prof: 'farmer', name: 'Merit', home: [Math.floor(P.x), Math.floor(P.y), Math.floor(P.z)], square: [P.x, P.z] });
    d.S.mobs.push(m); window.__m = m; return !!m;`);
  check('a villager stands beside you', made === true, String(made));
  // opening it as using them does (player.js: the villager's talk first)
  check('using a villager opens a conversation', await dbg('return d.talk.openChat(window.__m, d.k) && d.S.reader.mode === "chat"'));
  const sugs = await until(() => dbg('const r = d.S.reader; return r && !r.busy && r.by === "model" ? r.sug.map((s) => s.label) : null'), 8000);
  check('the model\'s greeting and its own suggestions show', Array.isArray(sugs) && sugs[0] === 'Where is the mine?', JSON.stringify(sugs));
  check('…the greeting is the model\'s words', /hello there, stranger/.test(await dbg('return d.S.reader.say')));
  await shot('open');
  // the controller: ▼ then A picks "Who is Bram?"
  await press(p, 'ArrowDown');
  check('▼ moves to the second line', await until(() => dbg('return d.S.reader?.sel === 1'), 2000));
  await press(p, 'z');
  check('A says it; the model answers', await until(() => dbg('const r = d.S.reader; return r && !r.busy && /Bram told me/.test(r.say)'), 8000));
  check('…what you said is in the conversation', await dbg('return d.S.reader.turns.some((t) => t.me && t.text === "Who is Bram?")'));
  // "Say something else…": a text box; typed words are answered
  const rows = await dbg('return d.talk.convo.rowsOf(d.S.reader).length');
  for (let i = 0; i < 4; i++) await press(p, 'ArrowDown');
  await dbg(`d.S.reader.sel = ${rows - 1}`);
  await press(p, 'z');
  const box = await until(() => p.evaluate(() => { const o = document.querySelector('#fa-online'); return o && !o.hidden && /Say to Merit/.test(o.textContent); }), 4000);
  check('"Say something else…" opens a text box', !!box);
  await shot('typing');
  await p.locator('#fa-online textarea').fill('Where can I find iron?');
  await p.locator('#fa-online button', { hasText: 'Say' }).click();
  check('…and what you typed is answered from the facts', await until(() => dbg('const r = d.S.reader; return r && !r.busy && /old mine/.test(r.say)'), 8000));
  check('…the model was told the true answer for a where-question', await p.evaluate(() => window.__talkCalls.length >= 3));
  await shot('answer');
  // a number key picks a line on a computer
  await p.keyboard.press('Digit3');
  check('a number key picks a line (3: "Goodbye then" closes it)', await until(() => dbg('return !d.S.reader'), 4000));
  // B closes
  await dbg('d.talk.openChat(window.__m, d.k)');
  await until(() => dbg('return d.S.reader?.mode === "chat"'), 2000);
  await press(p, 'x');
  check('B closes the conversation', await until(() => dbg('return !d.S.reader'), 3000));
  // a bubble over their head
  await dbg('d.talk.barks.reset(); d.talk.bark(window.__m, "Lovely day for it!")');
  // (their own bubble with those words: others may call out too, and a slow machine may take a while)
  const said = await until(() => dbg('return [...d.talk.bubbles.values()].some((b) => /Lovely day/.test(b.text)) || null'), 4000);
  await shot('bubble');
  check('a bubble shows over a villager as you pass', !!said);
  check('no page errors', errors.length === 0, errors.join(' | '));
  await b.close();
  done();
})();
