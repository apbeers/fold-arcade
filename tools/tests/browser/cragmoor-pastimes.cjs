// Cragmoor's pastimes screens in a real browser (games/cragmoor/pastimes/), on the open Duo and an upright
// phone: the travel screen (a tap picks a waystone, Travel takes you there; ▼ and B by controller), the
// noticeboard (L/R and a tap change page, ✕ closes), the kitchen (A cooks, the recipe book's page, a tap
// outside closes) and the Skills page (the Bag's Skills button, B closes). Each screen has its ✕ in view
// below the status bar. No page errors. Screenshots in tools/tests/out/cragmoor-pastimes-*.png.
//
//   node tools/tests/browser/cragmoor-pastimes.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, press, until } = require('../lib/browser.cjs');

const PHONES = [['Duo', DUO_OPEN, { duo: true, standalone: true, inner: 869, fast3d: true }], ['upright phone', { width: 393, height: 659 }, { fast3d: true }]];

(async () => {
  const b = await launch();
  for (const [name, view, opts] of PHONES) {
    const { ctx, p } = await page(b, view, opts);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.stack || e.message));
    const dbg = (src) => p.evaluate(async (s) => {
      const m = await import('/games/cragmoor/game.js');
      try { return await new Function('d', s)(m._debug); } catch (e) { return `error: ${e.message}`; }
    }, src);
    const tag = name === 'Duo' ? 'duo' : 'phone';
    await p.goto(BASE + 'play.html?g=cragmoor');
    await until(() => dbg('return d.world.chunks.size >= 9'), 20000);
    // Singleplayer, then Create New World straight (the base game: every system on, as these checks need), pressed
    // again if the menu wasn't listening yet; the preset page is skipped by going to Create New World directly
    for (let i = 0; i < 8 && (await dbg("return d.S?.phase ?? 'title'")) === 'title'; i++) {
      if ((await dbg('return d.home.page')) === 'preset') await dbg('d.homePage("create")');
      await press(p, 'z'); await until(() => dbg("return (d.S?.phase ?? 'title') !== 'title' || d.home.page !== 'main'"), 1500);
    }
    check(`${name}: a new world starts`, await until(() => dbg("return !d.S.player.frozen && d.S.phase === 'play'"), 30000));
    const cdp = await ctx.newCDPSession(p);
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    const canvas = await until(() => p.evaluate(() => { const c = [...document.querySelectorAll('#fa-game canvas')].find((x) => !x.classList.contains('fa-gl')); if (!c) return null; const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, s: r.width / 320 }; }), 5000);
    if (!canvas) console.log('no canvas:', await p.evaluate(() => document.body.innerHTML.slice(0, 400)));
    const tapGame = async (gx, gy) => {
      const pt = { x: canvas.x + gx * canvas.s, y: canvas.y + gy * canvas.s };
      await touch('touchStart', [pt]); await p.waitForTimeout(120); await touch('touchEnd', []); await p.waitForTimeout(400);
    };
    const shot = (n) => p.screenshot({ path: path.join(OUT, `cragmoor-pastimes-${tag}-${n}.png`), clip: { x: canvas.x, y: canvas.y, width: 320 * canvas.s, height: 225 * canvas.s } });
    const screen = () => dbg('return d.S.ui ? d.S.ui.screen : null');
    const lay = () => dbg('return d.pastimes.panelLayout(d.S)');
    const closeVisible = (l) => l && l.close.y > 40 && l.close.y < 60 && l.close.x < 320;

    // ---------------------------------------------------------------- travel
    await dbg(`const P = d.S.player, x = Math.floor(P.x), z = Math.floor(P.z);
      d.S.creative = true;
      const far = d.pastimes.travel.addStone(x + 60, Math.floor(P.y), z, 'Far Waystone');
      d.pastimes.travel.attune(far);
      d.pastimes.travel.attune(d.pastimes.travel.addStone(x + 2, Math.floor(P.y), z, 'Home Waystone'));
      d.world.set(x + 60, Math.floor(P.y), z, 360); d.world.set(x + 2, Math.floor(P.y), z, 360);   // (their blocks: the host forgets a stone whose block is gone)
      d.pastimes.openTravel(); return true;`);
    let l = await lay();
    check(`${name}: the travel screen opens with the other waystone and a ✕ in view`, (await screen()) === 'travel' && l.rows.some((r) => r.label === 'Far Waystone') && closeVisible(l), JSON.stringify(l));
    await shot('travel');
    await press(p, 'ArrowDown');
    check(`${name}: ▼ moves from the list to the buttons`, await until(async () => (await lay()).cursor === 1, 2000));
    await press(p, 'x');
    check(`${name}: B closes it`, await until(async () => (await screen()) === null, 2000));
    await dbg('d.pastimes.openTravel(); d.S.ui.cursor = 1; return true');   // (on the buttons: a tap on the row picks it)
    l = await lay();
    const row = l.rows.find((r) => r.label === 'Far Waystone');
    await tapGame(row.x, row.y);
    check(`${name}: a tap picks the waystone`, (await lay())?.cursor === 0);
    const btn = (await lay()).buttons.find((x) => x.label === 'Travel');
    await tapGame(btn.x, btn.y);
    check(`${name}: tapping the waystone, then Travel, takes you there`, await until(() => dbg('const P = d.S.player; return !d.S.ui && Math.abs(P.x - (Math.floor(P.x) + 0.5)) < 1 && d.pastimes.travel.stats.travels >= 1'), 4000), JSON.stringify(await dbg('return [d.S.ui?.screen, d.pastimes.travel.stats, d.S.player.x]')));

    // ---------------------------------------------------------------- the noticeboard
    await dbg(`const P = d.S.player, key = 'test:town';
      d.talk.TK.towns[key] = { n: 'Testbury', x: Math.round(P.x), z: Math.round(P.z), era: '', seen: d.talk.now(), p: { 1: ['Merit', 'farmer'], 2: ['Hob', 'smith'] }, k: {} };
      d.pastimes.openBoard({ key }); return true;`);
    l = await lay();
    check(`${name}: the noticeboard opens on Rumours with four pages and a ✕`, (await screen()) === 'board' && l.tabs.length === 4 && l.tab === 0 && closeVisible(l), JSON.stringify(l?.tabs));
    await press(p, 'e');
    check(`${name}: R turns to the next page`, await until(async () => (await lay())?.tab === 1, 2000));
    const tb = (await lay()).tabs.find((t) => t.label === 'Bounties');
    await tapGame(tb.x, tb.y);
    l = await lay();
    check(`${name}: tapping Bounties shows today's bounties`, l?.tab === 3 && l.rows.length >= 1, JSON.stringify(l?.rows));
    await shot('board');
    await tapGame(l.close.x, l.close.y);
    check(`${name}: ✕ closes the board`, await until(async () => (await screen()) === null, 2000));

    // ---------------------------------------------------------------- the kitchen
    await dbg(`d.S.player.inv.fill(null); d.give(d.I ? d.I.tomato : 4240, 2); d.give(4242, 1); d.S.recipesKnown = []; d.pastimes.openKitchen(362); return true;`);
    l = await lay();
    check(`${name}: the stove's kitchen opens with a dish you can cook and a ✕`, (await screen()) === 'kitchen' && l.rows.length === 1 && closeVisible(l), JSON.stringify(l?.rows));
    await shot('kitchen');
    await press(p, 'z');
    check(`${name}: A cooks it`, await until(() => dbg('return d.S.player.inv.some((s) => s && s.id === 4252)'), 2000));
    await press(p, 'q');
    l = await lay();
    check(`${name}: L turns to the recipe book, with hints for dishes not found`, l?.tab === 1 && l.rows.filter((r) => r.label === '? ? ?').length >= 7, JSON.stringify(l?.rows?.map((r) => r.label)));
    await shot('recipebook');
    await tapGame(160, 222);
    check(`${name}: a tap outside closes the kitchen`, await until(async () => (await screen()) === null, 2000));

    // ---------------------------------------------------------------- skills, from the bag
    await dbg("d.openScreen(d.S, 'bag'); return true");
    await tapGame(238 + 18, 173 + 5.5);
    l = await lay();
    check(`${name}: the Bag's Skills button opens the Skills page with all eight and a ✕`, (await screen()) === 'skills' && l.rows.length === 8 && closeVisible(l), `${await screen()} ${JSON.stringify(l?.rows?.length)}`);
    await shot('skills');
    await press(p, 'x');
    check(`${name}: B closes it`, await until(async () => (await screen()) === null, 2000));
    check(`${name}: no page errors`, !errors.length, errors.slice(0, 3).join(' | '));
    await ctx.close();
  }
  await b.close();
  done();
})();
