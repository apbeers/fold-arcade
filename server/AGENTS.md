# The online server (`server/`)

Django (Channels) app for Fold Arcade's online play; the spec is `docs/online.md`. Deployed to Heroku by
`.github/workflows/server.yml`. Package manager: `uv` (`pyproject.toml`, `uv.lock`, Python 3.15); Node 26 for `world/`.

## Layout

| Path | What |
|---|---|
| `fold/` | Project: `settings.py` (all config from env vars), `api.py` (HTTP API), `asgi.py` (HTTP + websockets), `cors.py`, `archive.py`, `admin_tools.py` |
| `accounts/` | `Device` (an account = a random UUID, no password) and random names (`names.py`) |
| `servers/` | `GameServer`, `Membership`, `WorldEntry`; `consumers.py` is the websocket relay |
| `saves/` | `CloudSave`, `SaveRevision`; `services.py` writes saves and restores revisions |
| `games/` | One module per online game (limits, settings validation); found automatically |
| `world/` | The Node world worker (separate; not Django) |
| `bin/start`, `Procfile`, `package.json`, `app.json` | Heroku: uvicorn + the worker on one web dyno |
| `tests/` | pytest: API, admin, websockets (a fake worker) |

## Rules

- **Never delete; archive.** Models with `archived_at` extend `fold.archive.Archivable`: `Model.objects` hides
  archived rows (use it in the API), `Model.all_objects` sees all (the admin). Every admin class has
  `has_delete_permission` False and Archive / Restore actions. World `del` archives the entry.
- **Relay state lives in the worker's connection** (`HostConsumer`): open rooms, player numbers (1..max,
  smallest free), ops held until the world sends `ready` (`join`s and `msg`s are sent after `ready`, in
  order), idle close after `IDLE_SECS`. Players reach it through the channel layer group `world-host`, so it
  works with the in-memory layer (one dyno) or Redis (`REDIS_URL`). Only one worker: a new one replaces the old.
- Adding an online game: `games/<id>.py` (see `games/__init__.py`), and a world host in `world/` if its world
  runs on the server.
- **Security settings** (`fold/settings.py`): on Heroku (`DYNO` set) `DEBUG` is always off, and HTTPS only,
  HSTS (1 year, preload), secure HttpOnly cookies, a strict Content Security Policy (`SECURE_CSP`: only this
  site's own files, no inline scripts) and `X-Frame-Options: DENY` apply. Admin pages must keep working under
  that CSP (no inline `<script>` or `style=`). `tests/test_security.py` checks them.
- Changing a model: `uv run python manage.py makemigrations`, commit the migration (CI checks).

## Tests

`cd server && uv sync && uv run pytest -q` (about 5 s). New endpoints or relay behaviour get tests in
`tests/`. Websocket tests use `channels.testing.WebsocketCommunicator` with `django_db(transaction=True)`.
