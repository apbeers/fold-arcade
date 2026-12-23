# Tests, the test server and deploys

How to write one: `tools/tests/README.md`. What each test checks: its first lines.

## Running tests

- **While working: `tools/tests/run.sh --changed`.** It runs the tests your change needs (this branch since
  `origin/main`, plus uncommitted files) and says why each was picked: a game's folder runs that game's tests
  and a quick smoke run of it; a kit module its contract tests (`bots/kit-<module>.mjs`) and a smoke run of
  each game that uses it; docs the docs checks. The rules are `tools/tests/map.mjs`.
- **The whole suite runs on GitHub**, not on a machine you share: push your branch, `gh workflow run tests.yml --ref
  <branch>`, then `gh run view <id> --log-failed`. Needed only when `--changed` says shared core changed (`kit/kit.js`,
  `play.html`, `sw.js`, the test runner and helpers, ...) or a path has no rule yet. If you must run it here
  (`npm test`), at most two browser files at a time: `JOBS=2`.
- **Quick files run first**, so a broken change fails in seconds; if one fails, the slow ones aren't started (`ALL=1`
  runs them anyway).
- `run.sh --area <name>` runs one part's files (`--area list`); `run.sh <name>` every file whose name contains
  it. It prints only failures and a one-line summary per file. Each run has its own server on a free port.
- **Several agents at once:** big runs queue behind each other (a lock in `/tmp`), and parallelism follows
  the free CPUs. A file that fails is run again alone to show whether it fails only under load; the run fails
  either way. A check that fails only sometimes is a bug to fix at its cause (`REPEAT=5`, `TEST_SEED=random`).
- **New features add tests in their own file**, named after the game or kit module
  (`bots/cragmoor-<feature>.mjs`, `bots/kit-<module>.mjs`), so they are picked by `--changed` without editing
  shared lists; `bots/testmap.mjs` fails if a test is reachable from no change.
- If you retune physics, tracks or balance, change the bot's thresholds on purpose and say so in the commit.
- By hand: `tools/test-server.sh start` (this checkout's server, its own port), then `node tools/tests/...`,
  then `tools/test-server.sh stop`. Never `pkill -f`. Keep each foreground command under 2 minutes; run long
  suites in the background.
- The platform server (`server/`) has its own pytest suite: `tools/tests/run.sh server` (about 10 s; picked by
  `--changed` for `server/`, part of "all" when `uv` is installed). See `server/AGENTS.md`.

## Deploying

- A push to `main` goes live only if its tests pass (`.github/workflows/pages.yml`, `tests.yml`): the bots that
  everything changed since the live version needs, and a short browser smoke (`run.sh --gate`; the browser tests
  allowed there are `GATE` in `map.mjs`: short ones that never fail by luck). A failed test publishes nothing: fix
  it, or revert the commit, and push. Pull requests run the same tests, with no secrets.
- Every night all the tests run (Actions > Tests; also by hand). GitHub emails the owner when they fail. They
  include the browser tests the gate leaves out, so look there after a big change.
- After a push, run `tools/deploy-wait.sh`: it reports every run of the commit (tests, website, server), names the
  checks that failed, returns within 100 s and says if it's still running (run it again). When pushes come close
  together the newest goes out for all of them. Don't poll the site's `build.json`: the CDN caches it for up to
  10 minutes. To look at the live site, add `?t=<timestamp>` to the URL.
- `deploy-pages` sometimes fails with "No artifacts named github-pages" although the upload worked.
  `deploy-wait.sh` re-runs the failed job once, only while that commit is still the newest on `main`.
- Keep every foreground command under 2 minutes: no `sleep 60` polling loops.
- Pushing changes under `server/` also runs `.github/workflows/server.yml`: the server's tests on Postgres,
  then the deploy to Heroku, which waits until `/api/health` reports the new commit.

### Going back

Something broken went live and a fix will take a while:

1. On GitHub: Actions > Deploy to GitHub Pages > Run workflow, and give it the last good commit (one whose own
   deploy is green in that list). It is online in about a minute, without tests: it was live before. Phones take
   it as any update. By command: `gh workflow run pages.yml -f commit=<sha>`.
2. Then fix or `git revert` the bad commit on `main`: the next push publishes `main` again, bad commit included.

Don't go back past a commit that raised a save version (`saveVersion`, `kit/versions.js`): the older game can't
read saves the newer one has already converted. For the server, revert on `main` and push; it has no such button
(database migrations only go forward).
