// Knockabout on two phones: the title's Play a friend, invite, join, pick and ready, then the match in step on both (the
// kit's rooms in memory: lib/fakecloud.mjs; the kit's side: kit/tests/duo.mjs).
//
//   node games/knockabout/tests/duo.mjs

import { loadGame, check, done } from '../../../tools/tests/lib/kit-stub.mjs';
import { Lockstep } from '../../../kit/lockstep.js';
import { fakeHub } from '../../../tools/tests/lib/fakecloud.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
  await pick(ga, 2); ga.k.menu.choose('Invite');                       // Play a friend
  await both(300);
  gb.k.together.join(hub.world()); await both(1500);                   // (scanned)
  const label = (g) => g.k.menu.items().map((i) => i.label).join(' | ');
  check('Knockabout: invite, join with the code, both in the lobby', ga.k.together.link && gb.k.together.link && /Stage/.test(label(ga)) && /ready/.test(label(gb)), `${label(ga)} // ${label(gb)}`);
  check('…the host waits for the friend to be ready', ga.k.menu.items().some((i) => /to be ready/.test(i.label) && i.off));
  ga.k.menu.choose('Stage', 1); gb.k.menu.choose('Your fighter', 1); gb.k.menu.choose('I’m ready'); await both(300);
  check('…each sees what the other picked', ga.debug.s.net.otherFighter === gb.debug.s.opts.fighter && gb.debug.s.opts.stage === ga.debug.s.opts.stage && ga.debug.s.opts.stage === 1);
  ga.k.menu.choose('Fight!'); await both(2500);
  const a = ga.debug.s, b = gb.debug.s;
  check('Knockabout: the match runs in step on both phones', a.screen === b.screen && a.net?.ls?.frame > 60 && b.net?.ls?.frame > 60 && a.net.ls.desync == null && b.net.ls.desync == null, `${a.screen} frames ${a.net?.ls?.frame}/${b.net?.ls?.frame}`);
}

done();
