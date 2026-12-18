// Writes the list of game files into sw.js (GAME_FILES), so the app caches every game on
// install and works offline (say, on a plane) even for games not opened yet.
// Run after adding or removing a game file:  node tools/precache.mjs
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const files = [];
for (const id of readdirSync(join(root, 'games')).sort()) {
  const dir = join(root, 'games', id);
  if (id.startsWith('_') || !statSync(dir).isDirectory()) continue;
  for (const f of readdirSync(dir).sort()) if (/\.(js|png)$/.test(f)) files.push(`games/${id}/${f}`);
}
const sw = join(root, 'sw.js');
const src = readFileSync(sw, 'utf8');
const list = `const GAME_FILES = [\n${files.map((f) => `  '${f}',`).join('\n')}\n];`;
const out = src.replace(/const GAME_FILES = \[[\s\S]*?\];/, list);
if (out === src && !src.includes(list)) throw new Error('GAME_FILES not found in sw.js');
writeFileSync(sw, out);
console.log(`${files.length} game files listed in sw.js`);
