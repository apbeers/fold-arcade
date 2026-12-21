// Cragmoor together, for real: two Duo pages pair over WebRTC through the kit's pairing
// screen (pasting the codes), the second joins the first's world, they see each other and
// each other's building; the guest leaves with a copy saved (IndexedDB), and can switch back
// to their own world from the Worlds tab.
//
//   node tools/tests/browser/together.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, press, until } = require('../lib/browser.cjs');

const TOP = { x: 0, y: 0, width: 669, height: 471 };

(async () => {
  const b = await launch({ gl: true, args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const A = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, fast3d: true, localPlay: true });
  const B = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, fast3d: true, localPlay: true });
  const dbg = (P, src) => P.p.evaluate(async (src) => new Function('d', src)((await import('/games/cragmoor/game.js'))._debug), src);
  for (const P of [A, B]) {
    await P.p.goto(BASE + 'play.html?g=cragmoor');
    await until(() => dbg(P, 'return !!d.S && !!d.world'), 15000);
    await dbg(P, 'd.S.opts.shaders = false; d.S.opts.shadows = false; d.S.opts.view = 0;');
    for (let i = 0; i < 4 && (await dbg(P, 'return d.S.phase')) === 'title'; i++) { await P.p.keyboard.press('z'); await P.p.waitForTimeout(400); }   // main menu → Singleplayer → Create → create
  }
  let ready = false;
  for (let i = 0; i < 240 && !ready; i++) {
    await A.p.waitForTimeout(500);
    ready = (await dbg(A, 'return d.S.phase === "play" && !d.S.player.frozen')) && (await dbg(B, 'return d.S.phase === "play" && !d.S.player.frozen'));
  }
  check('two Cragmoor games running', ready);
  // software WebGL for two pages at once starves everything else here: draw nothing while
  // they pair and play, and draw again for the screenshots
  const drawing = (on) => Promise.all([A, B].map((P) => dbg(P, `d.R.paused = ${!on}; if (!d.R._render) { d.R._render = d.R.render; d.R.render = function () { if (!this.paused) this._render(); }; } return 1`)));
  await drawing(false);
  const ownSeed = await dbg(B, 'return d.S.seed');

  // host shows its code, the guest pastes it and answers, the host pastes the answer
  await dbg(A, 'd.T.invite(); return 1');
  await A.p.waitForSelector('#fa-net:not([hidden]) .fa-net-qr', { timeout: 30000 });
  const offer = await A.p.$eval('.fa-net-code', (t) => t.value);
  await dbg(B, 'd.T.join(); return 1');
  await B.p.waitForSelector('#fa-net:not([hidden]) .fa-net-paste', { timeout: 30000 });
  await B.p.fill('.fa-net-paste', offer); await B.p.dispatchEvent('.fa-net-paste', 'change');
  await B.p.waitForSelector('#fa-net:not([hidden]) .fa-net-qr', { timeout: 30000 });
  const answer = await B.p.$eval('.fa-net-code', (t) => t.value);
  await A.p.click('text=Scan their reply');
  await A.p.fill('.fa-net-paste', answer); await A.p.dispatchEvent('.fa-net-paste', 'change');

  let joined = false;
  for (let i = 0; i < 240 && !joined; i++) {
    await A.p.waitForTimeout(500);
    joined = await dbg(B, 'return !!d.T.welcomed && !d.S.player.frozen');
  }
  const state = (P) => dbg(P, 'return JSON.stringify({ role: d.T.role, open: d.T.s?.open, me: d.T.s?.me, welcomed: d.T.welcomed, toast: d.S.toast?.text, overlay: !document.getElementById("fa-net").hidden, title: document.querySelector(".fa-net-title")?.textContent, help: document.querySelector(".fa-net-help")?.textContent })');
  const seeds = [await dbg(A, 'return d.S.seed'), await dbg(B, 'return d.S.seed')];
  check('the second phone joins the first one’s world', joined && seeds[0] === seeds[1] && seeds[1] !== ownSeed, joined ? `seed ${seeds[0]}` : `host ${await state(A)}, guest ${await state(B)}`);

  // stand the host in front of the guest, and each builds something
  await dbg(B, 'const P = d.S.player; P.yaw = 0; P.pitch = -0.15; return 1');
  const gpos = await dbg(B, 'const P = d.S.player; return [P.x, P.y, P.z]');
  await dbg(A, `const P = d.S.player; P.x = ${gpos[0]}; P.z = ${gpos[2] - 4}; P.y = ${gpos[1] + 1}; P.yaw = Math.PI; return 1`);
  const blockAt = [Math.floor(gpos[0]) + 1, Math.floor(gpos[1]) + 2, Math.floor(gpos[2]) - 2];
  await dbg(A, `d.world.set(${blockAt.join(',')}, 14, 0); return 1`);
  const gBlock = [Math.floor(gpos[0]) - 1, Math.floor(gpos[1]) + 2, Math.floor(gpos[2]) - 2];
  await dbg(B, `d.world.set(${gBlock.join(',')}, 14, 0); return 1`);
  await until(async () => await dbg(B, `return d.world.get(${blockAt.join(',')})`) === 14 && await dbg(A, `return d.world.get(${gBlock.join(',')})`) === 14
    && await dbg(B, `const o = d.S.others; return o.length === 1 && Math.hypot(o[0].x - ${gpos[0]}, o[0].z - ${gpos[2] - 4}) < 1`), 10000, 250);
  check('the guest sees the host’s block', await dbg(B, `return d.world.get(${blockAt.join(',')})`) === 14);
  check('the host sees the guest’s block', await dbg(A, `return d.world.get(${gBlock.join(',')})`) === 14);
  const seen = await dbg(B, 'return d.S.others.map((o) => [o.x, o.z])');
  const hp = await dbg(A, 'const P = d.S.player; return [P.x, P.z]');
  check('the guest sees the host where they stand', seen.length === 1 && Math.hypot(seen[0][0] - hp[0], seen[0][1] - hp[1]) < 1, JSON.stringify(seen));
  await drawing(true);
  await A.p.waitForTimeout(1500);
  await B.p.screenshot({ path: path.join(OUT, 'together-guest.png'), clip: TOP });
  await A.p.screenshot({ path: path.join(OUT, 'together-host.png'), clip: TOP });

  // the Together tab
  await dbg(A, 'd.S.ui = { screen: "together", cursor: 0, held: null, scroll: 0 }; return 1');
  await A.p.waitForTimeout(300);
  await A.p.screenshot({ path: path.join(OUT, 'together-tab.png'), clip: TOP });
  const rows = await dbg(A, 'return d.S.togetherRows().map((r) => r.label)');
  check('the host’s Players tab lists both players', rows.includes('Player 2') && rows.some((r) => /Stop playing together/.test(r)), rows.join(' | '));
  await dbg(A, 'd.S.ui = null; return 1');

  // the guest leaves: they play on in the shared world, which their phone has saved
  await dbg(B, 'd.T.end("bye"); return 1');
  await until(async () => !(await dbg(B, 'return !!d.T.s')) && (await dbg(B, 'return d.S.phase')) === 'play', 10000, 250);
  check('the guest plays on in the shared world', await dbg(B, 'return d.S.seed') === seeds[0] && !(await dbg(B, 'return !!d.T.s')));
  const wid = await dbg(B, 'return d.S.worldId');
  const saved = await B.p.evaluate(async (wid) => { const { vault } = await import('/kit/vault.js'); await vault.idle(); return (await vault.list('cragmoor', `world.${wid}`)).filter((k) => /^-?\d+,-?\d+$/.test(k)).length; }, wid);
  check('its changed chunks are saved on the guest’s phone', saved > 0, `${saved} chunks`);
  // Options → Main menu (X), the worlds list has their own world: A plays it
  await dbg(B, 'd.openScreen(d.S, "options"); return 1');
  await B.p.waitForTimeout(300);
  await B.p.keyboard.press('c');                     // C is the X button
  let menu = null;
  for (let i = 0; i < 80 && menu?.[0] !== 'title'; i++) { await B.p.waitForTimeout(250); menu = await dbg(B, 'return [d.S.phase, d.home.page, d.T.role || null, !!d.T.s]'); }
  check('Options → Main menu takes the guest to the worlds list, not still playing together', menu[0] === 'title' && menu[1] === 'single' && !menu[2] && !menu[3], String(menu));
  const own = await dbg(B, `return d.savedWorlds().findIndex((w) => w.seed === ${ownSeed})`);
  await dbg(B, `d.home.sel = ${own}; return 1`);
  await B.p.screenshot({ path: path.join(OUT, 'together-worlds.png'), clip: TOP });
  await B.p.keyboard.press('z');
  let back = 0;
  for (let i = 0; i < 80 && back !== ownSeed; i++) { await B.p.waitForTimeout(250); back = await dbg(B, 'return d.S.phase === "play" ? d.S.seed : 0'); }
  check('the worlds list opens the guest’s own world again', own >= 0 && back === ownSeed, `row ${own}, seed ${back}`);
  let ended = null;
  for (let i = 0; i < 160; i++) { await A.p.waitForTimeout(250); ended = await dbg(A, 'return [!!d.T.s, d.T.role || null, d.S.toast?.text || ""]'); if (!ended[0]) break; }
  check('the host sees them go: its game together ends cleanly', !ended[0] && !ended[1], String(ended));
  // the host goes back to the main menu and opens the shared world again, on its own
  const hostWorld = await dbg(A, 'return d.S.worldId');
  await dbg(A, 'd.toTitle(); return 1');
  await until(async () => (await dbg(A, 'return d.S.phase')) === 'title', 5000);
  await dbg(A, `d.home.sel = Math.max(0, d.savedWorlds().findIndex((w) => w.id === '${hostWorld}')); return 1`);
  await A.p.keyboard.press('z');
  let again = null;
  for (let i = 0; i < 80 && again?.[0] !== 'play'; i++) { await A.p.waitForTimeout(250); again = await dbg(A, 'return [d.S.phase, d.S.worldId, !!d.T.s]'); }
  check('the host opens that world again from the menu, on its own', again[0] === 'play' && again[1] === hostWorld && !again[2], String(again));
  check('no errors', !A.p.errors.length && !B.p.errors.length, [...A.p.errors, ...B.p.errors].join('; '));
  await b.close();
  done();
})();
