// What each guest needs to hear, playing together (together.js): the host sends every guest the creatures
// near them and the block changes in the ground they have loaded, not the whole world's. A guest says how
// far it loads (`r`, chunks, in its position message); one that doesn't (an older phone) gets everything, as
// before. A change in ground a guest hasn't loaded goes as just its chunk's key ("stale"): the guest fetches
// that chunk fresh when it needs it (and keeps its own copy current), as it did when it heard the change.
// Bosses, and creatures someone rides, always go to everyone.

import { CHUNK } from '../defs.js';

export const MARGIN = 4;      // chunks past a guest's view kept current (it walks on while the host's word travels)

// [x, y, z, id, meta, ...] -> { sets (the changes in ground it may have loaded), stale: [chunk key, ...] }
export function setsFor(list, g) {
  if (!g || !Number.isFinite(g.r)) return { sets: list, stale: [] };
  const gcx = Math.floor(g.x / CHUNK), gcz = Math.floor(g.z / CHUNK), reach = g.r + MARGIN;
  const sets = [], stale = new Set();
  for (let i = 0; i < list.length; i += 5) {
    const cx = Math.floor(list[i] / CHUNK), cz = Math.floor(list[i + 2] / CHUNK);
    if (Math.max(Math.abs(cx - gcx), Math.abs(cz - gcz)) <= reach) for (let j = 0; j < 5; j++) sets.push(list[i + j]);
    else stale.add(`${cx},${cz}`);
  }
  return { sets, stale: [...stale] };
}

// the creatures a guest hears about: near them (within their view and a margin), or always shown
export function mobsFor(mobs, rows, g, always) {
  if (!g || !Number.isFinite(g.r)) return rows;
  const far = (g.r + 2) * CHUNK, out = [];
  for (let i = 0; i < mobs.length; i++) {
    const m = mobs[i];
    if (always(m) || (Math.abs(m.x - g.x) <= far && Math.abs(m.z - g.z) <= far)) out.push(rows[i]);
  }
  return out;
}
