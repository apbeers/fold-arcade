// Every game says what it is in its own folder (games/<id>/about.json, tools/games-list.mjs), and the list the pages read is
// made from that: nobody edits a shared one, and a mistake is named with its game and in plain words.
//
//   node tools/tests/checks/about.mjs

import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { check, done } from '../lib/kit-stub.mjs';
import { listSource, readGames, wrongWith } from '../../games-list.mjs';

const ROOT = join(import.meta.dirname, '../../..');
let games = [], bad = '';
try { games = readGames(); } catch (e) { bad = e.message; }
check('every game’s about.json is right', !bad && games.length > 0, bad || `${games.length} games`);
const { GAMES } = await import(`data:text/javascript,${encodeURIComponent(bad ? 'export const GAMES = []' : listSource())}`);
check('…and the list made from them has them all, in the order they were added', JSON.stringify(GAMES) === JSON.stringify(games), GAMES.map((g) => g.id).join(' '));
check('the list itself is never committed: two people adding a game would collide in it', !execFileSync('git', ['ls-files', 'games/games.js'], { cwd: ROOT, encoding: 'utf8' }).trim(), 'git rm --cached games/games.js');

const good = { title: 'X', blurb: '', color: '#fff', added: '2026-12-17T19:04', achievements: [['a', 'A', 'Do it', { score: 5 }]] };
const wrong = [null, { ...good, title: '' }, { ...good, added: 'soon' }, { ...good, colour: '#fff' }, { ...good, achievements: [['a', 'A']] }, { ...good, achievements: [['a', 'A', 'x'], ['a', 'B', 'y']] }, { ...good, achievements: [['a', 'A', 'x', { points: 3 }]] }];
check('a mistake in one is found and said', !wrongWith(good).length && wrong.every((a) => wrongWith(a).length === 1), wrong.map((a) => wrongWith(a)[0]).join(' · '));
done();
