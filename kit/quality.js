// Auto graphics quality (`k.quality`): one controller that measures the real time between drawn frames and steps a
// game's quality down a level when frames keep missing the target, and back up when there is steady headroom,
// with hysteresis so it never flickers between two levels. The target is 60 frames a second on phones, the
// display's own refresh rate on a computer (measured, at most 120), or what a game (or VR, with the headset's
// rate) sets with setTarget(hz). Auto never lowers anything before a frame has been missed: it starts at the
// game's start level and only moves on measurements. A level the player picks (setMode) is kept as it is;
// going back to Auto starts again from the start level.
// Pure (no DOM): Node bots and tests drive it with frame(ms, now) themselves. Browser tests (software WebGL, every
// frame late) set window.__FA_QUALITY_STILL__: Auto still measures but keeps its level.
//
//   k.quality.define(levels, { start, onChange })  a game's ladder, best first: [{ name, ...anything }]
//                                (start: the level Auto begins at, default 0; onChange(level, info) on a change)
//   k.quality.setMode(m)         'auto' (default), or a fixed level (its index or name): always kept
//   k.quality.setTarget(hz)      the frame rate to hold (VR: the headset's), or null for the default
//   k.quality.hold(on)           true while frames say nothing (title screens, photo mode, loading): not measured
//   k.quality.level / .current   the level in use (index / its object); .mode, .target, .auto
//   k.quality.frame(ms, now)     one drawn frame's interval (the kit calls it each frame of play)
//   k.quality.work(ms)           optional: the CPU time of that frame (headroom is judged by it when vsync hides it)
//   k.quality.info()             { mode, level, name, target, fps, misses, changes } for reports and the overlay
//   k.quality.reset()            back to the start level, measurements cleared

const WINDOW_S = 1.5;           // a window of frames is judged at a time
const DOWN_WINDOWS = 2;         // this many bad windows in a row step a level down
const MIN_GAP = 3000;           // ms between two changes, at least
const UP_WAIT = 8000;           // steady headroom this long steps a level up …
const UP_WAIT_MAX = 120000;     // … doubling (to this) each time the step up had to be taken back

export function createQuality({ desktop = false } = {}) {
  let levels = [{ name: 'Default' }], startAt = 0, onChange = null;
  let mode = 'auto', level = 0, target = null, refresh = null, held = false;
  // the window being measured, the run of bad windows, the headroom so far, and the last changes
  let n = 0, sum = 0, miss = 0, workSum = 0, workN = 0, bad = 0, goodMs = 0, changed = -Infinity, upWait = UP_WAIT, lastUp = -Infinity;
  let fps = 0, misses = 0, changes = 0;
  const ints = [];               // the first frames' intervals, for the display's refresh rate
  const clampLevel = (i) => Math.max(0, Math.min(levels.length - 1, i | 0));
  const tgt = () => target || (desktop && refresh ? Math.min(120, refresh) : 60);
  const clearWindow = () => { n = sum = miss = workSum = workN = 0; };
  const set = (i, now, why) => {
    i = clampLevel(i);
    if (i === level) return;
    level = i; changes++; changed = now ?? changed;
    onChange?.(levels[level], api.info(why));
  };
  // the display's refresh rate, from the shortest steady intervals of the first frames
  const noteRefresh = (ms) => {
    if (refresh || ms <= 0 || ms > 100) return;
    ints.push(ms);
    if (ints.length < 90) return;
    const s = ints.sort((a, b) => a - b), q = s[Math.floor(s.length * 0.2)], hz = 1000 / q;
    refresh = [30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 240].reduce((b, r) => (Math.abs(r - hz) < Math.abs(b - hz) ? r : b), 60);
  };
  const api = {
    define(list, opts = {}) {
      levels = list?.length ? list : [{ name: 'Default' }];
      startAt = clampLevel(opts.start ?? 0); onChange = opts.onChange || null;
      level = mode === 'auto' ? startAt : clampLevel(typeof mode === 'number' ? mode : levels.findIndex((l) => l.name === mode));
      clearWindow(); bad = 0; goodMs = 0; upWait = UP_WAIT;
      return api;
    },
    setMode(m) {
      if (m == null || m === 'auto') { if (mode !== 'auto') { mode = 'auto'; clearWindow(); bad = goodMs = 0; upWait = UP_WAIT; set(startAt, null, 'auto'); } return api; }
      const i = typeof m === 'number' ? m : levels.findIndex((l) => l.name === m);
      if (i < 0) return api;
      mode = clampLevel(i); set(mode, null, 'chosen');
      return api;
    },
    setTarget(hz) {
      const t = hz > 0 ? Math.min(240, Math.max(20, +hz)) : null;
      if (t !== target) { target = t; clearWindow(); bad = goodMs = 0; }
      return api;
    },
    hold(on) { if (!!on !== held) { held = !!on; clearWindow(); } return api; },
    work(ms) { if (ms >= 0 && ms < 1000) { workSum += ms; workN++; } },
    frame(ms, now = (typeof performance !== 'undefined' ? performance.now() : Date.now())) {
      if (!(ms > 0) || ms > 1000) return;           // back from a pause, or the tab hidden
      noteRefresh(ms);
      if (held) return;
      const budget = 1000 / tgt();
      n++; sum += ms; if (ms > budget * 1.5) miss++;
      if (sum < WINDOW_S * 1000) return;
      fps = n * 1000 / sum; misses = miss / n;
      const winMs = sum, work = workN ? workSum / workN : null;
      clearWindow();
      if (mode !== 'auto') return;
      // a bad window: under 90% of the target, or one frame in five late
      if (fps < tgt() * 0.9 || misses > 0.2) { bad++; goodMs = 0; }
      else {
        bad = 0;
        // headroom: on time all window, and (where the frame's own work is known) using under 60% of it
        if (fps >= tgt() * 0.97 && misses < 0.03 && (work == null || work < budget * 0.6)) goodMs += winMs; else goodMs = 0;
      }
      if (now - changed < MIN_GAP || globalThis.__FA_QUALITY_STILL__) return;
      if (bad >= DOWN_WINDOWS && level < levels.length - 1) {
        // a step up taken back soon after: wait twice as long before trying again
        if (now - lastUp < 20000) upWait = Math.min(UP_WAIT_MAX, upWait * 2);
        bad = 0; goodMs = 0; set(level + 1, now, 'slow');
      } else if (goodMs >= upWait && level > 0) {
        goodMs = 0; lastUp = now; set(level - 1, now, 'headroom');
      }
    },
    info(why) {
      return { mode, level, name: levels[level]?.name, target: tgt(), refresh, fps: +fps.toFixed(1), misses: +misses.toFixed(2), changes, held, why: why || null };
    },
    reset() { level = mode === 'auto' ? startAt : mode; clearWindow(); bad = goodMs = 0; changed = -Infinity; upWait = UP_WAIT; lastUp = -Infinity; return api; },
    get level() { return level; },
    get current() { return levels[level]; },
    get levels() { return levels; },
    get mode() { return mode; },
    get auto() { return mode === 'auto'; },
    get target() { return tgt(); },
    get desktop() { return desktop; },
    set desktop(v) { desktop = !!v; },
  };
  return api;
}
