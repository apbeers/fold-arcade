// World worker: generates chunks and builds their lit meshes off the main thread, so
// the game never stutters while the world loads around you.
//
//   { op: 'gen', job, seed, gen, cx, cz, local, plans }    (gen: the world's land settings, worldgen.js; local: its
//                                            region's chunk-local settings, edit/history.js; plans: world.plansFor)              -> { job, blocks, meta }
//   { op: 'mesh', job, chunks: [9], meta, seed, gen, cx, cz } -> { job, solid, water, light, flames, vis }   (seed..cz: biome colours)
//   { op: 'realm', job, seed, gen, gx, gz }    a deep realm's plan (gen/realms.js), made here ahead of need -> { job, plan }
//   { op: 'dungeon', job, seed, gen, rx, rz }  a dungeon's plan (gen/dungeons.js), the same way -> { job, plan, ops }

import { generateChunk, chunkTints } from './gen.js';
import { meshChunk } from './mesh.js';
import { setGen, genOf } from './worldgen.js';
import { realmAt, putRealmPlan } from './gen/realms.js';
import { dungeonAt, putDungeonPlan, reindex } from './gen/dungeons.js';

const buffers = (m) => [m.pos.buffer, m.uv.buffer, m.tile.buffer, m.light.buffer, m.normal.buffer, m.tint.buffer, m.index.buffer, m.sections.buffer];

self.onmessage = (e) => {
  const d = e.data;
  try {
    if (d.op === 'gen') {
      // (the plans the main thread already has round this chunk, world.plansFor: not made again here)
      if (d.plans) {
        setGen(d.seed, d.gen);
        for (const [gx, gz, s] of d.plans.r) putRealmPlan(d.seed, gx, gz, s);
        for (const [rx, rz, s, ops] of d.plans.d) {
          if (s) Object.defineProperty(s, 'ops', { value: ops || [], enumerable: false, configurable: true });
          putDungeonPlan(d.seed, rx, rz, s ? reindex(s) : null);
        }
      }
      const { blocks, meta } = generateChunk(d.seed, d.cx, d.cz, d.gen, d.local);
      self.postMessage({ job: d.job, blocks, meta }, [blocks.buffer, meta.buffer]);
    } else if (d.op === 'realm') {
      setGen(d.seed, d.gen);
      self.postMessage({ job: d.job, plan: realmAt(d.seed, d.gx, d.gz, genOf(d.seed)) });
    } else if (d.op === 'dungeon') {
      setGen(d.seed, d.gen);
      const plan = dungeonAt(d.seed, d.rx, d.rz, genOf(d.seed));
      self.postMessage({ job: d.job, plan, ops: plan?.ops || null });
    } else if (d.op === 'mesh') {
      const r = meshChunk(d.chunks, d.meta, d.cx === undefined ? null : chunkTints(d.seed, d.cx, d.cz, d.gen));
      self.postMessage({ job: d.job, ...r }, [...buffers(r.solid), ...buffers(r.water), r.light.buffer, r.flames.buffer, r.vis.buffer]);
    }
  } catch (err) {
    self.postMessage({ job: d.job, error: String(err && err.stack || err) });
  }
};
