// Menu themes (kit/frame.js): a game that sets nothing keeps the arcade's default look; Kart Rally and Cragmoor
// each give their pause menu and notices their own colours, fonts and shapes through `menuTheme`, while the menu
// works the same (the same buttons, Esc opens it, ✕ closes it). Notices follow the theme too.
//
//   node tools/tests/browser/kit-theme.cjs       (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, check, done, gameReady } = require('../lib/browser.cjs');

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
  for (const g of ['strumline', 'karts', 'cragmoor']) {
    await p.goto(`${BASE}play.html?g=${g}`); await gameReady(p); await p.waitForTimeout(500);
    await p.keyboard.press('Escape'); await p.waitForTimeout(500);
    looks[g] = await p.evaluate(look);
    if (g !== 'cragmoor') {
      await p.evaluate(async () => (await import('/kit/notice.js')).notice('Themed?'));
      await p.waitForTimeout(300);
      looks[g].notice = await p.evaluate(() => getComputedStyle(document.querySelector('.fa-notice')).backgroundColor);
    }
    check(`${g}: Esc opens the pause menu with Resume and Home`, !!looks[g] && /Resume/.test(looks[g].labels) && /Home/.test(looks[g].labels), JSON.stringify(looks[g]));
  }
  check('a game with no theme keeps the default look', looks.strumline.panel === 'rgb(250, 249, 245)' && looks.strumline.item === 'rgb(61, 61, 58)' && looks.strumline.notice === 'rgb(250, 249, 245)', JSON.stringify(looks.strumline));
  check('Kart Rally has its own look (colours, shape, font)', looks.karts.panel !== looks.strumline.panel && looks.karts.item !== looks.strumline.item && looks.karts.radius !== looks.strumline.radius && /Impact|Arial Black/.test(looks.karts.font), JSON.stringify(looks.karts));
  check('Kart Rally’s notices follow its theme', looks.karts.notice !== looks.strumline.notice, looks.karts.notice);
  check('Cragmoor has its own look, different from Kart Rally’s', looks.cragmoor.panel !== looks.strumline.panel && looks.cragmoor.panel !== looks.karts.panel && /mono/i.test(looks.cragmoor.font), JSON.stringify(looks.cragmoor));
  await b.close();
  done();
})();
