// Cragmoor together, for real: two Duo pages (each its own phone) against the platform server started here
// (lib/platform-server.mjs; needs uv). One puts its world online, the second joins with its code, they see
// each other and each other's building; the guest leaves with a copy saved (IndexedDB), and can switch back
// to their own world from the worlds list.
//
//   node games/cragmoor/tests/slow/together.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, draw3d, until } = require('../../../../tools/tests/lib/browser.cjs');

const TOP = { x: 0, y: 0, width: 669, height: 471 };

(async () => {
  let srv;
  try {
    const { startServer } = await import('../../../../tools/tests/lib/platform-server.mjs');
    srv = await startServer({ env: { RATE_CODES: '500' } });
  } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }
  const b = await launch({ gl: true });
  const A = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, draws: 'asked', low: true });
  const B = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, draws: 'asked', low: true });
  const dbg = (P, src) => P.p.evaluate(async (src) => new Function('d', src)((await import('/games/cragmoor/game.js'))._debug), src);
  for (const P of [A, B]) {
    await P.p.goto(`${BASE}play.html?g=cragmoor&server=${encodeURIComponent(srv.url)}`);
    await until(() => dbg(P, 'return !!d.S && !!d.world'), 15000);
    await dbg(P, 'Object.assign(d.force, { shaders: false, shadows: false, view: 3 });');
    for (let i = 0; i < 4 && (await dbg(P, 'return d.S.phase')) === 'title'; i++) { await P.p.keyboard.press('z'); await P.p.waitForTimeout(400); }   // main menu → Singleplayer → Create → create
  }
  let ready = false;
  for (let i = 0; i < 1200 && !ready; i++) {
    await A.p.waitForTimeout(100);
    ready = (await dbg(A, 'return d.S.phase === "play" && !d.S.player.frozen')) && (await dbg(B, 'return d.S.phase === "play" && !d.S.player.frozen'));
  }
  check('two Cragmoor games running', ready);
  const ownSeed = await dbg(B, 'return d.S.seed');

  // the host puts its world online; the guest joins with its code
  await dbg(A, 'd.T.goOnline(); return 1');
  await until(async () => (await dbg(A, 'return d.T.role')) === 'host', 30000, 250);
  const code = await A.p.evaluate(async () => { const { T } = (await import('/games/cragmoor/game.js'))._debug; const { cloud } = await import('/kit/vault-cloud.js'); return (await cloud.request('GET', `/api/worlds/${T.online}/invite`)).invite.code; });
  check('the host’s world is online, with an invite code', String(code).split('-').length === 4, code);
  await dbg(B, `d.T.joinCode('${code}'); return 1`);

  let joined = false;
  for (let i = 0; i < 1200 && !joined; i++) {
    await A.p.waitForTimeout(100);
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
  await draw3d(B.p); await draw3d(A.p);        // (drawn only for the pictures: lib/browser.cjs)
  await B.p.screenshot({ path: path.join(OUT, 'together-guest.png'), clip: TOP });
  await A.p.screenshot({ path: path.join(OUT, 'together-host.png'), clip: TOP });

  // the Together tab
  await dbg(A, 'd.S.ui = { screen: "together", cursor: 0, held: null, scroll: 0 }; return 1');
  await A.p.waitForTimeout(300);
  await A.p.screenshot({ path: path.join(OUT, 'together-tab.png'), clip: TOP });
  const rows = await dbg(A, 'return d.S.togetherRows().map((r) => r.label)');
  check('the host’s Players tab lists both players', rows.length >= 4 && rows.includes('Leave') && rows.some((r) => /^Hosting/.test(r)), rows.join(' | '));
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
  for (let i = 0; i < 200 && menu?.[0] !== 'title'; i++) { await B.p.waitForTimeout(100); menu = await dbg(B, 'return [d.S.phase, d.home.page, d.T.role || null, !!d.T.s]'); }
  check('Options → Main menu takes the guest to the worlds list, not still playing together', menu[0] === 'title' && ['single', 'multi'].includes(menu[1]) && !menu[2] && !menu[3], String(menu));
  // (until the phone has heard whose it is, it's under Singleplayer: never in neither)
  await until(() => dbg(B, `d.homePage('multi'); return d.titlePage().list.rows.some((w) => w.id === '${wid}')`), 10000);
  const lists = await dbg(B, `d.homePage('multi'); const theirs = d.titlePage().list.rows.map((w) => w.id); d.homePage('single'); return [theirs, d.titlePage().list.rows.map((w) => w.id)]`);
  check('the friend’s world is under Multiplayer, not among their own', lists[0].includes(wid) && !lists[1].includes(wid), JSON.stringify(lists));
  const own = await dbg(B, `return d.titlePage().list.rows.findIndex((w) => w.seed === ${ownSeed})`);
  await dbg(B, `d.home.sel = ${own}; return 1`);
  await B.p.screenshot({ path: path.join(OUT, 'together-worlds.png'), clip: TOP });
  await B.p.keyboard.press('z');
  let back = 0;
  for (let i = 0; i < 200 && back !== ownSeed; i++) { await B.p.waitForTimeout(100); back = await dbg(B, 'return d.S.phase === "play" ? d.S.seed : 0'); }
  check('the worlds list opens the guest’s own world again', own >= 0 && back === ownSeed, `row ${own}, seed ${back}`);
  let seenGone = null;
  for (let i = 0; i < 200; i++) { await A.p.waitForTimeout(100); seenGone = await dbg(A, 'return [d.S.others.length, d.T.role]'); if (!seenGone[0]) break; }
  check('the host sees them go, and stays online', seenGone[0] === 0 && seenGone[1] === 'host', String(seenGone));
  // the host goes back to the main menu and opens the shared world again, on its own
  const hostWorld = await dbg(A, 'return d.S.worldId');
  await dbg(A, 'd.toTitle(); return 1');
  await until(async () => (await dbg(A, 'return d.S.phase')) === 'title', 5000);
  await dbg(A, `d.home.sel = Math.max(0, d.titlePage().list.rows.findIndex((w) => w.id === '${hostWorld}')); return 1`);
  await A.p.keyboard.press('z');
  let again = null;
  for (let i = 0; i < 200 && again?.[0] !== 'play'; i++) { await A.p.waitForTimeout(100); again = await dbg(A, 'return [d.S.phase, d.S.worldId, !!d.T.s]'); }
  check('the host opens that world again from the menu, on its own', again[0] === 'play' && again[1] === hostWorld && !again[2], String(again));
  // (asked for the world while the other phone, slow to answer, still hosts it, the server says so: 409, and the kit goes on
  // as a guest, kit/online.js. A browser logs any such answer)
  const errors = [...A.p.errors, ...B.p.errors].filter((e) => !/status of 409 .*\/host\/claim$/.test(e));
  check('no errors', !errors.length, errors.join('; '));
  await b.close();
  await srv.stop();
  done();
})();
