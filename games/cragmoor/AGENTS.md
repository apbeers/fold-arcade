# Cragmoor (`games/cragmoor/`)

An endless 3D block world: digging, building, survival, farming, animals, riding, and up to four phones
playing together. The biggest game in the arcade, so read this map before changing it.

## Files

| File | What's in it |
|---|---|
| `defs.js` | Every block (ids 1–127) and item (128–255): names, shapes, textures, hardness, drops (`dropsOf`), food, tools, armor; recipes (`RECIPES`, with stations `bench` and `forge`); sizes (`CHUNK`, `HEIGHT`, `SEA`) |
| `gen.js` | World generation from the seed: `column()` (height and biome), `generateChunk()`, caves, ores, trees, ruins; then `structures.js` |
| `world.js` | The live world: chunks loading around players, `get/set`, block rules (support, falling sand, water flow, fences joining), saving edited chunks to `k.db`, the change list for shared worlds |
| `mesh.js`, `worker.js` | Light flood-fill and chunk meshes, in web workers (or inline in Node); torches as leaning sticks, with where their flames go (`flames`, drawn by `render.js`) |
| `physics.js` | Moving boxes through blocks (`step`), collision shapes; `canHop` (what a walker may jump onto: never fences or gateways) and `gateNudge` |
| `mobs.js` | Every creature (`MOBS`): models, food, taming, AI (`updateMobs`), breeding, riding and floating, spawning, saving kept animals |
| `game.js` | The entry the kit loads: `init/update/draw/save/load`, the frame loop, time of day and fast forward, options, the `_debug` export. Keep it thin: features live in the files below |
| `state.js` | Shared live state every module imports: `S` (game state), `world`, `R` (renderer), `kk` (the kit's `k`), `T` (together); `newState`, `newPlayer`, `DEFAULT_OPTS`, `give`, `toast`. Change them only with `setS`, `setWorld`, ... |
| `player.js` | Player movement (sprint: double flick of the stick), falling, trampling, swimming, eating (hold X), hurting, dying, respawning, hunger and air |
| `actions.js` | Mining (`breakBlock`), using (`interact`), placing, eating, tilling |
| `farm.js` | Crops and growers, wet and dry tilled soil (`soilWet`, `moisten`), trampling, grass spreading back (`tickSoil`, `S.sprout`), saplings and trees, leaves withering, eggs and loose items on the ground (`dropLoose`: what you mine, mob drops, your things when you die) |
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
| `worlds.js` | Starting a world, the list of worlds on the phone, switching and deleting, merging shared worlds |
| `title.js` | Game modes (Survival, Creative, Peaceful) and the title screen |
| `sounds.js` | Every Cragmoor sound effect (`snd.<name>(k)`): steps by ground, creature calls, nature |
| `ambient.js` | Music mood (title, day, night, cave) through `k.music`, wind and water loops, birds, crickets, drips, animals calling |
| `screens.js` | HUD and the touch menus: Bag, Craft, Items (Creative), Options, Worlds, Guide; what's under the crosshair |
| `goals.js` | Goals for new players (`GOALS`: id, name, how, done-check), the HUD hint and the Guide's Goals topic |
| `guide.js` | The Guide tab's topics. **Add or update a topic whenever you add a feature players need to learn** |
| `render.js`, `atmos.js`, `post.js` | Three.js scene: chunks, creatures, items, sky and sun, shadows, the Shaders look |
| `textures.js` | Every texture and icon, drawn in code into one atlas |
| `together.js` | Playing together through `k.net.session()`: the host owns the world and creatures, guests send what they do; merging shared worlds |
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
  saved per phone, not per world.

- **A feature:** put it in the file of its area above, or a new file for a new area (fishing, weather, ...),
  and call it from `game.js`'s loop. Don't grow `game.js`.

## Rules specific to Cragmoor

- Multiplayer: anything that changes the world or creatures must work for a guest too. The guest sends a
  message (`T.s.send(...)`) and the host applies it in `together.js`; only the host runs creatures, crops and
  spawning. If a guest can't do something yet, show a toast saying so.
- Saves: player and world state in `save()`/`load()` (plain JSON); changed chunks in `k.db` by `world.js`.
  New saved fields must load from older saves (default them).
- Keep the frame rate: heavy work goes in the workers or runs once, not every frame for every block.
- To see how something looks: `node tools/cragmoor-shot.cjs <name> "<js with d = _debug>"` (server running)
  writes `tools/tests/out/shot-<name>.png`, e.g. `"d.openScreen(d.S, 'guide')"`.
- Test with `tools/tests/run.sh cragmoor` (the `bots/cragmoor-*.mjs` files, split by area, plus the browser test), `bots/together.mjs`
  (two copies playing together), and `browser/cragmoor.cjs` and `browser/together.cjs`.
