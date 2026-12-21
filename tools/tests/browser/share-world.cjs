// Sharing a world and the kit's worlds screen in a real browser, against the real platform server
// (lib/platform-server.mjs; needs uv), with Cragmoor on the open Duo, the outer screen and a computer: in a
// world you own the pause menu has Share world, which opens two cards side by side ("Invite to this world"
// with its picture, Always / Once and the people row, and "My player card"); the world's picture is taken
// as it saves; Select World is the kit's worlds screen: your world with its picture, a friend's world you
// joined ("👥 Bob's world", "Bob is playing" with the green light), the synced line, ⋯ with Play, Share,
// Edit, Delete (Leave for the friend's); Multiplayer has Join a friend (the scanner). Screenshots:
// out/share-<layout>-*.png. The open Duo and the outer screen here; a computer: share-world-computer.cjs.
//
//   node tools/tests/browser/share-world.cjs       (server: tools/test-server.sh start)

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, check, done, until, frame } = require('../lib/browser.cjs');

// (the computer's run is share-world-computer.cjs, so each file stays short)
const LAYOUTS = [
  ['phone', DUO_OPEN, { duo: true, standalone: true, inner: 869 }],
  ['outer', { width: 466, height: 596 }, { duo: true, standalone: true }],
  ['computer', { width: 1280, height: 800 }, { desktop: true }],
].filter(([name]) => (process.env.SHARE_LAYOUT ? name === process.env.SHARE_LAYOUT : name !== 'computer'));
const text = (p, sel) => p.evaluate((s) => { const e = [...document.querySelectorAll(s)].find((x) => !x.closest('[hidden]')); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; }, sel);
const click = (p, sel, label) => p.evaluate(([s, l]) => {
  const b = [...document.querySelectorAll(s)].find((e) => !e.closest('[hidden]') && e.getClientRects().length && (!l || e.textContent.trim().startsWith(l)));
  if (!b) return false; b.click(); return true;
}, [sel, label]);
const frameText = (p) => p.evaluate(() => { const f = document.getElementById('fa-frame'); return f && !f.hidden ? f.innerText.replace(/\s+/g, ' ') : ''; });
const menuText = (p) => p.evaluate(() => { const e = document.getElementById('fa-menu'); return e && !e.hidden ? e.innerText.replace(/\s+/g, ' ') : ''; });
const fits = (p) => p.evaluate(() => {
  const r = document.querySelector('.fa-share:not([hidden]) .fa-sh-panel')?.getBoundingClientRect();
  return !!r && r.x >= -1 && r.y >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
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
      const shot = (p, what) => p.screenshot({ path: path.join(OUT, `share-${name}-${what}.png`) });
      const bob = await api(null, 'POST', '/api/players', { name: 'Bob', label: 'Phone' });
      const { world } = await api(bob.token, 'POST', '/api/worlds', { game: 'cragmoor', name: 'Misty Heath' });
      const { invite } = await api(bob.token, 'GET', `/api/worlds/${world.id}/invite`);

      const { ctx, p } = await page(b, vp, o);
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
      await p.keyboard.press('Escape'); await frame(p);
      const pm = await until(() => menuText(p).then((t) => (t ? t : null)));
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
      check(`${name}: Share world: "Invite to this world" (four words) and "My player card", side by side (stacked on a narrow screen)`, words?.split('-').length === 4 && cards.both && cards.side && /Invite to this world/i.test(inv || '') && /Amber Fen/.test(inv || ''), `${words} ${JSON.stringify(cards)} ${inv}`);
      check(`${name}: …with Always / Once (Always picked), the people row and Friends can play without me`, /Always/.test(inv) && /Once/.test(inv) && /Friends can play without me/.test(inv)
        && await p.evaluate(() => /Always/.test(document.querySelector('.fa-sh-invite .on, .fa-sh-invite [aria-pressed="true"]')?.textContent || '')), inv);
      check(`${name}: …inside the screen`, await fits(p));
      await shot(p, 'cards');
      await p.keyboard.press('Escape'); await frame(p);
      await until(() => p.evaluate(() => document.querySelector('.fa-share').hidden));
      // saving takes the world's picture
      await p.keyboard.press('Escape'); await frame(p);
      await until(() => menuText(p).then((t) => !t), 5000);
      const pic = await until(() => p.evaluate(async (id) => {
        const { vault } = await import('/kit/vault.js');
        const s = vault.store('cragmoor', `world.${id}`);
        const v = await s.get('kit.picture').catch(() => null);
        return typeof v === 'string' && v.startsWith('data:image/jpeg') ? v.length : null;
      }, wid), 15000, 500);
      check(`${name}: pausing saves the world's picture with it`, !!pic, String(pic));

      // ---------------------------------------------------------------- Select World: the kit's worlds screen
      await dbg('d.S.toTitle()');
      await until(async () => /Select World/.test(await frameText(p)), 15000);
      const list = await until(() => frameText(p).then((t) => (/Bob is playing/.test(t) && /Synced|Not synced/.test(t) ? t : null)), 40000, 500);
      check(`${name}: Select World lists Bob's world: "👥 Bob’s world" and "Bob is playing"`, /Misty Heath/.test(list || '') && /Bob’s world/.test(list || '') && /Bob is playing/.test(list || ''), list);
      check(`${name}: …your world with its picture, and the synced line`, /Amber Fen/.test(list || '') && await p.evaluate(() => !!document.querySelector('#fa-frame img.fa-frame-pic')) && /Synced|Not synced/.test(list || ''), list);
      check(`${name}: …the green light on the friend's world`, await p.evaluate(() => [...document.querySelectorAll('#fa-frame .fa-frame-item')].some((e) => /Misty Heath/.test(e.textContent) && e.querySelector('.fa-frame-livedot'))));
      await shot(p, 'worlds');
      // ⋯ on your world: Play, Share, Edit, Delete
      await p.evaluate(() => [...document.querySelectorAll('#fa-frame .fa-frame-more')].find((e) => /Amber Fen/.test(e.getAttribute('aria-label') || ''))?.click());
      const own = await until(() => frameText(p).then((t) => (/Delete/.test(t) ? t : null)));
      check(`${name}: ⋯ on your world: Play, Share, Edit, Delete`, ['Play', 'Share', 'Edit', 'Delete'].every((w) => (own || '').includes(w)), own);
      await shot(p, 'world-more');
      await p.keyboard.press('Escape'); await frame(p);
      await until(async () => /Select World/.test(await frameText(p)));
      await p.evaluate(() => [...document.querySelectorAll('#fa-frame .fa-frame-more')].find((e) => /Misty Heath/.test(e.getAttribute('aria-label') || ''))?.click());
      const theirs = await until(() => frameText(p).then((t) => (/Leave/.test(t) ? t : null)));
      check(`${name}: ⋯ on Bob's world: Play and Leave (no Share, Edit or Delete)`, /Play/.test(theirs || '') && !/Share|Edit|Delete/.test(theirs || ''), theirs);
      await p.keyboard.press('Escape'); await frame(p);
      await until(async () => /Select World/.test(await frameText(p)));
      // Multiplayer: Join a friend opens the scanner
      await dbg('d.homePage("multi")');
      const mp = await until(() => frameText(p).then((t) => (/Join a friend/.test(t) ? t : null)), 5000);
      check(`${name}: Multiplayer has Join a friend`, !!mp, await frameText(p));
      await p.evaluate(() => [...document.querySelectorAll('#fa-frame .fa-frame-item')].find((e) => /Join a friend/.test(e.textContent))?.click());
      check(`${name}: …it opens the scanner`, !!await until(() => p.evaluate(() => !!document.querySelector('.fa-share:not([hidden]) .fa-textbox-input')), 6000));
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
