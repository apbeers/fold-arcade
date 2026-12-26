// Shardfront drawn for real: what is tapped is what is meant, the camera goes into a unit and back over the battle, and
// sixty units draw in few enough pieces for a phone.
//
//   node games/shardfront/tests/view.cjs       (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, asComputer, launch, page, check, done, gameReady, draw3d, until } = require('../../../tools/tests/lib/browser.cjs');

(async () => {
  const b = await launch({ gl: true });
  const open = async (size, o) => {
    const P = await page(b, size, { standalone: true, draws: 'asked', ...o });
    await P.p.goto(`${BASE}play.html?g=shardfront`); await gameReady(P.p);
    P.run = (code) => P.p.evaluate(async (c) => { const d = (await import('/games/shardfront/game.js'))._debug, k = window.__FA_TEST__.k; return new Function('d', 'k', 's', c)(d, k, d.state); }, code);
    await P.run('k.menu.choose("New battle")'); await draw3d(P.p);
    return P;
  };
  // where a unit is on the page, from the camera itself
  const spot = (P, i) => P.run(`const u = s.S.units[${i}], v = new k.three.THREE.Vector3(u.x, u.y + 0.5, u.z).project(k.three.camera), r = k.three.canvas.getBoundingClientRect(); return { x: r.x + (v.x + 1) / 2 * r.width, y: r.y + (1 - v.y) / 2 * r.height, id: u.id, ux: u.x, uz: u.z }`);

  const D = await open(DUO_OPEN, { duo: true, inner: 869 });
  await D.run('Object.assign(s.cam, { x: s.S.units[1].x, z: s.S.units[1].z })'); await draw3d(D.p);
  const u = await spot(D, 1);
  await D.p.touchscreen.tap(u.x, u.y);
  check('a tap on a squad picks it', await until(() => D.run(`return s.sel.size === 1 && s.sel.has(${u.id})`), 5000));
  await D.p.touchscreen.tap(u.x + 120, u.y - 60);
  check('a tap on the ground sends it there', await until(() => D.run(`return s.S.units.find((u) => u.id === ${u.id}).order?.do === 'go'`), 5000));
  await D.p.keyboard.press('v');
  check('Y goes into it', await until(() => D.run('return s.in != null && s.blend === 1'), 8000));
  await draw3d(D.p, 2);
  const eye = await D.run('const c = k.three.camera.position, u = s.last; return Math.hypot(c.x - u.x, c.z - u.z) + Math.abs(c.y - u.y - 1.72)');
  check('and the camera is at its eyes', eye < 1.5, eye.toFixed(2));
  await D.p.screenshot({ path: path.join(OUT, 'shardfront-foot.png') });
  await D.p.keyboard.press('v');
  check('Y again goes back over the battle', await until(() => D.run('return s.in == null && s.blend === 0'), 8000));

  await D.run('const S = s.S; for (let i = 0; i < 54; i++) { const o = S.units[i % 6]; S.units.push({ ...S.units[i % 27], id: 1000 + i, x: s.cam.x + (i % 9) * 3 - 12, z: s.cam.z + Math.floor(i / 9) * 3 - 9, vx: 0, vz: 0 }); }');
  await draw3d(D.p, 2);
  const draws = await D.run('return { calls: k.three.renderer.info.render.drawCalls, tris: k.three.renderer.info.render.triangles }');
  // (shadows counted too. A phone of the last few years draws this many sixty times a second; more is for close up only)
  check('eighty units draw in few pieces', draws.calls < 70 && draws.tris < 500000, `${draws.calls} pieces, ${draws.tris} triangles`);

  const M = D;
  check('it turns into a computer\'s page', await asComputer(M.p));
  const shape = await M.run('const r = k.three.canvas.getBoundingClientRect(); return [k.three.camera.aspect, r.width / r.height]');
  check('and nothing is stretched in its window', Math.abs(shape[0] - shape[1]) < 0.02, shape.map((n) => n.toFixed(2)).join(' for '));
  const resume = M.p.locator('#fa-menu .fa-frame-item', { hasText: 'Resume' });      // (a phone on its side pauses, on the way)
  if (await resume.isVisible()) await resume.click();
  await until(() => M.p.evaluate(() => document.getElementById('fa-menu').hidden), 5000);
  await M.run('s.sel.clear(), s.S.units.splice(27), Object.assign(s.cam, { x: s.S.units[1].x + 6, z: s.S.units[1].z - 2 })'); await draw3d(M.p, 2);
  const w = await spot(M, 1);
  await M.p.mouse.move(w.x, w.y); await M.p.mouse.down(); await M.p.waitForTimeout(80); await M.p.mouse.up();
  check('a click picks on a computer, whatever the window', await until(() => M.run(`return s.sel.size === 1 && s.sel.has(${w.id})`), 5000));
  await M.p.mouse.move(w.x + 200, w.y - 90); await M.p.mouse.down({ button: 'right' }); await M.p.waitForTimeout(80); await M.p.mouse.up({ button: 'right' });
  check('and the right button sends', await until(() => M.run(`return s.S.units.find((u) => u.id === ${w.id}).order?.do === 'go'`), 5000));
  await M.p.screenshot({ path: path.join(OUT, 'shardfront-computer.png') });
  check('nothing went wrong', !D.p.errors.length, D.p.errors.join(' | '));
  await b.close();
  done();
})();
