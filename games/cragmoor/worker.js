// World worker: generates chunks and builds their lit meshes off the main thread, so
// the game never stutters while the world loads around you.
//
<<<<<<< HEAD
//   { op: 'gen', job, seed, gen, cx, cz }    (gen: the world's land settings, worldgen.js)            -> { job, blocks, meta }
//   { op: 'mesh', job, chunks: [9], meta, seed, gen, cx, cz } -> { job, solid, water, light, flames, vis }   (seed..cz: biome colours)
=======
//   { op: 'gen', job, seed, gen, cx, cz, local }    (gen: the world's land settings, worldgen.js; local: its region's
//                                            chunk-local settings, edit/history.js)              -> { job, blocks, meta }
//   { op: 'mesh', job, chunks: [9], meta, seed, gen, cx, cz } -> { job, solid, water, light }   (seed..cz: biome colours)
>>>>>>> origin/main
//   { op: 'realm', job, seed, gen, gx, gz }    a deep realm's plan (gen/realms.js), made here ahead of need -> { job, plan }

import { generateChunk, chunkTints } from './gen.js';
import { meshChunk } from './mesh.js';
import { setGen, genOf } from './worldgen.js';
import { realmAt } from './gen/realms.js';

const buffers = (m) => [m.pos.buffer, m.uv.buffer, m.tile.buffer, m.light.buffer, m.normal.buffer, m.tint.buffer, m.index.buffer, m.sections.buffer];

self.onmessage = (e) => {
  const d = e.data;
  try {
    if (d.op === 'gen') {
      const { blocks, meta } = generateChunk(d.seed, d.cx, d.cz, d.gen, d.local);
      self.postMessage({ job: d.job, blocks, meta }, [blocks.buffer, meta.buffer]);
    } else if (d.op === 'realm') {
      setGen(d.seed, d.gen);
      self.postMessage({ job: d.job, plan: realmAt(d.seed, d.gx, d.gz, genOf(d.seed)) });
    } else if (d.op === 'mesh') {
      const r = meshChunk(d.chunks, d.meta, d.cx === undefined ? null : chunkTints(d.seed, d.cx, d.cz, d.gen));
      self.postMessage({ job: d.job, ...r }, [...buffers(r.solid), ...buffers(r.water), r.light.buffer, r.flames.buffer, r.vis.buffer]);
    }
  } catch (err) {
    self.postMessage({ job: d.job, error: String(err && err.stack || err) });
  }
};
