# Tests

Automated checks for the kit and the games. How to run them and when: `docs/testing.md`.

```sh
tools/tests/run.sh --changed       # what your change needs, each with why (this branch + uncommitted files)
tools/tests/run.sh --gate <base>   # what must pass before a deploy: its bots and a short browser smoke (GATE in map.mjs)
tools/tests/run.sh --area kit      # one part's files (--area list)
npm test                           # everything, in parallel (only when --changed says shared core changed)
tools/tests/run.sh bots            # game bots only: plain Node, no browser (browser: the browser tests)
tools/tests/run.sh cragmoor        # every file whose name contains "cragmoor" (several names at once too)
JOBS=2 REPEAT=5 VERBOSE=1 TEST_SEED=random tools/tests/run.sh knockabout  # fewer at once, again and again, every PASS line, new random numbers
tools/tests/run.sh server          # the platform server's tests (pytest via uv; in "all" when uv is installed)
```

Which tests a path needs is `map.mjs`: a game's own tests are found by name (`<id>`, `<id>-*`) and by what they
load; the tests that go through every game (`browser/screens`, `browser/saves`, `bots/monkey`, `bots/manual`) take
the list from `games/games.js` (`lib/games.mjs`) and run narrowed to the changed games (`FOLD_GAMES`); a big game's
files can each name the tests they need (`PARTS`; a file not listed runs all the game's tests); a kit module's contract tests are
`bots/kit-<module>.mjs` plus those listed in `KIT`, and the games that use it get a smoke run. `bots/testmap.mjs`
fails when a test is reachable from no change, a file has no rule, or the map names a test that's gone.

`run.sh` starts a server of its own for browser tests (this checkout, a free port). Each file prints
`PASS`/`FAIL` lines, so one can be run by hand: `tools/test-server.sh start`, then
`node tools/tests/browser/layout.cjs`.

Headless Chromium and Playwright come preinstalled in Claude Code cloud sessions. Elsewhere:
`npm i -D playwright && npx playwright install chromium`.

## What's covered

| File | Checks |
|---|---|
| `bots/kit-input.mjs`, `kit-layout.mjs`, `kit-ui.mjs`, `kit-session.mjs`, `kit-lockstep.mjs` | Contract tests of kit modules, in plain Node and under a second each: buttons, taps, sticks, remapping and the pointer, the keys a game and the player choose (kept, reset), the key hint, mouse speed and Invert mouse; the layout of every screen (Duo open and closed, a plain phone, sideways, a controller, a calibrated crease); HUD, panels and menus beside the status bar; sessions (join, messages to all and to one, leaving, Smooth) on the kit's rooms; lockstep over a laggy link (identical frames, desync caught). `lib/fakenet.mjs` is the fake link, `lib/fakecloud.mjs` rooms held in memory |
| `bots/testmap.mjs` | `map.mjs` is complete and true: every test reachable from a change, every file and kit module with a rule, every named test present, every game with tests |
| `bots/monkey.mjs` | Every 2D game but Cragmoor: four minutes each of random buttons, sticks and taps, calling update and draw (a stand-in canvas) every frame. No errors, no NaN in the game's state, and saves taken along the way load back (`MONKEY_SECS`, `MONKEY_SEED` for longer or other runs) |
| `bots/snake.mjs` | Snake: a bot chases apples (score, growth, speed-up), the wall ends the game, game over submits the score and A plays again, saves resume and a save with no snake is refused, a completely full field ends the game cleanly |
| `bots/breakout.mjs` | Breakout: a bot follows the ball and clears levels (Clean Sweep, Deep Wall at level 5), the ball never escapes or goes flat, combos build, a missed ball costs a life, game over submits the score, saves resume with the ball on the paddle |
| `bots/trucks.mjs` | Mud Monster: a bot drives all 4 stages at upgrade levels 0, 2 and 5. Each must finish with no wrecks. The truck must hop over Dusty Hills bumps, jump coins must be reachable, and flips must score |
| `bots/karts.mjs` | Kart Rally (the race code shared with 3D): roads never overlap, no kart stalls, you finish 3 laps with the computer karts close behind |
| `bots/cragmoor-*.mjs` | Cragmoor, in files that run at once (`world`, `play`, `modes`, `farm`, `animals`; helpers in `lib/cragmoor.mjs`): world generation (deterministic, fast, caves, ores, trees, water), light flood fill and meshing, every recipe reachable, then the game: walking, digging, placing, falling, hunger, eating, fighting, death and respawn, falling sand, doors, water flow, drowning, save and load, tapping the screen's menus (and outside them to close), Invert look off by default, Creative and Peaceful modes, farming (crops, fences, breeding, eggs), pigs, dogs and cats that bite back when hit and can be tamed to follow you and defend you, taming, saddling and riding a horse, boats floating and rowing, leaves withering into saplings and crabapples; `retired`: what the simpler Cragmoor no longer has, converted in old worlds and shared ones |
| `bots/cragmoor-coop.mjs` | Cragmoor loses nothing: a full bag leaves the rest on the ground (alone and as a guest), unopened chests keep their loot, dying on a horse, the world going on while the host is dead, goals after rejoining, stacks after a host change, a host back from a lost connection |
| `bots/rivet.mjs` | Rivet Raid: each mechanic (moving, aiming, guns, grenades, knife, captives, pickups, the Strider), the same seed replaying identically, save round-trip and a broken save refused, random play on every mission without errors, and a run through all three missions and bosses |
| `bots/knockabout.mjs` | Knockabout: hard CPU matches finish with KOs and no fighter dominates, 4-fighter matches on every stage, the match is deterministic, two fake phones over a laggy link (through `kit/lockstep.js`) play the identical match frame by frame, smash attacks, shields, ledges, Wisp's three jumps, and the menus |
| `bots/kit-vault.mjs` | The storage layer (`kit/vault.js`): names, small and big stores, per-device stores never queued for upload, tombstones, batched writes, reads answered from the write queue, a stuck connection torn down and the read retried, a dead database giving `StorageTimeout`, the status |
| `bots/kit-vault-sync.mjs` | Cloud sync against the real platform server run locally (`lib/platform-server.mjs`, uv): offline write then sync, two devices converging, a conflict, offline for long then reconnect, a server down or slow never holds up a save or a load, per-device keys never uploaded, worlds as their own stores, the player API |
| `browser/home-header.cjs` | The home screen's header from 320 px to a computer, with larger text and safe areas: every button whole, none overlapping, 44 px to tap, in a row under the title on narrow screens. Screenshots `out/header-*.png` |
| `bots/kit-codes.mjs`, `bots/kit-people.mjs` | Codes and people (`kit/codes.js`, `qr.js`, `people.js`) against the local platform server: the word count tells a code's kind, links (`#p=`, `#f=`, `#w=`), QR round trip (make, read the picture, same code), a friend's code adding at once, one confirm card for the others (and a warning when signed in as someone else), signing in, an invite's code and New code, only owners share, friends added by playing, removed, hidden, ask to join and its answer |
| `bots/kit-duo.mjs` | Two phones linked (`kit/duo.js`) against the real server: both pick the same input delay and stay in step through the relay, leaving is noticed, a wrong code and no connection say so plainly; then Knockabout's Play a friend over it |
| `bots/kit-together.mjs` | The play together screens (`kit/together.js`): invite, join, the lobby, starting, a dropped connection, leaving, "you're alone here", the host leaving, cancelling, every error in plain words |
| `browser/people.cjs` | On the open Duo, the outer screen and a computer: the first launch's hello, the empty friends strip, the save status dot, Scan (typed box; not a code; a picture: blank, other QR; an old friend code; a private code's warning; an invite typed or from a picture goes straight in, as a link asks once), a friend online with Join, a friend's ask with Yes / No, Settings → Your player, Scan code in a pause menu. Screenshots `out/people-*.png` |
| `browser/scan-join.cjs` | On a phone that never opened the arcade, a camera (a stand-in stream) sees a friend's invite: no taps to playing in Cragmoor (friend there, and nobody there) and in Kart Rally's lobby, with the game's download shown; and each problem's sentence. Screenshots `out/scan-*.png` |
| `browser/launch-join.cjs` | A friend's Join or a scanned invite opens Kart Rally and a game straight from `npm run new` on the lobby, though a game of your own was in progress; leaving gives it back |
| `browser/cloud-trouble.cjs` | Signed out from another phone, and online storage full: what Settings, the pause menu and the status dot say, and getting back to synced |
| `browser/share-world.cjs`, `share-world-computer.cjs` | Cragmoor online: Invite in your own world (the code, people, New code), the world's picture taken as it saves (of the world, not a blank frame; Cragmoor drawn only for pictures and screenshots), Select World on the kit's worlds screen (your world's picture, a friend's world with who's playing, the synced line, ⋯ Play / Share / Edit / Delete or Leave), Multiplayer → Join a friend. Screenshots `out/share-*.png` |
| `bots/kit-migrate.mjs` | The migration runner (`kit/migrate.js`) and version table (`kit/versions.js`): scripts run in order and once, recorded; a failure stops the rest, is reported and retried; the cloud waits; every kind of record has a readable version |
| `bots/kit-migrate-legacy.mjs` | The one-time import of pre-vault data, from a fake old phone built from the old key shapes: the old Cragmoor world opens and plays, scores, settings, favourites carry over, nothing old is touched, a second run adds nothing, a failure is retried, no old data is unaffected (delete with the script) |
| `browser/migrate.cjs` | The same in a real browser's localStorage and IndexedDB: the old world opens, a second launch imports nothing, a phone with nothing old is unaffected |
| `bots/storage-only.mjs` | No file but `kit/vault.js` and `kit/vault-cloud.js` (and, read only, the one-time import of older data) touches localStorage, sessionStorage, IndexedDB or the server's save and sync endpoints |
| `bots/storage.mjs` | Saves that fail: a refused write is reported (Copy report), the newest save kept in memory, the last good one untouched, and the waiting writes land once there is room; a game open read only writes nothing; a Cragmoor chunk the phone refuses is kept and retried (a newer write wins) |
| `bots/together.mjs` | Cragmoor played together: two copies of the game (each with an in-memory `k.db`) joined through the kit's rooms over an in-memory server (`lib/fakecloud.mjs`). The guest joins next to the host and sees what was built before; blocks both ways; each sees the other; the host's time, creatures (which hurt the guest, and whose drops the guest's hits earn) and chests; only the host changes the mode. Then the shared world as copies: the guest's phone keeps it and their own world, both play apart, the guest switches worlds, and meeting again merges them (the host's copy wins where both changed a block; chest changes merge); the guest can host it instead; a world can be deleted. The other phone takes the world over when the host leaves or vanishes; worlds open again from the main menu after a game together, and a join that never finishes never leaves the menu thinking you're still connected |
| `browser/rivet-duo.cjs` | Two Duo pages (real server): host and join Rivet Raid with a code, play mission 1 in step, and one going away returns the other to the title with a message |
| `browser/together.cjs` | Two Cragmoor pages (real server): one puts its world online, the other joins with its code; each sees the other's block and the other player; the Players tab; the guest leaves with the world saved and opens their own again; the host stays online, then opens the world from the menu |
| `browser/cragmoor-together.cjs` | Two Cragmoor pages (real server): a refused host claim says the phone isn’t online; a friend joins by invite code and each sees the other’s figure in the screen’s pixels; alone in a friend’s world says its owner isn’t there. Screenshots `out/seen-*.png` |
| `browser/cragmoor.cjs` | Cragmoor's controls, every way to play, on one world in one page (software WebGL): the world loads, A starts, Shaders renders through its passes; real touch (the look pad turns and mines, B dragged off looks, tapping the top screen works the bag and options, the phone's Options); a controller (stand-in gamepad: the touch controller goes, sticks walk and turn, B mines); then the page as a computer (`asComputer`): Interface size, the main menu by mouse and Enter, mouse capture (stand-in pointer lock), WASD, the mouse and Invert mouse, sneaking to an edge, mining, placing, wheel and number keys, drop, the bag by drag and drop, right-click split and shift-click, Esc closing the bag then pausing, T's Guide search taking typing without moving you, Resolution and F3. Screenshots `out/cragmoor-*.png`, `out/desktop-cragmoor-*.png` |
| `browser/cragmoor-worlds.cjs` | Cragmoor's worlds: an edited block is written on pause and survives a reload (IndexedDB); reopening shows the main menu with Continue, Singleplayer lists the world and A plays it again, the pause menu has no New game, Save and quit → Select World → Create New World → Creative (screenshots `cragmoor-main-menu.png`, `cragmoor-worlds.png`) |
| `bots/cragmoor-mesh.mjs`, `bots/cragmoor-perf.mjs` | Cragmoor's meshes: joined faces draw the same picture with fewer triangles, packed vertices, cave culling never leaves out what can be seen; time budgets for a frame, a crowd, making and meshing a chunk |
| `bots/cragmoor-looks.mjs`, `browser/cragmoor-looks.cjs`, `browser/cragmoor-looks-sky.cjs` (the sky's looks, the grade, fireflies, Graphics; run alongside, both on `lib/cragmoor-looks.cjs`), `browser/cragmoor-fog.cjs` | Cragmoor's Shaders looks: coloured light, water depth and caustics, marks, tufts, wind sway, wet ground, the moon; in the browser each effect changes the picture, costs little, Shaders off is pixel-identical, Options → Graphics caps the options; the distance fog is constant in every weather and rain leaves caves alone (pictures in `out/looks-*.png`, `out/fog-*.png`) |
| `bots/quality.mjs` | Auto graphics quality (`kit/quality.js`) on pretend frames, and Cragmoor's ladder |
| `browser/cragmoor-perf.cjs` | Cragmoor's stress scene (night storm, a crowd): frame budgets with Shaders off and on, cave culling pixel-identical with fewer triangles, the shadow map drawn only when something moved. `node tools/cragmoor-renderbench.cjs <label>` measures draw calls, triangles and frame time of fixed views (`--diff A B` compares pictures) |
| `browser/desktop.cjs` | A computer at 1440 × 900 with no touch, the kit's side with Snake: it fills the window with its keys shown across the top, Space starts it, Esc pauses, the menu by arrows, Tab, Enter, hover and clicks, Controls rebinding (kept on the computer), resizing, Settings → Keyboard and mouse (Invert mouse off at first), the home screen; a phone keeps its controller with no key hint or Controls. Every other game on a computer: `screens.cjs`. Screenshots `out/desktop-*.png` |
| `browser/layout.cjs` | Layout on an open Duo (installed app and Safari tab), the closed Duo (outer screen: game on top, controller below), sideways, a regular iPhone (upright and sideways), an iPad and a computer. Split at 476; folding mid-game saves, pauses and carries on outside; resizing without a real change doesn't redraw (no flicker) |
| `browser/storage.cjs` | Storage in a real browser: a refused `k.db` write or save shows a notice, is in Copy report and lands later; a world's save reads at once with hundreds of chunk writes queued; older versions' data doesn't get in the way; two tabs of one game: the second opens read only with Play here instead; a big save reads back after a reopen |
| `browser/saves.cjs` | Every 2D game saves on pause and resumes after a reload |
| `browser/updates.cjs` | The launch update check against a fake deploy: same version, newer version, stuck cache (no reload loop), offline. Plus Settings → Updates |
| `browser/touch.cjs` | Real touch events: A starts and drives, no text gets selected (the iOS magnifier), the pause menu works by touch |
| `browser/screens.cjs` | Every game, Kart Rally 3D and Cragmoor included (software WebGL), runs with no errors; the same page, from the title, as a computer (`asComputer`): each game but Snake and Cragmoor fills the window with no touch controller, Space moves it on, Esc goes back from its own menu, then pauses with Controls and its keys. Screenshots of title and play go to `tools/tests/out/` |
| `bots/manual.mjs` | Every game ships `manual.js` with the right shape; the Guide's search finds the answering page first for a few questions per game and for the arcade's own pages, as you type, for whole questions |
| `browser/manual.cjs` | The pause menu's Guide: opens, moves by controller keys, searches (offline too, the arcade's pages included) and closes (B, ✕, Escape) |
| `browser/kit-crash.cjs` | A game that throws at start, in every step or picture, or whose code won't load: Start fresh for a save it breaks with every time; a page with Try again and Home, noted once, the last save kept; one bad step doesn't stop it |
| `bots/kit-offline.mjs`, `bots/kit-retired.mjs` | A failed download carries on from what it had (kit/offline.js); the removed Ask helper's model is cleared once, nothing else touched (kit/retired.js) |

## How they work

- **Bots** (`lib/kit-stub.mjs`) load a game module in Node with a stub kit. The bot
  presses buttons by setting `ctl.held` and `ctl.x`, calls `game.update(1/60, k)`, and
  reads the game's state through its `_debug` export.
- **Browser tests** (`lib/browser.cjs`) fake an open iPhone Duo in Chromium. The viewport
  is 669×951 and the screen reports 466×678 at 3×, which is how the kit recognises the Duo.
  `{ standalone: true, inner: 869 }` adds the installed-app quirks.
- **Keeping them quick** (software WebGL draws a frame in most of a second of a CPU core, and the suite runs side
  by side): pure logic (keys, maths, formats) goes in a bot, not a browser; a browser test opens each game once
  and checks everything it needs there (`asComputer(p)` turns the same page into a computer's and back: no second
  page to play on a computer); Cragmoor tests that check what the game does, not how it looks, draw the 3D view
  only for their screenshots (`draws: 'asked'`, then `draw3d(p)`); wait on what a step should bring (`until`,
  `frame`), never a fixed time; a file that grows long is split by subject so the runner can run its parts at once.
  A computer's game with mouse look gets a stand-in pointer lock (`cragmoor.cjs`, `share-world.cjs`): headless
  Chromium's own, once it captures, leaves the page a few frames a second for many seconds.

## Adding a game or a test

- Export `_debug` with the game's state so a bot can read it.
- The smoke tests find the game by its line in `games/games.js`: nothing to add. `npm run new` gives a game that
  passes them as it stands (`bots/new-game.mjs`, `browser/new-game.cjs`).
- Name a game's tests after it (`bots/<id>.mjs`, `bots/<id>-<feature>.mjs`) and a kit module's after it
  (`bots/kit-<module>.mjs`): `--changed` finds them by name. Anything else gets a line in `map.mjs`.
- If the game has physics or AI worth checking, copy `bots/karts.mjs` as a starting point.
