// Ozark Strike in a real browser: it opens and flies on a phone, is kept and gone on with, and on a computer it fills the
// window and answers the keys and the mouse.
//
//   node games/ozark-strike/tests/play.cjs [phone|computer]    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, COMPUTER, launch, page, check, done, draw3d, until } = require('../../../tools/tests/lib/browser.cjs');

(async () => {
  const b = await launch({ gl: true });
  const open = async (kind, size, o) => {
    const P = await page(b, size, { draws: 'asked', ...o });
    // (Graphics on Low: this machine draws without a graphics card)
    await P.p.goto(`${BASE}settings.html`);
    await P.p.evaluate(async (kind) => {
      const [{ makePrefs }, { vault }] = [await import('/kit/prefs.js'), await import('/kit/vault.js')];
      makePrefs('ozark-strike', vault, () => kind).set('graphics', { mode: 'low' });
      await vault.flush?.();
    }, kind);
    P.run = (code) => P.p.evaluate(async (c) => new Function('d', 'k', 'w', c)((window.D ||= (await import('/games/ozark-strike/game.js'))._debug), window.__FA_TEST__.k, window.D.world), code);
    P.start = async () => {
      await P.p.goto(`${BASE}play.html?g=ozark-strike`);
      return until(() => P.run('return d.state.ready || d.state.wrong').catch(() => false), 60000);
    };
    return P;
  };
  const only = process.argv[2];

  const phone = async () => {
    const P = await open('phone', { width: 466, height: 596 }, { duo: true });
    check('it opens on a phone', (await P.start()) === true, await P.run('return d.state.wrong'));
    await P.run('k.menu.choose("Take off")');
    check('a flight starts from the runway', await until(() => P.run('return d.state.state === "play" && w.flight.ground'), 5000));
    await P.p.keyboard.down('x');
    check('the burner takes it into the air', await until(() => P.run('return w.flight.spd > 40'), 30000));
    await P.p.keyboard.up('x');
    await P.run('w.begin("free", "air")');
    const from = await P.run('return w.flight.p.toArray()');
    check('and it flies on by itself', await until(() => P.run(`return w.flight.p.distanceTo({ x: ${from[0]}, y: ${from[1]}, z: ${from[2]} }) > 150`), 20000));
    await P.run('const m = w.hud.radar; d.controls.at = { x: m.x / (k.view.w && innerWidth / k.view.w) + k.view.x, y: m.y / (innerWidth / k.view.w) + k.view.y }');
    check('a tap on the radar opens the map', await until(() => P.run('return w.hud.big.on'), 5000));
    await draw3d(P.p, 2);
    await P.p.screenshot({ path: path.join(OUT, 'ozark-strike-phone.png') });

    await P.p.keyboard.press('Enter');      // (paused: it is kept)
    await until(() => P.run('return k.paused'), 5000);
    const was = await P.run('return w.flight.p.toArray()');
    await P.run('return k.save.flushed()');
    await P.start();
    const items = await P.run('return k.menu.items().map((i) => i.label)');
    check('opened again, the title offers to go on', items[0] === 'Continue', items.join(', '));
    await P.run('k.menu.choose("Continue")');
    const near = await until(() => P.run(`return d.state.state === "play" && w.flight.p.distanceTo({ x: ${was[0]}, y: ${was[1]}, z: ${was[2]} }) < 1500`), 5000);
    check('and it goes on from there', near);
    check('nothing went wrong on the phone', !P.p.errors.length, P.p.errors.join(' | '));
  };

  const computer = async () => {
    const C = await open('computer', COMPUTER, { desktop: true });
    check('it opens on a computer', (await C.start()) === true, await C.run('return d.state.wrong'));
    await C.run('k.menu.choose("Free flight")');
    await until(() => C.run('return d.state.state === "play"'), 5000);
    const shape = await C.run('const r = k.three.canvas.getBoundingClientRect(); return { w: r.width / innerWidth, h: r.height / innerHeight, a: w.now.cam.aspect, b: r.width / r.height }');
    check('it fills the window', shape.w > 0.99 && shape.h > 0.99, JSON.stringify(shape));
    check('and nothing is stretched', Math.abs(shape.a - shape.b) < 0.02, JSON.stringify(shape));
    await C.run('k.graphics.set("high")');
    check('at High every pixel of the window is drawn', await until(() => C.run('return k.three.canvas.width >= innerWidth * Math.min(2, devicePixelRatio)'), 5000));
    await C.run('k.graphics.set("low")');

    const held = async (key, want) => {
      await C.run('w.begin("free", "air")');
      await C.p.keyboard.down(key);
      const ok = await until(() => C.run(`const f = w.flight; return ${want}`), 15000);
      await C.p.keyboard.up(key);
      return ok;
    };
    check('the left arrow rolls it left', await held('ArrowLeft', 'f.rt.y > 0.3 '));
    check('the right arrow rolls it right', await held('ArrowRight', 'f.rt.y < -0.3'));
    check('the down arrow pulls up', await held('ArrowDown', 'f.f.y > 0.2'));
    check('W gives it more', await held('KeyW', 'f.thr > 0.8'));
    await C.p.keyboard.press('4');
    check('a number takes that weapon', await until(() => C.run('return w.weapons.cur === "jdam"'), 5000));
    await C.p.mouse.move(700, 400);
    await C.p.mouse.click(700, 400);
    await C.run('w.begin("free", "air")');
    await until(() => C.run('return w.flight.rt.y > -0.02'), 5000);
    // (a captured mouse's moves come from the page itself: a test's own pointer doesn't leave its place)
    const right = () => C.p.evaluate(() => dispatchEvent(new MouseEvent('mousemove', { movementX: 60, movementY: 0 })));
    check('the mouse is captured, and moved right it rolls right', await until(async () => { await right(); return C.run('return !!document.pointerLockElement && w.flight.rt.y < -0.3'); }, 10000));
    await draw3d(C.p, 2);
    await C.p.screenshot({ path: path.join(OUT, 'ozark-strike-computer.png') });

    await C.run('w.goOn({ ...w.pack(), mode: "blitz", score: 40, kills: 3, clock: 0.5 })');
    check('the blitz ends with its score', await until(() => C.run('return d.state.state === "over" && k.menu.page().title === "40"'), 10000));
    check('nothing went wrong on the computer', !C.p.errors.length, C.p.errors.join(' | '));
  };

  try { await Promise.all([only !== 'computer' && phone(), only !== 'phone' && computer()]); }
  catch (e) { check('no surprises', false, e.stack); }
  await b.close();
  done();
})();
