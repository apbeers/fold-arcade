# Tests

Automated checks for the kit and the games. Run them before pushing anything that
touches `kit/` or a game.

```sh
npm test                           # everything, in parallel, slowest files first (once before pushing)
tools/tests/run.sh --area kit      # the files that matter for one part (table below), while building
tools/tests/run.sh bots            # game bots only: plain Node, no browser
tools/tests/run.sh browser         # browser tests only
tools/tests/run.sh cragmoor        # every file whose name contains "cragmoor"
tools/tests/run.sh rivet layout    # several at once
JOBS=2 tools/tests/run.sh          # a fixed number at once (default: by the free CPUs)
VERBOSE=1 tools/tests/run.sh karts # print every PASS line too
REPEAT=5 tools/tests/run.sh siege  # each file 5 times at once: hunting a flaky check
TEST_SEED=random tools/tests/run.sh bots   # bots with other random numbers (default: the same every run)
```

Run only what your change touches: a game's own files (`run.sh <id>`) or its area, plus `run.sh browser` for kit changes.

**Sharing the machine** (agents in several worktrees at once): a run of more than 3 files queues for
`/tmp/fold-arcade-suite.lock` (it says whose run it's waiting for; `FOLD_NO_LOCK=1` skips); how many files run
at once follows the free CPUs (two per CPU that other processes leave idle, measured from `/proc`, not
counting the run's own tests and browsers; capped by free memory), and each file's 300 s limit grows with the load; a file
that fails is run again alone at the end, and the run fails only if it fails again (both outputs are shown:
"passed alone" means a check that depends on the machine's speed, to fix). `run.sh` serves this checkout on a
free port of its own. For one browser test by hand: `tools/test-server.sh start` (this worktree's own server,
on a free port; `lib/browser.cjs` finds it and refuses a server serving another checkout), then
`node tools/tests/browser/layout.cjs`. Each file finishes in under 2 minutes.

| Area (`--area`) | For changes to | Files (`run.sh --area list` shows them all) |
|---|---|---|
<<<<<<< HEAD
| `cragmoor-gen` | Cragmoor's world generation: lands, places, eras, recipes, the story's places; chunk meshes | mesh, biomes, geology, eras, giants, land1/2/4, world, places, structures, explore, sweep, recipes, farland, story, siege |
=======
| `cragmoor-gen` | Cragmoor's world generation: lands, places, eras, recipes, the story's places | biomes, geology, eras, giants, land1/2/4, world, places, structures, explore, sweep, recipes, farland, story, siege, edit-world |
>>>>>>> origin/main
| `cragmoor-play` | Cragmoor's play: creatures, farming, fire, weather, modes | animals, farm, bees, collect, combat, decor, fire, fishing, grass, goals, moves, pets, sheep, switches, weather, modes, play, photo, map |
| `cragmoor-ui` | Cragmoor's menus, chat, world maker, looks | browser cragmoor, desktop, chat, edit-world, maker, photo, textures; bots maker, modes, goals, manual |
| `cragmoor-saves` | Saves, sharing, storage | cragmoor-saves, edit-world, share, moves, recipes, saves; browser saves, backups, storage, cragmoor-share, rejoin |
| `multiplayer` | Playing together, online | together, online, twophones (bots and browser), cloudworld, cragmoor-rejoin |
| `kit` | `kit/`, the pages, offline and updates | browser layout, desktop, touch, saves, updates, storage, backups, android, arcade, manual, screens; bots files, storage, saves, manual, monkey |
| `games` | The 2D games | each game's bot, monkey, manual; browser screens, saves, arcade |
| `server` | `server/` (also `cd server && uv run pytest -q`) | bots online; browser online, cloudworld |
| `docs` | `AGENTS.md`, READMEs, `docs/`, file headers, registries | bots docs, files |
| `perf` | Speed: the scheduler, budgets, anything per frame, chunk meshes and cave culling | cragmoor-perf and cragmoor-sim (bots and browser: the simulation worker), cragmoor-mesh, farland, fire |

Headless Chromium and Playwright come preinstalled in Claude Code cloud sessions. Elsewhere:
`npm i -D playwright && npx playwright install chromium`.

## What's covered

| File | Checks |
|---|---|
| `bots/monkey.mjs` | Every 2D game but Cragmoor: four minutes each of random buttons, sticks and taps, calling update and draw (a stand-in canvas) every frame. No errors, no NaN in the game's state, and saves taken along the way load back (`MONKEY_SECS`, `MONKEY_SEED` for longer or other runs) |
| `bots/snake.mjs` | Snake: a bot chases apples (score, growth, speed-up), the wall ends the game, game over submits the score and A plays again, saves resume and a save with no snake is refused, a completely full field ends the game cleanly |
| `bots/breakout.mjs` | Breakout: a bot follows the ball and clears levels (Clean Sweep, Deep Wall at level 5), the ball never escapes or goes flat, combos build, a missed ball costs a life, game over submits the score, saves resume with the ball on the paddle |
| `bots/trucks.mjs` | Mud Monster: a bot drives all 4 stages at upgrade levels 0, 2 and 5. Each must finish with no wrecks. The truck must hop over Dusty Hills bumps, jump coins must be reachable, and flips must score |
| `bots/storage.mjs` | Storage never fails silently: a save or setting the phone refuses (storage full) is reported, kept in memory, read back and written once there's room; a save that can't be put aside isn't removed; a read-only game writes nothing; a Cragmoor chunk or change list that fails is retried until it lands, and an old retry never undoes a newer write |
| `bots/karts.mjs` | Kart Rally (the race code shared with 3D): roads never overlap, no kart stalls, you finish 3 laps with the computer karts close behind |
| `bots/cragmoor-*.mjs` | Cragmoor, in five files that run at once (`world`, `play`, `modes`, `farm`, `animals`; helpers in `lib/cragmoor.mjs`): world generation (deterministic, fast, caves, ores, trees, water), light flood fill and meshing, every recipe reachable, then the game: walking, digging, placing, falling, hunger, eating, fighting, death and respawn, falling sand, doors, water flow, drowning, save and load, tapping the screen's menus (and outside them to close), Invert look off and Auto jump on by default, Creative and Peaceful modes, farming (crops, fences, breeding, eggs), pigs, dogs and cats that bite back when hit and can be tamed to follow you and defend you, taming, saddling and riding a horse, boats floating and rowing, leaves withering into saplings and crabapples, fast forward and grow while away |
| `bots/cragmoor-land1.mjs` | The Cragmoor bots play land 3 (land 4's ground); this runs the story, places and exploring bots again on land 1 (worlds made before lands). `CRAG_LAND=1` runs every Cragmoor bot on land 1 (`docs/testing.md`) |
| `bots/cragmoor-land2.mjs` | The same three bots again on land 2 (worlds made before land 3). `CRAG_LAND=2` runs every Cragmoor bot on land 2 |
| `bots/cragmoor-land4.mjs` | The story, places, exploring, playing and structures bots on land 4 (new worlds: the eras' settlements) |
| `bots/cragmoor-realms.mjs` | Land 5's deep realms: only in land 5, every kind lit, lived in and with nothing floating or unsupported, lakes, forges, crystals, farms, rails and the way in; their chests and people; the recipe's settings (count, size, depth, hidden, kinds, folk); story places; walking in finds them and earns the achievements; land 5 chunks within 1.3 times land 4's cost; then the place bots on land 5 (`REALMS_QUICK=1` skips them) |
| `bots/cragmoor-edit-world.mjs` | Changing a world already made: a live change (the day's length, the weather) at once; a new-land change (trees, ores) leaving every chunk already made byte for byte as it was, made again from the seed too, while land made afterwards follows it; a world never changed made exactly as before; going back; locked parts refused with a reason; an old save's conversion (revision 0, its made land kept); the chat's Change world with a stand-in model (the card, Apply, Cancel, plain words without it) within the prompt budget; the host's change reaching a guest |
| `bots/cragmoor-eras.mjs` | Land 4's eras: each era complete and building in every kind of land it allows; cities with every street joined to the centre, shops with traders, furnished rooms, lamps and no two buildings alike; the light default and busier recipes; every era recipe makes a world that plays; every world made from a recipe; lands 1–3 unmoved; the world maker within budget; pirate crews and sloops; a guest building the same town |
| `bots/cragmoor-recipes.mjs` | World recipes: the JSON Schema made from the game's parts, repairing junk and broken stories, the default recipe making a light land 4 world (its settings on land 3 make land 3 byte for byte), every built-in recipe making a world that plays (rules too: no monsters, a longer day, keeping your things), a story written only as data played to its ending with a choice, and the recipe kept through save and load, a guest joining and an online server |
| `bots/cragmoor-giants.mjs` | Giant builds and huge cities (land 4): every kind (citadel, pyramid, temple, statue, wall, bridge, ship, ruins) found and built at every scale, nothing built floating (a flood from the ground through every block), a level base on solid ground, chests and no trees inside, a chunk's cost within 1.3 × round a colossal citadel and in colossal cities, land 4 without them pinned by hash, the recipe's giants and the maker's words ("a giant castle", "an enormous city") |
| `bots/cragmoor-mesh.mjs` | Chunk meshes: faces joined into bigger quads (greedy meshing) draw exactly what faces one by one drew (tile, place in it, light, shade, biome colour at every block face), with fewer triangles and packed, smaller vertices; triangles kept by section of height; each section's open sides; cave culling leaves out no section a ray from the eye meets (in a cave and on the land), skips many, and searches quickly |
| `bots/cragmoor-farland.mjs` | Distant land: far tiles' heights match the real chunks (lands 1, 3 and 4), sampling leaves generation as it was, the tiles cover the distance once with few meshes, neighbouring edges meet, a changed chunk's real heights show, and a tile samples quickly |
| `bots/cragmoor-fire.mjs` | Fire: a plank house burns down and sets the next alight but not across a stone wall, charred wood left, rain (not under a roof), water and a hit put it out, Fire spreads off keeps it where it was lit, fire and lava hurt you (gently in Peaceful, not in Creative) and water puts you out, creatures burn, flint and steel and fire charges, a guest sees and lights fires, a world saved mid-fire opens still burning, and a forest fire's cost stays within its budgets |
| `bots/cragmoor-sweep.mjs` | The bug sweep, quick (`sweep/`): four eras' towns with the fixed builders have no ladder into a ceiling, blocked or unreachable door, villager who can't walk out, town cut at a chunk border, water or lava inside, or anything in the air (burned villages too); the shipped Roman builders still show what the sweep found (old towns unmoved); the default world spawns on open ground with no errors; villagers in a played Roman world don't get stuck or fall out |
| `bots/cragmoor-photo.mjs` | Photo mode and the Photo Album: the pause menu's entries (not on the title), the HUD and hand hidden, the orbit and fly cameras (you stay put), Time and Weather as previews that leave the world's own, zoom, filters, vignette, depth haze, poses and hiding yourself, the bar by touch and buttons, the shutter, B and ✕ out; the album keeping photos with their world, browsing, the space shown, Delete asked twice, the 60-photo cap |
| `browser/cragmoor-photo.cjs` | Photo mode in a real browser: Photo mode from the kit's pause menu, the shutter keeping the drawn frame as a JPEG in IndexedDB, the album showing it, Save to phone (the kit's saveFile), Delete, the ways out |
| `bots/cragmoor-sim.mjs` | The simulation worker's jobs in-process: its copy of the world kept change for change, leaves withering (the same leaves, faster), chunks packed byte for byte, a villager walled off from home finding the way round, quick world reads; world ticks and fire far from everyone summarised (tiers on and off give the same days) |
| `browser/cragmoor-sim.cjs` | The simulation worker in a browser, copied and in shared memory (isolated): its answers match the main thread's, come back quickly and reach the Performance report; asking for a mesh copies nothing with shared memory; a broken worker falls back to the main thread |
| `bots/cragmoor-pets.mjs` | Pets: taming makes a pet yours, the menu (Sit, Stay here, Follow me, Go home to bed with and without a pet bed, on it at night), names, dye collars, food still feeding, saving (and old saves), someone else's pet, a guest's id, horses (a saddled one rides), digging treasures by the recipe's `rules.pets`, the recipe and world maker fields |
| `bots/cragmoor-share.mjs` | Sharing worlds: a world file with its builds, change list and player (or a fresh start), compressed and not, read back as a new "(shared)" world with its blocks; bad, foreign and newer files refused with nothing written; world codes for built-in and own recipes, typed with spaces, refused when wrong |
| `browser/cragmoor-share.cjs` | Sharing in a real browser: Edit → Share… → Share as a file (the kit's saveFile), World code (showCode with a QR code), Import… from a file and from a code making new worlds |
| `bots/cragmoor-weather.mjs` | Weather and seasons: the weather changes, eases, clears and is saved; each kind with its climate (sandstorms in deserts, blizzards in the cold, downpours in jungles, sleet near freezing, sea fog); a recipe's frequency, wind and climate change it; hail stings gently (never below a few hearts, not in Creative), a rainbow after rain, Options → Weather effects; seasons on the 28-day year, a fixed season holds, leaves turn and go bare, snow settles in winter and melts in spring, ponds freeze round their shores and thaw, crops follow the season; a guest gets the host's weather, an online server's host picks it; repair of junk weather and seasons, and the world maker's prompts still fit |
| `bots/cragmoor-talk.mjs` | Villagers' talk: the event log (watched from the game, capped, saved), gossip (witnesses at once, a town over a day or two, near towns by traders, far ones only big news; who told whom; the recipe's pace), bonds per player, personalities from the seed or the recipe, barks (rain, harm to a town's hen, rate limits, chattiness 0), a guest's messages checked, the recipe's talk section, and the cost a frame |
| `bots/cragmoor-talk2.mjs` | Talking with villagers: the fact sheet (and its size in the model's prompt), where-answers from the real map, every action the model may ask for checked by the game (bad places, unsafe gifts, story characters), a conversation with no model (controller, gift, Trade), a stand-in model (streaming, repairs, refusals, falling back, aborting, the recipe turning it off), the story's leads spreading and getting plainer (journal, tale-tellers, hints 0), and towns asking for help after a fire or a drought |
| `bots/cragmoor-geology.mjs` | Land 3: every wonder of nature appears and is built, the new kinds of land and of cave, rivers ending in the sea or a lake, geysers, lava and stalagmites, the wild creatures spawning in their lands, the book's Lands and Wonders sets, saving, and land 3 no slower than land 1 |
| `bots/rivet.mjs` | Rivet Raid: each mechanic (moving, aiming, guns, grenades, knife, captives, pickups, the Strider), the same seed replaying identically, save round-trip and a broken save refused, random play on every mission without errors, and a run through all three missions and bosses |
| `bots/knockabout.mjs` | Knockabout: hard CPU matches finish with KOs and no fighter dominates, 4-fighter matches on every stage, the match is deterministic, two fake phones over a laggy link (through `kit/lockstep.js`) play the identical match frame by frame, smash attacks, shields, ledges, Wisp's three jumps, and the menus |
| `bots/together.mjs` | Cragmoor played together: two copies of the game (each with an in-memory `k.db`) joined through `kit/session.js` over a fake link. The guest joins next to the host and sees what was built before; blocks both ways; each sees the other; the host's time, creatures (which hurt the guest, and whose drops the guest's hits earn) and chests; only the host changes the mode. Then the shared world as copies: the guest's phone keeps it and their own world, both play apart, the guest switches worlds, and meeting again merges them (the host's copy wins where both changed a block; chest changes merge); the guest can host it instead; a world can be deleted |
| `browser/twophones.cjs` | Two Duo pages pair for real (WebRTC through the kit's pairing screen, pasting the codes instead of scanning), pick fighters, start a Knockabout match on both, play it with the same state hashes, and notice when the other phone leaves |
| `browser/together.cjs` | Two Cragmoor pages pair over real WebRTC: the second joins the first's world, each sees the other's block and the other player, the Worlds tab lists both; the guest leaves with the world saved in IndexedDB and switches back to their own world from the Worlds tab |
| `browser/cragmoor.cjs` | Cragmoor on software WebGL with real touch: the world loads, A starts, Shaders renders through its passes (then goes off: too slow here), dragging the look pad turns, holding it still mines, tapping the top screen works the bag and options, and an edited block survives a reload (IndexedDB) |
| `browser/cragmoor-rejoin.cjs` | Opening a world again from the main menu: "Opening …" shows, a storage read that never answers (iOS after the background) is retried and the world opens, a world that can't open says why on the menu and in Settings → Copy report, turning the phone on the menu comes back to the menu (while playing it still pauses) |
| `browser/desktop.cjs` | A computer at 1440 × 900 with no touch: Snake fills the window, Esc menu, keyboard and hover in menus, Controls rebinding kept after reload, resizing, Settings → Keyboard and mouse, the home screen; Cragmoor fills the window, title by mouse and Enter, mouse capture, walking, turning, mining, placing, wheel and number keys, drop, the bag by drag and drop, right-click split and shift-click, Esc and the pause menu, typing a world name without moving. Screenshots `out/desktop-*.png` |
| `browser/layout.cjs` | Layout on an open Duo (installed app and Safari tab), the closed Duo (outer screen: game on top, controller below), sideways, a regular iPhone (upright and sideways), an iPad and a computer. Split at 476; folding mid-game saves, pauses and carries on outside; resizing without a real change doesn't redraw (no flicker) |
| `browser/cloudworld.cjs` | Worlds backed up to the cloud in parts (pretend server): off until turned on, a 7 MB world in parts by region under 2 MB each, only the changed part sent again, a run cut short carrying on, a second phone getting the world back whole with the recovery file |
| `browser/backups.cjs` | Backups: a 40 MB world backed up and put back within a memory budget (streamed), everything back whole; a world's and a game's own backups; cut-short, damaged and wrong files refused with nothing written; old single-JSON backups still restore; Settings → Storage (kept safe, space, each world) and Clean up (never the helper, saves or worlds); the Safari-tab note on iOS (once, not when installed) |
| `browser/storage.cjs` | The phone's storage: a write refused (IndexedDB or the save slot full) shows a notice and lands once there's room; old localStorage saves move to IndexedDB (read back, the old copy kept, a broken one copied aside, a move cut short done again next time); a save write cut short never loses the save before it; big saves compressed and big `k.store` values in IndexedDB; the same game in two tabs (one read only, Play here instead) |
| `browser/saves.cjs` | Every 2D game saves on pause and resumes after a reload |
| `browser/updates.cjs` | The launch update check against a fake deploy: same version, newer version, stuck cache (no reload loop), offline. Plus Settings → Updates |
| `browser/touch.cjs` | Real touch events: A starts and drives, no text gets selected (the iOS magnifier), the pause menu works by touch |
| `browser/screens.cjs` | Every game, Kart Rally 3D and Cragmoor included (software WebGL), runs with no errors. Screenshots of title and play go to `tools/tests/out/` |
| `bots/manual.mjs` | Every game ships `manual.js` with the right shape; for a few questions per game the helper's keyword ranking puts the answering section first; Cragmoor's manual is its Guide; search and the no-model answer |
| `browser/cragmoor-edit-world.cjs` | Change this world, on the Duo with touch: from the pause menu, each setting's class, a value changed with the controller and by tapping ◀▶, Review before Apply, History and going back, a fixed setting saying why, ✕ and B closing it, and a world on the phone changed from the main menu |
| `browser/cragmoor-chat.cjs` | The helper chat's sizes and a game's own chat modes (`k.chat`), through Cragmoor's Make a world tab with a stand-in model: maximized on the menus, ⤡ normal, ▾ collapsed and ⤢ back, each remembered apart for the menus and for play; X collapses, ◀▶ picks, B closes; a described world's card, Change something (with the model and by plain words without it), Cancel, Make world playing the world it showed; Ask answering in the same chat; no Make a world tab while playing |
| `browser/cragmoor-talk.cjs` | The conversation screen in a real page with a stand-in model: X on a villager opens it, 2-3 suggestions, Trade and "Say something else…" (a text box, typed words answered), ▲▼ and A, the number keys, a tap, B closes, speech bubbles over villagers |
| `browser/manual.cjs` | The pause menu's Manual and Ask: the manual opens, moves by controller keys, searches and closes (B, ✕, Escape); the helper opens, minimizes to every corner and back, answers offline from the manual with no model, streams and stops with a fake model; the background model download (fake network and GPU) resumes, shows in Settings and deletes. The real model is never downloaded or run here |

## How they work

- **Bots** (`lib/kit-stub.mjs`) load a game module in Node with a stub kit. The bot
  presses buttons by setting `ctl.held` and `ctl.x`, calls `game.update(1/60, k)`, and
  reads the game's state through its `_debug` export.
- **Browser tests** (`lib/browser.cjs`) fake an open iPhone Duo in Chromium. The viewport
  is 669×951 and the screen reports 466×678 at 3×, which is how the kit recognises the Duo.
  `{ standalone: true, inner: 869 }` adds the installed-app quirks.

## Adding a game

- Export `_debug` with the game's state so a bot can read it.
- Add the game's id to `GAMES` in `saves.cjs` and `screens.cjs`.
- If the game has physics or AI worth checking, copy `bots/karts.mjs` as a starting point.
