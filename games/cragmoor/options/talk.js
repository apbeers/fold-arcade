// Cragmoor Options rows: villagers' talk (talk/): their speech bubbles as you pass, and their voices (the
// phone's own speech, off by default; a world's recipe may turn voices on: talk.voices). The phone's setting.
// One file of the Options registry (options/README.md): screens.js lists every file's rows by `order`.
import { settings } from '../talk/store.js';

export const order = 450;
const VALUES = ['bubbles', 'voices', 'quiet'];
const NAMES = { bubbles: 'Bubbles', voices: 'Bubbles + voices', quiet: 'Quiet' };
// unset: bubbles, and voices only if the world's recipe says so
export const villagersOpt = (S) => S?.opts?.villagers || (settings().voices ? 'voices' : 'bubbles');

// The list is full in Creative (its Time, Day cycle and Weather rows), so the row shows outside it.
export function rows(S) {
  if (S?.creative) return [];
  return [{ label: 'Villagers', value: NAMES[villagersOpt(S)], change: (d = 1) => { const i = VALUES.indexOf(villagersOpt(S)); S.opts.villagers = VALUES[(i + (d < 0 ? VALUES.length - 1 : 1)) % VALUES.length]; } }];
}
