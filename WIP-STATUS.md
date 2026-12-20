# Blocky distant land (voxel LOD): status

Nothing is live. Work in progress is committed only locally: worktree
/home/user/fold-arcade/.claude/worktrees/agent-aa4d248e99ebb9cd5, branch worktree-agent-aa4d248e99ebb9cd5,
commit e57c083 ("WIP: distant land as big blocks"). It is not pushed.

## Done (WIP, not tested in the game)
- games/cragmoor/farsample.js is rewritten as a big-block sampler and mesher (pure; the generator is only read):
  - farCell(size): the big-block size per tile, 2/4/8/16 for tiles of 64/128/256/512 blocks, 16 for 1024, 32 for 2048.
    farTiles uses FAR_MIN 64 with split 0.8, so each big block is about 8 px or less on screen.
  - Heights snap to the big-block grid (land is never below water level + 1). Water is flat at wl + 0.875.
    Known (edited) heights are kept.
  - Tops: greedy-merged rectangles. Walls come in colour bands: the top block's side (turf_side, sand...),
    then the deeper block (stone, sandstone...).
  - Skirts: walls hang down by farSkirt(s) = 2s + 8 at the tile edges and, with `edge` set, along every chunk line.
  - Trees: s=2 trunk and leaf boxes on a 3-cell grid; s=4 leaf-on-log pillars on a 2-cell grid;
    s>=8 a leaf layer 8 high over dense forest (trees >= 0.3), otherwise the leaf colour is mixed into the ground.
  - Palette: new *_side entries (turf, snowturf, sandstone, ashlog side tiles).
  - Output per tile: pos Float32, nor Int8x4 (w = log2 s, for the shader), col Uint8x4, idx Uint32, tops, ground.
  - Batching helpers: farBatchOf (every small tile in a 512-block square becomes one mesh) and joinTiles.

## Not done (next steps)
1. Cost. Before the last colour quantization (not re-measured since): about 200k quads (400k triangles) at 2 km
   (91 tiles, 31 batches). Tiles took 30 to 60 ms to sample, against a 5 µs column, so something besides column()
   is slow: profile it (suspects: the per-cell band signature strings and the farLook allocations).
   - Ideas to cut quads: quantize colours so tops merge (started), pack positions as Int16 in 1/8ths
     (Uint16 index when it fits), and fewer wall bands far out. Maybe s=32 for 1024-block tiles.
   - Budget: today's far land is about 140k triangles, ≤30 draw calls, and about 2 MB.
2. farworker.js:
   - op 'batch' {job, seed, gen, bx, bz, tiles:[{x0,z0,size,edge}]}: keep an LRU cache of tile meshes keyed with
     the edge flag, join them (joinTiles) and transfer the result.
   - Clear the cache on 'palette'. On 'known', drop the cached tiles that contain the points.
3. farland.js:
   - Request, commit and cover per batch instead of per tile. Set edge for tiles within viewDist + 32.
   - Attributes: position, fn (Int8 x4, not normalized), fcol. Material FrontSide.
   - Shader: chunk mask tested at the probe point (world position - normal * 0.25). Face shade 1 / 0.74 / 0.86 /
     0.55 (as litMaterial). A per-big-block brightness hash ±7% (hash13 of floor(probe / s), with s = exp2(fn.w)).
     Fog, water and winter snow as before.
   - Eco hook: k.eco was not on main yet; when it lands, cap Distant land at Near (game.js setLevel line ~199).
   - Stats: bytes, quads, draw calls.
4. Tests: update bots/cragmoor-farland.mjs, which still calls the old sampleTile(step) API and will fail on this WIP:
   - every vertex on its s grid (or water/shore level), normals axis-aligned, tops match column(),
     edges and skirts, speed.
   - browser/cragmoor-farland.cjs: draw calls, triangles and memory budgets, and no sky pixels at the seams.
   - tools/cragmoor-renderbench.cjs reads f.want and f.tiles; update it for batches.
5. Towns and giants as coarse boxes: possible through settleRegion / giantRegion plans (no chunk generation), but
   not started. Probably only for tiles with s <= 8.
6. Screenshots: "before" is in tools/tests/out/farland-before-*.png (gitignored), made by
   /tmp/claude-0/s/579248193820/scratchpad/tools/farshots.cjs <label> (needs tools/test-server.sh start).
   Take "after" shots with the same script.

## Known issues
- The worktree's farland.js, farworker.js and the farland tests are out of step with the new farsample.js:
  do not push this commit as it is.
