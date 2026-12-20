// The helper chat's sizes and a game's own chat modes (k.chat, kit/chat.js), through Cragmoor's
// "Make a world" tab (chatmaker.js): maximized on the menus, normal and collapsed, each remembered for the
// menus and for play apart; ⤢ and ⤡ and ▾ by touch, X B ◀▶ A by controller; a world described, its card,
// Change something (with the model, and by plain words without it), Cancel, Make world (a world made and
// played); Ask still answering in the same chat; the tab only on the title. No real model: a stand-in.
//
//   node tools/tests/browser/cragmoor-chat.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, press, frame, until } = require('../lib/browser.cjs');

// The stand-in model: a world (the maker's worked example with colossal pyramids and a huge city), and for a
// change ("Change:" in the prompt) the same world named Sunmere with snow. 'none' mode: no model at all.
function installFake() {
  window.__fakeCalls = 0;
  window.__FA_HELPER_ENGINE__ = {
    async chat(messages, { onToken } = {}) { const t = 'From the manual: dig with B.'; onToken?.(t, t); return t; },
    async generate(messages, { signal, onToken }) {
      window.__fakeCalls++;
      const m = await import('/games/cragmoor/maker.js');
      const last = messages[messages.length - 1]?.content || '';
      const r = { ...m.WORLD_EXAMPLE.recipe, giants: { amount: 1, scale: 3, kinds: { pyramid: 2, statue: 1 } }, settlements: { eras: { egyptian: 1 }, towns: 1, cities: 1, citySize: 4 } };
      if (/Change:/.test(last)) Object.assign(r, { name: 'Sunmere', world: { ...r.world, name: 'Sunmere' }, land: { ...r.land, biomes: { snowy: 3 } } });
      const text = JSON.stringify(r);
      let out = '';
      for (let i = 0; i < text.length; i += 80) {
        if (signal?.aborted) break;
        out += text.slice(i, i + 80);
        onToken?.(text.slice(i, i + 80), out);
        await new Promise((q) => setTimeout(q, 4));
      }
      return out;
    },
  };
}

(async () => {
  const b = await launch();
  const { ctx, p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, fast3d: true });
  await ctx.addInitScript(installFake);
  const dbg = (src) => p.evaluate(async (s) => { const m = await import('/games/cragmoor/game.js'); try { return await new Function('d', s)(m._debug); } catch (e) { return 'ERR ' + e.message; } }, src);
  const chat = () => p.evaluate(() => {
    const el = document.getElementById('fa-chat');
    if (!el || el.hidden) return null;
    const r = el.getBoundingClientRect();
    const vis = (s) => { const x = el.querySelector(s); return !!x && x.offsetParent !== null; };
    return { size: el.dataset.mode, conv: el.dataset.conv, canmax: el.dataset.canmax, w: r.width, h: r.height, top: r.top, left: r.left,
      tabs: [...el.querySelectorAll('.fa-chat-tab')].filter((t) => t.offsetParent !== null).map((t) => t.textContent),
      cards: [...el.querySelectorAll('.fa-chat-log:not([hidden]) .fa-chat-card-title')].map((c) => c.textContent),
      acts: [...el.querySelectorAll('.fa-chat-log:not([hidden]) .fa-chat-act:not([disabled])')].map((c) => c.textContent),
      big: vis('.fa-chat-big'), restore: vis('.fa-chat-restore'), min: vis('.fa-chat-min'), max: vis('.fa-chat-max'), close: vis('.fa-help-close') };
  });
  const kept = () => p.evaluate(() => JSON.parse(localStorage.getItem('fold-arcade.cragmoor.chat') || 'null'));
  const open = (o = {}) => p.evaluate(async (o) => { const m = await import('/games/cragmoor/chatmaker.js'); return o.direct ? m.openWorldChat() : null; }, o);
  const typeSend = async (t) => { await p.fill('#fa-chat .fa-chat-input', t); await p.press('#fa-chat .fa-chat-input', 'Enter'); };
  const click = async (sel) => { await p.click(`#fa-chat ${sel}`); await frame(p); };
  const act = (label) => p.evaluate((l) => { const b = [...document.querySelectorAll('#fa-chat .fa-chat-log:not([hidden]) .fa-chat-act:not([disabled])')].find((x) => x.textContent === l); if (b) b.click(); return !!b; }, label);
  const shot = (name) => p.screenshot({ path: path.join(OUT, `cragmoor-chat-${name}.png`) });

  await p.goto(BASE + 'play.html?g=cragmoor');
  await until(() => dbg('return d.world.chunks.size >= 9'), 20000);
  // the kit's chat is there once the manual has loaded; the title settles on its first page
  await until(() => p.evaluate(async () => !!(await import('/games/cragmoor/state.js')).kk?.chat?.has), 10000);
  await p.waitForTimeout(1000);
  await dbg('d.homePage("create")');
  await frame(p);

  // ---------------------------------------------------------------- Create New World → Chat…: maximized
  await dbg('d.home.focus = 9');
  await press(p, 'z');                                  // A on Chat…
  await until(() => chat());
  let c = await chat();
  check('Create New World → Chat… opens the chat on its Make a world tab', c?.conv === 'world' && c.tabs.includes('Make a world') && c.tabs.some((t) => /Ask/.test(t)), JSON.stringify(c));
  check('…maximized on the menus: nearly the whole phone, over the controller', c?.size === 'max' && c.h > 900 && c.w > 650, `${c?.w}x${c?.h}`);
  check('…with collapse ▾, back to normal ⤡ and ✕ close visible', c?.min && c.restore && c.close && !c.big, JSON.stringify(c));
  await shot('max');

  // ---------------------------------------------------------------- a world described, its card
  await typeSend('Red desert with colossal pyramids and giant statues along a river, and an enormous city');
  await until(async () => (await chat())?.cards.length >= 1, 15000);
  c = await chat();
  const cardText = await p.evaluate(() => [...document.querySelectorAll('#fa-chat .fa-chat-log:not([hidden]) .fa-chat-card')].pop()?.innerText || '');
  check('a described world comes back as a card: name, lands, places, big builds, life, story', c.cards[0] === 'Rustwater Reach' && /LANDS|Lands/i.test(cardText) && /colossal pyramid/i.test(cardText) && /colossal cities/i.test(cardText) && /Story/i.test(cardText), cardText.replace(/\n/g, ' | ').slice(0, 300));
  check('…with Make world, Change something and Cancel', ['Make world', 'Change something', 'Cancel'].every((l) => c.acts.includes(l)), c.acts.join(', '));
  await shot('card');

  // Change something, with the model: the world as it is and the change go to it
  await act('Change something');
  await typeSend('more snow and call it Sunmere');
  await until(async () => (await chat())?.cards.length >= 2, 15000);
  c = await chat();
  check('Change something: the helper rewrites the world with the change, and a new card shows it', c.cards[1] === 'Sunmere' && (await p.evaluate(() => window.__fakeCalls)) === 2, JSON.stringify(c.cards));
  check('…only the newest card’s buttons can be pressed', c.acts.length === 3, c.acts.join(', '));
  // Cancel: nothing made
  await act('Cancel');
  await frame(p);
  check('Cancel makes nothing and says so', (await dbg('return d.S.phase')) === 'title' && /Nothing was made/.test(await p.evaluate(() => document.querySelector('#fa-chat .fa-chat-log:not([hidden])').innerText)));

  // ---------------------------------------------------------------- sizes, by touch, remembered for the menus
  await click('.fa-chat-restore');
  c = await chat();
  const game = await p.evaluate(() => { const r = document.querySelector('#fa-game canvas, #fa-game').getBoundingClientRect(); return { w: r.width, h: r.height }; });
  check('⤡ makes it normal: the game screen and the top of the controller, down to where the keyboard comes up', c.size === 'full' && c.h > game.h + 60 && c.h < 951 * 0.65 && c.top <= 1 && c.big && !c.restore, `${c.w}x${c.h} game ${game.w}x${game.h}`);
  await shot('full');
  await click('.fa-chat-min');
  c = await chat();
  check('▾ collapses it to a corner of the game screen', c.size === 'mini' && c.w < 400 && c.max && c.close, `${c.w}x${c.h}`);
  await shot('mini');
  check('the last size is remembered for the menus', (await kept())?.menus === 'mini', JSON.stringify(await kept()));
  await click('.fa-help-close');
  check('✕ closes it', !(await chat()));
  await dbg('d.homePage("create"); d.home.focus = 9');
  await press(p, 'z');
  await until(() => chat());
  check('…and it opens again as it was left (collapsed)', (await chat())?.size === 'mini');
  await click('.fa-chat-max');
  check('⤢ from collapsed goes back to the last big size', (await chat())?.size === 'full');
  await click('.fa-chat-big');
  check('⤢ maximizes', (await chat())?.size === 'max' && (await kept())?.menus === 'max');

  // ---------------------------------------------------------------- the controller
  await p.evaluate(() => document.activeElement?.blur());
  await press(p, 'c');                                  // X collapses (the C key)
  check('controller X collapses', (await chat())?.size === 'mini');
  await click('.fa-chat-max');
  await p.evaluate(() => document.activeElement?.blur());
  await press(p, 'ArrowRight');
  const focused = await p.evaluate(() => document.activeElement?.textContent || '');
  check('controller ◀▶ moves between the tabs and the newest buttons', /Ask|Make a world/.test(focused) || ['Frozen'].some((w) => focused.includes(w)), focused);
  await p.evaluate(() => document.activeElement?.blur());
  await press(p, 'x');                                  // B closes (the X key)
  await until(async () => !(await chat()), 2000);
  check('controller B closes it', !(await chat()));

  // ---------------------------------------------------------------- Ask in the same chat
  await open({ direct: true });
  await until(() => chat());
  await p.click('#fa-chat .fa-chat-tab[data-mode="ask"]');
  await typeSend('How do I dig?');
  await until(() => p.evaluate(() => /dig/i.test([...document.querySelectorAll('#fa-chat .fa-chat-log:not([hidden]) .fa-chat-bot')].pop()?.innerText || '')), 8000);
  c = await chat();
  check('Ask still answers in the same chat, on its own tab', c.conv === 'ask' && /dig/i.test(await p.evaluate(() => [...document.querySelectorAll('#fa-chat .fa-chat-log:not([hidden]) .fa-chat-bot')].pop()?.innerText || '')));
  await p.click('#fa-chat .fa-chat-tab[data-mode="world"]');
  check('…and the world conversation is kept on its tab', (await chat())?.cards.length === 2);

  // ---------------------------------------------------------------- without the model: by plain words
  await p.evaluate(() => { window.__FA_HELPER_ENGINE__ = undefined; });
  await dbg('return 1');
  await p.click('#fa-chat button:has-text("Clear")');
  const noModel = await p.evaluate(async () => { const k = (await import('/games/cragmoor/state.js')).kk; await k.helper.refresh?.(); return k.helper.status().state; });
  await typeSend('A snowy coast of lighthouses with a giant castle');
  await until(async () => (await chat())?.cards.length >= 1, 8000);
  const log1 = await p.evaluate(() => document.querySelector('#fa-chat .fa-chat-log:not([hidden])').innerText);
  check('without the model: the closest ready-made world, with the reason, and the giant castle', noModel !== 'ready' && (await chat()).cards.length >= 1 && /citadel/i.test(log1) && /ready-made/.test(log1), `${noModel}: ${log1.replace(/\n/g, ' | ').slice(-400)}`);
  await act('Change something');
  await typeSend('call it Frostmere and no monsters');
  await until(async () => (await chat())?.cards.includes('Frostmere'), 8000);
  const log2 = await p.evaluate(() => document.querySelector('#fa-chat .fa-chat-log:not([hidden])').innerText);
  check('…and changes by plain words', (await chat()).cards.includes('Frostmere') && /no monsters/i.test(log2.split('Frostmere').pop()), log2.replace(/\n/g, ' | ').slice(-300));

  // ---------------------------------------------------------------- Make world
  // watch the start: the progress shown while the world is made (a frame at a time, in the page)
  await p.evaluate(async () => {
    const m = await import('/games/cragmoor/game.js');
    window.__starting = [];
    const tick = () => { const S = m._debug.S; if (S?.startQueued) window.__starting.push(S.making?.p ?? -1); if (S?.phase !== 'play') requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  await act('Make world');
  await until(() => dbg("return d.S.phase === 'play' && !d.S.player.frozen"), 20000);
  const starting = await p.evaluate(() => window.__starting);
  check('Make world shows the world being made at once, with its progress, until it plays', starting.length > 0 && starting.some((v) => v >= 0) && starting.every((v, i) => i === 0 || v >= starting[i - 1] || v < 0), `${starting.length} frames, ${starting.slice(0, 3).join(',')} … ${starting.slice(-2).join(',')}`);
  const made = await dbg('return [d.S.phase, d.S.recipe?.name, d.S.recipe?.giants?.kinds?.citadel, d.S.recipe?.creatures?.hostile]');
  check('Make world closes the chat and makes the world, as written, and plays it', !(await chat()) && made?.[0] === 'play' && made[1] === 'Frostmere' && made[2] > 0 && made[3] === false, JSON.stringify(made));

  // ---------------------------------------------------------------- in play: no world tab, its own size
  const r = await p.evaluate(async () => { const m = await import('/games/cragmoor/state.js'); return m.kk.chat.open(); });
  await until(() => chat());
  c = await chat();
  check('opened while playing: normal size (the menus’ maximized is kept apart), and no Make a world tab', r === 'full' && c?.size === 'full' && !c.tabs.includes('Make a world'), JSON.stringify({ r, c }));
  await click('.fa-chat-min');
  check('…play’s size is remembered apart from the menus’', (await kept())?.play === 'mini' && (await kept())?.menus === 'max', JSON.stringify(await kept()));
  await click('.fa-help-close');

  check('no errors on the page', !p.errors.length, p.errors.slice(0, 3).join(' | '));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
