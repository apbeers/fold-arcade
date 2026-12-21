# The platform server (`server/`)

Django app on one Heroku web dyno: players and devices, cloud saves, shared worlds and short-lived rooms,
invites, presence, the host lease, WebRTC signalling, relay and chat. **It never runs a game** and has no
game-specific code: every game uses it the same way. The client contract is `docs/online.md`; keep it exact
when you change behaviour (it's what the kit is built against).

| Path | What it is |
|---|---|
| `fold/settings.py` | Settings from env vars; every limit the apps rely on (bottom) |
| `fold/api.py` | `@api` decorator: methods, `Authorization: Bearer` device auth, rate limits, JSON errors |
| `fold/urls.py`, `fold/asgi.py` | HTTP routes (`/api/…`, `/admin/`), the `/ws` socket |
| `fold/pool.py` | A fixed pool of `DB_THREADS` (default 4) database threads, one kept connection each, shared by HTTP requests and the socket's database calls (`pooled`); keep it well under Postgres's connection limit |
| `fold/cors.py`, `fold/archive.py`, `fold/admin_tools.py` | CORS, archive-instead-of-delete, admin helpers |
| `accounts/` | `Player` (private player code + safe `friend_code`), `Device`, `LinkRequest`; word codes (`codes.py`: 6 private, 5 friend, 4 invite, 3 add-me), names (`names.py`), views |
| `worlds/` | `World` (world or room: `persistent`), `Member`, `Invite`; `lease.py` (compare-and-set), `presence.py` (in memory), `rooms.py` (idle rooms close), `consumers.py` (the socket), views |
| `friends/` | `Friend` (both ways; removed stays removed; `POST /api/friends/add` by friend code is an explicit add), `Ask` (ask to join); `services.py` (auto-add, who may join, presence for friends), views |
| `saves/` | `Store`, `Piece`, `PieceRevision`; `services.py` (push, pull, archive, restore, nudges), views |
| `templates/admin/` | The admin's restore page |
| `tests/` | pytest; `test_three_clients.py` is the end-to-end story |
| `bin/start`, `Procfile` | uvicorn, one process (presence lives in memory); migrations run on release |
| `bin/smoke.py` | Smoke test against a running server: `uv run python bin/smoke.py <url>` |

## Rules

- No game logic, ever. A game-specific need becomes a generic option (like `persistent`, `max_members`).
- One process: anything shared across requests in memory (presence) assumes it. State that must survive a
  restart goes in the database. Host lease changes are single conditional UPDATEs only.
- Never hard-delete player data: archive (`archived_at`) or keep a revision. Staff restore from `/admin/`.
- Chat, signals and relayed messages are never stored or logged (the debug log keeps only a signal's type and counts).
- Change a model → `uv run python manage.py makemigrations`; CI fails on missing migrations.

## The debug log

For "joining didn't work": one table (`diag_debugevent`, app `diag/`) holds what the server saw and what the
phones sent (`kit/clientlog.js`): invite made/shown/peeked/redeemed, friend join and asks, every refusal with
its error code, sockets opening and closing (close codes), rooms entered and left, host taken/lost, signal
types, relay use, link progress on each phone (direct or relay, how long), join timeouts, JS errors. All
warnings and errors (Django's and ours, tracebacks too) land there and on stdout (Heroku "View logs").
Never in it: codes, tokens, chat, SDP, candidates, IP addresses (`diag/redact.py`, `tests/test_debug_log.py`).
Kept 14 days, at most 20 000 rows from the server and as many from phones; rate limited; written on a pool
thread, so it never slows or breaks a request.

**Reading it** (read-only; anything wrong is a plain 404). The key goes in the `X-Debug-Key` header, never in a
URL: the app's `DJANGO_SECRET_KEY` config var, or a read-only key derived from it
(`HMAC-SHA256(secret, "fold-arcade debug log")`, hex), or an optional `DEBUG_LOG_KEY` config var (16+ chars).

```
curl -H "X-Debug-Key: $KEY" "https://<app>.herokuapp.com/api/debug/events?minutes=120"
# filters: minutes, since, until (ISO), join, world, player, device (a prefix is enough), kind (prefix),
#          level (info|warning|error), source (server|client), limit (500, at most 3000)
```

Without a computer: open `https://<app>.herokuapp.com/api/debug` on a phone, paste the key, Show, then Copy all.
Reading a join: take its `join` id (`j-...`, one per attempt, sent by the joiner and seen by the host), filter
by it, then by the `world` it names to see the host's side. `source: client` rows are the phones' own.

## Run and test

`uv run python manage.py migrate && uv run bin/start` (port 8000; `createsuperuser` for `/admin/`).
Tests: `uv run pytest -q` (parallel, SQLite, ~5 s) or `tools/tests/run.sh server`; CI runs them on Postgres.
Deploy: pushing `server/**` to `main` runs `.github/workflows/server.yml` (tests, then `git push` of
`server/` to the Heroku app named by the `HEROKU_APP` secret, then waits for `/api/health` to show the commit).
Heroku config vars: `DJANGO_SECRET_KEY`, `DATABASE_URL` (Heroku Postgres); optional `ALLOWED_HOSTS`,
`ICE_SERVERS` (JSON list of STUN/TURN servers), `DB_THREADS` (database threads and connections, default 4), limits like `PLAYER_QUOTA_BYTES`.
