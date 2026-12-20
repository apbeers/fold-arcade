// The simulation worker: heavy pure work over the loaded world, off the main thread (sim/jobs.js has the
// jobs, sim/link.js is its other end). It keeps a view of the loaded chunks (sim/view.js): shared memory
// when the page is cross-origin isolated, else copies kept current by the main thread's changes.
//
//   { op: 'chunk', key, blocks, meta }   a chunk loaded (shared arrays, or a copy)
//   { op: 'drop', key }                  unloaded
//   { op: 'd', list }                    changes [x, y, z, id, meta, ...] (copies only)
//   { op: 'job', job, kind, args }       -> { job, result, ms } (ms: the worker's time on it)

import { ChunkView } from './view.js';
import { JOBS, pack } from './jobs.js';

const view = new ChunkView();
const now = () => performance.now();

self.onmessage = (e) => {
  const d = e.data;
  if (d.op === 'chunk') view.put(d.key, d.blocks, d.meta);
  else if (d.op === 'drop') view.drop(d.key);
  else if (d.op === 'd') view.apply(d.list);
  else if (d.op === 'job') {
    const t0 = now();
    try {
      const result = d.kind === 'pack' ? pack(view, d.args) : JOBS[d.kind](view, d.args);
      const transfer = d.kind === 'pack' ? Object.values(result).flatMap((r) => [r.b.buffer, r.m.buffer]) : [];
      self.postMessage({ job: d.job, result, ms: now() - t0 }, transfer);
    } catch (err) {
      self.postMessage({ job: d.job, error: String(err && err.stack || err), ms: now() - t0 });
    }
  }
};
