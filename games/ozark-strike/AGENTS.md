# Ozark Strike NWA: port status (for coding agents)

Ported from the owner's single-file alpha (161 MB, kept outside the repo).

## How it is put together

- `game.js`: the kit game. Title, result and settings menus (`k.menu`), the controller (`k.input` → the engine's keys),
  the HUD readout (drawn over the engine's instruments), achievements (`k.achieve`).
- `engine/core.js`: the original flight game, almost unchanged, as `start(k, env)`. It returns hooks (`begin`, `setJet`,
  `setPlace`, `toMenu`, `state`, `settings`, `apply`, `persist`, …) that `game.js` calls.
- `engine/env.js`: the engine's stand-in for the page (`document`, `window`, `localStorage`, `fetch`, the event
  listeners, the frame callback). Nothing reaches the real page. Storage is `k.store` (cached, written through);
  assets are read with Three.js's file loader from `assets/`.
- `engine/sound.js`: the engine's sound calls, made with `k.sound` (no recordings).
- `engine/three.js`: the bundled Three.js statements, unchanged, with the names the engine uses exported.
  **Exception:** the owner approved this game keeping its own Three.js copy. `tools/tests/checks/structure.mjs`
  exempts this one file (`OWN_THREE`) from the page, import and file checks. Everything else must pass the checks.
- `assets/t/`: textures (WebP), height maps and masks (JSON, PNG). MP3s were removed (the sounds are made in code).

## Checks

- `node tools/tests/checks/structure.mjs`: 6/6.
- `node games/ozark-strike/tests/play.cjs` (needs `tools/test-server.sh start`): the title, Free flight, no errors.
- Look at it: `node tools/look.cjs ozark-strike "wait 9; do k.menu.choose('Free flight'); wait 5; shot flight"`.

## Not done yet

1. Touch and controller feel: the sticks and buttons are mapped (`feed` in game.js) but not tuned on a phone.
2. Sound: made in code, but not heard yet. Tune the levels.
3. Blitz results screen and the flight-control schemes beyond "Standard" are untested in play.
4. The engine's own pause screen is replaced by the kit's pause. Check the resume.
5. A loading wait: the first start takes several seconds while assets load; show it with `k.going` or similar.
6. Dead code: the old sound class (`h0`) is still in `engine/core.js`. Remove it once the sound is tuned.
7. Nothing is committed or pushed. Pushing to `main` puts it live for everyone.
