// The games on the home screen (kit/home-games.js), on every width: icons that fit without scrolling, the strip with
// Continue and the games played last, details by holding, favorites, friends on icons, and Continue going back into a
// saved game or a world. Screenshots: out/home-<size>.png.
//
//   node kit/tests/home-games.cjs       (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, until, gameReady } = require('./lib/arcade.cjs');

const SIZES = [
  ['320', { width: 320, height: 568 }, {}, 3], ['phone', { width: 393, height: 852 }, { standalone: true }, 3],
  ['closed-duo', { width: 466, height: 678 }, { duo: true, standalone: true }, 4], ['open-duo', DUO_OPEN, { duo: true, standalone: true }, 5],
  ['computer', { width: 1280, height: 800 }, { desktop: true }, 5],
];
const strip = (p) => p.evaluate(() => (document.getElementById('recent').hidden ? [] : [...document.querySelectorAll('.recent .game')].map((a) => `${a.classList.contains('go-on') ? 'go ' : ''}${a.dataset.id}`)));
const info = (p) => p.evaluate(() => { const f = document.getElementById('fa-game-info'); return f.hidden ? '' : f.innerText; });

(async () => {
  const b = await launch();
  // ---- played for real: what each game says, and going back to it
  {
    const { ctx, p } = await page(b, SIZES[1][1], SIZES[1][2]);
    await p.goto(BASE); await p.waitForSelector('#games .game');
    check('nothing played yet: no strip, and the words on how to hold the phone', !(await strip(p)).length && await p.isVisible('.sub'));
    await p.goto(BASE + 'play.html?g=cube'); await gameReady(p);
    const S = (fn) => p.evaluate(async (f) => { const d = (await import('/games/cube/game.js'))._debug; return new Function('d', f)(d); }, fn);
    await until(() => S('return d.S?.listed'));
    await S('d.create("Amber Fen")'); await until(() => S('return d.S.phase === "play"'));
    await p.keyboard.press('Escape');
    await until(() => p.evaluate(() => localStorage.getItem('fa:cube/stats/continue')));
    await p.goto(BASE + 'play.html?g=dots'); await gameReady(p); await p.keyboard.press('z'); await p.waitForTimeout(300); await p.keyboard.press('Escape');
    await until(() => p.evaluate(() => localStorage.getItem('fa:dots/stats/continue')));
    await p.goto(BASE + 'play.html?g=duel'); await gameReady(p); await p.waitForTimeout(300);
    await p.goto(BASE); await until(async () => (await strip(p)).length);
    check('Continue is the last game that has something to go on with; then the games played last', (await strip(p)).join() === 'go dots,duel,cube', (await strip(p)).join());
    check('…in the game’s own words', /Continue · Dots\s*Score \d+\s*3 dots/.test(await p.innerText('.go-on')), await p.innerText('.go-on'));
    check('…and the words on how to hold the phone are gone', !await p.isVisible('.sub'));
    await p.click('.go-on'); await gameReady(p);
    check('tapping it opens the saved game', await until(() => p.evaluate(async () => (await import('/games/dots/game.js'))._debug.state?.state === 'play')));
    // the saved game ends: the world is next
    await p.evaluate(async () => { const { vault } = await import('/kit/vault.js'); await vault.remove('dots', 'save', 'slot'); vault.set('dots', 'stats', 'save', { cleared: true, at: Date.now() }); });
    await p.goto('about:blank'); await p.goto(BASE);
    await p.evaluate(async () => { const { vault } = await import('/kit/vault.js'); vault.set('dots', 'stats', 'save', { cleared: true, at: Date.now() }); });
    await p.reload(); await until(async () => (await strip(p)).includes('go cube'));
    check('a game with nothing left to resume gives way to the world', (await strip(p)).includes('go cube') && /Amber Fen/.test(await p.innerText('.go-on')), (await strip(p)).join());
    await p.click('.go-on'); await gameReady(p);
    check('…which opens straight into it', await until(() => S('return d.S?.phase === "play" && d.S.name === "Amber Fen"')));
    check('no errors', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }
  // ---- every width, with friends
  await Promise.all(SIZES.map(async ([name, vp, o, cols]) => {
    const { ctx, p } = await page(b, vp, { ...o, dpr: 2 });
    await ctx.route('http://127.0.0.1:9/**', (r) => {
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, u = new URL(r.request().url());
      const say = (body) => r.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
      if (u.pathname === '/api/players') return say({ player: { id: 'me', name: 'Ann', icon: 'fox', color: '#e4572e' }, device: { id: 'd1' }, token: 't', code: null });
      if (u.pathname === '/api/me/friends') return say({ friends: [{ id: 's', name: 'Sam', icon: 'bee', color: '#2e86ab', online: true, playing: { game: 'meet', detail: '', world: null } }], settings: {} });
      return say({ incoming: [], outgoing: [] });
    });
    await ctx.addInitScript(() => {
      const put = (key, v) => { if (!localStorage.getItem(`fa:${key}`)) localStorage.setItem(`fa:${key}`, JSON.stringify({ v, at: 1 })); };
      put('platform/device/hello', true);
      ['dots', 'menus', 'meet', 'duel', 'cube'].forEach((g, i) => put(`${g}/stats/dev.x`, { plays: 1, seconds: 9, last: 1000 + i, got: {} }));
      put('cube/stats/continue', { title: 'A World With A Really Very Long Name Indeed', line: 'Day 12', world: 'w1' });
    });
    await p.goto(`${BASE}index.html?server=${encodeURIComponent('http://127.0.0.1:9')}`);
    await until(async () => (await strip(p)).length && p.evaluate(() => document.querySelector('.here')));
    check(`${name}: Continue and three more, newest first`, (await strip(p)).join() === 'go cube,duel,meet,menus', (await strip(p)).join());
    const m = await p.evaluate(() => {
      const box = (e) => e.getBoundingClientRect(), all = [...document.querySelectorAll('#games .game')].map(box), r = document.querySelector('.recent'), card = box(document.querySelector('.go-on'));
      return { cols: all.filter((a) => Math.abs(a.top - all[0].top) < 2).length, small: Math.min(...all.map((a) => a.width)), wide: document.documentElement.scrollWidth <= innerWidth, card: card.right < innerWidth, tall: card.height,
        text: [...document.querySelectorAll('.go-on-words > *')].every((e) => box(e).right <= card.right), scrolls: r.scrollWidth > r.clientWidth, strip: box(r).top, last: Math.max(...all.map((a) => a.bottom)), h: innerHeight };
    });
    check(`${name}: icons ${cols === 5 ? 'at least 5' : cols} across, nothing off the sides, long names cut short`, (cols === 5 ? m.cols >= 5 : m.cols === cols) && m.small >= 72 && m.wide && m.card && m.text && m.tall < 110, JSON.stringify(m));
    if (name === 'phone') check('phone: the strip scrolls sideways', m.scrolls, JSON.stringify(m));
    const here = await p.evaluate(() => [...document.querySelectorAll('.here')].map((e) => e.closest('.game').dataset.id + (e.closest('#games') ? '' : ' strip')).sort().join());
    check(`${name}: a friend playing sits on that game`, here === 'meet,meet strip', here);
    await p.waitForTimeout(150); await p.screenshot({ path: path.join(OUT, `home-${name}.png`), fullPage: true });
    // held: the details; the tap that ends it opens nothing
    const at = await (await p.$('#games .game[data-id=meet]')).boundingBox();
    await p.mouse.move(at.x + 30, at.y + 30); await p.mouse.down(); await p.waitForTimeout(650); await p.mouse.up();
    await until(() => info(p));
    check(`${name}: holding a game shows its details, and doesn't open it`, /One phone hosts/.test(await info(p)) && /0 of 1/.test(await info(p)) && /index\.html/.test(p.url()), await info(p));
    await p.screenshot({ path: path.join(OUT, `home-${name}-details.png`) });
    await p.click('#fa-game-info >> text=Add to favorites');
    check(`${name}: a favorite goes first`, await until(() => p.evaluate(() => document.querySelector('#games .game').dataset.id === 'meet' && !!document.querySelector('#games .game .fav'))) && !!await until(async () => /In your favorites/.test(await info(p))), await info(p));
    await p.keyboard.press('Escape');
    check(`${name}: Esc closes it`, await until(async () => !(await info(p))));
    // moved while held (the page being scrolled): no details
    await p.mouse.move(at.x + 30, at.y + 30); await p.mouse.down(); await p.mouse.move(at.x + 30, at.y + 60); await p.waitForTimeout(600);
    check(`${name}: scrolling isn't holding`, !(await info(p)));
    await p.mouse.move(1, 1); await p.mouse.up();
    check(`${name}: no errors`, !p.errors.filter((e) => !/Failed to load resource|ERR_|WebSocket/.test(e)).length, p.errors.join(' | '));
    await ctx.close();
  }));
  await b.close();
  done();
})();
