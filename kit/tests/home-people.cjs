// Every friend on the home screen (kit/home-people.js): who can be joined first, then who plays, is online, is offline, each
// with a dot and the word; Join and Ask to join only where they can; a few at a time with Show all, so the games stay in
// sight; and a phone that is offline says so. The server's answers are written here. Screenshots: out/friends-<size>.png.
//
//   node kit/tests/home-people.cjs       (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, until } = require('./lib/arcade.cjs');

const SIZES = [
  ['closed-duo', { width: 466, height: 678 }, { duo: true, standalone: true }, 3],
  ['open-duo', DUO_OPEN, { duo: true, standalone: true }, 4],
  ['phone', { width: 393, height: 852 }, { standalone: true }, 3],
  ['computer', { width: 1280, height: 800 }, { desktop: true }, 6],
];
const who = (id, name, icon, more = {}) => ({ id, name, icon, color: '#2e86ab', online: false, playing: null, ...more });
const world = (join, name, owner) => ({ id: `00000000-0000-4000-8000-00000000000${name.length}`, name, game: 'cube', persistent: true, owner: { id: owner, name: owner }, join });
const FRIENDS = [
  who('a', 'Ada', 'owl'), who('z', 'Zoe', 'cat', { online: true }), who('m', 'Mia', 'fox', { online: true, playing: { game: 'dots', detail: '', world: null } }),
  who('t', 'Tom With A Really Long Name', 'dog', { online: true, playing: { game: 'cube', detail: 'Misty Heath', world: world('ask', 'Misty Heath', 'Pat') } }),
  who('s', 'Sam', 'bee', { online: true, playing: { game: 'cube', detail: 'Amber Fen', world: world('join', 'Amber Fen', 'Sam') } }),
  who('b', 'Ben', 'star'), who('c', 'Cleo', 'robot'), who('d', 'Dov', 'ghost'),
];

(async () => {
  const b = await launch();
  for (const [name, vp, o, few] of SIZES) {
    const { ctx, p } = await page(b, vp, { ...o, dpr: 2 });
    let list = FRIENDS, cut = false;
    await ctx.route('http://127.0.0.1:9/**', (r) => {
      if (cut) return r.abort();
      const u = new URL(r.request().url()), cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
      const say = (body, status = 200) => r.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
      if (u.pathname === '/api/players') return say({ player: { id: 'me', name: 'Ann', icon: 'fox', color: '#e4572e' }, device: { id: 'd1' }, token: 't', code: null }, 201);
      if (u.pathname === '/api/me/friends') return say({ friends: list, settings: { auto_friends: true, show_presence: true } });
      if (u.pathname === '/api/asks') return r.request().method() === 'POST' ? say({ ask: { id: 'q', world: { ...world('ask', 'Misty Heath', 'Pat') } } }, 201) : say({ incoming: [], outgoing: [] });
      return say({});
    });
    await ctx.addInitScript(() => { try { localStorage.setItem('fa:platform/device/hello', JSON.stringify({ v: true, at: 0 })); } catch { /* none */ } });
    const rows = () => p.evaluate(() => [...document.querySelectorAll('#friends .friend')].map((r) => ({ name: r.querySelector('b').textContent, on: r.querySelector('.friend-on').textContent, dot: getComputedStyle(r.querySelector('.friend-on'), '::before').backgroundColor, place: r.querySelector('small')?.textContent || '', button: r.querySelector('.friend-join')?.textContent || '' })));
    await p.goto(`${BASE}index.html?server=${encodeURIComponent('http://127.0.0.1:9')}`);
    await until(async () => (await rows()).length > 0, 10000);
    const first = await rows();
    check(`${name}: ${few} friends at first, those who can be joined on top`, first.length === few && first.map((r) => r.name[0]).join('').startsWith('STM'), first.map((r) => r.name).join(', '));
    check(`${name}: …with the game, the world, and Join or Ask to join`, first[0].place === 'Cube · Amber Fen' && first[0].button === 'Join' && first[1].button === 'Ask to join', JSON.stringify(first.slice(0, 2)));
    check(`${name}: …in a game that can't be joined: its name, no button`, !!first[2].place && !first[2].button && first[2].on === 'Online', JSON.stringify(first[2]));
    const fit = await p.evaluate(() => ({ wide: document.documentElement.scrollWidth <= innerWidth, games: document.getElementById('games').getBoundingClientRect().top, h: innerHeight, over: [...document.querySelectorAll('#friends .friend')].some((r) => r.scrollWidth > r.clientWidth + 1), small: [...document.querySelectorAll('.friend-join')].some((e) => e.getBoundingClientRect().height < 44) }));
    check(`${name}: …nothing runs over, buttons easy to tap, and the games start on the first screen`, fit.wide && !fit.over && !fit.small && fit.games < fit.h - 40, JSON.stringify(fit));
    await p.screenshot({ path: path.join(OUT, `friends-${name}.png`) });
    await p.click('.friends-more');
    const all = await rows();
    check(`${name}: Show all has everyone, offline ones last, by name`, all.map((r) => r.name[0]).join('') === 'STMZABCD' && all[3].on === 'Online' && !all[3].place && all[4].on === 'Offline', all.map((r) => `${r.name} ${r.on}`).join(', '));
    check(`${name}: …green when online, red when not`, new Set(all.slice(0, 4).map((r) => r.dot)).size === 1 && new Set(all.slice(4).map((r) => r.dot)).size === 1 && all[0].dot !== all[4].dot, `${all[0].dot} ${all[4].dot}`);
    const inner = await p.evaluate(() => document.querySelector('.friends-list').getBoundingClientRect().height / innerHeight);
    check(`${name}: …scrolling inside its own box`, inner < 0.55, inner.toFixed(2));
    await p.screenshot({ path: path.join(OUT, `friends-${name}-all.png`) });
    await p.click('.friends-more');
    check(`${name}: …and Show fewer goes back`, (await rows()).length === few);
    await p.click('#friends .friend:nth-child(2) .friend-join');
    await until(async () => (await rows())[1].button === 'Asked…', 5000);
    await p.evaluate(() => dispatchEvent(new Event('online')));                  // (the list is read again)
    await p.waitForTimeout(400);
    check(`${name}: asked, it stays "Asked…" when the list is read again`, (await rows())[1].button === 'Asked…');
    cut = true;
    await p.evaluate(() => dispatchEvent(new Event('online')));
    const off = await until(() => p.evaluate(() => (/You’re offline/.test(document.getElementById('friends').textContent) ? true : null)), 8000);
    check(`${name}: this phone offline: it says so, and claims nothing about them`, !!off && (await rows()).every((r) => !r.on && !r.button), JSON.stringify(await rows()).slice(0, 200));
    cut = false; list = [];
    await p.reload();
    check(`${name}: no friends: how to add one, and no list`, !!await until(() => p.evaluate(() => (/No friends yet/.test(document.getElementById('friends').textContent) ? true : null)), 8000) && !(await rows()).length);
    check(`${name}: no errors`, !p.errors.filter((e) => !/Failed to load resource|ERR_|WebSocket/.test(e)).length, p.errors.join(' | '));
    await ctx.close();
  }
  await b.close();
  done();
})();
