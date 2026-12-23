// Cragmoor gives its pause menu its own colours and font (menuTheme), and the menu works as ever.
//
//   node games/cragmoor/tests/look.cjs       (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, check, done, gameReady } = require('../../../tools/tests/lib/browser.cjs');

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
  await p.goto(`${BASE}play.html?g=cragmoor`); await gameReady(p); await p.waitForTimeout(500);
  await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  const l = await p.evaluate(look);
  check('cragmoor: Esc opens the pause menu with Resume and Home', !!l && /Resume/.test(l.labels) && /Home/.test(l.labels), JSON.stringify(l));
  check('Cragmoor has its own look, no other game’s', l.panel === 'rgba(42, 33, 24, 0.95)' && /mono/i.test(l.font), JSON.stringify(l));
  await b.close();
  done();
})();
