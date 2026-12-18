// Knockabout's match in Node: CPU matches finish with knockouts and no fighter runs away
// with it, the simulation is deterministic, two "phones" joined by a laggy fake link
// through kit/lockstep.js play the identical match, and the basics (smash attacks from a
// flick, shields, ledges, KO at high damage) work from input bits.
//
//   node tools/tests/bots/knockabout.mjs

import { check, done, loadGame } from '../lib/kit-stub.mjs';
import { createMatch, step, hashMatch, IN } from '../../../games/knockabout/sim.js';
import { FIGHTERS } from '../../../games/knockabout/fighters.js';
import { STAGES } from '../../../games/knockabout/stages.js';
import { Lockstep } from '../../../kit/lockstep.js';

const ids = FIGHTERS.map((f) => f.id);

// ---------------------------------------------------------------- CPU matches
{
  const wins = {}; let frames = 0, unfinished = 0, kos = 0;
  const N = 24;
  for (let i = 0; i < N; i++) {
    const m = createMatch({ fighters: [{ fighter: ids[i % 4], cpu: 3 }, { fighter: ids[(i >> 2) % 4], cpu: 3 }], stage: i % 3, stocks: 2, seed: 1000 + i });
    let n = 0;
    while (!m.over && n < 60 * 60 * 4) { step(m, []); n++; }
    frames += n;
    if (!m.over) { unfinished++; continue; }
    kos += m.fighters.reduce((a, f) => a + f.falls, 0);
    const w = m.fighters[m.winner]?.name || 'none';
    wins[w] = (wins[w] || 0) + 1;
  }
  check('hard CPU matches all finish, with knockouts', unfinished === 0 && kos >= N * 2, `${N} matches, ${(frames / N / 60).toFixed(0)} s average, ${kos} KOs`);
  const most = Math.max(...Object.values(wins));
  check('no fighter wins nearly every match', most <= N * 0.5 && Object.keys(wins).length >= 3, JSON.stringify(wins));
  // four fighters at once, each stage
  for (let st = 0; st < STAGES.length; st++) {
    const m = createMatch({ fighters: ids.map((id) => ({ fighter: id, cpu: 2 })), stage: st, stocks: 1, seed: 77 + st });
    let n = 0;
    while (!m.over && n < 60 * 60 * 5) { step(m, []); n++; }
    check(`4-fighter match on ${STAGES[st].name} ends`, m.over, `${(n / 60).toFixed(0)} s`);
  }
}

// ---------------------------------------------------------------- determinism
{
  const run = () => {
    const m = createMatch({ fighters: [{ fighter: 'fern', cpu: 2 }, { fighter: 'gearjack', cpu: 3 }, { fighter: 'wisp', cpu: 1 }], stage: 1, stocks: 3, seed: 7 });
    const hs = [];
    for (let i = 0; i < 4000; i++) { step(m, [0, 0, 0]); if (i % 500 === 0) hs.push(hashMatch(m)); }
    return hs.join(',');
  };
  check('the same seed and inputs give the same match', run() === run());
}

// ---------------------------------------------------------------- lockstep over a laggy link
{
  // two fake links, delivering after a random delay (in steps), sometimes in bursts
  const mk = (isHost) => ({ isHost, queue: [], open: true, closed: false, out: null, send(m) { this.out.push({ at: T + 1 + Math.floor(rand() * 5), m: JSON.parse(JSON.stringify(m)) }); return true; }, receive() { const q = this.queue; this.queue = []; return q; } });
  let T = 0, seed = 99;
  const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const A = mk(true), B = mk(false);
  const wireAB = [], wireBA = [];
  A.out = wireAB; B.out = wireBA;
  const deliver = (wire, to) => { for (let i = wire.length - 1; i >= 0; i--) if (wire[i].at <= T) { to.queue.push(wire[i].m); wire.splice(i, 1); } };
  const cfg = { fighters: [{ fighter: 'brick', cpu: 0 }, { fighter: 'wisp', cpu: 0 }, { fighter: 'fern', cpu: 2 }], stage: 0, stocks: 3 };
  const mA = createMatch({ ...cfg, seed: 5 }), mB = createMatch({ ...cfg, seed: 5 });
  const lA = new Lockstep(A, { delay: 3 }), lB = new Lockstep(B, { delay: 3 });
  const hA = new Map(), hB = new Map();
  // each "player" mashes buttons from their own random stream
  let sa = 1, sb = 2;
  const pick = (st) => { const r = (st * 16807) % 2147483647; return [r, [IN.LEFT, IN.RIGHT, IN.A, IN.B, IN.JUMP, IN.SHIELD, IN.A | IN.SMASH | IN.RIGHT, IN.UP | IN.A, 0, 0][r % 10]]; };
  let ba = 0, bb = 0;
  for (T = 0; T < 3000; T++) {
    deliver(wireAB, B); deliver(wireBA, A);
    if (T % 6 === 0) { [sa, ba] = pick(sa); [sb, bb] = pick(sb); }
    for (const [ls, m, bits, hs] of [[lA, mA, ba, hA], [lB, mB, bb, hB]]) {
      ls.poll(); ls.local(bits);
      while (ls.ready()) { step(m, ls.inputs()); const h = hashMatch(m); hs.set(m.frame, h); ls.advance(h); }
    }
  }
  const f = Math.min(mA.frame, mB.frame);
  check('two phones over a laggy link stay in step', f > 2500 && lA.desync == null && lB.desync == null, `frames ${mA.frame} / ${mB.frame}`);
  let same = 0, diff = 0;
  for (const [fr, h] of hA) if (hB.has(fr)) { if (hB.get(fr) === h) same++; else diff++; }
  check('both phones play the identical match, frame by frame', same > 2500 && diff === 0, `${same} frames equal, ${diff} differ`);
}

// ---------------------------------------------------------------- the basics, from input bits
const solo = (fighter = 'gearjack', other = 'brick', stage = 2) => createMatch({ fighters: [{ fighter, cpu: 0 }, { fighter: other, cpu: 0 }], stage, stocks: 3, seed: 3 });
const run = (m, frames, b0 = 0, b1 = 0) => { for (let i = 0; i < frames; i++) step(m, [typeof b0 === 'function' ? b0(i) : b0, typeof b1 === 'function' ? b1(i) : b1]); };
{
  const m = solo();
  const [a, b] = m.fighters;
  a.x = -10; b.x = 14; a.face = 1; run(m, 5);
  b.dmg = 120;
  run(m, 1, IN.A | IN.SMASH | IN.RIGHT);
  run(m, 200, IN.RIGHT | IN.SMASH);
  check('a smash at 120% knocks a fighter out', b.stocks === 2 || b.falls === 1, `${b.name} stocks ${b.stocks}, x ${b.x.toFixed(0)}`);
}
{
  const m = solo();
  const [a, b] = m.fighters;
  a.x = -10; b.x = 12; a.face = 1; run(m, 5);
  run(m, 1, IN.A | IN.RIGHT, IN.SHIELD); run(m, 40, IN.RIGHT, IN.SHIELD);
  check('a shield blocks the hit', b.dmg === 0 && b.shield < 50, `damage ${b.dmg}, shield ${b.shield.toFixed(1)}`);
}
{
  const m = solo();
  const [a, b] = m.fighters;
  a.x = -10; b.x = 14; a.face = 1; run(m, 5);
  run(m, 1, IN.A | IN.RIGHT); run(m, 40);
  const tilt = b.dmg;
  b.dmg = 0; b.x = 14; a.x = -10; b.kvx = b.kvy = 0; run(m, 60);
  run(m, 1, IN.A | IN.SMASH | IN.RIGHT); run(m, 60);
  check('flick + A is a smash (more damage than a tilt)', tilt > 0 && b.dmg > tilt * 1.5, `tilt ${tilt}%, smash ${b.dmg}%`);
}
{
  const m = solo('fern', 'brick', 0);
  const [a] = m.fighters;
  const mp = STAGES[0].main;
  a.x = mp.x1 + 12; a.y = -6; a.ground = false; a.state = 'fall'; a.vy = 1; a.face = -1;
  let grabbed = false;
  for (let i = 0; i < 40 && !grabbed; i++) { run(m, 1); grabbed = a.state === 'ledge'; }
  check('falling past the stage edge grabs the ledge', grabbed, `state ${a.state}, x ${a.x.toFixed(0)}, y ${a.y.toFixed(0)}`);
  run(m, 20); run(m, 1, IN.UP); run(m, 10);
  check('up climbs back onto the stage', a.ground && a.x < mp.x1, `state ${a.state} x ${a.x.toFixed(0)}`);
}
{
  const m = solo('wisp', 'brick', 0);
  const [a] = m.fighters;
  run(m, 1, IN.JUMP); run(m, 10, IN.JUMP); run(m, 1); run(m, 1, IN.JUMP); run(m, 1); run(m, 1, IN.JUMP);
  check('Wisp has three jumps', a.jumps === 0 && a.vy < 0, `jumps left ${a.jumps}`);
}

// ---------------------------------------------------------------- the game module (menus)
{
  const g = await loadGame('knockabout');
  g.game.init(g.k);
  for (let i = 0; i < 5; i++) g.game.update(1 / 60, g.k);
  g.tap('a');
  check('title → menu', g.debug.s.screen === 'menu');
  g.tap('a');
  check('Versus CPU → setup', g.debug.s.screen === 'setup');
  // tap "Fight!" on the screen (row 5)
  const y = 112 + 5 * 17;
  g.ctl.ptr = { x: 160, y, down: true, pressed: true, released: false }; g.game.update(1 / 60, g.k);
  g.ctl.ptr = { x: 160, y, down: false, pressed: false, released: true }; g.game.update(1 / 60, g.k); g.ctl.ptr = null;
  check('tapping Fight! starts a match', g.debug.s.screen === 'match');
  let n = 0;
  g.ctl.held = new Set(['a']);
  while (g.debug.s.screen === 'match' && n < 60 * 60 * 6) { g.ctl.x = Math.sin(n / 40); g.game.update(1 / 60, g.k); n++; }
  g.ctl.held = new Set();
  check('a match plays out to the results', g.debug.s.screen === 'results', `${(n / 60).toFixed(0)} s`);
  g.tap('b');
  check('B goes back from results', g.debug.s.screen === 'menu');
}

done();
