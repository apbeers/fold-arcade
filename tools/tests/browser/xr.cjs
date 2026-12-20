// VR headsets (kit/xr.js) in a real browser, with an emulated headset (IWER, tools/tests/vendor/iwer.min.js: a
// Meta Quest 3 with its two controllers, for the tests only, never shipped): no Enter VR without a headset and
// the page as before; with one, Enter VR starts a session, Snake plays on the floating screen (theater), the
// controllers' buttons and sticks reach k.input like a Bluetooth controller's, the off hand's stick click opens the
// pause menu drawn on the screen, and the laser pulls its items; Exit VR puts the page back as it was. Quality:
// Auto keeps full sharpness while frames are on time and raises foveation under slow frames; a fixed level is
// never changed (a notice instead). Cragmoor inside the world: browser/cragmoor-xr.cjs (the helpers are here).
//
//   node tools/tests/browser/xr.cjs    (server: tools/test-server.sh start)

const fs = require('node:fs');
const path = require('node:path');
const { BASE, OUT, launch, page, check, done, gameReady, until, menu, frame } = require('../lib/browser.cjs');

const IWER = fs.readFileSync(path.join(__dirname, '..', 'vendor', 'iwer.min.js'), 'utf8');
const HEADSET = `${IWER};window.__iwer = new IWER.XRDevice(IWER.metaQuest3); window.__iwer.installRuntime({ forceInstall: true });`;
const WIDE = { width: 800, height: 500 };   // (small: the emulator draws both eyes into the page)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(b, game, { headset = true, hz = 0, fast3d = false, vr = null } = {}) {
  const { ctx, p } = await page(b, WIDE, { desktop: true, fast3d });
  if (headset) await ctx.addInitScript({ content: HEADSET + (hz ? `;window.__FA_XR_HZ__ = ${hz};` : '') });
  if (vr) await ctx.addInitScript((vr) => { try { const k = 'fold-arcade.settings'; const s = JSON.parse(localStorage.getItem(k) || '{}'); localStorage.setItem(k, JSON.stringify({ ...s, vr })); } catch {} }, vr);
  await p.goto(BASE + `play.html?g=${game}`);
  await gameReady(p);
  return p;
}
const xr = (p, src) => p.evaluate(new Function(`const X = window.__FA_XR__; ${src}`));
// a controller's button or stick (IWER), held for a few headset frames
const ctl = (p, hand, id, v) => p.evaluate(([hand, id, v]) => {
  const c = window.__iwer.controllers[hand];
  if (Array.isArray(v)) c.updateAxes(id, v[0], v[1]); else c.updateButtonValue(id, v);
}, [hand, id, v]);
const frames = (p, n, ms = 20000) => p.evaluate(([n, ms]) => new Promise((r) => { const X = window.__FA_XR__, f0 = X.st.frames, end = Date.now() + ms; const t = setInterval(() => { if (X.st.frames - f0 >= n || !X.api.active || Date.now() > end) { clearInterval(t); r(X.st.frames - f0 >= n); } }, 20); }), [n, ms]);
// point a controller at a place in the game's world (or on the panel: local x, y of the panel, -0.5..0.5)
const aimAt = (p, hand, target) => p.evaluate(async ([hand, target]) => {
  const T = await import('/kit/vendor/three.min.js');
  const X = window.__FA_XR__, c = window.__iwer.controllers[hand];
  X.st.rig.updateMatrixWorld(true);
  let w;
  if (target.panel) w = X.st.panel.localToWorld(new T.Vector3(target.panel[0], target.panel[1] * 225 / 320, 0));
  else w = new T.Vector3(...target.world);
  const local = X.st.rig.worldToLocal(w.clone());
  const from = new T.Vector3(c.position.x, c.position.y, c.position.z);
  const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, -1), local.sub(from).normalize());
  c.quaternion.set(q.x, q.y, q.z, q.w);
}, [hand, target]);

module.exports = { open, xr, ctl, frames, aimAt, wait };
if (require.main === module) (async () => {
  const b = await launch({ gl: true });

  // ---- no headset: nothing new on the page
  {
    const p = await open(b, 'snake', { headset: false });
    const before = await p.evaluate(() => { const c = document.querySelector('#fa-game canvas'); return { w: c.width, h: c.height, style: c.getAttribute('style') }; });
    await wait(400);
    check('no headset: no Enter VR button', await p.evaluate(() => document.getElementById('fa-vr').hidden && !window.__FA_XR__.api.supported));
    await p.keyboard.press('Escape');
    await until(() => menu(p).then((m) => m !== 'closed'), 4000);
    check('no headset: no Enter VR in the pause menu', !(await menu(p)).includes('VR'), await menu(p));
    const after = await p.evaluate(() => { const c = document.querySelector('#fa-game canvas'); return { w: c.width, h: c.height, style: c.getAttribute('style') }; });
    check('no headset: the game screen is laid out as always', JSON.stringify(before) === JSON.stringify(after), JSON.stringify(after));
    check('no headset: no page errors', p.errors.length === 0, p.errors.join(' | '));
    await p.context().close();
  }

  // ---- Snake on the floating screen (theater)
  {
    const p = await open(b, 'snake', { hz: 8 });
    const layout = await p.evaluate(() => { const c = document.querySelector('#fa-game canvas'); return { w: c.width, h: c.height, style: c.getAttribute('style') }; });
    check('a headset: Enter VR shows on the game page', await until(() => p.evaluate(() => !document.getElementById('fa-vr').hidden), 4000));
    await p.click('#fa-vr');
    check('Enter VR starts a VR session', await until(() => xr(p, 'return X.api.active'), 6000));
    await frames(p, 10);
    const s = await xr(p, "return { immersive: X.api.immersive, panel: !!X.st.panel, w: document.querySelector('#fa-game canvas').width, hands: X.st.hands.size, scene: X.st.scene?.children.length }");
    check('Snake plays on a floating screen (theater), not inside', s.panel && !s.immersive && s.w === 960, JSON.stringify(s));
    check('both controllers are seen', s.hands === 2, JSON.stringify(s));
    // buttons and sticks, as a Bluetooth controller's
    const held = async (btn) => { await frames(p, 3); return xr(p, `return X.input.held('${btn}')`); };
    await ctl(p, 'right', 'a-button', 1); const a = await held('a'); await ctl(p, 'right', 'a-button', 0);
    await ctl(p, 'right', 'b-button', 1); const bb = await held('b'); await ctl(p, 'right', 'b-button', 0);
    await ctl(p, 'left', 'x-button', 1); const x = await held('x'); await ctl(p, 'left', 'x-button', 0);
    await ctl(p, 'left', 'y-button', 1); const y = await held('y'); await ctl(p, 'left', 'y-button', 0);
    await ctl(p, 'left', 'squeeze', 1); const l = await held('l'); await ctl(p, 'left', 'squeeze', 0);
    await ctl(p, 'right', 'squeeze', 1); const r = await held('r'); await ctl(p, 'right', 'squeeze', 0);
    check('A B X Y and the grips reach k.input', a && bb && x && y && l && r, JSON.stringify({ a, bb, x, y, l, r }));
    await ctl(p, 'left', 'thumbstick', [0, 1]); const down = await held('down'); const ly = await xr(p, "return X.input.axis('ly')"); await ctl(p, 'left', 'thumbstick', [0, 0]);
    check('the left stick moves (and works the d-pad)', down && ly > 0.9, `ly ${ly}`);
    // the menu: the off hand's stick click is START; the menu is drawn on the screen and the laser presses it
    await frames(p, 3);
    await ctl(p, 'left', 'thumbstick', 1); await frames(p, 3); await ctl(p, 'left', 'thumbstick', 0);
    check('the left stick click opens the pause menu', await until(() => menu(p).then((m) => m !== 'closed'), 3000));
    const items = await menu(p);
    check('in VR the menu has VR options and Exit VR, no Manual', items.includes('VR options') && items.includes('Exit VR') && !items.includes('Manual'), items);
    await frames(p, 3);
    const rects = await xr(p, 'return X.st.menuRects');
    check('the menu is drawn on the floating screen', rects.length >= 4, JSON.stringify(rects.length));
    const r0 = rects[0], u = (r0.x + r0.w / 2) / 320 - 0.5, v = 0.5 - (r0.y + r0.h / 2) / 225;
    await aimAt(p, 'right', { panel: [u, v] });
    await frames(p, 4);
    await ctl(p, 'right', 'trigger', 1); await frames(p, 3); await ctl(p, 'right', 'trigger', 0); await frames(p, 3);
    check('pointing at Resume and pulling the trigger resumes', await until(() => menu(p).then((m) => m === 'closed'), 3000), await menu(p));
    // taps on the game screen: the trigger on the screen is a finger
    await aimAt(p, 'right', { panel: [0.1, 0.1] });
    await frames(p, 3);
    await ctl(p, 'right', 'trigger', 1);
    const ptr = await until(() => xr(p, 'return X.input.ptr.down && { x: X.input.ptr.x, y: X.input.ptr.y }'), 2000);
    await ctl(p, 'right', 'trigger', 0); await frames(p, 3);
    check('the laser on the screen taps it, in game pixels', ptr && Math.abs(ptr.x - 192) < 6 && Math.abs(ptr.y - 90.5) < 6, JSON.stringify(ptr));
    // quality: frames on time (a 20 Hz target here) keep full sharpness
    await wait(3500);
    const q1 = await xr(p, 'return X.api.stats');
    check('Auto quality keeps full sharpness while frames are on time', q1.level === 0 && q1.foveation === 0, JSON.stringify(q1));
    await xr(p, "const r = X.st.renderer, draw = r.render; r.render = function (...a) { const e = performance.now() + 260; while (performance.now() < e); return draw.apply(this, a); }; return true");
    check('Auto quality raises foveation when frames come late', await until(() => xr(p, 'return X.api.stats.level > 0 && X.api.stats.foveation > 0'), 8000), JSON.stringify(await xr(p, 'return X.api.stats')));
    // Exit VR: the page as before
    await p.keyboard.press('Escape');
    await until(() => menu(p).then((m) => m.includes('Exit VR')), 3000);
    await p.evaluate(() => [...document.querySelectorAll('#fa-menu button')].find((b) => b.textContent === 'Exit VR').click());   // (the emulator's view covers the page)
    check('Exit VR ends the session', await until(() => xr(p, 'return !X.api.active'), 4000));
    await frame(p);
    const back = await p.evaluate(() => { const c = document.querySelector('#fa-game canvas'); return { w: c.width, h: c.height, style: c.getAttribute('style') }; });
    check('after VR the game screen is laid out exactly as before', JSON.stringify(back) === JSON.stringify(layout), `${JSON.stringify(layout)} → ${JSON.stringify(back)}`);
    check('Snake: no page errors', p.errors.length === 0, p.errors.join(' | '));
    await p.context().close();
  }

  // ---- a fixed VR quality is never changed, even with late frames: a notice instead
  {
    const p = await open(b, 'snake', { hz: 20, vr: { quality: 'medium' } });
    await until(() => p.evaluate(() => !document.getElementById('fa-vr').hidden), 4000);
    await p.click('#fa-vr');
    await until(() => xr(p, 'return X.api.active'), 6000);
    await xr(p, "const r = X.st.renderer, draw = r.render; r.render = function (...a) { const e = performance.now() + 110; while (performance.now() < e); return draw.apply(this, a); }; return true");
    const st = await until(() => xr(p, 'return X.api.stats.struggling && X.api.stats'), 9000);
    const q = await xr(p, 'return X.api.stats');
    check('a fixed VR quality (Medium) keeps its level under late frames', q.foveation === 0.5 && q.scale === 0.85 && q.level === 0, JSON.stringify(q));
    check('…and shows a notice suggesting Auto or Low', !!st, JSON.stringify(q));
    await xr(p, 'X.api.exit(); return true');
    await p.context().close();
  }

  await b.close();
  done();
})();
