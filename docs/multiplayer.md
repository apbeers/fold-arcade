# Playing on several phones

Multiplayer is part of the kit and goes through the platform server (how: `docs/online.md`): phones join with a
code (QR or four words), a friend's Join button or a link, from anywhere. It needs the internet on each phone;
everything single-player stays offline. The server only passes messages on (and keeps worlds' saves and who
hosts): **one player's phone runs the game**. There is no direct phone-to-phone link and no pairing without
the internet. A new game reuses one of the two models below; it never builds its own networking, nor its own
screens: hosting, inviting, joining, the lobby and the words for what goes wrong are the kit's (`together` in the
game module: `kit/together.js`).

## Model 1: lockstep, two phones run the same game (`together: { lockstep: true }`, `kit/duo.js`, `kit/lockstep.js`)

For games where both phones simulate the whole match (fighters, run-and-gun). Only button presses cross.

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

## Model 2: host-led room, up to four phones or more (`together`, `kit/online.js`)

For games with one world the host owns (Cragmoor, Kart Rally online). Guests send what they do; the host
sends the world; if the host leaves or drops, another phone takes over. The room's calls and
events are at the top of `kit/online.js`; the smallest example is `games/_template/game.js`. Guests send with
`room.send(type, data)`; add `{ live: true }` for positions (an old one is worth nothing) and `{ resend: true }` for what must
not be lost when the host changes, or when a player's connection never comes back (the host's 'leave' then has `unsent`; a guest's own: `room.unsent()`). A message type an older app doesn't know is ignored there: add types, don't change them. `chat: true` adds the chat overlay. Big messages are split for you; `new k.net.Smooth({ delay, angles })` smooths other players.
Examples: `games/cragmoor/together.js`, `games/karts/online.js`. Tests: `kit/tests/online.mjs`,
`games/cragmoor/tests/together.mjs`, `games/karts/tests/online.mjs`, `games/cragmoor/tests/online.mjs`.

## Things to know

- If a phone goes to the home screen or locks, iOS stops it: a room's host hands over; a lockstep game waits
  10 s for it, then ends. The same for a lost connection: back within 10 s, nothing sent was lost.
- Every message is relayed: keep them small and under ~20 a second per phone (the server takes 150 frames a
  second, the kit packs what is sent within 25 ms into one frame).
- Tests can't use real phones or mobile data: say so when you report multiplayer work.
