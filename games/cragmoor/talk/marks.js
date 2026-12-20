// Villagers' talk: places a villager marked on your map ("Here, I'll mark it for you"). The player's own
// (S.marks, saved with the player); the big map draws them (mapview.js) until you find the place, and the
// journal's Now page lists them. At most 12: the oldest goes first.
// A leaf (state.js and saved.js only), so the map can import it.

import { S } from '../state.js';
import { saved } from '../saved.js';

const MAX = 12;
const fin = Number.isFinite;
export function cleanMarks(v) {
  return (Array.isArray(v) ? v : []).filter((m) => m && typeof m.n === 'string' && fin(m.x) && fin(m.z)).slice(-MAX)
    .map((m) => ({ n: m.n.slice(0, 40), k: typeof m.k === 'string' ? m.k.slice(0, 20) : '', x: Math.round(m.x), z: Math.round(m.z), by: typeof m.by === 'string' ? m.by.slice(0, 30) : '', d: fin(m.d) ? m.d : 0 }));
}
saved('marks', { fresh: () => [], clean: cleanMarks, scope: 'player' });

export function addMark(p, by) {
  if (!p || !fin(p.x) || !fin(p.z)) return false;
  const list = (S.marks ||= []);
  if (list.some((m) => Math.abs(m.x - p.x) < 4 && Math.abs(m.z - p.z) < 4)) return false;
  list.push({ n: String(p.n || 'A place').slice(0, 40), k: String(p.k || '').slice(0, 20), x: Math.round(p.x), z: Math.round(p.z), by: String(by || '').slice(0, 30), d: (S.day || 0) + (S.time || 0) });
  while (list.length > MAX) list.shift();
  return true;
}
// The marks still worth showing: not yet found (S.found), with how far and which way from you
export function markList() {
  const P = S?.player;
  if (!P) return [];
  const found = Object.values(S.found || {});
  S.marks = (S.marks || []).filter((m) => !found.some((f) => Math.abs(f.x - m.x) < 6 && Math.abs(f.z - m.z) < 6));
  return S.marks.map((m) => ({ ...m, dist: Math.hypot(m.x - P.x, m.z - P.z), a: Math.atan2(m.x - P.x, -(m.z - P.z)) }));
}
