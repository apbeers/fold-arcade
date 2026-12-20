// Cragmoor Options rows: looking and moving: look speed, invert look, auto jump, facing what you hit; on a computer the 3D view's resolution, elsewhere Debug info.
// One file of the Options registry (options/README.md): screens.js lists every file's rows by `order`.
import { kk } from '../state.js';

export const order = 300;

export function rows(S) {
  const o = S.opts;
  return [
    { label: 'Look speed', value: String(o.sens), change: (d) => { o.sens = ((o.sens - 1 + (d < 0 ? 9 : 1)) % 10) + 1; } },
    { label: 'Invert look', value: o.invert ? 'Yes' : 'No', change: () => { o.invert = !o.invert; } },
    { label: 'Auto jump', value: o.autoJump ? 'On' : 'Off', change: () => { o.autoJump = !o.autoJump; } },
    { label: 'Face what you hit', value: o.track ? 'On' : 'Off', change: () => { o.track = !o.track; } },
    // a computer: the 3D view's sharpness (the kit's renderScale; lower is faster on a big screen) in place of
    // Debug info, which F3 turns on and off there (the list is full)
    kk?.desktop ? { label: 'Resolution', value: `${Math.round((o.render || 1) * 100)}%`, change: (d) => { const f = [1, 0.75, 0.5], i = Math.max(0, f.indexOf(o.render || 1)); o.render = f[(i + (d < 0 ? 2 : 1)) % 3]; } }
      : { label: 'Debug info', value: o.debug ? 'On' : 'Off', change: () => { o.debug = !o.debug; } },
  ];
}
