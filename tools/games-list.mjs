// The list of games the home screen shows, made from the games themselves: each says what it is in its own folder,
// games/<id>/about.json, so adding or changing a game touches no file another game shares.
//
//   { "title": "Snake", "blurb": "one line", "color": "#4cd47f", "added": "2026-12-17T19:04",
//     "achievements": [["id", "Name", "how to get it", { "score": 100 }]] }
//
// added: the order on the home screen. An achievement's rule: { score: N }, { minutes: N }, { plays: N }, or none when the
// game calls k.achieve(id) itself (kit/achievements.js). (A game's icon is its icon.svg.)
//
// games/games.js, what pages and kit import, is written from them and never committed: by `npm run new`, the test runner,
// the test server, `npm run serve` and the deploy (tools/precache.mjs).
//
//   node tools/games-list.mjs        write games/games.js
//   import { readGames, listSource, writeList } from './games-list.mjs'

import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(import.meta.url), '../..');

// What is wrong with a game's about.json, in words; empty: nothing.
export function wrongWith(a) {
  if (!a || typeof a !== 'object' || Array.isArray(a)) return ['it should be { "title": … }'];
  const bad = [], text = (v) => typeof v === 'string' && v.trim();
  for (const key of ['title', 'color']) if (!text(a[key])) bad.push(`"${key}" is missing`);
  if (typeof a.blurb !== 'string') bad.push('"blurb" is missing: one line on what you do in it');
  if (Number.isNaN(Date.parse(a.added))) bad.push('"added" should be a date and time, like 2026-12-17T19:04');
  for (const key of Object.keys(a)) if (!['title', 'blurb', 'color', 'added', 'achievements'].includes(key)) bad.push(`"${key}" is not something the arcade reads`);
  if (!Array.isArray(a.achievements)) return [...bad, '"achievements" should be a list'];
  const ids = new Set();
  a.achievements.forEach((one, i) => {
    const [id, name, how, rule] = Array.isArray(one) ? one : [];
    if (!text(id) || !text(name) || !text(how)) bad.push(`achievement ${i + 1} should be ["id", "Name", "how to get it"]`);
    else if (ids.has(id)) bad.push(`two achievements are called "${id}"`);
    if (rule && !(Object.keys(rule).length === 1 && ['score', 'minutes', 'plays'].some((r) => rule[r] > 0))) bad.push(`achievement "${id}": its rule should be { "score": N }, { "minutes": N } or { "plays": N }`);
    ids.add(id);
  });
  return bad;
}

export function readGames(root = ROOT) {
  const dir = join(root, 'games'), games = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory() || e.name.startsWith('_') || !existsSync(join(dir, e.name, 'game.js'))) continue;
    const file = `games/${e.name}/about.json`;
    let about, bad;
    try { about = JSON.parse(readFileSync(join(root, file), 'utf8')); bad = wrongWith(about); } catch (err) { bad = [err.code === 'ENOENT' ? 'there is none: copy games/_template/about.json' : err.message]; }
    if (bad.length) throw new Error(`${file}: ${bad.join('; ')}`);
    games.push({ id: e.name, ...about });
  }
  return games.sort((a, b) => Date.parse(a.added) - Date.parse(b.added) || (a.id < b.id ? -1 : 1)).map(({ added, ...g }) => g);
}
export const listSource = (root) => '// Made from each game’s about.json by tools/games-list.mjs: change those, not this.\n'
  + `export const GAMES = [\n${readGames(root).map((g) => `  ${JSON.stringify(g)},\n`).join('')}];\n`;
export function writeList(root = ROOT) {
  const to = join(root, 'games/games.js'), src = listSource(root);
  if (existsSync(to) && readFileSync(to, 'utf8') === src) return;
  writeFileSync(`${to}.${process.pid}`, src);
  renameSync(`${to}.${process.pid}`, to);      // (whole, even with two test runs at once)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { writeList(); } catch (e) { console.error(e.message); process.exit(1); }
}
