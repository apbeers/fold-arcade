// Writes files.json: every file the arcade needs offline, grouped into the platform (kit, pages,
// icons, the game list and home-screen pictures) and one group per game, with each file's size
// and a hash of its contents. The app downloads every group into the phone's storage on launch
// (kit/offline.js) and the service worker serves them from there, so everything works offline.
// A group whose hash changed is downloaded again: that's how each game updates on its own.
//
//   node tools/precache.mjs           write files.json (run after adding, removing or changing files;
//                                     the deploy runs it too, so a stale copy never ships)
//   node tools/precache.mjs --check   exit 1 if files.json is out of date (tests run this)
//   (it first rewrites the generated registry indexes, tools/registries.mjs, and the file maps in the
//   AGENTS.md files, tools/filemap.mjs, so one command after any file change keeps all three current)
//   node tools/precache.mjs --stamp   also stamp each group's version (number of commits that touched
//                                     it), last commit and date from git: the deploy does this
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

import { registries } from './registries.mjs';
import { filemaps } from './filemap.mjs';

const root = new URL('..', import.meta.url).pathname;
const args = process.argv.slice(2);
{
  // generated code and maps first: the registries are files players get, so they're in files.json
  const stale = [...registries(), ...filemaps()].filter((g) => g.stale);
  if (args.includes('--check')) {
    if (stale.length) { console.error(`stale: ${stale.map((g) => g.path).join(', ')}: run node tools/precache.mjs`); process.exit(1); }
  } else for (const g of stale) { writeFileSync(g.file, g.text); console.log(`wrote ${g.path}`); }
}
const OUT = join(root, 'files.json');

// What the platform group holds (paths from the repo root; folders are walked).
const PLATFORM = ['index.html', 'play.html', 'settings.html', 'site.css', 'manifest.webmanifest', 'icons', 'kit', 'games/games.js'];
// (docs and `_example/` folders or `_example.js` files, the copy-me templates beside code, never go to phones)
const SKIP = (p) => /(^|\/)(AGENTS|CLAUDE|README)\.md$|\.md$|(^|\/)\.|\.map$|(^|\/)_example(\.js)?(\/|$)/.test(p);

function walk(p) {
  const full = join(root, p);
  if (!existsSync(full)) return [];
  if (!statSync(full).isDirectory()) return SKIP(p) ? [] : [p];
  return readdirSync(full).sort().flatMap((f) => walk(`${p}/${f}`));
}
const hashOf = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 12);
const entry = (p) => { const b = readFileSync(join(root, p)); return [p, b.length, hashOf(b)]; };
const group = (paths) => {
  const files = paths.map(entry);
  return { hash: hashOf(files.map((f) => f.join(':')).join('\n')), size: files.reduce((n, f) => n + f[1], 0), files };
};

const gameIds = readdirSync(join(root, 'games')).sort()
  .filter((id) => !id.startsWith('_') && statSync(join(root, 'games', id)).isDirectory());
const thumbs = gameIds.map((id) => `games/${id}/thumb.png`).filter((p) => existsSync(join(root, p)));
const manifest = { platform: group([...PLATFORM.flatMap(walk), ...thumbs]), games: {} };
for (const id of gameIds) manifest.games[id] = group(walk(`games/${id}`).filter((p) => !p.endsWith('/thumb.png')));

if (args.includes('--stamp')) {
  const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
  const stamp = (g, paths) => {
    const [sha, date] = git('log', '-1', '--format=%h %cI', '--', ...paths).split(' ');
    g.rev = Number(git('rev-list', '--count', 'HEAD', '--', ...paths)) || 0;
    if (sha) { g.sha = sha; g.date = date; }
  };
  stamp(manifest.platform, PLATFORM);
  for (const id of gameIds) stamp(manifest.games[id], [`games/${id}`]);
}

const text = JSON.stringify(manifest, null, 1) + '\n';
if (args.includes('--check')) {
  // compare lists and hashes only (stamps are added at deploy)
  const strip = (m) => JSON.stringify(m, (k, v) => (['rev', 'sha', 'date'].includes(k) ? undefined : v));
  const cur = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : null;
  if (!cur || strip(cur) !== strip(manifest)) {
    console.error('files.json is out of date: run node tools/precache.mjs');
    process.exit(1);
  }
  console.log('files.json is up to date');
} else {
  writeFileSync(OUT, text);
  const n = manifest.platform.files.length + Object.values(manifest.games).reduce((a, g) => a + g.files.length, 0);
  console.log(`files.json: ${n} files, platform + ${gameIds.length} games${args.includes('--stamp') ? ' (stamped)' : ''} (${relative(process.cwd(), OUT) || OUT})`);
}
