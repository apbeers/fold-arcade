// Cragmoor's Change this world screen (edit/screen.js) in a real browser, on the Duo with real touch: the pause
// menu's Change this world…, each setting with what a change does (Changes now, New land only, Fixed), a value
// changed with the controller and by tapping ◀▶, Review showing the change before it's made, Apply, History
// and going back, the ✕ and B ways out, and changing a world on the phone that isn't open (the main menu's
// Edit World → Change…).
//
//   node tools/tests/browser/cragmoor-edit-world.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, press, until, menu } = require('../lib/browser.cjs');

const TOP = { x: 0, y: 0, width: 669, height: 471 };

(async () => {
  const b = await launch();
  const { p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, fast3d: true });
  const dbg = (src, a) => p.evaluate(async ([s, a]) => {
    const m = await import('/games/cragmoor/game.js');
    try { return await new Function('d', 'a', s)(m._debug, a); } catch (e) { return null; }
  }, [src, a]);
  const shot = (name) => p.screenshot({ path: path.join(OUT, `cragmoor-edit-world-${name}.png`), clip: TOP });
  const items = () => dbg('return d.edits.parts.screen.worldScreenItems()');
  const page_ = () => dbg("return d.S.ui && d.S.ui.screen === 'world' ? d.S.ui.page : null");
  const touch = async (type, pts) => {
    const cdp = p._cdp || (p._cdp = await p.context().newCDPSession(p));
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((q) => ({ x: q.x, y: q.y })) });
  };
  let canvas = null;
  const tapGame = async (gx, gy) => {
    canvas ||= await p.evaluate(() => { const r = document.querySelector('#fa-game canvas:not(.fa-gl)').getBoundingClientRect(); return { x: r.x, y: r.y, s: r.width / 320 }; });
    const pt = { x: canvas.x + gx * canvas.s, y: canvas.y + gy * canvas.s };
    await touch('touchStart', [pt]); await p.waitForTimeout(80); await touch('touchEnd', []); await p.waitForTimeout(250);
  };
  const tapButton = async (label) => { const it = await items(); const bt = it?.buttons.find((x) => x.label.startsWith(label)); if (bt) await tapGame(bt.x + bt.w / 2, bt.y + bt.h / 2); return !!bt; };

  await p.goto(BASE + 'play.html?g=cragmoor');
  await until(() => dbg('return d.world.chunks.size >= 9'), 20000);
  await press(p, 'z', 3);                                 // Singleplayer → New world: Plain → Create
  await until(() => dbg("return !d.S.player.frozen && d.S.phase === 'play'"), 20000);
  const id = await dbg('return d.S.worldId');
  const day0 = await dbg('return d.S.recipe.rules.dayLength');

  // ---- the pause menu opens it
  await p.keyboard.press('Escape');
  await until(() => menu(p).then((m) => m !== 'closed'), 4000);
  const pause = await menu(p);
  check('the pause menu offers Change this world…', pause?.includes('Change this world…'), String(pause));
  await p.locator('#fa-menu button', { hasText: 'Change this world' }).click({ timeout: 4000 }).catch(() => {});
  check('Change this world opens from the pause menu', await until(() => page_().then((x) => x === 'main'), 4000));
  let it = await items();
  const cls = new Set(it.rows.map((r) => r.cls));
  check('every setting says what a change does: changes now, new land only, fixed', cls.has('live') && cls.has('new-land') && cls.has('locked'), [...cls].join(' '));
  check('it has a visible way to close (✕)', it.close && it.close.x > 250 && it.close.y >= 40);
  await shot('main');

  // ---- the controller: down to Rules: Day length, right to change it, X to review, B back
  const di = it.rows.findIndex((r) => /Day length/.test(r.label));
  check('the day’s length is there to change', di >= 0, it.rows.map((r) => r.label).join(' | ').slice(0, 300));
  await press(p, 'ArrowDown', di);
  await press(p, 'ArrowRight');
  it = await items();
  check('▶ changes the value under the cursor', it.cursor === di && it.rows[di].value !== '1', `${it.cursor} ${it.rows[di]?.value}`);
  check('…and Review counts it', it.buttons.some((x) => x.label === 'Review (1)' && !x.off), it.buttons.map((x) => x.label).join(' '));
  await press(p, 'c');                                    // X: review
  check('X opens the review of the change', await until(() => page_().then((x) => x === 'review'), 3000));
  it = await items();
  check('the review says what changes now', it.lines.some((l) => l.head === 'Changes now') && it.lines.some((l) => /Day length/.test(l.t || '')), JSON.stringify(it.lines).slice(0, 300));
  await shot('review');
  check('nothing changed before Apply', await dbg('return d.S.recipe.rules.dayLength') === day0);
  await press(p, 'x');                                    // B: back
  check('B goes back from the review', await until(() => page_().then((x) => x === 'main'), 3000));

  // ---- touch: a new-land setting with ◀▶, then Review and Apply by tapping
  it = await items();
  const ti = it.rows.findIndex((r) => r.cls === 'new-land' && /Trees/.test(r.label));
  check('Trees is a new-land setting', ti >= 0);
  // scroll it into view with the controller, then tap its ▶
  await press(p, 'ArrowDown', (ti - it.cursor + it.rows.length + 2) % (it.rows.length + 3));
  it = await items();
  const tr = it.rows[ti];
  await tapGame(262, tr.y);
  it = await items();
  check('tapping ▶ changes a setting', it.rows[ti].value !== tr.value, `${tr.value} → ${it.rows[ti].value}`);
  await tapButton('Review');
  check('tapping Review shows the change', await until(() => page_().then((x) => x === 'review'), 3000));
  it = await items();
  check('…what changes now, and what only new land follows', it.lines.some((l) => l.head === 'Changes now') && it.lines.some((l) => l.head === 'Only land not made yet'));
  await tapButton('Apply');
  check('tapping Apply makes the change', await until(() => dbg('return d.S.recipe.rules.dayLength !== a && d.S.edits.revs.length === 2', day0), 3000));
  check('…the day’s length changes at once, and new land has a revision of its own', await dbg('return d.dayLength() === d.DAY * d.S.recipe.rules.dayLength && d.S.edits.lands.length === 2 && d.S.edits.cur === 1'));
  check('…back on the settings', await page_() === 'main');

  // ---- History: go back to how it was made
  await tapButton('History');
  check('History lists the changes', await until(() => items().then((x) => x?.page === 'history' && x.rows.length === 2), 3000));
  await shot('history');
  it = await items();
  await tapGame(100, it.rows[1].y);                       // the first one: as it was made
  check('picking one shows what going back changes', await until(() => page_().then((x) => x === 'review'), 3000));
  await press(p, 'z');                                    // A: Apply
  check('going back restores the day’s length', await until(() => dbg('return d.S.recipe.rules.dayLength === a', day0), 3000));
  check('…and new land is made as it was made again', await dbg("return d.S.edits.cur === 0 && d.S.edits.revs.at(-1).how === 'undo'"));

  // ---- a locked row says why; ✕ closes
  it = await items();
  const li = it.rows.findIndex((r) => r.kind === 'locked');
  await press(p, 'ArrowDown', li - it.cursor >= 0 ? li - it.cursor : 0);
  await press(p, 'z');
  check('A on a fixed setting says why it can’t change', await until(() => dbg('return d.S.ui && d.S.ui.msg && d.S.ui.msg.text.length > 10'), 2000));
  await tapGame(it.close.x + it.close.w / 2, it.close.y + it.close.h / 2);
  check('✕ closes it', await until(() => dbg('return !d.S.ui'), 2000));
  await dbg('d.edits.openWorldScreen(d.edits.liveTarget())');
  await press(p, 'x');
  check('B closes it too', await until(() => dbg('return !d.S.ui'), 2000));

  // ---- a world on the phone, from the main menu
  await dbg('d.toTitle()');
  await until(() => dbg("return d.S.phase === 'title'"), 5000);
  await dbg("d.homePage('single')");
  await press(p, 'c');                                    // X: Edit World (the newest world is picked)
  await until(() => dbg("return d.home.page === 'edit' && !!(d.home.edit && d.home.edit.loaded)"), 4000);
  await shot('editworld');
  await tapGame(237, 159.5);                              // Change…
  check('Edit World → Change… opens it for a world on the phone', await until(() => page_().then((x) => x === 'main'), 4000));
  it = await items();
  const ri = it.rows.findIndex((r) => /Day length/.test(r.label));
  await press(p, 'ArrowDown', ri - it.cursor);
  await press(p, 'ArrowRight', 2);
  await press(p, 'c');
  await until(() => page_().then((x) => x === 'review'), 3000);
  await press(p, 'z');
  const kept = await until(() => dbg("return d.vault.get('save:' + a).then((s) => s && s.recipe.rules.dayLength !== 1 && s.edits.revs.length >= 4 ? s.recipe.rules.dayLength : 0)", id), 4000);
  check('the change is written to the world on the phone', !!kept, String(kept));
  await press(p, 'x');
  check('B closes it, back on the main menu', await until(() => dbg("return !d.S.ui && d.S.phase === 'title'"), 2000));
  check('no page errors', p.errors.length === 0, p.errors.join(' | '));
  await b.close();
  done();
})();
