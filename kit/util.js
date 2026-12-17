// k.util: small helpers most games need.

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const randInt = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1)); // inclusive
export const pick = (list) => list[Math.floor(Math.random() * list.length)];
export const chance = (p) => Math.random() < p;
export const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);

// Rectangles are {x, y, w, h}; circles are {x, y, r}.
export const rectsOverlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
export function circleRect(c, r) {
  const nx = clamp(c.x, r.x, r.x + r.w), ny = clamp(c.y, r.y, r.y + r.h);
  return (c.x - nx) ** 2 + (c.y - ny) ** 2 < c.r * c.r;
}

// Countdown timers that tick with the game: const t = timers(); t.set('shield', 5);
// t.update(dt) each step; t.active('shield'); t.left('shield'). Plain data, so it saves.
export function timers(state = {}) {
  return {
    state,
    set(name, secs) { state[name] = secs; },
    left: (name) => Math.max(0, state[name] || 0),
    active: (name) => (state[name] || 0) > 0,
    update(dt) { for (const n in state) state[n] = Math.max(0, state[n] - dt); },
  };
}
