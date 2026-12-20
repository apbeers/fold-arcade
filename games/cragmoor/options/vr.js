// Cragmoor Options rows: a VR headset's comfort and quality (the kit's VR settings, k.xr: the same as Settings → VR),
// shown only on a headset's browser. One file of the Options registry (options/README.md).
import { kk } from '../state.js';

export const order = 350;

export function rows() {
  const x = kk?.xr;
  if (!x?.supported) return [];
  const row = (name, label) => ({ label, value: x.label(name).split(': ')[1], change: () => x.next(name) });
  return [row('quality', 'VR quality'), row('turn', 'VR turning')];
}
