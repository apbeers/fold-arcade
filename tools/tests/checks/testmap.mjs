// Which tests a change needs (tools/tests/map.mjs), kept true as people add games, kit files and tests: every test is run
// by some change outside the tests; every file has a rule; every test named in a list exists; a change to one game runs
// that game's tests and no other's, one to the platform none of a real game's. And the folders mean what they say: a
// game's tests load that game alone, the platform's no real game.
//
//   node tools/tests/checks/testmap.mjs

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { check, done } from '../lib/kit-stub.mjs';
import { ROOT, SMOKE, CHECKS, GATE, ALWAYS, PATHS, KIT_PARTS, gameParts, allTests, expand, gameIds, testsOf, smokeFor, partTests, plan, isSlow } from '../map.mjs';

const tests = allTests();
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter((f) => f && existsSync(join(ROOT, f)));
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
const outside = files.filter((f) => !/(^|\/)tests\//.test(f));

// ---- every test is chosen by a change to something other than the tests, and every file has a rule
{
  const reached = new Set(), unknown = [];
  for (const f of outside) { const p = plan([f]); if (p.full.length) unknown.push(f); else for (const t of p.runs.keys()) reached.add(t); }
  const orphans = tests.filter((t) => !reached.has(t));
  check('every test runs for some change outside the tests (run.sh --changed can reach it)', !orphans.length,
    orphans.length ? `not reached: ${orphans.join(', ')}. Name it after the file it tests, or add it to its owner's tests/lib/parts.mjs` : `${tests.length} tests`);
  check('every file in the repository has a rule (none runs everything by surprise)', !unknown.length, unknown.slice(0, 12).join(', ') || `${files.length} files`);
  const strays = files.filter((f) => /(^|\/)tests\/([^/]+\/)*[^/]+\.[mc]js$/.test(f) && !/^(server|games\/_template)\//.test(f) && !tests.includes(f) && !/\/tests\/(lib|games|tools|out)\/|^tools\/tests\/map\.mjs$/.test(f));
  check('every script in a tests folder is a test the runner knows, or in its lib/', !strays.length, strays.join(', ') || 'yes');
}
// ---- the platform: every file of it is tested by name or by list
{
  const lonely = files.filter((f) => /^kit\/(?!tests\/).*\.(js|css)$/.test(f) && !/^kit\/kit\./.test(f) && !partTests('kit', KIT_PARTS, f.slice(4), tests).length);
  check('every kit file has a test named after it or a line in kit/tests/lib/parts.mjs', !lonely.length, lonely.join(', ') || 'yes');
}
// ---- what the lists name exists
{
  const lists = [['kit', KIT_PARTS], ...Object.entries(gameParts).map(([g, parts]) => [`games/${g}`, parts])];
  const missing = lists.flatMap(([owner, parts]) => Object.values(parts).flat().map((t) => `${owner}/tests/${t}`))
    .concat(Object.keys(SMOKE), CHECKS, GATE, ALWAYS, PATHS.flatMap(([, t]) => t)).filter((p) => !expand([p], tests).length);
  check('every test named in a list exists', !missing.length, [...new Set(missing)].join(', ') || 'yes');
  const stale = lists.flatMap(([owner, parts]) => Object.keys(parts).map((f) => `${owner}/${f}`)).filter((f) => !existsSync(join(ROOT, f)));
  check('every file named in a list exists', !stale.length, stale.join(', ') || 'yes');
}
// ---- a change runs its own tests
{
  const ofGames = (runs) => [...new Set([...runs.keys()].flatMap((t) => t.match(/^games\/([^/]+)\//)?.[1] || []))];
  const bare = gameIds().filter((id) => !testsOf(`games/${id}`, tests).length && !smokeFor(id).length);
  check('every game has tests of its own or the smoke tests', !bare.length, bare.join(', ') || gameIds().join(', '));
  const small = plan(['games/snake/game.js']).runs;
  check('a change to one game runs its tests and smoke tests for it alone, none of the platform’s', small.has('games/snake/tests/play.mjs') && ofGames(small).join() === 'snake' && ![...small.keys()].some((t) => t.startsWith('kit/'))
    && Object.keys(SMOKE).every((t) => [...small.get(t).games].join() === 'snake'), [...small.keys()].join(', '));
  const kit = outside.filter((f) => /^(kit\/|[^/]+\.html$)/.test(f)).map((f) => [f, ofGames(plan([f]).runs)]).filter(([, g]) => g.length);
  const odd = kit.filter(([, g]) => g.join() !== 'cragmoor');
  check('a change to the platform runs no game’s tests, but for the old saves of Cragmoor when it touches saves', kit.length > 3 && kit.length < 20 && !odd.length, kit.map(([f]) => f).join(', '));
  const promise = ['games/cragmoor/tests/world-promise.mjs', 'games/cragmoor/tests/migrate-legacy.mjs', 'games/cragmoor/tests/saves.mjs', 'games/cragmoor/tests/migrate.cjs'];
  const loose = ['kit/storage.js', 'kit/vault.js', 'kit/vault-cloud.js', 'kit/migrate.js', 'kit/versions.js', 'kit/archive.js', 'server/saves/views.py', ...['formats', 'worlds', 'world', 'state', 'game', 'together'].map((f) => `games/cragmoor/${f}.js`)]
    .filter((f) => { const g = plan([f], 'gate').runs; return !promise.every((t) => g.has(t)); });
  check('real old saves and the shared-world promise are tried before every deploy that touches what keeps them', !loose.length, loose.join(', ') || 'yes');
  const part = (f) => plan([`games/cragmoor/${f}`]).runs.size;
  check('a small part of Cragmoor runs a few tests, its shared state all of them', part('fishing.js') < 14 && part('state.js') > 40, `${part('fishing.js')} and ${part('state.js')}`);
  const gate = plan(['kit/kit.js'], 'gate').runs, docs = plan(['docs/testing.md'], 'gate').runs, after = plan(['kit/kit.js'], 'after').runs;
  check('before a deploy nothing slow, almost nothing for docs; after a push of the platform everything', ![...gate.keys()].some(isSlow) && docs.size < 4 && after.size === tests.length, `${gate.size}, ${docs.size}, ${after.size}`);
}
// ---- the folders mean what they say
{
  const ids = gameIds().join('|');
  const loads = new RegExp(`(?:loadGame\\(\\s*|start\\w*\\(\\s*)['"](${ids})['"]|[?&]g=(${ids})\\b|games/(${ids})/`, 'g');
  const code = (t) => t.replace(/(^|[^:'"\`\\\\])\/\/.*$/gm, '$1');
  const real = (f) => [...new Set([...code(read(f)).matchAll(loads)].map((m) => m[1] || m[2] || m[3]))];
  const scripts = files.filter((f) => /\/tests\/.*\.[mc]js$/.test(f) && !f.startsWith('tools/'));
  const kitBad = scripts.filter((f) => f.startsWith('kit/') && real(f).length).map((f) => `${f} loads ${real(f)}`);
  check('the platform’s tests load no real game (use kit/tests/games/)', !kitBad.length, kitBad.join('; ') || 'yes');
  const gameBad = scripts.flatMap((f) => { const id = f.match(/^games\/([^/]+)\//)?.[1]; const other = id ? real(f).filter((g) => g !== id) : []; return other.length ? [`${f} loads ${other}`] : []; });
  check('a game’s tests load no other game', !gameBad.length, gameBad.join('; ') || 'yes');
}
done();
