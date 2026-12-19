// World worker: generates chunks and builds their lit meshes off the main thread, so
// the game never stutters while the world loads around you.
//
//   { op: 'gen', job, seed, gen, cx, cz }    (gen: the world's land settings, worldgen.js)            -> { job, blocks, meta }
//   { op: 'mesh', job, chunks: [9], meta, seed, gen, cx, cz } -> { job, solid, water, light }   (seed..cz: biome colours)

import { generateChunk, chunkTints } from './gen.js';
import { meshChunk } from './mesh.js';

const buffers = (m) => [m.pos.buffer, m.uv.buffer, m.light.buffer, m.normal.buffer, m.tint.buffer, m.index.buffer];

self.onmessage = (e) => {
  const d = e.data;
  try {
    if (d.op === 'gen') {
      const { blocks, meta } = generateChunk(d.seed, d.cx, d.cz, d.gen);
      self.postMessage({ job: d.job, blocks, meta }, [blocks.buffer, meta.buffer]);
    } else if (d.op === 'mesh') {
      const r = meshChunk(d.chunks, d.meta, d.cx === undefined ? null : chunkTints(d.seed, d.cx, d.cz, d.gen));
      self.postMessage({ job: d.job, ...r }, [...buffers(r.solid), ...buffers(r.water), r.light.buffer, r.flames.buffer]);
    }
  } catch (err) {
    self.postMessage({ job: d.job, error: String(err && err.stack || err) });
  }
};
