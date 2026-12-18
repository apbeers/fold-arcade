# Tests, the test server and deploys

The full list of tests and what each checks is in `tools/tests/README.md`.

## Running tests

- `npm test` runs everything in parallel (about 70 s; it starts and stops the test server itself).
  `tools/tests/run.sh <name>` runs every test file whose name contains `<name>` (`cragmoor`, `rivet`,
  `layout`, `bots`, `browser`); it prints only failures and a one-line summary per file.
- **In an agent session, run one test file per command** so each finishes inside the 2-minute tool limit:
  `node tools/tests/bots/cragmoor-farm.mjs`, `node tools/tests/browser/layout.cjs`, and so on; or `run.sh`
  with names, which runs them in parallel within the limit.
- **Save tokens:** run only the tests for what you changed, and read only FAIL lines (`run.sh` already
  hides PASS lines).
- Browser tests need the local server: `tools/test-server.sh start`, then `tools/test-server.sh stop` when
  done (port 8765, PID file). Never `pkill -f`, and never stop the server in the same command as a commit or push.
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
