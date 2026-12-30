// Ozark Strike NWA in a real browser: the title comes up, Free flight starts and the 3D view draws, with no errors.
// (Its sound, its menus' deeper screens and the controller are checked by looking: node tools/look.cjs ozark-strike.)
//
//   node games/ozark-strike/tests/play.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, launch, page, check, done, until } = require('../../../tools/tests/lib/browser.cjs');

(async () => {
  const b = await launch({ gl: true });
  try {
    const P = await page(b, { width: 466, height: 596 }, { draws: 'asked' });
    await P.p.goto(`${BASE}play.html?g=ozark-strike`);
    const title = await until(() => P.p.evaluate(() => [...document.querySelectorAll('.fa-frame-item')].some((e) => /Free flight/.test(e.innerText))), 30000);
    check('the title comes up with Free flight', title);
    await P.p.evaluate(() => { const b = [...document.querySelectorAll('.fa-frame-item')].find((e) => /Free flight/.test(e.innerText)); b.click(); });
    const flying = await until(() => P.p.evaluate(() => ![...document.querySelectorAll('.fa-frame')].some((e) => e.getClientRects().length)), 20000);
    check('Free flight starts and the menu closes', flying);
    await P.p.waitForTimeout(3000);
    await P.p.screenshot({ path: path.join(OUT, 'ozark-strike-flight.png') });
    check('no errors', !P.p.errors.length, P.p.errors.join('; '));
  } catch (e) { check('no surprises', false, e.stack); }
  await b.close();
  done();
})();
