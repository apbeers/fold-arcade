#!/usr/bin/env bash
# Start or stop the local test server for headless checks, by PID file, never by
# pattern (pkill -f). Returns at once either way.
#   tools/test-server.sh start   # serves the repo on http://localhost:8765/
#   tools/test-server.sh stop
set -u
cd "$(dirname "$0")/.."
PORT=8765 PIDFILE=/tmp/fold-arcade-test-server.pid
case "${1:-}" in
  start)
    if [ -f "$PIDFILE" ] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null; then echo "already running (pid $(cat "$PIDFILE"))"; exit 0; fi
    nohup python3 -m http.server "$PORT" >/dev/null 2>&1 </dev/null &
    echo $! > "$PIDFILE"
    for _ in 1 2 3 4 5 6 7 8 9 10; do curl -s -o /dev/null "http://localhost:$PORT/" && { echo "serving on $PORT (pid $(cat "$PIDFILE"))"; exit 0; }; sleep 0.3; done
    echo "server did not start"; exit 1 ;;
  stop)
    [ -f "$PIDFILE" ] && kill "$(cat "$PIDFILE")" 2>/dev/null && echo stopped || echo "not running"
    rm -f "$PIDFILE"; exit 0 ;;
  *) echo "usage: $0 start|stop"; exit 2 ;;
esac
