// Cragmoor's graphics quality (the kit's Graphics choice, k.graphics: Auto, Low, Medium, High, Ultra, kept per
// device; in the pause menu and Options), on the kit's Auto quality controller (k.quality, kit/quality.js). A ladder of levels, best first, each a set of caps on the player's own
// options, what costs least to the look going first: the Shaders looks at Light (looks.js), a little less
// sharpness, nearer distant land, no shadows, less sharpness again, Shaders off, a nearer view, no distant land
// (on a computer, less sharpness still, to 60%; phones never under 80%). The caps only ever lower what the
// player chose, never raise it. Auto (the default) starts at the top and steps down only when frames are
// measured missing 60 a second (a computer: its display's rate), back up after steady headroom; a fixed level
// is kept as chosen. Pure (no imports): the bots read it.

export const GRAPHICS = ['auto', 'low', 'medium', 'high', 'ultra'];
export const GRAPHICS_NAMES = { auto: 'Auto', low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra' };

// the ladder: caps on the options (looks: 'light'; scale: the 3D view's sharpness; farLand, view: at most;
// shadows, shaders: false turns them off)
const STEPS = [
  { name: 'Ultra' },
  { name: 'High', looks: 'light' },
  { name: 'High (90%)', looks: 'light', scale: 0.9 },
  { name: 'Medium (near land)', looks: 'light', scale: 0.9, farLand: 1 },
  { name: 'Medium', looks: 'light', scale: 0.9, farLand: 1, shadows: false },
  { name: 'Medium (80%)', looks: 'light', scale: 0.8, farLand: 1, shadows: false },
  { name: 'Low (no shaders)', looks: 'light', scale: 0.8, farLand: 1, shadows: false, shaders: false },
  { name: 'Low', scale: 0.8, farLand: 1, shadows: false, shaders: false, view: 1 },
  { name: 'Lowest', scale: 0.8, farLand: 0, shadows: false, shaders: false, view: 0 },
];
const DESKTOP = [{ scale: 0.7 }, { scale: 0.6 }];
// where each fixed choice sits on the ladder
export const PRESET = { ultra: 0, high: 1, medium: 4, low: 7 };

export function ladder(desktop = false) {
  if (!desktop) return STEPS;
  const last = STEPS[STEPS.length - 1];
  return [...STEPS, ...DESKTOP.map((d) => ({ ...last, ...d, name: `Lowest (${Math.round(d.scale * 100)}%)` }))];
}

// the options in effect at a level: the player's, capped
export function capOpts(o, step = {}) {
  const e = { ...o };
  if (step.looks === 'light' && o.shaders) e.looks = 'light';
  if (step.shadows === false) e.shadows = false;
  if (step.shaders === false) e.shaders = false;
  if (step.farLand != null) e.farLand = Math.min(o.farLand ?? 2, step.farLand);
  if (step.view != null) e.view = Math.min(o.view ?? 1, step.view);
  return e;
}
export const scaleFor = (step = {}) => step.scale ?? 1;

// The game's link to k.quality: its ladder (again when the screen turns into a computer's or back), its mode from
// Options → Graphics, its hold outside play; effective() is the options to draw with (S.opts capped).
let eff = null, desktopNow = null;
export function syncQuality(k, S, onChange) {
  const q = k?.quality;
  if (!q) return;
  const desk = !!q.desktop;
  if (desktopNow !== desk) { desktopNow = desk; q.define(ladder(desk), { start: 0, onChange }); }
  const g = graphicsMode(k, S.opts);
  q.setMode(g === 'auto' ? 'auto' : PRESET[g] ?? 'auto');
  q.hold(S.phase !== 'play');
}
export function effective(k, o) {
  const step = k?.quality?.current || {};
  eff = capOpts(o, step);
  eff.scale = scaleFor(step);
  return eff;
}
// the options in effect as last worked out (game.js applyOpts, whenever the options or the level change)
export const inEffect = (o) => eff || o;
// the graphics choice: the kit's (per device), or the old option where there's no kit choice (bots set either)
export const graphicsMode = (k, o) => (k?.graphics?.on && (k.graphics.stored || !o.graphics || o.graphics === 'auto') ? k.graphics.mode : o.graphics || 'auto');
// a computer's Resolution: the kit's choice ('auto' or a share of the screen's sharpness)
export const resolution = (k, o) => (k?.graphics?.on && (k.graphics.stored || o.render == null || o.render === 'auto') ? k.graphics.resolution : o.render ?? 'auto');
// the level in use, for a label: "Auto (High)"
export function graphicsLabel(k, o) {
  const g = graphicsMode(k, o), q = k?.quality;
  return g === 'auto' ? `Auto${q?.levels?.length > 1 ? ` (${q.current.name})` : ''}` : GRAPHICS_NAMES[g] || 'Auto';
}
