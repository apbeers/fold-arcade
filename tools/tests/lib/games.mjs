// The games, from their about.json (tools/games-list.mjs): the tests that go through every game ask here, so a new game is covered by
// the smoke tests (tools/tests/smoke/screens.cjs, tools/tests/smoke/saves.cjs, tools/tests/smoke/monkey.mjs) with no list to edit.
//
//   import { gameIds, is3d, resumes } from '../lib/games.mjs';   (in a .cjs test: await import('../lib/games.mjs'))

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGames } from '../../games-list.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
export const GAMES = readGames();

// The games on the home screen, or those of them in FOLD_GAMES (run.sh --changed sets it to what a change touched).
export function gameIds() {
  const want = (process.env.FOLD_GAMES || '').split(',').filter(Boolean);
  return GAMES.map((g) => g.id).filter((id) => !want.length || want.includes(id));
}
// Draws with Three.js: too slow for the 2D smoke tests, so tools/tests/smoke/screens.cjs runs it on software WebGL instead.
export const is3d = (id) => /^\s*renderer: '(?:three|webgpu)'/m.test(readFileSync(join(root, 'games', id, 'game.js'), 'utf8'));
// Keeps a game in progress: it has a save() that isn't just "return null" (nothing to resume).
export const resumes = (id) => /^\s*(?:async\s+)?save\s*\([^)]*\)\s*\{(?!\s*return null;?\s*\})/m.test(source(id));
// Played together on what the kit shares (kit/shared.js: `together` with a take()); not in lockstep, nor in its own way (Cragmoor).
export const shares = (id) => /^\s*take\s*\(/m.test(source(id));
const source = (id) => readdirSync(join(root, 'games', id)).filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(root, 'games', id, f), 'utf8')).join('\n');

// Which screen a game is on (title, play, ...), read from its _debug export: the state is `state`, `S` or `s`
// there, and the screen its `state`, `screen`, `phase` or `mode`. (Also sent to a page as text.)
export function screenOf(debug) {
  const s = debug && (debug.state ?? debug.S ?? debug.s);
  return s ? s.state ?? s.screen ?? s.phase ?? s.mode ?? null : null;
}
