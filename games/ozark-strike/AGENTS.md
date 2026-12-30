# Ozark Strike NWA: for coding agents

A jet over the real Northwest Arkansas. The owner's brother made the game; it was split into readable files when it
joined the platform. `game.js` is the platform's side (menus, buttons, what is kept); `engine/world.js` is the flight
and says which file does what.

## Know before you change

- **Three.js is the kit's.** The engine's files use it as they load, so `game.js` calls `useThree()` and only then
  imports `engine/world.js`. An `import` of an engine file at the top of `game.js` that needs Three.js breaks the opening.
- **The flight moves on once a picture**, by the real time gone by (`k.three.render` → `world.draw(dt)`), not in `update`:
  its camera and its physics have to agree or the land shakes. `update` only collects what is pressed (`engine/controls.js`).
- **The shaders are patched** (`onBeforeCompile` in `land.js`, `skin.js`, `cockpit-parts.js`): they look for lines of
  Three.js's own shaders, so after a new Three.js look at land, water, jet and cockpit, by day and by night.
- **What is kept** has the brother's names (`ozarknwa-…`, `engine/settings.js`), so players' choices from the first
  version stay. How to steer is the device's own (`k.prefs`); graphics are the platform's (`k.graphics`).
- **`assets/t/` is 115 MB,** and every phone downloads all of it for flying offline. Think before adding to it. The land is
  read by name from `land.js`: a file nothing names is still downloaded.
- **The photo in the cockpit is the family's:** leave it where it is.

## Look and check

- `node games/ozark-strike/tests/play.cjs` (server: `tools/test-server.sh start`).
- A computer without a graphics card opens the game slowly at full quality: the test sets Graphics to Low first.
