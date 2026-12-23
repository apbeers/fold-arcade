// Nothing may be missing from the offline file list (tools/precache.mjs builds it; files.json isn't committed),
// or that page or game breaks with no connection: every page, script and picture in the repository is listed,
// everything a listed file names (imports, workers, pictures, styles) exists and is listed too, and every game
// on the home screen has its group.
//
//   node tools/tests/checks/files.mjs

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { check, done } from '../lib/kit-stub.mjs';
import { buildManifest, LATER } from '../../precache.mjs';
import { GAMES } from '../lib/games.mjs';

const ROOT = join(import.meta.dirname, '../../..');
const m = buildManifest();
const listed = new Set([m.platform, ...Object.values(m.games)].flatMap((g) => g.files.map(([p]) => p)));
// Fetched from the network on purpose: the worker itself, and what the deploy writes about itself.
const NOT = /^games\/[^/]+\/about\.json$/;      // (the list is made from them; phones get the list)
const ONLINE = new Set(['sw.js', 'build.json', 'files.json']);

const repo = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter((f) => f && existsSync(join(ROOT, f)));
const served = repo.filter((f) => /^(kit|icons|games\/(?!_)[^/]+)\/|^games\/[^/]+\.js$|^[^/]+\.(html|js|css|webmanifest|png|svg)$/.test(f) && !/\.(md|map)$|(^|\/)(\.|tests\/)/.test(f) && !LATER.test(f) && !NOT.test(f) && !ONLINE.has(f));
const missing = served.filter((f) => !listed.has(f));
const tests = [...listed].filter((f) => /(^|\/)tests\//.test(f));
check('no test, nor a game made for testing, is in the offline list: phones don’t download them', !tests.length, tests.join(', ') || `${listed.size} files`);
check('every page, kit file, icon and game file is in the offline list', served.length > 100 && !missing.length, missing.length ? `missing: ${missing.join(', ')} (PLATFORM in tools/precache.mjs)` : `${served.length} files`);

check('Ask’s model is not: those 17 MB come by themselves, no update waits for them', existsSync(join(ROOT, 'kit/vendor/minilm/v1.bin')) && ![...listed].some((f) => LATER.test(f)));

const REFS = [/\b(?:import|from)\s*\(?\s*['"](\.{1,2}\/[^'"`$]+)['"]/g, /new URL\(\s*['"]([^'"`$:]+\.\w+)['"]\s*,\s*import\.meta\.url/g];
const HTML = [/\b(?:src|href)="([^"#?:$]+\.\w+)"/g];
const CSS = [/url\(\s*['"]?([^'")#?:]+\.\w+)['"]?\s*\)/g];
const bad = [];
let refs = 0;
for (const f of listed) {
  if (!/\.(js|mjs|html|css|webmanifest)$/.test(f) || f.includes('/vendor/')) continue;
  const text = readFileSync(join(ROOT, f), 'utf8').replace(/^\s*(\/\/|\*).*$/gm, '');
  const kinds = f.endsWith('.css') ? CSS : f.endsWith('.html') ? [...REFS, ...HTML] : f.endsWith('.webmanifest') ? [/"src":\s*"([^"]+)"/g] : REFS;
  for (const re of kinds) for (const [, to] of text.matchAll(re)) {
    const p = posix.normalize(posix.join(posix.dirname(f), to)).replace(/^\//, '');
    if (ONLINE.has(p) || (LATER.test(p) && existsSync(join(ROOT, p)))) continue;
    refs++;
    if (!listed.has(p)) bad.push(`${f} → ${p}`);
  }
}
check('everything a listed file names is in the offline list too', refs > 200 && !bad.length, bad.join(', ') || `${refs} references`);
const homeless = GAMES.filter((g) => !m.games[g.id]?.files.some(([p]) => p === `games/${g.id}/game.js`)).map((g) => g.id);
check('every game on the home screen has its files in the list', !homeless.length, homeless.join(', ') || `${GAMES.length} games`);
done();
