// Dungeons: what the world keeps of them (S.dungeons, saved with the world: saved.js) and the recipe's live settings
// (recipe/sections/dungeons.js: difficulty, bosses). S.dungeons = { b: { key: day beaten }, p: { key: 1 puzzle
// solved }, t: { 'key#trap': 1 a falling ceiling already down }, l: { key: 1 vault looted } }. Old saves have none: it
// starts empty. Also the dungeons near the players (gen/dungeons.js plans: on a phone only the world worker's).

import { S } from '../state.js';
import { saved } from '../saved.js';
import { genOf } from '../worldgen.js';
import { dungeonsNear, dungeonHere, roomAt, dungeonsOn } from '../gen/dungeons.js';

const fresh = () => ({ b: {}, p: {}, t: {}, l: {} });
export function cleanDungeons(v) {
  const out = fresh();
  if (!v || typeof v !== 'object') return out;
  for (const k of Object.keys(out)) if (v[k] && typeof v[k] === 'object') for (const [key, x] of Object.entries(v[k]).slice(0, 2000)) if (typeof key === 'string' && key.length < 40 && Number.isFinite(+x)) out[k][key] = +x;
  return out;
}
saved('dungeons', { fresh, clean: cleanDungeons, scope: 'world' });
export const DG = () => (S.dungeons ||= fresh());

export const DIFF = { easy: { hp: 0.7, dmg: 0.7, wait: 1.3 }, normal: { hp: 1, dmg: 1, wait: 1 }, hard: { hp: 1.4, dmg: 1.35, wait: 0.8 } };
export function settings() {
  const r = S?.recipe?.dungeons;
  const difficulty = DIFF[r?.difficulty] ? r.difficulty : 'normal';
  return { difficulty, bosses: r?.bosses !== false, ...DIFF[difficulty] };
}
export const gen = () => genOf(S.seed);
export const on = () => S?.seed != null && dungeonsOn(gen());
// The dungeons whose gate is within rad of (x, z)
export const near = (x, z, rad = 120) => (on() ? dungeonsNear(S.seed, x, z, gen(), rad) : []);
// The dungeon (and its room) a body is in
export function inside(p) {
  if (!on()) return null;
  const s = dungeonHere(S.seed, Math.floor(p.x), Math.floor(p.y), Math.floor(p.z), gen());
  if (!s) return null;
  const r = roomAt(s, Math.floor(p.x), Math.floor(p.y), Math.floor(p.z));
  return { s, room: r, i: r ? s.rooms.indexOf(r) : -1 };
}
export const beaten = (s) => !!DG().b[s.key];
export const solved = (s) => !s.puzzle || !!DG().p[s.key];
// Is a dungeon's chest at (x, y, z) sealed? Its vault until the puzzle's done, the boss's hoard until it falls
export function sealedChest(kind, s) {
  if (kind === 'dgn_vault') return !solved(s);
  if (kind === 'dgn_boss') return settings().bosses && !beaten(s);
  return false;
}
export const players = () => [S.player, ...(S.others || [])].filter((p) => p && !p.dead);
