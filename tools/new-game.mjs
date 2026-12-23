#!/usr/bin/env node
// Creates a new game from games/_template and adds it to the arcade menu.
//
//   npm run new -- breakout "Breakout"
//   node tools/new-game.mjs breakout "Breakout"

import { cpSync, existsSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const [id, titleArg] = process.argv.slice(2);

if (!id || !/^[a-z0-9][a-z0-9-]*$/.test(id)) {
  console.error('Usage: npm run new -- <id> "<Title>"   (id: lowercase letters, digits, dashes)');
  process.exit(1);
}
const title = titleArg || id.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const dest = join(root, 'games', id);
if (existsSync(dest)) {
  console.error(`games/${id} already exists`);
  process.exit(1);
}

cpSync(join(root, 'games', '_template'), dest, { recursive: true });
for (const e of readdirSync(dest, { recursive: true, withFileTypes: true })) {
  const p = join(e.parentPath, e.name);
  if (e.isFile()) writeFileSync(p, readFileSync(p, 'utf8').replaceAll('__TITLE__', title).replaceAll('__ID__', id));
}

const registry = join(root, 'games', 'games.js');
const marker = '  // @new-games-above';
const src = readFileSync(registry, 'utf8');
if (!src.includes(marker)) {
  console.error('Could not find the "@new-games-above" marker in games/games.js; add the entry by hand.');
  process.exit(1);
}
const hue = Math.floor(Math.random() * 360);
const entry = `  { id: '${id}', title: ${JSON.stringify(title)}, blurb: '', color: 'hsl(${hue} 70% 60%)',
    achievements: [['gold10', 'Gold rush', 'Collect 10 gold dots in one game']] },\n`;
writeFileSync(registry, src.replace(marker, entry + marker));

console.log(`Created games/${id}/game.js and added "${title}" to games/games.js`);
console.log(`Its first test: node games/${id}/tests/play.mjs`);
console.log(`Play it at play.html?g=${id}`);
