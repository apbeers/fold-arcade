# Fold Arcade

HTML games, installable as home-screen web apps (PWAs), designed for a folding phone held half-open like a
handheld console: the game on the top screen, a touch controller on the bottom screen.

Live site: https://andrewbeers.me/fold-arcade/

**Fold Probe: https://andrewbeers.me/fold-arcade/probe/**

## Fold Probe (`probe/`)

A measuring tool to run on the phone before building the layout code. It shows:

- viewport, visual viewport, screen size, `dvh`/`svh`/`lvh`, device pixel ratio
- orientation and display mode (Safari tab vs. installed home-screen app)
- safe-area insets (yellow dashed box)
- what the fold APIs report: `window.viewport.segments`, `env(viewport-segment-*)`,
  `(vertical-viewport-segments: 2)`, `navigator.devicePosture`, `(device-posture: folded)`
  (green boxes for reported segments, red band for the hinge)
- a draggable red dashed line to mark the physical crease by hand, saved per screen size
- a multi-touch test (touch anywhere outside the panel)
- a "Split preview" of a 50/50 game/controller layout
- a change log of every fold, rotation and resize

**Copy report** puts everything on the clipboard as JSON.

On iPhone Duo, the fold APIs are experimental in Safari 27.1: Settings → Apps → Safari → Advanced →
Feature Flags → *Device Posture API* and *Viewport Segments API*. Run the probe with them off and on,
in Safari and as an installed app (Share → Add to Home Screen).

## Deploying

Every push to `main` deploys the repo as static files to GitHub Pages (`.github/workflows/pages.yml`).
