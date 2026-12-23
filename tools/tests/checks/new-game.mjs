// `npm run new` gives a game that works and passes the shared tests as it stands, touching nothing but its own
// folder, so two people can each add one. In a copy of the checkout (lib/scaffold.mjs); tools/tests/checks/new-game.cjs plays it.
//
//   node tools/tests/checks/new-game.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { scaffold, failures } from '../lib/scaffold.mjs';

const s = scaffold();
try {
  check('npm run new makes the game', s.ok, s.output.trim().split('\n')[0]);
  const changed = s.changed(), other = changed.filter((f) => !f.startsWith(`games/${s.id}/`));
  check('…and changes only its own folder', changed.length >= 3 && !other.length, other.join(', ') || changed.join(', '));
  const env = { FOLD_GAMES: s.id, MONKEY_SECS: '60' };
  for (const [test, what] of [['smoke/monkey', 'random play'], ['smoke/together', 'three phones together'], ['checks/files', 'the offline list has it'], ['checks/testmap', 'its changes have tests to run']]) {
    const r = await s.run(`tools/tests/${test}.mjs`, env);
    check(`a new game passes ${test} (${what})`, r.code === 0 && (!test.startsWith('smoke/') || r.out.includes(`${s.id}: `)), failures(r));
  }
  const own = await s.run(`games/${s.id}/tests/play.mjs`);
  check('…and its own first test, in its folder', own.code === 0, failures(own));
} finally { s.remove(); }
done();
