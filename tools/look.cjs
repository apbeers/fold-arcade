// See a game as players do: open it on one or more phones, press things, take pictures. For looking, not a test.
//
//   node tools/look.cjs <game> "<steps>" [--closed] [--phones 3]        (server: tools/test-server.sh start)
//   node tools/look.cjs snake "pick Play; hold right 1; tap up; wait 0.5; shot"
//   node tools/look.cjs karts3d "hold a 3; 2: hold left 1; shot" --phones 2
//
// Steps, in turn, split by ";"   a "2:" in front: on the second phone (else the first; shot: on all of them)
//   pick <words>        the menu item with these words          tap <button>, hold <button> <secs>    a b x y l r up down
//   wait <secs>         shot [name]                                                                    left right start select
//   do <code>           JavaScript with d, the game's _debug, and k: do d.state.score = 90     prints what it returns
// --closed: the Duo closed (the status bar covers the top right corner). --phones: friends, in one round: invited, joined and
// started, against a platform server run here (uv). Pictures: tools/tests/out/look-<game>-<name>.png, the whole phone.

const path = require('node:path');
const { BASE, OUT, DUO_OPEN, launch, page, until, gameReady, frame } = require('./tests/lib/browser.cjs');

const KEYS = { a: 'z', b: 'x', x: 'c', y: 'v', l: 'q', r: 'e', up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', start: 'Enter', select: 'Shift' };
const DUO_CLOSED = { width: 466, height: 596 };

(async () => {
  const args = process.argv.slice(2), closed = args.includes('--closed'), at = args.indexOf('--phones');
  const n = at < 0 ? 1 : Math.max(1, Math.min(4, +args[at + 1] || 2));
  const [id, steps = 'shot'] = args.filter((a, i) => !a.startsWith('--') && (at < 0 || i !== at + 1));
  const { gameIds, is3d } = await import('./tests/lib/games.mjs');
  if (!gameIds().includes(id)) { console.error(`Which game? ${gameIds().join(', ')}`); process.exit(1); }
  const srv = n > 1 ? await (await import('./tests/lib/platform-server.mjs')).startServer() : null;
  const b = await launch({ gl: is3d(id) });
  const phones = [];
  // the game's own copy of its module is the page's, so its _debug is the running game's
  const run = (P, code) => P.p.evaluate(async ([g, code]) => {
    const d = (await import(`/games/${g}/game.js`))._debug;
    const out = await new Function('d', 'k', code)(d, window.__FA_TEST__.k);
    try { return JSON.parse(JSON.stringify(out ?? null)); } catch { return String(out); }
  }, [id, code]);
  const pick = async (P, words) => {
    const item = P.p.locator('#fa-frame .fa-frame-item, #fa-menu .fa-frame-item').filter({ hasText: words, visible: true }).first();
    await item.click({ timeout: 5000 });
  };
  const shot = async (name) => {
    for (const [i, P] of phones.entries()) {
      await frame(P.p);
      const file = path.join(OUT, `look-${id}-${name}${n > 1 ? `-${i + 1}` : ''}.png`);
      await P.p.screenshot({ path: file });
      console.log(file);
    }
  };
  try {
    const more = srv ? `&server=${encodeURIComponent(srv.url)}` : '';
    for (let i = 0; i < n; i++) {
      const P = await page(b, closed ? DUO_CLOSED : DUO_OPEN, { duo: true, standalone: true, ...(closed ? {} : { inner: 869 }) });
      phones.push(P);
      await P.p.goto(`${BASE}play.html?g=${id}${more}`); await gameReady(P.p, 30000);
      if (srv) await P.p.evaluate(async (name) => { const { cloud } = await import('/kit/vault-cloud.js'); cloud.setName(name); await cloud.request('PATCH', '/api/me', { name }); }, ['Ann', 'Bob', 'Cat', 'Dan'][i]);
    }
    if (srv) {
      const [A, ...rest] = phones;
      await run(A, 'k.together.invite()');
      if (!await until(() => run(A, 'return !!k.together.room?.code && k.together.at === "lobby"'), 15000)) throw new Error('no lobby: has this game `together`?');
      const code = await run(A, 'return k.together.room.code.code');
      for (const P of rest) {
        const world = await P.p.evaluate(async (c) => { const { cloud } = await import('/kit/vault-cloud.js'); return cloud.joinInvite(c); }, code);
        await P.p.goto(`${BASE}play.html?g=${id}${more}&world=${world.id}`); await gameReady(P.p, 30000);
      }
      if (!await until(() => run(A, `return k.together.players().length === ${n}`), 20000)) throw new Error('not everyone came into the lobby');
      await A.p.locator('#fa-frame .fa-frame-item.main').first().click();
      if (!await until(async () => (await Promise.all(phones.map((P) => run(P, 'return k.together.at')))).every((x) => x === 'playing'), 15000)) throw new Error('the round did not start on every phone');
    }
    let shots = 0;
    for (const step of steps.split(';').map((s) => s.trim()).filter(Boolean)) {
      const [, who, what, rest = ''] = step.match(/^(?:(\d):\s*)?(\w+)\s*([\s\S]*)$/) || [];
      const P = phones[(who || 1) - 1], [button, secs] = rest.split(/\s+/);
      if (!P) throw new Error(`"${step}": there is no phone ${who}`);
      if ((what === 'tap' || what === 'hold') && !KEYS[button]) throw new Error(`"${step}": the buttons are ${Object.keys(KEYS).join(' ')}`);
      if (what === 'pick') await pick(P, rest);
      else if (what === 'tap') await P.p.keyboard.press(KEYS[button], { delay: 60 });
      else if (what === 'hold') { await P.p.keyboard.down(KEYS[button]); await P.p.waitForTimeout(1000 * (+secs || 1)); await P.p.keyboard.up(KEYS[button]); }
      else if (what === 'wait') await P.p.waitForTimeout(1000 * (+rest || 1));
      else if (what === 'shot') { shots++; await shot(rest || `${shots}`); }
      else if (what === 'do') console.log(JSON.stringify(await run(P, /^return\b|;/.test(rest) ? rest : `return (${rest})`)));
      else throw new Error(`"${step}": pick, tap, hold, wait, shot or do`);
      await frame(P.p);
    }
    if (!shots) await shot('1');
  } catch (e) { console.error(e.message); process.exitCode = 1; await shot('stopped').catch(() => {}); } finally {
    for (const [i, P] of phones.entries()) for (const e of P.p.errors) { console.error(`phone ${i + 1}: ${e}`); process.exitCode = 1; }
    await b.close(); await srv?.stop();
  }
})();
