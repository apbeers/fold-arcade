// Cragmoor's community screens in a real browser, on the open Duo and an upright phone: your town's screen
// (from the pause menu's Your town…, its people and needs shown, closed by a tap on its ✕ and by B), a town
// project's screen (a tap on a material gives it, the controller's ▼ and A give the rest, then the builders
// start), the party panel (a tap and ◀ ▶ change your role, B closes), and adding to the world: the ghost
// preview drawn over the 3D view, moved by its ▲ button, turned with Y, placed with a tap on Place (built at
// once in Creative), taken back from the pause menu; a second ghost cancelled with its ✕, a third placed with
// A. No page errors.
//
//   node tools/tests/browser/cragmoor-community.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, press, until } = require('../lib/browser.cjs');

const LAYOUTS = [   // (rubble is block 14: docs/ids.md)
  ['the open Duo', DUO_OPEN, { duo: true, standalone: true, inner: 869, fast3d: true }],
  ['an upright phone', { width: 393, height: 659 }, { fast3d: true }],
];

(async () => {
  const b = await launch();
  for (const [where, vp, o] of LAYOUTS) {
    const { ctx, p } = await page(b, vp, o);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on("console", (m) => { if (/^dbg/.test(m.text())) console.log("  (debug call failed: " + m.text() + ")"); });
    const dbg = (src, arg) => p.evaluate(async ([s, a]) => {
      const m = await import('/games/cragmoor/game.js');
      const AsyncFn = Object.getPrototypeOf(async () => {}).constructor;
      try { return await new AsyncFn('d', 'a', 'G', 'RUBBLE', s)(m._debug, a, m.default, 14); } catch (e) { console.warn("dbg", e.message); return null; }
    }, [src, arg]);
    const tag = where === 'the open Duo' ? 'duo' : 'phone';
    const shot = (name) => p.screenshot({ path: path.join(OUT, `cragmoor-community-${name}-${tag}.png`) });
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
    const screen = () => dbg('return d.S.ui ? d.S.ui.screen : null');
    const items = () => dbg('const it = d.community.screenItems(d.S.ui); return { rows: it.rows.map((r) => ({ label: r.label, value: r.value, b: r.b })), buttons: it.buttons.map((x) => ({ label: x.label, b: x.b })) }');
    const menuRow = (label) => dbg('const r = G.menuItems().find((x) => x[0] === a); if (!r) return false; r[1](); return true;', label);
    const tapRow = async (re) => { const it = await items(); const r = it.rows.find((x) => new RegExp(re).test(x.label)); if (r) await tapGame(r.b.x + r.b.w * 0.4, r.b.y + r.b.h / 2); return r; };
    await dbg('d.S.creative = true; d.S.timeLock = true; return 1');

    // ---------------------------------------------------------------- your town
    const made = await dbg(`const c = d.community, tw = d.towns, P = d.S.player;
      const key = 'own:' + Math.round(P.x + 6) + ',' + Math.round(P.z);
      tw.TW.t[key] = tw.cleanTowns({ t: { a: { n: 'Testhold', x: Math.round(P.x + 6), y: Math.floor(P.y) - 1, z: Math.round(P.z), kind: 'own', pop: 2, era: '' } } }).t.a;
      c.OWN().t[key] = c.cleanOwn({ t: { [key]: { by: 'me', lvl: 0, homes: 3, jobs: { smith: 1, fisher: 1 }, need: { food: 0.8, safety: 0.3, light: 0.6, decor: 0.2, jobs: 1 },
        r: [{ n: 'Ada', p: 'smith', h: 1000, from: 'Mistymere' }, { n: 'Orrin', p: 'fisher', h: 1001, from: 'Windyford' }] } } }).t[key];
      return key;`);
    check(`${where}: (a town of your own, for the screens)`, typeof made === 'string' && made.startsWith('own:'), made);
    check(`${where}: the pause menu offers Your town…`, await menuRow('Your town…') && await screen() === 'owntown');
    await p.waitForTimeout(300);
    let it = await items();
    check(`${where}: the town screen shows its name, size, needs and people`, it.rows[0]?.label === 'Testhold' && it.rows.some((r) => /^Safety/.test(r.label)) && it.rows.some((r) => /^Ada, smith/.test(r.label)) && it.rows.some((r) => /^Orrin/.test(r.label)), JSON.stringify(it.rows.map((r) => r.label)));
    await shot('town');
    await tapGame(300, 48);
    check(`${where}: a tap on its ✕ closes it`, await until(async () => (await screen()) === null, 2000));
    await menuRow('Your town…'); await p.waitForTimeout(200);
    await press(p, 'x');
    check(`${where}: …and B closes it`, await until(async () => (await screen()) === null, 2000));

    // ---------------------------------------------------------------- a town project
    await dbg(`const c = d.community, P = d.S.player;
      c.OWN().t[a].lvl = 1;
      c.PJ().list.push({ i: c.PJ().n++, tn: a, k: 'statue', need: { stone: 20 }, got: {}, by: {}, st: 'gather', d: d.S.day || 0, done: -1, L: { x0: Math.round(P.x) + 10, z0: Math.round(P.z) + 4, x1: Math.round(P.x) + 14, z1: Math.round(P.z) + 8, y: Math.floor(P.y) - 1, door: 0 } });
      d.give(RUBBLE, 12); return 1;`, made);
    const rubble = () => dbg(`let n = 0; for (const s of d.S.player.inv) if (s && s.id === RUBBLE) n += s.n; return n;`);
    const got = () => dbg('const p = d.community.PJ().list.at(-1); return p ? [p.got.stone || 0, p.st] : null');
    check(`${where}: (stone to give)`, await rubble() >= 12, String(await rubble()));
    check(`${where}: the pause menu offers Town projects…`, await menuRow('Town projects…') && await screen() === 'projects');
    await p.waitForTimeout(300);
    await shot('project');
    const row = await tapRow('^Give stone');
    check(`${where}: a tap on a material gives what you carry`, !!row && await until(async () => (await got())?.[0] === 12, 2000), JSON.stringify(await got()));
    await dbg(`d.give(RUBBLE, 12); d.S.ui.cursor = 0; return 1`);
    await press(p, 'ArrowDown');
    await press(p, 'z');
    check(`${where}: the controller's ▼ and A give the rest; then the builders start`, await until(async () => { const g = await got(); return g && g[0] === 20 && g[1] === 'build'; }, 2000), JSON.stringify(await got()));
    await tapGame(300, 48);
    check(`${where}: …its ✕ closes it`, await until(async () => (await screen()) === null, 2000));

    // ---------------------------------------------------------------- the party panel
    check(`${where}: the pause menu offers Party…`, await menuRow('Party…') && await screen() === 'party');
    await p.waitForTimeout(300);
    const role = () => dbg('return d.community.party.myRole()');
    it = await items();
    const rr = it.rows.find((r) => r.label === 'Your role');
    check(`${where}: the party panel shows you, your role and the goals`, !!rr && it.rows.some((r) => /^You · /.test(r.label)), JSON.stringify(it.rows.map((r) => r.label)));
    await tapGame(302, rr.b.y + rr.b.h / 2);
    check(`${where}: a tap on the role's ▶ picks one`, await until(async () => (await role()) === 'builder', 2000), await role());
    await shot('party');
    await dbg('d.S.ui.cursor = d.community.screenItems(d.S.ui).rows.findIndex((r) => r.label === "Your role"); return 1');
    await press(p, 'ArrowRight');
    check(`${where}: …▶ on the controller the next`, await until(async () => (await role()) === 'farmer', 2000), await role());
    await press(p, 'x');
    check(`${where}: …B closes it`, await until(async () => (await screen()) === null, 2000));

    // ---------------------------------------------------------------- adding to the world: the ghost preview
    check(`${where}: the pause menu offers Add to world…`, await dbg('return G.menuItems().some((x) => x[0] === "Add to world…")'));
    const open = () => dbg(`const c = d.community, P = d.S.player, sp = c.chat.spotHere();
      const plan = c.plan.repairPlan({ name: 'Lookout', pieces: [{ piece: 'ruin', dx: 0, dz: 0 }, { piece: 'lamp', dx: 5, dz: 0 }] });
      c.place.openPreview(plan, sp.anchor, sp.face, 'creative'); return [sp.anchor.x, sp.anchor.z];`);
    const a0 = await open();
    await p.waitForTimeout(500);
    check(`${where}: Preview shows the ghost over the world`, await screen() === 'addplace' && await until(() => dbg('return d.S.ui && d.S.ui.drawn > 0'), 3000), JSON.stringify(await dbg('return d.S.ui && d.S.ui.drawn')));
    await shot('ghost');
    const btn = (id) => dbg('const b = d.community.place.previewButtons().find((x) => x.id === a); return b.b', id);
    const up = await btn('up');
    await tapGame(up.x + up.w / 2, up.y + up.h / 2);
    const a1 = await dbg('return [d.S.ui.anchor.x, d.S.ui.anchor.z]');
    check(`${where}: its ▲ moves it`, Array.isArray(a1) && Math.hypot(a1[0] - a0[0], a1[1] - a0[1]) === 2, JSON.stringify([a0, a1]));
    await press(p, 'v');
    check(`${where}: Y turns it`, await until(() => dbg('return d.S.ui && d.S.ui.rot === 1'), 1500));
    const pl = await btn('place');
    await tapGame(pl.x + pl.w / 2, pl.y + pl.h / 2);
    check(`${where}: Place builds it at once in Creative`, await until(() => dbg('return !d.S.ui && !!d.community.ADDED().me && !d.community.place.placing()'), 4000));
    await p.waitForTimeout(300);
    await shot('placed');
    check(`${where}: the pause menu offers Take back last addition, which does`, await menuRow('Take back last addition') && await until(() => dbg('return !d.community.ADDED().me'), 2000));
    await open(); await p.waitForTimeout(200);
    const cx = await btn('cancel');
    await tapGame(cx.x + cx.w / 2, cx.y + cx.h / 2);
    check(`${where}: a ghost's ✕ Cancel closes it, nothing added`, await until(async () => (await screen()) === null, 2000) && !(await dbg('return !!d.community.ADDED().me')));
    await open(); await p.waitForTimeout(200);
    await press(p, 'z');
    check(`${where}: A places it from the controller`, await until(() => dbg('return !d.S.ui && !!d.community.ADDED().me'), 3000));
    await menuRow('Take back last addition');

    check(`${where}: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  await b.close();
  done();
})();
