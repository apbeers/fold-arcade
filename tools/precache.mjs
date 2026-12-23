// Writes files.json: every file the arcade needs offline, grouped into the platform (kit, pages,
// icons, the game list and home-screen icons) and one group per game, with each file's size
// and a hash of its contents. The app downloads every group into the phone's storage on launch
// (kit/offline.js) and the service worker serves them from there, so everything works offline.
// A group whose hash changed is downloaded again: that's how each game updates on its own.
//
// files.json is never committed: the deploy, the test runner, tools/test-server.sh and `npm run serve`
// each write their own (tools/tests/checks/files.mjs checks that nothing is missing from it).
//
//   node tools/precache.mjs           write files.json
//   node tools/precache.mjs --stamp   the deploy only (it edits kit/version.js): number the kit, and stamp each
//                                     group's version (commits that touched it), last commit and date from git
import { readFileSync, writeFileSync, renameSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeList } from './games-list.mjs';

const root = new URL('..', import.meta.url).pathname;
const OUT = join(root, 'files.json');

// What the platform group holds (paths from the repo root; folders are walked).
const PLATFORM = ['index.html', 'play.html', 'settings.html', 'achievements.html', 'site.css', 'manifest.webmanifest', 'icons', 'kit', 'games/games.js'];
// Not downloaded with the arcade: Ask's model, 17 MB, comes by itself in the background (kit/ask-ahead.js).
export const LATER = /^kit\/vendor\/minilm\//;
// (never a guide, a test or what the list of games was made from: nobody's phone needs them)
const SKIP = (p) => LATER.test(p) || /\.md$|(^|\/)\.|\.map$|(^|\/)tests(\/|$)|^games\/[^/]+\/about\.json$/.test(p);

function walk(p) {
  const full = join(root, p);
  if (SKIP(p) || !existsSync(full)) return [];
  if (!statSync(full).isDirectory()) return [p];
  return readdirSync(full).sort().flatMap((f) => walk(`${p}/${f}`));
}
const hashOf = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 12);
const group = (paths, at = (p) => p) => {
  const files = paths.map((p) => { const b = readFileSync(join(root, at(p))); return [p, b.length, hashOf(b)]; });
  return { hash: hashOf(files.map((f) => f.join(':')).join('\n')), size: files.reduce((n, f) => n + f[1], 0), files };
};

// from: another folder of games to list under games/ (tools/serve.mjs: the ones the platform is tested with)
export function buildManifest(from = 'games') {
  const gameIds = readdirSync(join(root, from)).sort()
    .filter((id) => !id.startsWith('_') && statSync(join(root, from, id)).isDirectory());
  const filesOf = (id) => (from === 'games' ? walk(`games/${id}`) : readdirSync(join(root, from, id)).sort().map((f) => `games/${id}/${f}`));
  const all = gameIds.map((id) => [id, filesOf(id)]), icon = (p) => p.endsWith('/icon.svg');
  const listed = (paths) => group(paths, (p) => p.replace(/^games(?=\/)/, from));
  const manifest = { platform: listed([...PLATFORM.flatMap(walk), ...all.flatMap(([id, ps]) => ps.filter((p) => p === `games/${id}/icon.svg`))]), games: {} };
  for (const [id, ps] of all) manifest.games[id] = listed(ps.filter((p) => !icon(p)));
  return manifest;
}

const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
// (a commit that only touched tests is no new version: nothing would be different on a phone)
const NO_TESTS = [':(exclude)kit/tests', ':(exclude)games/*/tests'];
const commits = (paths) => Number(git('rev-list', '--count', 'HEAD', '--', ...paths, ...NO_TESTS)) || 0;
function stamp(g, paths) {
  const [sha, date] = git('log', '-1', '--format=%h %cI', '--', ...paths, ...NO_TESTS).split(' ');
  g.rev = commits(paths);
  if (sha) { g.sha = sha; g.date = date; }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const stamped = process.argv.includes('--stamp');
  if (stamped) {
    const f = join(root, 'kit/version.js'), src = readFileSync(f, 'utf8');
    const out = src.replace(/KIT_VERSION = '[^']*'/, `KIT_VERSION = 'kit ${commits(['kit'])}'`);
    if (out === src) throw new Error('kit/version.js: no KIT_VERSION to number');
    writeFileSync(f, out);
  }
  writeList();                   // (games/games.js, one of the files listed)
  const manifest = buildManifest();
  if (stamped) {
    stamp(manifest.platform, [...PLATFORM, 'games/*/about.json']);
    for (const id of Object.keys(manifest.games)) stamp(manifest.games[id], [`games/${id}`]);
  }
  writeFileSync(`${OUT}.${process.pid}`, JSON.stringify(manifest, null, 1) + '\n');
  renameSync(`${OUT}.${process.pid}`, OUT);    // (whole, even with two test runs at once)
  const n = manifest.platform.files.length + Object.values(manifest.games).reduce((a, g) => a + g.files.length, 0);
  console.log(`files.json: ${n} files, platform + ${Object.keys(manifest.games).length} games${stamped ? ' (stamped)' : ''} (${relative(process.cwd(), OUT) || OUT})`);
}
