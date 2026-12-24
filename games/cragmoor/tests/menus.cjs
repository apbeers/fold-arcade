// Cragmoor's own menus (title.js, screens.js): at the closed Duo's size (466 x 596) and a plain phone, every
// label of every page and screen stays inside the 320 x 225 game screen and below the status bar's rows, fits its
// box without running over it (drawn text measured on the real canvas), and the tab row stays on one line, clear
// of the ✕. Pages: the main menu, Select World (with several long names), Create, Edit, the delete question,
// Multiplayer; Options (Survival and Creative), Bag, Craft, Chest, Items, Players, Guide, Where do you start.
//
//   node games/cragmoor/tests/menus.cjs    (server: tools/test-server.sh start)

const { BASE, launch, page, check, done, until } = require('../../../tools/tests/lib/browser.cjs');

const SIZES = [['closed Duo', { width: 466, height: 596 }, { duo: true, standalone: true }], ['plain phone', { width: 390, height: 844 }, { standalone: true }]];

(async () => {
  const b = await launch({ gl: true });
  for (const [label, vp, opts] of SIZES) {
    const { p } = await page(b, vp, { ...opts, fast3d: true, draws: 'asked' });
    const dbg = (fn, arg) => p.evaluate(async ([src, a]) => {
      const m = await import('/games/cragmoor/game.js');
      const AF = Object.getPrototypeOf(async () => {}).constructor; try { return await new AF('d', 'a', src)(m._debug, a); } catch (e) { return 'ERR ' + e.message; }
    }, [fn, arg]);
    await p.goto(BASE + 'play.html?g=cragmoor');
    await until(() => dbg('return d.S && d.S.phase === "title" && d.home ? 1 : null'), 60000, 300);

    // draw one frame on a scratch canvas, recording every text (its box in game pixels, measured)
    const probe = async (setup, draw) => { const r = await dbg(`${setup}
      const c = document.createElement('canvas'); c.width = 960; c.height = 675; const g = c.getContext('2d');
      const seen = [], ft = g.fillText.bind(g);
      g.fillText = (t, x, y) => { const w = g.measureText(t).width, a = g.textAlign; seen.push({ t: String(t), x, y, w, a, size: parseFloat(g.font.match(/([\\d.]+)px/)?.[1] || 8) }); };
      g.translate(0, 0);
      const k = d.kk;
      ${draw ? `${draw}; if (0)` : ''}
      if (d.S.phase === 'title') { const m = await import('/games/cragmoor/title.js'); m.drawTitle(g, k, !!d.S.ui); if (d.S.ui) { const s = await import('/games/cragmoor/screens.js'); s.drawScreen(g, d.S, null); } }
      else { const s = await import('/games/cragmoor/screens.js'); s.drawScreen(g, d.S, null); }
      return seen.filter((s, i) => !(seen[i + 1] && seen[i + 1].t === s.t && Math.abs(seen[i + 1].x - s.x) < 1 && Math.abs(seen[i + 1].y - s.y) < 1));`); if (typeof r === 'string') throw new Error(r); return r; };
    const inside = (seen, name) => {
      const bad = seen.filter((s) => { const l = s.a === 'center' ? s.x - s.w / 2 : s.a === 'right' ? s.x - s.w : s.x, r = l + s.w; return l < 0 || r > 320 || s.y - s.size / 2 < 40 || s.y + s.size / 2 > 225; });
      check(`${label}: ${name}: every label inside the screen, below the status bar`, !bad.length && seen.length > 0, JSON.stringify(bad.slice(0, 3)));
    };
    const fits = async (name) => {   // a page's buttons: the text of each fits inside its box
      const items = await dbg('return d.titlePage().items.filter((o) => o.b).map((o) => ({ label: o.label, row: !!o.row, b: o.b }))');
      const seen = await probe('');
      const bad = [];
      for (const it of items) {
        const t = seen.filter((s) => s.x >= it.b.x - 1 && s.x <= it.b.x + it.b.w + 1 && s.y >= it.b.y && s.y <= it.b.y + it.b.h);
        for (const s of t) { const l = s.a === 'center' ? s.x - s.w / 2 : s.a === 'right' ? s.x - s.w : s.x; if (l < it.b.x - 0.5 || l + s.w > it.b.x + it.b.w + 0.5) bad.push(s.t); }
      }
      check(`${label}: ${name}: no button text runs over its button`, !bad.length, bad.join(' | '));
      inside(seen, name);
    };

    // worlds with long names
    await dbg(`const names = ['Amber Moor of the Long and Winding Hollows', 'Quiet Barrow', 'A friend with a very long world name indeed', 'Sunken Downs', 'Frost Glen', 'Ember Tor'];
      const list = names.map((n, i) => ({ id: 'w' + i, name: n, seed: i, mode: ['survival', 'peaceful', 'creative'][i % 3], day: 12 + i, at: Date.now() - i * 1e6, kept: i === 2 ? 'Made by a newer Cragmoor' : undefined }));
      d.kk.store.set('worlds', list);
      // (two of them a friend's, with a long name of their own: under Multiplayer)
      const long = { id: 'q', name: 'Quiet Beetle Of The Far North' };
      d.kk.worlds.list = async () => list.map((w, i) => ({ id: w.id, name: w.name, role: i === 3 || i === 0 ? 'member' : 'owner', owner: i === 0 ? long : null, local: true, here: i === 0 ? [long, long] : [], picture: null }));
      d.homePage('main'); return 1`);
    await until(() => dbg('d.homePage("multi"); return d.titlePage().list.rows.length > 1'), 15000);
    for (const page of ['main', 'single', 'create', 'edit', 'multi']) {
      await dbg(`d.homePage('${page}', ${page === 'edit' ? "{ target: 'w0', edit: { name: 'Amber Moor of the Long and Winding Hollows', mode: 'peaceful' } }" : '{}'}); d.S.ui = null; return 1`);
      await fits(`the ${page} page`);
    }
    await dbg("d.homePage('single'); d.home.sel = 0; return 1");
    await dbg("d.homePage('confirm', { confirm: { title: 'Delete Amber Moor of the Long and Winding Hollows?', verb: 'Delete', text: ['It goes for everyone: Quiet Beetle, Amber Fox and 3 others too.', 'You can bring it back at any time:', 'Settings on the home screen, Archived saves.'], go() {} } }); return 1");
    await fits('the delete question');
    await dbg("d.homePage('main'); return 1");
    inside(await probe("d.openOptions(false); "), 'Options from the main menu');
    await dbg('d.S.ui = null; return 1');

    // in a world: the tabs and every screen
    await dbg('d.kk.store.set("worlds", []); d.homePage("create"); d.S.startQueued = true; return 1');
    await until(() => dbg("return d.S.phase === 'play' && !d.S.player.frozen ? 1 : null"), 60000, 300);
    for (const creative of [false, true]) {
      await dbg(`d.S.creative = ${creative}; d.S.togetherRows = () => [{ label: 'Share this world with another phone', value: 'Not yet' }, { label: 'Players', value: '2' }]; d.S.togetherHelp = () => ['Two phones on one Wi-Fi']; return 1`);
      const screens = creative ? ['bag', 'items', 'craft', 'options', 'together', 'guide'] : ['bag', 'craft', 'options', 'guide'];
      for (const sc of screens.concat(creative ? [] : ['chest'])) {
        const seen = await probe(`d.openScreen(d.S, '${sc}', ${sc === 'chest' ? "{ chest: { key: 'x', slots: Array(27).fill(null) } }" : '{}'});
          if ('${sc}' === 'options') d.S.ui.cursor = 17;`);
        inside(seen.filter((s) => s.y > 56 || /✕|L \/ R|Bag|Craft|Chest|Options|Items|Players|Guide/.test(s.t)), `${creative ? 'Creative ' : ''}${sc} screen`);
      }
      // the tab row: one line (same y), each label inside its own tab, none over the ✕
      await dbg(`d.openScreen(d.S, 'bag', ${creative ? '{ chest: { key: "x", slots: Array(27).fill(null) } }' : '{}'}); d.S.togetherRows = () => []; d.S.playingTogether = () => true; return 1`);
      const row = (await probe('')).filter((s) => s.y > 41 && s.y < 56);
      const tabs = row.filter((s) => s.a === 'center' && s.t !== '✕ B');
      const close = row.find((s) => s.t === '✕ B');
      const ys = new Set(tabs.map((s) => s.y));
      const spans = tabs.map((s) => [s.x - s.w / 2, s.x + s.w / 2]).sort((a, c) => a[0] - c[0]);
      const apart = spans.every((q, i) => i === 0 || q[0] >= spans[i - 1][1]);
      check(`${label}: ${creative ? 'Creative ' : ''}tab row (${tabs.length} tabs) is one line, apart from each other and from ✕`, tabs.length >= 4 && ys.size === 1 && apart && spans.at(-1)[1] < close.x - close.w / 2 + 0.5, JSON.stringify({ ys: [...ys], spans, close: close && [close.x, close.w] }));
      await dbg('d.S.ui = null; d.S.playingTogether = () => false; return 1');
    }
    // Where do you start?
    inside(await probe(`d.S.joining = { who: 'Somebody', near: [0, 0, 0] }; d.openScreen(d.S, 'joinspot', { only: true, text: 'You’re joining A very long world name indeed', cursor: 0,
      choices: [{ label: 'Next to Somebody With A Long Name', go() {} }, { label: 'Where I left off', sub: 'You haven’t been here yet', go() {} }] });`), 'Where do you start?');
    // Where do you wake? (all it can offer: three friends with long names)
    inside(await probe(`d.S.ui = null; d.S.joining = null; d.S.deadT = 3; d.S.bed = null;
      d.S.others = [1, 2, 3].map((id) => ({ id, x: 0, y: 70, z: 0 })); d.T.nameOf = () => 'Quiet Beetle Of The Far And Distant North'; const wake = await import('/games/cragmoor/wake.js');`, 'wake.drawWake(g)'), 'Where do you wake?');
    await p.context().close();
  }
  await b.close();
  done();
})();
