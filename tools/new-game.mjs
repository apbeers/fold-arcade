#!/usr/bin/env node
// Creates a new game from games/_template, in its own folder: nothing else changes. The arcade lists it by its about.json.
//
//   npm run new -- breakout "Breakout"
//   node tools/new-game.mjs breakout "Breakout"

import { cpSync, existsSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeList } from './games-list.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const [id, titleArg] = process.argv.slice(2);

if (!id || !/^[a-z0-9][a-z0-9-]*$/.test(id)) {
  console.error('Usage: npm run new -- <id> "<Title>"   (id: lowercase letters, digits, dashes)');
  process.exit(1);
}
// (curly quotes: a straight one would end the text it is put into)
const title = (titleArg || id.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())).replace(/'/g, '’').replace(/"/g, '”').replace(/[\\`$]/g, '').trim();
const dest = join(root, 'games', id);
if (existsSync(dest)) {
  console.error(`games/${id} already exists`);
  process.exit(1);
}

const hue = Math.floor(Math.random() * 360);
cpSync(join(root, 'games', '_template'), dest, { recursive: true });
for (const e of readdirSync(dest, { recursive: true, withFileTypes: true })) {
  const p = join(e.parentPath, e.name);
  if (e.isFile()) writeFileSync(p, readFileSync(p, 'utf8').replaceAll('__TITLE__', title).replaceAll('__ID__', id)
    .replaceAll('__COLOR__', `hsl(${hue} 70% 60%)`).replaceAll('__ADDED__', new Date().toISOString().slice(0, 16)));
}

writeList();

console.log(`Created games/${id}: game.js, and about.json with what the home screen says of it`);
console.log(`Its first test: node games/${id}/tests/play.mjs`);
console.log(`Play it at play.html?g=${id}`);
