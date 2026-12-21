// Contract of kit/ui.js (k.ui), in plain Node with a canvas that records what is drawn: text keeps below
// k.insetTop (the status bar) and left of k.hudRight; the HUD's three slots and their colours; panels dim the
// screen under the HUD line and blink their flashing lines; menus beside the outer screen's status bar are
// scaled to fit and pointer points map back the same way, and are left alone where nothing covers the screen.
//
//   node tools/tests/bots/kit-ui.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { createUI } from '../../../kit/ui.js';

function recorder() {
  const log = [];
  const ctx = { log, fillText: (s, x, y) => log.push({ s, x, y, color: ctx.fillStyle, align: ctx.textAlign }), fillRect: (...r) => log.push({ rect: r, color: ctx.fillStyle }),
    save() { log.push('save'); }, restore() { log.push('restore'); }, transform: (...m) => log.push({ m }) };
  return ctx;
}
const k = { width: 320, height: 225, insetTop: 40, hudRight: 320, cover: null, time: 0 };
const ui = createUI(k);

{
  const ctx = recorder();
  ui.hud(ctx, { left: 'SCORE 5', center: 'LEVEL 2', right: ['♥♥', '#ff5d73'] });
  const [l, c, r] = ctx.log;
  check('the HUD line sits just below the status bar', l.y === k.insetTop + 9 && ui.hudY() === 49, `y ${l.y}`);
  check('HUD: left, centre and right slots, each aligned to its side', l.s === 'SCORE 5' && l.align === 'left' && c.x === 160 && c.align === 'center' && r.x === 312 && r.align === 'right', JSON.stringify(ctx.log));
  check('a [text, colour] item draws in its colour', r.color === '#ff5d73');
  k.hudRight = 234;
  const ctx2 = recorder(); ui.hud(ctx2, { right: 'X' });
  check('the right slot moves left of a status bar in the corner (k.hudRight)', ctx2.log[0].x === 226, `x ${ctx2.log[0].x}`);
  k.hudRight = 320;
}
{
  const ctx = recorder();
  k.time = 0.1;
  ui.panel(ctx, { title: 'GAME OVER', lines: ['SCORE 1', ['PRESS A', '#fff', true]] });
  const dim = ctx.log[0], texts = ctx.log.filter((e) => e.s);
  check('a panel dims the screen below the HUD line', dim.rect && dim.rect[1] >= ui.hudY() && dim.rect[3] === k.height - dim.rect[1], JSON.stringify(dim));
  check('a panel draws its title and lines, all below the status bar', texts.map((t) => t.s).join() === 'GAME OVER,SCORE 1,PRESS A' && texts.every((t) => t.y > k.insetTop), JSON.stringify(texts.map((t) => t.y)));
  k.time = 0.6;
  const ctx2 = recorder(); ui.panel(ctx2, { title: 'T', lines: [['PRESS A', '#fff', true]] });
  check('a flashing line blinks (shown half the time)', !ctx2.log.some((e) => e.s === 'PRESS A') && ui.blink() === false);
}
{
  check('no cover: menus are drawn as they are', ui.menuFit() === null && ui.menuPoint({ x: 5, y: 6 }).x === 5);
  const ctx = recorder(); let drew = false;
  ui.fitMenu(ctx, () => { drew = true; });
  check('…and fitMenu just draws', drew && !ctx.log.length);
  k.cover = { x: 260, y: 0, w: 60, h: 120 };   // the outer screen's status bar, top right, full height of the menu
  const f = ui.menuFit();
  check('a status bar down the right: the menu is scaled to fit beside it', f && f.s < 1 && f.ox >= 0 && 320 * f.s + f.ox <= 260 + 1e-9, JSON.stringify(f));
  const ctx2 = recorder(); ui.fitMenu(ctx2, () => ctx2.log.push('menu'));
  check('fitMenu draws inside save/transform/restore', ctx2.log[0] === 'save' && ctx2.log[1].m && ctx2.log[2] === 'menu' && ctx2.log[3] === 'restore');
  const p = { x: 100, y: 120, start: { x: 50, y: 60 } };
  const q = ui.menuPoint(p);
  const back = (v, o) => v * f.s + o;
  check('menuPoint maps a tap back into menu coordinates (start point too)', Math.abs(back(q.x, f.ox) - 100) < 1e-9 && Math.abs(back(q.y, f.oy) - 120) < 1e-9 && Math.abs(back(q.start.x, f.ox) - 50) < 1e-9, JSON.stringify(q));
  k.cover = null;
}

done();
