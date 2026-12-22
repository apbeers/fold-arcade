// Smooth makes other players' positions look steady between updates (k.net.Smooth, k.online.Smooth):
//   const sm = new Smooth({ delay: 120, angles: ['yaw'] });
//   sm.push(id, { x, y, z, yaw });    // when an update comes in
//   sm.sample(id)                     // the values a moment ago, blended; null if none

export class Smooth {
  constructor({ delay = 120, angles = [] } = {}) { this.delay = delay; this.angles = new Set(angles); this.tracks = new Map(); }
  push(id, state, now = performance.now()) {
    let t = this.tracks.get(id);
    if (!t) this.tracks.set(id, (t = []));
    t.push([now, state]);
    while (t.length > 2 && t[1][0] < now - this.delay - 500) t.shift();
  }
  sample(id, now = performance.now()) {
    const t = this.tracks.get(id);
    if (!t || !t.length) return null;
    const at = now - this.delay;
    let i = t.length - 1;
    while (i > 0 && t[i - 1][0] > at) i--;
    if (i === 0 || t[i][0] <= at) return { ...t[Math.max(0, i === 0 ? 0 : t.length - 1)][1] };
    const [t0, a] = t[i - 1], [t1, b] = t[i];
    const f = Math.max(0, Math.min(1, (at - t0) / (t1 - t0 || 1)));
    const out = { ...b };
    for (const key in a) {
      if (typeof a[key] !== 'number' || typeof b[key] !== 'number') continue;
      let d = b[key] - a[key];
      if (this.angles.has(key)) d = Math.atan2(Math.sin(d), Math.cos(d));
      out[key] = a[key] + d * f;
    }
    return out;
  }
  remove(id) { this.tracks.delete(id); }
  clear() { this.tracks.clear(); }
}
