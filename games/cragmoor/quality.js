// Graphics quality (Options → Graphics: Auto, Low, Medium, High, Ultra), on the kit's Auto quality controller
// (k.quality, kit/quality.js). Cragmoor's ladder of levels, best first, each a set of caps on the player's own
// options, the change that costs least to the look first: the looks at Light, a little less sharpness, nearer
// distant land, no shadows, less sharpness again, Shaders off, a nearer view (and on a computer, less sharpness
// still, to 60%; phones never under 80%). The caps only ever lower what the player chose, never raise it. Auto
// (the default) starts at the top and steps down only when frames are measured missing 60 a second (a
// computer: its display's rate; VR: the headset's), back up after steady headroom; a fixed level is kept.
// This replaces the old dynamic resolution: the 3D view's sharpness is one rung of this ladder.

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
  return [...STEPS, ...DESKTOP.map((d, i) => ({ ...last, ...d, name: `Lowest (${Math.round(d.scale * 100)}%)` }))];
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
// the 3D view's sharpness: a computer's fixed Resolution (a number) is kept, otherwise the level's
export const scaleFor = (o, step = {}, desktop = false) => (desktop && typeof o.render === 'number' ? Math.min(1, o.render) : step.scale ?? 1);

// The game's link to k.quality: its ladder (again when the screen turns into a computer's or back), its mode from
// Options → Graphics, its hold outside play; `effective()` is the options to draw with (S.opts capped).
let eff = null, desktopNow = null;
export function syncQuality(k, S, onChange) {
  const q = k?.quality;
  if (!q) return;
  if (desktopNow !== !!k.desktop) {
    desktopNow = !!k.desktop;
    q.define(ladder(desktopNow), { start: 0, onChange });
  }
  const g = S.opts.graphics || 'auto';
  q.setMode(g === 'auto' ? 'auto' : PRESET[g] ?? 'auto');
  q.hold(S.phase !== 'play' || !!S.photo);
}
export function effective(k, o) {
  const step = k?.quality?.current || {};
  eff = capOpts(o, step);
  eff.scale = scaleFor(o, step, !!k?.desktop);
  return eff;
}
// the options in effect as last worked out (game.js applyOpts, whenever the options or the level change)
export const inEffect = (o) => eff || o;
// a line for the Performance report and the Options row: the level in use and why
export function qualityLine(k) {
  const q = k?.quality;
  if (!q) return '';
  const i = q.info();
  return `graphics ${i.mode === 'auto' ? 'Auto' : 'fixed'}: ${i.name} (level ${i.level + 1} of ${q.levels.length}), target ${i.target} fps, ${i.fps || '?'} fps measured, ${i.changes} changes`;
}
