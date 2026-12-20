#!/usr/bin/env bash
# Online play end to end on this machine: Django (server/, sqlite in a temp folder) on a free port,
# the world worker (server/world/main.mjs) connected to it, and two headless Cragmoor guests
# (tools/tests/online-e2e.mjs) joining a server, seeing each other and building.
# Skips (exit 0) if uv or server/ isn't set up. Stops what it started by PID, never by pattern.
#
#   tools/tests/online-e2e.sh            PORT=8791 tools/tests/online-e2e.sh   (a port of your choice)
set -u
cd "$(dirname "$0")/../.." || exit 1
ROOT=$PWD
# a free port unless given, so runs in other worktrees at the same time don't meet
PORT=${PORT:-$(python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')}
skip() { echo "SKIP  online end-to-end: $*"; exit 0; }
command -v uv >/dev/null 2>&1 || skip "uv isn't installed"
[ -f server/pyproject.toml ] && [ -f server/manage.py ] || skip "server/ isn't there"
[ -f server/world/main.mjs ] || skip "server/world/main.mjs isn't there"
curl -s -o /dev/null "http://127.0.0.1:$PORT/" && skip "port $PORT is busy (PORT=… to pick another)"

TMP=$(mktemp -d)
export DATABASE_URL="sqlite:///$TMP/db.sqlite3" DEBUG=1 DJANGO_SECRET_KEY=e2e-not-secret WORLD_TOKEN=e2e-token IDLE_SECS=30
DJ=""; WK=""
cleanup() {
  [ -n "$WK" ] && kill "$WK" 2>/dev/null
  [ -n "$DJ" ] && kill "$DJ" 2>/dev/null
  sleep 0.5
  [ -n "$WK" ] && kill -9 "$WK" 2>/dev/null
  [ -n "$DJ" ] && kill -9 "$DJ" 2>/dev/null
  rm -rf "$TMP"
}
trap cleanup EXIT

( cd server && uv sync -q >"$TMP/sync.log" 2>&1 ) || { cat "$TMP/sync.log"; skip "uv sync failed (no network?)"; }
( cd server && .venv/bin/python manage.py migrate -v0 ) || { echo "FAIL  migrate"; exit 1; }
( cd server && exec .venv/bin/uvicorn fold.asgi:application --host 127.0.0.1 --port "$PORT" --ws-max-size 16777216 >"$TMP/django.log" 2>&1 ) &
DJ=$!
for _ in $(seq 1 60); do curl -s -o /dev/null "http://127.0.0.1:$PORT/api/health" && break; sleep 0.25; done
curl -s -o /dev/null "http://127.0.0.1:$PORT/api/health" || { echo "FAIL  Django didn't start"; cat "$TMP/django.log"; exit 1; }

WORLD_URL="ws://127.0.0.1:$PORT" GAME_ROOT="$ROOT" node server/world/main.mjs >"$TMP/world.log" 2>&1 &
WK=$!
for _ in $(seq 1 40); do curl -s "http://127.0.0.1:$PORT/api/health" | grep -q '"worker": *true' && break; sleep 0.25; done

node tools/tests/online-e2e.mjs "http://127.0.0.1:$PORT"
rc=$?
if [ $rc -ne 0 ] || [ -n "${VERBOSE:-}" ]; then
  echo "--- world worker log"; tail -40 "$TMP/world.log"
  echo "--- django log"; tail -40 "$TMP/django.log"
fi
exit $rc
