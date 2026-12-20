# The simulation worker (`games/cragmoor/sim/`)

Jobs over the loaded blocks off the main thread (leaves withering, walking routes, packing chunks for
saves). The worker sees the loaded chunks in shared memory when the page is cross-origin isolated, else
through copies kept current change by change; in Node (bots, the online server) the same jobs run
in-process. A job returns plain data; the main thread applies it through the world's own paths. Its load
shows in k.perf ("sim"). Also here: distance tiers for the world's slow work (`tiers.js`: crops and fires far
from every player in bigger, rarer steps) and what each guest hears when playing together (`relevance.js`).
Tests: `bots/cragmoor-sim.mjs` (tiers on and off give the same days), `browser/cragmoor-sim.cjs`.

<!-- filemap: . -->
| File | What it is |
|---|---|
| `jobs.js` | The simulation's jobs: pure work over the blocks (a reader with get(x, y, z) -> id, -1 where nothing is loaded, and getMeta), run in the simulation worker… |
| `link.js` | The main thread's end of the simulation worker (sim/worker.js): world.js keeps it told which chunks are loaded and sends it jobs (sim/jobs.js: leaves withering, walking… |
| `relevance.js` | What each guest needs to hear, playing together (together.js): the host sends every guest the creatures near them and the block changes in the ground they have loaded,… |
| `rle.js` | Run-length coding of a chunk's blocks and meta for saves (pure, no imports: world.js and the simulation worker use it). |
| `routes.js` | Walking routes for creatures that know where they're going (villagers going home or back to the square, pets going home or to where they were told to stay). |
| `tiers.js` | Distance tiers for the world's slow work: what's far from every player (all of them, when playing together: each one's surroundings get full detail) is summarised,… |
| `view.js` | The simulation worker's view of the loaded chunks (pure): the same reads as the world (get, getMeta: -1 where nothing is loaded, mantle under the world, air over it). |
| `worker.js` | The simulation worker: heavy pure work over the loaded world, off the main thread (sim/jobs.js has the jobs, sim/link.js is its other end). |
<!-- /filemap -->

