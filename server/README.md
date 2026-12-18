# Fold Arcade online server

The part of Fold Arcade that lives on the internet (the games themselves still work offline without it):

- **Accounts without passwords**: each phone gets a random id and a random character name. The id is the account.
- **Cloud saves**: every game's save per account, with every earlier version kept.
- **Always-on game servers**: anyone can create one from the app and share its id or QR code. The world keeps
  running here (a headless copy of the game, the "world worker"), so no phone has to host.
- **Staff admin** at `/admin/` to find accounts, servers and saves and restore old ones. Nothing is ever
  deleted: "deleting" archives, and archived things can be restored.

How it fits together, the API and the websocket messages: `../docs/online.md`.

## Run it on your computer

You need [uv](https://docs.astral.sh/uv/) (it installs Python 3.15, from `.python-version`) and Node 26 for the world worker.

```sh
cd server
uv sync
uv run python manage.py migrate
uv run python manage.py createsuperuser      # your staff login for /admin/
uv run uvicorn fold.asgi:application --port 8000
```

Then open http://localhost:8000/admin/, and point the arcade at it with `?online=http://localhost:8000`.
To also run the world worker locally: `WORLD_TOKEN=dev uv run bin/start` (starts both; port 8000).

Tests: `uv run pytest -q`.

## Put it on Heroku (one-time setup)

1. **Create the app.** On https://dashboard.heroku.com: New → Create new app. Pick a name (e.g.
   `fold-arcade-online`); its address will be `https://<name>.herokuapp.com` (the arcade's `ONLINE_URL`
   in `kit/online.js` must match it).
2. **Add a database.** In the app: Resources → Add-ons → search "Heroku Postgres" → the smallest plan
   (Essential 0). This sets `DATABASE_URL` for you.
3. **Set the config vars.** Settings → Reveal Config Vars, add:
   - `DJANGO_SECRET_KEY`: a long random string (e.g. from a password manager, 50+ characters).
   - `WORLD_TOKEN`: another long random string (the password between the site and its world worker).
   - `ALLOWED_HOSTS`: `<name>.herokuapp.com` (optional: any `*.herokuapp.com` is allowed by default).
   - Optional: `IDLE_SECS` (seconds a world stays open after the last player leaves, default 300).
4. **Let GitHub deploy it.** In the GitHub repository: Settings → Secrets and variables → Actions →
   New repository secret, three times:
   - `HEROKU_API_KEY`: from Heroku → Account settings → API Key → Reveal (or `heroku authorizations:create`).
   - `HEROKU_APP`: the app's name from step 1.
   - `HEROKU_EMAIL`: the email of your Heroku account.

   Then in GitHub: Actions → "Online server (Heroku)" → Run workflow (later pushes deploy by themselves
   whenever `server/`, `kit/` or `games/cragmoor/` change). It runs the tests, sets the app's buildpacks
   (Node, then Python), and pushes. Each deploy migrates the database first.
5. **Make your staff account.** With the [Heroku CLI](https://devcenter.heroku.com/articles/heroku-cli):
   `heroku run -a <name> python manage.py createsuperuser`, or in the dashboard: More → Run console →
   `python manage.py createsuperuser`. Then sign in at `https://<name>.herokuapp.com/admin/`.
6. **Check it.** `https://<name>.herokuapp.com/api/health` should say `{"ok": true, "worker": true}`
   (`worker: false` means the world worker isn't connected: check `WORLD_TOKEN` and the logs,
   More → View logs).

One web dyno runs everything (Django and the world worker, started by `bin/start`). Basic dynos never
sleep, so worlds stay reachable. If you ever run more than one web dyno, add Heroku Key-Value Store (Redis);
`REDIS_URL` is picked up automatically.

## In the admin

- **Accounts**: search by name or id (paste the id from a player's recovery file). Their saves and servers
  are listed on their page. Archive hides an account from the app; Restore brings it back.
- **Game servers**: archive one to close it (players are disconnected and its world saved); restore to reopen.
- **Cloud saves**: open a save to see every earlier version and "Restore this version" (the current one is
  kept too, so a restore can itself be undone). Save revisions can also be restored from their own list.
- **World entries**: the stored pieces of each server's world (chunks and so on).

## Adding a game

1. Add `games/<id>.py` beside `games/cragmoor.py`: `ID`, `TITLE`, `MAX_PLAYERS`, `WORLD_HOST`,
   `clean_settings(raw)` and `default_server_name(owner_name)`. It's picked up automatically.
2. If its world runs on the server, add its world host in `world/` (see `world/` and `docs/online.md`), and
   add the game's folder to the "Assemble the app" step and `paths` of `.github/workflows/server.yml`.
3. Add tests in `tests/`.
