// "Continue" on the arcade's home screen: what a game says it can go on with. The game says it in one hook, the kit
// keeps the answer, and the home screen reads only that: neither knows anything of the other.
//
//   In a game (optional; without it the game has no Continue):
//     continue(k) { return { title: 'Level 3', line: '1,200 points' }; }
//   Asked each time the game is saved. title and line are short plain text (no title: the game's own name).
//   null: nothing to go on with. undefined: no news, what was said last stands (a game on its own title screen).
//   The kit adds what to go back to: the world being played (k.worlds.playing), or else the game in progress (save()).
//   Tapped, the game opens with k.launch.continue: that world's id, or true. A saved game is loaded as always;
//   a game with worlds opens the one named.
//
// Kept as '<id>/stats/continue' { title, line, world | slot }, synced: the last device played on says it.
//
//   createContinue({ id, game, k }).saved(inProgress)   the kit: after a save (inProgress: there is a game to resume)
//   continueOf(id)                what a game last said, if its game in progress is still there, or null
//   await continueList(ids)       [{ id, title, line, world, picture }] in that order, without worlds deleted or left
//   continueUrl(id)

import { vault as V } from './vault.js';
import { hasSave, makeWorlds } from './storage.js';

const KEY = 'continue', MAX = 48;
const words = (t) => (t == null ? '' : String(t).replace(/\s+/g, ' ').trim().slice(0, MAX));

export function createContinue({ id, game, k, v = V }) {
  const put = (value) => { if (JSON.stringify(v.get(id, 'stats', KEY, null)) !== JSON.stringify(value)) v.set(id, 'stats', KEY, value); };
  return {
    saved(inProgress) {
      const kept = k.together?.kept;             // (a game with friends that is kept: its name says it, whatever the game)
      if (!kept && typeof game.continue !== 'function') return;
      let said;
      try { said = kept ? { title: kept.name, line: kept.line } : game.continue(k); } catch (e) { console.warn(`${id}: continue failed`, e); return; }
      if (said === undefined) return;
      const world = k.worlds?.current?.id;
      if (said === null) { if (v.get(id, 'stats', KEY, null)) put({ none: true }); return; }
      put({ title: words(said.title), line: words(said.line), ...(world ? { world } : inProgress ? { slot: true } : {}) });
    },
  };
}

export function continueOf(id, v = V) {
  const c = v.get(id, 'stats', KEY, null);
  if (!c || typeof c !== 'object' || c.none || (c.slot && !hasSave(id, v))) return null;
  return { id, title: words(c.title), line: words(c.line), world: typeof c.world === 'string' ? c.world : null };
}
export async function continueList(ids, v = V) {
  const out = [];
  for (const c of ids.map((id) => continueOf(id, v)).filter(Boolean)) {
    const worlds = c.world && makeWorlds(c.id, v);
    if (worlds && (await worlds.gone()).includes(c.world)) continue;
    out.push({ ...c, picture: worlds ? await worlds.picture(c.world) : null });
  }
  return out;
}
export const continueUrl = (id) => `play.html?g=${encodeURIComponent(id)}&continue=1`;
