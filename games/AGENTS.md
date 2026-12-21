# Making or changing a game (`games/`)

Each game is a folder, `games/<id>/`, with `game.js` as its entry. Games are isolated from each other: a game
uses only its own files and the `k` object the kit hands it. Read `kit/AGENTS.md` for everything `k` offers.

## A new game, step by step

1. `npm run new -- <id> "<Title>"` copies `games/_template/` to `games/<id>/` and adds it to `games/games.js`
   (the home screen list). Give it a one-line `blurb` and a `color` there.
2. Pick a controller with `pad` (`dpad-ab`, `dpad-abxy`, `dpad`, `stick-ab`, `stick-abxy`, `dual-stick`, `fps`)
   and label buttons with `padLabels`.
3. Put **all** game state in `init(k)` so New game starts clean. `update(dt, k)` runs 60 times a second;
   `draw(ctx, k)` draws in 320 × 225 game pixels.
4. Add `save()` / `load()` so the game resumes after the app closes, and `saveVersion`.
5. Give it 3–8 `achievements` in `games.js` and call `k.achieve(id)` at those moments (`kit/AGENTS.md`).
   Use `k.scores` for high scores, `k.ui.panel` for title and game-over screens, `k.ui.hud` for the score
   line, `k.sound.play(...)` and `k.fx.burst(...)` for feedback. Don't write your own versions.
6. Export `_debug` (the game's state and helpers) so a bot can test it, and add the id to `GAMES` in
   `tools/tests/browser/saves.cjs` and `tools/tests/browser/screens.cjs`. If it has physics or AI, write a bot
   in `tools/tests/bots/` (copy `karts.mjs`, or `cragmoor-farm.mjs` with `lib/cragmoor.mjs`).
7. Explain controls in the game itself (a help line on the title screen, or a guide screen); the README
   only describes the project.
   **Every game must ship `manual.js`** (the template has a starter): `export const MANUAL = [{ title, body }, ...]`,
   plain text in short sections for players: the goal, the controls, each mechanic, modes, tips. It powers both
   the pause menu's **Guide** and the **Ask** helper, which answers questions from exactly this text (no second
   copy anywhere). Write it from the code, keep it true when the game changes, and add a few questions for the
   game to `ASK` in `tools/tests/bots/manual.mjs` (it checks the right section ranks first). A game with its own
   in-game guide builds the manual from it, like `cragmoor/manual.js` from `guide.js`.
8. Make its home screen picture with `node tools/thumbs.cjs <id>` (server running), and list its files for
   offline play with `node tools/precache.mjs`. Run `precache.mjs` again whenever any file changes (the tests
   check `files.json` is current). The game must work fully offline: no network at start or in play.

```js
export default {
  title: 'Breakout',
  pad: 'dpad-ab',
  saveVersion: 1,
  init(k) {},                // new game: reset all state, show the title screen
  update(dt, k) {},          // k.input.pressed('a'), k.input.dir(), ...
  draw(ctx, k) {},           // canvas 2D in game coordinates
  save(k) {},                // optional: plain data for the game in progress, or null
  load(data, k) {},          // optional: restore it; throw if it doesn't fit
};
export const _debug = { /* state for tests */ };
```

## Rules for every game

- **Screen:** 320 × 225 game pixels. Gameplay may fill the top 40 rows under the status bar; text and buttons
  stay below `k.insetTop`. On the closed Duo keep top-right HUD items at `k.hudRight` and out of `k.cover`;
  menus are pages on `k.menu` (below), which keep clear of the pill themselves.
- **Input:** only `k.input`. Menus, inventories and settings work both by tapping the game screen
  (`k.input.pointer()`) and with the controller, and always have a visible way to close (✕, B, or a tap outside).
- **No pause screen; menus on the kit's frame:** START opens the kit's menu (unless `handlesStart: true`). A
  new game's own menus (title, levels, options) are pages on `k.menu`, short messages `k.notice` (the top pill, the only one; don't draw your own). A game may give its menus and notices their own look with `menuTheme` (`kit/AGENTS.md`). New games and
  modes are picked on the game's own main screen. Graphics settings: opt in with `graphics: true` only if
  the game needs them.
- **Saves:** plain JSON; bump `saveVersion` when the shape changes; `load()` throws on data it can't use.
- **3D:** `renderer: 'three'`; draw the HUD on the 2D `ctx`, which sits on top.
- **Multiplayer:** reuse the kit's (`docs/multiplayer.md`). A lockstep game's step must be deterministic.
- **Isolation:** never import another game's files or reach into the kit's internals. If you need something
  the kit doesn't have and another game could use it, add it to the kit (`kit/AGENTS.md` → Changing the kit).
- **Original content:** our own names, characters, art and music, even in a familiar genre. Art is drawn in
  code (canvas shapes, pixel arrays), so no image files are needed.
- **Battery:** the phone runs for hours; avoid work every frame that could be done once.

## The games today

| id | Game | Good example of |
|---|---|---|
| `snake`, `breakout` | Classic 2D | The basics: state in `init`, saves, scores |
| `karts`, `karts3d` | Kart Rally, 2D and 3D | Sharing logic between 2D and 3D (`karts/race.js`) |
| `trucks` | Mud Monster | Physics, upgrades and stages |
| `rivet` | Rivet Raid | A side-scroller with pixel-art sprites drawn in code |
| `knockabout` | Knockabout | A deterministic simulation and two-phone lockstep play (`sim.js`) |
| `cragmoor` | Cragmoor | 3D, IndexedDB worlds, first-person controls, touch menus, host-led multiplayer (`cragmoor/AGENTS.md`) |
