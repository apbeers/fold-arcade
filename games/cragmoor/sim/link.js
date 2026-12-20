// The main thread's end of the simulation worker (sim/worker.js): world.js keeps it told which chunks are
// loaded and sends it jobs (sim/jobs.js: leaves withering, walking routes, packing chunks for the database);
// each answer comes back to a callback that applies it through the world's own paths. Three ways to run:
//
//   shared   a cross-origin isolated page (sw.js's headers): the loaded chunks' blocks and meta live in
//            shared memory, so the worker reads the world as it is, with nothing copied
//   copy     no isolation (the very first visit, an old browser): the worker keeps copies of the loaded
//            chunks, kept current by every change (sent in one batch a frame, in order)
//   inline   no workers (Node: the bots and the online server; or the worker failed): the same jobs run
//            at once on the main thread with the world as the reader, so results are the same and
//            deterministic
//
// Its load reaches k.perf (the stats overlay, the Performance report): jobs done, how long answers take
// (smoothed and the recent worst), and the worker's own busy time a second.

import { JOBS } from './jobs.js';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
export const canShare = () => typeof SharedArrayBuffer === 'function' && typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated === true;

class Stats {
  constructor(mode) { Object.assign(this, { mode, jobs: 0, wait: 0, waitMax: 0, busy: 0, busyT: 0, perSec: 0, kinds: {} }); }
  note(kind, waited, ms) {
    this.jobs++;
    this.kinds[kind] = (this.kinds[kind] || 0) + 1;
    this.wait += (waited - this.wait) * 0.1;
    this.waitMax = Math.max(waited, this.waitMax * 0.99);
    this.busy += ms;
  }
}

class InlineSim {
  constructor(world) { this.world = world; this.mode = 'inline'; this.stats = new Stats('inline'); this.copies = false; this.shared = false; }
  adopt(blocks, meta) { return { blocks, meta }; }
  loaded() {}
  unloaded() {}
  set() {}
  get pending() { return 0; }
  run(kind, args, cb) {
    if (!JOBS[kind]) { cb(null); return; }            // (pack: the world packs its own)
    const t0 = now(), r = JOBS[kind](this.world, args);
    this.stats.note(kind, 0, now() - t0);
    cb(r);
  }
  frame(perf, dt) { report(this, perf, dt); }
  stop() {}
}

class WorkerSim {
  constructor(world) {
    this.world = world;
    this.shared = canShare();
    this.mode = this.shared ? 'shared' : 'copy';
    this.copies = !this.shared;
    this.stats = new Stats(this.mode);
    this.next = 1; this.wait = new Map(); this.deltas = [];
    this.w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    this.w.onmessage = (e) => this.answer(e.data);
    this.w.onerror = (e) => this.fail(e?.message || e);
  }
  // a chunk's arrays as the world keeps them: in shared memory when the page is isolated
  adopt(blocks, meta) {
    if (!this.shared || this.broken) return { blocks, meta };
    const n = blocks.length, sb = new SharedArrayBuffer(n * 3);
    const b = new Uint16Array(sb, 0, n), m = new Uint8Array(sb, n * 2, n);
    b.set(blocks); m.set(meta);
    return { blocks: b, meta: m };
  }
  loaded(c) {
    if (this.broken) return;
    this.flush();
    if (this.shared) this.w.postMessage({ op: 'chunk', key: c.key, blocks: c.blocks, meta: c.meta });
    else { const b = c.blocks.slice(), m = c.meta.slice(); this.w.postMessage({ op: 'chunk', key: c.key, blocks: b, meta: m }, [b.buffer, m.buffer]); }
  }
  unloaded(c) { if (this.broken) return; this.flush(); this.w.postMessage({ op: 'drop', key: c.key }); }
  set(x, y, z, id, meta) { this.deltas.push(x, y, z, id, meta); }
  flush() { if (this.deltas.length && !this.broken) { this.w.postMessage({ op: 'd', list: this.deltas }); this.deltas = []; } }
  get pending() { return this.wait.size; }
  run(kind, args, cb) {
    if (this.broken) { inlineRun(this, kind, args, cb); return; }
    this.flush();
    const job = this.next++;
    this.wait.set(job, { kind, args, cb, t0: now() });
    this.w.postMessage({ op: 'job', job, kind, args });
  }
  answer(d) {
    const w = this.wait.get(d.job);
    if (!w) return;
    this.wait.delete(d.job);
    this.stats.note(w.kind, now() - w.t0, d.ms || 0);
    if (d.error) { console.warn('Cragmoor: simulation job failed', w.kind, d.error); inlineRun(this, w.kind, w.args, w.cb); return; }
    w.cb(d.result);
  }
  // the worker broke (or never started): everything runs on the main thread from now on, as it did before
  fail(why) {
    if (this.broken) return;
    console.warn('Cragmoor: simulation worker stopped, working on the main thread', why);
    this.broken = true; this.copies = false; this.mode = 'inline'; this.stats.mode = 'inline (worker failed)';
    try { this.w.terminate(); } catch { /* gone */ }
    const waiting = [...this.wait.values()];
    this.wait.clear(); this.deltas = [];
    for (const w of waiting) inlineRun(this, w.kind, w.args, w.cb);
  }
  frame(perf, dt) { this.flush(); report(this, perf, dt); }
  stop() { this.stopped = true; this.wait.clear(); this.deltas = []; try { this.w.terminate(); } catch { /* gone */ } }
}

function inlineRun(sim, kind, args, cb) {
  if (!JOBS[kind]) { cb(null); return; }
  const t0 = now(), r = JOBS[kind](sim.world, args);
  sim.stats.note(kind, 0, now() - t0);
  cb(r);
}

function report(sim, perf, dt = 0) {
  const s = sim.stats;
  s.busyT += dt;
  if (s.busyT >= 1) { s.perSec = s.busy / s.busyT; s.busy = 0; s.busyT = 0; }
  if (!perf) return;
  perf.note('sim', s.mode);
  perf.count('sim', `${s.jobs} jobs, ${sim.pending} waiting, answers ${s.wait.toFixed(1)} ms (worst ${s.waitMax.toFixed(0)}), worker ${s.perSec.toFixed(1)} ms/s`);
}

export function makeSim(world, workers) {
  if (workers && typeof Worker !== 'undefined') {
    try { return new WorkerSim(world); } catch (e) { console.warn('Cragmoor: no simulation worker', e); }
  }
  return new InlineSim(world);
}
