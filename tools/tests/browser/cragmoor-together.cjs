// Cragmoor together, what each player is shown: two Duo pages (each its own phone) against the platform
// server started here (lib/platform-server.mjs; needs uv). A phone whose host claim is refused says it isn't
// online; a friend joins by invite code and each SEES the other's figure (screen pixels, not only state);
// someone alone in another player's world is told that player isn't there. Screenshots:
// out/seen-host.png, out/seen-guest.png.
//
//   node tools/tests/browser/cragmoor-together.cjs    (server: tools/test-server.sh start)

const path = require('node:path');
const fs = require('node:fs');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, draw3d, until } = require('../lib/browser.cjs');

(async () => {
  let srv;
  try {
    const { startServer } = await import('../lib/platform-server.mjs');
    srv = await startServer({ env: { RATE_CODES: '500' } });
  } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }
  const b = await launch({ gl: true });
  const A = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, draws: 'asked', low: true });
  const B = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, draws: 'asked', low: true });
  const dbg = (P, src) => P.p.evaluate(async (src) => new Function('d', src)((await import('/games/cragmoor/game.js'))._debug), src);
  const said = (P) => P.p.evaluate(async () => (await import('/kit/notice.js')).notices());
  const says = (P, re, ms = 30000) => until(async () => (await said(P)).some((t) => re.test(t)), ms, 250);
  for (const P of [A, B]) {
    await P.p.goto(`${BASE}play.html?g=cragmoor&server=${encodeURIComponent(srv.url)}`);
    await until(() => dbg(P, 'return !!d.S && !!d.world'), 15000);
    await dbg(P, 'Object.assign(d.force, { shaders: false, shadows: false, view: 3 });');
    for (let i = 0; i < 4 && (await dbg(P, 'return d.S.phase')) === 'title'; i++) { await P.p.keyboard.press('z'); await P.p.waitForTimeout(400); }
  }
  const playing = (P) => dbg(P, 'return d.S.phase === "play" && !d.S.player.frozen');
  check('two Cragmoor games running', await until(async () => (await playing(A)) && (await playing(B)), 120000, 500));

  // ---- the server refuses the host claim: the phone says it isn't online
  let refused = 0;
  const claim = '**/api/worlds/*/host/claim';
  await A.p.route(claim, (route) => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST' };
    if (route.request().method() !== 'POST') return route.fulfill({ status: 204, headers: cors });
    refused++;
    return route.fulfill({ status: 409, headers: cors, contentType: 'application/json', body: JSON.stringify({ error: 'not_present', message: 'enter the world on your socket first' }) });
  });
  await dbg(A, 'd.T.goOnline(); return 1');
  const warned = await says(A, /Couldn’t connect.*playing alone/);
  check('a phone that can’t claim the world says it isn’t online', refused > 0 && !!warned, `${refused} claims refused: ${await said(A)}`);
  const off = await dbg(A, 'return { room: !!d.T.s, phase: d.S.phase, rows: d.S.togetherRows().map((r) => r.label) }');
  check('it plays on alone, and the Players tab says so', !off.room && off.phase === 'play' && off.rows.some((r) => /Not online/.test(r)), JSON.stringify(off));
  await A.p.unroute(claim);

  // ---- a friend joins by invite code
  await dbg(A, 'd.T.goOnline(); return 1');
  await until(async () => (await dbg(A, 'return d.T.role')) === 'host', 30000, 250);
  const code = await A.p.evaluate(async () => { const { T } = (await import('/games/cragmoor/game.js'))._debug; const { cloud } = await import('/kit/vault-cloud.js'); return (await cloud.request('GET', `/api/worlds/${T.online}/invite`)).invite.code; });
  await dbg(B, `d.T.joinCode('${code}'); return 1`);
  check('the friend joins with the invite code', await until(async () => (await dbg(B, 'return !!d.T.welcomed')) && (await playing(B)), 120000, 500));
  await dbg(B, 'd.S.ui = null; d.S.joining = null; return 1');

  // a small floor high in the sky, so nothing is between them and only sky behind: each on one end of it
  const at = await dbg(A, 'return [Math.floor(d.S.player.x), 100, Math.floor(d.S.player.z)]');
  await dbg(A, `for (let x = -1; x <= 1; x++) for (let z = -5; z <= 1; z++) d.world.set(${at[0]} + x, ${at[1]}, ${at[2]} + z, 3, 0); d.S.mobs = []; return 1`);
  check('the friend has the floor too', await until(async () => (await dbg(B, `return d.world.get(${at[0]}, ${at[1]}, ${at[2] - 5})`)) === 3, 20000, 250));
  const stand = (P, z, yaw) => dbg(P, `Object.assign(d.S.player, { x: ${at[0] + 0.5}, y: ${at[1] + 1.01}, z: ${z}, yaw: ${yaw}, pitch: -0.12, vx: 0, vy: 0, vz: 0 }); d.S.mapView = false; return 1`);
  // yaw 0 looks toward -z (the host stands at +z), PI toward +z
  await stand(A, at[2] + 0.5, 0);
  await stand(B, at[2] - 3.5, Math.PI);
  const near = (P, z) => until(async () => dbg(P, `const o = d.S.others; return o.length === 1 && Math.abs(o[0].z - ${z}) < 0.3 && Math.abs(o[0].y - ${at[1] + 1}) < 0.3`), 20000, 250);
  check('each has the other where they stand', (await near(A, at[2] - 3.5)) && (await near(B, at[2] + 0.5)));

  // The other's figure, in pixels: the picture with it against the same picture without it. It must be a
  // solid patch where the figure stands (in front of the camera), mostly where its chest projects to.
  const figurePixels = async (P, file) => {
    await dbg(P, 'd.S.time = 0.25; d.S.timeLock = true; return 1');
    await until(() => dbg(P, 'const o = d.S.others[0], g = d.R.mobMeshes.get(o.fid); return !!g && Math.hypot(g.position.x - o.x, g.position.z - o.z) < 0.1'), 20000, 100);
    await draw3d(P.p, 2);
    const box = await dbg(P, `const c = d.R.renderer.domElement.getBoundingClientRect(), o = d.S.others[0];
      const v = d.R.camera.position.clone().set(o.x, o.y + 1.05, o.z).project(d.R.camera);
      return { x: c.x + (v.x + 1) / 2 * c.width, y: c.y + (1 - v.y) / 2 * c.height }`);
    const clip = { x: Math.round(box.x) - 40, y: Math.round(box.y) - 50, width: 80, height: 100 };
    const withIt = await P.p.screenshot({ clip });
    await P.p.screenshot({ path: path.join(OUT, file) });
    await dbg(P, 'd.T._figures = d.T.figures; d.T.figures = () => []; return 1');
    await until(() => dbg(P, 'return !d.R.mobMeshes.has(d.S.others[0].fid)'), 5000, 50);
    await draw3d(P.p, 2);
    const without = await P.p.screenshot({ clip });
    await dbg(P, 'd.T.figures = d.T._figures; return 1');
    return P.p.evaluate(async ([a, b]) => {
      const load = async (s) => { const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${s}`)).blob()); const c = new OffscreenCanvas(img.width, img.height); const g = c.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, img.width, img.height); };
      const A = await load(a), B = await load(b);
      let n = 0, red = 0, middle = 0;
      for (let y = 0; y < A.height; y++) for (let x = 0; x < A.width; x++) {
        const i = (y * A.width + x) * 4, p = A.data;
        if (Math.abs(p[i] - B.data[i]) + Math.abs(p[i + 1] - B.data[i + 1]) + Math.abs(p[i + 2] - B.data[i + 2]) < 45) continue;
        n++;
        if (Math.abs(x - A.width / 2) < A.width / 6 && Math.abs(y - A.height / 2) < A.height / 6) middle++;
        if (p[i] > p[i + 1] * 1.5 && p[i] > p[i + 2] * 1.5) red++;       // the second player's red tunic
      }
      const area = A.width * A.height;
      return { changed: n / area, middle: middle / (area / 9), red: red / area };
    }, [withIt.toString('base64'), without.toString('base64')]);
  };
  for (const [P, who, file] of [[A, 'the host sees the guest’s figure', 'seen-host.png'], [B, 'the guest sees the host’s figure', 'seen-guest.png']]) {
    const px = await figurePixels(P, file);
    console.log(who, JSON.stringify(px));
    await until(() => dbg(P, 'return d.R.mobMeshes.has(d.S.others[0].fid)'), 5000, 50);       // (back in the picture)
    // they stand face to face: the figure as drawn has its front (+z of the model, where its eyes are) to the camera
    const face = await dbg(P, `const g = d.R.mobMeshes.get(d.S.others[0].fid), c = d.R.camera.position, n = g.position.clone().set(0, 0, 1).applyQuaternion(g.quaternion);
      return (n.x * (c.x - g.position.x) + n.z * (c.z - g.position.z)) / Math.hypot(c.x - g.position.x, c.z - g.position.z)`);
    check(`${who} from the front, not the back`, face > 0.95, String(face));
    check(who, px.changed > 0.04 && px.middle > 0.6 && px.red > 0.01, JSON.stringify(px));
  }

  // ---- alone in someone else's world
  await dbg(B, 'd.T.end("bye"); return 1');
  await dbg(A, 'd.T.end("bye"); return 1');
  await A.p.waitForTimeout(1500);
  await dbg(B, 'd.T.goOnline(); return 1');
  const told = await says(B, /isn’t here: you’re playing .* on your own/);
  const alone = await dbg(B, 'return { role: d.T.role, rows: d.S.togetherRows().map((r) => r.label) }');
  check('alone in the friend’s world, they’re told its owner isn’t there', !!told && alone.rows.some((r) => /isn’t here/.test(r)), `${await said(B)} ${JSON.stringify(alone)}`);
  check('and with “Friends can play without me” on they can still play it', alone.role === 'host', alone.role);

  const errors = [...A.p.errors.filter((e) => !/status of 409/.test(e)), ...B.p.errors];      // (A's refused claims, above)
  check('no errors', !errors.length, errors.join('; '));
  await b.close();
  await srv.stop();
  done();
})();
