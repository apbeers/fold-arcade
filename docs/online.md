# Online: players, cloud saves, worlds, rooms and play over the internet

The platform server (`server/`, Django on one Heroku dyno) is the arcade's online backbone, shared by every
game. It keeps **players and their devices**, **cloud saves** (every game and all arcade settings), **shared
worlds and short-lived rooms** with invite codes, and helps phones **play together**: presence, a host lease,
a relay for their messages and chat. **It never runs a game:** one phone hosts, the others connect to
it. Everything still works offline; the server is an extra that the kit syncs with when it can.

Server: `https://fold-arcade-01fd476582a6.herokuapp.com` (health: `GET /api/health`). Code, tests, admin and
deploy: `server/AGENTS.md`. In the arcade only `kit/vault-cloud.js` talks to the save and sync API below
(`kit/AGENTS.md` → Where saves live); test it locally with `?server=http://localhost:<port>`.

## Basics

- JSON in and out. Ids are UUID strings. Times are ISO 8601 UTC with milliseconds (`2026-12-21T10:00:00.000Z`);
  never compare them with the phone's clock: the server also gives durations (`ttl`, `retry_after`, seconds).
- **Auth:** every `/api/me…`, `/api/worlds…`, `/api/join` and `/api/invites…` call sends
  `Authorization: Bearer <device token>`. The token is returned once, when the device signs in; keep it in the
  device's storage (it is the device's identity: never show it, never put it in a URL or QR code).
  `401 unauthorized` = the token is unknown or the device was signed out: drop it and sign in again.
- CORS allows `https://andrewbeers.me` and `http://localhost:*` / `http://127.0.0.1:*` (tests).
- **Errors:** `{"error": "<code>", "message": "<plain words>", ...}` with the HTTP status below. Show
  `message` only if nothing better fits; branch on `error`.

| Status | `error` | Meaning |
|---|---|---|
| 400 | `bad_request` | Malformed input (the message says which field) |
| 401 | `unauthorized` | No or unknown token: sign in again |
| 403 | `owner_only` | Only the world's owner can do that |
| 404 | `not_found` | No such thing, or you aren't a member |
| 404 | `code_invalid` | A code is wrong, used up (Once), replaced (New code) or its room closed |
| 404 | `code_expired` | An "add me" request expired or was already collected |
| 405 | `method_not_allowed` | |
| 409 | `host_taken` | Someone else holds the lease (`host`, `epoch`, `retry_after` included) |
| 409 | `not_host` | Renew/release by a device that no longer holds the lease (current `host`, `epoch` included) |
| 409 | `not_present` | Claim/hand-over needs the device(s) to be in the world on the socket |
| 409 | `owner_away` | "Friends can play without me" is off and the owner isn't there |
| 409 | `id_taken`, `too_many_devices`, `too_many_worlds`, `too_many_invites`, `world_full`, `owner_stays`, `not_persistent` | Limits and rules (messages explain) |
| 413 | `too_big`, `quota_full` | Request/piece too big; cloud storage full |
| 429 | `rate_limited` | Slow down: `retry_after` seconds (also the `Retry-After` header) |

## Codes

All codes are lowercase words from one 256-word list, joined by `-` (e.g. `otter-maple-ruby-cedar`). The
server accepts any case and any spaces/punctuation between words, so people can type them loosely. **The
number of words says what a code is**, so one "Scan or type a code" box handles all four:

| Words | Code | Lives | Used for |
|---|---|---|---|
| 6 | **Private code** (player code) | Until "Reset private code" | Sign another device in as this player (sync). **Secret: works like a password, never shared** |
| 5 | **Friend code** | Until "New friend code" | Lets someone add this player as a friend and nothing else (no saves, settings, devices or sign-in). **Safe to share**: it is what My code shows |
| 4 | Invite code | Always: until "New code"; Once: one join; both: until the room closes | Join a world or room |
| 3 | "Add me" code | 10 minutes, once | A new device asks a signed-in one to let it in |

QR codes carry a link so a phone's own camera opens the arcade:
`https://andrewbeers.me/fold-arcade/#p=<player code>`, `#w=<invite code>`, `#a=<add-me code>` (in the
fragment, so codes never reach any server's logs). The kit's scanner accepts the link or the bare words.

## Players and devices

A player has an `id`, a `name` (random like "Mossy Wren", changeable any time, not unique), a `color`
(`#rrggbb`) and an `icon` (a short id like `wren`; the kit maps it to a picture, with a default for unknown
ones). Each browser/app is a **device** with its own token.

| Call | Body | Answer |
|---|---|---|
| `POST /api/players` | `{name?, label?}` | `201` signed-in: `{player, device, token, code}`. First launch online |
| `POST /api/signin` | `{code, label?}` (player code) | signed-in. A second device of the same player |
| `POST /api/link` | `{label?}` | `201 {code, secret, expires, ttl}`: start "add me" (unsigned device) |
| `POST /api/link/poll` | `{secret}` | `{status: "waiting", ttl}` or `{status: "approved", player, device, token, code}` (once) |
| `POST /api/me/link/approve` | `{code}` (add-me code) | `{ok, label}`: a signed-in device lets the new one in |
| `POST /api/signin/peek` | `{code}` (player code) | `{player}`: whose card it is, for "Play as Andrew on this computer?" (counts as a code attempt) |
| `GET /api/me` | | `{player, device, lease_secs, settings: {auto_friends, show_presence}}` |
| `PATCH /api/me` | `{name?, color?, icon?, auto_friends?, show_presence?}` | same as GET; all the player's sockets get `{t:"me"}` |
| `GET /api/me/code` | | `{code, issued}`: the PRIVATE player code, for Settings → Your player (hidden until asked; never on a share card) |
| `POST /api/me/code` | | `{code, issued}`: **Reset private code** (the old one stops working; signed-in devices stay) |
| `GET /api/me/friend-code` | | `{code, issued}`: the safe 5-word friend code (made on first ask, then stable); what My code shows |
| `POST /api/me/friend-code` | | `{code, issued}`: **New friend code** (the old one stops working; friends stay) |
| `GET /api/me/devices` | | `{devices: [{id, label, created, last_seen, current}]}` |
| `PATCH /api/me/devices/<id>` | `{label}` | `{device}` |
| `DELETE /api/me/devices/<id>` | | `{ok}`: sign that device out (its sockets get `signed_out`) |

`label` is free text up to 40 characters ("Phone", "Laptop"); the kit can guess it from the screen.
"Signed-in" answers: `{player: {id, name, color, icon, created}, device: {id, label, ...}, token, code}`.

**Flows.** First launch with a connection: `POST /api/players`, store `token`, then sync (below).
*My code* (friends): `GET /api/me/friend-code` → QR of `#f=<code>`. *Private code* (Settings, behind a confirm): `GET /api/me/code` → QR of `#p=<code>`, never shared. *Scan on the new device*: `POST /api/signin`,
store the token, pull everything. *Reverse ("add me")*: the new device calls `POST /api/link`, shows `#a=<code>`
and polls `/api/link/poll` every 2 s; the signed-in device scans it and calls `/api/me/link/approve`; the
next poll returns the token. A player has at most 20 devices.

## Cloud saves

On for everything, always: every game's saves and the arcade's own settings (favourites, controls,
achievements, stats, options) sync to every device of the player. Two kinds of **store**:

- **The player's store for a game**, `game` = the game id, or `platform` for arcade-wide data:
  `GET|POST /api/me/saves/<game>`. `GET /api/me/stores` lists them: `{stores: [{game, seq, size, updated}]}`
  (a new device uses it to see which games have data).
- **A world's store** (members share it): `GET|POST /api/worlds/<id>/saves`. Rooms have none.

A store holds **pieces**: a `key` (1–200 visible ASCII characters, no spaces; the game chooses, e.g. `save`,
`hiscores`, `meta`, `chunk:3:-2`) and any JSON `data`. Every write gets a revision number `rev` from the store's
counter `seq` (1, 2, 3… per store), so "what changed since N" is exact. Big games save in many small pieces
(a world = `meta` + one piece per changed chunk) and only changed pieces travel.

**Push** `POST …/saves` `{pieces: [{key, data} | {key, deleted: true}, …]}` (each may add `base`):
answer `{seq, saved: [{key, rev}], conflicts: [piece…]}`.
- Without `base`: last writer wins. With `base: <rev you last saw>` (0 = "I think it doesn't exist"): written
  only if the server's piece is still at that rev; otherwise it's returned in `conflicts` (the server's copy,
  same shape as a pulled piece) and nothing is written for it. Merge and push again with the new `base`.
- Pushing identical data doesn't create a revision. A delete leaves a tombstone (`deleted: true`, `data: null`).
- Up to 200 pieces and 4 MB per push, 1 MB per piece.
- `now` (push and pull): the server's clock, for judging which of two versions is newer without trusting a phone's.
- `GET /api/worlds/<id>/saves?mine=<key>`: `{piece}`, the last version of a piece this player wrote (null: never).
- **In a world's store** the server also decides who may write: `player.<player id>` (a player's own record) only
  that player, any time. The rest: while someone hosts, only the hosting device (send its `epoch` with the push);
  anyone else gets `hosted: true` with the server's pieces in `conflicts`, keeps its changes and tries again when
  nobody hosts. Only the owner or the host may delete: another member's delete writes nothing, is in `saved` and
  comes back in `kept` (`[piece…]`), for the device to take again.

**Pull** `GET …/saves?since=<rev>`: `{seq, until, more, reset, pieces: [{key, rev, updated, deleted, data}]}`,
oldest first. Store `until` as the next `since`. `more: true` → pull again at once. `reset: true` → the
server's store is older than your `since` (it was reset): treat the answer as a full copy.

**Sync, step by step (the kit, per store):**
1. Keep locally per store: `since` (last `until`), and per piece the `rev` you last pulled or pushed and a
   "dirty" flag for local changes not yet pushed.
2. On launch, on the socket's `{t:"changed"}` nudge (ignore ones whose `by` is your own device), when the game
   opens or the app comes back to the front: pull until `more` is false. For each piece: if not dirty locally,
   take the server's (delete on tombstone); if dirty, merge (or keep the newer by `updated`) and leave dirty.
3. After the game saves (the kit's save/resume already does this) and every ~30 s while dirty: push the dirty
   pieces with `base` = their known rev. Mark `saved` pieces clean with their new rev; resolve `conflicts`
   as in 2 and push again. Default policy: the newest save wins (by the server's clock) and the other is kept on that device; a game may merge (e.g. high scores: union).
4. Offline: just keep pieces dirty; push when online. Never make play wait for the server.

Old versions: the server archives the previous version of a piece before overwriting it, at most once every
10 minutes per piece, and always before a delete or before another device's version in a world. Staff can
restore any archived version from the admin (it comes back as a new revision, so every device pulls it). Kept:
the newest 5 of each piece and everything replaced in the last 30 days (`server/saves/tidy.py`). Storage: 50 MB
per player (all their own stores), 100 MB per world; shrinking writes always succeed.

## Worlds and rooms

One model, two uses. A **world** (`persistent: true`, the default) keeps its members for good and has a saved
store; it's in every member's list on all their devices. A **room** (`persistent: false`) is for a session like
a race: same owner, members, invites, presence, host lease, relay and chat, but **no saves**, and it
**closes by itself** once nobody has been in it for 2 minutes (its invite codes stop working; it leaves lists).

| Call | Body | Answer |
|---|---|---|
| `GET /api/worlds?game=<id>` | | `{worlds: [world], gone: [id]}`: everything the player is a member of; `gone`: worlds they were in that were deleted or left |
| `POST /api/worlds` | `{game, name, id?, persistent?, max_members?, open_without_owner?}` | `201 {world}` |
| `GET /api/worlds/<id>` | | `{world}` |
| `PATCH /api/worlds/<id>` (owner) | `{name?, open_without_owner?}` | `{world}`; present sockets get `{t:"world"}` |
| `DELETE /api/worlds/<id>` (owner) | | `{ok}`: archived (staff can restore); present players get `closed` |
| `GET /api/worlds/<id>/members` | | `{members: [{id, name, color, icon, role, joined, here}]}` |
| `DELETE /api/worlds/<id>/members/<player>` | | Owner removes a player, or a player removes themself (leave). A removed player stays out until the owner invites them again: the world's codes are replaced, and its rooms no longer open to them from the friends list |
| `GET /api/worlds/<id>/invite` (owner) | | `{invite: {code, mode: "always", created}}`: the current Always code (made on first ask) |
| `POST /api/worlds/<id>/invites` (owner) | `{mode: "once"}` | `201 {invite}`: a new one-time code |
| `POST /api/worlds/<id>/invites/reset` (owner) | | **New code**: every old code stops working; returns a fresh Always code |
| `POST /api/invites/peek` | `{code}` | `{world: {id, game, name, owner, persistent, max_members, members, member}, mode}`: for "Join Ann's world 'Riverside'?" |
| `POST /api/join` | `{code}` | `{world}`: now a member (joining again is harmless) |

`world` = `{id, game, name, owner: {id, name, color, icon}, role: "owner"|"member", persistent, max_members,
open_without_owner, created, updated, seq, members, here: [{device, player, name, color, icon}], host, epoch}`
(`seq`: the world store's latest revision, so a list can show "has new changes"; `host`: see Hosting).

- `id` lets a game register a world it already made offline under its own UUID (`POST` again is harmless;
  someone else's id → `409 id_taken`). `max_members` 1–16 (default 16). `open_without_owner` ("Friends can
  play without me") defaults to true. Only the owner invites, changes settings or removes players.
- When "Friends can play without me" is off, members can only enter while one of the owner's devices is in
  the world; when the owner leaves, everyone present gets `{t:"closed", reason:"owner_away"}` and the lease
  is dropped.

## Socket (realtime)

One WebSocket per signed-in app: `wss://<server>/ws`. Frames are JSON text objects with a type `t`, ≤ 64 KB.
Any client frame may carry `id` (string or number); replies and errors echo it with `for: <t>`.

| App sends | Server answers / does |
|---|---|
| `{t:"hello", token}` (first, within 10 s) | `{t:"welcome", player, device, lease_secs}`; bad token: error + close 4401 |
| `{t:"enter", world}` | `{t:"entered", world, here, host, epoch}`; everyone present gets `presence`. Entering another world leaves the current one (one at a time) |
| `{t:"leave"}` | `{t:"left"}`; others get `presence` with `gone` |
| `{t:"relay", to: <device>, data}` | `{t:"relay", world, from, data}` to that device (≤ 8 KB; 150/s) |
| `{t:"chat", text}` | `{t:"chat", world, from, player, name, text, at}` to everyone present, sender too (≤ 300 chars; 5 per 5 s). Never stored |
| `{t:"status", game, detail}` | What this app is doing, for friends: a game id or null, detail ≤ 40 chars (a world or map); 20 per 10 s |
| `{t:"ping"}` | `{t:"pong", at}` |

Server pushes: `presence {world, here, gone?}` (`gone`: devices that left on purpose or were removed; one missing without it lost its connection and may be back) · `host {world, host, epoch}` (the host changed) ·
`changed {game | world, seq, by}` (a store changed: pull it) · `worlds` (your list changed: refetch) ·
`world {world}` (settings changed) · `me {player}` (renamed on another device) · `friends` (a friend came,
went or changed what they play: refetch) · `ask {ask}` (someone asks to join your world) · `asked {ask}` (your
ask was answered) · `asks` (your asks list changed) ·
`closed {world, reason: "owner_away" | "removed" | "left" | "deleted"}` · `signed_out` (then close 4401) ·
`error {code, message, for?, id?}` (codes as in the HTTP table).

Close codes: 4401 unauthorized, 4403 origin not allowed. Reconnect with backoff (1, 2, 4… up to 30 s), then
`hello` and `enter` again: presence lives in memory and empties when the server restarts.

## Friends

Anyone you play with becomes a **friend**: entering a world with someone present, or joining by an invite,
adds both ways (`auto_friends`, default on; off: only invites add). A removed friend stays removed until
whoever removed them adds them, gives them a new invite or says yes to their ask. Friends see each other online (`show_presence`, default on) with
the game and detail from the socket's `status` frame and the world they're in.

| Call | Body | Answer |
|---|---|---|
| `GET /api/me/friends` | | `{friends: [player + {since, online, playing: {game, detail, world: {id, name, game, persistent, owner, join: "join"\|"ask"}}}], settings}`, online first |
| `DELETE /api/me/friends/<player>` | | `{ok}`: removed both ways |
| `POST /api/me/friends/join` | `{world}` | `{world}`: in as a member when allowed (a member already, or a friend's open room); else `403 ask_needed`, `409 world_full` |
| `POST /api/friends/peek` | `{code}` (friend code) | `{player, already}`: whose code it is, for "Add Ann as a friend?"; adds nobody; same errors and limit as add |
| `POST /api/friends/add` | `{code}` (friend code) | `{friend: player, already}`: both ways, like an invite (also brings back a friend you removed). `404 code_invalid` (wrong, replaced, not a 5-word code, or its player removed you), `409 self`; 10 tries a minute per IP and per device (`RATE_FRIEND_ADD`) |
| `GET /api/asks` | | `{incoming: [ask], outgoing: [ask]}` (open asks to your worlds; your own) |
| `POST /api/asks` | `{world}` | `{ask}`: ask the owner to join (a friend of the owner or of someone in it; `409 already_member`; 10 a minute) |
| `POST /api/asks/<id>` (owner) | `{answer: "yes"\|"no"}` | `{ask}`; yes: a member, and friends. Asks last 10 minutes |

`ask` = `{id, world: {id, name, game, ...}, from: player, created, answer: null | "yes" | "no", answered}`.

## Hosting (phone-hosted play)

One present device **hosts** (runs the game's authority); the rest connect to it.
The **host lease** says who: `host = {device, player, name, epoch, until, ttl}` or `null`.

| Call | Body | Answer |
|---|---|---|
| `POST /api/worlds/<id>/host/claim` | | `{host, epoch, lease_secs}` if nobody holds a valid lease (or you already do); else `409 host_taken` with `retry_after` |
| `POST /api/worlds/<id>/host/renew` | `{epoch}` | `{host, epoch, lease_secs}`; `409 not_host` if you lost it, `409 not_present` if you aren't in the world on a socket |
| `POST /api/worlds/<id>/host/release` | `{epoch, to?: <device>}` | Hand over to a present member (`to`) or free it; everyone gets `host` |

- Lease: `lease_secs` = 10. The host renews every 3 s. A lease not renewed for 10 s lapses. When the host's
  socket closes (it left, or its phone dropped), its lease is cut to `HOST_GONE_SECS` (2 s), so another
  member takes over within a couple of seconds; a host back on a new socket within that time keeps it.
- Claims are one atomic compare-and-set: when several claim at once exactly one wins; `epoch` goes up by one
  for each new host, and every message from a host should carry its epoch so peers ignore an old host.
- Claiming needs the device present (`enter` first). With "Friends can play without me" off, only the owner
  or someone while the owner is present can claim.

**What the kit does** (`kit/online.js`, used through `k.online`; see "Add online play to a game" below):
1. `enter`. If `entered.host` is null: claim. If you win, you host. If `host_taken`, connect to the host.
2. Talk to the host through `relay` (the server passes it on and keeps nothing). Frames are at most 8 KB as
   the server measures them (JSON, non-ASCII escaped), 150 a second per phone; the kit packs and splits.
3. Host: renew every 3 s; on `not_host`, stop hosting at once and reconnect as a guest. On leaving
   (pause → Quit, Home, app hidden for long), `release` with `to` = a present member (e.g. the one with the
   best link), or without `to`.
4. Guests: on `host` with a new device, reconnect to it. If the host's link drops (or it vanishes from
   `presence`) and no `host` event comes, wait `retry_after`/`ttl`, then claim; the winner hosts, the rest
   reconnect to it. The new host loads the world from its own copy (synced via the world's store).
5. Chat goes over the socket (`{t:"chat"}`); nothing is saved.
6. A phone whose connection drops is kept for 10 s: the others don't see it leave, and what was sent either way
   arrives when it's back (`kit/peer.js`: numbered frames, sent again until answered). After that it has left;
   back later, it joins again and is told it missed things. A host away for more than `HOST_GONE_SECS` loses its place, and is
   told what the new host never got from it. The kit pings the server, and replaces a socket nothing comes from.
7. Every game message carries the host's epoch. A guest's messages sent with `{ resend: true }` from 3 s
   before it last heard the host go again to a new host, and a new host's to guests still linking up. The host says "still here" every
   second on each link; a guest that hears nothing for 4 s links again and may claim (a frozen host).

## The debug log

Join steps are logged by both sides (`server/AGENTS.md`, "The debug log"). The kit sends the current join
attempt's id as `?j=<id>` on join, invite, ask, friend and world calls, as `join` in the socket's `enter`, and in
its `hi` to the host. `POST /api/debug/log` `{kit, sha, platform, standalone, online, visible, events: [{kind,
level, join, world?, ago, detail}]}` (≤ 50 events, ≤ 40 KB, 30 a minute per IP, signing in optional) takes a
phone's queued events. Relayed frames are measured as JSON with non-ASCII escaped: keep them under 8 KB.

## Add online play to a game

The game runs on the host's phone; the kit does the rest. The top of `kit/online.js` lists a room's calls and events:

```js
const w = await k.online.create({ name: 'My race', max: 4 });        // a room (persistent: true: a world)
// or: const w = await k.online.join(await k.online.askCode());     // a friend's code, typed or scanned
const room = k.online.enter(w.id, { info, handOver: () => snapshot }); // snapshot: what the next host needs
await room.ready;                                                    // in; rejects with .code (owner_away…)
const inv = await k.online.invite(w.id); k.online.showInvite(inv.code, { link: inv.link });
// each step:
for (const { type, data, from } of room.poll()) {
  // your messages, plus 'join' (data: their info and name), 'leave', 'end', and
  // 'host' (data.me: you host now, from your own copy; data.snapshot from a host that left gracefully)
}
room.send('pos', me, undefined, { live: true });   // to everyone, only worth having now; send(type, data, 0) to the host, whoever it is
room.send('act', a, 0, { resend: true });      // a guest's action: sent again to a new host if this one drops
room.leave();                                  // hands the host over first (also when the app is hidden)
```

`chat: true` in the game turns on the chat overlay. `k.online.world(id)`, `setOpen(id, on)` ("Friends can play without me") and `k.online.room` are there for menus.
Examples: `games/_template/game.js` (smallest), `games/karts/online.js` (a race room: the host runs the race
and the computer karts, each phone drives its own kart), `games/cragmoor/together.js` (a world: QR and
online share one protocol). Tests: `bots/kit-online.mjs` (the module's contract: several phones in one
process against the real server, `bots/karts-online.mjs`, `bots/cragmoor-online.mjs`.

## Worked examples

**Cragmoor-style shared world (persistent).** Ann puts a world online: the game calls
`POST /api/worlds {game:"cragmoor", name:"Riverside", persistent:true, id:<the world's UUID>}` and from then on pushes
`meta` and changed `chunk:x:z` pieces to `/api/worlds/<id>/saves`. Pause → "Invite a friend": `GET …/invite`,
show the QR (`#w=`) and the words; options there: "One-time code" (`POST …/invites {mode:"once"}`) and
"New code" (`…/invites/reset`). Bob scans: `POST /api/invites/peek` → "Join Ann's world Riverside?" → `POST
/api/join`; the world is now in Bob's list on all his devices. Bob opens it: pull the world's store, socket
`enter`, claim or connect to Ann's phone. While Bob hosts (Ann away, "Friends can play without me" on), Bob's
phone pushes the world's pieces; Ann's devices get `changed` and pull them.

**Kart-style race (room).** Bob taps "Race online": `POST /api/worlds {game:"karts", name:"Bob's race",
persistent:false, max_members:4}`, `enter`, `claim` (Bob hosts), shows `GET …/invite` as QR/words. Friends scan,
`join`, `enter`, see each other in `presence`, talk to Bob through the relay and race with the lockstep
or session model from `docs/multiplayer.md` over that link. If Bob drops mid-race, the lease lapses and one
racer takes over by `claim`. When everyone leaves, the room closes after 2 minutes; nothing was saved (race
results go in each player's own `karts` store if the game keeps them).

## Limits

| What | Limit |
|---|---|
| Request body / push | 4 MB, 200 pieces |
| Piece | 1 MB of JSON |
| Pull answer | 2 MB or 500 pieces (`more: true`) |
| Storage | 50 MB per player (own stores), 100 MB per world |
| Devices / owned worlds / members | 20 per player / 100 per player / 16 per world (or `max_members`) |
| Unused Once codes | 50 per world |
| Requests | 600 a minute per device; code attempts (sign in, join, peek, approve) 10 a minute per IP and per device (`RATE_CODES`), friend-code adds the same (`RATE_FRIEND_ADD`); asks 10 a minute; new players and add-me requests 30 an hour per IP |
| Socket | frame 64 KB, relay 8 KB (150/s), chat 300 chars (5/5 s) |
| Name / world name / device label | 1–24 / 1–40 / 0–40 characters |

## Why one dyno and Channels

Realtime uses **Django Channels WebSockets on uvicorn, one process, in-memory channel layer**: one socket per
app carries relayed messages, chat, presence and the server's nudges both ways with no polling, which keeps
load tiny; WebSockets work in every browser the arcade supports; and one process means presence, socket groups
and rate-limit counters are plain memory: nothing else to run or pay for. Everything that must survive a
restart (players, saves, worlds, invites, the host lease) is in Postgres, and the lease is a single conditional
UPDATE, so it stays correct anyway. SSE + POST was the alternative; it needs a request per relayed message
and still a fan-out in memory, so it would be heavier for the same result. Scaling past one dyno would need a
Redis channel layer and presence in Redis: not needed at this size.
