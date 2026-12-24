# Cragmoor (`games/cragmoor/`)

An endless block world: dig, build, survive, farm, tame, alone or with friends in one world. The biggest game here. The
owner wants it simple and polished: a solid core loop, few options, smooth on a phone. Prefer making what is there feel
better over adding a thing.

## The shape of it

- `game.js` is the entry and the loop. Keep it thin: a feature lives in the file of its area, or a new one.
- `state.js` holds what every file shares: `S` (the game), `world`, `R` (renderer), `kk` (the kit's `k`), `T` (together).
  Replace them only with `setS`, `setWorld`…, or other files keep the old one.
- **The world:** `defs.js` (every block, item, recipe) → `gen.js` and `structures.js` (made from the seed) → `world.js` (live
  chunks, block rules, saving) → `mesh.js` in `worker.js` (light, faces) → `render.js`, `atmos.js`, `post.js` (the picture).
  Only what players changed is saved; the rest is made again from the seed. So **changing `gen.js` changes the untouched
  land of worlds people already have**, with a seam where they have built.
- **Playing:** `player.js` (moving, hunger, harm), `actions.js` (mining, using, placing), `inventory.js`, `mobs.js` and
  `creatures.js`, `farm.js`, `bucket.js`, `fishing.js`, `combat.js`, `wake.js` (after dying), `switches.js`, `wool.js`.
- **Weather:** `weather.js` decides it. Settled snow (`settle.js`) is not a block: it is worked out from the weather and
  the place, so it costs two saved numbers and nothing over the network.
- **Screens:** `title.js` (main menu), `screens.js` (HUD, bag, craft, map, options), `guide.js`, `goals.js`. Drawn by Cragmoor,
  not the kit's menu frame, for its slots and dragging. `desktop.js` has the keys on a computer.
- **Worlds and playing together:** `worlds.js` (starting, opening, parking a world), `together.js` (host and guests),
  `formats.js` (save versions).
- **Graphics levels:** `quality.js` says what each lower level leaves out. How it looks is never an option of its own: it
  belongs to a level, so Auto can keep the game smooth.

## Adding things

- **A block:** `block(...)` in `defs.js` with an unused id below 128, a painter `P.<key>` in `textures.js`, a recipe if it is
  made. What it does: `world.js` (rules) or `actions.js`. Its steps' sound: its material in `sounds.js`.
- **An item:** `item(...)`, an unused id from 128. **Never use an id in `RETIRED_ITEMS` again:** old bags still hold them.
- **A creature:** an entry in `MOBS` (`mobs.js`), and the spawn mix in `trySpawn`.
- **An option:** `optionRows()` in `screens.js` and `DEFAULT_OPTS` in `state.js`. Kept per phone. Think twice: one good fixed
  behaviour beats a choice.
- **Anything a player must learn:** a topic in `guide.js`. (Cragmoor keeps its Guide; no other game has one.)

## Rules, and why

- **Everything must work for a guest too.** Only the host runs creatures, crops, weather and spawning; a guest sends
  what it did (`T.s.send`) and the host applies it in `together.js`. If a guest can't do something, say so with a toast.
  Phones on an older version may be in the same world: accept the old message as well.
- **Saves:** read `SAVES.md` before changing what is saved. A new field defaults when it's missing; anything more is a
  step in `formats.js`.
- **Nothing a player earned disappears.** Hand things over with `stow` (`farm.js`), not `give`: what doesn't fit lands at
  their feet.
- **Peaceful is the player's own, Creative is the world's.** In one world a peaceful player and a surviving one stand side by
  side; ask `mobs.js` `isPeaceful` about the player, never about the world.
- **The frame budget is tight.** Heavy work goes to the workers or runs once, never over every block every frame. With Shaders
  off the picture must not change when you add a look (`games/cragmoor/tests/slow/looks.cjs` compares pixels).
- **Labels stay inside their boxes:** a new screen joins `games/cragmoor/tests/menus.cjs`.

## Trying it

- `tools/tests/run.sh --changed` picks the right part of a long list; `run.sh cragmoor` runs all of it.
- To see something: `node games/cragmoor/tests/tools/shot.cjs <name> "<js, with d = _debug>"`, for example
  `"d.openScreen(d.S, 'guide')"` (`tools/test-server.sh start` first), writes `tools/tests/out/shot-<name>.png`.
- `node games/cragmoor/tests/tools/renderbench.cjs <label>` measures fixed views; `--diff A B` compares them.
