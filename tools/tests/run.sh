#!/usr/bin/env bash
# Runs tests in parallel: the game bots (plain Node) and the browser tests (headless Chromium via
# Playwright, against a local server of this run's own).
#
#   tools/tests/run.sh                 everything
#   tools/tests/run.sh bots            just the game bots (no browser)
#   tools/tests/run.sh browser         just the browser tests
#   tools/tests/run.sh cragmoor        every test whose file name contains "cragmoor"
#   tools/tests/run.sh layout rivet    several names at once
#   JOBS=2 tools/tests/run.sh          how many run at once (default: CPU count)
#   REPEAT=5 tools/tests/run.sh twophones   run each file 5 times (hunting a flaky check)
#   TEST_SEED=random tools/tests/run.sh bots   bots with new random numbers (default: the same every run)
#
# Each test's output is printed when it finishes, with its time. Only FAIL lines and summaries are
# shown unless VERBOSE=1. Exits non-zero if any test failed. Screenshots go to tools/tests/out/.
# The slowest files start first, by the times of earlier runs (kept in tools/tests/out/times.txt).

cd "$(dirname "$0")/../.." || exit 1
DIR=tools/tests
TIMES=$DIR/out/times.txt
all=("$DIR"/bots/*.mjs "$DIR"/browser/*.cjs)
tests=()
[ $# -eq 0 ] && set -- all
for arg in "$@"; do
  case "$arg" in
    all)     tests+=("${all[@]}") ;;
    bots)    tests+=("$DIR"/bots/*.mjs) ;;
    browser) tests+=("$DIR"/browser/*.cjs) ;;
    *)       for t in "${all[@]}"; do [[ $(basename "$t") == *"$arg"* ]] && tests+=("$t"); done ;;
  esac
done
[ ${#tests[@]} -gt 0 ] || { echo "no test matches: $*"; exit 2; }
# drop duplicates; slowest first (they set the total time): last run's time, or a guess for new files
mkdir -p "$DIR/out"; touch "$TIMES"
mapfile -t tests < <(printf '%s\n' "${tests[@]}" | awk '!s[$0]++' | awk -v times="$TIMES" '
  BEGIN { while ((getline l < times) > 0) { split(l, f, " "); t[f[1]] = f[2] } }
  { s = ($0 in t) ? t[$0] : ($0 ~ /\.cjs$|cragmoor|together/ ? 60 : 5); print s " " $0 }' | sort -k1,1nr -k2 | cut -d' ' -f2-)
REPEAT=${REPEAT:-1}
runs=()
for t in "${tests[@]}"; do for ((i = 1; i <= REPEAT; i++)); do runs+=("$t"); done; done

# Browser tests get a server of their own on a free port, stopped (by its pid) when this run ends,
# so runs at the same time never share one or stop each other's. FOLD_BASE=<url> uses yours instead.
server=
stop_server() { [ -n "$server" ] && kill "$server" 2>/dev/null; server=; }
trap stop_server EXIT
trap 'stop_server; exit 130' INT TERM
needs_server=0
for t in "${tests[@]}"; do [[ $t == *.cjs ]] && needs_server=1; done
if [ $needs_server = 1 ] && [ -z "${FOLD_BASE:-}" ]; then
  port=$(python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')
  python3 -m http.server "$port" --bind 127.0.0.1 >/dev/null 2>&1 </dev/null &
  server=$!; disown "$server"           # not one of the jobs below that `wait` waits for
  for _ in $(seq 50); do curl -s -o /dev/null "http://127.0.0.1:$port/" && break; sleep 0.1; done
  curl -s -o /dev/null "http://127.0.0.1:$port/" || { echo "test server did not start"; exit 1; }
  export FOLD_BASE="http://127.0.0.1:$port/"
fi

JOBS=${JOBS:-$(nproc 2>/dev/null || echo 4)}
OUTDIR=$(mktemp -d)
t0=$(date +%s)
run_one() {
  local t=$1 out=$OUTDIR/$2.log s=$(date +%s%N)
  timeout 300 node "$t" >"$out" 2>&1; local code=$?
  echo "$code $(( ($(date +%s%N) - s) / 1000000 ))" >"$out.status"
}
for i in "${!runs[@]}"; do
  while [ "$(jobs -rp | wc -l)" -ge "$JOBS" ]; do wait -n; done
  run_one "${runs[$i]}" "$i" &
done
wait
stop_server

failed=()
declare -A took
for i in "${!runs[@]}"; do
  t=${runs[$i]} out=$OUTDIR/$i.log
  read -r code ms <"$out.status"
  took[$t]=$(( ms / 1000 ))
  if [ "$code" != 0 ]; then failed+=("$t"); mark=FAIL; else mark=ok; fi
  printf '== %s  %s  (%d.%ds)  %s\n' "$mark" "$t" $((ms / 1000)) $((ms % 1000 / 100)) "$(tail -1 "$out")"
  if [ "${VERBOSE:-0}" = 1 ]; then cat "$out"; elif [ "$code" != 0 ]; then grep -v '^PASS' "$out" | head -40; fi
done
rm -rf "$OUTDIR"
# remember each file's time for the next run's order
{ for t in "${!took[@]}"; do echo "$t ${took[$t]}"; done; awk 'NR == FNR { s[$1] = 1; next } !($1 in s)' <(for t in "${!took[@]}"; do echo "$t"; done) "$TIMES"; } | sort >"$TIMES.new" && mv "$TIMES.new" "$TIMES"
echo "${#runs[@]} test runs in $(( $(date +%s) - t0 ))s"
if [ ${#failed[@]} -gt 0 ]; then echo "FAILED: ${failed[*]}"; exit 1; fi
echo "All passed."
