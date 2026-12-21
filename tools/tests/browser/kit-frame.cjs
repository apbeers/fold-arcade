// Contract of the kit's menu frame, notices, text box and Ask, in a real browser on the open Duo, the outer
// screen (with its status bar pill) and a computer: the pause menu and a game's own menu (k.menu, Strumline's)
// are centred on the game screen, big enough to read, with every button clear of the pill and below the status
// bar; they work by touch, mouse, keyboard (arrows, Enter, Esc) and always close (✕, Esc, a tap outside);
// the pause menu has no New game or Adjust split and shows the saved / synced dots; notices sit clear of the pill and fade; the text box keeps
// its send arrow inside and keeps typing from the game; Ask fills the screen with no title bar, its buttons
// clear of the pill, and a swipe closes it. Screenshots: out/kit-frame-<layout>-*.png.
//
//   node tools/tests/browser/kit-frame.cjs       (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, gameReady } = require('../lib/browser.cjs');

const LAYOUTS = [
  ['phone', DUO_OPEN, { duo: true, standalone: true, inner: 869 }],
  ['outer', { width: 466, height: 596 }, { duo: true, standalone: true }],
  ['computer', { width: 1280, height: 800 }, { desktop: true }],
];

// In the page: where a frame's parts are, against the game screen, the status bar and the pill.
const measure = (id) => {
  const root = document.getElementById(id);
  if (!root || root.hidden) return null;
  const R = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
  const split = document.body.dataset.mode === 'split';
  const area = split ? R(document.getElementById('fa-game')) : { x: 0, y: 0, w: innerWidth, h: innerHeight };
  const c = (document.body.dataset.cover || '').split(',').map(Number);
  const cover = c.length === 4 ? { x: c[0], y: c[1], w: c[2], h: c[3] } : null;
  const panel = R(root.querySelector('.fa-frame-panel'));
  const buttons = [...root.querySelectorAll('button, input')].filter((b) => b.offsetParent).map((b) => ({ t: b.textContent.trim() || b.placeholder || b.value, ...R(b), fs: parseFloat(getComputedStyle(b).fontSize) }));
  const hit = (b) => cover && b.x < cover.x + cover.w && b.x + b.w > cover.x && b.y < cover.y + cover.h && b.y + b.h > cover.y;
  const top = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sat')) || 0;
  return {
    area, cover, panel, top,
    off: Math.abs(panel.x + panel.w / 2 - (area.x + area.w / 2)),
    under: buttons.filter(hit).map((b) => b.t),
    labels: buttons.map((b) => b.t),
    font: Math.min(...buttons.filter((b) => !/✕|›|‹/.test(b.t)).map((b) => b.fs)),
    sel: root.querySelector('.fa-frame-item.sel')?.textContent.trim() || '',
  };
};

(async () => {
  const b = await launch();
  for (const [name, vp, o] of LAYOUTS) {
    const { ctx, p } = await page(b, vp, o);
    const desk = !!o.desktop;
    await p.goto(BASE + 'play.html?g=strumline'); await gameReady(p); await p.waitForTimeout(500);
    const shot = (what) => p.screenshot({ path: path.join(OUT, `kit-frame-${name}-${what}.png`) });
    const centre = (sel) => p.evaluate((s) => { const el = [...document.querySelectorAll(s)].find((e) => e.offsetParent); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
    const byText = (id, text) => p.evaluate(([i, t]) => { const el = [...document.querySelectorAll(`#${i} button`)].find((e) => e.offsetParent && e.textContent.trim().startsWith(t)); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, [id, text]);
    const tap = async (pt) => { if (desk) await p.mouse.click(pt.x, pt.y); else await p.touchscreen.tap(pt.x, pt.y); await p.waitForTimeout(250); };
    const hidden = (id) => p.evaluate((i) => !document.getElementById(i) || document.getElementById(i).hidden, id);

    // ---- the pause menu
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    let m = await p.evaluate(measure, 'fa-menu');
    await shot('pause');
    check(`${name}: Esc opens the pause menu on the menu frame`, !!m, m ? '' : 'not shown');
    if (m) {
      check(`${name}: the pause menu is centred on the game screen`, m.off < 6, `off by ${m.off.toFixed(1)} px`);
      check(`${name}: every button is clear of the status bar pill`, !m.under.length, m.under.join(', '));
      check(`${name}: and below the status bar`, m.panel.y >= m.area.y + Math.min(m.top, 60) - 1, `panel at ${Math.round(m.panel.y)}`);
      check(`${name}: big enough to read`, m.font >= (desk ? 18 : 13), `smallest button text ${m.font}px`);
      if (desk) check(`${name}: on a computer it is big`, m.panel.w >= 420 && m.panel.h >= 300, `${Math.round(m.panel.w)}×${Math.round(m.panel.h)}`);
      check(`${name}: Resume, Guide, Ask, Sound and Home; no New game, no Adjust split`, ['Resume', 'Guide', 'Ask', 'Sound', 'Home'].every((t) => m.labels.some((l) => l.startsWith(t))) && !m.labels.some((l) => /New game|Adjust split/.test(l)), m.labels.join(' | '));
      const stat = await p.evaluate(() => [...document.querySelectorAll('#fa-menu .fa-frame-stat')].map((e) => `${e.querySelector('.fa-frame-dot')?.dataset.ok === '1' ? 'green' : 'red'} ${e.textContent.trim()}`));
      check(`${name}: the saved / synced line shows a green dot for this device`, /^green (Saved|Saving)/.test(stat[0] || ''), stat.join(' | '));
      check(`${name}: Resume starts highlighted`, m.sel.startsWith('Resume'), m.sel);
      await p.keyboard.press('ArrowDown'); await p.waitForTimeout(150);
      m = await p.evaluate(measure, 'fa-menu');
      check(`${name}: the arrow keys move the highlight`, m.sel.startsWith('Guide'), m.sel);
      await p.keyboard.press('ArrowUp'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
      check(`${name}: Enter picks (Resume)`, await hidden('fa-menu'));
      // ✕ closes
      await p.keyboard.press('Escape'); await p.waitForTimeout(300);
      await tap(await centre('#fa-menu .fa-frame-close'));
      check(`${name}: ✕ closes it`, await hidden('fa-menu'));
      // a tap outside the panel closes
      await p.keyboard.press('Escape'); await p.waitForTimeout(300);
      m = await p.evaluate(measure, 'fa-menu');
      await tap({ x: m.area.x + 8, y: m.area.y + m.area.h - 8 });
      check(`${name}: a tap outside closes it`, await hidden('fa-menu'));
      if (desk) {
        await p.keyboard.press('Escape'); await p.waitForTimeout(300);
        const sound = await byText('fa-menu', 'Sound');
        await p.mouse.move(sound.x, sound.y); await p.waitForTimeout(150);
        m = await p.evaluate(measure, 'fa-menu');
        check(`${name}: the mouse highlights what it's over`, m.sel.startsWith('Sound'), m.sel);
        await p.keyboard.press('Escape'); await p.waitForTimeout(300);
        check(`${name}: Esc closes it`, await hidden('fa-menu'));
      }
    }

    // ---- a game's own menu (Strumline's, k.menu): the same frame
    await p.keyboard.press('KeyZ'); await p.waitForTimeout(400);        // the title: A (Z) starts
    let g = await p.evaluate(measure, 'fa-frame');
    await shot('game-menu');
    check(`${name}: the game's own menu is the kit's frame`, !!g && g.labels.some((l) => l.startsWith('Play a song')), g ? g.labels.join(' | ') : 'not shown');
    if (g) {
      check(`${name}: centred, buttons clear of the pill`, g.off < 6 && !g.under.length, `off ${g.off.toFixed(1)}, under: ${g.under.join(', ')}`);
      const diff0 = await p.evaluate(async () => (await import('/games/strumline/game.js'))._debug.s.opts.diff);
      const val = await p.evaluate(() => { const v = [...document.querySelectorAll('#fa-frame .fa-frame-value')].find((e) => e.offsetParent); const r = v.getBoundingClientRect(); return { x: r.x + r.width * 0.85, y: r.y + r.height / 2 }; });
      await tap(val);
      const diff1 = await p.evaluate(async () => (await import('/games/strumline/game.js'))._debug.s.opts.diff);
      check(`${name}: a tap on a setting's right side steps it on`, diff1 === (diff0 + 1) % 3, `${diff0} → ${diff1}`);
      await tap(await byText('fa-frame', 'How to play'));
      g = await p.evaluate(measure, 'fa-frame');
      check(`${name}: a button opens its page`, await p.evaluate(() => document.querySelector('#fa-frame .fa-frame-title')?.textContent === 'How to play'));
      await tap(await centre('#fa-frame .fa-frame-close'));
      check(`${name}: ✕ goes back a page`, await p.evaluate(() => document.querySelector('#fa-frame .fa-frame-title')?.textContent === 'Strumline'));
      await p.keyboard.press('Escape'); await p.waitForTimeout(300);
      const screen = await p.evaluate(async () => (await import('/games/strumline/game.js'))._debug.s.screen);
      check(`${name}: Esc goes back too (the menu closes to the title)`, screen === 'title' && await hidden('fa-frame') && await hidden('fa-menu'), screen);
    }

    // ---- notices: one place, clear of the pill, fading
    await p.evaluate(async () => { const n = await import('/kit/notice.js'); n.notice('Saved', { tone: 'ok', ms: 900 }); n.notice('You’re offline', { tone: 'warn', ms: 900 }); });
    await p.waitForTimeout(200);
    const nt = await p.evaluate(() => {
      const els = [...document.querySelectorAll('#fa-notices .fa-notice')].filter((e) => !e.hidden);
      const c = (document.body.dataset.cover || '').split(',').map(Number);
      return { n: els.length, text: els.map((e) => e.textContent).join(' | '), under: els.some((e) => { const r = e.getBoundingClientRect(); return c.length === 4 && r.x < c[0] + c[2] && r.right > c[0] && r.y < c[1] + c[3] && r.bottom > c[1]; }) };
    });
    await shot('notices');
    check(`${name}: notices show, one style, clear of the pill`, nt.n === 2 && /Saved/.test(nt.text) && !nt.under, JSON.stringify(nt));
    await p.waitForTimeout(1400);
    check(`${name}: notices fade by themselves`, await p.evaluate(() => ![...document.querySelectorAll('#fa-notices .fa-notice')].some((e) => !e.hidden)));

    // ---- the text box: rounded, the send arrow inside, typing never reaches the game
    const tb = await p.evaluate(async () => {
      const { createTextBox } = await import('/kit/textbox.js');
      let sent = null;
      const box = createTextBox({ placeholder: 'Name your world', onSend: (v) => { sent = v; } });
      Object.assign(box.el.style, { position: 'fixed', left: '20px', top: '50%', width: '280px', zIndex: 99999 });
      document.body.append(box.el);
      window.__tb = { box, sent: () => sent };
      const f = box.el.getBoundingClientRect(), s = box.el.querySelector('button').getBoundingClientRect();
      return { inside: s.x >= f.x && s.right <= f.right && s.y >= f.y && s.bottom <= f.bottom, round: parseFloat(getComputedStyle(box.el).borderTopLeftRadius) >= 12 };
    });
    await p.click('.fa-textbox input');
    await p.keyboard.type('Hollow Tarn'); await p.keyboard.press('Enter'); await p.waitForTimeout(100);
    const typed = await p.evaluate(() => window.__tb.sent());
    check(`${name}: the text box is rounded with its send arrow inside`, tb.inside && tb.round, JSON.stringify(tb));
    check(`${name}: Enter sends what was typed`, typed === 'Hollow Tarn', typed);
    await p.evaluate(() => window.__tb.box.el.remove());

    // ---- Ask: the whole screen, no title bar, every button clear of the pill, swiped away
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    if (!(await hidden('fa-frame'))) { await p.keyboard.press('Escape'); await p.waitForTimeout(300); }
    if (await hidden('fa-menu')) { await p.keyboard.press('Escape'); await p.waitForTimeout(300); }
    await tap(await byText('fa-menu', 'Ask'));
    await p.waitForTimeout(400);
    const ask = await p.evaluate(() => {
      const el = document.getElementById('fa-chat');
      if (!el || el.hidden) return null;
      const r = el.getBoundingClientRect();
      const c = (document.body.dataset.cover || '').split(',').map(Number);
      const btns = [...el.querySelectorAll('button')].filter((x) => x.offsetParent).map((x) => { const q = x.getBoundingClientRect(); return { t: x.getAttribute('aria-label') || x.textContent, x: q.x, y: q.y, r: q.right, b: q.bottom }; });
      const form = el.querySelector('.fa-textbox').getBoundingClientRect(), send = el.querySelector('.fa-chat-send').getBoundingClientRect();
      return {
        full: r.x <= 1 && r.y <= 1 && r.width >= innerWidth - 2 && r.height >= innerHeight - 2,
        under: btns.filter((q) => c.length === 4 && q.x < c[0] + c[2] && q.r > c[0] && q.y < c[1] + c[3] && q.b > c[1]).map((q) => q.t),
        titleBar: /Qwen|WebLLM|model/i.test([...el.querySelectorAll('.fa-chat-bar, .fa-help-title')].filter((x) => x.offsetParent).map((x) => x.textContent).join(' ')),
        sendInside: send.x >= form.x && send.right <= form.right,
      };
    });
    await shot('ask');
    check(`${name}: Ask opens over the whole screen`, !!ask && ask.full, JSON.stringify(ask));
    if (ask) {
      check(`${name}: Ask has no title bar with the model's name`, !ask.titleBar);
      check(`${name}: every Ask button is clear of the pill`, !ask.under.length, ask.under.join(', '));
      check(`${name}: Ask's text box has its send arrow inside`, ask.sendInside);
      if (!desk) {
        const W = vp.width;
        const cdp = await ctx.newCDPSession(p);
        const t = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
        await t('touchStart', [{ x: W * 0.3, y: 120 }]);
        for (let i = 1; i <= 10; i++) { await t('touchMove', [{ x: W * 0.3 + i * 30, y: 125 }]); await p.waitForTimeout(16); }
        await t('touchEnd', []); await p.waitForTimeout(500);
        check(`${name}: a swipe closes Ask`, await hidden('fa-chat'));
      } else {
        await p.keyboard.press('Escape'); await p.waitForTimeout(300);
        check(`${name}: Esc closes Ask`, await hidden('fa-chat'));
      }
    }
    check(`${name}: no errors`, !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }
  await b.close();
  done();
})();
