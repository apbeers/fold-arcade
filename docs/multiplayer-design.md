# Making a game that plays well together

For a game on `kit/shared.js` (`docs/multiplayer.md` first). The kit handles connections, latecomers, dropped phones and a
host who leaves. What is below only the game can get right. Decide it before writing the game: adding it later is a rewrite.

## Where each thing lives

| What | Where | Why |
|---|---|---|
| Where I am, which way I face, what I am doing | `me` | Your own phone decides, so your buttons answer at once |
| Score, foes, things lying about, the clock, who has won | `shared` | One phone decides, so nobody disagrees |
| Health, bag, points of each player, and what they hold if it can be passed on or taken | `shared`, under the player's `id` | It outlives their connection, and two can't take one thing |
| Foes and what else moves | `shared`, named in `moving`: `{ f7: { x, y } }` | Draw `k.together.moving()`, or they jump |
| Sparks, sounds, camera, menus | nowhere | Set off by `news`; one that gets lost must not matter |

If losing it would matter, it is in `shared`, not in `news`.

## The host may be gone the next second

- Another phone goes on with only what is in `shared`. Timers, whose turn it is, the wave, the next foe's name: all in there.
  A variable kept only on the host's phone is lost.
- Check `k.together.runs` every step, never once at the start: it changes in the middle of a game.
- Chance (`Math.random`), spawning and foes' thinking: only where it `runs`.

## Asking

- The answer comes a moment later, and someone may have been first. In `asks`, check it is still so (the coin is there, the
  door is shut, they have the item) and do nothing if not. Never trust that it was true when they asked.
- Moving an item is one ask that takes it from one place and puts it in the other. Never "take" and "give" as two: a
  phone that drops in between doubles it or loses it.
- Ask for the act ("open chest c3"), not the result ("the score is 40"): two results overwrite each other, two acts add up.
- Show your own press at once (a sound, a swing); show what came of it when `shared` says so.

## Players come and go

- `state` is null until a player is first heard from: don't draw them yet. `away`: their connection is down, they may be back.
- Go through `k.together.players()` every time; never assume two, or that place 0 is there. Never wait for one player
  without a time limit, or one who left holds up everyone.
- Someone who drops and returns has the same `id`: keep what is theirs while the round lasts. Decide what their figure
  does meanwhile (stands safe, the computer plays it), and give it back.
- `start` runs on a latecomer's phone in the middle of a round: it sets up that phone; it must not reset what is shared.
- Nobody can pause the others: opening a menu leaves your figure in the game. Make that safe (`k.paused`, `k.menu.open`).

## Keep it small

- A part of `shared` that changes is sent whole, up to `rate` times a second, and all of it once a second. Split it into
  parts that change apart (`score`, `foes`, `doors`), and keep all of it to a few kilobytes: dozens of things, not thousands.
- What can be worked out isn't sent: share the seed, and make the level from it on each phone.
- Numbers arrive with two decimals. `take` gets fresh objects: find things by name, don't hold on to them.
- Up to some 20 messages a second a phone is fine; `rate: 10` with foes gives about that. Raise it only if you see why.
- Too much for this: a big world that players change. The kit hasn't got that; `games/cragmoor/together.js` is not to be
  copied. Say so, and ask the owner.

## A game that goes on another day (`keep: true`, `kit/kept.js`)

For anything people build up together. The kit saves it, lists it, and gives everyone back what was theirs; without it a game
is gone when all have left. For a quick round, leave it out.

- What is saved is `shared` and each player's `me`, nothing else. `start(k, was)`: `was` is your `me` from last time, or null.
- `id` is the player's own then, the same any day and on any device: safe to keep bags and health under.
- Whoever comes first goes on with it, maybe alone: it must be playable by one.
- It has no end but what the game gives it: put "new round" in `asks`, or a lost game stays lost.
- `shared` or `me` changes its shape: `keepVersion` and `keepMigrations`, in the same commit (`docs/saves.md`).

## Try it

Foes, a clock, the next level, your own game beside a friends' one: `docs/multiplayer-recipes.md` has the shape of each.
`tools/tests/smoke/together.mjs` plays your game as three phones by itself. In the game's own test add what only you know, as
`games/karts3d/tests/online.mjs` does: two ask for the same thing in the same moment, the host drops at the worst time
(a timer running, an item changing hands), someone comes back to what was theirs.
