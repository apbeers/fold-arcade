// Sharing a world and the kit's worlds screen in a real browser, against the real platform server
// (lib/platform-server.mjs; needs uv), with Cragmoor on the open Duo, the outer screen and a computer: in a
// world you own the pause menu has Share world, which opens two cards side by side ("Invite to this world"
// with its picture, Always / Once and the people row, and "My friend code"); the world's picture is taken
// as it saves; Select World is Cragmoor's own list: your world with its picture, a friend's world you
// joined ("👥 Bob's world", "Bob is playing" with the green light), the synced line, the picked world's Play, Share,
// Edit, Delete (Leave for the friend's); Multiplayer has Join a friend (the scanner). Screenshots:
// out/share-<layout>-*.png. The open Duo and the outer screen here; a computer: share-world-computer.cjs.
//
//   node tools/tests/browser/share-world.cjs       (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, until, frame, draw3d, drawn } = require('../lib/browser.cjs');

// (the computer's run is share-world-computer.cjs, so each file stays short)
// Cragmoor is drawn with Shaders and Shadows off and only when a picture is looked at (draws: 'asked'):
// software WebGL takes a CPU core most of a second per frame drawn, and these checks are of the cards and
// lists, not the looks. The frames around the world's picture are drawn, so it's a real one.
const FAST = { fast3d: { shaders: false, shadows: false }, draws: 'asked' };   // (not fast3d: true, which draws only every third frame)
const LAYOUTS = [
  ['phone', DUO_OPEN, { duo: true, standalone: true, inner: 869, ...FAST }],
  ['outer', { width: 466, height: 596 }, { duo: true, standalone: true, ...FAST }],
  ['computer', { width: 1280, height: 800 }, { desktop: true, ...FAST }],
].filter(([name]) => (process.env.SHARE_LAYOUT ? name === process.env.SHARE_LAYOUT : name !== 'computer'));
// A computer's pointer lock, stood in for (as in cragmoor.cjs): headless Chromium's own, once it captures, keeps
// the page's main thread busy (a few frames a second for many seconds, minutes on a busy machine), which no
// player's browser does. Request captures at once, exit lets go, each with the pointerlockchange event.
const fakeLock = () => {
  let el = null;
  Object.defineProperty(document, 'pointerLockElement', { get: () => el, configurable: true });
  const changed = () => setTimeout(() => document.dispatchEvent(new Event('pointerlockchange')), 0);
  Element.prototype.requestPointerLock = function () { if (el !== this) { el = this; changed(); } return Promise.resolve(); };
  document.exitPointerLock = () => { if (el) { el = null; changed(); } };
};
const text = (p, sel) => p.evaluate((s) => { const e = [...document.querySelectorAll(s)].find((x) => !x.closest('[hidden]')); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; }, sel);
const click = (p, sel, label) => p.evaluate(([s, l]) => {
  const b = [...document.querySelectorAll(s)].find((e) => !e.closest('[hidden]') && e.getClientRects().length && (!l || e.textContent.trim().startsWith(l)));
  if (!b) return false; b.click(); return true;
}, [sel, label]);
const frameText = (p) => p.evaluate(() => { const f = document.getElementById('fa-frame'); return f && !f.hidden ? f.innerText.replace(/\s+/g, ' ') : ''; });
const menuText = (p) => p.evaluate(() => { const e = document.getElementById('fa-menu'); return e && !e.hidden ? e.innerText.replace(/\s+/g, ' ') : ''; });
const fits = (p) => p.evaluate(() => {
  const r = document.querySelector('.fa-share:not([hidden]) .fa-sh-panel')?.getBoundingClientRect();
  return !!r && r.x >= -1 && r.y >= -1 && r.right <= innerWidth + 1 && r.bottom <= Math.max(innerHeight, parseFloat(document.body.style.height) || 0) + 1;   // (the page is stretched over iOS's short-viewport band: see layoutHeight)
});

(async () => {
  const { startServer } = await import('../lib/platform-server.mjs');
  let srv;
  try { srv = await startServer({ env: { RATE_CODES: '500' } }); } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); return; }
  const api = async (token, method, p, body) => {
    const r = await fetch(srv.url + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return r.json();
  };
  const b = await launch({ gl: true });
  const sockets = [];
  try {
    for (const [name, vp, o] of LAYOUTS) {
      const shot = async (p, what) => (await draw3d(p)) || p.screenshot({ path: path.join(OUT, `share-${name}-${what}.png`) });
      const bob = await api(null, 'POST', '/api/players', { name: 'Bob', label: 'Phone' });
      const { world } = await api(bob.token, 'POST', '/api/worlds', { game: 'cragmoor', name: 'Misty Heath' });
      const { invite } = await api(bob.token, 'GET', `/api/worlds/${world.id}/invite`);

      const { ctx, p } = await page(b, vp, o);
      if (o.desktop) await ctx.addInitScript(fakeLock);
      const dbg = (fn, arg) => p.evaluate(async ([src, a]) => {
        const m = await import('/games/cragmoor/game.js');
        try { return new Function('d', 'a', src)(m._debug, a); } catch { return null; }
      }, [fn, arg]);
      // Ann: her first launch online, then she joins Bob's world with his invite
      await p.goto(`${BASE}index.html?server=${encodeURIComponent(srv.url)}`);
      await until(() => text(p, '.fa-share .fa-sh-title'), 12000);
      await p.fill('.fa-share .fa-textbox-input', 'Ann');
      await click(p, '.fa-share button', 'That’s me');
      await until(() => p.evaluate(async () => (await import('/kit/vault-cloud.js')).cloud.player()?.name === 'Ann'));
      await p.evaluate(async (code) => (await import('/kit/vault-cloud.js')).cloud.joinInvite(code), invite.code);
      // Bob is in his world now
      const ws = new WebSocket(srv.url.replace('http', 'ws') + '/ws');
      sockets.push(ws);
      await new Promise((r) => { ws.onopen = r; });
      ws.send(JSON.stringify({ t: 'hello', token: bob.token }));
      await new Promise((r) => setTimeout(r, 300));
      ws.send(JSON.stringify({ t: 'enter', world: world.id }));

      // ---------------------------------------------------------------- a world of Ann's: Share world
      await p.goto(`${BASE}play.html?g=cragmoor`);
      await until(() => dbg('return d.S.phase === "title" && d.world.chunks.size >= 9'), 30000, 250);
      await dbg('d.kk.menu.close(); d.S.name = "Amber Fen"; d.S.startQueued = true');
      await until(() => dbg('return d.S.phase === "play" && !d.S.player.frozen'), 20000, 250);
      const wid = await dbg('return d.S.worldId');
      const picture = (look = true) => p.evaluate(async ([id, look]) => {
        const { vault } = await import('/kit/vault.js');
        const v = await vault.store('cragmoor', `world.${id}`).get('kit.picture').catch(() => null);
        if (typeof v !== 'string' || !v.startsWith('data:image/jpeg')) return null;
        if (!look) return true;
        // of the world, not an empty (black) frame: its pixels differ
        const img = new Image(); img.src = v; await img.decode();
        const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
        const g = c.getContext('2d'); g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data;
        let lo = 255, hi = 0;
        for (let i = 0; i < d.length; i += 4) { const y = (d[i] + d[i + 1] + d[i + 2]) / 3; lo = Math.min(lo, y); hi = Math.max(hi, y); }
        return hi - lo > 40 ? `${v.length} chars, brightness ${Math.round(lo)}–${Math.round(hi)}` : null;
      }, [wid, look]);
      // pausing saves, and the world's picture is taken from the next frame: drawn until the picture is in
      await draw3d(p, Infinity);
      await p.keyboard.press('Escape'); await frame(p);
      const pm = await until(() => menuText(p).then((t) => (t ? t : null)));
      await until(() => picture(false), 30000, 50);
      await p.evaluate(() => { window.__faDraws = 0; });
      check(`${name}: your world's pause menu has Share world and Scan code`, /Share world/.test(pm || '') && /Scan code/.test(pm || '') && !/My QR code/.test(pm || ''), pm);
      await p.evaluate(() => [...document.querySelectorAll('#fa-menu button')].find((x) => x.textContent.includes('Share world'))?.click());
      const words = await until(() => text(p, '.fa-sh-invite .fa-sh-words'), 40000, 250);   // (a new world registers first, while its land uploads)
      const cards = await p.evaluate(() => {
        const a = document.querySelector('.fa-sh-invite')?.getBoundingClientRect(), c = document.querySelector('.fa-sh-player')?.getBoundingClientRect();
        // side by side where both fit (a narrow screen, the closed Duo's: one under the other, scrolling)
        const narrow = document.querySelector('.fa-sh-cards')?.clientWidth < 560;
        return { both: !!a && !!c, side: !!a && !!c && (narrow ? c.top > a.top : Math.abs(a.top - c.top) < 4) };
      });
      const inv = await text(p, '.fa-sh-invite');
      check(`${name}: Share world: "Invite to this world" (four words) and "My friend code", side by side (stacked on a narrow screen)`, words?.split('-').length === 4 && cards.both && cards.side && /Invite to this world/i.test(inv || '') && /Amber Fen/.test(inv || ''), `${words} ${JSON.stringify(cards)} ${inv}`);
      check(`${name}: …with Always / Once (Always picked), the people row and Friends can play without me`, /Always/.test(inv) && /Once/.test(inv) && /Friends can play without me/.test(inv)
        && await p.evaluate(() => /Always/.test(document.querySelector('.fa-sh-invite .on, .fa-sh-invite [aria-pressed="true"]')?.textContent || '')), inv);
      check(`${name}: …inside the screen`, await fits(p));
      await shot(p, 'cards');
      await p.keyboard.press('Escape'); await frame(p);
      await until(() => p.evaluate(() => document.querySelector('.fa-share').hidden));
      await p.keyboard.press('Escape'); await frame(p);
      await until(() => menuText(p).then((t) => !t), 5000);
      const pic = await until(picture, 15000, 500);
      check(`${name}: pausing saves the world's picture with it (of the world, not a blank frame)`, !!pic, String(pic));

      // ---------------------------------------------------------------- Select World: Cragmoor's own list
      await dbg('d.S.toTitle()');
      await until(() => dbg('return d.home.page === "single" && d.S.phase === "title" ? 1 : null'), 15000);
      const words2 = (f) => f.texts.map((q) => q.t).join(' · ');
      const shown = async (ok, ms = 5000) => until(async () => { const f = await drawn(p); return ok(f, words2(f)) ? f : null; }, ms, 300);
      const press = async (f, label) => { const q = f?.texts.find((x) => x.t.startsWith(label)); if (q) await p.mouse.click(q.x + q.w / 2, q.y + q.h / 2); await frame(p); return !!q; };
      const rowNear = (f, q, name) => { const n = f.texts.find((x) => x.t.startsWith(name)); return !!n && Math.abs(q.y - (n.y + n.h / 2)) < n.h * 1.5; };
      const list = await shown((f, t) => /Bob is playing/.test(t) && /Synced|Not synced/.test(t) && f.pics.length, 40000) || await drawn(p);
      const all = words2(list);
      check(`${name}: Select World lists Bob's world: "👥 Bob’s world" and "Bob is playing"`, /Misty Heath/.test(all) && /👥 Bob’s world/.test(all) && /Bob is playing/.test(all), all);
      check(`${name}: …your world with its picture, and the synced line`, /Amber Fen/.test(all) && list.pics.some((q) => rowNear(list, q, 'Amber Fen')) && /Synced|Not synced/.test(all), all);
      check(`${name}: …the green light on the friend's world`, list.dots.some((q) => q.color === '#4cd47f' && rowNear(list, q, 'Misty Heath')), JSON.stringify(list.dots));
      await shot(p, 'worlds');
      // your world picked: its buttons
      await dbg('d.home.sel = d.titlePage().list.rows.findIndex((w) => w.name === "Amber Fen")');
      const own = await shown((f, t) => /Delete/.test(t) && /Share( |$| ·)/.test(t));
      check(`${name}: your world picked: Play, Share, Edit, Delete`, !!own && ['Play Selected World', 'Share', 'Edit', 'Delete'].every((w) => own.texts.some((q) => q.t === w)), words2(own || await drawn(p)));
      await press(await drawn(p), 'Misty Heath');
      const theirs = await shown((f) => f.texts.some((q) => q.t === 'Leave'));
      const buttons = theirs?.texts.map((q) => q.t) || [];
      check(`${name}: Bob's world picked: Play and Leave (no Share, Edit or Delete)`, buttons.includes('Play Selected World') && buttons.includes('Leave') && !['Share', 'Edit', 'Delete'].some((w) => buttons.includes(w)), buttons.join(', '));
      await shot(p, 'world-friend');
      // Multiplayer: Join a friend opens the scanner
      await dbg('d.homePage("multi")');
      const mp = await shown((f, t) => /Join a friend/.test(t));
      check(`${name}: Multiplayer has Join a friend`, !!mp, words2(await drawn(p)));
      // (a tap can land between two slow frames on a busy machine: tapped again until the scanner is up)
      const scanner = () => p.evaluate(() => !!document.querySelector('.fa-share:not([hidden]) .fa-textbox-input'));
      let up = false;
      for (let i = 0; i < 3 && !up; i++) { await press(await drawn(p), 'Join a friend'); up = !!await until(scanner, 4000); }
      check(`${name}: …it opens the scanner`, up);
      check(`${name}: no errors on the pages`, !p.errors.length, p.errors.join(' | '));
      ws.close();
      await ctx.close();
    }
  } catch (e) {
    check('no surprises', false, e.stack);
  } finally {
    for (const s of sockets) try { s.close(); } catch { /* closed */ }
    await b.close();
    await srv.stop();
  }
  done();
})();
