// Cragmoor Options rows: how the world looks on this phone: shaders, texture pack, weather effects, shadows, view distance, distant land.
// One file of the Options registry (options/README.md): screens.js lists every file's rows by `order`.
import { VIEW_NAMES } from '../state.js';
import { FAR_NAMES } from '../farland.js';
import { PACKS, PACK_NAMES } from '../textures.js';

export const order = 200;

export function rows(S) {
  const o = S.opts;
  return [
    { label: 'Shaders', value: o.shaders ? 'On' : 'Off', change: () => { o.shaders = !o.shaders; } },
    { label: 'Textures', value: PACK_NAMES[o.textures] || 'Classic', change: (d) => { const i = Math.max(0, PACKS.indexOf(o.textures)), n = PACKS.length; o.textures = PACKS[(i + (d < 0 ? n - 1 : 1)) % n]; } },
    // the phone's: how much rain, snow, fog and sky the weather draws (the weather itself is the same)
    { label: 'Weather effects', value: { full: 'Full', light: 'Light', off: 'Off' }[o.weatherFx] || 'Full', change: (d) => { const f = ['full', 'light', 'off'], i = Math.max(0, f.indexOf(o.weatherFx)); o.weatherFx = f[(i + (d < 0 ? 2 : 1)) % 3]; } },
    { label: 'Shadows', value: o.shadows ? 'On' : 'Off', change: () => { o.shadows = !o.shadows; } },
    { label: 'View distance', value: VIEW_NAMES[o.view] || 'Normal', change: (d) => { const n = VIEW_NAMES.length; o.view = ((o.view || 0) + (d > 0 ? 1 : n - 1)) % n; } },
    // the land past the view distance, in big blocks (farland.js)
    { label: 'Distant land', value: FAR_NAMES[o.farLand ?? 2] || 'Far', change: (d) => { const n = FAR_NAMES.length; o.farLand = ((o.farLand ?? 2) + (d > 0 ? 1 : n - 1)) % n; } },
  ];
}
