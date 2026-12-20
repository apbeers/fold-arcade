// Cragmoor's dungeons in a real browser (land 7, games/cragmoor/dungeons/): a new world made with a known seed
// has its dungeons planned by the world worker (none waits on the main thread), the nearest is found and
// walked into, its chunks come from the workers with the boss chamber hollow; stepping into the chamber
// wakes its boss (a toast, the health bar at the top with its name and phase marks, the fight music),
// and felling it leaves its trophy to pick up and opens its hoard. No page errors.
//
//   node tools/tests/browser/cragmoor-dungeons.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, press, until } = require('../lib/browser.cjs');

(async () => {
  const b = await launch();
  const { p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, fast3d: true });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (/^dbg: /.test(m.text())) console.log(m.text()); });
  const dbg = (src, arg) => p.evaluate(async ([s, a]) => {
    const m = await import('/games/cragmoor/game.js');
    const AsyncFn = Object.getPrototypeOf(async () => {}).constructor;
    try { return await new AsyncFn('d', 'a', s)(m._debug, a); } catch (e) { console.log('dbg: ' + e.message); return null; }
  }, [src, arg]);
  const shot = (name) => p.screenshot({ path: path.join(OUT, `cragmoor-dungeons-${name}.png`) });
  await p.goto(BASE + 'play.html?g=cragmoor');
  await until(() => dbg('return d.world.chunks.size >= 9'), 20000);
  // from the main menu, a world of our own: the default recipe, seed 5150 (a dungeon near the start)
  await until(() => dbg("return d.S?.phase === 'title'"), 20000);
  await dbg(`const { defaultRecipe } = await import('/games/cragmoor/recipe.js'); d.createFromRecipe(defaultRecipe(), { seed: 5150, name: 'Dungeon test' }); return 1`);
  check('a new world on land 7, with dungeons', await until(() => dbg("return d.S.phase === 'play' && d.S.seed === 5150 && !d.S.player.frozen && d.world.gen?.v >= 7 && d.world.gen?.dungeons > 0"), 30000),
    JSON.stringify(await dbg('return [d.S.phase, d.S.seed, d.world.gen?.v, d.world.gen?.dungeons]')));
  await dbg("d.S.mode = 'survival'; d.S.creative = false; d.S.peaceful = false; return 1");
  // planned in the world worker: the main thread only takes its plans (gen/dungeons.js lookup.lazy)
  const lazy = await dbg(`const g = await import('/games/cragmoor/gen/dungeons.js'); return g.lookup.lazy`);
  const found = await until(() => dbg('return !!d.dungeons.nearest(700)'), 20000);
  check(`the dungeons round you are planned by the world worker, not this page (lazy ${lazy})`, lazy === true && found);
  const s = await dbg('const s = d.dungeons.nearest(700); window.__dg = s; return { name: s.name, kind: s.kindName, boss: s.boss, rooms: s.rooms.length, bi: s.rooms.findIndex((r) => r.kind === "boss") }');
  check(`the nearest is ${s?.name} (${s?.kind}, ${s?.rooms} rooms, its keeper ${s?.boss})`, !!s?.name && s.bi > 0);

  // the gate, then the boss chamber: its chunks made by the workers with the dungeon in them
  await dbg('d.dungeons.goTo(window.__dg, -1); return 1');
  await until(() => dbg('return d.world.chunks.size > 20 && d.S.found?.[window.__dg.key] != null'), 15000);
  check('walking up to its gate finds it (on your map)', await dbg('return d.S.found?.[window.__dg.key] != null'));
  await dbg('d.S.player.flying = true; return 1');
  const hollow = await until(() => dbg(`const s = window.__dg, r = s.rooms[${s.bi}];
    const c = d.world.chunks.get(Math.floor(r.x / 16) + ',' + Math.floor(r.z / 16));
    return !!c && c.blocks && d.world.get(r.x, r.y + 2, r.z) === 0 && d.world.get(r.x, r.y + r.h + 2, r.z) > 0`), 20000);
  check('the boss chamber came from the world worker hollow, under its rock', hollow);
  await shot('gate');

  // into the chamber: the boss rises
  await dbg(`d.S.player.flying = false; d.dungeons.goTo(window.__dg, ${s.bi}, 4, 4); d.S.player.hp = 20; return 1`);
  const rose = await until(() => dbg('return d.S.mobs.some((m) => m.dg === window.__dg.key && m.type === window.__dg.boss)'), 15000);
  check('stepping into the chamber wakes its boss', rose);
  await until(() => dbg('return !!d.S.boss'), 5000);
  const bar = await dbg('return d.S.boss && { name: d.S.boss.name, hp: d.S.boss.hp, max: d.S.boss.max, phases: d.S.boss.phases }');
  check(`its health bar shows its name and full health, with its phases (${JSON.stringify(bar)})`, !!bar?.name && bar.max > 0 && bar.hp === bar.max && bar.phases === 3);
  const music = await dbg(`const am = await import('/games/cragmoor/ambient.js'); const m = am.moodNow(); return typeof m === 'object' ? m.tempo : m`);
  check(`the fight has its own music (mood tempo ${music})`, music === 96);
  await p.waitForTimeout(400);
  await shot('boss');

  // felled: its trophy drops (to keep) and the record is kept
  await dbg(`const m = d.S.mobs.find((q) => q.dg === window.__dg.key && q.type === window.__dg.boss); d.S.loose = []; d.hitMob(m, 99999); return 1`);
  const down = await until(() => dbg('return d.dungeons.beaten(window.__dg)'), 8000);
  check('it falls, and the dungeon is marked beaten', down);
  const trophy = await until(() => dbg(`const { CURIOS } = await import('/games/cragmoor/collect.js'); const { MOBS } = await import('/games/cragmoor/mobs.js');
    const ti = CURIOS.findIndex((c) => c.key === MOBS[window.__dg.boss].trophy);
    return d.S.loose.some((it) => it.item === 251 && it.dmg === ti && it.keep) || d.S.player.inv.some((it) => it?.id === 251 && it.dmg === ti)`), 5000);
  check('its trophy drops (kept, never despawns) and is picked up', trophy, JSON.stringify(await dbg('return d.S.loose.slice(-3)')));
  check('…and the bar goes', await until(() => dbg('return !d.S.boss'), 5000));
  await shot('down');
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
