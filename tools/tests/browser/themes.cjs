// The theme picker and the sections that fold up, in Settings (kit/theme.js, kit/fold.js): picking a theme changes the
// page at once, with no reload, and home, the pause menu and the controller have it too; Paper is dark, or light, or
// follows the device, as picked; a game's own menu colours never change; nothing shows before the theme is known. A fold's closed row
// says what is inside, opens on a tap, is remembered, and says so when a save was put aside.
//
//   node tools/tests/browser/themes.cjs       (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, check, done, gameReady, until } = require('../../../kit/tests/lib/arcade.cjs');

const css = (p, sel, prop) => p.evaluate(([s, k]) => getComputedStyle(document.querySelector(s))[k], [sel, prop]);
const LIGHT = 'rgb(250, 249, 245)', DARK = 'rgb(20, 20, 19)', OLD = 'rgb(11, 13, 18)';

(async () => {
  const b = await launch();
  const { p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869 });
  await p.emulateMedia({ colorScheme: 'light' });
  // what the page's first drawn frame has (asked in the page as it is drawn: asked from here, a busy machine is past it)
  await p.addInitScript(() => requestAnimationFrame(function first() {
    if (!document.body) { requestAnimationFrame(first); return; }
    window.__first = [getComputedStyle(document.documentElement).backgroundColor, getComputedStyle(document.body).visibility, getComputedStyle(document.getElementById('fa-opening') || document.documentElement).backgroundColor, document.querySelector('meta[name=theme-color]').content];
  }));
  const kart = () => p.evaluate(() => { const f = [...document.querySelectorAll('.fa-frame')].find((x) => !x.hidden); const s = getComputedStyle(f.querySelector('.fa-frame-panel')), t = getComputedStyle(f.querySelector('.fa-frame-title')); return [s.backgroundColor, s.borderTopColor, s.color, t.fontFamily, t.color, t.fontSize].join('|'); });

  await p.goto(BASE + 'settings.html'); await p.waitForSelector('.look');
  const pickShade = (v) => p.click(`#shade label:has([value=${v}])`);
  check('Paper, dark, is the look until another is picked, whatever the device has', await css(p, 'body', 'backgroundColor') === DARK && await p.isChecked('[name=look][value=paper]') && await p.isChecked('[name=shade][value=dark]'));
  // the first moment: the theme's file held back, the page is already Paper's colour, with nothing of another look on it
  for (const [set, device, want] of [[null, 'light', 'dark'], ['light', 'dark', 'light'], ['auto', 'light', 'light'], ['auto', 'dark', 'dark'], ['dark', 'light', 'dark']]) {
    if (set) { await p.goto(BASE + 'settings.html'); await p.waitForSelector('#shade'); await pickShade(set); }
    await p.emulateMedia({ colorScheme: device });
    for (const url of ['index.html', 'play.html?g=dots']) {
      let go; const held = new Promise((r) => { go = r; });
      await p.route('**/kit/theme.js', async (r) => { await held; await r.continue(); });
      await p.goto(BASE + url, { waitUntil: 'commit' });
      const first = await until(() => p.evaluate(() => window.__first), 10000, 20);
      const c = want === 'light' ? LIGHT : DARK;
      check(`${set || 'nothing'} picked, a ${device} device, ${url.slice(0, 5)}: the first thing on screen is ${want}`, first[0] === c && first[1] === 'hidden' && first[2] === c && (url[0] === 'p' || [c, want === 'light' ? '#faf9f5' : '#141413'].includes(first[3])), JSON.stringify(first));
      go();
      await p.waitForFunction((w) => document.documentElement.dataset.theme === 'paper' && document.documentElement.dataset.shade === w, want);
      check('…and stays so', await css(p, 'body', 'backgroundColor').then((x) => x === c || url[0] === 'p'));
      await p.unroute('**/kit/theme.js');
    }
  }
  await p.emulateMedia({ colorScheme: 'light' });
  await p.goto(BASE + 'settings.html'); await p.waitForSelector('.look');
  await pickShade('light');
  check('picking Light changes the page at once', await css(p, 'body', 'backgroundColor') === LIGHT);
  check('…and is one of the settings that follow the player', await p.evaluate(async () => (await import('/kit/vault.js')).vault.get('platform', 'settings', 'shade')) === 'light');
  await p.click('.look:has([value=classic])');
  check('Classic is still there to pick', await css(p, 'body', 'backgroundColor') === OLD);
  check('…which has only its one look: no light or dark to pick', await p.isHidden('#shade'));
  await p.reload(); await p.waitForSelector('.look');
  check('…and stays picked', await css(p, 'body', 'backgroundColor') === OLD && await p.isChecked('[name=look][value=classic]'));
  await p.goto(BASE + 'play.html?g=meet'); await gameReady(p); await p.waitForTimeout(400);
  const before = await kart(), padWas = await css(p, '.pad-btn-a', 'backgroundColor');
  await p.goto(BASE + 'settings.html'); await p.waitForSelector('.look');
  await p.evaluate(() => { window.__same = true; });
  await p.click('.look:has([value=paper])');
  check('picking Paper changes the page at once, with no reload', await css(p, 'body', 'backgroundColor') === LIGHT && await p.evaluate(() => window.__same === true));
  check('…and the bar the browser draws round the page', await p.evaluate(() => document.querySelector('meta[name=theme-color]').content) === '#faf9f5');
  await pickShade('auto'); await p.emulateMedia({ colorScheme: 'dark' });
  check('Auto: it turns dark when the device does', await until(async () => (await css(p, 'body', 'backgroundColor')) === DARK, 2000));
  await pickShade('light');
  await p.emulateMedia({ colorScheme: 'light' });
  await p.evaluate(() => document.fonts.ready);
  check('…its fonts come from the arcade’s own files', await p.evaluate(() => [...document.fonts].some((f) => /Source Serif/.test(f.family) && f.status === 'loaded')));
  check('the choice is one of the settings that follow the player', await p.evaluate(async () => { const { vault, cloudOf } = await import('/kit/vault.js'); return vault.get('platform', 'settings', 'theme') === 'paper' && !!cloudOf('platform', 'settings'); }));

  await p.goto(BASE + 'index.html');
  check('home has it', await css(p, 'body', 'backgroundColor') === LIGHT);
  await p.goto(BASE + 'play.html?g=menus'); await gameReady(p); await p.waitForTimeout(300);
  check('the controller has it', await css(p, '.pad', 'backgroundColor') === 'rgb(240, 238, 230)' && await css(p, '.pad-btn-a', 'backgroundColor') !== padWas);
  await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  check('a game with no menu colours of its own has it in its pause menu', await css(p, '#fa-menu .fa-frame-panel', 'backgroundColor') === LIGHT);
  await p.goto(BASE + 'play.html?g=meet'); await gameReady(p); await p.waitForTimeout(400);
  const after = await kart();
  check('a game with its own menu colours keeps every one of them', after === before, `${before}  ${after}`);
  // another device picks one while this page is open
  await p.evaluate(async () => { (await import('/kit/theme.js')).setTheme('no-such-theme'); });
  check('a theme this version doesn’t know falls back to the default', await p.evaluate(() => document.documentElement.dataset.theme) === 'paper');

  // ---- folds
  await p.goto(BASE + 'settings.html'); await p.waitForSelector('.fa-fold-head');
  const head = (t) => p.locator('.fa-fold-head', { hasText: t }).first();
  const shut = await p.isVisible('#lefty', { strict: true }).catch(() => false) || await p.evaluate(() => getComputedStyle(document.getElementById('remap-a')).visibility === 'visible');
  check('long sections start folded, each with a line about what is inside', !shut && /Right-handed/.test(await head('Controls').innerText()) && /Nothing saved yet|MB|KB|progress/.test(await until(async () => { const t = await head('Saved games').innerText(); return /\n/.test(t) ? t : null; }) || ''));
  await head('Controls').click(); await p.waitForTimeout(350);
  await p.selectOption('#remap-a', 'b');
  check('a tap opens one, and what is in it works', await head('Controls').getAttribute('aria-expanded') === 'true' && await p.inputValue('#remap-b') === 'a');
  await p.reload(); await p.waitForSelector('.fa-fold-head');
  check('…it is still open next time, and the others are not', await head('Controls').getAttribute('aria-expanded') === 'true' && await head('Screen').getAttribute('aria-expanded') === 'false');
  await head('Controls').click(); await p.waitForTimeout(350);
  check('…and folded again it says what was changed', /2 buttons changed/.test(await head('Controls').innerText()));
  await p.evaluate(async () => { const { vault } = await import('/kit/vault.js'); await vault.write('dots', 'keep', `sync.save/slot.${Date.now()}`, { v: 1, data: { score: 3 }, at: Date.now() }); await vault.idle(); });
  await p.reload(); await p.waitForSelector('.fa-fold-head');
  check('a save put aside shows on the closed row', !!await until(async () => /put aside/.test(await head('Saved games').innerText())) && await p.evaluate(() => !!document.querySelector('.fa-fold[data-alert="1"]')));
  check('no errors', !p.errors.length, p.errors.join('; '));
  await b.close();
  done();
})();
