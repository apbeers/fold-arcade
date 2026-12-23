# Tests

When to run what, and deploys: `docs/testing.md`. What each test checks: its first lines.

```sh
tools/tests/run.sh --changed       # what your change needs, each with why
tools/tests/run.sh cragmoor saves  # every file with one of these in its name
tools/tests/run.sh --area kit      # one part (--area list)
tools/tests/run.sh --gate <base>   # what a deploy must pass
npm test                           # everything: on GitHub instead (docs/testing.md)
JOBS=2 REPEAT=5 VERBOSE=1 TEST_SEED=random tools/tests/run.sh knockabout   # hunting a test that fails now and then
```

- `bots/*.mjs`: a game or kit module in plain Node, played through a stand-in kit (`lib/kit-stub.mjs`): set `ctl.held`, call
  `game.update(1/60, k)`, read `_debug`. Fast: anything that is logic goes here.
- `browser/*.cjs`: Playwright on a pretend iPhone Duo or computer (`lib/browser.cjs`). Pictures go to `out/`.
  By hand: `tools/test-server.sh start`, then `node tools/tests/browser/layout.cjs`.
- `map.mjs`: which tests a changed file needs. A test named after its game or module (`<id>-*`, `kit-<module>`) is found by
  itself; anything else, and every new kit file, needs a line. `bots/testmap.mjs` fails if one is missing.

## Writing one

- For a bug, first a test that fails because of it.
- One subject a file, in its own file: the runner runs them side by side.
- Wait for what a step should bring (`until`, `frame`), never for a time: machines are slow in different ways.
- Bot or browser? A rule, a sum, what a button does to the game: a bot. Only what a browser alone shows goes in `browser/`:
  taps on the page, layout, pictures, real storage, two pages.
- A Cragmoor bot starts on a lawn, in no time (`startGame()`, `lib/cragmoor.mjs`; `pond()` digs a lake). Set the blocks and
  the hour the test needs itself. About the land, or making, saving and opening worlds: `{ land: 'real' }`.
- Bots draw nothing, so no meshes are made; the light that rules read is still worked out (`cragmoor-light.mjs`).
- Code that waits (a retry, messages gathered up): `import '../lib/clock.mjs'` first, and the waits take no time. Not with a
  real server.
- Drawing 3D here takes a CPU core most of a second a frame. A Cragmoor test that isn't about looks opens with
  `draws: 'asked', low: true` and calls `draw3d(p)` for its pictures. Open a game once and check everything there; `asComputer(p)` turns the
  same page into a computer's.
- No file over about 45 s. Parts that share nothing and mostly wait run together: `side([...])`. To wait out the page's own
  timers: `p.clock.install()`, then `fastForward` (`layout-folds.cjs`); not where the page's storage or server must keep up.
- Headless Chromium's own mouse capture slows a page to a few frames a second: use the stand-in (`cragmoor.cjs`).
- Check what a player would notice, exactly: the score after one apple, not "at least 100".
- Settings folds its sections: `openFolds(p)` before tapping inside one.

Chromium and Playwright are already in Claude Code's cloud sessions. Elsewhere: `npm i -D playwright && npx playwright install chromium`.
