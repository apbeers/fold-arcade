# Making or changing a game (`games/`)

A game is a folder, `games/<id>/`, and nothing outside it: `game.js` exports the game, `about.json` says what it is (`tools/games-list.mjs`),
`icon.svg` is its picture, `tests/` tests it. It sees only its own files and `k`, never the page or another game
(`tools/tests/checks/structure.mjs` says what of the browser it may use).

**Where to look:** `games/_template/game.js`, a small complete game · the top of `kit/kit.js`, everything a game can have and
everything `k` gives · `kit/AGENTS.md`, which kit part answers which need · `docs/common-bugs.md`, when something is wrong.

## A new game

1. If the person gave only an idea, settle with them how you play, how you win or lose, and whether friends play along. Build the
   smallest version that is fun, let them play it, then add.
2. `npm run new -- <id> "<Title>"` copies the starter: a small game with menus, score, a save and friends that passes the
   tests. Change it into yours, and take out what yours doesn't use. In `about.json`: a one-line `blurb`, a `color`, 3 to 8 `achievements`.
3. Friends or not is decided now, not later: read `docs/multiplayer-design.md` first if they are in it. If not, take out
   everything about `together`.
4. Say how to play in the game itself: names on the buttons (`padLabels`), a line on the title, a word as each new thing
   turns up. There is no manual. A game with more to learn has a How to play page in its own menu (`strumline`, `knockabout`).
5. Test: a check in `games/<id>/tests/play.mjs` for each rule. `tools/tests/run.sh --changed` runs your game's tests and the
   quick look every game gets, in seconds, and no other game's. Then look at it being
   played, on the closed Duo and with friends too: `node tools/look.cjs <id> "pick Play; hold right 1; shot"` (its top says how).
6. Draw `icon.svg`: square, 64 × 64, filled to the edges (the page rounds the corners), one bold shape that reads at the size
   of a fingertip.

Keep `game.js` readable: when it passes some 500 lines, move a part (the level, the drawing, the online part) to a file beside it.

## Rules for every game

- **Draw at 320 × 225, whatever the screen.** The kit fits it to every phone. The top 40 rows (`k.insetTop`) are under the
  phone's status bar: play there, but put no words or buttons there. On the closed Duo the bar also covers the
  top right, about 60 wide and half the height: `k.ui.hud` keeps clear of it; otherwise use `k.hudRight` and `k.cover`, and keep
  out of there what must be seen. Messages come at the top: `noticeRow` puts them below your score line.
- **Every menu works by tapping and with the controller** (play itself needs only the controller), and closes with ✕, B or a tap outside. Input only through `k.input`,
  menus on `k.menu`, short messages with `k.notice`, and that comes by itself.
- **START opens the kit's pause menu:** don't build one. Picking a mode or a level is on your own title.
- **Saves:** change what `save()` returns and you raise `saveVersion` and add to `saveMigrations`, in the same commit; keep every
  old step. Players skip versions (`docs/saves.md`).
- **Playing together:** say in `together` what is yours, what is everyone's and what a player may ask; the kit does the rest,
  and tests it (`docs/multiplayer.md`).
- **Art, sound and music are made in code.** They stay small, and are ours.
- **Battery:** people play for hours. Do once what doesn't need doing every frame: `k.picture` keeps what is drawn, and sharp.
- **3D:** `renderer: 'three'`, or `'webgpu'` for realistic looks with models made by Blender (`kit/webgpu.js`, `tools/art/forge.py`; look at
  `games/shardfront/art.js`), and draw the HUD on the 2D `ctx` over it. Add `graphics: true` only if it needs choices.

## Which game shows what

| For | Look at |
|---|---|
| The basics, one file | `snake`, `breakout` |
| Physics, upgrades, money that is kept | `trucks` |
| A side-scroller, sprites drawn in code, two players | `rivet` |
| Fighting, two phones in lockstep | `knockabout` (`games/knockabout/sim.js`) |
| Music and timing | `strumline` |
| 3D; a race for four on the shared layer | `karts3d` (`games/karts3d/online.js`) |
| A big world, workers, thousands of saved pieces | `cragmoor` (its multiplayer is its own: don't copy it) |
