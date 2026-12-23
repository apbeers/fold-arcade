// Keeps tools/tests/map.mjs (which tests a change needs, for run.sh --changed and --area) complete and true,
// so tests can't be orphaned as people add games, kit modules and tests at once: every test file is chosen
// by some change outside the tests themselves; every kit file has a rule; every file in the repository is
// covered by a rule (none falls through to a full run by surprise); every test the map names exists; each
// game has its own tests or smoke runs; a contract test bots/kit-<name> has its kit/<name>.js. A failure
// names what to add to map.mjs.
//
//   node tools/tests/bots/testmap.mjs

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { check, done } from '../lib/kit-stub.mjs';
import { ROOT, isBot, CORE, SMOKE, VEHICLE, KIT, PARTS, GATE, PATHS, AREA, allTests, expand, gameIds, ownTests, smokeFor, kitRule, kitContracts, plan, gate } from '../map.mjs';

const tests = allTests();
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter((f) => f && existsSync(join(ROOT, f)));

// ---- every test is chosen by a change to something other than the tests
{
  const reached = new Set();
  const outside = files.filter((f) => !/(^|\/)tests\//.test(f));
  for (const f of outside) {
    if (CORE.some((re) => re.test(f))) continue;
    const p = plan([f]);
    if (p.runs) for (const t of p.runs.keys()) reached.add(t);
  }
  const orphans = tests.filter((t) => !reached.has(t));
  check('every test runs for some change outside tools/tests/ (run.sh --changed can reach it)', !orphans.length,
    orphans.length ? `not reached: ${orphans.join(', ')}. Name it after its game or kit module (cragmoor-x, kit-input), or add it to KIT/PATHS in tools/tests/map.mjs` : `${tests.length} tests`);
  const inArea = new Set(Object.values(AREA).flatMap((pats) => expand(pats, tests)));
  const noArea = tests.filter((t) => !inArea.has(t) && !/^(kit\/|games\/|bots\/(cragmoor|kit)-)/.test(t) && !ownTests(t.split('/')[1].split('-')[0], tests).includes(t));
  check('every test that is not named after its game or kit module is in an area (run.sh --area)', !noArea.length, noArea.join(', ') || 'yes');
}
// ---- every file is covered by a rule
{
  const known = (f) => CORE.some((re) => re.test(f)) || /^tools\/tests\//.test(f) || /^games\//.test(f) || (f.startsWith('kit/') && kitRule(f)) || PATHS.some(([re]) => re.test(f));
  const unknown = files.filter((f) => !known(f));
  check('every file in the repository has a rule in tools/tests/map.mjs (none runs everything by surprise)', !unknown.length,
    unknown.length ? `no rule: ${unknown.slice(0, 12).join(', ')}${unknown.length > 12 ? ` (+${unknown.length - 12})` : ''}. Kit files go in KIT, others in PATHS (tests: [] if none apply)` : `${files.length} files`);
  const kitFiles = files.filter((f) => f.startsWith('kit/') && !f.startsWith('kit/tests/') && /\.(js|css|mjs)$/.test(f) && !CORE.some((re) => re.test(f)));
  const noRule = kitFiles.filter((f) => !kitRule(f));
  check('every kit module has a KIT rule (its contract tests and which games use it)', !noRule.length, noRule.join(', ') || `${kitFiles.length} files`);
  const lonely = kitFiles.filter((f) => kitRule(f) && !kitContracts(f, tests).length && !kitRule(f).uses);
  check('every kit module is tested by something: contract tests or the games that use it', !lonely.length, lonely.join(', ') || 'yes');
}
// ---- every test the map names exists
{
  const parts = Object.entries(PARTS).flatMap(([id, files]) => Object.entries(files).map(([f, t]) => [`games/${id}/${f}`, t]));
  const named = [...Object.keys(SMOKE), ...VEHICLE, ...GATE, ...parts.flatMap(([, t]) => t), ...Object.values(KIT).flatMap((r) => r.tests), ...PATHS.flatMap(([, t]) => t), ...Object.values(AREA).flat()];
  const missing = [...new Set(named.filter((p) => !expand([p], tests).length))];
  check('every test named in tools/tests/map.mjs exists', !missing.length, missing.join(', ') || `${new Set(named).size} names`);
  const staleParts = parts.map(([f]) => f).filter((f) => !existsSync(join(ROOT, f)));
  check('every game file named in PARTS exists', !staleParts.length, staleParts.join(', ') || `${parts.length} files`);
  const staleKit = Object.keys(KIT).filter((f) => !existsSync(join(ROOT, f)));
  check('every kit file named in KIT exists', !staleKit.length, staleKit.join(', ') || 'yes');
  const contracts = tests.filter((t) => /^(bots|browser)\/kit-/.test(t));
  const noModule = contracts.filter((t) => !Object.keys(KIT).concat(files.filter((f) => f.startsWith('kit/'))).some((f) => kitContracts(f, tests).includes(t)));
  check('every kit contract test (kit-<name>) is named after a kit module', !noModule.length, noModule.join(', ') || contracts.join(', '));
}
// ---- every game has tests a change to it runs
{
  const bare = gameIds().filter((id) => !ownTests(id, tests).length && !smokeFor(id, tests).length);
  check('every game has its own tests or a smoke run (SMOKE in tools/tests/map.mjs)', !bare.length, bare.join(', ') || gameIds().join(', '));
  const snake = plan([['games', 'snake', 'game.js'].join('/')]);   // (spelt so this file isn't one of Snake's own tests)
  check('a change to one game runs its tests and smoke runs for it alone, not the whole suite', snake.runs && snake.runs.has('games/snake/tests/play.mjs') && [...snake.runs.values()].every((r) => r.games === null || [...r.games].join() === 'snake') && snake.runs.size < tests.length / 3,
    snake.runs ? [...snake.runs.keys()].join(', ') : snake.full.join('; '));
  const part = (f) => plan([['games', 'cragmoor', f].join('/')]), small = part('fishing.js'), big = part('state.js');
  check('a small part of Cragmoor runs its own few tests, its shared state all of them', small.runs?.has('bots/cragmoor-fishing') && small.runs.size < 12 && big.runs.size > 25,
    `fishing.js ${small.runs?.size}, state.js ${big.runs?.size}`);
  const g = gate(['kit/kit.js'], null).runs, d = gate(['docs/testing.md'], null).runs;
  check('before a deploy: every bot and only the short browser tests for shared core, almost nothing for docs', g.size > 30 && [...g.keys()].every((t) => isBot(t) || GATE.includes(t)) && d.size < 4, `${g.size} and ${d.size} files`);
  const core = plan(['kit/kit.js']);
  check('a change to shared core runs everything', !!core.full);
}

done();
