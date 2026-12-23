// Folding and unfolding the iPhone Duo, in the orders and with the in-between sizes iOS fires: after every
// sequence the screen must look exactly as a cold start at the final size does (so no history matters), the
// controller must reach the bottom edge of the layout, and no menu may be cut off (Cragmoor's main menu, another
// game's menu, the pause menu), also when the stylesheet comes late on a cold start.
// Screenshots (cold closed, open, closed again; the main menu, the pause menu, the Share screen) go to tools/tests/out/folds-*.png.
//
//   node tools/tests/browser/layout-folds.cjs      (server: tools/test-server.sh start)

const { BASE, OUT, launch, page, check, done, until, gameReady, frame, drawn } = require('../lib/browser.cjs');

const CLOSED = { width: 466, height: 596 };      // the closed Duo's installed app (the status bar short)
const CLOSED_FULL = { width: 466, height: 678 }; // ... as it first starts, and as the whole screen
const OPEN = { width: 669, height: 869 };        // the open Duo's installed app (the status bar short)
const O = { duo: true, standalone: true };
const SERVER = '&server=' + encodeURIComponent('http://127.0.0.1:59999');
const sz = (v) => `${v.width}x${v.height}`;

// What's on screen: where the game, controller and hinge are, and the menu (if one is up): the kit's panel, or
// Cragmoor's own, drawn on the game's canvas (the box round all its text).
const snap = async (p) => {
  const s = await snapDom(p);
  if (s.menu || !/[?&]g=cragmoor/.test(p.url())) return s;
  const { texts } = await drawn(p);
  if (!texts.length) return s;
  const rect = [Math.min(...texts.map((q) => q.x)), Math.min(...texts.map((q) => q.y)), Math.max(...texts.map((q) => q.x + q.w)), Math.max(...texts.map((q) => q.y + q.h))].map(Math.round);
  s.menu = { id: 'cragmoor', rect, fs: Math.round((s.game[2] - s.game[0]) / 320 * 10) / 10, over: 0, labels: texts.length };
  return s;
};
const snapDom = (p) => p.evaluate(() => {
  const r = (el) => { if (!el || el.hidden) return null; const b = el.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round); };
  const frame = [...document.querySelectorAll('.fa-frame')].find((e) => !e.hidden);
  const pan = frame?.querySelector('.fa-frame-panel');
  const bodyH = parseFloat(document.body.style.height) || 0;
  return {
    inner: [innerWidth, innerHeight], layoutBottom: Math.max(innerHeight, bodyH), mode: document.body.dataset.mode, screen: document.body.dataset.screen,
    game: r(document.getElementById('fa-game')), pad: r(document.getElementById('fa-pad')), hinge: r(document.getElementById('fa-hinge')),
    menu: pan ? { id: frame.id, rect: r(pan), fs: Math.round(parseFloat(frame.style.getPropertyValue('--fa-fs')) * 10) / 10, over: pan.scrollHeight - pan.clientHeight } : null,
  };
});
const sameLayout = (a, b) => JSON.stringify([a.mode, a.screen, a.game, a.pad, a.hinge, a.layoutBottom]) === JSON.stringify([b.mode, b.screen, b.game, b.pad, b.hinge, b.layoutBottom]);
const sameMenu = (a, b) => !!a.menu && !!b.menu && a.menu.id === b.menu.id && JSON.stringify([a.menu.rect, a.menu.fs]) === JSON.stringify([b.menu.rect, b.menu.fs]);
const reachesBottom = (s) => !!s.pad && Math.abs(s.pad[3] - s.layoutBottom) <= 1;
const notCut = (s) => !!s.menu && s.menu.over <= 1 && s.menu.rect[1] >= s.game[1] - 1 && s.menu.rect[3] <= s.game[3] + 1 && s.menu.rect[0] >= s.game[0] - 1 && s.menu.rect[2] <= s.game[2] + 1;

// iOS reports innerHeight late: a page whose innerHeight we can hold at a stale value for a while.
const lagInit = () => { const d = Object.getOwnPropertyDescriptor(window, 'innerHeight'); const real = d?.get ? () => d.get.call(window) : () => d.value;
  Object.defineProperty(window, 'innerHeight', { get() { return window.__lag != null ? window.__lag : real(); }, configurable: true }); };

async function open(browser(game), game, vp, { prep, late, query = '' } = {}) {
  const { ctx, p } = await page(b, vp, { ...O, fast3d: game === 'cragmoor', draws: game === 'cragmoor' ? 'asked' : undefined });
  await p.clock.install();
  await ctx.addInitScript(lagInit);
  if (late) await p.route('**/kit/frame.css', async (r) => { await new Promise((x) => setTimeout(x, late)); r.continue(); });
  if (prep) await prep(p);
  await p.goto(BASE + `play.html?g=${game}${query}`);
  return { ctx, p };
}
// The page's clock moved on ms at once, the timers due by then run (a layout settles over a second), then a few real frames
const settle = async (p, ms = 1500) => { await frame(p); await p.clock.fastForward(ms); for (let i = 0; i < 4; i++) await frame(p); };
const fire = (p, what) => p.evaluate((what) => {
  if (what === 'resize') dispatchEvent(new Event('resize'));
  if (what === 'orientation') dispatchEvent(new Event('orientationchange'));
  if (what === 'vv') visualViewport?.dispatchEvent(new Event('resize'));
  if (what === 'focus') dispatchEvent(new Event('focus'));
  if (what === 'pageshow') dispatchEvent(new Event('pageshow'));
}, what);

// The sequences: each ends at a size; the page must then look like a cold start at that size.
const SEQUENCES = {
  'cold start: opens at 678 tall, settles to 596 a moment later': async (p) => { await p.setViewportSize(CLOSED); },
  'closed, open, closed': async (p) => { await p.setViewportSize(OPEN); await settle(p); await p.setViewportSize(CLOSED); },
  'closed, open, closed, open, closed': async (p) => {
    for (const v of [OPEN, CLOSED, OPEN, CLOSED]) { await p.setViewportSize(v); await settle(p, 700); }
  },
  'fold closed with innerHeight stale (still the open one) for a moment': async (p) => {
    await p.setViewportSize(OPEN); await settle(p);
    await p.evaluate(() => { window.__lag = 869; });
    await p.setViewportSize(CLOSED); await fire(p, 'resize'); await settle(p, 250);
    await p.evaluate(() => { window.__lag = null; }); await fire(p, 'resize');
  },
  'unfold with innerHeight stale (still the closed one), then caught up': async (p) => {
    await p.setViewportSize(CLOSED); await settle(p);
    await p.evaluate(() => { window.__lag = 596; });
    await p.setViewportSize(OPEN); await fire(p, 'orientation'); await settle(p, 300);
    await p.evaluate(() => { window.__lag = null; }); await fire(p, 'vv');
  },
  'events one by one with in-between sizes (orientationchange, then resize, then visualViewport)': async (p) => {
    await p.setViewportSize(OPEN); await settle(p);
    await fire(p, 'orientation');
    await p.setViewportSize({ width: 466, height: 869 }); await settle(p, 70); await fire(p, 'resize');
    await p.setViewportSize({ width: 466, height: 700 }); await settle(p, 120); await fire(p, 'vv');
    await p.setViewportSize(CLOSED); await settle(p, 60); await fire(p, 'focus'); await fire(p, 'pageshow');
  },
  'closed at the whole screen (no home indicator), then folded open and back': async (p) => {
    await p.setViewportSize(OPEN); await settle(p); await p.setViewportSize(CLOSED_FULL);
  },
};
const FINAL = { 'unfold with innerHeight stale (still the closed one), then caught up': OPEN, 'cold start: opens at 678 tall, settles to 596 a moment later': CLOSED, 'closed at the whole screen (no home indicator), then folded open and back': CLOSED_FULL };
const finalOf = (name) => FINAL[name] || CLOSED;

(async () => {
  const b3 = await launch({ gl: true }), flat = await launch();      // (the 2D games without software WebGL: quicker)
  const browser = (game) => (game === 'cragmoor' ? b3 : flat);
  const cold = new Map();     // final size -> {game: snapshot} of a cold start there
  const coldAt = async (game, vp, after, query = '') => {
    const key = `${game}${sz(vp)}${after ? '+' + after.name : ''}`;
    if (!cold.has(key)) {
      const { ctx, p } = await open(browser(game), game, vp, { query });
      await gameReady(p, 60000); await settle(p, 2000);
      if (after) await after(p);
      cold.set(key, await snap(p));
      await ctx.close();
    }
    return cold.get(key);
  };
  const pauseOpen = async (p) => { await p.keyboard.press('Escape'); await settle(p, 600); };
  Object.defineProperty(pauseOpen, 'name', { value: 'pause' });

  // 1. Cragmoor's main menu (its own menu, up at the start), through every sequence: the cold start in a page of its
  // own, the rest one after another in one (what came before must not matter, so starting afresh each time shows less)
  let one = null;
  for (const [name, seq] of Object.entries(SEQUENCES)) {
    const start = name.startsWith('cold') ? CLOSED_FULL : CLOSED;
    if (!one) { one = await open(b3, 'cragmoor', start); await gameReady(one.p, 60000); one.once = start !== CLOSED; } else await one.p.setViewportSize(start);
    const { p } = one, before = p.errors.length;
    await settle(p, 1200);
    await seq(p); await settle(p, 1800);
    const got = await snap(p), want = await coldAt('cragmoor', finalOf(name));
    check(`Cragmoor menu, ${name}: same as a cold start at ${sz(finalOf(name))}`, sameLayout(got, want) && sameMenu(got, want), JSON.stringify({ got, want }));
    check(`Cragmoor menu, ${name}: menu not cut off, controller reaches the bottom`, notCut(got) && reachesBottom(got), JSON.stringify(got));
    check(`Cragmoor menu, ${name}: no errors`, p.errors.length === before, p.errors.join('; '));
    if (one.once) { await one.ctx.close(); one = null; }
  }
  await one.ctx.close();

  // 2. the stylesheet arriving late on a cold start (the first fit measured an unstyled panel)
  {
    const { ctx, p } = await open(b3, 'cragmoor', CLOSED, { late: 2500 });
    await gameReady(p, 60000); await settle(p, 800);
    await until(() => p.evaluate(() => !!document.querySelector('link[data-fa-frame]')?.sheet), 10000, 200); await settle(p, 800);
    const got = await snap(p), want = await coldAt('cragmoor', CLOSED);
    check('Cragmoor menu, stylesheet late: fits once it arrives, as a cold start does', notCut(got) && sameMenu(got, want), JSON.stringify({ got: got.menu, want: want.menu }));
    await ctx.close();
  }

  // 3. screenshots: cold closed, open, closed again; main menu, pause menu, Share screen
  {
    const { ctx, p } = await open(b3, 'cragmoor', CLOSED_FULL);
    await gameReady(p, 60000); await settle(p, 500); await p.setViewportSize(CLOSED); await settle(p, 1500);
    await p.screenshot({ path: `${OUT}/folds-menu-1-closed-cold.png` });
    await p.setViewportSize(OPEN); await settle(p); await p.screenshot({ path: `${OUT}/folds-menu-2-open.png` });
    await p.setViewportSize(CLOSED); await settle(p); await p.screenshot({ path: `${OUT}/folds-menu-3-closed-again.png` });
    await ctx.close();
  }
  for (const game of ['snake', 'trucks']) {
    // 4. the pause menu and a game's own menu, on every size, and the Share screen
    const { ctx, p } = await open(browser(game), game, CLOSED_FULL, { query: SERVER });   // (a server address with no platform server behind it: the menu offers Scan code)
    await gameReady(p, 30000); await settle(p, 800);
    if (game === 'trucks') {
      const s0 = await snap(p);
      check(`trucks: its own menu (if any) fits at the cold closed size`, !s0.menu || notCut(s0), JSON.stringify(s0.menu));
    }
    await pauseOpen(p);
    for (const [label, vp] of [['closed-cold', CLOSED], ['open', OPEN], ['closed-again', CLOSED], ['open-again', OPEN], ['closed-final', CLOSED]]) {
      await p.setViewportSize(vp); await settle(p, 1800);
      let s = await snap(p);
      if (!s.menu) { await pauseOpen(p); s = await snap(p); }       // (folding paused it; or a key closed it)
      check(`${game} pause menu, ${label}: fits, controller reaches the bottom`, notCut(s) && reachesBottom(s), JSON.stringify(s));
      if (game === 'snake') {
        await p.screenshot({ path: `${OUT}/folds-pause-${label}.png` });
        const ref = await coldAt('snake', vp, pauseOpen, SERVER);
        check(`snake pause menu, ${label}: same as a cold start at ${sz(vp)}`, sameLayout(s, ref) && sameMenu(s, ref), JSON.stringify({ s: s.menu, ref: ref.menu }));
      }
    }
    if (game === 'snake') {
      for (const [label, vp] of [['closed', CLOSED], ['open', OPEN], ['closed-again', CLOSED]]) {
        await p.setViewportSize(vp); await settle(p, 1500);
        if (!(await snap(p)).menu) await pauseOpen(p);
        const my = p.locator('#fa-menu .fa-frame-item', { hasText: 'Scan code' }).first();
        check(`share screen, ${label}: the pause menu offers Scan code`, (await my.count()) > 0);
        if (await my.count()) { await my.click(); await settle(p, 1200); }
        const s = await snap(p);
        await p.screenshot({ path: `${OUT}/folds-share-${label}.png` });
        const share = await p.evaluate(() => { const e = document.querySelector('.fa-share:not([hidden]) .fa-sh-panel'); if (!e) return null; const b = e.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right), innerW: innerWidth, layoutBottom: Math.max(innerHeight, parseFloat(document.body.style.height) || 0) }; });
        check(`share screen, ${label}: opens, on screen, controller reaches the bottom`, reachesBottom(s) && !!share && share.left >= -1 && share.right <= share.innerW + 1 && share.top >= -1 && share.bottom <= share.layoutBottom + 1, JSON.stringify(share));
        await p.keyboard.press('Escape'); await settle(p, 400);
      }
    }
    const errs = p.errors.filter((e) => !/Failed to load resource/.test(e));   // (the server address above refuses: those are the only ones expected)
    check(`${game}: no errors`, !errs.length, errs.join('; '));
    await ctx.close();
  }
  await b3.close(); await flat.close();
  done();
})();
