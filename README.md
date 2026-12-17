# Fold Arcade

HTML games, installable as home-screen web apps (PWAs), designed for a folding phone held half-open like a
handheld console: the game on the top screen, a touch controller on the bottom screen.

**Arcade: https://andrewbeers.me/fold-arcade/**

**Fold Probe: https://andrewbeers.me/fold-arcade/probe/**

## Playing

Open the arcade in Safari, tap Share → **Add to Home Screen**, and launch it from the icon.

- **Phone upright (or half-folded):** game on top, controller below, split at the fold.
- **Phone sideways:** game fills the screen, controls float on the sides.
- **Computer:** arrow keys / WASD, Z = A, X = B, Enter = START, Esc = menu.
- **Bluetooth controller** (Xbox, PlayStation, MFi): works everywhere.

If the split isn't on the crease, tap ☰ → **Adjust split** and drag the line onto it.

## Making a game

```sh
npm run new -- breakout "Breakout"
```

That copies `games/_template/` to `games/breakout/` and adds it to the menu. Edit `games/breakout/game.js`:

```js
export default {
  title: 'Breakout',
  pad: 'dpad-ab',            // dpad-ab | dpad-abxy | dpad | stick-ab | dual-stick
  width: 320, height: 180,   // game resolution; scaled to fit the game screen
  maxHeight: 400,            // optional: the kit may make it taller (read k.height) to fill the screen
  init(k) {},                // new game: reset all state, show the title screen
  update(dt, k) {},          // 60 times a second: k.input.pressed('a'), k.input.dir(), ...
  draw(ctx, k) {},           // canvas 2D in game coordinates
  save(k) {},                // optional: plain data for the game in progress, or null
  load(data, k) {},          // optional: restore it; the kit resumes paused on next launch
  resize(k) {},              // optional: k.height or k.insetTop changed (fold, rotate)
};
```

What the kit gives every game through `k`, so a new game only writes its own rules:

| | |
|---|---|
| `k.input` | Buttons and sticks from the touch controller, keyboard or a Bluetooth controller |
| `k.save` | Resume where you left off: the kit calls `save()` every 5 s, on pause and when the app closes. Call `k.save.clear()` at game over |
| `k.scores` | Top-10 high scores: `k.scores.submit(score)` → `{ rank, best }`, `k.scores.best` |
| `k.store` | The game's own key/value storage (`get`/`set`) for unlocks, stats, settings |
| `k.ui` | `hud()`, `panel()` (title / game-over screens), `text()`, `blink()`; keeps text below the status bar |
| `k.fx` | Particles and floating text: `k.fx.burst(x, y, color)`, `k.fx.text(x, y, '+50')` |
| `k.sound` | `play('coin' \| 'hit' \| 'die' \| 'power' \| 'start' \| ...)`, or `tone()` / `noise()` for custom sounds |
| `k.util` | `clamp`, `lerp`, `randInt`, `pick`, `dist`, `rectsOverlap`, `circleRect`, `timers()` |
| `k.shake(px)`, `k.time`, `k.width`, `k.height`, `k.insetTop` | |

START opens the pause menu (Resume, New game, Sound on/off, Adjust controller, Arcade), so games don't
need their own pause screen. The template (`games/_template/game.js`) uses all of the above.

Push to `main` and it's live.

## Fold Probe (`probe/`)

A measuring tool for the phone. It shows the viewport, safe areas, display mode, what the fold APIs report
(Viewport Segments, Device Posture), a draggable crease marker, a multi-touch test, and a log of every
fold and rotation. **Copy report** puts it all on the clipboard as JSON.

On iPhone Duo the fold APIs are experimental in Safari 27.1+: Settings → Apps → Safari → Advanced →
Feature Flags → *Device Posture API* and *Viewport Segments API*.

## Deploying

Every push to `main` deploys the repo as static files to GitHub Pages (`.github/workflows/pages.yml`).
No build step.
