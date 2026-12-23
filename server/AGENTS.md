# The platform server (`server/`)

Django app on one Heroku web dyno: players and devices, cloud saves, shared worlds and short-lived rooms,
invites, presence, the host lease, relay and chat. **It never runs a game** and has no
game-specific code: every game uses it the same way. The client contract is `server/API.md`; keep it exact
when you change behaviour (it's what the kit is built against).

| Path | What it is |
|---|---|
| `fold/settings.py` | Settings from env vars; every limit the apps rely on (bottom) |
| `fold/api.py` | `@api` decorator: methods, `Authorization: Bearer` device auth, rate limits, JSON errors |
| `fold/urls.py`, `fold/asgi.py` | HTTP routes (`/api/…`, `/admin/`), the `/ws` socket |
| `fold/pool.py` | A fixed pool of `DB_THREADS` (default 4) database threads, one kept connection each, shared by HTTP and the socket (`pooled`) |
| `fold/cors.py`, `fold/archive.py`, `fold/admin_tools.py` | CORS, archive-instead-of-delete, admin helpers |
| `accounts/` | `Player` (private player code), `Device`; word codes (`codes.py`: 6 private, 5 friend, 4 invite), names (`names.py`), views |
| `worlds/` | `World` (world or room: `persistent`), `Member`, `Invite`; `members.py` (the one way in and out), `lease.py` (compare-and-set), `presence.py` (in memory), `rooms.py` (idle rooms close), `consumers.py` (the socket), views |
| `friends/` | `Friend` (both ways; removed stays removed until the remover undoes it), `Ask` (ask to join); `services.py` (auto-add, who may join, presence for friends), views |
| `saves/` | `Store`, `Piece`, `PieceRevision`; `services.py` (push, pull, archive, restore, nudges), views |
| `templates/admin/` | The admin's own pages |
| `tests/` | pytest; `test_three_clients.py` is the end-to-end story |
| `bin/start`, `Procfile` | uvicorn, one process (presence lives in memory); migrations run on release |
| `bin/smoke.py` | Smoke test against a running server: `uv run python bin/smoke.py <url>` |

## Rules

- No game logic, ever. A game-specific need becomes a generic option (like `persistent`, `max_members`).
- One process: anything shared across requests in memory (presence) assumes it. State that must survive a
  restart goes in the database. Host lease changes are single conditional UPDATEs only.
- Never hard-delete player data: archive (`archived_at`) or keep a revision. Staff restore from `/admin/`.
  The one exception is `saves/tidy.py`: old versions past 30 days and the newest 5 (but what a restore point needs stays), spent asks and rooms.
- **An archived player** is signed out everywhere, off friends' lists, their code dead; all else stays, so Restore brings it back.
  Their phones sign in again with the same private code. The others play on in worlds they own.
- **The private code** is a password: in the admin only behind Show, noted in the player's History, never in a list or log.
- Chat and relayed messages are never stored or logged (the debug log keeps only counts).
- Change a model → `uv run python manage.py makemigrations`; CI fails on missing migrations.

## The debug log

For "joining didn't work": one table (`diag_debugevent`, app `diag/`) holds what the server saw and what the
phones sent (`kit/clientlog.js`): invite made/shown/peeked/redeemed, friend join and asks, every refusal with
its error code, sockets opening and closing (close codes), rooms entered and left, host taken/lost,
relay use, the first message from each phone, join timeouts, JS errors. All
warnings and errors (Django's and ours, tracebacks too) land there and on stdout (Heroku "View logs").
Never in it: codes, tokens, chat, SDP, candidates, IP addresses (`diag/redact.py`, `tests/test_debug_log.py`).
Kept 14 days, at most 20 000 rows from the server and as many from phones; rate limited; written on a pool
thread, so it never slows or breaks a request.

**Reading it** (read-only; anything wrong is a plain 404). The key goes in the `X-Debug-Key` header, never in a
URL: the `DEBUG_LOG_KEY` config var (set one of 16+ random characters in Heroku's settings: the easy way), or the
read-only key derived from the secret (`HMAC-SHA256(DJANGO_SECRET_KEY, "fold-arcade debug log")`, hex).
`DJANGO_SECRET_KEY` itself doesn't open it, and should never leave Heroku.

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
`DB_THREADS` (database threads and connections, default 4), limits like `PLAYER_QUOTA_BYTES`.

## Backups

Players' cloud saves are only in Heroku Postgres. `.github/workflows/backups.yml` runs every day: it makes sure
Heroku's daily backup is scheduled (09:00 UTC), prints the newest one (id, time, size), and goes red when there is
none from the last two days. Run it by hand from GitHub: Actions > Database backups > Run workflow.
`try-backup.yml` restores the newest one into an empty Postgres in the runner each month (or by hand) and reads every save
(`manage.py check_saves`). Its log is public, so it prints only counts.

Restoring replaces the whole database, so anything saved since the backup is lost from the server (phones keep
their own copies and send them again when they next change). The owner does it, with the Heroku CLI:

```
heroku pg:backups --app <app>                              # the list; pick an id, e.g. a012
heroku maintenance:on --app <app>                          # phones keep playing offline meanwhile
heroku pg:backups:capture DATABASE_URL --app <app>         # what is there now, in case the restore was a mistake
heroku pg:backups:restore a012 DATABASE_URL --app <app>    # asks for the app's name to confirm
heroku run python manage.py migrate --app <app>            # the backup may be older than the code
heroku maintenance:off --app <app>
```

Only to look inside one: `heroku pg:backups:download a012 --app <app>`, then `pg_restore` into a database on your
own computer. It holds players' data: delete it afterwards, never commit it.
