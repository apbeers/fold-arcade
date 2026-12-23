// The Cragmoor leave-and-come-back tests' shared start (games/cragmoor/tests/slow/leave-rejoin.cjs, leave-rejoin-alone.cjs): a platform
// server, a browser, and the tools to open a world as a player does and see it end in playing or in a plain message,
// within LIMIT. Two files, so neither has the other's pages slowing it: LIMIT is what a player gets.

const { BASE, DUO_OPEN, launch, page, check, done, until, frame } = require('../../../../tools/tests/lib/browser.cjs');

const LIMIT = 15000;
async function start() {
  let srv;
  try {
    const { startServer } = await import('../../../../tools/tests/lib/platform-server.mjs');
    srv = await startServer({ env: { RATE_CODES: '500' } });
  } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }
  const b = await launch({ gl: true });
  const URL_ = `${BASE}play.html?g=cragmoor&server=${encodeURIComponent(srv.url)}`;
  const PHONE = [DUO_OPEN, { duo: true, standalone: true, inner: 869, draws: 'asked', low: true }];
  const COMPUTER = [{ width: 1280, height: 800 }, { desktop: true, draws: 'asked', low: true }];
  const dbg = (P, src) => P.p.evaluate(async (src) => new Function('d', src)((await import('/games/cragmoor/game.js'))._debug), src).catch(() => null);
  const said = (P) => P.p.evaluate(async () => (await import('/kit/notice.js')).notices()).catch(() => []);
  const playing = (P) => dbg(P, 'return d.S.phase === "play" && !d.S.player.frozen');
  const at = (P) => dbg(P, 'return { p: d.S.phase, role: d.T.role, room: !!d.T.s, w: d.T.welcomed, note: d.S.notice?.text || null }');
  const title = async (P) => { await P.p.goto(URL_); await until(() => dbg(P, 'return !!d.S && !!d.world && d.S.phase === "title"'), 20000); await dbg(P, 'd.force.view = 3; return 1'); };
  // The world picked in its list (one's own under Singleplayer, a friend's under Multiplayer), as a player does: Play
  async function openIt(P, name) {
    await until(() => dbg(P, `return d.titlePage() && d.home.known && ['multi', 'single'].some((page) => {
      d.homePage(page);
      const i = (d.titlePage().list?.rows || []).findIndex((w) => w.name === ${JSON.stringify(name)});
      return i >= 0 && Object.assign(d.home, { sel: i, focus: -1 });
    })`), 10000);
    await frame(P.p);
    await P.p.keyboard.press(P.desk ? 'Space' : 'z');      // (A)
    return Date.now();
  }
  // Playing it (and online), or a plain message on the menu: within the limit
  async function ends(P, t0, want = () => playing(P)) {
    let msg = null;
    const ok = await until(async () => { if (await want()) return 'playing'; msg = (await at(P))?.note || (await waiting(P)).failed; return msg && 'message'; }, LIMIT, 100);
    const st = ok ? undefined : await dbg(P, 'return { frozen: d.S.player.frozen, playT: d.S.playT, writes: d.world?.pendingWrites.size, ready: d.world?.ready }');
    return { ok, ms: Date.now() - t0, msg, st, page: ok ? undefined : await P.p.evaluate(() => document.body.innerText.split('✕').pop().slice(0, 200)).catch(() => null) };
  }
  const waiting = (P) => P.p.evaluate(() => { const f = document.getElementById('fa-frame'), t = f && !f.hidden ? f.innerText.replace(/\s+/g, ' ') : ''; return { text: t, cancel: /Cancel/.test(t), failed: /Try again/.test(t) ? t : null }; }).catch(() => ({ text: '' }));
  const leave = (P) => dbg(P, 'd.S.toTitle(); return 1');
  const hosting = (P) => async () => (await playing(P)) && (await dbg(P, 'return d.T.role === "host"'));

  // A phone that makes a world and hosts it: { ctx, p, name }
  async function host() {
    const A = await page(b, ...PHONE);
    await title(A);
    for (let i = 0; i < 4 && (await dbg(A, 'return d.S.phase')) === 'title'; i++) { await A.p.keyboard.press('z'); await A.p.waitForTimeout(400); }
    check('the phone plays a world of its own', await until(() => playing(A), 60000, 300));
    A.name = await dbg(A, 'return d.S.name');
    await dbg(A, 'd.T.goOnline(); return 1');
    await until(hosting(A), 30000, 200);
    return A;
  }
  // The file's checks, then everything closed
  async function run(checks) {
    try { await checks(); } catch (e) { check('the test ran to its end', false, e.stack.slice(0, 400)); }
    await b.close();
    await srv.stop();
    done();
  }
  return { b, srv, PHONE, COMPUTER, dbg, said, playing, at, title, openIt, ends, waiting, leave, hosting, host, run };
}

module.exports = { LIMIT, start };
