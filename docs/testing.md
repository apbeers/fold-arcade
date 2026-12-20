# Tests, the test server and deploys

How to run the tests and the areas are in `tools/tests/README.md`; what each test file checks, in the maps
generated from their headers: `tools/tests/bots/README.md`, `tools/tests/browser/README.md`. A new test file
writes its header comment (what it checks); its row follows (`node tools/precache.mjs`).

## Running tests

- **The full suite only through `run.sh`** (`npm test`; it queues itself behind other worktrees' big runs);
  single files and `run.sh <name>` or `run.sh --area <area>` freely. Run your area while building
  (`tools/tests/README.md` has the areas), the full suite once before pushing.
- `tools/tests/run.sh <name>` runs every test file whose name contains `<name>`; it prints only failures and a
  one-line summary per file, with its time, slowest first (`tools/tests/out/times.txt`). How many run at once
  follows the free CPUs, time limits grow with the load, and a failed file runs again alone at the end:
  "passed alone" is a check that depends on the machine's speed, to fix, not to ignore.
- Servers are per checkout: `run.sh` starts its own on a free port (`FOLD_BASE=<url>` to use another);
  `tools/test-server.sh start` is this worktree's for running a browser test by hand (`lib/browser.cjs` finds
  it, and refuses a server that serves another checkout).
- **Flaky checks:** `REPEAT=5 tools/tests/run.sh <name>` runs each file 5 times at once. Bots get the same
  random numbers every run (`Math.random` is seeded in `lib/kit-stub.mjs`), so a failure repeats; a failing
  bot prints its `TEST_SEED`. `TEST_SEED=random` (or a number) tries other sequences: a check that fails for
  some of them is a bug in the check or the game, to fix, never to re-run until green.
- **Waiting in tests:** never a fixed `waitForTimeout` before a check: a busy machine or software WebGL can
  outlast it. Poll for the condition (`until(fn, ms)`), let a pressed key reach the game with `press(p, key)`
  (waits for the next frames), both in `lib/browser.cjs`. Speed checks in bots time CPU (`cpuMs()` in
  `lib/kit-stub.mjs`), not the clock, and compare kinds of work timed in turns (`timeInTurns`), so other tests
  running alongside don't fail them; in the browser, time each call and take the middle one, and count draw
  calls by drawing the same frame with and without the thing (`browser/cragmoor-farland.cjs`).
- **Cragmoor's bug sweep** (`tools/tests/sweep/README.md`): `node tools/tests/sweep/run.mjs` builds every
  built-in recipe's and era's world round spawn and a sample of its towns and places, and lists what's wrong
  (floating blocks, unreachable doors, sealed rooms, ladders to nowhere, border cuts, stuck villagers, bad
  spawns, errors, slow chunks) in `tools/tests/out/sweep-report.md`; `shots.cjs` photographs each spot. Deep
  runs (`--deep`) go through `flock /tmp/fold-arcade-suite.lock`. `bots/cragmoor-sweep.mjs` is its quick part.
- **Cragmoor in the browser is slow** (software WebGL). `page(..., { fast3d: true })` starts it with Shaders
  and Shadows off and draws at 1x: each frame about 8 times faster. Use it unless the test is about those looks
  (`browser/cragmoor.cjs` checks Shaders, and `screens.cjs` keeps the default look).
- **Cragmoor's lands:** the Cragmoor bots make their worlds with land 3 (`LAND` in `lib/cragmoor.mjs`), whose
  ground land 4 (every new world) shares; land 4's own part, the eras' villages, towns and cities, is checked
  by `bots/cragmoor-eras.mjs`, and `bots/cragmoor-land4.mjs` runs the story, places, exploring, playing and
  structures bots on land 4 (`CRAG_LAND=4` runs them all there; the land 3 checks of `cragmoor-geology.mjs`
  are land 3's own; the siege's chunk-speed check always compares Emberhold with land 3's ordinary chunks, so
  it runs on any land). Land 5 (every new world: land 4 with the deep realms) is checked by
  `bots/cragmoor-realms.mjs`, which also runs the place bots there (`CRAG_LAND=5` runs them all on land 5;
  `REALMS_QUICK=1` skips that part). Land 1 (every world made before lands) and land 2 must keep working too, without running the
  whole suite three times: `bots/cragmoor-biomes.mjs`
  checks land 1's ground, places and spawns byte for byte (and land 2's, as it shipped), `bots/cragmoor-geology.mjs`
  checks land 3's wonders, caves, creatures and generation speed, and `bots/cragmoor-land1.mjs` and
  `bots/cragmoor-land2.mjs` run the bots whose places depend most on the land (story and Emberhold, places,
  exploring) again on land 1 and land 2. `CRAG_LAND=1 tools/tests/run.sh cragmoor together` (or `CRAG_LAND=2`)
  runs every Cragmoor bot on that land: do that when you change
  something a bot finds by the land (places, spawning, the story's places). Bots ask the game where things are
  (`spawnPoint`, `emberholdPlan`, `flatSpot`, ...) rather than keep fixed spots, so they pass on any land.
- **Cragmoor's world recipes:** `bots/cragmoor-recipes.mjs` checks the recipe format (`games/cragmoor/recipes/README.md`):
  the schema against every built-in recipe, repair of junk input, the default recipe making plain land 3 byte
  for byte, every built-in recipe making a world that plays, a story written only as data played to its
  ending, and a recipe kept through saving, a guest joining and an online server (the world worker, as
  `bots/online.mjs`). Add a check there when a recipe gains a field.
- **Cragmoor's world maker (Describe a world):** no real model runs in tests. `bots/cragmoor-maker.mjs` checks
  each pass's prompt fits the token budget, the schemas (the story's allows only data-only steps), that the
  worked examples follow them, turning good and broken answers into recipes that play (a written story played
  to its ending), and the closest built-in recipe by keyword. `browser/cragmoor-maker.cjs` drives the pages with
  a stand-in model (`window.__FA_HELPER_ENGINE__`): canned, slow and garbled answers, Cancel, Try again, Save,
  Tweak, an online server, Create, and the no-model path.
- **Making a world in the chat, and the chat's sizes:** `browser/cragmoor-chat.cjs` (a stand-in model):
  Create New World → Chat… maximized, a described world's card, Change something (with the model and by plain
  words), Cancel, Make world, the sizes by touch and controller and remembered apart for menus and play, Ask
  in the same chat. **Giant builds and huge cities:** `bots/cragmoor-giants.mjs` finds and builds every kind
  at every scale, checks nothing floats (a flood from the ground through every block), the level base, chests,
  chunk cost (≤ 1.3 ×), pinned hashes of land 4 without them, the recipe and the maker's words.
- **In an agent session, run one test file per command** so each finishes inside the 2-minute tool limit:
  `node tools/tests/bots/cragmoor-farm.mjs`, `node tools/tests/browser/layout.cjs`, and so on; or `run.sh`
  with names, which runs them in parallel within the limit.
- **Save tokens:** run only the tests for what you changed, and read only FAIL lines (`run.sh` already
  hides PASS lines).
- Browser tests by hand need the local server: `tools/test-server.sh start`, then `tools/test-server.sh stop`
  when done (a free port, PID file in `tools/tests/out/`). Never `pkill -f`, and never stop the server in the
  same command as a commit or push.
- Run the tests for what you touched before pushing: the game's bot, `browser/screens.cjs`, and for kit
  changes `browser/layout.cjs`, `touch.cjs`, `saves.cjs` and `updates.cjs` too.

## How tests work

- **Bots** load a game in Node with `tools/tests/lib/kit-stub.mjs`, press buttons through `ctl`, call
  `game.update(1/60, k)` and read the game's `_debug` export. Cragmoor's world code runs in Node too
  (`workers: false`, no renderer).
- **Browser tests** use `tools/tests/lib/browser.cjs`, which fakes the Duo (or a plain phone). Screenshots go
  to `tools/tests/out/` (gitignored).
- A new game: export `_debug`, and add its id to `GAMES` in `browser/saves.cjs` and `browser/screens.cjs`.
- If you retune physics, tracks or balance, change the bot's thresholds deliberately and say so in the commit.
- A test that fails only sometimes is a bug: find out why (print the state when it fails) rather than re-running.

## Deploying

- Every push to `main` deploys to GitHub Pages (`.github/workflows/pages.yml`); the workflow writes
  `build.json` (commit and time) for the update check.
- After a push, run `tools/deploy-wait.sh`. It asks the Actions API, returns within 100 s, and says if it's
  still running (run it again). Don't poll the site's `build.json`: the CDN caches it for up to 10 minutes.
  To look at the live site, add `?t=<timestamp>` to the URL.
- `deploy-pages` sometimes fails with "No artifacts named github-pages" although the upload worked.
  `deploy-wait.sh` re-runs the failed job once, only while that commit is still the newest on `main`.
- Keep every foreground command under 2 minutes: no `sleep 60` polling loops.

## Updates on players' phones

Offline downloads and updates are per group (the platform and each game): see "Offline and updates" in
`kit/AGENTS.md`. `files.json?check=...` and downloads (`?check=<hash>`) bypass the service worker.

## Testing saves without waiting

Games save every 3 minutes of play (and at once on pause, Home or switching apps). Tests never wait for that:
in the browser open `play.html?g=<id>&autosave=2` (saves every 2 s); in a bot set `g.k.autosaveSecs = 3`
(Cragmoor's timed chunk writes follow it). `browser/saves.cjs` and `bots/cragmoor-moves.mjs` show both.

## Online server

The Django server for online play lives in `server/` (`server/README.md`, `server/AGENTS.md`; spec in
`docs/online.md`). Its tests: `cd server && uv sync && uv run pytest -q` (about 5 s). Pushes that touch
`server/`, `kit/` or `games/cragmoor/` run them and deploy to Heroku (`.github/workflows/server.yml`;
skipped until the Heroku secrets exist).
