// Menu themes (kit/frame.js): a game that sets nothing keeps the arcade's default look; Meet and Cube
// each give their pause menu and notices their own colours, fonts and shapes through `menuTheme`, while the menu
// works the same (the same buttons, Esc opens it, ✕ closes it). Notices follow the theme too.
//
//   node tools/tests/browser/kit-theme.cjs       (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, check, done, gameReady } = require('../../../kit/tests/lib/arcade.cjs');

const look = () => {
  const f = document.getElementById('fa-menu');
  if (!f || f.hidden) return null;
  const pn = getComputedStyle(f.querySelector('.fa-frame-panel')), it = getComputedStyle(f.querySelector('.fa-frame-item'));
  return { panel: pn.backgroundColor, radius: pn.borderTopLeftRadius, font: pn.fontFamily, item: it.backgroundColor, labels: [...f.querySelectorAll('button')].map((b) => b.textContent.trim()).join('|') };
};

(async () => {
  const b = await launch();
  const { p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869 });
  await p.emulateMedia({ colorScheme: 'light' });
  const looks = {};
  for (const g of ['menus', 'meet', 'cube']) {
    await p.goto(`${BASE}play.html?g=${g}`); await gameReady(p); await p.waitForTimeout(500);
    await p.keyboard.press('Escape'); await p.waitForTimeout(500);
    looks[g] = await p.evaluate(look);
    if (g !== 'cube') {
      await p.evaluate(async () => (await import('/kit/notice.js')).notice('Themed?'));
      await p.waitForTimeout(300);
      looks[g].notice = await p.evaluate(() => getComputedStyle(document.querySelector('.fa-notice')).backgroundColor);
    }
    check(`${g}: Esc opens the pause menu with Resume and Home`, !!looks[g] && /Resume/.test(looks[g].labels) && /Home/.test(looks[g].labels), JSON.stringify(looks[g]));
  }
  check('a game with no theme keeps the default look', looks.menus.panel === 'rgb(26, 26, 24)' && looks.menus.notice === 'rgb(30, 30, 28)', JSON.stringify(looks.menus));
  check('Meet has its own look (colours, shape, font)', looks.meet.panel !== looks.menus.panel && looks.meet.item !== looks.menus.item && looks.meet.radius !== looks.menus.radius && /Impact|Arial Black/.test(looks.meet.font), JSON.stringify(looks.meet));
  check('Meet’s notices follow its theme', looks.meet.notice !== looks.menus.notice, looks.meet.notice);
  check('Cube has its own look, different from Meet’s', looks.cube.panel !== looks.menus.panel && looks.cube.panel !== looks.meet.panel && /mono/i.test(looks.cube.font), JSON.stringify(looks.cube));
  await b.close();
  done();
})();
