# Online play, under the hood

For a new game you need only `docs/multiplayer.md`. This is for changing `kit/online.js`, `kit/peer.js`, `kit/vault-cloud.js`
or what they ask of the server. Every call, message, code and limit is in `server/API.md`.

## The idea

One small server (one Heroku dyno) keeps players, cloud saves, worlds and who is present, and passes messages on. **It never
runs a game.** In each world or room one phone is the **host** and runs it; the others send it what they do. So the server
stays cheap, knows no game's rules, and a game works alone with no server at all.

- A **world** keeps its members and its saves. A **room** is for one session: no saves, gone 2 minutes after everyone left.
- **Codes:** four words invite someone into a world. Five words (My code) only add a friend. Six words sign a device in as that player: a password, never shared.

## Who hosts

The server gives one phone a **lease** of 10 seconds, which it renews every 3. Claiming is one atomic step, so exactly one wins.
Each new host gets a higher `epoch`, and every game message carries it: that is how phones ignore an old host that wakes up.

1. `enter`. No host: claim. Someone is: link to them.
2. Not renewed, or its connection gone for 2 s: another phone claims, from its own copy of the world. On `not_host` a phone stops
   hosting at once.
3. Leaving on purpose hands over to someone present.
4. A guest that hears nothing for 4 s links again and may claim (the host's phone froze). The host says "still here" every second.

## Messages

- All through the server's relay, at most 8 KB each (measured as JSON with non-ASCII escaped) and 150 a second a phone. The
  kit packs small ones and splits big ones.
- A phone whose connection drops is kept for 10 s: nobody sees it leave, and what was sent arrives when it is back
  (`peer.js` numbers frames and sends them again until answered). Later than that it joins again.
- What a guest sent with `{ resend: true }` goes again to a new host if the old one may not have dealt with it.
- Chat goes over the socket and is kept nowhere.

## Cloud saves

`vault-cloud.js` pulls what changed since last time, on launch, on the server's nudge and on coming back, then pushes what
changed here with the revision it was based on. If the server has moved on, both versions meet on the phone: the newest by the
server's clock wins, scores merge, the other is put aside (`docs/saves.md`). In a world's store only the hosting
phone writes, and each player their own record, so two phones never fight over one world.

## Trying it

- `?server=http://localhost:<port>` points the arcade at another server; tests start their own
  (`tools/tests/lib/platform-server.mjs`, needs `uv`). `lib/fakecloud.mjs` holds rooms in memory for quick bots.
- `kit/tests/online.mjs` is the contract: several phones in one process against the real server.
- When joining didn't work for someone: the debug log, `server/AGENTS.md`. Every attempt has an id both phones and the server use.
