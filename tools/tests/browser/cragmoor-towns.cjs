// Cragmoor's living towns in a real browser. The Options list scrolls (its rows can't fall off the bottom):
// in Creative and Survival, on the open Duo and an upright phone, every row is reached with the controller
// (▼ keeps the chosen row in view) and by dragging the list, and a tap on a row changes that row; the close
// ✕ stays where it was. Then a commission through the conversation screen: a friendly villager offers to
// build, the menu pages through what they build, a deal asks you to show the spot, and looking at the
// ground and pressing X there pays and starts the work. No page errors.
//
//   node tools/tests/browser/cragmoor-towns.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, press, until } = require('../lib/browser.cjs');

const LAYOUTS = [
  ['the open Duo', DUO_OPEN, { duo: true, standalone: true, inner: 869, fast3d: true }],
  ['an upright phone', { width: 393, height: 659 }, { fast3d: true }],
];

(async () => {
  const b = await launch();
  for (const [where, vp, o] of process.env.ONLY_DEAL ? LAYOUTS.slice(0, 1) : LAYOUTS) {
    const { ctx, p } = await page(b, vp, o);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    const dbg = (src, arg) => p.evaluate(async ([s, a]) => {
      const m = await import('/games/cragmoor/game.js');
      const AsyncFn = Object.getPrototypeOf(async () => {}).constructor;
      try { return await new AsyncFn('d', 'a', s)(m._debug, a); } catch (e) { return null; }
    }, [src, arg]);
    const shot = (name) => p.screenshot({ path: path.join(OUT, `cragmoor-towns-${name}.png`) });
    await p.goto(BASE + 'play.html?g=cragmoor');
    await until(() => dbg('return d.world.chunks.size >= 9'), 20000);
    // Singleplayer, then Create New World straight (the base game: every system on, as these checks need), pressed
    // again if the menu wasn't listening yet; the preset page is skipped by going to Create New World directly
    for (let i = 0; i < 8 && (await dbg("return d.S?.phase ?? 'title'")) === 'title'; i++) {
      if ((await dbg('return d.home.page')) === 'preset') await dbg('d.homePage("create")');
      await press(p, 'z'); await until(() => dbg("return (d.S?.phase ?? 'title') !== 'title' || d.home.page !== 'main'"), 1500);
    }
    check(`${where}: a new world starts`, await until(() => dbg("return !d.S.player.frozen && d.S.phase === 'play'"), 30000));
    const cdp = await ctx.newCDPSession(p);
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    await until(() => p.evaluate(() => !!document.querySelector('#fa-game canvas:not(.fa-gl)')), 20000);
    const canvas = await p.evaluate(() => { const r = document.querySelector('#fa-game canvas:not(.fa-gl)').getBoundingClientRect(); return { x: r.x, y: r.y, s: r.width / 320 }; });
    const at = (gx, gy) => ({ x: canvas.x + gx * canvas.s, y: canvas.y + gy * canvas.s });
    const tapGame = async (gx, gy) => { await touch('touchStart', [at(gx, gy)]); await p.waitForTimeout(100); await touch('touchEnd', []); await p.waitForTimeout(250); };

    // ---------------------------------------------------------------- the Options list, both modes
    for (const creative of process.env.ONLY_DEAL ? [] : [true, false]) {
      const mode = creative ? 'Creative' : 'Survival';
      await dbg(`d.S.creative = a; d.closeScreen?.(d.S); d.S.ui = null; d.openScreen(d.S, 'options'); return 1;`, creative);
      await p.waitForTimeout(200);
      const labels = await dbg(`const { MODULES } = await import('/games/cragmoor/options/index.js');
        return MODULES.slice().sort((x, y) => x.order - y.order).flatMap((m) => m.rows(d.S)).map((r) => r.label);`);
      check(`${where}, ${mode}: Options has its rows, the Villagers row among them`, Array.isArray(labels) && labels.includes('Villagers') && (!creative || labels.some((l) => /Day cycle/.test(l))), JSON.stringify(labels));
      const n = labels.length;
      // the controller: ▼ through every row; the chosen row is always one that's shown
      let inView = true, seen = new Set();
      for (let i = 0; i < n * 4 && seen.size < n; i++) {
        const s = await dbg('const u = d.S.ui; return [u.cursor, u.scroll]');
        seen.add(s[0]);
        if (!(s[0] >= s[1] && s[0] < s[1] + 12)) inView = false;
        // menus read the d-pad as held: hold ▼ until the cursor moves (a quick tap can fall between two
        // frames on a busy machine), then let go
        await p.keyboard.down('ArrowDown');
        await until(() => dbg('return d.S.ui.cursor !== a', s[0]), 2000, 10);
        await p.keyboard.up('ArrowDown');
        await until(() => dbg('return d.S.ui.hold === 0'), 1000, 10);
      }
      check(`${where}, ${mode}: ▼ reaches every row, and the chosen one is always in view`, seen.size === n && inView, `${seen.size}/${n}`);
      await dbg('d.S.ui.cursor = 0; d.S.ui.scroll = 0; return 1');
      await p.waitForTimeout(150);
      if (n > 12) {
        // drag the list up: the rows below come into view
        await touch('touchStart', [at(150, 170)]);
        for (let i = 1; i <= 8; i++) { await touch('touchMove', [at(150, 170 - i * 12)]); await p.waitForTimeout(30); }
        await touch('touchEnd', []);
        await p.waitForTimeout(200);
        const sc = await dbg('return d.S.ui.scroll');
        check(`${where}, ${mode}: dragging the list scrolls it`, sc > 0, `${sc}`);
        await shot(`options-${creative ? 'creative' : 'survival'}-${where === 'the open Duo' ? 'duo' : 'phone'}`);
      }
      // every row: shown inside the panel and a tap there changes it (then changed back)
      let bad = [];
      for (const label of labels) {
        const y = await dbg('return d.optionY(a)', label);
        if (typeof y !== 'number' || y < 60 || y > 192) { bad.push(`${label}@${y}`); continue; }
        await p.waitForTimeout(80);
        await tapGame(110, y);
        const cur = await dbg('const u = d.S.ui; const rows = (await import("/games/cragmoor/options/index.js")).MODULES.slice().sort((x, y) => x.order - y.order).flatMap((m) => m.rows(d.S)); return u ? rows[u.cursor]?.label : null');
        if (cur !== label) bad.push(`${label}: tapped ${cur}`);
        // (and back as it was: the tap changed it)
        await dbg('const r = (await import("/games/cragmoor/options/index.js")).MODULES.slice().sort((x, y) => x.order - y.order).flatMap((m) => m.rows(d.S)).find((r) => r.label === a); r?.change?.(-1); return 1', label);
        if (!(await dbg("return d.S.ui?.screen === 'options'"))) await dbg(`d.S.creative = a; d.openScreen(d.S, 'options'); return 1`, creative);
      }
      check(`${where}, ${mode}: every row is in the panel, and tapping it picks it`, bad.length === 0, bad.join(' | '));
      check(`${where}, ${mode}: the ✕ to close is still there`, await dbg("return d.S.ui?.screen === 'options'") && (await tapGame(302, 48), await dbg('return d.S.ui === null')));
    }
    await dbg('d.S.opts.daylock = undefined; return 1');

    // ---------------------------------------------------------------- a commission, in the conversation screen
    if (where === 'the open Duo') {
      await dbg(`const P = d.S.player; d.S.creative = true; d.S.ui = null; d.S.reader = null;
        P.pitch = 0; const m = d.spawnMob('villager', P.x - Math.sin(P.yaw) * 3, P.y, P.z - Math.cos(P.yaw) * 3);
        Object.assign(m, { village: 'test:village', house: 1, prof: 'farmer', name: 'Merit', home: [Math.floor(P.x), Math.floor(P.y), Math.floor(P.z)], square: [P.x, P.z] });
        d.S.mobs.push(m); window.__m = m;
        d.towns.TW.t['test:village'] = d.towns.cleanTowns({ t: { a: { n: 'Testwick', x: Math.floor(P.x), y: Math.floor(P.y), z: Math.floor(P.z), pop: 4 } } }).t.a;
        d.talk.noteBond(m, 'talk', 0); d.talk.bondOf(m).f = 6;
        P.inv[8] = { id: 224, n: 30 };
        return 1;`);
      await dbg('d.k.helper = undefined; d.talk.model.reset(); return d.talk.openChat(window.__m, d.k)');
      const sug = await until(() => dbg('const r = d.S.reader; return r && !r.busy ? r.sug.map((s) => s.intent) : null'), 6000);
      check('a friend offers to build something, among the suggestions', Array.isArray(sug) && sug.includes('commission'), JSON.stringify(sug));
      const pick = async (intent) => {
        const i = await dbg('return d.talk.convo.rowsOf(d.S.reader).findIndex((r) => r.intent === a)', intent);
        if (i < 0) return false;
        await dbg('d.S.reader.sel = a; return 1', i);
        await press(p, 'z');
        return until(() => dbg('const r = d.S.reader; return !r || !r.busy'), 4000);
      };
      await p.waitForTimeout(800);                         // (a conversation takes A a moment after it opens)
      await pick('commission');
      check('…A on it: what they could build, and a menu', /could build you/.test(await dbg('return d.S.reader?.say')));
      await shot('commission-menu');
      for (let i = 0; i < 4 && !(await dbg('return d.S.reader.sug.some((s) => s.intent === "build:well")')); i++) await pick(await dbg('return d.S.reader.sug.find((s) => /^cmenu:/.test(s.intent))?.intent'));
      await pick('build:well');
      check('…a well, and its price', /Moorcoin/.test(await dbg('return d.S.reader?.say')), await dbg('return d.S.reader?.say'));
      await pick('buildok:well');
      check('…a deal: show them the spot', await until(() => dbg('return !d.S.reader && d.S.townMark?.kind === "well"'), 3000));
      // look down at the ground and press X
      await dbg('const P = d.S.player; P.flying = false; P.pitch = -1.2; return 1');
      await p.waitForTimeout(400);
      const coins0 = await dbg('return d.S.player.inv[8]?.n || 0');
      await press(p, 'c');
      const started = await until(() => dbg('return !d.S.townMark && d.towns.TW.jobs.some((j) => j.k === "well" && j.w)'), 4000);
      check('looking at the ground and pressing X there pays and starts the work', started && (await dbg('return d.S.player.inv[8]?.n || 0')) < coins0, `${coins0} → ${await dbg('return d.S.player.inv[8]?.n || 0')}`);
      await shot('commission-started');
    }
    check(`${where}: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  await b.close();
  done();
})();
