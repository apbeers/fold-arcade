#!/usr/bin/env bash
# Start or stop this checkout's test server for running browser tests by hand, by PID file, never by
# pattern (pkill -f). Returns at once either way. Each checkout (git worktree) gets its own server on a
# free port: the PID and port live in tools/tests/out/ (gitignored), and lib/browser.cjs reads the port
# from there, so agents in different worktrees never test each other's files.
#   tools/test-server.sh start   # serves this checkout; prints its URL
#   tools/test-server.sh url     # the URL (exit 1 if not running)
#   tools/test-server.sh stop
# (tools/tests/run.sh starts a server of its own for each run: no need to start this for it.)
set -u
cd "$(dirname "$0")/.." || exit 1
ROOT=$PWD OUT=tools/tests/out
PIDFILE=$OUT/test-server.pid PORTFILE=$OUT/test-server.port
mkdir -p "$OUT"
# The served root says where it is, so a server serving another checkout is never mistaken for this one's.
printf '%s\n' "$ROOT" > "$OUT/server-root.txt"
serves_here() { [ "$(curl -s --max-time 5 "http://127.0.0.1:$1/$OUT/server-root.txt")" = "$ROOT" ]; }
running() { [ -f "$PIDFILE" ] && [ -f "$PORTFILE" ] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null; }
case "${1:-}" in
  start)
    if running; then
      port=$(cat "$PORTFILE")
      if serves_here "$port"; then echo "already running: http://127.0.0.1:$port/ (pid $(cat "$PIDFILE"))"; exit 0; fi
      kill "$(cat "$PIDFILE")" 2>/dev/null     # ours (by its pid file) but not answering for this checkout
    fi
    node tools/precache.mjs >/dev/null || exit 1      # the offline file list, as it is now
    addr=$(mktemp)
    nohup node tools/serve.mjs 0 >"$addr" 2>/dev/null </dev/null &
    echo $! > "$PIDFILE"
    for _ in $(seq 30); do
      port=$(sed 's/.*:\([0-9]*\).*/\1/' "$addr"); echo "$port" > "$PORTFILE"
      [ -n "$port" ] && serves_here "$port" && { rm -f "$addr"; echo "serving this checkout on http://127.0.0.1:$port/ (pid $(cat "$PIDFILE")); the test games: http://localhost:$port/"; exit 0; }
      sleep 0.3
    done
    echo "server did not start"; kill "$(cat "$PIDFILE")" 2>/dev/null; rm -f "$PIDFILE" "$PORTFILE"; exit 1 ;;
  url)
    running && serves_here "$(cat "$PORTFILE")" && { echo "http://127.0.0.1:$(cat "$PORTFILE")/"; exit 0; }
    echo "not running (tools/test-server.sh start)" >&2; exit 1 ;;
  stop)
    if running; then kill "$(cat "$PIDFILE")" 2>/dev/null; echo stopped; else echo "not running"; fi
    rm -f "$PIDFILE" "$PORTFILE"; exit 0 ;;
  *) echo "usage: $0 start|url|stop"; exit 2 ;;
esac
