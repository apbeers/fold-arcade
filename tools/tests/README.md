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
The areas' files are in `run.sh` (`run.sh --area list` shows them).

**Sharing the machine** (agents in several worktrees at once): a run of more than 3 files queues for
`/tmp/fold-arcade-suite.lock` (it says whose run it's waiting for; `FOLD_NO_LOCK=1` skips); how many files run
at once follows the free CPUs (two per CPU that other processes leave idle, measured from `/proc`, not
counting the run's own tests and browsers; capped by free memory), and each file's 300 s limit grows with the load; a file
that fails is run again alone at the end, and the run fails only if it fails again (both outputs are shown:
"passed alone" means a check that depends on the machine's speed, to fix). `run.sh` serves this checkout on a
free port of its own. For one browser test by hand: `tools/test-server.sh start` (this worktree's own server,
on a free port; `lib/browser.cjs` finds it and refuses a server serving another checkout), then
`node tools/tests/browser/layout.cjs`. Each file finishes in under 2 minutes.

| Area (`--area`) | For changes to |
|---|---|
| `cragmoor-gen` | Cragmoor's world generation: lands, places, eras, recipes, the story's places; chunk meshes |
| `cragmoor-play` | Cragmoor's play: creatures, towns, farming, fire, weather, modes |
| `cragmoor-ui` | Cragmoor's menus, chat, world maker, looks |
| `cragmoor-saves` | Saves, sharing, storage |
| `multiplayer` | Playing together, online |
| `kit` | `kit/`, the pages, offline and updates |
| `games` | The 2D games |
| `server` | `server/` (also `cd server && uv run pytest -q`) |
| `docs` | `AGENTS.md`, READMEs, `docs/`, file headers, registries |
| `cragmoor-pastimes` | Cragmoor's pastimes: travel, noticeboards, cooking and orchards, skills |
| `perf` | Speed: the scheduler, budgets, anything per frame, chunk meshes and cave culling |

Headless Chromium and Playwright come preinstalled in Claude Code cloud sessions. Elsewhere:
`npm i -D playwright && npx playwright install chromium`.

## What's covered

Each folder has its own map, generated from the test files' header comments (`tools/filemap.mjs`, run by
`node tools/precache.mjs`): a new test file adds its own row by its header, never a hand-edited table.

| Folder | What's in it |
|---|---|
| [`bots/`](bots/README.md) | Game bots in plain Node (`lib/kit-stub.mjs`, Cragmoor's helpers `lib/cragmoor.mjs`, two copies of the game `lib/twocopies.mjs`) |
| [`browser/`](browser/README.md) | Browser tests in headless Chromium faking the Duo (`lib/browser.cjs`) |
| [`sweep/`](sweep/README.md) | Cragmoor's bug sweep: worlds built headlessly and searched for what's broken |
| `online-e2e.sh`, `online-e2e.mjs` | The online server end to end (`server/`) |

## Adding a game

- Export `_debug` with the game's state so a bot can read it.
- Add the game's id to `GAMES` in `saves.cjs` and `screens.cjs`.
- If the game has physics or AI worth checking, copy `bots/karts.mjs` as a starting point.
