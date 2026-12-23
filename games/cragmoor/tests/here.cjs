// Cragmoor with friends around, as it looks on the closed Duo, the open Duo, a plain phone and a computer: the small
// buttons (chat, "?", "I'm here") share the bottom right corner and none covers the hotbar or another; the arrow toward
// a player is on the screen, on the right side, with its words, over them once in view; the beam and the names are in
// the picture, a name not through a wall. The other players are made up here (no server).
// Screenshots: tools/tests/out/here-<size>-<what>.png.
//
//   node games/cragmoor/tests/here.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, launch, page, check, done, draw3d, until, frame } = require('../../../tools/tests/lib/browser.cjs');

const SIZES = [
  ['closed-duo', { width: 466, height: 678 }, { duo: true, standalone: true, dpr: 2 }],
  ['open-duo', { width: 669, height: 951 }, { duo: true, standalone: true, dpr: 2 }],
  ['phone', { width: 390, height: 844 }, { standalone: true, dpr: 2 }],
  ['computer', { width: 1280, height: 800 }, { desktop: true }],
];

// A headless browser captures no mouse: as play.cjs, a stand-in for a computer's
const lockable = () => {
  let el = null;
  Object.defineProperty(document, 'pointerLockElement', { get: () => el, configurable: true });
  const changed = () => setTimeout(() => document.dispatchEvent(new Event('pointerlockchange')), 0);
  Element.prototype.requestPointerLock = function () { if (el !== this) { el = this; changed(); } return Promise.resolve(); };
  document.exitPointerLock = () => { if (el) { el = null; changed(); } };
};

(async () => {
  const b = await launch({ gl: true });
  for (const [size, vp, opts] of SIZES) {
    const { p } = await page(b, vp, { ...opts, draws: 'asked' });
    const computer = size === 'computer';
    if (computer) await p.addInitScript(lockable);
    const dbg = (src) => p.evaluate(async (s) => { const AF = Object.getPrototypeOf(async () => {}).constructor; try { return await new AF('d', s)((await import('/games/cragmoor/game.js'))._debug); } catch (e) { return `ERR ${e.message}`; } }, src);
    await p.goto(BASE + 'play.html?g=cragmoor&server=http://127.0.0.1:9');
    await until(() => dbg('return !!d.S && !!d.world && d.S.phase === "title"'), 30000);
    await dbg('d.reset(d.kk, 12345); d.force.view = 4; return 1');
    // (one press, and time for it to arrive: a second one on a slow machine would open the Guide)
    for (let i = 0; i < 4 && (await dbg('return d.S.phase')) === 'title'; i++) { await p.keyboard.press(computer ? 'Enter' : 'z'); await until(() => dbg('return d.S.phase !== "title"'), 8000); }
    await until(() => dbg('return d.S.phase === "play" && !d.S.player.frozen'), 60000);
    if (computer) { await p.mouse.click(640, 300); await until(() => p.evaluate(() => document.body.dataset.locked === '1'), 5000); }
    // a floor in the sky, a wall on it; two friends in a room that isn't there
    await dbg(`d.S.creative = true; d.S.timeLock = true; d.S.time = 0.1; d.S.mobs = []; const P = d.S.player, X = Math.floor(P.x), Z = Math.floor(P.z), Y = 96;
      for (let x = -7; x <= 7; x++) for (let z = -14; z <= 3; z++) d.world.set(X + x, Y, Z + z, 1, 0);
      for (let y = 1; y <= 4; y++) for (let x = 3; x <= 6; x++) d.world.set(X + x, Y + y, Z - 6, 1, 0);
      window.at = { X: X + 0.5, Y: Y + 1.01, Z: Z + 0.5 };
      Object.assign(P, { x: at.X, y: at.Y, z: at.Z, yaw: 0, pitch: 0, vx: 0, vy: 0, vz: 0, flying: true });
      const T = d.T, sent = window.sent = [];
      T.s = { open: true, state: 'in', me: 'me', hostId: 'me', isHost: true, count: 3, silent: false, reason: null, info: { name: 'Ann' }, chat: [], muted: new Set(), poll: () => window.inbox.splice(0), send: (...a) => sent.push(a), unsent: () => [], buffered: () => 0, close() {}, onChat: () => () => {},
        here: [{ device: 'me', name: 'Ann', color: '#7ad0ff', player: 'me' }, { device: 'sam', name: 'Sam', color: '#ff8a5a', player: 'sam' }, { device: 'mia', name: 'Mia', color: '#8ae08a', player: 'mia' }] };
      window.inbox = []; T.role = 'host'; T.smooth = new d.kk.net.Smooth(); T.mobSmooth = new d.kk.net.Smooth(); T.names.set('sam', 'Sam'); T.names.set('mia', 'Mia');
      window.put = (id, x, y, z) => { T.addPlayer(id); for (let i = 0; i < 3; i++) T.smooth.push(id, { x: at.X + x, y: at.Y + y, z: at.Z + z, yaw: Math.PI, vx: 0, vz: 0, h: -1 }); (window.stay ||= {})[id] = [x, y, z]; };
      put('sam', -2, 0, -8); put('mia', 4.5, 0, -9);
      setInterval(() => { for (const [id, [x, y, z]] of Object.entries(window.stay)) T.smooth.push(id, { x: at.X + x, y: at.Y + y, z: at.Z + z, yaw: Math.PI, vx: 0, vz: 0, h: -1 }); }, 100);
      Object.defineProperty(d.kk.online, 'room', { value: T.s, configurable: true, writable: true }); d.kk.online.changed?.();
      return 1`);
    await until(() => dbg('return d.S.others.length === 2 && d.S.others.every((o) => o.y > 0)'), 15000);
    const shot = async (what) => { await frame(p); await draw3d(p, 2); await p.waitForTimeout(300); await p.screenshot({ path: path.join(OUT, `here-${size}-${what}.png`) }); };
    // the corner
    const layout = () => p.evaluate(() => {
      const box = (e) => { const r = e.getBoundingClientRect(); return { id: e.dataset.corner, l: r.left, t: r.top, r: r.right, b: r.bottom }; };
      const c = document.querySelector('#stage canvas:last-of-type, canvas#game') || [...document.querySelectorAll('canvas')].at(-1);
      return { all: [...document.querySelectorAll('.fa-corner-btn:not([hidden])')].map(box), canvas: box(c), view: document.body.dataset.w };
    });
    await until(async () => (await layout()).all.length >= 3, 10000);
    const L = await layout();
    const v = await dbg('return { ...d.kk.view }'), s = (L.canvas.r - L.canvas.l) / v.w;
    const hot = { l: L.canvas.l + (69 - v.x) * s, r: L.canvas.l + (251 - v.x) * s, t: L.canvas.t + (185 - v.y) * s, b: L.canvas.b };
    const hit = (a, c) => a.l < c.r - 0.5 && c.l < a.r - 0.5 && a.t < c.b - 0.5 && c.t < a.b - 0.5;
    const ids = L.all.map((q) => q.id);
    check(`${size}: chat, “?” and “I’m here” are there, chat nearest the corner`, ids.join() === 'chat,ask,here', ids.join());
    check(`${size}: none covers the hotbar or the bars above it`, L.all.every((q) => !hit(q, hot)), JSON.stringify([L.all, hot]));
    check(`${size}: none covers another, all inside the game screen`, L.all.every((q, i) => L.all.every((o, j) => i === j || !hit(q, o)) && q.r <= L.canvas.r && q.b <= L.canvas.b + 0.5), JSON.stringify(L.all));
    check(`${size}: big enough to tap`, L.all.every((q) => q.r - q.l >= 34 && q.b - q.t >= 34));
    await shot('names');
    // names: Sam's is seen, Mia's is behind the wall (its picture with and without it is the same)
    const names = await dbg('return [...d.R.tagged].map(([id, o]) => [id, o.name, !!o.sprite?.visible])');
    check(`${size}: both have a name over them, you don’t`, JSON.stringify(names) === JSON.stringify([['sam', 'Sam', true], ['mia', 'Mia', true]]), JSON.stringify(names));
    // "I'm here", tapped: sent, lit; again: off
    const tap = () => (computer ? p.keyboard.press('h') : p.click('[data-corner="here"]'));     // (its mouse is captured)
    await tap();
    await until(() => p.evaluate(() => document.querySelector('[data-corner="here"]').classList.contains('lit')), 5000);
    const lit = await p.evaluate(() => document.querySelector('[data-corner="here"]').classList.contains('lit'));
    const sent = await dbg('return sent.filter((m) => m[0] === "here").map((m) => m[1])');
    check(`${size}: tapped, it’s sent and lit`, lit && sent.length === 1 && sent[0].on === 1, JSON.stringify(sent));
    await shot('mine');
    await tap();
    await until(() => p.evaluate(() => !document.querySelector('[data-corner="here"]').classList.contains('lit')), 5000);
    check(`${size}: tapped again, it’s off`, await p.evaluate(() => !document.querySelector('[data-corner="here"]').classList.contains('lit')) && (await dbg('return sent.filter((m) => m[0] === "here").at(-1)[1].on')) === 0);
    // the arrow's words, and where they are (drawn on a canvas of our own)
    const arrow = (put) => dbg(`${put}; inbox.push({ type: 'here', from: 'sam', data: { on: 1, s: 60 } }); await new Promise((r) => setTimeout(r, 500));
      const seen = [], g = new Proxy({}, { get: (_, k) => (k === 'fillText' ? (t, x, y) => seen.push([t, x, y]) : k === 'rotate' ? (a) => seen.push(['turn', a]) : () => {}), set: () => true }); d.drawArrows(g, d.kk); return seen`);
    const words = (r) => r.filter((q) => q[0] !== 'turn').at(-1), turn = (r) => r.find((q) => q[0] === 'turn')?.[1];
    const inside = (w) => w && w[1] >= v.x + 6 && w[1] <= v.x + v.w - 6 && w[2] >= 45 && w[2] <= 185;
    let r = await arrow("put('sam', -2, 0, -12)");
    check(`${size}: in view: over them, pointing down, with name and distance`, /^Sam {2}12 m$/.test(words(r)?.[0]) && Math.abs(turn(r) - Math.PI / 2) < 0.01 && inside(words(r)), JSON.stringify(r));
    await shot('arrow-over');
    r = await arrow("put('sam', 60, 0, 5)");
    check(`${size}: off to the right: at the right edge, pointing right`, turn(r) === 0 && words(r)[1] > 160 && inside(words(r)), JSON.stringify(r));
    r = await arrow("put('sam', -50, 30, 20)");
    check(`${size}: behind on the left, and far above: says so`, Math.abs(turn(r) - Math.PI) < 0.01 && words(r)[1] < 160 && /30 up$/.test(words(r)[0]) && inside(words(r)), JSON.stringify(r));
    await shot('arrow-left');
    await dbg("put('sam', 14, -26, -75); d.S.player.pitch = -0.1; return 1"); await p.waitForTimeout(500);
    await shot('beam');
    const beam = await dbg("const o = d.R.tagged.get('sam'); return { on: o.beam.visible, name: !!o.sprite?.visible, base: o.beam.position.y, ground: d.world.surface(Math.floor(at.X + 14), Math.floor(at.Z - 75)) }");
    check(`${size}: a beam over them, no name that far off`, beam.on && !beam.name, JSON.stringify(beam));
    // gone, and nothing left behind; alone, no button
    await dbg("inbox.push({ type: 'here', from: 'sam', data: { on: 0 } }); inbox.push({ type: 'leave', from: 'sam' }); inbox.push({ type: 'leave', from: 'mia' }); window.stay = {}; return 1");
    await until(() => dbg('return !d.S.others.length'), 5000);
    await frame(p); await draw3d(p, 2);
    check(`${size}: the others gone: no button, nothing left in the world`, (await dbg('return d.R.tagged.size')) === 0 && await p.evaluate(() => document.querySelector('[data-corner="here"]').hidden));
    const errors = p.errors.filter((e) => !/ERR_UNSAFE_PORT/.test(e));      // (the server that isn't there)
    check(`${size}: no errors`, !errors.length, errors.join('; '));
    await p.close();
  }
  await b.close();
  done();
})();
