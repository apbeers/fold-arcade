# Bugs that come back, and code that solves them

Each of these has happened here. Look for the symptom, then read the code named: it is a working answer to copy the idea
from. A bug that taught something new gets a line here; how it was fixed belongs in the code.

## In any game

| What the player sees | Usual cause | Look at |
|---|---|---|
| New game starts with something from the last one | State kept outside what `init` makes | `games/snake/game.js` (one `s`, made in `init`) |
| Faster or slower on another phone | Something moves in `draw`, which runs as often as the screen does. Moving belongs in `update`, times `dt` | `games/_template/game.js` |
| Stutters, warm phone | The same picture drawn from scratch each frame | `field` in `games/snake/game.js`; `games/rivet/sprites.js` |
| A model has black holes or patches | Its shapes and its pictures come from different runs of Blender | run it again whole: `tools/art/forge.py` |
| 3D gets slower the longer you play | Old meshes and textures never given back | `dispose` in `games/karts3d/game.js` |
| Words hidden behind the clock or in the corner | Drawn in the top 40 rows, or under the closed Duo's status bar | `k.ui.hud`, `k.hudRight`; `games/strumline/game.js` |
| Works by touch, not with a controller (or the other way) | A menu or a tap handled by the game itself | `k.menu`, `k.input`; the menus in `games/_template/game.js` |
| An old save won't open after an update | `save()` changed and `saveVersion` didn't | `saveMigrations` in `games/trucks/game.js` |
| Progress gone, and nothing said so | A failed write swallowed with `.catch(() => {})` | `put` in `games/cragmoor/world.js` (keeps it and tries again) |
| Stuck on "One moment…" | A wait that nothing ends | `k.going`; `switchWorld` in `games/cragmoor/worlds.js` |
| Cancelled, then it opens anyway | A late answer acted on after the player had moved on | `turn` and `late()` in `kit/together.js` |
| A list stays empty until you go out and in | Asked once, and that one answer was lost | `look` in `kit/together.js` (asks again while the page is open) |

## Playing together

The reasons are in `docs/multiplayer-design.md`.

| What the players see | Usual cause | Look at |
|---|---|---|
| The round breaks when the host leaves | A timer, a turn or a wave kept in a variable on the host's phone | `shared()` in `games/karts3d/online.js` |
| Each phone shows something else | Chance or spawning done on every phone, not only where it `runs` | `results` in `games/karts3d/online.js` |
| Two players get the same coin | The answer to an ask doesn't check that it is still there | `touch` in `games/_template/game.js` |
| One touch counts many times | Asked again every step until the answer comes | `asked` in `games/_template/game.js` |
| Others jump, or spin the long way round | Drawn where they were last heard of; an angle glided like a number | `moving` and `angles` in `games/karts3d/online.js` |
| Everything starts over when a friend comes in | `start` resets what is shared: it runs for a latecomer too | `docs/multiplayer-design.md`, "Players come and go" |

## Tests

| What you see | Usual cause | Look at |
|---|---|---|
| Fails now and then, passes alone | It waits for a time, not for the thing to happen | `until` in `tools/tests/lib/browser.cjs` |
| Fails on some days only | It plays a random world | `SEED` in `games/cragmoor/tests/lib/looks.cjs` |
| Fails only on a busy machine | Sometimes a real bug that a slow phone would show as well: find the cause before giving it more time | `kit/tests/kept.mjs` (a first look at the server that fails) |

## "It's live, but my phone shows the old one"

Phones use a new version the next time the game is opened. If `tools/deploy-wait.sh` said it went through: close the arcade,
open it with a connection, give it a moment, then open the game.
