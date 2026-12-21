# Playing on several phones

Multiplayer is part of the kit, with no server: phones pair by showing each other QR codes and then talk
directly over WebRTC. They need the same Wi-Fi, or one phone's personal hotspot (which works with no
internet). A new game reuses one of the two models below; it never builds its own networking.

## Pairing: `k.net.host()` / `k.net.join()` (`kit/net.js`)

Opens the kit's pairing screen (QR code on the game screen, camera scanning; on a computer, paste the code)
and resolves to a link: `link.send(json)`, `link.receive()` (poll each step), `link.open`, `link.closed`,
`link.isHost`.

## Model 1: lockstep, two phones run the same game (`kit/lockstep.js`)

For games where both phones simulate the whole match (fighters, racers). Only button presses cross the link.

```js
const ls = new k.net.Lockstep(link, { delay: 3 });
// each step:
ls.poll(); ls.local(bits);
while (ls.ready()) { step(ls.inputs()); ls.advance(hash); }
```

The game's step must be deterministic: its own seeded random numbers, no clocks, nothing outside its inputs.
Example: `games/knockabout/sim.js`. Test: `tools/tests/bots/knockabout.mjs` (two fake phones over a laggy link)
and `tools/tests/browser/twophones.cjs` (two real pages).

## Model 2: host-led session, up to four phones (`kit/session.js`)

For games with one world the host owns (Cragmoor). Guests send what they do; the host sends the world.

```js
const s = k.net.session({ max: 4, info });
await s.invite();            // host: pair one more phone (again for each)
await s.join();              // guest: resolves to your player number (host is 0)
s.send(type, data, to);      // to one player, or everyone else without `to`
s.poll();                    // each step: { type, data, from }, plus 'join', 'leave', 'end'
const sm = new k.net.Smooth({ delay, angles });   // smooth other players: push(id, state), sample(id)
```

Big messages are split for you. Example: `games/cragmoor/together.js`. Tests: `tools/tests/bots/together.mjs`
and `tools/tests/browser/together.cjs`.

## Online: friends anywhere (`k.online`, `kit/online.js`)

The same session over the internet: worlds and rooms on the platform server, invite codes, host swaps when
the host drops or leaves, a relay when phones can't link directly, and chat. See "Add online play to a
game" in `docs/online.md`. Two-phone QR pairing stays for playing with no internet.

## Things to know

- If a phone goes to the home screen or locks, iOS drops the connection; games should notice and recover.
- Tests can pair pages and fake links, but not scan real cameras or use two real phones: say so when you
  report multiplayer work.
