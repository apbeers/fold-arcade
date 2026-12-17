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
  width: 320, height: 180,   // game resolution; scaled to fit the top screen
  init(k) {},                // reset all state
  update(dt, k) {},          // 60 times a second: k.input.pressed('a'), k.input.dir(), ...
  draw(ctx, k) {},           // canvas 2D in game coordinates
};
```

`k` also has `k.sound.tone()/noise()` for sound effects, `k.store.get()/set()` for saving high scores,
and `k.shake(px)` for screen shake. Push to `main` and it's live.

## Fold Probe (`probe/`)

A measuring tool for the phone. It shows the viewport, safe areas, display mode, what the fold APIs report
(Viewport Segments, Device Posture), a draggable crease marker, a multi-touch test, and a log of every
fold and rotation. **Copy report** puts it all on the clipboard as JSON.

On iPhone Duo the fold APIs are experimental in Safari 27.1+: Settings → Apps → Safari → Advanced →
Feature Flags → *Device Posture API* and *Viewport Segments API*.

## Deploying

Every push to `main` deploys the repo as static files to GitHub Pages (`.github/workflows/pages.yml`).
No build step.
