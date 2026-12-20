# World generation (`gen/` and the generator files beside it)

Everything that turns a seed (and a world's land settings) into blocks. All of it is **pure**: from the seed
and settings alone, no game state, so it runs the same in the world worker, on the online server and in the
Node bots, and any chunk can be made on its own, in any order.

## How it fits together

- `worldgen.js` holds a world's land settings (`gen`: `{ v: <land>, ...settings }`, `DEFAULT_GEN` the newest
  land's) and `setGen(seed, gen)`, through which every generator file reads them (`genOf`, `landOf`).
- `gen.js` `generateChunk(seed, cx, cz)` picks the land's code: land 1 its original body, land 2
  `generateLand2` (`land2.js` shape and biomes), land 3 `gen3.js`, land 4 to 7 the stages in `gen/`
  (`gen/index.js` `stageList()`: shape, ground, caves, underground, ores, plants, trees, wonders, ruins,
  places, settlements, giants, realms, land 7's dungeons, and land 6's tidy). A stage is `{ name, reads, plan?(seed, rx, rz, G), chunk(ctx) }`.
- **Region plans:** big things (villages, towns, giant builds, realms, dungeons, Emberhold, libraries) are planned whole
  per region of 8 × 8 chunks (or a cell of 3 × 3 regions), cached, then each chunk builds its slice
  (`sites.js` `bigSiteBase`, `gen/settlements.js`, `gen/giants.js`, `gen/realms.js`). Small places are per
  chunk. A plan must never depend on which chunk asked first.
- Places are found by the rest of the game through `sitesNear`, `nearestPlace` (`libraries.js`) and
  `realmsNear`, never by scanning blocks.

## Rules

- **NEVER change what an existing land makes.** Land 1–7 output is pinned by hash (`bots/cragmoor-biomes.mjs`,
  `cragmoor-eras.mjs`, `cragmoor-giants.mjs`, `cragmoor-realms.mjs`, `cragmoor-land*.mjs`). A fix or a new
  feature that changes output goes behind the next land, **8** (`docs/lands.md`: the new `v`, its defaults,
  `LAND_WF` so older phones are told to update). Code shared by several lands may only change in ways that
  leave the pinned lands identical (branch on `g.v`).
- A new setting is a recipe section (`recipe/AGENTS.md`) and a key only the newest land's `gen` carries
  (`cleanGen`), so worlds without it are byte for byte as before.
- Keep each chunk's cost low (median ~3 ms): heavy planning goes in the region plan, spread and cached
  (`bots/cragmoor-geology.mjs` and the giants/realms bots time it).

## Files

<!-- filemap: .. gen.js gen3.js land2.js worldgen.js noise.js trees.js wonders.js sites.js landmarks.js explore.js structures.js emberhold.js libraries.js -->
| File | What it is |
|---|---|
| `../emberhold.js` | Emberhold, the great fortress of the Moor Chronicle's second act. |
| `../explore.js` | The fourth batch of places to discover (sites.js plans and builds them with these), from the seed alone and pure, like everything in sites.js (it runs in the world… |
| `../gen.js` | World generation: turns (seed, chunk x, chunk z) into blocks. |
| `../gen3.js` | Land 3, the ground of new worlds (worldgen.js `v: 3`). |
| `../land2.js` | The land of new worlds (land 2). |
| `../landmarks.js` | More places to discover (sites.js plans and builds them with these), from the seed alone and pure, like everything in sites.js (it runs in the world worker too): Big… |
| `../libraries.js` | The places the story needs, made by world generation from the seed alone (pure, like sites.js: it runs in the world worker too). |
| `../noise.js` | Seeded noise for world generation: 2D and 3D simplex noise, fractal sums and a fast integer hash for per-block random choices. |
| `../sites.js` | Places to discover, made by world generation from the seed alone, so every phone (and the online server) builds the same ones and every chunk can still be made on its… |
| `../structures.js` | Structures built by world generation, inside one chunk each so every chunk can still be made on its own: - ruined hamlets: a few broken cottages, a well and an… |
| `../trees.js` | The trees (and other tall growing things) of the lands (land 2, gen.js), shared with saplings growing (farm.js). |
| `../wonders.js` | Land 3's small wonders of nature, one chunk each (pure, like sites.js: from the seed alone; gen3.js builds them, geysers.js makes the geysers spout and notices what… |
| `../worldgen.js` | A world's generation settings, the one place every tunable of the land lives. |
<!-- /filemap -->

<!-- filemap: . -->
| File | What it is |
|---|---|
| `build.js` | Land 4: building a planned settlement (gen/town.js) a chunk at a time: its roads (bridges over water, canals), its centre and the centre's feature, every building… |
| `caves.js` | Stage 'caves': the caves (never under water), lava (or magma) at the very bottom; ctx.tops, the highest a cave may reach in each column, for the stages after. |
| `chunk.js` | Land 4: one chunk being made, handed from stage to stage (gen/index.js). |
| `dungeons.js` | Stage 'dungeons' (land 7): the eras' dungeons, rooms under the ground reached by a stairway from a gate on the surface: a Frontier collapsed mine, a Medieval crypt, a… |
| `giants.js` | Stage 'giants' (land 4, only in worlds whose recipe asks for them: `giants`, worldgen.js): really big builds, from large to colossal. |
| `ground.js` | Stage 'ground': rock, soil and the top of each column by its kind of land, water and ice, a volcano's ash, basalt and obsidian with its crater's lava and the flows down… |
| `index.js` | Land 4 and 5: the world generator as stages (gen/AGENTS.md). |
| `ores.js` | Stage 'ores': veins of coal, copper, iron and sunstone, pockets of gravel and dirt; granite under the moors and highlands, more copper in the badlands, obsidian in a… |
| `places.js` | Stage 'places': roads between settlements, the big places (mines, castles, fishing villages, mountain places, deep places, Great Libraries, Emberhold) and the small… |
| `plants.js` | Stage 'plants': grass, flowers, bushes, canes by water, cactus, coral and lily pads, by kind of land. |
| `realms.js` | Stage 'realms' (land 5): the deep realms, towns of the deep folk in huge caverns far under ground. |
| `ruins.js` | Stage 'ruins': the old things: a lone ruin now and then, ruined hamlets, cave dungeons, sunken vaults (structures.js). |
| `settlements.js` | Stage 'settlements' (land 4): the eras' villages, towns and cities (eras/). |
| `shape.js` | Stage 'shape': the land's shape, climate and kinds of land, rivers and lakes, for each column of the chunk (land2.js column2, land 3's shape: continents, ranges, rivers… |
| `tidy.js` | Stage 'tidy' (land 6, the last stage): what the stages before left with nothing to stand or hang on, inside the chunk being made, put right the way the game would… |
| `town.js` | Land 4: laying out a settlement of an era (eras/): a village, a town or a city, planned whole once per region (gen/settlements.js; sites.js caches it) and built a chunk… |
| `trees.js` | Stage 'trees': trees by kind of land on a 5-block grid (trees.js builders), reaching over chunk edges; none in places (sites.js siteClear: villages, towns and cities… |
| `underground.js` | Stage 'underground': the kinds of cave (lush, dripstone, crystal), lava tubes lined with basalt and underground lakes. |
| `wonders.js` | Stage 'wonders': the chunk's wonder of nature, if it has one (wonders.js: geysers, vents, sinkholes and cenotes, arches, stone bridges, sea stacks and arches,… |
<!-- /filemap -->

## Test

`tools/tests/run.sh --area cragmoor-gen`; one land: `CRAG_LAND=5 tools/tests/run.sh cragmoor-places`.
Look at a place: `node tools/cragmoor-shot.cjs` (`docs/testing.md`). The generation sweep
(`tools/tests/sweep/README.md`) checks many seeds for floating blocks, sealed rooms and broken places.
