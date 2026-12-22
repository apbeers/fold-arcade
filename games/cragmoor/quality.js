// Cragmoor's graphics: the kit's Graphics choice (k.graphics: Auto, Low, Medium, High, Ultra, kept per device; in
// the pause menu and Options) is the only one, and what it draws is here. FULL is the best look; a ladder of levels
// on the kit's Auto quality controller (k.quality, kit/quality.js) takes from it, what costs least to the look going
// first: the Shaders looks at Light (looks.js), a little less sharpness, no shadows, less sharpness again, Shaders
// off, a nearer view (on a computer, less sharpness still, to 60%; phones never under 80%). Auto (the default)
// starts at the top and steps down only when frames are measured missing 60 a second (a computer: its display's
// rate), back up after steady headroom; a fixed level is kept as chosen. Pure (no imports): the bots read it.

// everything there is to draw. view: chunks around you; scale: the 3D view's sharpness
export const FULL = { looks: 'full', shaders: true, shadows: true, view: 6, scale: 1 };
const LOW = { looks: 'light', shadows: false, shaders: false, scale: 0.8 };
const STEPS = [
  { name: 'Ultra' },
  { name: 'High', looks: 'light' },
  { name: 'High (90%)', looks: 'light', scale: 0.9 },
  { name: 'Medium', looks: 'light', scale: 0.9, shadows: false },
  { name: 'Medium (80%)', looks: 'light', scale: 0.8, shadows: false },
  { name: 'Low (far view)', ...LOW },
  { name: 'Low', ...LOW, view: 4 },
  { name: 'Lowest', ...LOW, view: 3 },
];
const DESKTOP = [0.7, 0.6];
// where each fixed choice sits on the ladder
export const PRESET = { ultra: 0, high: 1, medium: 3, low: 6 };

export function ladder(desktop = false) {
  if (!desktop) return STEPS;
  return [...STEPS, ...DESKTOP.map((scale) => ({ ...STEPS[STEPS.length - 1], scale, name: `Lowest (${Math.round(scale * 100)}%)` }))];
}

// How far you see before the fog closes in, in blocks: the edge of what's drawn
export const viewDistance = (e) => (e.view - 0.15) * 16;

// The game's link to k.quality: its ladder (again when the screen turns into a computer's or back), its mode from
// the Graphics choice, its hold outside play; effective() is what to draw with at the level in use.
let eff = FULL, desktopNow = null;
export const force = {};       // (the tests: parts of the look set by hand)
export function syncQuality(k, S, onChange) {
  const q = k?.quality;
  if (!q) return;
  const desk = !!q.desktop;
  if (desktopNow !== desk) { desktopNow = desk; q.define(ladder(desk), { start: 0, onChange }); }
  q.setMode(PRESET[k.graphics?.mode] ?? 'auto');
  q.hold(S.phase !== 'play');
}
export const effective = (k) => (eff = { ...FULL, ...k?.quality?.current, ...force });
// what's drawn with, as last worked out (game.js applyOpts, whenever the choice or the level changes)
export const inEffect = () => eff;
