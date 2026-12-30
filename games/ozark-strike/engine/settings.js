// What the player may choose (kept in k.store, the same everywhere), and the graphics levels (k.quality; the player's
// choice of them is the kit's Graphics page, kept for phones and computers apart).

// Best first. scale: sharpness of the 3D (1: every pixel the screen has, to twice a normal one's). tex: the biggest land photo,
// hi: its sharpest set too. msaa: smooth edges. lod, trees, houses: how far things are drawn. Fixed when the game opens
// (at the first level): hi, tex, clouds, particles, rain, drops.
export const LEVELS = [
  { name: 'Ultra', scale: 1, rain: 2800, drops: 4200, wet: 1, tex: 2048, trees: 2600, spacing: 12.4, clouds: 58, msaa: 4, bloom: 1, houses: 9000, lod: 1.15, aniso: 16, particles: 14000, hi: 1, det: 1, shadow: 1, shadowSize: 4096, skin: 4096 },
  { name: 'High', scale: 1, rain: 2800, drops: 4200, wet: 1, tex: 2048, trees: 2200, spacing: 12.4, clouds: 58, msaa: 4, bloom: 1, houses: 8000, lod: 1, aniso: 8, particles: 14000, hi: 1, det: 1, shadow: 1, shadowSize: 2048, skin: 4096 },
  { name: 'High (75%)', scale: 0.75, rain: 2800, drops: 4200, wet: 1, tex: 2048, trees: 2200, spacing: 12.4, clouds: 58, msaa: 4, bloom: 1, houses: 8000, lod: 1, aniso: 8, particles: 14000, hi: 1, det: 1, shadow: 1, shadowSize: 2048, skin: 4096 },
  { name: 'Medium', scale: 0.75, rain: 1800, drops: 2800, wet: 0.75, tex: 2048, trees: 1700, spacing: 14.2, clouds: 38, msaa: 2, bloom: 1, houses: 6600, lod: 0.85, aniso: 4, particles: 9000, hi: 1, det: 1, shadow: 1, shadowSize: 2048, skin: 2048 },
  { name: 'Low', scale: 0.6, rain: 1000, drops: 1500, wet: 0.6, tex: 1024, trees: 900, spacing: 16.5, clouds: 20, msaa: 0, bloom: 0, houses: 4600, lod: 0.6, aniso: 2, particles: 5000, hi: 0, det: 0, shadow: 0, shadowSize: 1024, skin: 2048 },
  { name: 'Lowest', scale: 0.4, rain: 1000, drops: 1500, wet: 0.6, tex: 1024, trees: 900, spacing: 16.5, clouds: 20, msaa: 0, bloom: 0, houses: 4600, lod: 0.6, aniso: 2, particles: 5000, hi: 0, det: 0, shadow: 0, shadowSize: 1024, skin: 2048 },
];
export const PRESET = { ultra: 0, high: 1, medium: 3, low: 4 };
export const START = { computer: 0, phone: 3 };
export const FIXED = ['hi', 'tex', 'clouds', 'particles', 'rain', 'drops', 'spacing'];

const DEFAULTS = {
  invert: true, time: 'day', rain: 'off', balloons: 300, low: 110, rainbow: 75, rainspeed: 125, traffic: 110,
  cinematic: true, sams: false, nolimits: false, labels: true,
};
// [key, label, kind, options, or lowest, highest and step]
export const CHOICES = [
  ['time', 'Time of day', 'choice', [['day', 'Day'], ['golden', 'Golden hour'], ['dusk', 'Dusk'], ['night', 'Night']]],
  ['rain', 'Rain', 'choice', [['off', 'Off'], ['light', 'Light'], ['heavy', 'Heavy']]],
  ['invert', 'Pull back to climb', 'toggle'],
  ['sams', 'Launchers shoot back', 'toggle'],
  ['nolimits', 'No overheating or reloads', 'toggle'],
  ['labels', 'Place names', 'toggle'],
  ['cinematic', 'Sun rays and haze', 'toggle'],
];
export const AMOUNTS = [
  ['balloons', 'Balloons', 'range', [40, 500, 20]],
  ['low', 'Low balloons', 'range', [0, 220, 10]],
  ['rainbow', 'Rainbow balloons', 'range', [0, 150, 10]],
  ['rainspeed', 'Rainbow balloon speed', 'range', [0, 1500, 25]],
  ['traffic', 'Enemy vehicles', 'range', [0, 160, 10]],
];

// What the first version of the game kept is read as it is: each under its own name, written as text.
export function keep(k) {
  const get = (name, fallback) => { try { return JSON.parse(k.store.get(`ozarknwa-${name}`, 'null')) ?? fallback; } catch { return fallback; } };
  return { get, set: (name, value) => k.store.set(`ozarknwa-${name}`, JSON.stringify(value)) };
}
export function readSettings(kept) {
  const old = kept.get('settings', {});
  return { ...DEFAULTS, ...(old && typeof old === 'object' ? old : {}) };
}
