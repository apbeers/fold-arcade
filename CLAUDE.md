# Fold Arcade

Web games installed as home-screen web apps (PWAs), built for a folding phone (iPhone Duo) held half-open
like a handheld console: game on the top half, touch controller on the bottom half.

Live: https://andrewbeers.me/fold-arcade/ (GitHub Pages; `apbeers.github.io` redirects to the custom domain).
Every push to `main` deploys (`.github/workflows/pages.yml`).

## Layout

- No build step. Plain ES modules served as static files; keep it that way unless a game truly needs npm.
- `index.html`: arcade menu (lists `games/games.js`). `play.html?g=<id>`: runs a game in the kit.
- `kit/`: shared shell. `kit.js` (loop, menu, game API), `layout.js` (split/overlay/desktop, crease),
  `pad.js` (touch controller), `input.js` (touch + keyboard + Gamepad API → named buttons), `sound.js` (synth).
- `games/<id>/game.js`: one module per game. API documented at the top of `kit/kit.js`.
- `games/_template/`: copied by `npm run new -- <id> "<Title>"`, which also registers the game.
- `probe/`: Fold Probe, a measuring tool with its own manifest and service worker.
- `sw.js`: network-first cache. Add new kit files to its `CORE` list and bump `CACHE` when changing it.

## Device facts (measured with the probe, installed app, Safari 27.3)

- Half-open console posture = inner screen in portrait: viewport 669×869, `100lvh` 951, safe area top 82 / bottom 34.
- iOS standalone bug, since iOS 26 and still present on iOS 27.3 (WebKit 301108/301994): innerHeight is one status bar short (869 of 951), leaving a dead
  band at the bottom. `kit.css` stretches the page and `layoutHeight()` in `kit/layout.js` lays out against 951.
- The crease is ~467px down the 951px panel, i.e. 484px above its bottom edge. Pages are bottom-aligned to the
  panel (installed app and Safari tab, whose toolbar sits beside the status bar), so crease = layoutHeight - 484.
  The phone is recognised by `screen.width/height` = 466×678 (`DEVICES` in `kit/layout.js`).
- Viewport Segments and Device Posture APIs were unsupported in the installed app (flags off).
- `screen.width/height` reports the closed outer screen (466×678) even when open: use it only to identify the model.
- The installed app starts at 466×678 and resizes a moment later: always re-layout on resize.
- Outer (closed) screen: 466×678, status bar on the side; the same short-viewport bug applies in the installed
  app, so `layoutHeight()` uses the known panel height (678 closed, 951 open) for a recognised device.

## Portrait layout (kit 7)

Every portrait touch screen (open Duo, closed Duo, regular phones) gets a compact controller strip at the
bottom (`padHeight()` in `kit/layout.js`, ~240-270pt) and the game takes everything above it, from the top
edge. On the open Duo the game runs across the fold; the user chose that over splitting on the crease.
Menu → Adjust controller moves the line (saved per screen size, `fold-arcade.split.v3`). The crease data
(`DEVICES`, `findCrease`) is kept for the probe and for games that want it.

## Conventions

- Games draw in their own resolution (default 320×180) and never touch the DOM. With `maxHeight` the kit
  grows the height to fill the screen (`k.height`, `resize(k)` on change).
- Split mode is full bleed: the game area starts at the very top edge, under the status bar (the user wants
  that). `k.insetTop` is the number of game rows the status bar covers: gameplay may go there, HUD text not.
- Read input only through `k.input` (`pressed`, `held`, `dir`, `axis`); never add your own touch handlers.
- Put all game state in `init(k)` so New game works.
- Use the kit's shared pieces instead of re-writing them (kit/storage.js, fx.js, ui.js, util.js, sound presets):
  `k.save` + `save()/load()` for resume, `k.scores` for high scores, `k.ui.hud/panel`, `k.fx.burst`,
  `k.sound.play(...)`. If several games need the same new thing, add it to the kit, not to a game.
- Don't build a pause screen: START opens the kit menu (unless `handlesStart: true`).
- Saved data must be plain JSON. Bump `saveVersion` when its shape changes; `load()` throws if it can't use it.
- Storage keys are all `fold-arcade.*` in localStorage: `<id>.save`, `<id>.scores`, `<id>.<key>`, `settings`.
- Test with Playwright at 669×869 (`isMobile`, `hasTouch`); `?layout=split|overlay|desktop` forces a mode.
