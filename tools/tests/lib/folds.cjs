// Folding, unfolding and turning a phone in iOS's odd orders, for the layout tests (kit/layout.js): what is on screen
// (snap), the sequences, and whether a menu is cut off. The page's clock is a stand-in, so a layout that settles over a
// second is a moment here.
const { drawn, page, frame } = require('./browser.cjs');

const CLOSED = { width: 466, height: 596 };      // the closed Duo's installed app (the status bar short)
const CLOSED_FULL = { width: 466, height: 678 }; // ... as it first starts, and as the whole screen
const OPEN = { width: 669, height: 869 };        // the open Duo's installed app (the status bar short)
const O = { duo: true, standalone: true };
const SERVER = '&server=' + encodeURIComponent('http://127.0.0.1:59999');
const sz = (v) => `${v.width}x${v.height}`;

// What's on screen: where the game, controller and hinge are, and the menu (if one is up): the kit's panel, or
// a game's own, drawn on its canvas (open's ownMenu: the box round all its text).
const snap = async (p) => {
  const s = await snapDom(p);
  if (s.menu || !p.ownMenu) return s;
  const { texts } = await drawn(p);
  if (!texts.length) return s;
  const rect = [Math.min(...texts.map((q) => q.x)), Math.min(...texts.map((q) => q.y)), Math.max(...texts.map((q) => q.x + q.w)), Math.max(...texts.map((q) => q.y + q.h))].map(Math.round);
  s.menu = { id: 'own', rect, fs: Math.round((s.game[2] - s.game[0]) / 320 * 10) / 10, over: 0, labels: texts.length };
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

async function open(base, b, game, vp, { prep, late, query = '', ownMenu = false, ...o } = {}) {
  const { ctx, p } = await page(b, vp, { ...O, ...o });
  p.ownMenu = ownMenu;
  await p.clock.install();
  await ctx.addInitScript(lagInit);
  if (late) await p.route('**/kit/frame.css', async (r) => { await new Promise((x) => setTimeout(x, late)); r.continue(); });
  if (prep) await prep(p);
  await p.goto(base + `play.html?g=${game}${query}`);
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


module.exports = { CLOSED, CLOSED_FULL, OPEN, O, SERVER, sz, snap, sameLayout, sameMenu, reachesBottom, notCut, open, settle, fire, SEQUENCES, finalOf };
