# Fold Arcade

Web games installed as home-screen web apps (PWAs), built for a folding phone (iPhone Duo) held half-open
like a handheld console: game on the top half, touch controller on the bottom half.

Live: https://andrewbeers.me/fold-arcade/ (GitHub Pages; `apbeers.github.io` redirects to the custom domain).
Every push to `main` deploys (`.github/workflows/pages.yml`).

## Layout

- No build step. Plain ES modules served as static files; keep it that way unless a game truly needs npm.
- `index.html`: arcade menu (lists `games/games.js`), with a small build line at the bottom and a ⚙ button
  to `settings.html` (sound, fold position, Fold Probe link, clearing saves/scores, Copy report, help).
  Keep the home screen to the games: put tools and help in Settings. Both pages share `site.css`.
- `play.html?g=<id>`: runs a game in the kit.
- `kit/version.js`: `KIT_VERSION` (bump when the kit changes) and `buildInfo()` from `build.json`, which the
  deploy workflow writes (commit + time; "dev" locally). `kit/diagnostics.js`: the build line and the report.
- `kit/`: shared shell. `kit.js` (loop, menu, game API), `layout.js` (screen modes, crease, game resolution),
  `pad.js` (touch controller), `input.js` (touch + keyboard + Gamepad API → named buttons), `sound.js` (synth).
- `games/<id>/game.js`: one module per game. API documented at the top of `kit/kit.js`.
- `games/_template/`: copied by `npm run new -- <id> "<Title>"`, which also registers the game.
- `probe/`: Fold Probe, a measuring tool with its own manifest and service worker.
- `sw.js`: network-first cache. Add new kit files to its `CORE` list and bump `CACHE` when changing it.
  `build.json?check=...` requests bypass it (update checks).
- `kit/updates.js`: `startApp()` on every page (index, play, settings): registers the service worker and
  reloads into a newer deploy on launch/resume; logs each check for Settings → Updates.

## Device facts (measured with the probe, installed app, Safari 27.3)

- Half-open console posture = inner screen in portrait: viewport 669×869, `100lvh` 951, safe area top 82 / bottom 34.
- iOS standalone bug, since iOS 26 and still present on iOS 27.3 (WebKit 301108/301994): innerHeight is one status bar short (869 of 951), leaving a dead
  band at the bottom. `kit.css` stretches the page and `layoutHeight()` in `kit/layout.js` lays out against 951.
- The crease is the exact middle of the 951px panel (475.5px down, 475.5px above its bottom edge). Pages are bottom-aligned to the
  panel (installed app and Safari tab, whose toolbar sits beside the status bar), so crease = layoutHeight - 475.5.
  The phone is recognised by `screen.width/height` = 466×678 (`DEVICES` in `kit/layout.js`).
- Viewport Segments and Device Posture APIs were unsupported in the installed app (flags off).
- `screen.width/height` reports the closed outer screen (466×678) even when open: use it only to identify the model.
- The installed app starts at 466×678 and resizes a moment later: always re-layout on resize.
- Outer (closed) screen: 466×678, status bar pill top right. In the installed app its web view really is about
  82 px short (the band below is the app's own window, which the page can't paint), so `layoutHeight()` uses
  `innerHeight` there and the known panel height (951) only when open.

## Supported screens (kit 24)

Fold Arcade plays on an **iPhone Duo held upright, open or closed** (`computeLayout()` in `kit/layout.js`).
Open (inner screen): the top half is the game, the bottom half the controller, split on the crease (475.5 pt down in the installed
app, `layoutHeight() - 475.5` in general, the exact middle of the panel). Closed (outer screen, `layout.screen`
= `'outer'`): edge to edge, safe areas ignored; the game spans the width at the top, as tall as 320 × 225 needs, and the controller fills the rest. Every game is **320 × 225** game pixels (`GAME_W`, `GAME_H`); the top
40 rows are under the status bar (`GAME_INSET_TOP`, `k.insetTop`). Other states show a message instead of the
game: `rotate` (Duo sideways), `unsupported` (other phones). A computer gets
`desktop`: the game screen only, for development. Force any of them with `?layout=`.
Games don't handle resizing: the resolution never changes. Folding or unfolding mid-game saves and pauses, and
the game carries on, on the other screen.

## Conventions

- Read input only through `k.input` (`pressed`, `held`, `dir`, `axis`, `look`, `pointer`); never add your own touch handlers.
- The game screen is a touch screen too (`k.input.pointer()`, in game pixels): the user wants menus, inventories
  and settings to work both by tapping them on the top screen and with the controller, and always to have a
  visible way to close them.
- Games draw at 320 × 225 and never touch the DOM. The game area runs from the very top edge, under the
  status bar (the user wants that): gameplay may go in the top 40 rows, HUD text not.
- On the outer screen the status bar is a pill over the game's top-right corner (`k.cover`, in game pixels).
  The user wants the game full width there, with HUDs moved instead: put top-right HUD items at
  `k.hudRight` (`k.ui.hud` does), keep titles and buttons out of `k.cover`, and draw full-width menus with
  `k.ui.fitMenu(ctx, fn)` (taps through `k.ui.menuPoint(p)`), which scales them to fit beside the pill.
- Put all game state in `init(k)` so New game works.
- Use the kit's shared pieces instead of re-writing them (kit/storage.js, fx.js, ui.js, util.js, sound presets):
  `k.save` + `save()/load()` for resume, `k.scores` for high scores, `k.ui.hud/panel`, `k.fx.burst`,
  `k.sound.play(...)`. If several games need the same new thing, add it to the kit, not to a game.
- 3D: `renderer: 'three'` gives `k.three` (Three.js r187 in `kit/vendor/three.min.js`, bundled and minified
  from the npm package with esbuild; import it only through the kit). The kit renders after `draw()`; the 2D ctx
  is a transparent HUD layer on top. Pixel ratio is capped at 2 for battery. Share logic between 2D and 3D
  versions of a game the way `games/karts/race.js` does (the game supplies a `world` with `setTrack`/`draw`).
- Don't build a pause screen: START opens the kit menu (unless `handlesStart: true`).
- First-person games use `pad: 'fps'` (stick + look pad, `k.input.look()`, hold = `zr`, tap = `zl`) and
  `mouseLook: true`. Data too big for localStorage (Cragmoor's world chunks) goes in `k.db` (IndexedDB, async);
  Settings clears it with the game's other data.
- Two phones: `k.net.host()/join()` pair over QR codes (WebRTC, no server; same Wi-Fi or a hotspot) and
  `k.net.Lockstep` runs a deterministic game on both, swapping inputs only. A networked game's step must use
  its own seeded random numbers and nothing outside its inputs (see `games/knockabout/sim.js`).
  `tools/tests/browser/twophones.cjs` pairs two real pages. For up to four phones where one hosts the world
  (Cragmoor), use `k.net.session()` (`kit/session.js`): guests send what they do, the host sends the world.
  Multiplayer belongs in the kit: a new game reuses these, not its own networking.
- Saved data must be plain JSON. Bump `saveVersion` when its shape changes; `load()` throws if it can't use it.
- Storage keys are all `fold-arcade.*` in localStorage: `<id>.save`, `<id>.scores`, `<id>.<key>`, `settings`.
- Test with Playwright at 669×951, faking the Duo: `screen.width/height` = 466×678 and `devicePixelRatio` = 3
  (otherwise the kit shows *Made for iPhone Duo*). `?layout=split|rotate|unsupported|desktop` forces a mode; a 466×596 viewport is the closed Duo's installed app.

## Tests (`tools/tests/`, see its README)

- Run before pushing changes to `kit/` or a game: `npm test` runs everything (~3 min, starts/stops the server),
  `tools/tests/run.sh bots` the Node game bots only. In an agent session, run one file per command so each
  stays under 2 minutes: `node tools/tests/bots/trucks.mjs`, `node tools/tests/browser/layout.cjs`, etc.
- Bots load a game in Node with `lib/kit-stub.mjs` and read its `_debug` export. Browser tests use
  `lib/browser.cjs`, which fakes the Duo. Screenshots go to `tools/tests/out/` (gitignored).
- Cragmoor's world code runs in Node too (`workers: false`, no renderer), which is how `bots/cragmoor.mjs` tests it.
- A new game: export `_debug`, and add its id to `GAMES` in `browser/saves.cjs` and `browser/screens.cjs`.
- If you retune physics or tracks, update the bot thresholds deliberately, and say so in the commit.

## Test server and deploys (so nothing hangs)

- Local test server: `tools/test-server.sh start` / `tools/test-server.sh stop` (port 8765, PID file).
  Never `pkill -f`, and never put stopping the server in the same command as a commit or push.
- After a push, run `tools/deploy-wait.sh`. It asks the Actions API, not the site, and returns within
  100 s; run it again if it says the deploy is still running. Don't poll the site's `build.json` to see
  whether a deploy finished: the CDN caches it for up to 10 minutes (`cache-control: max-age=600`).
  To check the live site, add `?t=<timestamp>` to the URL.
- `deploy-pages` sometimes fails with GitHub's "No artifacts named github-pages" error even though the
  upload step worked. `deploy-wait.sh` re-runs the failed job once, only when the commit is still the
  newest on main (re-running an older commit would roll the site back).
- Keep every foreground command under the 2-minute tool limit: no `sleep 60` + polling loops.
