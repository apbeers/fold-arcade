// The home screen's header on every width: the save status dot, Scan and Settings are all on screen, none under
// another or under the status bar pill, each at least 44 px to tap, the title whole, and nothing scrolls sideways;
// also with larger text and the phone's safe areas. Screenshots: out/header-<size>.png.
//
//   node kit/tests/home-header.cjs       (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, until, settled } = require('./lib/arcade.cjs');

const SIZES = [
  ['320', { width: 320, height: 568 }, {}],
  ['360', { width: 360, height: 780 }, {}],
  ['390', { width: 390, height: 844 }, {}],
  ['430', { width: 430, height: 932 }, {}],
  ['closed-duo', { width: 466, height: 596 }, { duo: true, standalone: true }],
  ['open-duo', DUO_OPEN, { duo: true, standalone: true, inner: 869 }],
  ['computer', { width: 1280, height: 800 }, { desktop: true }],
];
const NARROW = ['320', '360', '390', '430', 'closed-duo'];

(async () => {
  const b = await launch();
  for (const [name, vp, o] of SIZES) {
    const { ctx, p } = await page(b, vp, o);
    // the notch and the home bar of a phone held upright
    if (/^\d/.test(name)) await (await ctx.newCDPSession(p)).send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 59, bottom: 34 } });
    // (a server address with nothing behind it: the buttons are there, the player and friends are the ones set here)
    await p.goto(`${BASE}index.html?server=${encodeURIComponent('http://127.0.0.1:9')}`);
    await until(() => p.evaluate(() => document.querySelector('#people-btns .people-btn')));
    await settled(p);
    for (const large of [false, true]) {
      if (large) await p.evaluate(() => {        // a phone set to larger text: every size half as big again
        for (const e of document.querySelectorAll('header, header *')) e.dataset.fs = parseFloat(getComputedStyle(e).fontSize) * 1.5;
        for (const e of document.querySelectorAll('header [data-fs]')) e.style.fontSize = `${e.dataset.fs}px`;
      });
      const r = await p.evaluate(() => {
        const box = (e) => { const q = e.getBoundingClientRect(); return { w: Math.round(q.width), h: Math.round(q.height), l: q.left, r: q.right, t: q.top, b: q.bottom, name: e.getAttribute('aria-label') || e.textContent }; };
        const row = document.getElementById('people-btns'), h1 = document.querySelector('header h1');
        const range = document.createRange(); range.selectNodeContents(h1);
        return { buttons: [...row.children].map(box), title: box(h1), words: { ...box(range.startContainer.parentElement), r: range.getBoundingClientRect().right, lines: new Set([...range.getClientRects()].map((q) => Math.round(q.top))).size }, row: box(row), wide: document.documentElement.scrollWidth, inner: innerWidth, scrolls: row.scrollWidth > row.clientWidth + 1 };
      });
      const what = `${name}${large ? ', larger text' : ''}`;
      const all = [...r.buttons, r.title];
      const over = all.flatMap((a, i) => all.slice(i + 1).filter((c) => a.l < c.r - 0.5 && c.l < a.r - 0.5 && a.t < c.b - 0.5 && c.t < a.b - 0.5).map((c) => `${a.name} / ${c.name}`));
      check(`${what}: every header button is whole on the screen, with no scrolling`, !r.scrolls && r.wide <= r.inner && all.every((a) => a.l >= 0 && a.r <= r.inner) && r.buttons.every((a) => a.l >= r.row.l - 1 && a.r <= r.row.r + 1), JSON.stringify(r.buttons.map((a) => [a.name.slice(0, 10), Math.round(a.l), Math.round(a.r)])));
      check(`${what}: …none on top of another, the title whole`, !over.length && r.words.r <= r.title.r + 1 && r.words.lines === 1, over.join('; ') || `title ${Math.round(r.words.r)}/${Math.round(r.title.r)}, ${r.title.h} high`);
      check(`${what}: …each at least 44 px to tap`, r.buttons.every((a) => a.w >= 44 && a.h >= 44), r.buttons.map((a) => `${a.w}×${a.h}`).join(' '));
      if (/^\d/.test(name)) check(`${what}: …below the status bar`, r.title.t >= 59, `title at ${r.title.t}`);
      if (NARROW.includes(name)) check(`${what}: …in a row of their own under the title`, r.buttons.every((a) => a.t >= r.title.b - 1) && (large || r.buttons.every((a) => a.t === r.buttons[0].t)));
      await p.screenshot({ path: path.join(OUT, `header-${name}${large ? '-large' : ''}.png`) });
    }
    check(`${name}: no errors`, !p.errors.filter((e) => !/Failed to load resource|ERR_CONNECTION/.test(e)).length, p.errors.join(' | '));
    await ctx.close();
  }
  await b.close();
  done();
})();
