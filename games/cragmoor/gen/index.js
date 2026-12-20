// Land 4 and 5: the world generator as stages (gen/AGENTS.md). A chunk is made by
// running every stage in STAGES, in order, on one shared chunk (gen/chunk.js ctx). A stage is a module:
//
//   export default {
//     name: 'trees',                  // its name (the tests and the timing bot report by it)
//     reads: ['trees'],               // the world settings (worldgen.js, a recipe's) it goes by
//     plan(seed, rx, rz, G) { ... },  // optional: its plan for a region of 8 x 8 chunks, worked out once and
//                                     // cached by its caller (settlements: sites.js bigSiteBase)
//     chunk(ctx) { ... },             // build its part of the chunk: ctx.blocks, ctx.meta, ctx.cols, ctx.w ...
//   }
//
// Each stage reads the world's settings (ctx.G, from its recipe) and the seed, never the clock or the player,
// so every phone, the world worker and the online server make the same chunk. Lands 1 to 3 are their own code
// (gen.js, gen3.js), never this, so their worlds stay exactly as they were. To add a stage: a module here and
// its place in STAGES; anything it changes in the ground needs a new land version (worldgen.js LAND_MAX): land 5's
// realms stage builds only in land 5 worlds (G.v >= 5), so land 4's chunks are exactly as they were; land 6's
// tidy stage likewise only in land 6 worlds, and land 7's dungeons only in land 7 worlds.
// A stage that only builds when the world's settings ask for it (giants: a recipe's giants) leaves every world
// without them as it was, so it needs no new land version: a setting that wasn't there before is the switch.

import shape from './shape.js';
import ground from './ground.js';
import caves from './caves.js';
import underground from './underground.js';
import ores from './ores.js';
import plants from './plants.js';
import trees from './trees.js';
import wonders from './wonders.js';
import ruins from './ruins.js';
import places from './places.js';
import settlements from './settlements.js';
import giants from './giants.js';
import realms from './realms.js';
import dungeons from './dungeons.js';
import tidy from './tidy.js';
import { makeChunk } from './chunk.js';

// (filled on first use: the stages import sites.js, which imports gen.js, which imports this, so the list
// can't be made while the modules are still loading)
export const STAGES = [];
export function stageList() { if (!STAGES.length) STAGES.push(shape, ground, caves, underground, ores, plants, trees, wonders, ruins, places, settlements, giants, realms, dungeons, tidy); return STAGES; }

// Time spent in each stage (ms), when timing is on (the tests' speed checks): STAGE_MS[name].
export const STAGE_MS = {};
let timing = null;
export function timeStages(clock) { timing = clock || null; for (const k of Object.keys(STAGE_MS)) delete STAGE_MS[k]; }

export function generateLand4(seed, cx, cz, G) {
  const ctx = makeChunk(seed, cx, cz, G);
  stageList();
  if (timing) for (const st of STAGES) { const t0 = timing(); st.chunk(ctx); STAGE_MS[st.name] = (STAGE_MS[st.name] || 0) + timing() - t0; }
  else for (const st of STAGES) st.chunk(ctx);
  return { blocks: ctx.blocks, meta: ctx.meta };
}
