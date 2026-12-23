# Playing on several phones

Multiplayer is part of the kit and goes through the platform server (how: `docs/online.md`): phones join with a
code (QR or four words), a friend's Join button or a link, from anywhere. It needs the internet on each phone;
everything single-player stays offline. The server only passes messages on (and keeps worlds' saves and who
hosts): **one player's phone runs the game**. A game never builds its own networking, nor its own screens: inviting,
joining, the lobby and the words for what goes wrong are the kit's (`together` in the game module: `kit/together.js`).

## Shared: what a new game uses, for up to four or more (`kit/shared.js`)

The game writes no messages. In `together` it says what is **mine** (`me`: where I am), what is **everyone's**
(`shared`: the score, the foes; the host's phone keeps it) and what a player may **ask** of it (`asks`: "I touched this
dot"). The kit sends it all, glides what moves, gives a latecomer everything, and moves the game to another phone when
the host leaves. Every call is at the top of `kit/shared.js`; the smallest example is `games/_template/game.js`, a bigger
one `games/karts3d/online.js`. Before designing the game: `docs/multiplayer-design.md`; foes, clocks, levels: `docs/multiplayer-recipes.md`.

- `keep: true`: it is saved, and goes on another day (`kit/kept.js`; `docs/multiplayer-design.md`, "A game that goes on another day").
- The same lines work alone, so there is one game, not two: `k.together.ask` does it here, `k.together.runs` is true.
- Only the phone that `runs` changes what is shared: anyone else's change is overwritten. Ask instead.
- An answer takes a moment: ask once for each thing, and say which (a name, a place, not its number in a list that may
  have changed), so the second to ask gets nothing.
- `tools/tests/smoke/together.mjs` plays every such game as three phones in a second or two (leaving, dropping, coming
  back, a second round), with nothing to write. The kit's own hard cases: `kit/tests/shared.mjs`.

## Lockstep, for two phones and split-second fighting (`together: { lockstep: true }`, `kit/duo.js`, `kit/lockstep.js`)

Both phones run the whole match, and only button presses cross (fighters, run-and-gun).

```js
// in begin(k, link, data), once the host picks Start:
const ls = new k.net.Lockstep(link);               // input delay measured from the connection (link.delay)
// each step:
ls.poll(); ls.local(bits);
while (ls.ready()) { step(ls.inputs()); ls.advance(hash); }
```

`link.send`, `link.receive()`, `link.queue`, `link.closed`, `link.isHost` carry lobby messages. Inputs go a few
frames at a time (the server limits messages) and are scheduled ahead by the round trip, so a slow connection
feels a little laggy rather than stuttering. The game's step must be deterministic: its own seeded random
numbers, no clocks, nothing outside its inputs. Examples: `games/knockabout/sim.js`, `games/rivet/`.
Tests: `kit/tests/duo.mjs` (real server), `games/knockabout/tests/play.mjs`, `games/rivet/tests/duo.mjs`.

## By itself (`k.online`)

A room with messages of its own (`kit/online.js`), for what the above can't say: Cragmoor's land is too big to share whole
(`games/cragmoor/together.js`). Not for a new game. A message type an older app doesn't know is ignored there: add types,
don't change them.

## Things to know

- If a phone goes to the home screen or locks, iOS stops it: a room's host hands over; a lockstep game waits
  10 s for it, then ends. The same for a lost connection: back within 10 s, nothing sent was lost.
- Every message is relayed: keep them small and under ~20 a second per phone (the server takes 150 frames a
  second, the kit packs what is sent within 25 ms into one frame).
- Tests can't use real phones or mobile data: say so when you report multiplayer work.
