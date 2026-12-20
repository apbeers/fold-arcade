# Cragmoor (`games/cragmoor/`)

An endless 3D block world: digging, building, survival, farming, creatures, towns, stories, weather, and up
to four phones (or an online server) playing together. The biggest game in the arcade: read this map, then
the map of the area you'll change. Don't read whole big files; the maps say which file owns what.

## How it fits together

- **The frame:** the kit calls `game.js` (`init/update/draw/save/load`); `update` runs each feature's `tick…`
  and `draw` asks `render.js` (Three.js) for the 3D view and `screens.js` for the 2D HUD and menus.
  Shared live state is `state.js`: `S` (the game), `world`, `R` (renderer), `kk` (the kit's `k`), `T` (together).
- **The world:** `world.js` holds loaded chunks (16 × 16 × 128, block ids `Uint16Array`, meta `Uint8Array`)
  and the block rules. Unedited chunks are made from the seed by the generator of the world's **land**
  (`gen.js` → land 1–3 code, `gen/` for land 4 to 6) in the world worker (`worker.js`, which also lights and
  meshes them: `mesh.js`); edited chunks are saved to `k.db`.
- **A world is made from a recipe** (`recipe.js`, JSON): its land settings (`gen`), places, creatures, rules,
  story, weather. The world maker (`maker.js`) writes recipes from a player's words with the on-phone model.
- **Saving:** `game.save()` is plain JSON; each feature declares its own fields with `saved(key, …)` in its own
  file (`saved.js`). Old saves are converted by `formats.js`.
- **Together:** the host runs the world, creatures, crops and spawning; guests send what they do and the host
  applies it (`together.js`). The online server runs this same code headless in Node (`dedicated.js`).

## Rules (NEVER / MUST)

- **NEVER change old land output.** Unedited chunks are rebuilt from the seed every time, so a world must be
  built byte for byte by the generator it was made with (hash pins in `bots/cragmoor-biomes.mjs`,
  `cragmoor-eras.mjs`, `cragmoor-giants.mjs`, `cragmoor-realms.mjs`, `cragmoor-landpins.mjs`). Any change to
  generated output goes behind a **new land version**: land 6 is the newest shipped land, so the next is **7**
  (pin 6's hashes first). Read `docs/lands.md`.
- **Saves MUST survive every update**: a save from any older version still opens, nothing ever destroys one.
  A changed saved shape bumps `F.save` with a step in `formats.js`; never change or remove a shipped step,
  never rename a saved key or a shipped id. Read `docs/saves.md`.
- **Every world feature MUST be configurable from the recipe and the world maker**: a recipe section in
  `recipe/sections/` (with its "on an existing world" class), so Create, Describe… and the chat can set it.
  A world without the new setting is exactly as before (default `gen` byte for byte).
- **Multiplayer:** anything that changes the world or creatures works for a guest too (the guest sends a
  message, the host applies it), or shows a toast saying it can't yet.
- **Every hit on a player goes through `harmPlayer(p, amount, source, k)`** (`player.js`): it spares Peaceful
  players from monsters and softens everything else for them. Modes are per player (`playerMode`).
- **Node-safe:** `game.js` and all it imports load in Node (no DOM at import time): the online server and
  the bots run it.
- **Frame rate:** heavy work goes to the workers or is spread over frames, never every frame for every block.
- **Never grow `game.js`**: a feature lives in its own file (or folder) and registers itself (below).
- **Performance:** every system that runs each frame registers with the scheduler (`system()` in
  `sched.js`, from its own file: a name, an order, a budget in ms, `defer` if it may wait a frame), keeps
  to its budget (work in slices: stop when `left()` is spent, carry the queue over) and adds its numbers
  to the perf tests (`bots/cragmoor-perf.mjs`, `browser/cragmoor-perf.cjs`), which fail on regressions.
  Caps by device tier: `limits()`. Far from every player, creatures think every 2nd or 4th step
  (`farTiers` in `mobs.js`); pure planning (a realm's plan) is made ahead in the world worker
  (`world.planAhead`). Heavy pure work over the blocks is a job of the simulation worker (`sim/`, below:
  `world.sim.run(kind, args, cb)`, the answer applied through `world.set`); in Node it runs in-process.

## Areas

| Area | Map (read it before changing the area) | Test while working |
|---|---|---|
| World generation: lands, places, towns, realms, giants | [`gen/AGENTS.md`](gen/AGENTS.md) | `tools/tests/run.sh --area cragmoor-gen` |
| Eras (the peoples land 4 to 6 towns are built in) | [`eras/README.md`](eras/README.md) | `run.sh cragmoor-eras` |
| World recipes, the world maker, the chat maker | [`recipe/AGENTS.md`](recipe/AGENTS.md) | `run.sh recipes maker chat` |
| Stories, books, the story engine | [`stories/README.md`](stories/README.md) | `run.sh cragmoor-story cragmoor-siege` |
| Creatures, villagers, pets, bosses | [`mobs/README.md`](mobs/README.md) | `run.sh --area cragmoor-play` |
| 3D view, meshes, textures, distant land, shaders | [`render/AGENTS.md`](render/AGENTS.md) | `run.sh browser/cragmoor textures farland` |
| Weather: clouds, fronts, systems, sounds, the weather on you | [`weather/AGENTS.md`](weather/AGENTS.md) | `run.sh cragmoor-weather cragmoor-skies cragmoor-wonders` |
| Pastimes: waystones and travel, noticeboards and bounties, cooking and orchards, skills | [`pastimes/AGENTS.md`](pastimes/AGENTS.md) | `run.sh --area cragmoor-pastimes` |
| Menus, HUD, Options, Guide, keyboard and mouse | [`title/AGENTS.md`](title/AGENTS.md) | `run.sh --area cragmoor-ui` |
| Saves, worlds, sharing | `docs/saves.md` | `run.sh --area cragmoor-saves` |
| Playing together, online servers | `docs/online.md`, `docs/multiplayer.md` (repo root) | `run.sh --area multiplayer` |
| The core and the features below | this file | `run.sh --area cragmoor-play` |

Areas are independent enough for agents to work on them in parallel (`docs/parallel-work.md` at the root).

## Core files

<!-- filemap: . game.js state.js saved.js formats.js defs.js inventory.js physics.js world.js worlds.js share.js together.js online.js dedicated.js sounds.js ambient.js sched.js systems.js perfreport.js -->
| File | What it is |
|---|---|
| `ambient.js` | The sound of the world. Music that follows the mood (title, day, night, caves; made by the kit's k.music), wind that rises with height and the weather's wind, water… |
| `dedicated.js` | The always-on host of an online server (docs/online.md). |
| `defs.js` | Everything Cragmoor is made of: blocks, items, tools, armor and crafting recipes. |
| `formats.js` | Save formats, and the conversions that bring old saves and worlds up to date. |
| `game.js` | An endless block world to explore, dig, build in and survive. |
| `inventory.js` | Carrying things: the bag (36 slots, the first 9 are the hotbar), the 4 armor slots, chests, and crafting. |
| `online.js` | Online servers (docs/online.md): creating a server, joining one (scan its QR code or type its id), and the screen of rows over the game (in play: the Worlds tab's… |
| `perfreport.js` | The Performance report (the pause menu → Performance report, and the kit's Settings → Copy report through k.perf.publish): what this phone is doing each frame as plain… |
| `physics.js` | Moving boxes through the block world: the player and every creature. |
| `saved.js` | The features' saved data, declared where each feature lives. |
| `sched.js` | Frame scheduler: every system the game runs each frame (creatures, villagers, fire, weather, crops…) is registered here with a name, an order, a budget in ms and… |
| `share.js` | Sharing a world with a friend: as a file (the whole world: its save, its recipe and seed, and every block you changed), or as a short world code (the recipe and seed… |
| `sounds.js` | Sound effects for actions, made by the kit's synth. |
| `state.js` | Shared state of the running game: the save (S), the world, the renderer, the kit, playing together; and the small helpers everything uses. |
| `systems.js` | The game's own systems, in the order they run each frame (sched.js runs and times them): first the 'frame' systems every phone runs (you burning, fishing, arrows, the… |
| `together.js` | Playing Cragmoor together: one phone hosts its world, up to three more join it (paired with QR codes through the kit's k.net.session). |
| `world.js` | The world on the main thread: the loaded chunks, reading and changing blocks, loading and unloading around the player, saving edited chunks, and the slow world rules… |
| `worlds.js` | Worlds on this phone: starting and stopping one, the list of worlds, shared worlds (copies on every phone, merged when they meet). |
<!-- /filemap -->

## The simulation worker (`sim/`)

Jobs over the loaded blocks off the main thread (leaves withering, walking routes, packing chunks for
saves). The worker sees the loaded chunks in shared memory when the page is cross-origin isolated, else
through copies kept current change by change; in Node (bots, the online server) the same jobs run
in-process. A job returns plain data; the main thread applies it through the world's own paths. Its load
shows in k.perf ("sim"). Also here: distance tiers for the world's slow work (`tiers.js`: crops and fires far
from every player in bigger, rarer steps) and what each guest hears when playing together (`relevance.js`).
Tests: `bots/cragmoor-sim.mjs` (tiers on and off give the same days), `browser/cragmoor-sim.cjs`.

<!-- filemap: sim -->
| File | What it is |
|---|---|
| `sim/jobs.js` | The simulation's jobs: pure work over the blocks (a reader with get(x, y, z) -> id, -1 where nothing is loaded, and getMeta), run in the simulation worker… |
| `sim/link.js` | The main thread's end of the simulation worker (sim/worker.js): world.js keeps it told which chunks are loaded and sends it jobs (sim/jobs.js: leaves withering, walking… |
| `sim/relevance.js` | What each guest needs to hear, playing together (together.js): the host sends every guest the creatures near them and the block changes in the ground they have loaded,… |
| `sim/rle.js` | Run-length coding of a chunk's blocks and meta for saves (pure, no imports: world.js and the simulation worker use it). |
| `sim/routes.js` | Walking routes for creatures that know where they're going (villagers going home or back to the square, pets going home or to where they were told to stay). |
| `sim/tiers.js` | Distance tiers for the world's slow work: what's far from every player (all of them, when playing together: each one's surroundings get full detail) is summarised,… |
| `sim/view.js` | The simulation worker's view of the loaded chunks (pure): the same reads as the world (get, getMeta: -1 where nothing is loaded, mantle under the world, air over it). |
| `sim/worker.js` | The simulation worker: heavy pure work over the loaded world, off the main thread (sim/jobs.js has the jobs, sim/link.js is its other end). |
<!-- /filemap -->

## Changing a made world (`edit/`)

The Change this world screen (pause menu → Change this world…, title → Edit → Change…), the chat's
Change world mode, and History (undo). A change is a new **revision** of the recipe (`edits` in the save):
`live` fields apply at once; `new-land` fields (only chunk-local land settings, `LOCAL_KEYS` in
`worldgen.js`) start a new **land revision**, and each 8-chunk region is pinned to the revision it was first
made with, so made land never changes (`world.localAt` → the gen job's `local`). Tests:
`bots/cragmoor-edit-world.mjs`, `browser/cragmoor-edit-world.cjs`.

<!-- filemap: edit -->
| File | What it is |
|---|---|
| `edit/change.js` | Changing a world already made: what a change means, in a player's words, and making it. |
| `edit/chat.js` | Changing a world by talking: the helper chat's "Change world" tab (k.chat.addMode), while a world is played (the host's, or your own) or open on Change this world's… |
| `edit/history.js` | Changing a world already made, the record (saved with the world as `edits`, world scope): the recipe's revisions (for going back), and which settings each region of… |
| `edit/index.js` | Changing a world already made (the feature's front door: game.js registers it from here). |
| `edit/screen.js` | The Change this world screen (screens.js ownScreen 'world'): from the pause menu (the world being played) or the main menu's Edit World (a world on the phone). |
| `edit/sync.js` | Changing a world, playing together (together.js T.extra): the host's change goes to every guest at once ('edits': the recipe and the whole record, edit/history.js), and… |
| `edit/target.js` | Changing a world: which world. |
<!-- /filemap -->

## Features (one file each, called from `game.js`'s loop)

<!-- filemap: . player.js actions.js farm.js fishing.js combat.js fire.js weather.js climate.js seasons.js beach.js museum.js daily.js quests.js brews.js enchant.js decor.js furniture.js collect.js switches.js geysers.js places.js goals.js talk/ towns/ community/ -->
| File | What it is |
|---|---|
| `actions.js` | What the player does to blocks: break, place, use (doors, chests, beds, crops...), eat, till. |
| `beach.js` | Beachcombing and digging. |
| `brews.js` | Brews (item 252, the kind in dmg: collect.js BREWS), brewed at a Cooking Pot or found in witches' huts and other places, and hot springs (an explore.js small place): -… |
| `climate.js` | Climates, weather kinds and seasons, as plain data and sums (pure: no game state, so it loads anywhere: the game, the world worker, Node bots, recipe.js for the schema). |
| `collect.js` | Things to collect, as data (pure, no imports: defs.js, furniture.js, the world worker and the tests read it). |
| `combat.js` | The bow and the shield. Hold X with a bow to draw it, let go to shoot (a tap shoots a quick, weak arrow); arrows fly, drop, hit creatures and stick in blocks, where you… |
| `daily.js` | Things that come round each day. |
| `decor.js` | Decorating, in play. Placing furniture facing you, sitting on chairs, sofas, stools and benches, changing a frame's painting, and putting things on show in item frames,… |
| `enchant.js` | Enchanting: at an Enchanting Table (block 124: found at the top of wizards' towers, or made at a workbench) a tool, weapon or piece of armor in your bag takes ONE… |
| `farm.js` | Things that grow and lie about: crops, saplings and bushes (growers), leaves withering, eggs, loose items on the ground; tilled soil getting wet or drying out,… |
| `fire.js` | Fire. It burns on what burns (`burn` in defs.js: wood, leaves, wool, hay, furniture, plants...), spreads to what's beside it, and burns out, leaving charred wood (block… |
| `fishing.js` | Fishing. Hold a rod and press X to cast; when the float bobs under, press X again to reel in. What bites depends on where you fish (biome, deep water, from a boat) and… |
| `furniture.js` | Furniture and decorations, as small box models. |
| `geysers.js` | Land 3's living wonders, near you only. |
| `goals.js` | Goals for new players: a short path through the game, from the first log to the Cragmaw. |
| `museum.js` | Museums (sites.js builds them: a stone hall with a glass case for every entry of the collection book) and their curators. |
| `places.js` | Discovering places: when you come near a place sites.js made (a village, a mine, a lighthouse...), its name shows across the screen and it goes on your map (S.found,… |
| `player.js` | The player each step: looking, moving, jumping, swimming, mining, using; health, hunger, damage, death and respawn. |
| `quests.js` | Villager quests: talk to a villager (the trade screen) and they sometimes have a task for you, one a day each: - find: "Find <a place near here> and tell me about it":… |
| `seasons.js` | Seasons. Spring, summer, autumn and winter come round on the Cragmoor year (by default 7 days each, 28 days a year: daily.js YEAR), or as the world's recipe says… |
| `switches.js` | Levers, buttons and pressure plates: while one is on, every door and fence gate within 2 blocks of it stands open; when the last one near a door goes off, the door… |
| `weather.js` | Weather. Sunny, partly cloudy and overcast days, morning mist and sea fog, drizzle, rain and thunderstorms, snow flurries, snow and blizzards, hail and sleet,… |
| `community/` | Community (games/cragmoor/community/): what players build together with the world's people. |
| `talk/` | Villagers' talk (games/cragmoor/talk/): villagers who know what happens in the world and talk about it. |
| `towns/` | Living towns (games/cragmoor/towns/): villages, towns and cities that live and change. |
<!-- /filemap -->

## To add…

Registries: a feature **adds a file** to a folder instead of editing a shared list. Each has an `_example`
to copy and a README checklist; `node tools/precache.mjs` regenerates the folder's `index.js`.

| To add | Do this |
|---|---|
| A Guide topic (do it for anything players must learn) | copy `guide/_example.js` (topics, and Ask questions checked by `bots/manual.mjs`) |
| A recipe setting / world-maker part | copy `recipe/sections/_example.js` (`recipe/AGENTS.md`) |
| A creature or boss | copy `mobs/_example.js` (`mobs/README.md`) |
| An Options row | copy `options/_example.js` (`options/README.md`) |
| An era | `eras/README.md` |
| A story, a book, a story step | `stories/README.md` |
| A built-in recipe | a file in `recipes/` and a line in its `index.js` (`recipes/README.md`) |
| A block, item, furniture piece, collectible | `docs/ids.md` (id ranges; never renumber) |
| A feature's saved data | `saved('key', { fresh, clean, scope: 'world' \| 'player' })` in the feature's file (`saved.js`); a new key needs no save version |
| An achievement | a line in `games/games.js` (the kit shows it) and its check: a goal in `goals.js` or `feat(id, done)` from the feature's file (like `fire.js`) |
| A feature | a new file, its `tick…` called from `game.js`; its saved data, Options row, Guide topic and recipe section in the registries above |

To see how something looks: `node tools/cragmoor-shot.cjs <name> "<js with d = _debug>"` (server running)
writes `tools/tests/out/shot-<name>.png`, e.g. `"d.openScreen(d.S, 'guide')"`. Bots play land 3 and land 4's
ground by default (`LAND` in `tools/tests/lib/cragmoor.mjs`); `CRAG_LAND=1` (2, 4, 5) runs them on another
land (`docs/testing.md`).
