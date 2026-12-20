// Performance numbers a game reports about itself, for the stats overlay and Settings → Copy report:
// how long each of its systems takes a frame (ms, smoothed), how much it may take (its budget), counts
// (creatures, chunks, worker queues…) and short notes (the device tier). `k.perf` in every game; a game
// that never calls it shows nothing extra. Pure (no DOM): Node bots get the same object.
//
//   k.perf.add(name, ms, budget?)   one frame's time of a system (budget: the ms it should stay under)
//   k.perf.time(name, fn, budget?)  run fn and add its time
//   k.perf.count(name, n)           a number to show (entities, chunks, a worker's queue)
//   k.perf.note(name, text)         a short text to show (the device tier, worker mode)
//   k.perf.lines(max)               the overlay's lines: the slowest systems, the counts, the notes
//   k.perf.report()                 everything as plain text (a game's Performance report)
//   k.perf.publish(store)           keep the report for Settings → Copy report (at most every 15 s)
//
// Stored: fold-arcade.<id>.perf (via the game's k.store key 'perf': { t, text }).

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function createPerf(id = 'game') {
  const sys = new Map();      // name -> { ms (smoothed), max (recent worst), budget, over (frames over budget), n }
  const counts = new Map(), notes = new Map();
  let published = -Infinity;
  const api = {
    add(name, ms, budget) {
      let s = sys.get(name);
      if (!s) sys.set(name, s = { ms, max: ms, budget: budget ?? null, over: 0, n: 0 });
      s.ms += (ms - s.ms) * 0.05;
      s.max = Math.max(ms, s.max * 0.995);
      s.n++;
      if (budget != null) s.budget = budget;
      if (s.budget != null && ms > s.budget) s.over++;
      return ms;
    },
    time(name, fn, budget) {
      const t0 = now();
      try { return fn(); } finally { api.add(name, now() - t0, budget); }
    },
    count(name, n) { counts.set(name, n); },
    note(name, text) { notes.set(name, text); },
    get(name) { return sys.get(name) || null; },
    systems() { return [...sys].map(([name, s]) => ({ name, ...s })).sort((a, b) => b.ms - a.ms); },
    counts() { return Object.fromEntries(counts); },
    notes() { return Object.fromEntries(notes); },
    total() { let t = 0; for (const s of sys.values()) t += s.ms; return t; },
    lines(max = 4) {
      const out = [];
      const top = api.systems().filter((s) => s.ms >= 0.05).slice(0, max);
      if (top.length) out.push(top.map((s) => `${s.name} ${s.ms.toFixed(1)}`).join(' · ') + ' ms');
      if (counts.size) out.push([...counts].map(([k, v]) => `${k} ${v}`).join(' · '));
      if (notes.size) out.push([...notes].map(([k, v]) => `${k} ${v}`).join(' · '));
      return out;
    },
    report() {
      const rows = api.systems().map((s) => `  ${s.name.padEnd(14)} ${s.ms.toFixed(2).padStart(6)} ms (worst ${s.max.toFixed(1)}${s.budget != null ? `, budget ${s.budget}, over ${s.over} of ${s.n} frames` : ''})`);
      return [
        `${id} performance`,
        `systems (smoothed ms a frame, total ${api.total().toFixed(2)}):`, ...rows,
        counts.size ? `counts: ${[...counts].map(([k, v]) => `${k} ${v}`).join(', ')}` : '',
        notes.size ? `notes: ${[...notes].map(([k, v]) => `${k} ${v}`).join(', ')}` : '',
      ].filter(Boolean).join('\n');
    },
    publish(store, force = false) {
      const t = now();
      if (!store || (!force && t - published < 15000)) return;
      published = t;
      try { store.set('perf', { t: Date.now(), text: api.report() }); } catch { /* a full store: the report can wait */ }
    },
    reset() { sys.clear(); counts.clear(); notes.clear(); },
  };
  return api;
}
