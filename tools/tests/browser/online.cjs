// Online play's screens, against a pretend server (the API answered by Playwright, the websocket faked
// in the page): Settings → Account (the id shown, rename, the recovery file holds the id, loading one
// adopts its account, settings and cloud saves) and Cragmoor's Online servers (create shows the QR code
// and the id as text, joining by typing an id asks for that server and connects to it, the list shows
// the servers joined). The real server is tested by server/tests and tools/tests/online-e2e.sh.
//
//   node tools/tests/browser/online.cjs    (server: tools/test-server.sh start)

const fs = require('node:fs');
const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, press, until: poll } = require('../lib/browser.cjs');

const ME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const SERVER = '33333333-3333-4333-8333-333333333333';
const TYPED = '44444444-4444-4444-8444-444444444444';
const OLD = '55555555-5555-4555-8555-555555555555';
const MOCK = BASE + 'mock';           // same origin: no CORS needed

// The pretend server's state, and what was asked of it.
function mockServer() {
  const s = {
    devices: {
      [ME]: { id: ME, name: 'Mossy Wren', prefs: {}, created: '2026-12-01T00:00:00Z' },
      [OTHER]: { id: OTHER, name: 'Amber Fox', prefs: { sound: false, lefty: true }, created: '2026-11-01T00:00:00Z' },
    },
    saves: { [OTHER]: { 'snake/save': { data: { v: 1, at: Date.now(), data: { score: 42, cloud: true } }, version: 1, updated: '2026-12-01T00:00:00Z' } } },
    servers: { [OLD]: { id: OLD, game: 'cragmoor', name: 'Old Quarry', owner_name: 'Amber Fox' }, [TYPED]: { id: TYPED, game: 'cragmoor', name: 'Typed Tor', owner_name: 'Someone' } },
    asked: [],
  };
  s.handle = async (route) => {
    const req = route.request(), url = new URL(req.url()), p = url.pathname.replace(/^.*\/mock/, ''), m = req.method();
    s.asked.push(`${m} ${p}`);
    const body = req.postData() ? JSON.parse(req.postData()) : null;
    const json = (v, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(v) });
    let r;
    if (m === 'POST' && p === '/api/devices') return json(s.devices[ME], 201);
    if ((r = p.match(/^\/api\/devices\/([^/]+)$/))) {
      const d = s.devices[r[1]];
      if (!d) return json({ error: 'not found' }, 404);
      if (m === 'PATCH') { if (body.name) d.name = body.name; if (body.prefs) d.prefs = body.prefs; }
      return json(d);
    }
    if ((r = p.match(/^\/api\/devices\/([^/]+)\/saves$/))) return json(Object.keys(s.saves[r[1]] || {}).map((k) => ({ game: k.split('/')[0], slot: k.split('/')[1], version: 1, updated: '2026-12-01T00:00:00Z', size: 10 })));
    if ((r = p.match(/^\/api\/devices\/([^/]+)\/saves\/([^/]+)\/([^/]+)$/))) {
      const key = `${r[2]}/${decodeURIComponent(r[3])}`;
      if (m === 'PUT') { (s.saves[r[1]] ||= {})[key] = { ...body, updated: new Date().toISOString() }; return json({ updated: new Date().toISOString() }); }
      const v = s.saves[r[1]]?.[key];
      return v ? json(v) : json({ error: 'not found' }, 404);
    }
    if ((r = p.match(/^\/api\/devices\/([^/]+)\/servers$/))) return json([{ id: OLD, game: 'cragmoor', name: 'Old Quarry', owner_name: 'Amber Fox', last_joined: '2026-12-10T00:00:00Z' }]);
    if (m === 'POST' && p === '/api/servers') {
      s.settings = body.settings || null;
      const sv = { id: SERVER, game: body.game, name: body.name, owner: body.device, created: new Date().toISOString(), ws: `/ws/play/${SERVER}/` };
      s.servers[SERVER] = { ...sv, owner_name: 'Mossy Wren' };
      return json(sv, 201);
    }
    if ((r = p.match(/^\/api\/servers\/([^/]+)$/))) { const v = s.servers[r[1]]; return v ? json({ ...v, online: [] }) : json({ error: 'not found' }, 404); }
    return json({ error: 'no such thing' }, 404);
  };
  return s;
}

// In the page: the online URL points at the pretend server; WebSocket is a fake that plays a
// server's world just far enough to give the guest its number.
function pageSetup(mock) {
  localStorage.setItem('fold-arcade.online-url', mock);
  Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
  window.__ws = [];
  window.WebSocket = class {
    constructor(url) {
      this.url = url; this.sent = []; this.readyState = 0; this.bufferedAmount = 0;
      window.__ws.push(this);
      setTimeout(() => {
        this.readyState = 1; this.onopen?.({});
        this.onmessage?.({ data: JSON.stringify({ sys: 'waiting' }) });
        setTimeout(() => this.onmessage?.({ data: JSON.stringify({ m: { _s: 'id', id: 1, peers: [[0, { pid: 'server', name: 'Server', dedicated: true }]] } }) }), 50);
      }, 30);
    }
    send(t) { this.sent.push(JSON.parse(t)); }
    close() { if (this.readyState === 3) return; this.readyState = 3; this.onclose?.({ code: 1000 }); }
  };
}

(async () => {
  const b = await launch({ gl: true });

  // ---------------------------------------------------------------- Settings → Account
  {
    const mock = mockServer();
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true, standalone: true });
    await ctx.route(/\/mock\/api\//, mock.handle);
    await ctx.addInitScript(pageSetup, MOCK);
    await p.goto(BASE + 'settings.html');
    await p.waitForFunction(() => /^[0-9a-f-]{36}$/.test(document.getElementById('acct-id').value), null, { timeout: 8000 }).catch(() => {});
    const id = await p.inputValue('#acct-id');
    check('Settings shows the account id, made by the server', id === ME && mock.asked.includes('POST /api/devices'), id);
    check('and the character name', (await p.textContent('#acct-name')) === 'Mossy Wren');
    check('cloud saves are on once there is an account', await p.isChecked('#acct-cloud'));
    await p.evaluate(() => document.getElementById('account').scrollIntoView());
    await p.screenshot({ path: path.join(OUT, 'online-account.png') });

    p.once('dialog', (d) => d.accept('Quiet Heron'));
    await p.click('#acct-rename');
    await p.waitForFunction(() => document.getElementById('acct-name').textContent === 'Quiet Heron', null, { timeout: 5000 }).catch(() => {});
    check('Rename changes the name on the server', (await p.textContent('#acct-name')) === 'Quiet Heron' && mock.devices[ME].name === 'Quiet Heron');

    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 5000 }).catch(() => null), p.click('#acct-download')]);
    let file = null;
    if (dl) { const f = await dl.path(); file = f && JSON.parse(fs.readFileSync(f, 'utf8')); }
    check('the recovery file holds the id', dl?.suggestedFilename() === 'fold-arcade-account.json' && file?.id === ME && file?.name === 'Quiet Heron' && !!file?.exported, JSON.stringify(file));

    // a setting changed here reaches the account
    await p.click('label:has(#lefty) .switch');
    await poll(async () => mock.devices[ME].prefs?.lefty === true, 8000);
    check('settings are kept with the account', mock.devices[ME].prefs?.lefty === true, JSON.stringify(mock.devices[ME].prefs));

    p.once('dialog', (d) => d.accept());
    await p.setInputFiles('#acct-load', { name: 'fold-arcade-account.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ id: OTHER, name: 'Amber Fox', exported: '2026-12-01' })) });
    await p.waitForFunction((o) => document.getElementById('acct-id').value === o, OTHER, { timeout: 8000 }).catch(() => {});
    // the account switches first, then its saves download: wait for the note that says they're back
    await p.waitForFunction(() => /brought back/.test(document.getElementById('acct-load-note').textContent), null, { timeout: 15000 }).catch(() => {});
    const after = await p.evaluate(() => ({ acc: JSON.parse(localStorage.getItem('fold-arcade.account') || 'null'), settings: JSON.parse(localStorage.getItem('fold-arcade.settings') || '{}'), snake: JSON.parse(localStorage.getItem('fold-arcade.snake.save') || 'null') }));
    check('loading a recovery file adopts its account', after.acc?.id === OTHER && (await p.textContent('#acct-name')) === 'Amber Fox');
    check('its settings come back', after.settings.sound === false && after.settings.lefty === true && !(await p.isChecked('#sound')));
    check('its cloud saves come back', after.snake?.data?.score === 42, JSON.stringify(after.snake));
    check('no errors on the Settings page', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }

  // ---------------------------------------------------------------- Cragmoor → Online servers
  {
    const mock = mockServer();
    const { ctx, p } = await page(b, DUO_OPEN, { duo: true, standalone: true, inner: 869, fast3d: true });
    await ctx.route(/\/mock\/api\//, mock.handle);
    await ctx.addInitScript(pageSetup, MOCK);
    const dbg = (fn, arg) => p.evaluate(async ([src, a]) => {
      const m = await import('/games/cragmoor/game.js');
      try { return new Function('d', 'a', src)(m._debug, a); } catch { return null; }
    }, [fn, arg]);
    await p.goto(BASE + 'play.html?g=cragmoor');
    await poll(() => dbg('return d.world.chunks.size >= 9'), 20000);
    await dbg('d.S.opts.shaders = false; d.S.optsChanged = true;');
    const names = () => dbg('return d.multiRows().map((r) => r.name + " · " + r.kind)');
    const until = async (src, secs = 6) => { for (let i = 0; i < secs * 5; i++) { if (await dbg(src)) return true; await p.waitForTimeout(200); } return false; };
    await press(p, 'v');                    // Y on the main menu: Multiplayer
    check('Y on the main menu opens Multiplayer', (await dbg('return d.home.page')) === 'multi');
    await until('return d.multiRows().some((r) => r.name === "Old Quarry")');
    await until('return d.multiRows().every((r) => !/Checking/.test(r.status || ""))', 2);
    await p.screenshot({ path: path.join(OUT, 'online-cragmoor-list.png'), clip: { x: 0, y: 0, width: 669, height: 471 } });
    const labels = await names();
    check('Multiplayer lists the servers this account joined, as online servers', labels?.some((l) => l === 'Old Quarry · online'), (labels || []).join(' | '));
    check('…and asks each how it is', mock.asked.includes(`GET /api/servers/${OLD}`));

    // Add Server: its recipe (the page opens on Default), then name it, then its QR code and id
    await press(p, 'ArrowDown');            // from the list to Join, then along to Add Server
    await press(p, 'ArrowRight', 2);
    await press(p, 'z');
    check('Add Server opens a page to pick its recipe', (await dbg('return d.home.page')) === 'server');
    await press(p, 'ArrowRight');           // the next recipe: Empty
    await press(p, 'z');                    // A: Create Server
    await p.waitForSelector('#fa-online:not([hidden]) input', { timeout: 5000 }).catch(() => {});
    await p.fill('#fa-online input', 'Test Hill');
    await p.click('#fa-online button:has-text("Create")');
    await p.waitForSelector('#fa-online canvas.fa-net-qr', { timeout: 5000 }).catch(() => {});
    const shown = await p.evaluate(() => ({ qr: !!document.querySelector('#fa-online canvas.fa-net-qr'), id: document.querySelector('#fa-online .fa-online-id')?.value, copy: !!document.evaluate('//div[@id="fa-online"]//button[text()="Copy id"]', document, null, 9).singleNodeValue }));
    check('Create makes a server and shows its QR code', shown.qr && mock.asked.includes('POST /api/servers'));
    check('…from the recipe picked, sent with its settings', mock.settings?.recipe?.name === 'Empty' && Number.isFinite(mock.settings.seed) && mock.settings.mode === 'survival', JSON.stringify(mock.settings)?.slice(0, 120));
    check('and its id as text, with Copy', shown.id === SERVER && shown.copy, shown.id);
    await p.screenshot({ path: path.join(OUT, 'online-cragmoor-create.png'), clip: { x: 0, y: 0, width: 669, height: 471 } });
    await p.click('#fa-online button:has-text("Done")');
    await poll(() => p.evaluate((id) => window.__ws.at(-1)?.url.includes(id) && window.__ws.at(-1).sent.some((f) => f.m?._s === 'hi'), SERVER), 8000);
    let urls = await p.evaluate(() => window.__ws.map((w) => w.url));
    check('then joins it over the server’s websocket', urls.some((u) => u.includes(`/ws/play/${SERVER}/?device=${ME}`)), urls.join(' '));
    const hi = await p.evaluate(() => window.__ws.at(-1)?.sent.find((f) => f.m?._s === 'hi')?.m);
    check('with the account’s name in its session info', hi?.info?.name === 'Mossy Wren' && hi?.info?.pid === ME, JSON.stringify(hi));
    // this pretend server never sends its world: the menu says it's joining, and B stops it
    await p.screenshot({ path: path.join(OUT, 'online-cragmoor-joining.png'), clip: { x: 0, y: 0, width: 669, height: 471 } });
    const joiningNow = await dbg('return !!d.T.s && !d.T.welcomed && d.S.phase === "title"');
    await press(p, 'x');                    // B
    check('while a join is under way the menu says so, and B stops it', joiningNow && !(await dbg('return !!d.T.s || !!d.T.online')) && (await dbg('return d.home.page')) === 'multi');

    // Direct Connect → An online server: type an id
    await press(p, 'v');                    // Y: Direct Connect
    check('Y in Multiplayer opens Direct Connect', (await dbg('return d.home.page')) === 'direct');
    await press(p, 'z');
    await p.waitForSelector('#fa-online:not([hidden]) input.fa-online-input', { timeout: 5000 }).catch(() => {});
    await p.fill('#fa-online input.fa-online-input', `  ${TYPED} `);
    await p.click('#fa-online button:has-text("Join")');
    await until(`return d.T.role === 'guest' && window.__ws.some((w) => w.url.includes('${TYPED}'))`, 5);
    urls = await p.evaluate(() => window.__ws.map((w) => w.url));
    check('joining by typing an id asks for that server', mock.asked.includes(`GET /api/servers/${TYPED}`));
    check('and connects to it', urls.some((u) => u.includes(`/ws/play/${TYPED}/`)), urls.join(' '));
    // the server's socket drops: the session ends, and the main menu opens a world again
    await p.evaluate(() => window.__ws.at(-1).close());
    await until('return !d.T.s && !d.T.online', 3);
    check('when the server’s socket closes, the join is over', !(await dbg('return !!d.T.s || !!d.T.online')));
    await dbg('d.homePage("multi")');
    await until('return ["Test Hill", "Typed Tor", "Old Quarry"].every((n) => d.multiRows().some((r) => r.name === n))');
    const labels2 = await names();
    check('servers joined are remembered on the phone', ['Test Hill', 'Typed Tor', 'Old Quarry'].every((n) => labels2?.some((l) => l.startsWith(n))), (labels2 || []).join(' | '));
    // Create New World → Load recipe…: a file from the phone, fixed to fit, kept and picked
    await dbg('d.homePage("create"); d.home.focus = 7');
    const loadLabel = await dbg('return d.home.page');
    await press(p, 'z');                    // A on Load recipe…
    await p.waitForSelector('#fa-online:not([hidden]) input[type=file]', { state: 'attached', timeout: 5000 }).catch(() => {});
    await p.setInputFiles('#fa-online input[type=file]', { name: 'misty-fens.cragmoor-recipe.json', mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ name: 'Misty Fens', land: { biomes: { swamp: 3 }, trees: 'lots' }, theme: { fog: '#a0b0a8', haze: 0.5 }, nonsense: 1 })) });
    await until('return d.home.land === "file:0"', 5);
    const loaded = await dbg('return [d.home.page, d.home.land, d.S.gen.trees, d.S.gen.biomes.swamp]');
    check('Load recipe… opens a recipe file, fixes it to fit and picks it', loadLabel === 'create' && loaded?.[0] === 'create' && loaded[1] === 'file:0' && loaded[2] > 1 && loaded[3] === 3, JSON.stringify(loaded));
    check('…and keeps it on the phone', await p.evaluate(() => JSON.parse(localStorage.getItem('fold-arcade.cragmoor.recipes') || '[]')[0]?.name === 'Misty Fens'));
    // and a recipe file saved out of the game (Edit World → Save recipe… uses this)
    const saving = dbg('return d.k.online.ui.saveFile({ title: "Save", name: "misty-fens.cragmoor-recipe.json", text: JSON.stringify({ name: "Misty Fens" }) })');
    await p.waitForSelector('#fa-online:not([hidden]) button:has-text("Save")', { timeout: 5000 }).catch(() => {});
    const [saved] = await Promise.all([p.waitForEvent('download', { timeout: 5000 }).catch(() => null), p.click('#fa-online button:has-text("Save")')]);
    await saving;
    let savedText = null;
    if (saved) { const f = await saved.path(); savedText = f && fs.readFileSync(f, 'utf8'); }
    check('a recipe file saves out of the game', saved?.suggestedFilename() === 'misty-fens.cragmoor-recipe.json' && JSON.parse(savedText || '{}').name === 'Misty Fens');
    await dbg('d.homePage("main")');
    // a hanging join, then a world from Singleplayer: the join is ended and the world opens
    await dbg('d.homePage("multi"); d.home.sel = d.multiRows().findIndex((r) => r.name === "Old Quarry")');
    await press(p, 'z');                    // Join
    await until('return !!d.T.s', 3);
    await dbg('d.homePage("main")');
    await press(p, 'z');                    // Singleplayer: none yet, so the new world's presets
    await press(p, 'z');                    // Plain → Create New World
    await press(p, 'z');                    // Create
    const opened = await until('return d.S.phase === "play" && !d.S.player.frozen', 15);
    check('picking a world while a join hangs ends the join and opens the world', mock.asked.includes(`GET /api/servers/${OLD}`) && opened && !(await dbg('return !!d.T.s')));
    check('no errors in the game', !p.errors.length, p.errors.join('; '));
    await ctx.close();
  }
  await b.close();
  done();
})();
