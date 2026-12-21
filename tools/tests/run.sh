#!/usr/bin/env bash
# Runs tests in parallel: the game bots (plain Node) and the browser tests (headless Chromium via
# Playwright, against a local server this script starts and stops if it isn't running).
#
#   tools/tests/run.sh                 everything
#   tools/tests/run.sh bots            just the game bots (no browser)
#   tools/tests/run.sh browser         just the browser tests
#   tools/tests/run.sh cragmoor        every test whose file name contains "cragmoor"
#   tools/tests/run.sh layout rivet    several names at once
#   tools/tests/run.sh server          the platform server's tests (pytest; part of "all" when uv is installed)
#   JOBS=2 tools/tests/run.sh          how many run at once (default: CPU count)
#
# Each test's output is printed when it finishes, with its time. Only FAIL lines and summaries are
# shown unless VERBOSE=1. Exits non-zero if any test failed. Screenshots go to tools/tests/out/.

cd "$(dirname "$0")/../.." || exit 1
DIR=tools/tests
all=("$DIR"/bots/*.mjs "$DIR"/browser/*.cjs)
command -v uv >/dev/null 2>&1 && all+=("$DIR"/server/pytest.mjs)
tests=()
[ $# -eq 0 ] && set -- all
for arg in "$@"; do
  case "$arg" in
    all)     tests+=("${all[@]}") ;;
    bots)    tests+=("$DIR"/bots/*.mjs) ;;
    browser) tests+=("$DIR"/browser/*.cjs) ;;
    server)  tests+=("$DIR"/server/pytest.mjs) ;;
    *)       for t in "${all[@]}"; do [[ $(basename "$t") == *"$arg"* ]] && tests+=("$t"); done ;;
  esac
done
[ ${#tests[@]} -gt 0 ] || { echo "no test matches: $*"; exit 2; }
# drop duplicates, longest first (they set the total time)
mapfile -t tests < <(printf '%s\n' "${tests[@]}" | awk '!s[$0]++' | sort -t/ -k3 | awk '/cragmoor|together|twophones|screens/{print "0 " $0; next} {print "1 " $0}' | sort -s -k1,1 | cut -d' ' -f2-)

needs_server=0; started=0
for t in "${tests[@]}"; do [[ $t == *.cjs ]] && needs_server=1; done
if [ $needs_server = 1 ] && ! curl -s -o /dev/null http://localhost:8765/; then
  tools/test-server.sh start >/dev/null || exit 1; started=1
fi

JOBS=${JOBS:-$(nproc 2>/dev/null || echo 4)}
OUTDIR=$(mktemp -d)
t0=$(date +%s)
run_one() {
  local t=$1 out=$OUTDIR/$(basename "$t").log s=$(date +%s)
  timeout 300 node "$t" >"$out" 2>&1; local code=$?
  echo "$code $(( $(date +%s) - s ))" >"$out.status"
}
for t in "${tests[@]}"; do
  while [ "$(jobs -rp | wc -l)" -ge "$JOBS" ]; do wait -n; done
  run_one "$t" &
done
wait
[ $started = 1 ] && tools/test-server.sh stop >/dev/null

failed=()
for t in "${tests[@]}"; do
  out=$OUTDIR/$(basename "$t").log
  read -r code secs <"$out.status"
  if [ "$code" != 0 ]; then failed+=("$t"); mark=FAIL; else mark=ok; fi
  echo "== $mark  $t  (${secs}s)  $(tail -1 "$out")"
  if [ "${VERBOSE:-0}" = 1 ]; then cat "$out"; elif [ "$code" != 0 ]; then grep -v '^PASS' "$out" | head -40; fi
done
rm -rf "$OUTDIR"
echo "${#tests[@]} test files in $(( $(date +%s) - t0 ))s"
if [ ${#failed[@]} -gt 0 ]; then echo "FAILED: ${failed[*]}"; exit 1; fi
echo "All passed."
