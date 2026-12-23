# Screens and phones

Everything here is handled by the kit (`kit/layout.js`, `computeLayout()`). Games never resize: they always
draw at 320 × 225 game pixels, and the kit scales and places that on whatever screen it's on.

## The game screen

- Every game is **320 × 225 game pixels** (`GAME_W`, `GAME_H`).
- The top 40 rows are under the phone's status bar (`GAME_INSET_TOP`, `k.insetTop`). Gameplay may be drawn
  there (the owner wants the game to run to the very top edge); HUD text and buttons may not.
- The controller (`kit/pad.js`) fills the space below the game.

## Supported screens

| Where | `layout.screen` | What the player sees |
|---|---|---|
| iPhone Duo open, upright | `inner` | Game on the top half, controller on the bottom half, split on the crease |
| iPhone Duo closed, upright | `outer` | Edge to edge, safe areas ignored: the game across the top at full width, the controller below |
| Any other phone or tablet, upright | `phone` | The game across the top (below the status bar, full width, at most 60% of the height), the controller below |
| Any phone sideways | (mode `rotate`) | A message asking to turn it upright |
| A computer | (mode `desktop`) | The game fills the window (letterboxed; `wideView` 3D games fill it all), no pad; keyboard and mouse (`kit/AGENTS.md`). Also a landscape touch-screen laptop with a mouse |

Force a mode with `?layout=split|rotate|unsupported|desktop`. Folding or unfolding mid-game saves and pauses,
and the game carries on on the other screen. Resizes are debounced and only re-lay-out when the layout
really changes, so turning or folding doesn't flicker. Every size or event (resize, orientationchange,
visualViewport, fullscreen, pageshow, focus, becoming visible) re-measures, and again after 100 ms, 350 ms and
1 s, because iOS reports `innerHeight` late. The same screen size gives the same layout whatever came before
(`kit/tests/layout-folds.cjs` checks folds against a cold start). Menus fit their text again on every layout, when
their stylesheet or fonts arrive and when cut off (`kit/frame.js` `fit`; text shrinks to 11 px before scrolling).

### The status bar pill (outer screen)

On the closed Duo the status bar is a pill over the game's top-right corner. The kit reports it as
`k.cover` (game pixels) and gives `k.hudRight`, the right edge to use for top HUD items. Keep titles and
buttons out of `k.cover`. Menus are pages on `k.menu`, which sizes itself beside the pill (a playing field that must be seen whole can
use `k.ui.fitMenu(ctx, fn)` / `k.ui.menuPoint(p)`: all of it, smaller, beside the pill). `k.ui.hud` already does all this.

## iPhone Duo facts (measured with the Fold Probe, installed app, Safari 27.3)

- Half-open console posture = inner screen in portrait: viewport 669×869, `100lvh` 951, safe area top 82 / bottom 34.
- iOS standalone bug, since iOS 26 and still in 27.3 (WebKit 301108/301994): `innerHeight` is one status bar
  short (869 of 951), leaving a dead band at the bottom. `kit.css` stretches the page and `layoutHeight()`
  lays out against 951.
- The crease is the exact middle of the 951 px panel (475.5 px down). Pages are bottom-aligned to the panel,
  so crease = `layoutHeight() - 475.5`.
- The phone is recognised by `screen.width/height` = 466×678 (`DEVICES` in `kit/layout.js`). That reports
  the closed outer screen even when open: use it only to identify the model.
- Viewport Segments and Device Posture APIs were unsupported in the installed app (flags off).
- The installed app starts at 466×678 and resizes a moment later: always re-layout on resize.
- Outer screen: 466×678, status bar pill top right. A cold start reports the full 678; folded closed from the
  open screen iOS reports 596 (the same status-bar-short bug as the inner screen, seen as a dark band under the
  controller), so `layoutHeight()` lays out against 678 there too and the page is stretched over the band.
- Using both screens at once isn't possible from a web page: the page only ever sees one.

## Testing on a fake Duo

Playwright at 669×951 with `screen.width/height` = 466×678 and `devicePixelRatio` = 3 (otherwise the kit
treats it as a plain phone). A 466×596 viewport is the closed Duo's installed app. `tools/tests/lib/browser.cjs`
does this for you: `page(b, viewport, { duo, standalone, inner, desktop })`; `tools/look.cjs <game> "..." --closed` takes pictures.

## Android

Android phones and foldables (Chrome) play like any plain phone: upright, game on top, controller below;
sideways asks to turn upright unless a real controller is connected (`kit/controller.js`: any phone, any way up). A foldable's fold is used when Chrome
reports it (Viewport Segments). Back opens and closes the pause menu instead of leaving a game. The iOS
installed-app height fix is iOS only. `kit/tests/android.cjs` checks a Pixel, a Galaxy S, a
Galaxy Z Fold (open) and a Z Flip, the Back gesture, sideways, and offline play with the 3D game.
