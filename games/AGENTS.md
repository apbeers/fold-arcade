# Making or changing a game (`games/`)

A game is a folder, `games/<id>/`: `game.js` exports the game, `about.json` says what it is (name, colour, achievements: `tools/games-list.mjs`), `tests/` tests it. It sees only its own files and `k`, never the page
(`tools/tests/checks/structure.mjs`). Of the browser itself: `OffscreenCanvas`, `Image`, a `Worker` of its own file, timers.
`kit/AGENTS.md` lists what `k` gives; the top of `kit/kit.js` is the full reference.

## A new game

1. `npm run new -- <id> "<Title>"` copies `games/_template/` and lists the game on the home screen. The copy is a
   small complete game (menus, score, save with a conversion, playing with friends) that passes the tests: change it
   into yours. In its `about.json` give it a one-line `blurb`, a `color` and 3 to 8 `achievements`.
2. Build it with the kit's pieces. Say how to play in the game itself: names on the buttons (`padLabels`), a line on
   the title, a word as each new thing turns up. There is no manual. A game with more to learn has a How to play page
   in its own menu (`strumline`, `knockabout`).
3. Test: `tools/tests/run.sh --changed` runs your game's own tests, `games/<id>/tests/`, and the smoke tests (every screen, random
   play, save and resume) on your game alone: under a minute, and no other game's. The copy comes with a first test,
   `games/<id>/tests/play.mjs`: add a check there for each rule. More files beside it are found by themselves; long ones go in `tests/slow/`.
4. Draw `icon.svg`, its icon on the home screen: square, 64 × 64, filled to the edges (the page rounds the corners), one bold
   shape that reads at the size of a fingertip.

```js
export default {
  title: 'Breakout', pad: 'dpad-ab',   // controllers: PAD_LAYOUTS in kit/pad.js
  init(k) {},                // new game: ALL state is made here, so New game starts clean; show the title
  update(dt, k) {},          // 60 times a second
  draw(ctx, k) {},           // canvas 2D, 320 x 225
  inMenu: () => false,       // true on your title or menus: the kit doesn't pause by itself there
  saveVersion: 1,
  save(k) {},                // plain JSON for the game in progress, or null when there is nothing to resume
  newer(k, id) {},           // optional, games with worlds: a newer copy of the world being played came down; true if the game took it itself
  continue(k) {},            // optional: { title, line } for Continue on the home screen (kit/continue.js)
  load(data, k) {},          // put it back; throw if it doesn't fit (the kit keeps it aside)
};
export const _debug = { get state() { return s; } };   // for the tests
```

## Rules for every game

- **Draw at 320 × 225, whatever the screen.** The kit fits it to every phone. The top 40 rows (`k.insetTop`) are under the
  phone's status bar: play there, but put no words or buttons there. On the closed Duo the bar also covers the
  top-right corner: `k.ui.hud` keeps clear of it; otherwise use `k.hudRight` and `k.cover`.
- **Input only through `k.input`,** so touch, keyboard, Bluetooth controller, remapping and left-handed play all work.
- **Menus are pages on `k.menu`, short messages `k.notice`.** They work by touch, mouse, keys and controller and always
  have a way out. START opens the kit's pause menu: don't build one. Picking a mode or a level is on your own title.
- **Everything works by tapping and with the controller**, and closes with ✕, B or a tap outside.
- **Saves:** change what `save()` returns and you raise `saveVersion` and add to `saveMigrations`; keep every old step.
  Players skip versions (`docs/saves.md`).
- **Playing together:** say in `together` what is yours, what is everyone's and what a player may ask; the kit does the rest,
  and tests it (`docs/multiplayer.md`). Read `docs/multiplayer-design.md` before designing the game.
- **Art, sound and music are made in code.** They stay small, and are ours.
- **Battery:** people play for hours. Do once what doesn't need doing every frame.
- **Colours of your own menus:** `menuTheme`. Without it the pause menu follows the player's theme.
- **3D:** `renderer: 'three'`, and draw the HUD on the 2D `ctx` over it. Add `graphics: true` only if it needs choices.

## Look at these

`snake`, `breakout`: the basics · `karts3d`: a 3D race, online for four · `trucks`: physics
and upgrades · `rivet`: a side-scroller with sprites drawn in code · `knockabout`: two phones in lockstep (`sim.js`)
· `strumline`: rhythm · `cragmoor`: 3D, big saves, a shared world.
