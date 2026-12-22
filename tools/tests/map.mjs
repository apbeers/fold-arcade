// Which tests a change needs: the map from the repository's paths to tests/, used by `run.sh --changed`
// (a branch's changes against origin/main, plus uncommitted ones) and `run.sh --area <name>`. Owns the
// rules: a game's folder runs that game's own tests (found by name and by what they load) and one quick
// smoke run per game through the tests that go over every game (narrowed with FOLD_GAMES); a kit module
// runs its contract tests (`bots/kit-<module>` by name, plus the ones listed in KIT) and the smoke run of
// each game that uses it (found by searching the games for its `k.` API); docs run the docs checks; shared
// core (CORE) or a path no rule knows runs everything. bots/testmap.mjs keeps it honest: every test is
// reachable, every kit file has a rule, every listed test exists.
//
//   node tools/tests/map.mjs --changed [base]   the plan for a change (what run.sh --changed runs)
//   node tools/tests/map.mjs --area <name>      the files of an area;  --area list  every area

import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const T = 'tools/tests';

// ---------------------------------------------------------------- the rules (edit these)

// Paths whose change can break anything: the whole suite runs.
export const CORE = [/^kit\/kit\.(js|css)$/, /^play\.html$/, /^sw\.js$/, /^tools\/precache\.mjs$/, /^tools\/tests\/(run\.sh|map\.mjs)$/,
  /^tools\/test-server\.sh$/, /^package\.json$/];

// Tests that go through every game, each game a quick smoke run: a game's change runs them for that game
// only (FOLD_GAMES=<ids>; the test narrows its list with onlyGames). 'listed': the games named in the file.
export const SMOKE = { 'browser/screens': 'listed', 'browser/saves': 'listed', 'bots/monkey': 'listed', 'bots/manual': 'all' };

// Kit tests that open a game only as something to test the kit with: a change to that game doesn't run them.
export const VEHICLE = ['browser/android', 'browser/arcade', 'browser/layout', 'browser/manual', 'browser/migrate', 'browser/storage', 'browser/touch', 'browser/updates'];

// Each kit file: its contract tests (besides bots/kit-<name>*, found by name) and which games use it
// (a pattern searched in each game's files: those games get a smoke run; 'all': every game; null: none).
const STORE = ['bots/storage', 'bots/saves', 'bots/storage-only', 'browser/storage', 'browser/saves', 'bots/cragmoor-saves'];
const NET = ['browser/rivet-duo', 'browser/together', 'browser/cragmoor-together', 'bots/together', 'bots/kit-duo'];
const ONLINE = ['bots/kit-duo', 'bots/kit-session', 'bots/kit-online', 'bots/kit-online-join', 'bots/karts-online', 'bots/cragmoor-online', 'browser/online*'];
const PEOPLE = ['bots/kit-codes', 'bots/kit-people', 'browser/people', 'browser/share-world*'];
export const KIT = {
  'kit/input.js': { tests: ['browser/touch', 'browser/desktop*'], uses: /k\.input\b/ },
  'kit/controls.js': { tests: ['bots/kit-input', 'browser/desktop', 'browser/screens', 'browser/cragmoor'], uses: null },
  'kit/pad.js': { tests: ['browser/touch', 'browser/layout'], uses: 'all' },
  'kit/layout.js': { tests: ['browser/layout', 'browser/layout-folds', 'browser/android', 'browser/desktop*'], uses: 'all' },
  'kit/storage.js': { tests: [...STORE, 'browser/newer-save', 'bots/kit-save-safety', 'bots/together', 'browser/together', 'browser/arcade', 'browser/share-world*'], uses: /k\.(store|deviceStore|save|scores|db|worlds)\b/ },
  'kit/vault.js': { tests: [...STORE, 'bots/kit-migrate*', 'browser/migrate', 'bots/together', 'browser/together', 'browser/arcade', 'browser/cragmoor-worlds'], uses: /k\.(store|deviceStore|save|scores|db|worlds)\b/ },
  'kit/vault-cloud.js': { tests: ['bots/kit-vault-sync', 'bots/kit-save-safety', 'bots/storage-only', 'browser/storage', ...ONLINE, ...PEOPLE], uses: null },
  'kit/migrate.js': { tests: ['bots/kit-migrate*', 'bots/storage-only', 'browser/migrate', 'browser/storage'], uses: null },
  'kit/migrations/': { tests: ['bots/kit-migrate*', 'bots/storage-only', 'browser/migrate'], uses: null },
  'kit/versions.js': { tests: ['bots/kit-migrate*', 'bots/kit-vault*', 'bots/storage', 'browser/migrate'], uses: null },
  'kit/health.js': { tests: ['bots/storage', 'browser/storage'], uses: null },
  'kit/problems.js': { tests: ['bots/storage'], uses: /k\.problem\b/ },
  'kit/locks.js': { tests: ['browser/storage'], uses: null },
  'kit/backup.js': { tests: ['browser/arcade'], uses: null },
  'kit/achievements.js': { tests: ['browser/arcade'], uses: /k\.achieve/ },
  'kit/stats.js': { tests: [], uses: 'all' },
  'kit/quality.js': { tests: ['bots/quality'], uses: /k\.quality\b/ },
  'kit/ui.js': { tests: ['bots/monkey'], uses: /k\.ui\b/ },
  'kit/fx.js': { tests: [], uses: /k\.fx\b/ },
  'kit/sound.js': { tests: [], uses: /k\.sound\b/ },
  'kit/music.js': { tests: [], uses: /k\.music\b/ },
  'kit/util.js': { tests: [], uses: /k\.util\b/ },
  'kit/net.js': { tests: [...NET, 'browser/online*'], uses: /k\.net\b/ },
  'kit/qr.js': { tests: [...NET, 'bots/kit-codes', 'browser/people'], uses: /k\.net\b/ },
  'kit/codes.js': { tests: PEOPLE, uses: null },
  'kit/people.js': { tests: PEOPLE, uses: null },
  'kit/share.js': { tests: PEOPLE, uses: null },
  'kit/share.css': { tests: PEOPLE, uses: null },
  'kit/share-game.js': { tests: PEOPLE, uses: /k\.(worlds|scan|share)\b/ },
  'kit/save-status.js': { tests: ['browser/people'], uses: null },
  'kit/home-people.js': { tests: ['browser/people'], uses: null },
  'kit/your-player.js': { tests: ['browser/people'], uses: null },
  'kit/worlds-screen.js': { tests: ['browser/share-world*', 'browser/cragmoor', 'browser/cragmoor-worlds', 'bots/cragmoor-modes'], uses: /k\.worldsScreen\b/ },
  'kit/online.js': { tests: ONLINE, uses: /k\.online\b/ },
  'kit/duo.js': { tests: ['bots/kit-duo', 'bots/knockabout', 'bots/rivet-duo', 'browser/rivet-duo'], uses: /\.duo\(/ },
  'kit/peer.js': { tests: ONLINE, uses: /k\.online\b/ },
  'kit/clientlog.js': { tests: ['bots/kit-clientlog', 'bots/storage-only', ...ONLINE, ...PEOPLE], uses: null },
  'kit/talk.js': { tests: ['browser/online*'], uses: /chat: true/ },
  'kit/lockstep.js': { tests: ['bots/knockabout', 'bots/kit-duo', 'bots/rivet-duo', 'browser/rivet-duo'], uses: /Lockstep/ },
  'kit/session.js': { tests: ['bots/together', 'browser/together', ...ONLINE], uses: /\.session\(|k\.online\b/ },
  'kit/vendor/qr.min.js': { tests: [...NET, 'bots/kit-codes', 'browser/people'], uses: /k\.net\b/ },
  'kit/vendor/three.min.js': { tests: [], uses: /k\.three\b/ },
  'kit/manual.js': { tests: ['bots/manual', 'browser/manual'], uses: null },
  'kit/manual-data.js': { tests: ['bots/manual', 'browser/manual'], uses: null },
  'kit/help.js': { tests: ['browser/manual'], uses: null },
  'kit/help.css': { tests: ['browser/manual'], uses: null },
  'kit/chat.js': { tests: ['browser/manual'], uses: null },
  'kit/helper.js': { tests: ['browser/manual'], uses: null },
  'kit/helper-worker.js': { tests: ['browser/manual'], uses: null },
  'kit/vendor/web-llm/': { tests: ['browser/manual'], uses: null },
  'kit/offline.js': { tests: ['browser/updates', 'browser/android'], uses: null },
  'kit/updates.js': { tests: ['browser/updates'], uses: null },
  'kit/diagnostics.js': { tests: ['browser/updates'], uses: null },
  'kit/version.js': { tests: ['bots/files'], uses: null },   // (bumped with every kit change)
  'kit/menu.js': { tests: ['browser/kit-frame', 'browser/kit-theme', 'bots/cragmoor-modes', 'browser/cragmoor', 'browser/cragmoor-worlds'], uses: /k\.menu\b/ },
  'kit/frame.js': { tests: ['browser/kit-frame', 'browser/layout-folds', 'browser/kit-theme', 'browser/touch', 'browser/desktop'], uses: /k\.menu\b/ },
  'kit/frame.css': { tests: ['browser/kit-frame', 'browser/kit-theme', 'browser/touch'], uses: /k\.menu\b/ },
  'kit/textbox.js': { tests: ['browser/kit-frame', 'browser/manual'], uses: null },
  'kit/notice.js': { tests: ['browser/kit-frame', 'browser/kit-theme', 'browser/storage', 'browser/arcade'], uses: /k\.notice\b/ },
  'kit/graphics.js': { tests: ['bots/quality', 'browser/kit-frame'], uses: /k\.graphics\b|graphics:/ },
  'kit/platform-manual.js': { tests: ['bots/manual', 'browser/manual'], uses: null },
  'kit/calibrate.js': { tests: ['browser/arcade', 'browser/layout'], uses: null },
};

// Every other path: [pattern, tests, why]. First match wins; a path no rule matches runs everything.
const DOCS = ['bots/files', 'bots/testmap', 'bots/docs*'];
export const PATHS = [
  [/\.md$|^docs\/|^CLAUDE\.md$/, DOCS, 'docs'],
  [/^files\.json$|^manifest\.webmanifest$|^icons\//, ['bots/files', 'bots/storage-only', 'browser/arcade'], 'the offline file list, app manifest and icons'],
  [/^games\/games\.js$/, ['bots/files', 'bots/manual', 'browser/arcade', 'browser/saves'], 'the list of games'],
  [/^games\/_template\//, ['bots/files'], 'the new-game template'],
  [/^index\.html$/, ['browser/arcade', 'browser/updates', 'browser/android', 'browser/people'], 'the home screen'],
  [/^settings\.html$/, ['browser/arcade', 'browser/updates', 'browser/manual', 'browser/people'], 'the Settings page'],
  [/^site\.css$/, ['browser/arcade', 'browser/updates', 'browser/people'], 'the pages’ style'],
  [/^server\//, ['server/pytest', 'bots/online*', 'browser/online*', ...ONLINE, ...PEOPLE], 'the platform server (its pytest suite)'],
  [/^(probe\/|tools\/(new-game\.mjs|deploy-wait\.sh|[^/]+\.cjs)$|\.github\/|\.gitignore$)|LICENSE$/, [], 'not covered by these tests'],
];

// Areas: the files that matter while building one part (`run.sh --area <name>`). Patterns as above.
export const AREA = {
  'cragmoor-gen': ['bots/cragmoor-mesh', 'bots/cragmoor-world', 'bots/cragmoor-structures', 'browser/cragmoor-textures'],
  'cragmoor-play': ['bots/cragmoor-perf', 'bots/cragmoor-animals', 'bots/cragmoor-farm', 'bots/cragmoor-bees', 'bots/cragmoor-combat', 'bots/cragmoor-fishing',
    'bots/cragmoor-grass', 'bots/cragmoor-goals', 'bots/cragmoor-moves', 'bots/cragmoor-sheep', 'bots/cragmoor-switches', 'bots/cragmoor-weather', 'bots/cragmoor-modes',
    'bots/cragmoor-play', 'bots/cragmoor-map'],
  'cragmoor-ui': ['browser/cragmoor-fog', 'browser/cragmoor-looks*', 'bots/cragmoor-looks', 'bots/quality', 'browser/cragmoor', 'browser/cragmoor-textures',
    'bots/cragmoor-modes', 'bots/cragmoor-goals', 'bots/manual', 'browser/desktop*', 'browser/cragmoor-worlds', 'browser/cragmoor-menus'],
  'cragmoor-saves': ['bots/cragmoor-saves', 'bots/cragmoor-moves', 'bots/saves', 'bots/storage', 'bots/kit-vault*', 'bots/storage-only', 'bots/kit-migrate*', 'browser/saves', 'browser/storage', 'browser/migrate', 'browser/cragmoor-worlds'],
  people: ['bots/kit-codes', 'bots/kit-people', 'browser/people', 'browser/share-world*', 'server/pytest'],
  multiplayer: ['bots/together', 'bots/rivet-duo', 'browser/together', 'browser/cragmoor-together', 'browser/rivet-duo', 'bots/kit-lockstep', 'bots/online*', 'browser/online*', ...ONLINE],
  kit: ['bots/kit-*', 'bots/quality', 'bots/files', 'bots/storage', 'bots/storage-only', 'bots/saves', 'bots/manual', 'bots/monkey', 'browser/layout', 'browser/touch', 'browser/saves',
    'browser/updates', 'browser/storage', 'browser/migrate', 'browser/android', 'browser/arcade', 'browser/manual', 'browser/screens', 'browser/desktop*'],
  games: ['bots/breakout', 'bots/snake', 'bots/karts', 'bots/karts-online', 'bots/knockabout', 'bots/rivet', 'bots/rivet-duo', 'bots/strumline',
    'bots/trucks', 'bots/monkey', 'bots/manual', 'browser/screens', 'browser/saves', 'browser/arcade'],
  server: ['server/pytest', 'bots/online*', 'browser/online*', ...ONLINE, ...PEOPLE],
  docs: DOCS,
  perf: ['bots/quality', 'bots/cragmoor-looks', 'browser/cragmoor-looks*', 'bots/cragmoor-perf', 'bots/cragmoor-mesh', 'browser/cragmoor-perf'],
};

// ---------------------------------------------------------------- the machinery

// Every test file, as 'bots/x' / 'browser/y' (paths: tools/tests/<name>.mjs or .cjs).
export function allTests() {
  const out = [];
  for (const [dir, ext] of [['bots', '.mjs'], ['browser', '.cjs'], ['server', '.mjs']]) {
    const d = join(ROOT, T, dir);
    if (existsSync(d)) for (const f of readdirSync(d).sort()) if (f.endsWith(ext)) out.push(`${dir}/${f.slice(0, -ext.length)}`);
  }
  return out;
}
export const fileOf = (t) => `${T}/${t}${t.startsWith('browser/') ? '.cjs' : '.mjs'}`;
const src = (t) => readFileSync(join(ROOT, fileOf(t)), 'utf8');
// A pattern ('bots/x', 'bots/x*', 'bots/*duo') → the tests it names.
const globRe = (p) => new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
export const expand = (pats, tests = allTests()) => pats.flatMap((p) => tests.filter((t) => globRe(p).test(t)));

export function gameIds() {
  const d = join(ROOT, 'games');
  return readdirSync(d).filter((f) => !f.startsWith('_') && !f.startsWith('.') && statSync(join(d, f)).isDirectory()).sort();
}
function gameSource(id) {
  const out = [];
  const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(m?js)$/.test(f)) out.push(readFileSync(p, 'utf8')); } };
  walk(join(ROOT, 'games', id));
  return out.join('\n');
}

// A game's own tests: named after it (snake, cragmoor-farm, karts-online), or loading it (its folder,
// loadGame('<id>'), play.html?g=<id>, lib/<id>.mjs), but not the smoke tests (run narrowed instead) nor the
// kit tests that only use a game as a vehicle.
export function ownTests(id, tests = allTests()) {
  const re = new RegExp(`games/${id}/|loadGame\\('${id}'|[?&]g=${id}\\b|lib/${id}\\.mjs`);
  return tests.filter((t) => {
    if (t in SMOKE || VEHICLE.includes(t)) return false;
    const base = t.split('/')[1];
    return base === id || base.startsWith(id + '-') || re.test(src(t));
  });
}
// The smoke tests that go through this game.
export const smokeFor = (id, tests = allTests()) => Object.entries(SMOKE).filter(([t, how]) => tests.includes(t) && (how === 'all' || new RegExp(`'${id}'`).test(src(t)))).map(([t]) => t);
// Games built on another game's files (Kart Rally 3D on Kart Rally's race): a change there is theirs too.
export const dependents = (id) => gameIds().filter((g) => g !== id && new RegExp(`['"]\\.\\./${id}/`).test(gameSource(g)));
// The games that use a kit file, by its rule.
export function kitUsers(file) {
  const rule = kitRule(file);
  if (!rule || !rule.uses) return [];
  const direct = gameIds().filter((g) => rule.uses === 'all' || rule.uses.test(gameSource(g)));
  return [...new Set([...direct, ...direct.flatMap(dependents)])].sort();
}
export const kitRule = (file) => KIT[file] || Object.entries(KIT).find(([k]) => k.endsWith('/') && file.startsWith(k))?.[1];
export const kitContracts = (file, tests = allTests()) => {
  const name = file.replace(/^kit\//, '').replace(/\.(js|css)$/, '').replace(/\/$/, '');
  return [...new Set([...tests.filter((t) => t.startsWith(`bots/kit-${name}`) || t.startsWith(`browser/kit-${name}`)), ...expand(kitRule(file)?.tests || [], tests)])];
};

// The plan for a list of changed paths: { full: [reasons] } or { runs: Map(test → { games: Set | null, why: Set }) }.
export function plan(paths) {
  const tests = allTests();
  const runs = new Map(), full = [];
  const add = (t, why, games = null) => {
    if (!tests.includes(t)) return;
    const r = runs.get(t) || { games: new Set(), all: false, why: new Set() };
    if (games == null) r.all = true; else for (const g of games) r.games.add(g);
    r.why.add(why); runs.set(t, r);
  };
  const smoke = (ids, why) => { for (const id of ids) for (const t of smokeFor(id, tests)) add(t, why, [id]); };
  for (const p of paths) {
    let m;
    if (CORE.some((re) => re.test(p))) { full.push(`${p} is shared core`); continue; }
    if ((m = p.match(/^tools\/tests\/(bots|browser)\/([^/]+)\.(mjs|cjs)$/))) { add(`${m[1]}/${m[2]}`, `${p} itself`); continue; }
    if ((m = p.match(/^tools\/tests\/lib\/(.+)$/))) {
      const users = tests.filter((t) => src(t).includes(`lib/${m[1]}`));
      for (const t of users) add(t, `uses ${p}`);
      if (!users.length) full.push(`${p}: no test uses it directly (a helper of the helpers)`);
      continue;
    }
    if ((m = p.match(/^games\/([^/_][^/]*)\//)) && gameIds().includes(m[1])) {
      for (const id of [m[1], ...dependents(m[1])]) {
        const why = id === m[1] ? `${id}'s own (${p})` : `${id} is built on ${m[1]} (${p})`;
        for (const t of ownTests(id, tests)) add(t, why);
        smoke([id], `${id} smoke run (${p})`);
      }
      continue;
    }
    if (p.startsWith('kit/') && kitRule(p)) {
      for (const t of kitContracts(p, tests)) add(t, `contract of ${p}`);
      smoke(kitUsers(p), `uses ${p}`);
      continue;
    }
    const rule = PATHS.find(([re]) => re.test(p));
    if (!rule) { full.push(`${p}: no rule in tools/tests/map.mjs (${p.startsWith('kit/') ? 'KIT' : 'PATHS'})`); continue; }
    for (const t of expand(rule[1], tests)) add(t, rule[2]);
  }
  for (const r of runs.values()) r.games = r.all ? null : r.games;
  return full.length ? { full } : { runs };
}

// The paths changed on this branch since it left `base`, plus uncommitted and new files.
export function changedPaths(base = 'origin/main') {
  const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
  const from = git('merge-base', base, 'HEAD')[0];
  return [...new Set([...git('diff', '--name-only', from), ...git('ls-files', '--others', '--exclude-standard')])].sort();
}

// ---------------------------------------------------------------- command line (for run.sh)
// Output lines: `why <text>` (shown), `run <test> <games,…|*>`, `full <reason>`, `none`.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, arg] = process.argv.slice(2);
  const say = (s) => process.stdout.write(s + '\n');
  if (cmd === '--changed') {
    let paths;
    try { paths = changedPaths(arg || 'origin/main'); } catch (e) { say(`full cannot compare with ${arg || 'origin/main'} (${e.message.split('\n')[0]})`); process.exit(0); }
    if (!paths.length) { say('none'); process.exit(0); }
    say(`why ${paths.length} changed path(s) since ${arg || 'origin/main'}`);
    const p = plan(paths);
    if (p.full) { for (const r of p.full) say(`full ${r}`); process.exit(0); }
    for (const [t, r] of [...p.runs].sort()) {
      say(`why   ${t}${r.games ? ` [${[...r.games].join(',')}]` : ''}  ← ${[...r.why].slice(0, 3).join('; ')}${r.why.size > 3 ? `; +${r.why.size - 3} more` : ''}`);
      say(`run ${t} ${r.games ? [...r.games].join(',') : '*'}`);
    }
    if (!p.runs.size) say('none');
  } else if (cmd === '--area') {
    if (!arg || arg === 'list') {
      for (const [a, pats] of Object.entries(AREA).sort()) say(`why ${a.padEnd(15)} ${String(expand(pats).length).padStart(2)} files: ${pats.join(' ')}`);
    } else if (!AREA[arg]) { say(`full no area '${arg}': tools/tests/run.sh --area list`); process.exit(2); }
    else for (const t of expand(AREA[arg])) say(`run ${t} *`);
  } else { console.error('usage: node tools/tests/map.mjs --changed [base] | --area <name>|list'); process.exit(2); }
}
