// Which tests a change needs: the map from the repository's paths to tests/, used by `run.sh --changed`
// (a branch's changes against origin/main, plus uncommitted ones) and `run.sh --area <name>`. Owns the
// rules: a game's folder runs that game's own tests (found by name and by what they load) and one quick
// smoke run per game through the tests that go over every game (narrowed with FOLD_GAMES); a kit module
// runs its contract tests (`bots/kit-<module>` by name, plus the ones listed in KIT) and the smoke run of
// each game that uses it (found by searching the games for its `k.` API); a big game's files can each name
// the tests they need (PARTS); docs run the docs checks; shared core (CORE) or a path no rule knows runs
// everything. `--gate` is the same plan kept short enough to run before every deploy (GATE). bots/testmap.mjs keeps it honest: every test is
// reachable, every kit file has a rule, every listed test exists.
//
//   node tools/tests/map.mjs --changed [base]   the plan for a change (what run.sh --changed runs)
//   node tools/tests/map.mjs --gate <base>      the plan before a deploy (run.sh --gate, .github/workflows/tests.yml);
//                                               base 'all': as if shared core had changed
//   node tools/tests/map.mjs --area <name>      the files of an area;  --area list  every area

import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { is3d, resumes } from './lib/games.mjs';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const T = 'tools/tests';

// ---------------------------------------------------------------- the rules (edit these)

// Paths whose change can break anything: the whole suite runs.
export const CORE = [/^kit\/kit\.(js|css)$/, /^play\.html$/, /^sw\.js$/, /^tools\/tests\/run\.sh$/, /^kit\/tests\//, /^tools\/serve\.mjs$/];

// Tests that go through every game, each game a quick smoke run: a game's change runs them for that game
// only (FOLD_GAMES=<ids>; the test takes its games from lib/games.mjs). Which games each one covers:
export const SMOKE = {
  'browser/screens': () => true,
  'browser/saves': (id) => !is3d(id) && resumes(id), 'bots/monkey': (id) => !is3d(id),
};

// Kit tests that open a game only as something to test the kit with: a change to that game doesn't run them.
export const VEHICLE = ['browser/migrate', 'browser/offline'];

// Each kit file: its contract tests (besides bots/kit-<name>*, found by name) and which games use it
// (a pattern searched in each game's files: those games get a smoke run; 'all': every game; null: none).
const STORE = ['bots/cragmoor-writes', 'browser/opening', 'bots/kit-opening', 'bots/storage', 'bots/saves', 'bots/storage-only', 'browser/storage', 'browser/saves', 'bots/cragmoor-saves'];
const NET = ['browser/rivet-duo', 'browser/together', 'browser/cragmoor-together', 'bots/together', 'bots/kit-duo'];
const ONLINE = ['bots/kit-duo', 'bots/kit-session', 'bots/kit-online*', 'bots/karts-online', 'bots/cragmoor-online', 'browser/online*', 'browser/karts-online', 'browser/karts-paused-host'];
const PEOPLE = ['browser/sign-in', 'browser/my-code', 'bots/kit-codes', 'bots/kit-people', 'browser/people', 'browser/scan-join', 'browser/cragmoor-scan-join', 'browser/karts-scan-join', 'browser/share-world*'];
export const KIT = {
  'kit/input.js': { tests: ['browser/touch', 'browser/desktop*'], uses: /k\.input\b/ },
  'kit/controls.js': { tests: ['bots/kit-input', 'browser/desktop', 'browser/screens', 'browser/cragmoor'], uses: null },
  'kit/pad.js': { tests: ['browser/touch', 'browser/layout'], uses: 'all' },
  // the shell kit.js starts, in four parts: every game runs in them, so each has a smoke run
  'kit/desktop.js': { tests: ['browser/desktop*', 'browser/touch', 'browser/share-world-computer'], uses: 'all' },
  'kit/screen.js': { tests: ['browser/layout', 'browser/layout-folds', 'browser/cragmoor-layout-folds', 'browser/trucks-layout-folds', 'browser/android', 'browser/touch', 'browser/desktop*'], uses: 'all' },
  'kit/pause.js': { tests: ['browser/kit-frame', 'browser/kit-theme', 'browser/karts-look', 'browser/cragmoor-look', 'browser/kit-crash', 'browser/touch', 'browser/android', 'browser/desktop', 'browser/people', 'browser/newer-save'], uses: 'all' },
  'kit/leaving.js': { tests: ['browser/leaving', 'browser/cragmoor-leaving', 'browser/opening', 'bots/kit-leaving'], uses: null },
  'kit/opening.js': { tests: ['browser/opening', 'browser/storage', 'browser/kit-crash'], uses: null },
  'kit/loop.js': { tests: ['kit/tests/contract.mjs', 'browser/opening', 'browser/kit-crash', 'browser/kit-frame', 'browser/touch', 'browser/saves', 'browser/newer-save', 'browser/online', 'bots/quality'], uses: 'all' },
  'kit/layout.js': { tests: ['browser/layout', 'browser/layout-folds', 'browser/cragmoor-layout-folds', 'browser/trucks-layout-folds', 'browser/android', 'browser/desktop*'], uses: 'all' },
  'kit/storage.js': { tests: ['bots/world-promise', ...STORE, 'browser/newer-save', 'bots/kit-save-safety', 'bots/together', 'browser/together', 'browser/arcade', 'browser/share-world*'], uses: /k\.(store|deviceStore|save|scores|db|worlds)\b/ },
  'kit/archive.js': { tests: ['bots/world-promise', 'bots/kit-save-safety', 'browser/archived-saves', 'browser/arcade'], uses: null },
  'kit/earlier-days.js': { tests: ['bots/kit-points', 'browser/earlier-days', 'browser/cragmoor-earlier-days'], uses: null },
  'kit/vault.js': { tests: ['bots/kit-save-files', ...STORE, 'bots/kit-migrate*', 'browser/migrate', 'bots/together', 'browser/together', 'browser/arcade', 'browser/cragmoor-worlds'], uses: /k\.(store|deviceStore|save|scores|db|worlds)\b/ },
  'kit/vault-cloud.js': { tests: ['bots/world-promise', 'bots/kit-vault-sync', 'bots/kit-archive', 'bots/kit-points', 'browser/earlier-days', 'browser/cragmoor-earlier-days', 'bots/kit-save-safety', 'bots/storage-only', 'browser/storage', ...ONLINE, ...PEOPLE], uses: null },
  'kit/migrate.js': { tests: ['bots/kit-migrate*', 'bots/storage-only', 'browser/migrate', 'browser/storage'], uses: null },
  'kit/migrations/': { tests: ['bots/kit-migrate*', 'bots/storage-only', 'browser/migrate'], uses: null },
  'kit/versions.js': { tests: ['bots/kit-migrate*', 'bots/kit-vault*', 'bots/storage', 'browser/migrate'], uses: null },
  'kit/health.js': { tests: ['bots/storage', 'browser/storage'], uses: null },
  'kit/problems.js': { tests: ['bots/storage', 'browser/kit-crash'], uses: /k\.problem\b/ },
  'kit/locks.js': { tests: ['browser/storage', 'browser/opening'], uses: null },
  'kit/backup.js': { tests: ['bots/kit-save-files', 'browser/arcade'], uses: null },
  'kit/achievements.js': { tests: ['browser/arcade'], uses: /k\.achieve/ },
  'kit/stats.js': { tests: [], uses: 'all' },
  'kit/quality.js': { tests: ['bots/quality'], uses: /k\.quality\b/ },
  'kit/ui.js': { tests: ['bots/monkey'], uses: /k\.ui\b/ },
  'kit/fx.js': { tests: [], uses: /k\.fx\b/ },
  'kit/sound.js': { tests: [], uses: /k\.sound\b/ },
  'kit/music.js': { tests: [], uses: /k\.music\b/ },
  'kit/util.js': { tests: ['bots/kit-util'], uses: /k\.util\b/ },
  'kit/together.js': { tests: ['browser/launch-join', 'browser/karts-launch-join', 'bots/knockabout-duo', 'bots/kit-together', 'bots/kit-duo', 'bots/karts-online', 'bots/rivet-duo', 'browser/rivet-duo', 'browser/online*', 'browser/karts-online', 'browser/karts-paused-host', 'browser/new-game', ...PEOPLE], uses: /k\.together/ },
  'kit/going.js': { tests: ['bots/kit-going', 'bots/kit-together', 'browser/leave-rejoin*'], uses: /k\.(going|together)\b/ },
  'kit/qr.js': { tests: [...PEOPLE, 'bots/kit-codes', 'browser/people'], uses: null },
  'kit/codes.js': { tests: PEOPLE, uses: null },
  'kit/people.js': { tests: PEOPLE, uses: null },
  'kit/share.js': { tests: PEOPLE, uses: null },
  'kit/share.css': { tests: PEOPLE, uses: null },
  'kit/share-game.js': { tests: PEOPLE, uses: /k\.(worlds|scan|share)\b/ },
  'kit/save-status.js': { tests: ['browser/people', 'browser/cloud-trouble'], uses: null },
  'kit/home-people.js': { tests: ['browser/home-header', 'browser/people'], uses: null },
  'kit/your-player.js': { tests: ['browser/people', 'browser/cloud-trouble'], uses: null },
  'kit/online.js': { tests: ONLINE, uses: /k\.online\b/ },
  'kit/duo.js': { tests: ['bots/kit-duo', 'bots/knockabout*', 'bots/rivet-duo', 'browser/rivet-duo'], uses: /lockstep: true/ },
  'kit/peer.js': { tests: ONLINE, uses: /k\.online\b/ },
  'kit/clientlog.js': { tests: ['bots/kit-clientlog', 'bots/storage-only', ...ONLINE, ...PEOPLE], uses: null },
  'kit/talk.js': { tests: ['browser/online*', 'browser/karts-online', 'browser/karts-paused-host'], uses: /chat: true/ },
  'kit/lockstep.js': { tests: ['bots/knockabout', 'bots/kit-duo', 'bots/rivet-duo', 'browser/rivet-duo'], uses: /Lockstep/ },
  'kit/smooth.js': { tests: ['bots/kit-session', 'bots/together'], uses: /\bSmooth\b/ },
  'kit/vendor/qr.min.js': { tests: [...PEOPLE, 'bots/kit-codes', 'browser/people'], uses: null },
  'kit/vendor/three.min.js': { tests: [], uses: /k\.three\b/ },
  'kit/offline.js': { tests: ['browser/updates', 'browser/android', 'browser/offline'], uses: null },
  'kit/retired.js': { tests: ['bots/storage-only'], uses: null },
  'kit/updates.js': { tests: ['browser/updates'], uses: null },
  'kit/diagnostics.js': { tests: ['browser/updates'], uses: null },
  'kit/version.js': { tests: ['bots/files', 'browser/layout'], uses: null },
  'kit/menu.js': { tests: ['browser/kit-frame', 'browser/kit-theme', 'browser/karts-look', 'browser/cragmoor-look', 'bots/cragmoor-modes', 'browser/cragmoor', 'browser/cragmoor-worlds'], uses: /k\.menu\b/ },
  'kit/frame.js': { tests: ['browser/kit-frame', 'browser/layout-folds', 'browser/cragmoor-layout-folds', 'browser/trucks-layout-folds', 'browser/kit-theme', 'browser/karts-look', 'browser/cragmoor-look', 'browser/touch', 'browser/desktop'], uses: /k\.menu\b/ },
  'kit/frame.css': { tests: ['browser/kit-frame', 'browser/kit-theme', 'browser/karts-look', 'browser/cragmoor-look', 'browser/touch', 'browser/themes', 'bots/theme'], uses: /k\.menu\b/ },
  'kit/theme.js': { tests: ['bots/theme', 'browser/themes', 'browser/kit-theme', 'browser/karts-look', 'browser/cragmoor-look', 'browser/arcade'], uses: null },
  'kit/themes/': { tests: ['bots/theme', 'browser/themes', 'browser/kit-theme', 'browser/karts-look', 'browser/cragmoor-look', 'bots/files'], uses: null },
  'kit/fold.js': { tests: ['browser/themes', 'browser/people', 'browser/arcade'], uses: null },
  'kit/dom.js': { tests: ['browser/online*', 'browser/karts-online', 'browser/karts-paused-host'], uses: null },
  'kit/textbox.js': { tests: ['browser/kit-frame'], uses: null },
  'kit/notice.js': { tests: ['browser/kit-frame', 'browser/kit-theme', 'browser/karts-look', 'browser/cragmoor-look', 'browser/storage', 'browser/arcade'], uses: /k\.notice\b/ },
  'kit/graphics.js': { tests: ['bots/quality', 'browser/kit-frame'], uses: /k\.graphics\b|graphics:/ },
  'kit/calibrate.js': { tests: ['browser/arcade', 'browser/layout'], uses: null },
};

// A game whose tests take long: which of them each of its files needs (besides the tests named after the file or
// importing it, and the game's smoke run). A file not listed, or a new one, runs all the game's own tests.
const LOOKS = ['bots/cragmoor-looks', 'browser/cragmoor-looks*', 'browser/cragmoor-fog'];
const JOINED = ['bots/cragmoor-coop', 'bots/cragmoor-permode', 'bots/together'];
const SHARED = ['bots/cragmoor-online', 'browser/leave-rejoin*', ...JOINED, 'browser/together', 'browser/cragmoor-together', 'browser/cragmoor-scan-join', 'browser/cragmoor-earlier-days', 'browser/share-world*'];
const SCREENS = ['bots/cragmoor-play', 'bots/cragmoor-modes', 'browser/cragmoor', 'browser/cragmoor-menus'];
export const PARTS = {
  cragmoor: {
    'actions.js': ['bots/cragmoor-play', 'bots/cragmoor-farm', 'bots/cragmoor-switches', 'bots/cragmoor-moves', 'bots/cragmoor-animals', ...JOINED, 'browser/cragmoor'],
    'ambient.js': ['bots/cragmoor-play', 'bots/cragmoor-weather'],
    'atmos.js': LOOKS,
    'combat.js': ['bots/cragmoor-play', ...JOINED],
    'creatures.js': ['bots/cragmoor-animals', 'bots/cragmoor-sheep', 'bots/cragmoor-combat', 'bots/cragmoor-moves', 'bots/cragmoor-play', ...JOINED],
    'desktop.js': ['bots/cragmoor-play', 'browser/cragmoor', 'browser/share-world-computer'],
    'farm.js': ['bots/cragmoor-grass', 'bots/cragmoor-animals', 'bots/cragmoor-play', ...JOINED],
    'fireflies.js': LOOKS,
    'fishing.js': ['bots/cragmoor-play', ...JOINED],
    'formats.js': ['bots/world-promise', 'bots/cragmoor-saves', 'bots/cragmoor-moves', 'bots/cragmoor-writes', 'bots/kit-migrate*', 'browser/migrate', 'browser/cragmoor-worlds'],
    'goals.js': SCREENS,
    'guide.js': ['bots/cragmoor-goals', ...SCREENS],
    'lamps.js': ['bots/cragmoor-mesh', ...LOOKS],
    'looks.js': ['bots/cragmoor-quality', ...LOOKS, 'browser/cragmoor-perf'],
    'mapview.js': SCREENS,
    'mesh.js': ['bots/cragmoor-light', 'bots/cragmoor-play', ...LOOKS, 'browser/cragmoor'],
    'mobs.js': ['bots/cragmoor-light', 'bots/cragmoor-fishing', 'browser/cragmoor-perf', ...JOINED],
    'post.js': [...LOOKS, 'browser/cragmoor', 'browser/cragmoor-perf'],
    'quality.js': [...LOOKS, 'browser/cragmoor', 'browser/cragmoor-perf'],
    'render.js': [...LOOKS, 'bots/cragmoor-quality', 'browser/cragmoor', 'browser/cragmoor-menus', 'browser/cragmoor-perf', 'browser/cragmoor-together', 'browser/share-world'],
    'screens.js': [...SCREENS, 'bots/cragmoor-coop', 'bots/cragmoor-goals', 'bots/cragmoor-map', 'bots/cragmoor-permode', 'browser/cragmoor-worlds'],
    'sounds.js': ['bots/cragmoor-play', 'bots/cragmoor-steps'],
    'structures.js': ['bots/cragmoor-world', 'bots/cragmoor-mesh', 'bots/cragmoor-combat'],
    'switches.js': ['bots/cragmoor-play', ...JOINED],
    'textures.js': ['browser/cragmoor'],
    'thumb.png': ['bots/files'],
    'title.js': [...SCREENS, 'browser/cragmoor-look', 'browser/cragmoor-layout-folds', 'browser/cragmoor-scan-join', 'browser/cragmoor-leaving', 'browser/cragmoor-worlds', 'browser/share-world*'],
    'together.js': SHARED,
    'visibility.js': ['bots/cragmoor-perf', 'browser/cragmoor-perf'],
    'settle.js': ['bots/cragmoor-weather', 'bots/cragmoor-steps', 'bots/cragmoor-mesh', 'browser/cragmoor-perf', ...LOOKS],
    'weather.js': ['bots/cragmoor-play', ...LOOKS],
    'wool.js': ['bots/cragmoor-sheep', 'bots/cragmoor-animals'],
    'worker.js': ['bots/cragmoor-mesh', 'browser/cragmoor'],
    'worlds.js': ['bots/world-promise', 'bots/cragmoor-light', 'bots/cragmoor-saves', 'bots/cragmoor-modes', 'bots/cragmoor-writes', ...SHARED, 'browser/cragmoor-leaving', 'browser/cragmoor-worlds', 'browser/cragmoor-menus'],
  },
};

// Before a deploy (`--gate`): the bots the change needs, and of its browser tests only these: short and steady.
// Everything else waits for the nightly full run. server/pytest runs in the server's own workflow.
export const GATE = ['browser/screens', 'browser/saves', 'browser/arcade', 'browser/touch', 'browser/updates', 'browser/layout', 'browser/new-game'];

// Every other path: [pattern, tests, why]. First match wins; a path no rule matches runs everything.
const DOCS = ['bots/testmap', 'bots/docs'];
export const PATHS = [
  [/\.md$|^docs\/|^CLAUDE\.md$/, DOCS, 'docs'],
  [/^manifest\.webmanifest$|^icons\//, ['bots/files', 'bots/storage-only', 'browser/arcade'], 'the offline file list, app manifest and icons'],
  [/^games\/games\.js$/, ['bots/files', 'bots/new-game', 'browser/arcade', 'browser/saves'], 'the list of games'],
  [/^games\/_template\/|^tools\/new-game\.mjs$|^package\.json$/, ['bots/new-game', 'browser/new-game'], 'making a new game'],
  [/^index\.html$/, ['bots/kit-opening', 'browser/opening', 'browser/home-header', 'browser/arcade', 'browser/updates', 'browser/android', 'browser/people'], 'the home screen'],
  [/^settings\.html$/, ['bots/kit-opening', 'bots/theme', 'browser/themes', 'browser/arcade', 'browser/updates', 'browser/people'], 'the Settings page'],
  [/^site\.css$/, ['bots/theme', 'browser/themes', 'browser/home-header', 'browser/arcade', 'browser/updates', 'browser/people'], 'the pages’ style'],
  [/^server\/(saves|worlds)\//, ['server/pytest', 'bots/world-promise', 'bots/kit-points', 'bots/kit-save-files', ...ONLINE, ...PEOPLE], 'saves and worlds on the platform server'],
  [/^server\//, ['server/pytest', ...ONLINE, ...PEOPLE], 'the platform server (its pytest suite)'],
  [/^tools\/precache\.mjs$/, ['bots/files', 'browser/updates', 'browser/android', 'browser/offline'], 'the offline file list'],
  [/^tools\/tests\/times\.txt$/, ['bots/testmap'], 'how long each test takes (the order they run in)'],
  [/^tools\/tests\/map\.mjs$/, ['bots/testmap'], 'which tests a change needs'],
  [/^(probe\/|tools\/(deploy-wait\.sh|test-server\.sh|quick-check\.sh|try-backup\.sh|[^/]+\.cjs)$|\.claude\/|\.github\/|\.gitignore$)|LICENSE$/, [], 'not covered by these tests'],
];

// Areas: the files that matter while building one part (`run.sh --area <name>`). Patterns as above.
export const AREA = {
  'cragmoor-gen': ['bots/cragmoor-light', 'bots/cragmoor-mesh', 'bots/cragmoor-world', 'bots/cragmoor-structures'],
  'cragmoor-play': ['bots/cragmoor-perf', 'bots/cragmoor-animals', 'bots/cragmoor-farm', 'bots/cragmoor-combat', 'bots/cragmoor-fishing',
    'bots/cragmoor-grass', 'bots/cragmoor-goals', 'bots/cragmoor-moves', 'bots/cragmoor-sheep', 'bots/cragmoor-switches', 'bots/cragmoor-weather', 'bots/cragmoor-modes',
    'bots/cragmoor-play', 'bots/cragmoor-map'],
  'cragmoor-ui': ['browser/cragmoor-fog', 'browser/cragmoor-looks*', 'bots/cragmoor-looks', 'bots/quality', 'browser/cragmoor',
    'bots/cragmoor-modes', 'bots/cragmoor-goals', 'browser/desktop*', 'browser/cragmoor-worlds', 'browser/cragmoor-menus'],
  'cragmoor-saves': ['bots/cragmoor-saves', 'bots/cragmoor-retired', 'bots/cragmoor-moves', 'bots/saves', 'bots/storage', 'bots/kit-vault*', 'bots/storage-only', 'bots/kit-migrate*', 'browser/saves', 'browser/storage', 'browser/migrate', 'browser/cragmoor-worlds'],
  people: ['bots/kit-codes', 'bots/kit-people', 'browser/people', 'browser/scan-join', 'browser/cragmoor-scan-join', 'browser/karts-scan-join', 'browser/share-world*', 'browser/launch-join', 'browser/cloud-trouble', 'server/pytest'],
  multiplayer: ['bots/together', 'bots/cragmoor-coop', 'bots/rivet-duo', 'browser/together', 'browser/cragmoor-together', 'browser/rivet-duo', 'bots/kit-lockstep', ...ONLINE],
  kit: ['browser/leaving', 'browser/opening', 'browser/themes', 'browser/offline', 'browser/home-header', 'browser/layout-folds', 'browser/newer-save', 'browser/archived-saves', 'browser/earlier-days', 'bots/theme', 'bots/kit-*', 'bots/quality', 'bots/files', 'bots/storage', 'bots/storage-only', 'bots/saves', 'bots/monkey', 'browser/kit-crash', 'browser/layout', 'browser/touch', 'browser/saves',
    'browser/updates', 'browser/storage', 'browser/migrate', 'browser/android', 'browser/arcade', 'browser/screens', 'browser/desktop*'],
  games: ['bots/breakout', 'games/snake/tests/play.mjs', 'bots/karts', 'bots/karts-online', 'bots/knockabout', 'bots/rivet', 'bots/rivet-duo', 'bots/strumline',
    'bots/trucks', 'bots/monkey', 'browser/screens', 'browser/saves', 'browser/arcade', 'bots/new-game', 'browser/new-game'],
  server: ['server/pytest', ...ONLINE, ...PEOPLE],
  docs: DOCS,
  perf: ['bots/quality', 'bots/cragmoor-looks', 'browser/cragmoor-looks*', 'bots/cragmoor-perf', 'bots/cragmoor-mesh', 'browser/cragmoor-perf'],
};

// ---------------------------------------------------------------- the machinery

// Every test file: 'bots/x' / 'browser/y' (tools/tests/<name>.mjs or .cjs), or its path in a tests/ folder of its owner.
export function allTests() {
  const out = [];
  for (const [dir, ext] of [['bots', '.mjs'], ['browser', '.cjs'], ['server', '.mjs']]) {
    const d = join(ROOT, T, dir);
    if (existsSync(d)) for (const f of readdirSync(d).sort()) if (f.endsWith(ext)) out.push(`${dir}/${f.slice(0, -ext.length)}`);
  }
  for (const d of ['kit/tests', ...gameIds().map((g) => `games/${g}/tests`)]) {
    if (existsSync(join(ROOT, d))) for (const f of readdirSync(join(ROOT, d)).sort()) if (/\.[mc]js$/.test(f)) out.push(`${d}/${f}`);
  }
  return out;
}
export const isBot = (t) => t.startsWith('bots/') || t.endsWith('.mjs');
export const fileOf = (t) => /^(games|kit)\//.test(t) ? t : `${T}/${t}${t.startsWith('browser/') ? '.cjs' : '.mjs'}`;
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
    if (t.startsWith(`games/${id}/tests/`)) return true;
    const base = t.split('/')[1];
    return base === id || base.startsWith(id + '-') || re.test(src(t));
  });
}
// The smoke tests that go through this game.
export const smokeFor = (id, tests = allTests()) => Object.entries(SMOKE).filter(([t, covers]) => tests.includes(t) && covers(id)).map(([t]) => t);
// The game's own tests a change to one of its files needs: all of them, unless PARTS says which.
export function partTests(id, file, tests = allTests()) {
  const own = ownTests(id, tests), listed = PARTS[id]?.[file];
  if (!listed) return own;
  const named = `${id}-${file.replace(/\.\w+$/, '')}`;
  return [...new Set([...own.filter((t) => t.split('/')[1].startsWith(named) || src(t).includes(`${id}/${file}`)), ...expand(listed, tests)])].filter((t) => !(t in SMOKE));
}
// Games built on another game's files (Kart Rally 3D on Kart Rally's race): a change there is theirs too.
export const dependents = (id) => gameIds().filter((g) => g !== id && new RegExp(`['"]\\.\\./${id}/`).test(gameSource(g)));
// The games that use a kit file, by its rule.
export function kitUsers(file) {
  const rule = kitRule(file);
  if (!rule || !rule.uses) return [];
  // (`const { input, util } = k` uses k.input and k.util)
  const api = (g) => { const s = gameSource(g); return s + [...s.matchAll(/\{([^{}]*)\}\s*=\s*k\b/g)].flatMap((m) => m[1].split(',').map((n) => `\nk.${n.split(/[:=]/)[0].trim()}`)).join(''); };
  const direct = gameIds().filter((g) => rule.uses === 'all' || rule.uses.test(api(g)));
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
    if (tests.includes(p)) { add(p, `${p} itself`); continue; }
    if (CORE.some((re) => re.test(p))) { full.push(`${p} is shared core`); continue; }
    if ((m = p.match(/^tools\/tests\/(bots|browser)\/([^/]+)\.(mjs|cjs)$/))) { add(`${m[1]}/${m[2]}`, `${p} itself`); continue; }
    if ((m = p.match(/^tools\/tests\/lib\/(.+)$/))) {
      const users = tests.filter((t) => src(t).includes(`lib/${m[1]}`));
      for (const t of users) add(t, `uses ${p}`);
      if (!users.length) full.push(`${p}: no test uses it directly (a helper of the helpers)`);
      continue;
    }
    if (/\.md$/.test(p)) { for (const t of DOCS) add(t, 'docs'); continue; }
    if ((m = p.match(/^games\/([^/_][^/]*)\/(.+)$/)) && gameIds().includes(m[1])) {
      for (const id of [m[1], ...dependents(m[1])]) {
        const why = id === m[1] ? `${id}'s own (${p})` : `${id} is built on ${m[1]} (${p})`;
        for (const t of id === m[1] ? partTests(id, m[2], tests) : ownTests(id, tests)) add(t, why);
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

// The plan cut down to what runs before a deploy: every bot it has (all of them when shared core changed) and
// its browser tests that are in GATE.
// GATE_PART=bots or browser (each on a machine of its own in tests.yml) keeps only those.
export function gate(paths, part = process.env.GATE_PART) {
  const p = plan(paths), tests = allTests();
  const runs = p.runs || new Map(tests.map((t) => [t, { games: null, why: new Set(p.full) }]));
  return { runs: new Map([...runs].filter(([t]) => (isBot(t) || GATE.includes(t)) && (!part || part === (isBot(t) ? 'bots' : 'browser')))) };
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
  if (cmd === '--changed' || cmd === '--gate') {
    let paths;
    try { paths = cmd === '--gate' && arg === 'all' ? ['kit/kit.js'] : changedPaths(arg || 'origin/main'); } catch (e) { if (cmd === '--gate') throw e; say(`full cannot compare with ${arg || 'origin/main'} (${e.message.split('\n')[0]})`); process.exit(0); }
    if (!paths.length) { say('none'); process.exit(0); }
    say(`why ${paths.length} changed path(s) since ${arg || 'origin/main'}`);
    const p = cmd === '--gate' ? gate(paths) : plan(paths);
    if (p.full) { for (const r of p.full) say(`full ${r}`); process.exit(0); }
    for (const [t, r] of [...p.runs].sort()) {
      say(`why   ${t}${r.games ? ` [${[...r.games].join(',')}]` : ''}  ← ${[...r.why].slice(0, 3).join('; ')}${r.why.size > 3 ? `; +${r.why.size - 3} more` : ''}`);
      say(`run ${fileOf(t)} ${r.games ? [...r.games].join(',') : '*'}`);
    }
    if (!p.runs.size) say('none');
  } else if (cmd === '--area') {
    if (!arg || arg === 'list') {
      for (const [a, pats] of Object.entries(AREA).sort()) say(`why ${a.padEnd(15)} ${String(expand(pats).length).padStart(2)} files: ${pats.join(' ')}`);
    } else if (!AREA[arg]) { say(`full no area '${arg}': tools/tests/run.sh --area list`); process.exit(2); }
    else for (const t of expand(AREA[arg])) say(`run ${fileOf(t)} *`);
  } else { console.error('usage: node tools/tests/map.mjs --changed [base] | --gate <base> | --area <name>|list'); process.exit(2); }
}
