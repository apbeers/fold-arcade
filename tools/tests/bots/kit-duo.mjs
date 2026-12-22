// Contract of kit/duo.js (k.online.duo), in plain Node against the real platform server
// (lib/platform-server.mjs; needs uv): one phone hosts and shows a code, the other joins with it, both get
// the same input delay and play the same lockstep game, with messages the server accepts; leaving is
// noticed; a wrong code and no connection say so in plain words. Then Knockabout's "Play a friend" over it.
//
//   node tools/tests/bots/kit-duo.mjs

import { loadGame, check, done } from '../lib/kit-stub.mjs';
import { createVault } from '../../../kit/vault.js';
import { createCloud } from '../../../kit/vault-cloud.js';
import { createOnline } from '../../../kit/online.js';
import { Lockstep } from '../../../kit/lockstep.js';
import { fakeHub } from '../lib/fakecloud.mjs';
import { startServer } from '../lib/platform-server.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let srv;
try { srv = await startServer({ env: { RATE_CODES: '500' } }); } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }

let shown = null;
function phone(name) {
  const cloud = createCloud(createVault({ local: null, idb: null, report: false }), { url: srv.url, sockMaxWait: 1000 });
  cloud.setName(name);
  let closeCode = null;
  const ui = { showInvite: (code) => { shown = code; return new Promise((r) => { closeCode = r; }); }, askCode: async () => shown, close: () => closeCode?.() };
  return { cloud, online: createOnline({ cloud, game: 'knockabout', ui }) };
}

try {
  const A = phone('Ann'), B = phone('Bob');
  shown = null;
  const hosting = A.online.duo({ host: true });
  for (let i = 0; i < 200 && !shown; i++) await sleep(50);
  check('hosting shows a code', !!shown, String(!!shown));
  const [a, b] = await Promise.all([hosting, B.online.duo({ host: false })]);
  check('the friend joins with it: a link on both phones', !!a && !!b && a.isHost && !b.isHost && a.open && b.open);
  check('both pick the same input delay from the connection’s speed', a.delay === b.delay && a.delay >= 4 && a.delay <= 40, `${a.delay}/${b.delay}`);

  const phones = [a, b].map((link) => ({ ls: new Lockstep(link), log: [] }));
  const t0 = Date.now();
  for (let t = 0; (Date.now() - t0 < 20000) && phones.some((p) => p.ls.frame < 300); t++) {
    phones.forEach((p, i) => {
      p.ls.poll();
      p.ls.local((t * (i + 3)) % 5);
      if (p.ls.ready() && p.ls.frame < 300) { p.log.push(p.ls.inputs().join()); p.ls.advance(p.ls.frame); }
    });
    await sleep(16);
  }
  const secs = (Date.now() - t0) / 1000;
  const [pa, pb] = phones;
  check('5 s of lockstep through the server: identical frame for frame, at full speed', pa.ls.frame === 300 && pb.ls.frame === 300 && pa.log.join() === pb.log.join() && pa.ls.desync == null && secs < 9, `frames ${pa.ls.frame}/${pb.ls.frame} in ${secs.toFixed(1)} s`);

  b.close();
  for (let i = 0; i < 100 && !a.closed; i++) await sleep(50);
  check('when one leaves, the other’s link closes', a.closed);
  a.close();

  const C = phone('Cat');
  let said = null;
  shown = 'otter-maple-ruby-cedar';
  try { await C.online.duo({ host: false }); } catch (e) { said = e.message; }
  check('a wrong code says so in plain words', /code isn’t right/.test(said || ''), said);
  const D = createOnline({ cloud: createCloud(createVault({ local: null, idb: null, report: false }), { url: '' }), game: 'knockabout' });
  said = null;
  try { await D.duo({ host: true }); } catch (e) { said = e.message; }
  check('with no connection it says it needs the internet', /internet/.test(said || ''), said);
} catch (e) {
  check('no crash', false, e.stack);
}

// Knockabout: Play a friend → pick → Fight!, both phones in step (rooms in memory)
{
  const hub = fakeHub();
  const ga = await loadGame('knockabout'), gb = await loadGame('knockabout');
  for (const [g, name] of [[ga, 'Ann'], [gb, 'Bob']]) {
    g.k.online = hub.online('knockabout', name);
    g.k.net = { Lockstep };
    g.k.ui.blink = () => true;
    g.k.scores = { best: 0, submit: () => ({ best: false, rank: 1 }) };
    g.game.init(g.k);
  }
  const both = async (ms) => { for (let t = 0; t < ms; t += 16) { ga.game.update(1 / 60, ga.k); gb.game.update(1 / 60, gb.k); await sleep(16); } };
  // the game's own menu: move down to the row, then A
  const pick = async (g, row) => { for (let i = 0; i < row; i++) { g.tap('down'); await both(32); } g.tap('a'); await both(100); };
  ga.tap('a'); gb.tap('a'); await both(100);
  await pick(ga, 2); await pick(gb, 2);          // Play a friend
  await pick(ga, 0); await both(200);            // Host a match
  await pick(gb, 1); await both(1500);           // Join with a code
  check('Knockabout: host a match, join with its code, both reach the setup', ga.debug.s.screen === 'netsetup' && gb.debug.s.screen === 'netsetup', `${ga.debug.s.screen} ${gb.debug.s.screen}`);
  await pick(gb, 1); await both(300);            // Ready?
  await pick(ga, 4); await both(2500);           // Fight!
  const a = ga.debug.s, b = gb.debug.s;
  check('Knockabout: the match runs in step on both phones', a.screen === b.screen && a.net?.ls?.frame > 60 && b.net?.ls?.frame > 60 && a.net.ls.desync == null && b.net.ls.desync == null, `${a.screen} frames ${a.net?.ls?.frame}/${b.net?.ls?.frame}`);
}

await srv.stop?.();
done();
process.exit(process.exitCode);
