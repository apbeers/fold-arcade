// Arcade-wide features: achievements and stats on the home screen, button remapping and the
// left-handed controller (Settings → Controls), and backup / restore (Settings → Backup, kit/backup.js on the vault).
//
//   node kit/tests/arcade.cjs       (server: tools/test-server.sh start)

const { BASE, OUT, DUO_OPEN, launch, page, check, done, until, gameReady, openFolds } = require('./lib/arcade.cjs');
const path = require('path');

(async () => {
  const b = await launch();
  const { ctx, p } = await page(b, DUO_OPEN, { duo: true });
  const wait = (ms) => p.waitForTimeout(ms);
  // a game's play is counted once it has started (on a busy machine that can take a while)
  const plays = (id) => () => p.evaluate(async (id) => (await import('/kit/achievements.js')).readStats(id).plays >= 1, id);

  // ---- achievements: a score unlocks one, play counts and time add up, the banner shows
  await p.goto(BASE + 'play.html?g=dots'); await gameReady(p); await until(plays('dots'));
  const stats1 = await p.evaluate(async () => (await import('/kit/achievements.js')).readStats('dots'));
  check('opening a game counts a play', stats1?.plays === 1, JSON.stringify(stats1));
  const unlocked = await p.evaluate(async () => {
    const { createTracker } = await import('/kit/achievements.js');
    const got = [];
    const t = createTracker('dots', (a) => got.push(a.name));
    t.score(120); t.score(130);           // First Dots (100) once, not Dotty (500)
    t.achieve('nope');                    // unknown ids are ignored
    t.tick(700); t.flush();               // over 10 minutes: not yet the 30-minute one
    return { got, stats: t.stats };
  });
  check('a score past the target unlocks it once', unlocked.got.join() === 'First Dots', unlocked.got.join());
  check('play time adds up', unlocked.stats.seconds >= 700, String(unlocked.stats.seconds));
  // the kit's own k.scores.submit unlocks score achievements (Dots, through the real game page)
  await p.goto(BASE + 'play.html?g=menus'); await gameReady(p); await until(plays('menus'));
  await p.evaluate(async () => {
    const { createTracker } = await import('/kit/achievements.js');
    createTracker('menus').achieve('clear');
  });
  await p.goto(BASE); await until(() => p.evaluate(() => /of \d+/.test(document.getElementById('awards-total')?.textContent || '')));
  const line = await p.innerText('#awards');
  check('home has one line for achievements', /Achievements[\s\S]*2 of \d+/.test(line), line);
  await p.click('#awards'); await p.waitForSelector('#awards-list details');
  const total = await p.innerText('#awards-total');
  check('…which opens the page with the total', /^2 of \d+ achievements · 2 games played/.test(total), total);
  await p.click('#awards-list details:first-child summary'); await wait(200);
  const dots = await p.innerText('#awards-list details:first-child');
  check('a game opens to its list, unlocked ones marked', /🏆\s*First Dots/.test(dots) && /○\s*Dotty/.test(dots), dots.replace(/\n+/g, ' | '));
  await p.screenshot({ path: path.join(OUT, 'arcade-home.png'), fullPage: true });

  // ---- remapping and left-handed, set through the Settings page
  await p.goto(BASE + 'settings.html'); await openFolds(p); await p.waitForSelector('#remap-a');
  await p.selectOption('#remap-a', 'b'); await wait(100);
  const swapped = await p.evaluate(() => ({ a: document.getElementById('remap-a').value, b: document.getElementById('remap-b').value, saved: JSON.parse(localStorage.getItem('fa:platform/settings/buttons')).v }));
  check('picking B for the A button swaps A and B', swapped.a === 'b' && swapped.b === 'a' && swapped.saved.a === 'b' && swapped.saved.b === 'a', JSON.stringify(swapped));
  await p.check('#lefty');
  await p.goto(BASE + 'play.html?g=dots'); await gameReady(p); await p.waitForSelector('.pad-face');
  const pad = await p.evaluate(() => {
    const r = (s) => document.querySelector(s)?.getBoundingClientRect();
    const btns = [...document.querySelectorAll('.pad-btn')].map((e) => e.firstChild.textContent);
    return { dpad: r('.pad-dpad')?.x, face: r('.pad-face')?.x, w: innerWidth, btns };
  });
  check('left-handed: d-pad on the right, buttons on the left', pad.dpad > pad.w / 2 && pad.face < pad.w / 2, JSON.stringify(pad));
  check('remapped buttons show the job they do', pad.btns.join() === 'A,B', pad.btns.join());
  await p.screenshot({ path: path.join(OUT, 'arcade-lefty.png') });
  // touching the d-pad on the right moves (it's the left-side control, mirrored)
  const moved = await p.evaluate(async () => {
    const { Input } = await import('/kit/input.js');
    const i = new Input(); i.remap = { a: 'b', b: 'a' };
    i.down('keys', 'a'); i.beginStep();
    const r = { b: i.held('b'), a: i.held('a'), pressedB: i.pressed('b') };
    i.endStep(); i.up('keys', 'a'); i.beginStep();
    r.after = i.held('b');
    return r;
  });
  check('a remapped button reaches the game as its new job', moved.b && !moved.a && moved.pressedB && !moved.after, JSON.stringify(moved));

  // ---- backup and restore: every record in the vault, small and big (typed arrays too)
  await p.goto(BASE + 'settings.html'); await openFolds(p); await wait(400);
  // ---- Settings → Screen → Adjust split (it left the pause menu): drag the line, Save keeps it, a notice says so
  await p.click('#crease-adjust'); await wait(200);
  const calOpen = await p.evaluate(() => !!document.getElementById('fa-calib'));
  const vh = await p.evaluate(() => innerHeight);
  await p.mouse.move(100, vh * 0.4); await p.mouse.down(); await p.mouse.move(100, vh * 0.45); await p.mouse.up();
  await p.click('#fa-calib >> text=Save'); await wait(300);
  const cal = await p.evaluate(async () => ({ gone: !document.getElementById('fa-calib'), crease: document.getElementById('crease').textContent, note: [...document.querySelectorAll('#fa-notices .fa-notice')].map((n) => n.textContent).join(' | ') }));
  check('Settings → Adjust split: the red line, Save keeps it and says so', calOpen && cal.gone && /pt/.test(cal.crease) && /Split saved/.test(cal.note), JSON.stringify(cal));
  await p.click('#crease-reset').catch(() => {}); await wait(200);
  const round = await p.evaluate(async () => {
    const { makeDB, peekSave, makeStore } = await import('/kit/storage.js');
    const { vault } = await import('/kit/vault.js');
    const { exportBackup, importBackup } = await import('/kit/backup.js');
    const db = makeDB('cube');
    await db.set('chunk:1,2', { blocks: new Uint8Array([1, 2, 3, 250]), meta: new Uint16Array([9, 65535]) });
    await vault.write('dots', 'save', 'slot', { v: 1, at: 5, data: { x: 5 } });
    makeStore('dots').set('speed', 3);
    const text = await exportBackup();
    const { eraseAll } = await import('/kit/archive.js');
    await eraseAll(['dots', 'cube']);
    const gone = !(await peekSave('dots')) && !(await db.get('chunk:1,2')) && makeStore('dots').get('speed') === null;
    const r = await importBackup(text);
    const back = await db.get('chunk:1,2');
    const game = await peekSave('dots');                  // what the game will open
    return { gone, r, game, speed: makeStore('dots').get('speed'), blocks: back && [...back.blocks], meta: back && [...back.meta], ta: back?.blocks?.constructor.name, size: text.length };
  });
  check('backup: cleared data comes back from the file', round.gone && round.speed === 3 && round.r.records >= 3, JSON.stringify(round.r));
  check('backup: the save in it is the one the game opens', round.game === '{"v":1,"at":5,"data":{"x":5}}', round.game);
  check('backup: typed arrays survive', round.ta === 'Uint8Array' && round.blocks.join() === '1,2,3,250' && round.meta.join() === '9,65535', JSON.stringify(round));
  const older = await p.evaluate(async () => {
    const { importBackup } = await import('/kit/backup.js');
    try { await importBackup(JSON.stringify({ kind: 'fold-arcade-backup', version: 1, at: '2026-01-01', local: {}, db: [] })); return 'accepted'; } catch (e) { return e.message; }
  });
  check('backup: one from an older version is turned down with a reason (nothing changes)', /older version/.test(older), older);
  const bad = await p.evaluate(async () => { const { importBackup } = await import('/kit/backup.js'); try { await importBackup('{"hello":1}'); return 'accepted'; } catch (e) { return e.message; } });
  check('backup: a wrong file is refused', /isn’t a Fold Arcade backup/.test(bad), bad);
  check('no errors', !p.errors.length, p.errors.join('; '));
  await ctx.close(); await b.close();
  done();
})();
