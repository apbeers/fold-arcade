// One place for storage: only the vault (kit/vault.js, kit/vault-cloud.js) may touch localStorage,
// sessionStorage or IndexedDB, or call the server's player, save and sync endpoints. Every other file (games,
// the kit, the pages, the probe) goes through it. Fails naming each file and line that doesn't.
// (Not checked: kit/vendor/, the service worker's file caches (downloads, not saves), tests and tools.)
//
//   node tools/tests/bots/storage-only.mjs

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { check, done } from '../lib/kit-stub.mjs';

const ROOT = new URL('../../../', import.meta.url).pathname;
const ALLOWED = new Set(['kit/vault.js', 'kit/vault-cloud.js']);
const SKIP = /^(kit\/vendor|tools|server|node_modules|\.git|\.claude)(\/|$)/;
const BANNED = [
  [/\blocalStorage\b/, 'localStorage'], [/\bsessionStorage\b/, 'sessionStorage'], [/\bindexedDB\b|\bIDBKeyRange\b|\bIDBDatabase\b/, 'IndexedDB'],
  [/\/api\/(me\/saves|me\/stores|players|signin|link|me\/link|me\/code|me\/devices)\b|\/api\/worlds\/[^'"`]*\/saves|['"`]\/api\/me['"`]/, 'the server’s player / save endpoints'],
];

// code without its comments (a crude cut: // to the end of a line when not part of a URL, and /* … */)
const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).split('\n').map((l) => l.replace(/(^|[^:'"`\\])\/\/.*$/, '$1'));
const files = [];
(function walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f), rel = relative(ROOT, p);
    if (SKIP.test(rel)) continue;
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(m?js|html)$/.test(f) && !ALLOWED.has(rel)) files.push(rel);
  }
})(ROOT);

const found = [];
for (const rel of files) {
  code(readFileSync(join(ROOT, rel), 'utf8')).forEach((line, i) => {
    for (const [re, what] of BANNED) if (re.test(line)) found.push(`${rel}:${i + 1} uses ${what}`);
  });
}
check(`no file outside the vault touches storage or the save endpoints (${files.length} files)`, !found.length, found.slice(0, 20).join('; '));
// and the check itself works
check('the check catches a file that does', BANNED[0][0].test(code("const s = localStorage.getItem('x'); // fine")[0]) && !BANNED[0][0].test(code('// localStorage in a comment')[0]));
done();
