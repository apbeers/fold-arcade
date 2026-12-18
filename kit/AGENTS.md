# The kit (`kit/`)

The shared shell every game runs in. A game gets everything below through the `k` object passed to its
`init`, `update`, `draw`, `save` and `load`. **Before writing something for a game, check here**: if the kit
has it, use it; if a second game needs it, add it here instead of to the game.

The game API (every field a game module can set) is documented at the top of `kit/kit.js`.

## What every game gets for free

| Need | Use | File |
|---|---|---|
| A game loop at a fixed 60 steps/s | `update(dt, k)`, `draw(ctx, k)` | `kit.js` |
| Touch controller on screen | `pad: 'dpad-ab' \| 'dpad-abxy' \| 'dpad' \| 'stick-ab' \| 'stick-abxy' \| 'dual-stick' \| 'fps' \| 'frets'`, `padLabels: { a: 'JUMP' }` | `pad.js` |
| Buttons and sticks (touch, keyboard, Bluetooth controller) | `k.input.pressed('a')`, `held('b')`, `dir()`, `axis('rx')`, `look()` (fps pad), `pointer()` (finger or mouse on the game screen, in game pixels: `{ x, y, down, pressed, released }`) | `input.js` |
| Every screen and phone laid out | automatic; `k.width` 320, `k.height` 225, `k.insetTop` 40, `k.cover`, `k.hudRight` | `layout.js`, `docs/devices.md` |
| Pause menu (Resume, New game, Sound, Adjust split, Home) | automatic on START; `newGameModes: [['Survival', 'survival'], ...]` adds a mode choice, read as `k.newGameMode` in `init` | `kit.js` |
| Resume where you left off | `save()` returns plain JSON, `load(data)` restores it; `saveVersion`; `k.save.clear()` at game over | `storage.js` |
| High scores | `k.scores.submit(score)` → `{ rank, best }`, `k.scores.best` | `storage.js` |
| Achievements and play stats (shown on the home screen) | list them in the game's `games.js` entry: `achievements: [[id, name, how, { score: N } \| { minutes: N } \| { plays: N }]]`; score, time and play-count ones unlock by themselves; for the rest call `k.achieve(id)` (safe to call every frame) | `achievements.js` |
| Button remapping, left-handed controller | automatic, from Settings → Controls (`input.remap`, `createPad({ lefty, remap })`); games need do nothing | `input.js`, `pad.js` |
| Backup and restore of every save and world | automatic, Settings → Backup (one JSON file; typed arrays as base64) | `backup.js` |
| Small settings and stats | `k.store.get(key, fallback)`, `k.store.set(key, value)` | `storage.js` |
| Big data (worlds, levels) | `k.db.get/set/del/keys(prefix)` (IndexedDB, async; `null` where missing) | `db.js` |
| Text, HUD, title and game-over panels, menus beside the status bar | `k.ui.text`, `hud`, `panel`, `blink`, `fitMenu`, `menuPoint` | `ui.js` |
| Particles and floating text | `k.fx.burst(x, y, color)`, `k.fx.text(x, y, '+50')` | `fx.js` |
| Sound effects without audio files | `k.sound.play('coin' \| 'hit' \| 'jump' \| 'shoot' \| 'explode' \| 'power' \| 'die' \| 'clear' \| 'start' \| 'select' \| 'bump')`, `tone()`, `noise()`, `loop()` | `sound.js` |
| Background music without audio files | `music: true`, then `k.music.play({ mood: 'day' \| 'night' \| 'cave' \| 'title' })`, `k.music.set({ mood })`, `k.music.stop()`; adds Music On/Off to the menu | `music.js` |
| Wind, rain, water hiss | `k.sound.loop({ noise: true, filter: 600, vol: 0.02 })`, `.set({ vol, filter })` | `sound.js` |
| Maths and collisions | `k.util.clamp`, `lerp`, `randInt`, `pick`, `dist`, `rectsOverlap`, `circleRect`, `timers()` | `util.js` |
| Screen shake, clock | `k.shake(px)`, `k.time` | `kit.js` |
| 3D | `renderer: 'three'` → `k.three = { THREE, scene, camera, renderer }`; set `k.three.render` to draw the frame yourself | `vendor/three.min.js` |
| Rhythm games (guitar-style) | `pad: 'frets'`: four coloured fret buttons in a row (`a b x y`, green red yellow blue; hold several for chords) and a strum zone: touching it presses `down`, each swipe back the other way presses `up` or `down` (the keyboard's arrows and a controller's d-pad strum the same way); L / R on top | `pad.js` |
| First-person controls | `pad: 'fps'` + `mouseLook: true`: stick, look pad (`k.input.look()`), hold = `zr`, tap = `zl`, drag on a held button keeps it held and looks | `pad.js`, `input.js` |
| Two or more phones | `k.net.host()/join()`, `k.net.Lockstep`, `k.net.session()`, `k.net.Smooth` | `net.js`, `lockstep.js`, `session.js`, `docs/multiplayer.md` |
| Updates, offline play, diagnostics | automatic (`startApp()`), Settings → Copy report | `updates.js`, `diagnostics.js`, `../sw.js` |

3D notes: Three.js r187, bundled and minified from the npm package with esbuild into `vendor/three.min.js`;
import it only through the kit. The kit renders after `draw()`, and the 2D `ctx` is a transparent HUD layer on
top. Pixel ratio is capped at 2 for battery. Kart Rally 3D shares its race logic with Kart Rally
(`games/karts/race.js`); Cragmoor draws its own frame with post-processing.

## Rules the kit enforces for games

- Games never touch the DOM or add event listeners; all input comes through `k.input`.
- Games draw only in 320 × 225 game coordinates; the kit scales them.
- Saved data is plain JSON. Storage keys are all `fold-arcade.*` in localStorage (`<id>.save`, `<id>.scores`,
  `<id>.<key>`, `settings`); big data is in IndexedDB. Settings → Clear removes both.

## Changing the kit

Every game depends on the kit, so changes here need the most care.

1. Keep existing behaviour working: add options rather than change what games already rely on.
2. Bump `KIT_VERSION` in `kit/version.js` and `CACHE` in `sw.js`; add any new kit file to `CORE` in `sw.js`.
3. Document the addition: the header of `kit/kit.js` (game API) and this file's table.
4. Run `browser/layout.cjs`, `touch.cjs`, `saves.cjs`, `updates.cjs` and `screens.cjs`, plus the bots of games
   that use what you changed (`docs/testing.md`).
5. Layout changes: test the open Duo, the closed Duo, a plain phone and sideways (`browser/layout.cjs` covers them).
