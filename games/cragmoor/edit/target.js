// Changing a world: which world. The one being played (S: a change applies at once and goes to guests,
// edit/sync.js), or one on the phone that isn't open (the main menu's Edit World: its save is read, changed
// and written back, worlds.js changeSaved). The screen (edit/screen.js) and the chat (edit/chat.js) share it.
//
//   { live: true, W: S }  ·  { id, W: save }   W: what edit/change.js reads (recipe, edits, gen, day, ...)

import { S, T } from '../state.js';
import { upgradeSave } from '../formats.js';
import { vault, changeSaved, listWorld } from '../worlds.js';
import { applyChange, whyNotChange } from './change.js';

export const liveTarget = () => ({ live: true, W: S });
// A world on the phone (its save, brought up to this version in memory: nothing is written until a change).
export async function savedTarget(id) {
  if (S?.worldId === id && S.phase === 'play') return liveTarget();
  const raw = await vault.get(`save:${id}`);
  if (!raw) return null;
  return { id, W: upgradeSave(raw) };
}
// Why this world can't be changed from here, or null.
export const whyNot = (t) => (!t?.W ? 'That world isn’t on this phone any more' : whyNotChange(t.W, { guest: !!t.live && !!T?.guest }));
// Make the change. Resolves to the revision's number, or null.
export async function applyTo(t, p, how) {
  if (whyNot(t)) return null;
  if (t.live) {
    const n = applyChange(S, p, how, { live: true });
    listWorld();
    return n;
  }
  let n = null;
  const d = await changeSaved(t.id, (save) => { n = applyChange(save, p, how); });
  if (d) t.W = d;
  return n;
}
