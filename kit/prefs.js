// A player's choices that depend on what they play on: graphics, keys, the stats overlay, where the fold is. They
// sync like everything else (vault.js, the store 'settings'), one set for the player's phones and one for their
// computers: a game that runs well on a computer may need less on a phone, but a new phone starts as the old one was.
//
//   const prefs = makePrefs(id)          a game's id, or PLATFORM; games get theirs as k.prefs
//   prefs.get(key, fallback) · prefs.set(key, value) · prefs.remove(key)
//
// Kept as '<id>/settings/<key>.phone' or '<key>.computer'. A choice that is the same everywhere (sound, favorites) is
// `settings` (storage.js) or k.store. What may stay on one device only is listed,
// with why, in tools/tests/checks/storage-only.mjs.

import { vault as V } from './vault.js';
import { screenMode } from './layout.js';

export const deviceKind = () => { try { return screenMode() === 'desktop' ? 'computer' : 'phone'; } catch { return 'phone'; } };     // (no screen: Node)

export function makePrefs(id, v = V, kind = deviceKind) {
  const at = (key) => `${key}.${kind()}`;
  return {
    get: (key, fallback = null) => v.get(id, 'settings', at(key), fallback),
    set: (key, value) => v.set(id, 'settings', at(key), value),
    remove: (key) => v.del(id, 'settings', at(key)),
  };
}
