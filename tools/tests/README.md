# Tests

When to run what, and deploys: `docs/testing.md`. What each test checks: its first lines.

```sh
tools/tests/run.sh --changed       # what your change needs, each with why (--slow: the slow ones too)
tools/tests/run.sh games/cragmoor saves   # every test with one of these in its path
npm test                           # everything: on GitHub instead (docs/testing.md)
JOBS=2 REPEAT=5 VERBOSE=1 TEST_SEED=random tools/tests/run.sh knockabout   # hunting a test that fails now and then
```

| Tests | Where | They load |
|---|---|---|
| a game's | `games/<id>/tests/` | that game alone |
| the platform's | `kit/tests/` | the small games in `kit/tests/games/`, never a real one |
| every game's quick look | `tools/tests/smoke/` | each game, one at a time |
| the repository's | `tools/tests/checks/` | nothing: they read the code |

- In each: `lib/` for helpers, `slow/` for what only GitHub runs by itself, after a push and nightly.
- `.mjs` (a bot): plain Node, played through a stand-in kit (`lib/kit-stub.mjs`): set `ctl.held`, call `game.update(1/60, k)`, read
  `_debug`. Fast: anything that is logic goes here.
- `.cjs`: Playwright on a pretend iPhone Duo or computer (`lib/browser.cjs`; the platform's: `kit/tests/lib/arcade.cjs`). Pictures:
  `out/`. By hand: `tools/test-server.sh start`, then `node kit/tests/layout.cjs`.
- A game's file runs all that game's tests; a kit file those named after it, plus its line in `kit/tests/lib/parts.mjs`.

## Writing one

- For a bug, first a test that fails with it.
- One subject a file: the runner runs them side by side.
- Wait for what a step should bring (`until`, `frame`), never for a time: machines differ.
- Bot or browser? A rule, a sum, what a button does to the game: a bot. Only what a browser alone shows needs a `.cjs`:
  taps on the page, layout, pictures, real storage, two pages.
- A Cragmoor bot starts on a lawn, in no time (`startGame()`, `pond()` in its `tests/lib/`). Set the blocks and
  the hour the test needs itself. About the land, or making, saving and opening worlds: `{ land: 'real' }`.
- Code that waits (a retry, messages gathered up): `import '../lib/clock.mjs'` first, and the waits take no time. Not with a
  real server.
- Drawing 3D here takes a CPU core most of a second a frame. A Cragmoor test that isn't about looks opens with
  `draws: 'asked', low: true` and calls `draw3d(p)` for its pictures. Open a game once and check everything there; `asComputer(p)` turns the
  same page into a computer's.
- No file over about 45 s. Parts that share nothing and mostly wait: `side([...])`. A page's own timers: `p.clock`.
- Headless Chromium's own mouse capture slows a page to a few frames a second: use the stand-in (`games/cragmoor/tests/play.cjs`).
- Check exactly: the score after one apple, not "at least 100".
- Settings folds its sections: `openFolds(p)` before tapping inside one.

Not in a cloud session: `npm i -D playwright && npx playwright install chromium`.
