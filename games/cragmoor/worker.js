// World worker: generates chunks and builds their lit meshes off the main thread, so
// the game never stutters while the world loads around you.
//
//   { op: 'gen', job, seed, cx, cz, halls }     -> { job, blocks, meta }
//   { op: 'mesh', job, chunks: [9], meta, place }   -> { job, solid, water, light, flames, tufts, vis, shadowFrom, snow }   (mesh.js)

import { generateChunk } from './gen.js';
import { meshChunk } from './mesh.js';

const buffers = (m) => [m.pos.buffer, m.uv.buffer, m.tile.buffer, m.light.buffer, m.normal.buffer, m.index.buffer, m.sections.buffer];

self.onmessage = (e) => {
  const d = e.data;
  try {
    if (d.op === 'gen') {
      const { blocks, meta } = generateChunk(d.seed, d.cx, d.cz, d.halls);
      self.postMessage({ job: d.job, blocks, meta }, [blocks.buffer, meta.buffer]);
    } else if (d.op === 'mesh') {
      const r = meshChunk(d.chunks, d.meta, { place: d.place });
      self.postMessage({ job: d.job, ...r }, [...buffers(r.solid), ...buffers(r.water), r.light.buffer, r.flames.buffer, r.tufts.buffer, r.vis.buffer, ...(r.snow ? [r.snow.pos, r.snow.normal, r.snow.light, r.snow.snow, r.snow.index].map((a) => a.buffer) : [])]);
    }
  } catch (err) {
    self.postMessage({ job: d.job, error: String(err && err.stack || err) });
  }
};
