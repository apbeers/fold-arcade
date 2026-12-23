# Playing together: the parts most games need

The shape of each, for `kit/shared.js`. Why it is so: `docs/multiplayer-design.md`. Each works the same alone.

## Foes and shots

```js
together: { moving: ['foes'], shared: () => ({ foes: s.foes, hp: s.hp }), ... }     // foes: { f1: { x, y, kind } }
if (k.together.runs) think(dt);                     // in update: one phone moves them, and decides whom they go for
for (const [id, f] of Object.entries(k.together.moving('foes'))) paint(f);       // in draw: they glide
```

- A hit is an ask, `ask('hit', { foe, by })`; the one that `runs` takes the health off and `tell`s everyone, for the sparks.
- A foe's blow: show it coming a moment before, long enough for the slowest phone to step away (0.4 s or more).
- Shots: `tell` that one was fired (where from, which way) and let each phone fly it; only the one that `runs` says what it hit.
- The names of foes come from a counter in `shared`, or the next host uses one twice.

## A clock

Every phone runs it, and is drawn to the host's: no jumps, and nothing to send each frame.

```js
s.t += dt;                                                                      // in update, on every phone
shared: () => ({ t: s.t, ... })
take(k, d) { if ('t' in d) s.t = Math.abs(d.t - s.t) > 0.4 ? d.t : s.t + (d.t - s.t) * 0.15; ... }
```

Whether time is up is decided where it `runs`, and is shared as such (`over`).

## The next level, for everyone

Going back to the lobby each time is slow. Put the level and a round number in `shared`:

- `ask('next', { run: s.run })`; the host does it only if `run` is still the one that is on (two pressed at once: one level).
- In `take`, a `run` you haven't got yet: build that level (from a shared seed), put your figure at its start.
- Say in `me` which level you are on, and draw only the others who are on yours: they arrive a moment apart.

## Choices before it starts

`rows` are for whoever is in the lobby. Someone who comes in later, or goes on with a kept game, never sees them: give them a
default as they arrive, and a way to change it in play.

## Your own game beside one with friends

`save()` returns null when there is nothing to go on with, and null clears what was kept. So:

- `k.together.on`: return null; the kit then leaves your own game alone.
- Back on your title from a game that isn't over: return what `save()` gave last, or going to the title loses it.
- The kit calls `init` when you join or leave a room. What was in memory only is gone; `k.save` still has your own game.

## Menus while the others play

`update` goes on for whoever keeps the shared, without buttons; on the other phones it stops behind the pause menu. Put
`k.paused || k.menu.open` in `me` (`rest: 1`), let foes leave those who rest alone, and draw them so. `me` is still sent then.
