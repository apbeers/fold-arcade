# The 3D view (`render/`, `render.js` and the drawing files beside it)

Three.js on the kit's scene (`k.three`). The HUD and menus are 2D, drawn on top by `screens.js`.

## How it fits together

- **Chunks:** the world worker (`worker.js`) lights each chunk (sky and block light, flood fill) and builds its
  mesh (`mesh.js`: quads with smooth light and corner shade, a solid and a water mesh per chunk); `render.js`
  `setChunk` turns the arrays into Three.js meshes. Light and tint are vertex attributes; the look is in the
  shaders (`render/materials.js` `litMaterial`, `RELIEF_GLSL`, `SEASON_GLSL`).
- **Meshes, small and few:** faces alike side by side are joined into bigger quads only where that draws exactly
  the same (greedy meshing: same tile, light, shade and colour, or light changing one way only; never swaying
  leaves, plants or water). Vertices are packed (`mesh.js` `Buf`: positions and uvs in 256ths, the mesh scaled
  back); a vertex holds its tile and its place in it, and the shader repeats the tile (`TILE_UV_GLSL`, also in
  the shadows' depth material). Any new vertex attribute or shape goes through `Buf.vert`.
- **Cave culling:** triangles are kept by 16-block section of height, and each section says which of its sides
  see each other (`sectionVis`, in the worker). `render/visibility.js` searches from the camera's section in a cone
  round the view and draws each chunk's run of seen sections (or hides it); the shadow map draws whole chunks
  less the sections no sky light reaches. Checked against rays through the blocks (`bots/cragmoor-mesh.mjs`) and
  pixel for pixel (`browser/cragmoor-perf.cjs`).
- **Measuring:** `node tools/cragmoor-renderbench.cjs <label>` draws five fixed scenes (village, city, mountains,
  cave, deep realm) and writes counts, times and pictures; `--diff <a> <b>` compares two runs' pictures. Use it
  before and after any change to the meshes or shaders.
- **A frame:** `render/frame.js` `frame(view)` places the camera, sun, sky (`render/sky.js`, `atmos.js` for
  Shaders mode), fog, weather, creatures and items (`render/models.js`), effects (`render/effects.js`), then
  `post.js` (Shaders mode: bloom, grade) draws. `render.js` holds the Renderer class and mixes the parts in.
- **Looks (Shaders on only):** `render/looks.js` turns the world's state (weather, hour, land) into the shaders'
  numbers for coloured light (`render/lamps.js`: each lamp's colour, carried by the mesh in the tile's spare bits),
  water, mist, sun rays, the night sky, wet ground, glow and grade; `render/grass.js` and `render/motes.js` draw grass
  tufts and fireflies. Levels Full and Light; all off with Shaders off, which stays pixel for pixel the old look.
  The graphics level (`../quality.js`, the kit's `k.quality`) caps the options when frames run slow.
- **Distant land:** `farland.js` draws the land past the chunks as big blocks (2 to 64 blocks across, bigger
  further out), built from the generator's columns in their own worker (`farworker.js`, `farsample.js`: tiles of
  32 x 32 big blocks, joined into a few batches), masked where chunks are drawn. It only reads the generator.
- **Textures:** one atlas of 16-pixel tiles painted in code (`textures.js`), swapped whole per texture pack.

## Rules

- Nothing per block per frame; anything heavy happens in the workers or once per chunk.
- A speed change must not change the look: compare the bench's pictures before and after (`--diff`).
- A change in the look must keep every texture pack, Shaders on and off, and phones (WebGL 2 on iOS Safari)
  working: check with `node tools/cragmoor-shot.cjs` before and after.

## Texture packs

Options → Textures (`S.opts.textures`, saved per phone): **Classic** (the 16-pixel tiles), **Detailed**
(32-pixel tiles: the main ground, stone, wood, leaves, bricks and ores have their own painters, `D.<tile>`
in `textures.js`; every other tile is drawn up from Classic with Scale2x and soft shading) and **Relief**
(Classic colours plus a height map from each pixel's brightness, `paintHeights`; `RELIEF_GLSL` in
`render/materials.js` raises and lowers the pixels for the sun and, in `litMaterial`, for torchlight and sky light,
with Shaders on or off). A pack is painted the first time it's picked; `R.setTextures(name)` swaps the
picture of the one atlas texture, so nothing is rebuilt. HUD icons and flat item models stay Classic.

To add a pack: add its name to `PACKS` and `PACK_NAMES` and build it in `paintPack()` (same tile order,
16 tiles per row, any power-of-two tile size; art painted in code, no image files). A new block's tile
appears in every pack (Detailed draws it up from Classic unless you add a `D.<tile>` painter too).


## Files

<!-- filemap: .. render.js atmos.js post.js mesh.js worker.js farland.js farsample.js farworker.js textures.js decorart.js collectart.js quality.js -->
| File | What it is |
|---|---|
| `../atmos.js` | The sky for Shaders mode: single scattering through the air (Rayleigh for the blue, Mie for the haze around the sun), air mass from the sun's height (Kasten–Young), and… |
| `../collectart.js` | The art for collecting (collect.js), painted in code: an icon for every bug, shell and fossil, the message bottle and the bug net, dig spots (cracked earth), and the… |
| `../decorart.js` | The art for furniture and decorations (furniture.js), painted in code: the tiles the pieces are made of, twenty original paintings for picture frames, and the inventory… |
| `../farland.js` | Distant land: past the loaded chunks, the land out to half a kilometre or more (Options → Distant land, per phone), still made of blocks: big blocks, 2 across next to… |
| `../farsample.js` | Distant land, sampled and built as big blocks (pure; runs in the far-land worker, farworker.js, and in Node for the tests). |
| `../farworker.js` | Far-land worker: builds the big-block tiles of distant land off the main thread (farsample.js), keeps the ones it built (a tile comes back in many batches as you move),… |
| `../mesh.js` | Lighting and meshing for one chunk. |
| `../post.js` | Shaders mode, after the world is drawn: the scene goes into a high-range (half float) buffer, then bloom bright things (the sun, torches, glints on water) glow softly,… |
| `../quality.js` | Graphics quality (Options → Graphics: Auto, Low, Medium, High, Ultra), on the kit's Auto quality controller (k.quality, kit/quality.js). |
| `../render.js` | 3D view, on the kit's Three.js scene. |
| `../textures.js` | Art, painted in code: a 256 x (16 * ATLAS_ROWS) atlas of 16 x 16 tiles for blocks and items, and an icon sheet (blocks as little 3D cubes) for the inventory. |
| `../worker.js` | World worker: generates chunks and builds their lit meshes off the main thread, so the game never stutters while the world loads around you. |
<!-- /filemap -->

<!-- filemap: . -->
| File | What it is |
|---|---|
| `clouds.js` | 3D view: the blocky clouds (weather/clouds.js plans them). |
| `effects.js` | 3D view: small effects: torch and fire flames flickering, hearts floating up, and the particles of breaking blocks and steam. |
| `frame.js` | 3D view: one frame (Renderer.frame): the camera, sun and shadows, sky and fog, chunks shown, creatures, items and players placed, the hand, water reflections and the… |
| `grass.js` | 3D view, Shaders' looks (render/looks.js): short tufts of grass and a few flowers on the grass blocks near you, swaying in the wind, drawn as instances of one small… |
| `lamps.js` | 3D view: the colours of block light (pure, no imports: mesh.js in the world worker and the bots read it). |
| `looks.js` | 3D view: Shaders mode's looks (Options → Shaders: Auto, Full or Light), and what the world is like for them. |
| `materials.js` | 3D view: the block world's materials. |
| `models.js` | 3D view: the models: creatures (box models from mobs.js, lit by where they stand), items as flat or block models, bugs, and the item in your hand. |
| `motes.js` | 3D view, Shaders' looks (render/looks.js): fireflies at dusk and on warm nights over grass, thickest near water, blinking slowly as they drift; and dust motes hanging… |
| `precip.js` | 3D view: what falls, in a box round the camera, driven by the wind (weather.js weatherView). |
| `sky.js` | 3D view: the sky (a dome through dawn, noon, sunset and a starry night; Shaders mode's scattering), the fog by kind of land, the weather's light, falling leaves, and… |
| `skyfx.js` | 3D view: the sky's events and the weather's small wonders (weather/events.js skyFx, in weatherView().sky): meteors streaking over on a meteor-shower night and stars… |
| `visibility.js` | 3D view: cave culling. Each chunk is 8 sections of 16 blocks of height; its mesh keeps each section's triangles together (mesh.js `sections`) and says which of a… |
<!-- /filemap -->

## Test

`tools/tests/run.sh browser/cragmoor textures farland photo` (WebGL in headless Chromium);
`bots/cragmoor-farland.mjs` for the far land's sampling.
