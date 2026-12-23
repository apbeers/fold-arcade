// One place for storage: only the vault (kit/vault.js, kit/vault-cloud.js) may touch localStorage,
// sessionStorage or IndexedDB, or call the server's player, save and sync endpoints. Every other file (games,
// the kit, the pages, the probe) goes through it. Fails naming each file and line that doesn't.
// (Not checked: kit/vendor/, the service worker's file caches (downloads, not saves), tests and tools.)
// A second narrow exception: the first script of each page reads the two settings of the look (never writes), once,
// before any file has arrived, or the page would flash the wrong shade.
// The other narrow exception: the one-time import of what older versions kept (kit/migrations/legacy-fold-arcade.js)
// may READ the old names. It is checked for the opposite: no write, delete or
// clear call on storage, and no use of the vault's own names (it writes only through vault.js).
//
//   node tools/tests/checks/storage-only.mjs

import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { check, done } from '../lib/kit-stub.mjs';

const ROOT = new URL('../../../', import.meta.url).pathname;
const ALLOWED = new Set(['kit/vault.js', 'kit/vault-cloud.js']);
const LEGACY = 'kit/migrations/legacy-fold-arcade.js';       // may read the old names, nothing else
const SKIP = /^(kit\/vendor|tools|server|node_modules|\.git|\.claude)(\/|$)|(^|\/)tests(\/|$)/;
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
    else if (/\.(m?js|html)$/.test(f) && !ALLOWED.has(rel) && rel !== LEGACY) files.push(rel);
  }
})(ROOT);

const LOOK = 'localStorage.getItem(`fa:platform/settings/${key}`)', PAGES = new Set(['index.html', 'play.html', 'settings.html', 'achievements.html']);
const found = [];
for (const rel of files) {
  const text = readFileSync(join(ROOT, rel), 'utf8');
  code(PAGES.has(rel) ? text.replace(LOOK, 'null') : text).forEach((line, i) => {
    for (const [re, what] of BANNED) if (re.test(line)) found.push(`${rel}:${i + 1} uses ${what}`);
  });
}
{
  const text = existsSync(join(ROOT, LEGACY)) ? code(readFileSync(join(ROOT, LEGACY), 'utf8')).map((l, i) => [i + 1, l]) : [];
  const WRITES = /\.(put|delete|clear|setItem|removeItem|deleteDatabase|createObjectStore)\(|\bfa:|fold-arcade-vault/;
  const bad = text.filter(([, l]) => WRITES.test(l)).map(([n, l]) => `${LEGACY}:${n} ${l.trim().slice(0, 60)}`);
  check('the one-time import of older data only reads the old storage (no write, delete or clear, no vault names)', !bad.length && text.length > 0, bad.join('; '));
  check('…and that check would catch a write', WRITES.test("req.transaction.objectStore('kv').put(1, 'x')") && WRITES.test("localStorage.removeItem('a')"));
}
check(`no file outside the vault touches storage or the save endpoints (${files.length} files)`, !found.length, found.slice(0, 20).join('; '));
// and the check itself works
check('the check catches a file that does', BANNED[0][0].test(code("const s = localStorage.getItem('x'); // fine")[0]) && !BANNED[0][0].test(code('// localStorage in a comment')[0]));
done();
