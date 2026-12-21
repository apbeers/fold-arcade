// The rule that every saved version has a way up: for each game, saveMigrations has a conversion for every
// version above 1 up to its saveVersion; Cragmoor's save and world formats have a step for each version; every
// kit record kind above version 1 has a migration script that declares it (`kinds: { <kind>: <version> }`, one
// per version); and the layout versions are covered by a chain of scripts from 0. A change to a version without
// its conversion fails here.
//
//   node tools/tests/bots/kit-versions.mjs

import { GAMES } from '../../../games/games.js';
import { MIGRATIONS } from '../../../kit/migrate.js';
import { KINDS, LAYOUT_VERSION } from '../../../kit/versions.js';
import { loadGame, check, done } from '../lib/kit-stub.mjs';

const missing = (version, steps) => { const out = []; for (let n = 2; n <= version; n++) if (typeof steps?.[n] !== 'function') out.push(n); return out; };

for (const { id } of GAMES) {
  const g = await loadGame(id);
  const v = g.game.saveVersion || 1;
  check(`${id}: every save version up to ${v} has a conversion (saveMigrations)`, !missing(v, g.game.saveMigrations).length, `missing ${missing(v, g.game.saveMigrations)}`);
  if (id === 'cragmoor') {
    const F = g.debug.F;
    check('cragmoor: every world save version up to F.save has a step (saveSteps)', !missing(F.save, F.saveSteps).length, `missing ${missing(F.save, F.saveSteps)}`);
    const gone = []; for (let n = 2; n <= F.world; n++) if (!F.worldSteps?.[n] || typeof F.worldSteps[n].chunk !== 'function' || typeof F.worldSteps[n].changes !== 'function') gone.push(n);
    check('cragmoor: every world format up to F.world has a step (worldSteps: chunk and changes)', !gone.length, `missing ${gone}`);
  }
}
for (const [kind, v] of Object.entries(KINDS)) {
  const gone = [];
  for (let n = 2; n <= v; n++) if (!MIGRATIONS.some((s) => s.kinds?.[kind] === n)) gone.push(n);
  check(`record kind ${kind} (version ${v}): every version above 1 has a migration script`, !gone.length, `no script brings ${kind} to ${gone}`);
}
let at = 0;
for (const s of MIGRATIONS) if (s.from <= at) at = Math.max(at, s.to);
check(`the migration scripts reach the layout version (${LAYOUT_VERSION}) from 0`, at >= LAYOUT_VERSION, `reach ${at}`);
done();
