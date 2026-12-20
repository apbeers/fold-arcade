# Online play: accounts, cloud saves and always-on servers

The arcade works fully offline; online play is an extra. A Django app (`server/`, deployed to Heroku) keeps:

- **Accounts without passwords.** Each phone gets a random id (UUID v4) and a random character name the first
  time it goes online. The id *is* the account: no password, no login. Settings shows it, lets you rename,
  download a recovery file (`fold-arcade-account.json`: the id) and load one on another phone or browser.
  Preferences and cloud saves come back with it.
- **Cloud saves** per account, per game and slot, every version kept (staff can roll back).
- **Game servers.** Anyone can create one from the app; it has a UUID. Its QR code and the id as text are
  shown so others can join; every phone that joined remembers it and can rejoin any time. The server's world
  keeps running on the server (a headless copy of the game), so nobody's phone has to host.
- **Staff admin** (`/admin/`, Django staff accounts only) to manage accounts, servers, saves and worlds,
  restore old ones. Nothing is deleted by default: deleting archives (`archived_at`), and archived things can be
  restored.

Games are modules: each online game has a Django module (`server/games/<id>.py`: limits, validation) and, if
its world runs on the server, a world host (`server/world/<id>.mjs`). Cragmoor is the first.

## Pieces

| Piece | Where | Runs |
|---|---|---|
| Django project (API, admin, websockets via Channels) | `server/` (`uv`, `pyproject.toml`, `uv.lock`) | Heroku web dyno: `uvicorn` (ASGI) |
| World worker (Node): runs each open server's world with the game's own code | `server/world/` | the same dyno, started beside uvicorn by `server/bin/start` (or a `worker` dyno) |
| Client (accounts, cloud saves, online links) | `kit/online.js` | the phone |
| Cragmoor online menu, dedicated-host mode | `games/cragmoor/online.js`, `together.js` | the phone / the worker |
| Deploy | `.github/workflows/server.yml` | GitHub Actions → Heroku (secrets `HEROKU_API_KEY`, `HEROKU_APP`, `HEROKU_EMAIL`) |

The phone finds the server at `ONLINE_URL` in `kit/online.js` (the Heroku app `fold-arcade`; if emptied, online play
says it isn't set up yet and sends nothing; set it to `https://<app>.herokuapp.com`; overridable with
`localStorage['fold-arcade.online-url']` and `?online=<url>` for tests).

## HTTP API (JSON; CORS open to the arcade's origins)

All ids are UUID strings. Unknown or archived ids → 404. Bodies and answers are JSON.

| Method, path | Body | Answer |
|---|---|---|
| `POST /api/devices` | `{}` | `201 { id, name, prefs: {}, created }`: a new account with a random name (adjective + creature, e.g. "Mossy Wren") |
| `GET /api/devices/<id>` | | `{ id, name, prefs, created }` (also marks `last_seen`) |
| `PATCH /api/devices/<id>` | `{ name?, prefs? }` (name 1–24 chars) | the device |
| `GET /api/devices/<id>/saves` | `?game=<id>&prefix=<slot start>` (optional) | `[{ game, slot, version, updated, size }]` |
| `GET /api/devices/<id>/saves/<game>/<slot>` | | `{ data, version, updated }` or 404 |
| `PUT /api/devices/<id>/saves/<game>/<slot>` | `{ data, version }` (≤ 5 MB) | `{ updated }`; the previous one becomes a revision; 413 "cloud storage full" over the account's `DEVICE_SAVES_MAX_BYTES` (200 MB). A world backed up in parts uses slots `wb:<world>` (index) and `wb:<world>:<part>` (`kit/AGENTS.md` → Online) |
| `GET /api/devices/<id>/servers` | | servers this account joined: `[{ id, game, name, owner_name, last_joined }]` |
| `POST /api/servers` | `{ device, game, name? }` | `201 { id, game, name, owner, created, ws }` (`ws`: the websocket path) |
| `GET /api/servers/<id>` | | `{ id, game, name, owner_name, online: [names], created }` |
| `GET /api/health` | | `{ ok: true, worker: bool }` |

`<slot>` is the kit's save name (`save`, or a game's world key); `data` is any JSON. Typed arrays are sent
as `{ $ta: 'Uint8Array', d: '<base64>' }` (as `kit/backup.js` does).

## Websockets (Django Channels)

Messages are JSON text frames.

### Players: `/ws/play/<server_id>/?device=<device_id>`

On connect the server checks both ids, records that the device joined (for its servers list) and tells the
world host. Then frames are passed through unchanged:

- phone → server: `{ m: <message> }`: one Session link message (what `kit/session.js` sends on a link).
- server → phone: `{ m: <message> }` from the world host, or `{ sys: 'closed', reason }` (server archived,
  world failed to open, full) before the socket closes, or `{ sys: 'waiting' }` while the world is opening.

So on the phone an online server is just another link for `Session`: `pair(false)` returns a link whose
`send(msg)` sends `{ m: msg }` and whose `receive()` returns the `m`s that arrived.

### World worker: `/ws/host/?token=<WORLD_TOKEN>`

One connection from the worker; it hosts every open server. Django → worker:

| `op` | fields | meaning |
|---|---|---|
| `open` | `room, game, name, settings` | a player arrived at a server with no running world: start it |
| `join` | `room, player, device, name` | a player connected (`player`: a small number the worker uses as the link id) |
| `leave` | `room, player` | they disconnected |
| `msg` | `room, player, m` | a message from that player |
| `close` | `room` | archived by staff, or idle: save and stop |
| `dbr` | `rid, value` / `rid, error` | the answer to a `db` request |

Worker → Django:

| `op` | fields | meaning |
|---|---|---|
| `ready` | `room` | the world is up (players waiting get the first messages) |
| `msg` | `room, player, m` | a message to that player |
| `kick` | `room, player, reason` | close that player's socket |
| `db` | `rid, room, act: get\|set\|del\|keys, key?, value?, prefix?` | the world's storage (`k.db`), per server |
| `failed` | `room, reason` | the world couldn't open: players get `{ sys: 'closed', reason }` |

The worker keeps a world in memory while anyone is connected, and for `IDLE_SECS` (5 minutes) after the last
player leaves; then it saves and stops. Storage: `WorldEntry(server, key, value)` rows (key as the game uses
it in `k.db`, e.g. `<worldId>:<cx>,<cz>`), never deleted (overwritten values are not kept; the server's
save JSON is kept as revisions like cloud saves).

## Data model (Django)

- `Device`: `id` (UUID), `name`, `prefs` (JSON), `created_at`, `last_seen`, `archived_at`.
- `GameServer`: `id` (UUID), `game`, `name`, `owner` → Device, `settings` (JSON), `created_at`, `last_active`,
  `archived_at`.
- `Membership`: `server`, `device`, `first_joined`, `last_joined`.
- `CloudSave`: `device`, `game`, `slot`, `data` (JSON), `version`, `updated_at`, `archived_at`; unique per
  (device, game, slot).
- `SaveRevision`: `save`, `data`, `version`, `saved_at`: every previous version.
- `WorldEntry`: `server`, `key`, `value` (JSON), `updated_at`; unique per (server, key).

Admin: every model listed, searchable by id and name; "Archive" and "Restore" actions; the delete action and
delete button are off (`has_delete_permission` false), so staff archive instead. A save's revisions can be
restored from its page. `manage.py createsuperuser` makes the owner's staff account.

## Cragmoor online

- Title screen and Options: **Online servers**: Create (name it; shows a QR and the id as text to copy),
  Join (scan a QR, or type/paste an id), and the list of servers you joined (rejoin).
- Joining an online server is joining as a guest (`together.js`), over the online link. The world on the
  server is the host: a headless Cragmoor in the worker (`server/world/cragmoor.mjs`) with `T.dedicated`:
  no host player is drawn or sent, creatures chase guests, chunks load around guests, the host never dies.
- Its world lives on the server (`WorldEntry`); each guest's own copy is kept on their phone as a shared
  world, as with phone-hosted play.
