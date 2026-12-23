// Kart Rally gives its pause menu and notices their own colours, font and shapes (menuTheme), and the menu works as ever.
//
//   node games/karts3d/tests/look.cjs       (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, check, done, gameReady } = require('../../../tools/tests/lib/browser.cjs');

const look = () => {
  const f = document.getElementById('fa-menu');
  if (!f || f.hidden) return null;
  const pn = getComputedStyle(f.querySelector('.fa-frame-panel')), it = getComputedStyle(f.querySelector('.fa-frame-item'));
  return { panel: pn.backgroundColor, radius: pn.borderTopLeftRadius, font: pn.fontFamily, item: it.backgroundColor, labels: [...f.querySelectorAll('button')].map((b) => b.textContent.trim()).join('|') };
};

(async () => {
  const b = await launch({ gl: true });
  const { p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, draws: 'asked' });
  await p.emulateMedia({ colorScheme: 'light' });
  await p.goto(`${BASE}play.html?g=karts3d`); await gameReady(p); await p.waitForTimeout(500);
  await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  const l = await p.evaluate(look);
  check('Kart Rally 3D: Esc opens the pause menu with Resume and Home', !!l && /Resume/.test(l.labels) && /Home/.test(l.labels), JSON.stringify(l));
  await p.evaluate(async () => (await import('/kit/notice.js')).notice('Themed?'));
  await p.waitForTimeout(300);
  l.notice = await p.evaluate(() => getComputedStyle(document.querySelector('.fa-notice')).backgroundColor);
  // (the arcade's own look: kit/tests/menu-theme.cjs)
  check('Kart Rally has its own look (colours, shape, font)', l.panel !== 'rgb(26, 26, 24)' && l.item !== 'rgb(222, 219, 208)' && l.radius !== '20.7576px' && /Impact|Arial Black/.test(l.font), JSON.stringify(l));
  check('Kart Rally’s notices follow its theme', l.notice !== 'rgb(30, 30, 28)', l.notice);
  await b.close();
  done();
})();
