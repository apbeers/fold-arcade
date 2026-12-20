// The sweep's browser part: a screenshot of every spot run.mjs flagged (tools/tests/out/sweep-spots.json), and
// a short play session in each world (walk, mine, place, open the bag and the map) with every page and console
// error noted. Pictures at device scale 1 go where the report says (tools/tests/out/sweep/*.png); errors are
// added to the report's end. Needs the server (tools/test-server.sh start).
//   node tools/tests/sweep/shots.cjs [--max 40] [--kind floating,ladder]
// The pictures show the land as the game builds it now (land 4); spots found with --fix show the shipped
// building there, before the fix.
const fs = require('node:fs');
const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page } = require('../lib/browser.cjs');

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const MAX = Number(opt('max', 40)), KINDS = opt('kind', '') ? opt('kind').split(',') : null;
const spotsFile = path.join(OUT, 'sweep-spots.json'), report = path.join(OUT, 'sweep-report.md');
const ROOT = path.join(__dirname, '..', '..', '..');

(async () => {
  const all = JSON.parse(fs.readFileSync(spotsFile, 'utf8')).filter((s) => s.shot && s.at && s.kind !== 'slow' && (!KINDS || KINDS.includes(s.kind)));
  const spots = all.slice(0, MAX);
  const worlds = new Map();
  for (const s of spots) { const key = `${s.recipe || ''}|${s.era || ''}|${s.seed}`; if (!worlds.has(key)) worlds.set(key, []); worlds.get(key).push(s); }
  const b = await launch({ gl: true });
  const { p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, fast3d: true });
  const errors = [];
  let where = 'starting';
  p.on('pageerror', (e) => errors.push(`${where}: page error: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(`${where}: console error: ${m.text()}`); });
  const dbg = (src, arg) => p.evaluate(async ([s, a]) => {
    const m = await import('/games/cragmoor/game.js');
    try { const AF = Object.getPrototypeOf(async () => {}).constructor; return await new AF('d', 'a', s)(m._debug, a); } catch (e) { return 'ERR ' + e.message; }
  }, [src, arg]);
  await p.goto(BASE + 'play.html?g=cragmoor');
  for (let i = 0; i < 40; i++) { await p.waitForTimeout(500); if ((await dbg('return d.world?.chunks?.size || 0')) >= 9) break; }
  await p.keyboard.press('z'); await p.waitForTimeout(150);
  await p.keyboard.press('z');
  for (let i = 0; i < 40; i++) { await p.waitForTimeout(500); if ((await dbg("return !d.S.player.frozen && d.S.phase === 'play'")) === true) break; }
  let shots = 0;
  for (const [key, list] of worlds) {
    const [recipe, era, seed] = key.split('|');
    where = `${recipe || era} ${seed}`;
    const made = await dbg(`
      const R = await import('/games/cragmoor/recipe.js');
      const g = /^giants-(\d)$/.exec(a.recipe || '');
      const r = g ? R.repairRecipe({ ...R.builtinRecipe('default'), name: 'Sweep giants ' + g[1], giants: { amount: 3, scale: Number(g[1]) } }).recipe : a.recipe ? R.builtinRecipe(a.recipe) : (R.builtinRecipe(a.era) || { ...R.builtinRecipe('ages'), name: 'Sweep ' + a.era, settlements: { ...R.builtinRecipe('ages').settlements, eras: { [a.era]: 1 } } });
      d.createFromRecipe(r, { seed: a.seed }); return 'ok';`, { recipe, era, seed: Number(seed) });
    if (made !== 'ok') { errors.push(`${where}: couldn't make the world: ${made}`); continue; }
    for (let i = 0; i < 40; i++) { await p.waitForTimeout(500); if ((await dbg("return !d.S.player.frozen && d.S.phase === 'play'")) === true) break; }
    // a short play: walk, mine and place in front, open the bag and the map, close them
    await dbg("d.S.creative = true; d.S.player.flying = false; return 1");
    await p.keyboard.down('w'); await p.waitForTimeout(800); await p.keyboard.up('w');
    await dbg("const P = d.S.player; const x = Math.floor(P.x), z = Math.floor(P.z) - 2, y = Math.floor(P.y); d.world.set(x, y, z, 0); d.world.set(x, y, z, 4); return 1");
    await dbg("d.openScreen(d.S, 'bag'); return 1"); await p.waitForTimeout(400); await p.keyboard.press('x'); await p.waitForTimeout(300);
    const open = await dbg('return !!d.S.ui'); if (open) { errors.push(where + ': the bag would not close with B'); await dbg('d.closeMenu(); return 1'); }
    for (const s of list) {
      where = `${recipe || era} ${seed} at ${s.at.join(',')}`;
      const [x, y, z] = s.at, cam = [x + 7.5, y + 6, z + 8.5];
      const yaw = Math.atan2(-(x + 0.5 - cam[0]), -(z + 0.5 - cam[2])), pitch = Math.atan2(y + 0.5 - cam[1] - 1.6, Math.hypot(x + 0.5 - cam[0], z + 0.5 - cam[2]));
      await dbg("Object.assign(d.S.player, { x: a.c[0], y: a.c[1], z: a.c[2], vx: 0, vy: 0, vz: 0, yaw: a.yaw, pitch: a.pitch, flying: true }); d.S.time = 0.3; return 1", { c: cam, yaw, pitch });
      for (let i = 0; i < 20; i++) { await p.waitForTimeout(400); if ((await dbg('return d.world.ready !== false')) === true) break; }
      // (nothing over the picture: the story's page, a menu, a banner)
      await dbg("Object.assign(d.S.player, { x: a.c[0], y: a.c[1], z: a.c[2], vx: 0, vy: 0, vz: 0, yaw: a.yaw, pitch: a.pitch }); d.S.reader = null; d.closeMenu(); d.S.toast = null; d.S.banner = null; return 1", { c: cam, yaw, pitch });
      await p.waitForTimeout(1500);
      const file = path.join(ROOT, s.shot);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      await dbg('d.S.banner = null; d.S.toast = null; d.S.reader = null; return 1'); await p.waitForTimeout(400);
      await p.screenshot({ path: file, clip: { x: 0, y: 0, width: 669, height: 471 } });
      shots++;
    }
  }
  await b.close();
  let md = fs.existsSync(report) ? fs.readFileSync(report, 'utf8').replace(/\n## Browser[\s\S]*$/, '') : '';
  md += `\n## Browser\n\n${shots} screenshots of ${spots.length} spots (of ${all.length}) in ${worlds.size} worlds. ${errors.length ? `${errors.length} errors:` : 'No page or console errors while playing.'}\n`;
  for (const e of errors.slice(0, 50)) md += `- ${e.replace(/\n/g, ' ')}\n`;
  fs.writeFileSync(report, md);
  console.log(`${shots} screenshots, ${errors.length} errors; report: ${path.relative(ROOT, report)}`);
  process.exit(errors.length ? 1 : 0);
})();
