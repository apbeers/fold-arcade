# Cragmoor (`games/cragmoor/`)

An endless 3D block world: digging, building, survival, farming, animals, riding, and up to four phones
playing together. The biggest game in the arcade, so read this map before changing it.

## Files

| File | What's in it |
|---|---|
| `defs.js` | Every block (ids 1–127) and item (128–255): names, shapes, textures, hardness, drops (`dropsOf`), food, tools, armor; recipes (`RECIPES`, with stations `bench` and `forge`); sizes (`CHUNK`, `HEIGHT`, `SEA`) |
| `gen.js` | World generation from the seed: `column()` (height and biome), `generateChunk()`, caves, ores, trees, ruins; then `structures.js` |
| `world.js` | The live world: chunks loading around players, `get/set`, block rules (support, falling sand, water flow, fences joining), saving edited chunks to the world's store, the change list for shared worlds |
| `mesh.js`, `worker.js` | Light flood-fill and chunk meshes (faces joined greedily, packed 19-byte vertices, which sections see each other), in web workers (or inline in Node); torches as leaning sticks, with where their flames go (`flames`, drawn by `render.js`) |
| `visibility.js` | Cave culling: from the camera, which 16-block sections can be seen through open space; the rest of each chunk is left out of the frame (shadows still see it) |
| `physics.js` | Moving boxes through blocks (`step`), collision shapes; `canHop` (what a walker may jump onto: never fences or gateways) and `gateNudge` |
| `mobs.js` | Every creature (`MOBS`): models, food, taming, AI (`updateMobs`), breeding, riding and floating, spawning, saving kept animals |
| `game.js` | The entry the kit loads: `init/update/draw/save/load`, the frame loop, time of day and fast forward, options, the `_debug` export. Keep it thin: features live in the files below |
| `state.js` | Shared live state every module imports: `S` (game state), `world`, `R` (renderer), `kk` (the kit's `k`), `T` (together); `newState`, `newPlayer`, `DEFAULT_OPTS`, `give`, `toast`. Change them only with `setS`, `setWorld`, ... |
| `player.js` | Player movement (sprint: double flick of the stick), falling, trampling, swimming, eating (hold X), hurting, dying, respawning, hunger and air |
| `actions.js` | Mining (`breakBlock`), using (`interact`), placing, eating, tilling |
| `farm.js` | Crops and growers, wet and dry tilled soil (`soilWet`, `moisten`), trampling, grass spreading back (`tickSoil`, `S.sprout`), saplings and trees, leaves withering, eggs and loose items on the ground (`dropLoose`: what you mine, mob drops, your things when you die; `stow`: into the bag, and what doesn't fit at your feet: use it, not `give`, for anything a player earned) |
| `fishing.js` | Fishing: casting, the float, bites, what you catch where (`catchTable`) |
| `combat.js` | The bow (drawing, arrows flying, hitting, sticking) and the shield (blocking hits from in front) |
| `structures.js` | Structures built by `gen.js` (ruined hamlets, cave dungeons, sunken vaults), where they are (`vaultAt`, `nearestStructure`), what their chests hold (`chestLoot`) |
| `vault.js` | The Cragmaw mini-boss: waking it in its vault, its ground slam, sealed chests until it falls, the boss bar |
| `mapview.js` | The compass dial and the map (small while held, big with X), vaults you've seen |
| `switches.js` | Levers, buttons and pressure plates opening doors and gates near them (state in the block's meta bit 8) |
| `bees.js` | Beehives filling with honey near flowers, bees coming and going, harvesting with a jar or shears (the Cooking Pot is a station in `defs.js`) |
| `weather.js` | Rain, thunderstorms and snow: when they come (host), lightning and the rain sound, what `render.js` draws (`weatherView`); `wetness()` for the rest of the game |
| `wool.js` | Sheep: shearing, dyeing, wool growing back (colours, wool, carpets, beds and dyes are `COLORS` in `defs.js`) |
| `creatures.js` | Feeding, taming, saddles, riding, boats, the hooks `mobs.js` calls back into, spit |
| `worlds.js` | Starting a world, the list of worlds on the phone, opening one from the menu (`switchWorld`, never stuck: a timeout and a message), editing, deleting, parking a world that can't open, merging shared worlds |
| `title.js` | Game modes (Survival, Creative, Peaceful) and the main menu, drawn by Cragmoor itself in its 320 × 225 look (not the kit's menu frame): Singleplayer (the worlds list, friends' worlds too: play, create, edit, share, delete), Multiplayer (host or join), Options, Guide, Continue; worlds kept safe shown greyed with why. Every label is cut to its box (`fit`) |
| `sounds.js` | Every Cragmoor sound effect (`snd.<name>(k)`): steps by ground, creature calls, nature |
| `ambient.js` | Music mood (title, day, night, cave) through `k.music`, wind and water loops, birds, crickets, drips, animals calling |
| `desktop.js` | Keyboard and mouse on a computer: the key map (`KEYS`, the game's `keys`), the keys that aren't kit buttons (hotbar 1–9, drop, pick block, the Guide, players, map, hide HUD, debug: `desktopKeys`), what Esc closes first (`escapeKey`), when the mouse is free for menus (`wantsMouse`). Mouse clicks, hover and the wheel in the bag and craft screens are `mouseScreen` in `screens.js` (the main menu's own mouse is `title.js`) |
| `screens.js` | HUD and the screens, all drawn here and read through `k.ui.fitMenu` / `menuPoint`: Bag, Chest, Craft, Items (Creative), Options (long lists scroll), Players (while playing together), Guide, and Where do you start (a join, `worlds.js` `askJoinSpot`); the tab row, ✕, touch, mouse and controller; what's under the crosshair. Messages are `toast()` (state.js → `k.notice`, the top pill); the item name by the hotbar is `itemTag` (HUD). Menus are checked for clipped labels by `browser/cragmoor-menus.cjs` |
| `goals.js` | Goals for new players (`GOALS`: id, name, how, done-check), the HUD hint (off by default: Options → Goals) and the Guide's Goals topic |
| `guide.js` | The Guide tab's topics. **Add or update a topic whenever you add a feature players need to learn** |
| `render.js`, `atmos.js`, `post.js` | Three.js scene: chunks, creatures, items, sky and sun, shadows, the Shaders look |
| `looks.js`, `lamps.js`, `tufts.js`, `fireflies.js` | The Shaders looks: what each frame is told (wet ground, moon phase, wind), coloured block light (worked out in `mesh.js`'s light flood), grass tufts and flowers near you, fireflies. With Shaders off none of it draws: the picture stays as it was |
| `quality.js` | Graphics (the kit's selector, `k.graphics`, kept per device: Auto, Low, Medium, High, Ultra, Resolution on a computer) on the kit's `k.quality`: a ladder of caps on the player's options (looks, sharpness, shadows, Shaders, view), applied by `game.js` `applyOpts` |
| `textures.js` | Every texture and icon, drawn in code into one atlas; the texture packs (`PACKS`, `paintPack`) |
| `formats.js` | Save formats and the conversions from every older version (`F`: `save`, `saveSteps`, `world`, `worldSteps`); opening old worlds safely (`prepareWorld`) |
| `together.js` | Playing together online through `k.online`: the host owns the world and creatures, guests send what they do; merging shared worlds |
| `inventory.js` | Bags, stacks, crafting, wear |

## How to add things

- **A block:** `block(id, key, name, {...})` in `defs.js` with an unused id below 128, a texture painter
  `P.<key>` in `textures.js`, and a recipe if it's craftable. Special behaviour goes in `world.js` (rules) or
  `actions.js` (`interact`, `place`).
- **An item:** `item(id, key, name, {...})` in `defs.js` with an unused id from 128 up (check the list), an icon
  painter in `textures.js`, a recipe. Item flags the game already understands: `food`, `fuel`, `tool`, `armor`,
  `plants`, `throws`, `places`, `vehicle`.
- **A creature:** an entry in `MOBS` (`mobs.js`) with its box model (parts tagged `leg`, `arm`, `saddle`),
  food (`eats`), taming (`tames`, `tameAfter`, `pet`, `rideable`), drops, and add it to the spawn mix in
  `trySpawn`. Saved automatically once kept or tamed.
- **An option:** a row in `optionRows()` (`screens.js`) and a default in `DEFAULT_OPTS` (`state.js`). Options are
  saved per phone, not per world. A costly one: cap it on the lower Graphics levels in `quality.js`, and read it
  through `inEffect(S.opts)`.

- **A feature:** put it in the file of its area above, or a new file for a new area (fishing, weather, ...),
  and call it from `game.js`'s loop. Don't grow `game.js`.

## Rules specific to Cragmoor

- Multiplayer: anything that changes the world or creatures must work for a guest too. The guest sends a
  message (`T.s.send(...)`) and the host applies it in `together.js`; only the host runs creatures, crops and
  spawning. If a guest can't do something yet, show a toast saying so.
- Saves: player and world state in `save()`/`load()` (plain JSON); changed chunks in the world's store by `world.js`.
  New saved fields must load from older saves (default them). Anything more than a new field: see "Saves" below.
- Modes: Survival or Peaceful is the PLAYER's (`k.store` `playerMode`, synced to their devices; `title.js` `setMode`,
  `peacefulIn`): `S.peaceful`/`S.creative` are your own, `S.worldPeaceful` is what the world was made with (the only
  one saved in the world; Creative is the world's). Guests send their mode with `p` (`m`); the host's creatures use
  it (`mobs.js` `isPeaceful`, `isMonster`, `provoke`; `player.js` `harmPlayer`: night monsters ignore Peaceful
  players unless provoked, other creatures do a quarter of the harm). A join asks where to start (`worlds.js`
  `askJoinSpot`: next to a player, or where you left off, `joinAt` in `k.store`).
- Menus are Cragmoor's own (the kit's frame is for the START pause menu, Share and Scan): keep every label inside
  its box, and add a new page to `browser/cragmoor-menus.cjs`.
- Keep the frame rate: heavy work goes in the workers or runs once, not every frame for every block.
- To see how something looks: `node tools/cragmoor-shot.cjs <name> "<js with d = _debug>"` (server running)
  writes `tools/tests/out/shot-<name>.png`, e.g. `"d.openScreen(d.S, 'guide')"`.
- Test with `tools/tests/run.sh --changed` (or `run.sh cragmoor` for all: the `bots/cragmoor-*.mjs` files, split by area, plus the browser test), `bots/together.mjs`
  (two copies playing together), `bots/cragmoor-coop.mjs` (nothing a player has is lost), and `browser/cragmoor.cjs` and `browser/together.cjs`.

## Saves (they must survive every update)

A player may be several updates behind, and may have many worlds on the phone. Every save from any older
version must still open, and nothing may ever destroy one: an update with a bug must leave the save
untouched so the next update can open it.

What is saved, and where:

| What | Where | Version |
|---|---|---|
| **Your part of a world** (bag, place, health, goals…: `MINE` in `formats.js`) | `k.worlds.mine(id)`: a record per player in the world's store, never in `meta`, so players of a shared world don't overwrite each other (`saveWorld`, `myPart` in `worlds.js`) | `sv` |
| The world being played: player, chests, creatures, time… (`game.save()`'s JSON) | the kit's save slot, and, once the world has opened, split into its store's `meta` and your part | `F.save` (`game.saveVersion`), also written as `sv` |
| Every world on the phone | its own store, `k.worlds.store(id)` (kept and synced by the kit): `meta` (the save JSON); the list in `k.store` `worlds` | `sv` |
| Edited chunks, a shared world's change list | the world's store: `<cx>,<cz>` (`{ b, m }`, run-length coded), `changes` | `format` (`{ v }`; none = 1) |
| Kept copies | `was<v>:<key>` (before a conversion), `bad:<key>` (a chunk that couldn't be read), `meta.v<n>` (a save before conversion) | |

Versions are listed for Copy report through `dataVersions` in `game.js` (`F.save`, `F.world`). Options are per phone (`k.deviceStore`). Cragmoor never picks storage names beyond these keys: the kit does.

**Changing a saved shape**: never change how old data is read in place. In `formats.js`:

- The JSON save: bump `F.save` and add `F.saveSteps[n] = (save) => newSave` (from `n - 1` to `n`). The kit runs
  it for the save slot (`saveMigrations`), `upgradeSave()` for the other worlds and for shared copies.
- Blocks or meta (renumbering blocks, a new meta layout): bump `F.world` and add
  `F.worldSteps[n] = { chunk(blocks, meta, key), changes(list) }`. It runs when a world is opened
  (`World` → `prepareWorld`), for every saved chunk, oldest step first.
- A save step may get a whole save (the slot), or only the world's part or a player's part: touch only what's there.
- Never remove or change a shipped step: old saves still need it. Steps get plain data and must not
  depend on anything else in the game that may change later.
- Add a check to `tools/tests/bots/cragmoor-saves.mjs` for the new step with data in the old shape.

**What keeps saves safe** (keep it that way when changing `world.js`, `worlds.js` or `together.js`):

- A world is converted in memory first. Only when every chunk converted are the originals copied to
  `was<v>:`, the converted ones written and the new format recorded. A run cut off half way starts again
  from the copies. The copies are deleted after the converted world has been played for 30 seconds
  (`world.confirm()`).
- If a conversion throws, or the world is from a newer version, nothing is written: `world.failed` is set,
  the world never loads chunks or writes, and `parkWorld()` takes the player back to the worlds list with
  "… needs an update to open; it's kept safe". The world stays in the list, greyed ("Made by a newer
  Cragmoor · kept safe"); Continue skips it, Edit refuses it; picking it again (after an update) tries again.
  A save conversion that throws does the same from `switchWorld()`.
- A chunk write the phone refuses stays in memory and is retried (`World.put`); the kit shows its notice.
- A chunk record that can't be decoded (`decodeChunk` checks its length and block ids) is copied to
  `bad:` before anything can save over it, and the chunk is made fresh from the seed meanwhile. A
  database error while loading a chunk never makes it look like untouched ground.
- Playing together: the host sends its world format in `welcome`; a guest with another format leaves with
  a message, and a guest whose own copy can't be converted yet doesn't share it (`copyOf` → `kept`).
- A world's store is removed (`k.worlds.remove`) only when the world is deleted.

## Texture packs

Options → Textures (`S.opts.textures`, saved per phone): **Classic** (the 16-pixel tiles), **Detailed**
(32-pixel tiles: the main ground, stone, wood, leaves, bricks and ores have their own painters, `D.<tile>`
in `textures.js`; every other tile is drawn up from Classic with Scale2x and soft shading) and **Relief**
(Classic colours plus a height map from each pixel's brightness, `paintHeights`; `RELIEF_GLSL` in
`render.js` raises and lowers the pixels for the sun and, in `litMaterial`, for torchlight and sky light,
with Shaders on or off). A pack is painted the first time it's picked; `R.setTextures(name)` swaps the
picture of the one atlas texture, so nothing is rebuilt. HUD icons and flat item models stay Classic.

To add a pack: add its name to `PACKS` and `PACK_NAMES` and build it in `paintPack()` (same tile order,
16 tiles per row, any power-of-two tile size; art painted in code, no image files). A new block's tile
appears in every pack (Detailed draws it up from Classic unless you add a `D.<tile>` painter too).

