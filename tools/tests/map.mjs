// Which tests a change needs. The folder says it: a file of games/<id>/ needs that game's tests (games/<id>/tests/) and
// the smoke tests narrowed to it; a file of kit/ needs the platform's (kit/tests/), never a real game's. Two owners whose
// tests take long say which each file needs: kit/tests/lib/parts.mjs, games/cragmoor/tests/lib/parts.mjs. What is left is
// here: checks of the repository, saves (real old ones are tried before every deploy that touches them), other paths.
//
//   node tools/tests/map.mjs --changed [base] [--slow]   while working (run.sh --changed): tests in a slow/ folder only with --slow
//   node tools/tests/map.mjs --gate <base>    before a deploy (.github/workflows/tests.yml): the same, of browser tests only
//                                             GATE, and always ALWAYS; base 'all': every quick one
//   node tools/tests/map.mjs --after <base>   after a push (.github/workflows/after-push.yml): all the tests of every game
//                                             that changed; everything if the platform did
//   node tools/tests/map.mjs --all            every test

import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GAMES, is3d, resumes } from './lib/games.mjs';
import { PARTS as KIT_PARTS } from '../../kit/tests/lib/parts.mjs';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');

// ---------------------------------------------------------------- the rules (edit these)

// Tests that go through every game, one game's part of it a quick look (FOLD_GAMES=<ids>), and which games each covers.
export const SMOKE = {
  'tools/tests/smoke/screens.cjs': () => true,
  'tools/tests/smoke/saves.cjs': (id) => !is3d(id) && resumes(id),
  'tools/tests/smoke/monkey.mjs': (id) => !is3d(id),
};
// Plain code reading, in a moment: for every change but notes.
const C = 'tools/tests/checks/';
export const CHECKS = ['files.mjs', 'storage-only.mjs', 'structure.mjs', 'testmap.mjs'].map((f) => C + f);
const DOCS = [C + 'docs.mjs', C + 'testmap.mjs'];

// The shell itself: all the platform's tests, and before a deploy every game's smoke tests.
export const CORE = /^(kit\/kit\.(js|css)|play\.html|sw\.js)$/;
// What keeps saves: the promise tests, on real old saves and the real games.
export const SAVES = /^(kit\/(storage|vault|vault-cloud|migrate|versions|archive|health|backup|earlier-days|retired)\.js|kit\/migrations\/.*|games\/cragmoor\/(formats|worlds|together)\.js|server\/.*\.(py|toml|lock))$/;
const OLD_SAVES = ['games/cragmoor/tests/{world-promise,migrate-legacy,saves,writes,own,retired}.mjs', 'games/cragmoor/tests/migrate.cjs', C + 'versions.mjs', 'tools/tests/smoke/saves.cjs'];

// Before a deploy: every bot the change needs, but of its browser tests only these, short and steady; and with any change
// but notes, the quick checks of saving and joining.
export const GATE = ['kit/tests/{arcade,touch,updates,layout}.cjs', C + 'new-game.cjs', 'tools/tests/smoke/{screens,saves}.cjs', 'games/cragmoor/tests/migrate.cjs'];
export const ALWAYS = ['kit/tests/{saves,storage,vault,online-join}.mjs'];

// Every other path: [pattern, tests, why]. First match wins; a path no rule matches runs everything.
const NET = ['kit/tests/{online*,duo,people,codes,save-files,points,vault-sync}.mjs', 'kit/tests/{online,people,sign-in,my-code,scan-join}.cjs', 'games/cragmoor/tests/online.mjs'];
export const PATHS = [
  [/\.md$|^docs\//, DOCS, 'docs'],
  [/^manifest\.webmanifest$|^icons\//, ['kit/tests/arcade.cjs'], 'the app manifest and icons'],
  [/^games\/games\.js$/, [C + 'new-game.mjs', 'tools/tests/smoke/saves.cjs'], 'the list of games'],
  [/^games\/_template\/|^tools\/new-game\.mjs$|^package\.json$/, [C + 'new-game.*'], 'making a new game'],
  [/^index\.html$/, ['kit/tests/{opening,home-header,home-games,arcade,updates,android,people}.*'], 'the home screen'],
  [/^achievements\.html$/, ['kit/tests/{opening,theme,arcade,updates}.*'], 'the Achievements page'],
  [/^settings\.html$/, ['kit/tests/{opening,theme,themes,arcade,updates,people}.*'], 'the Settings page'],
  [/^site\.css$/, ['kit/tests/{theme,themes,home-header,arcade,updates,people}.*'], 'the pages’ style'],
  [/^server\//, ['tools/tests/server/pytest.mjs', ...NET], 'the platform server'],
  [/^tools\/precache\.mjs$/, ['kit/tests/{updates,android}.cjs', 'tools/tests/smoke/offline.cjs'], 'the offline file list'],
  [/^tools\/(serve\.mjs|tests\/(run\.sh|lib\/(browser\.cjs|kit-stub\.mjs)))$|^kit\/tests\/(games\/|lib\/arcade\.cjs)/, ['kit/tests/*', ...Object.keys(SMOKE)], 'what the platform is tested with'],
  [/^tools\/tests\/|\/tests\/lib\/parts\.mjs$|^(probe\/|tools\/|\.claude\/|\.github\/|\.gitignore$)|LICENSE$|\/tests\/tools\//, [], 'not something a player gets'],
];

// ---------------------------------------------------------------- the machinery

const folders = (d) => (existsSync(join(ROOT, d)) ? readdirSync(join(ROOT, d), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort() : []);
const testsIn = (d) => (existsSync(join(ROOT, d)) ? readdirSync(join(ROOT, d)).filter((f) => /\.[mc]js$/.test(f)).sort().map((f) => `${d}/${f}`) : []);
export const gameIds = () => folders('games').filter((g) => !g.startsWith('_'));
const read = (f) => readFileSync(join(ROOT, f), 'utf8');

// Every test, by its path: .mjs in plain Node (a bot), .cjs in a browser.
export const allTests = () => ['kit/tests', 'kit/tests/slow', ...gameIds().flatMap((g) => [`games/${g}/tests`, `games/${g}/tests/slow`]),
  'tools/tests/checks', 'tools/tests/smoke', 'tools/tests/server'].flatMap(testsIn);
export const isBot = (t) => t.endsWith('.mjs');
export const isSlow = (t) => t.includes('/slow/');
// Patterns with * (not across folders) and {a,b} → the tests they name.
const globRe = (p) => new RegExp(`^${p.replace(/[.+?^$()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*').replace(/\{([^}]*)\}/g, (_, l) => `(${l.replaceAll(',', '|')})`)}$`);
export const expand = (pats, tests = allTests()) => pats.flatMap((p) => tests.filter((t) => globRe(p).test(t)));
export const testsOf = (owner, tests = allTests()) => tests.filter((t) => t.startsWith(`${owner}/tests/`));
export const smokeFor = (id) => (GAMES.some((g) => g.id === id) ? Object.keys(SMOKE).filter((t) => SMOKE[t](id)) : []);

// The tests of `owner` that one of its files needs: named after it, importing it, or listed in its parts.
const stem = (f) => f.replace(/\/$/, '').replace(/\.\w+$/, '').split('/').pop();
export function partTests(owner, parts, file, tests = allTests()) {
  const key = Object.keys(parts).find((k) => k === file || (k.endsWith('/') && file.startsWith(k)));
  const named = new RegExp(`^${stem(file)}s?[.-]`);
  const own = testsOf(owner, tests);
  return [...new Set([...own.filter((t) => named.test(basename(t))), ...own.filter((t) => read(t).includes(`/${file}'`)), ...expand((parts[key] || []).map((p) => `${owner}/tests/${p}`), tests)])];
}
const gameParts = {};
for (const g of gameIds()) { const f = `games/${g}/tests/lib/parts.mjs`; if (existsSync(join(ROOT, f))) gameParts[g] = (await import(join(ROOT, f))).PARTS; }
export { gameParts, KIT_PARTS };
export const gameTests = (id, file, tests = allTests()) => (gameParts[id]?.[file] ? partTests(`games/${id}`, gameParts[id], file, tests) : testsOf(`games/${id}`, tests));

// Games built on another game's files (Kart Rally 3D on Kart Rally's race): a change there is theirs too.
export const dependents = (id) => gameIds().filter((g) => g !== id && readdirSync(join(ROOT, 'games', g)).some((f) => f.endsWith('.js') && read(`games/${g}/${f}`).includes(`'../${id}/`)));

// The plan for a list of changed paths: { full: [reasons], runs: Map(test → { games: Set | null, why: Set }) }.
// mode: 'changed', 'gate' or 'after'; full: a path no rule knows (everything runs).
export function plan(paths, mode = 'changed') {
  const tests = allTests(), runs = new Map(), full = [];
  const add = (list, why, games = null) => {
    for (const t of list) {
      const r = runs.get(t) || { games: new Set(), all: false, why: new Set() };
      if (games == null) r.all = true; else for (const g of games) r.games.add(g);
      r.why.add(why); runs.set(t, r);
    }
  };
  const smokeAll = (why) => add(Object.keys(SMOKE), why);
  for (const p of paths) {
    const notes = /\.md$|^docs\//.test(p);
    if (!notes) add(CHECKS, 'every change');
    if (mode === 'after' && !notes && /^(kit\/|server\/|tools\/|[^/]+\.(html|js|css)$|games\/games\.js$)/.test(p)) { add(tests, `the platform changed (${p})`); continue; }
    if (mode === 'gate' && !notes && !/^(\.|tools\/tests\/times)/.test(p)) add(expand(ALWAYS, tests), 'saving and joining, before every deploy');
    if (SAVES.test(p)) add(expand(OLD_SAVES, tests), `real old saves (${p})`);
    if (tests.includes(p)) { add([p], `${p} itself`); continue; }
    const rule = PATHS.find(([re]) => re.test(p)), helper = p.match(/^(.*\/)?tests\/lib\/(.+)$/);
    const game = p.match(/^games\/([^/_][^/]*)\/(.+)$/);
    if (helper && !rule?.[1].length) {
      const name = `lib/${helper[2]}'`, through = readdirSync(join(ROOT, p, '..')).filter((f) => /js$/.test(f) && read(join(dirname(p), f)).includes(`./${helper[2]}'`)).map((f) => `lib/${f}'`);
      add(tests.filter((t) => [name, ...through].some((n) => read(t).includes(n))), `uses ${p}`); continue;
    }
    if (rule) { add(expand(rule[1], tests), rule[2]); continue; }
    if (game && gameIds().includes(game[1])) {
      const [, id, file] = game;
      add(gameTests(id, mode === 'after' ? '' : file, tests), `${id}'s own (${p})`);
      add([C + 'versions.mjs'], `${id}'s saves`);
      add(smokeFor(id), `${id} opens and plays`, [id]);
      for (const g of dependents(id)) { add(testsOf(`games/${g}`, tests), `${g} is built on ${id}`); add(smokeFor(g), `${g} is built on ${id}`, [g]); }
      continue;
    }
    if (CORE.test(p)) { add(testsOf('kit', tests), `${p} is the shell`); if (mode === 'gate') smokeAll(`${p}: every game opens`); continue; }
    if (p.startsWith('kit/')) {
      const need = partTests('kit', KIT_PARTS, p.slice(4), tests);
      add(need.length ? need : testsOf('kit', tests), `tests ${p}`);
      continue;
    }
    full.push(`${p}: no rule in tools/tests/map.mjs (PATHS)`);
  }
  if (full.length) add(tests, full.join('; '));
  for (const r of runs.values()) r.games = r.all ? null : r.games;
  if (mode === 'gate') {
    const browser = expand(GATE, tests);
    for (const t of [...runs.keys()]) if (isSlow(t) || !(isBot(t) || browser.includes(t))) runs.delete(t);
  }
  return { full, runs };
}

// The paths changed on this branch since it left `base`, plus uncommitted and new files.
export function changedPaths(base = 'origin/main') {
  const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
  const from = git('merge-base', base, 'HEAD')[0];
  return [...new Set([...git('diff', '--name-only', '--no-renames', from), ...git('ls-files', '--others', '--exclude-standard')])].sort();
}

// ---------------------------------------------------------------- command line (for run.sh)
// Output lines: `why <text>` (shown), `run <test> <games,…|*>`, `none`. GATE_PART=bots or browser keeps only those.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, ...rest] = process.argv.slice(2), slow = rest.includes('--slow'), arg = rest.find((a) => a !== '--slow');
  const say = (s) => process.stdout.write(s + '\n');
  const part = process.env.GATE_PART, mine = (t) => !part || part === (isBot(t) ? 'bots' : 'browser');
  const mode = { '--changed': 'changed', '--gate': 'gate', '--after': 'after' }[cmd];
  if (cmd === '--all') { for (const t of allTests()) say(`run ${t} *`); process.exit(0); }
  if (!mode) { console.error('usage: node tools/tests/map.mjs --changed [base] [--slow] | --gate <base> | --after <base> | --all'); process.exit(2); }
  let runs, base = arg || 'origin/main';
  if (base === 'all') {
    const browser = expand(GATE);
    runs = new Map(allTests().filter((t) => mode === 'after' || (!isSlow(t) && (isBot(t) || browser.includes(t)))).map((t) => [t, { games: null, why: new Set(['everything']) }]));
  } else {
    const paths = changedPaths(base);
    say(`why ${paths.length} changed path(s) since ${base}`);
    runs = plan(paths, mode).runs;
  }
  const later = [];
  for (const [t, r] of [...runs].sort()) {
    if (!mine(t)) continue;
    if (mode === 'changed' && isSlow(t) && !slow && ![...r.why].some((w) => w.endsWith(' itself'))) { later.push(t); continue; }
    say(`why   ${t}${r.games ? ` [${[...r.games].join(',')}]` : ''}  ← ${[...r.why].slice(0, 3).join('; ')}${r.why.size > 3 ? `; +${r.why.size - 3} more` : ''}`);
    say(`run ${t} ${r.games ? [...r.games].join(',') : '*'}`);
  }
  if (later.length) say(`why not here: ${later.length} slow one(s), which GitHub runs after your push (--slow runs them now): ${later.join(' ')}`);
  if (![...runs.keys()].some(mine)) say('none');
}
