// A game that breaks (kit.js, "a game that breaks"): thrown errors at start, in every step, in every picture, or
// a game whose code can't be loaded, never leave a black or frozen screen. A page says so, with Try again and
// Home, by touch and keys; it's noted for Copy report once; the last save stays as it was. One bad frame doesn't
// stop a game.
//
//   node tools/tests/browser/kit-crash.cjs       (server: tools/test-server.sh start)

const { BASE, DUO_OPEN, launch, page, menu, check, done, until, frame, gameReady, savedGame } = require('../lib/browser.cjs');

// A tiny game standing in for Snake's file; `bad` says where it throws.
const source = (bad) => `
  let n = 0, draws = 0;
  const bad = ${JSON.stringify(bad)};
  export default {
    title: 'Snake', pad: 'dpad-ab', saveVersion: 1,
    init() { if (bad === 'init') throw new Error('broken at start'); },
    update() { n++; if ((bad === 'update' && n > 90) || (bad === 'once' && n === 30)) throw new Error('broken step'); },
    draw(ctx) { draws++; window.__draws = draws; ctx.save(); if (bad === 'draw' && draws > 20) throw new Error('broken picture'); ctx.restore(); ctx.fillStyle = '#0f0'; ctx.fillRect(0, 0, 320, 225); },
    save() { return { n }; }, load(d) { n = 0; window.__loaded = d; },
    resumePlaying: true,
  };
  export const _debug = { state: {} };`;

(async () => {
  const b = await launch();
  const open = async (bad) => {
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
    let now = bad;
    await ctx.route('**/games/snake/game.js*', (r) => (now === 'gone' ? r.abort() : r.fulfill({ contentType: 'text/javascript', body: source(now) })));
    return { ctx, p, become: (v) => { now = v; } };
  };
  const problems = (p) => p.evaluate(async () => (await import('./kit/problems.js')).problemLog().map((x) => x.text));
  const shown = (p, ms = 8000) => until(async () => { const m = await menu(p); return /Try again/.test(m) && /Home/.test(m) ? m : null; }, ms);

  for (const [bad, what, words, says] of [['init', 'at start', /couldn.t start/, /broken at start/], ['update', 'in every step', /stopped working/, /broken step/], ['draw', 'in every picture', /stopped working/, /broken picture/], ['gone', 'because its code won’t load', /couldn.t start[^]*connection/, /import|module/i]]) {
    const { ctx, p, become } = await open(bad);
    await p.goto(BASE + 'play.html?g=snake');
    const m = await shown(p);
    check(`a game that breaks ${what}: a page says so, with Try again and Home`, !!m && words.test(m), m || await menu(p).catch((e) => e.message.slice(0, 80)));
    if (m) {
      await p.waitForTimeout(150); await p.screenshot({ path: `tools/tests/out/crash-${bad}.png` });
      const log = await problems(p);
      check(`…noted once for Copy report (${bad})`, log.length === 1 && says.test(log[0]), JSON.stringify(log));
      if (bad === 'update') {
        await p.keyboard.press('Escape'); await frame(p); await p.keyboard.press('KeyX'); await frame(p);
        check('…and Escape or B never closes it back to the broken game', !!(await shown(p, 3000)));
      }
      become('fine');
      if (bad === 'init') await p.keyboard.press('Enter'); else await p.click('#fa-menu button:has-text("Try again")');
      check(`…Try again starts it afresh (${bad})`, !!(await until(() => p.evaluate(() => window.__draws > 5 && document.getElementById('fa-menu').hidden), 8000)));
    }
    await ctx.close();
  }

  // the last good save stays, and Home goes home
  {
    const { ctx, p, become } = await open('fine');
    await p.goto(BASE + 'play.html?g=snake&autosave=1'); await gameReady(p);
    const good = await until(() => savedGame(p, 'snake'), 8000);
    become('update');
    await p.goto(BASE + 'play.html?g=snake'); await shown(p);
    const before = await savedGame(p, 'snake');
    await p.evaluate(() => dispatchEvent(new Event('pagehide'))); await p.waitForTimeout(300);
    check('a broken game no longer saves over its last good save', !!good && !!before && (await savedGame(p, 'snake')) === before, `${good} / ${before}`);
    await p.click('#fa-menu button:has-text("Home")').catch(() => {});
    check('Home goes to the home screen', !!(await until(() => p.evaluate(() => !!document.getElementById('games')), 8000)));
    await ctx.close();
  }

  // one bad step
  {
    const { ctx, p } = await open('once');
    await p.goto(BASE + 'play.html?g=snake'); await gameReady(p);
    await until(async () => (await problems(p)).length, 8000);
    const at = await p.evaluate(() => window.__draws);
    check('one bad step is noted and the game plays on', /broken step/.test((await problems(p)).join()) && !!(await until(() => p.evaluate((at) => window.__draws > at + 30, at), 8000)) && (await menu(p)) === 'closed');
    await ctx.close();
  }
  await b.close();
  done();
})();
