// Far-land worker: samples tiles of distant land off the main thread (farsample.js; farland.js asks).
//   { op: 'palette', palette }                      the blocks' colours (once, and when the texture pack changes)
//   { op: 'known', list: [[x, z, y], ...] }         real heights where players changed the land
//   { op: 'tile', job, seed, gen, x0, z0, step }    -> { job, pos, nor, col, ymin, ymax, ms }

import { sampleTile } from './farsample.js';

let palette = {};
const known = new Map();

self.onmessage = (e) => {
  const d = e.data;
  try {
    if (d.op === 'palette') palette = d.palette || {};
    else if (d.op === 'known') for (const [x, z, y] of d.list) known.set(x + ',' + z, y);
    else if (d.op === 'tile') {
      const t0 = performance.now();
      const r = sampleTile(d.seed, d.gen, d.x0, d.z0, d.step, palette, known);
      self.postMessage({ job: d.job, ...r, ms: performance.now() - t0 }, [r.pos.buffer, r.nor.buffer, r.col.buffer]);
    }
  } catch (err) {
    self.postMessage({ job: d.job, error: String(err && err.stack || err) });
  }
};
