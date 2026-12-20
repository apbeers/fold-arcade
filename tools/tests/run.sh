#!/usr/bin/env bash
# Runs tests in parallel: the game bots (plain Node) and the browser tests (headless Chromium via
# Playwright, against a local server of this run's own).
#
#   tools/tests/run.sh                 everything (run this once before pushing)
#   tools/tests/run.sh bots            just the game bots (no browser)
#   tools/tests/run.sh browser         just the browser tests
#   tools/tests/run.sh cragmoor        every test whose file name contains "cragmoor"
#   tools/tests/run.sh layout rivet    several names at once
#   tools/tests/run.sh --area kit      the files that matter for one area (--area list: the areas)
#   JOBS=2 tools/tests/run.sh          how many run at once (default: as many as the machine has free)
#   REPEAT=5 tools/tests/run.sh twophones   run each file 5 times (hunting a flaky check)
#   TEST_SEED=random tools/tests/run.sh bots   bots with new random numbers (default: the same every run)
#
# Each test's output is printed when it finishes, with its time. Only FAIL lines and summaries are
# shown unless VERBOSE=1. Screenshots go to tools/tests/out/. The slowest files start first, by the times
# of earlier runs (kept in tools/tests/out/times.txt).
#
# Sharing the machine (several agents, each in its own worktree):
# - A run of more than 3 files waits its turn for /tmp/fold-arcade-suite.lock, so big runs queue instead of
#   all running at once (FOLD_NO_LOCK=1 skips that; a run inside `flock` on that lock already has it).
# - How many files run at once follows the free CPUs (CPUs minus the 1-minute load, at least 1), looked at
#   again as each file finishes; each file's time limit (300 s) grows with the load.
# - A file that fails is run again alone at the end (not with REPEAT, or RETRY=0). Both results are shown;
#   the run fails only if it fails again alone.

cd "$(dirname "$0")/../.." || exit 1
ROOT=$PWD DIR=tools/tests
TIMES=$DIR/out/times.txt LOCK=/tmp/fold-arcade-suite.lock
all=("$DIR"/bots/*.mjs "$DIR"/browser/*.cjs)

# Areas: the files that matter while building one part (patterns under tools/tests/, no extension).
# Run an area while you work, the whole suite once before pushing. Keep the table in README.md in step.
declare -A AREA=(
  [cragmoor-gen]="bots/cragmoor-biomes bots/cragmoor-geology bots/cragmoor-eras bots/cragmoor-giants bots/cragmoor-land* bots/cragmoor-world bots/cragmoor-places* bots/cragmoor-structures bots/cragmoor-explore bots/cragmoor-sweep bots/cragmoor-recipes bots/cragmoor-farland bots/cragmoor-realms bots/cragmoor-story bots/cragmoor-siege browser/cragmoor-farland browser/cragmoor-textures"
  [cragmoor-play]="bots/cragmoor-animals bots/cragmoor-farm bots/cragmoor-bees bots/cragmoor-collect bots/cragmoor-combat bots/cragmoor-decor bots/cragmoor-fire bots/cragmoor-fishing bots/cragmoor-grass bots/cragmoor-goals bots/cragmoor-moves bots/cragmoor-pets bots/cragmoor-sheep bots/cragmoor-switches bots/cragmoor-weather bots/cragmoor-modes bots/cragmoor-play bots/cragmoor-photo bots/cragmoor-map bots/cragmoor-realms"
  [cragmoor-ui]="browser/cragmoor browser/desktop browser/cragmoor-chat browser/cragmoor-maker browser/cragmoor-photo browser/cragmoor-textures bots/cragmoor-maker bots/cragmoor-modes bots/cragmoor-goals bots/manual"
  [cragmoor-saves]="bots/cragmoor-saves bots/cragmoor-share bots/cragmoor-moves bots/cragmoor-recipes bots/saves browser/cragmoor-share browser/cragmoor-rejoin browser/saves browser/backups browser/storage"
  [multiplayer]="bots/together bots/online bots/*twophones browser/together browser/twophones browser/rivet-twophones browser/online browser/cloudworld browser/cragmoor-rejoin"
  [kit]="browser/layout browser/desktop browser/touch browser/saves browser/updates browser/storage browser/backups browser/android browser/arcade browser/manual browser/screens bots/files bots/storage bots/saves bots/manual bots/monkey"
  [games]="bots/breakout bots/snake bots/karts bots/karts-twophones bots/knockabout bots/rivet bots/rivet-twophones bots/strumline bots/trucks bots/monkey bots/manual browser/screens browser/saves browser/arcade"
  [server]="bots/online browser/online browser/cloudworld"
)
in_area() { local rel=${1#"$DIR"/} p; rel=${rel%.*}; for p in ${AREA[$2]}; do [[ $rel == $p ]] && return 0; done; return 1; }
if [ "${1:-}" = --area ] && [ "${2:-list}" = list ]; then
  for a in $(printf '%s\n' "${!AREA[@]}" | sort); do
    n=0; for t in "${all[@]}"; do in_area "$t" "$a" && n=$((n + 1)); done
    printf '%-15s %2d files: %s\n' "$a" "$n" "${AREA[$a]}"
  done
  none=(); for t in "${all[@]}"; do hit=0; for a in "${!AREA[@]}"; do in_area "$t" "$a" && { hit=1; break; }; done; [ $hit = 0 ] && none+=("${t#"$DIR"/}"); done
  [ ${#none[@]} -gt 0 ] && echo "in no area (add them to AREA in run.sh): ${none[*]}"
  echo "(server/ has its own tests too: cd server && uv run pytest -q)"
  exit 0
fi

tests=()
[ $# -eq 0 ] && set -- all
asked="$*"
while [ $# -gt 0 ]; do
  arg=$1; shift
  case "$arg" in
    all)     tests+=("${all[@]}") ;;
    bots)    tests+=("$DIR"/bots/*.mjs) ;;
    browser) tests+=("$DIR"/browser/*.cjs) ;;
    --area)  a=${1:-}; shift
             [ -n "${AREA[$a]+x}" ] || { echo "no area '$a': tools/tests/run.sh --area list"; exit 2; }
             for t in "${all[@]}"; do in_area "$t" "$a" && tests+=("$t"); done ;;
    *)       for t in "${all[@]}"; do [[ $(basename "$t") == *"$arg"* ]] && tests+=("$t"); done ;;
  esac
done
[ ${#tests[@]} -gt 0 ] || { echo "no test matches: $asked"; exit 2; }
# drop duplicates; slowest first (they set the total time): last run's time, or a guess for new files
mkdir -p "$DIR/out"; touch "$TIMES"
mapfile -t tests < <(printf '%s\n' "${tests[@]}" | awk '!s[$0]++' | awk -v times="$TIMES" '
  BEGIN { while ((getline l < times) > 0) { split(l, f, " "); t[f[1]] = f[2] } }
  { s = ($0 in t) ? t[$0] : ($0 ~ /\.cjs$|cragmoor|together/ ? 60 : 5); print s " " $0 }' | sort -k1,1nr -k2 | cut -d' ' -f2-)
REPEAT=${REPEAT:-1}
runs=()
for t in "${tests[@]}"; do for ((i = 1; i <= REPEAT; i++)); do runs+=("$t"); done; done

# ---- one big run at a time on this machine (all worktrees): wait for the suite lock
# True if a process above this one (e.g. `flock /tmp/fold-arcade-suite.lock tools/tests/run.sh`) holds it.
ancestor_holds_lock() {
  [ -r /proc/locks ] && [ -e "$LOCK" ] || return 1
  local ino holders pid=$$ ppid
  ino=$(stat -c %i "$LOCK") || return 1
  holders=" $(awk -v ino="$ino" '{ n = split($(NF - 2), d, ":"); if (d[n] == ino) print $(NF - 3) }' /proc/locks | tr '\n' ' ')"
  while [ -n "$pid" ] && [ "$pid" -gt 1 ]; do
    [[ $holders == *" $pid "* ]] && return 0
    ppid=$(awk '{ print $4 }' "/proc/$pid/stat" 2>/dev/null) || return 1
    pid=$ppid
  done
  return 1
}
if [ ${#runs[@]} -gt 3 ] && [ "${FOLD_NO_LOCK:-0}" != 1 ] && command -v flock >/dev/null && ! ancestor_holds_lock; then
  exec 9>>"$LOCK"
  if ! flock -n 9; then
    echo "waiting for another test run to finish: $(cat "$LOCK.holder" 2>/dev/null || echo '(unknown)')"
    w0=$(date +%s); flock 9; echo "…waited $(( $(date +%s) - w0 ))s"
  fi
  echo "$ROOT, pid $$, ${#runs[@]} files, since $(date +%H:%M:%S)" >"$LOCK.holder" 2>/dev/null
  holding=1
fi

# Browser tests get a server of their own on a free port, stopped (by its pid) when this run ends,
# so runs at the same time never share one or stop each other's. FOLD_BASE=<url> uses yours instead.
server=
stop_server() { [ -n "$server" ] && kill "$server" 2>/dev/null; server=; [ -n "${holding:-}" ] && : >"$LOCK.holder" 2>/dev/null; }
trap stop_server EXIT
trap 'stop_server; exit 130' INT TERM
needs_server=0
for t in "${tests[@]}"; do [[ $t == *.cjs ]] && needs_server=1; done
if [ $needs_server = 1 ] && [ -z "${FOLD_BASE:-}" ]; then
  printf '%s\n' "$ROOT" >"$DIR/out/server-root.txt"     # lib/browser.cjs checks the server serves this checkout
  port=$(python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')
  python3 -m http.server "$port" --bind 127.0.0.1 >/dev/null 2>&1 </dev/null 9>&- &   # (not holding the lock)
  server=$!; disown "$server"           # not one of the jobs below that `wait` waits for
  root_ok() { [ "$(curl -s --max-time 5 "http://127.0.0.1:$port/$DIR/out/server-root.txt")" = "$ROOT" ]; }
  for _ in $(seq 100); do root_ok && break; sleep 0.1; done
  root_ok || { echo "test server did not start"; exit 1; }
  export FOLD_BASE="http://127.0.0.1:$port/"
fi

# ---- how many at once, and how long each may take, by the load on the machine
NPROC=$(nproc 2>/dev/null || echo 4)
load1() { cut -d' ' -f1 /proc/loadavg 2>/dev/null || echo 0; }
# free CPUs: CPUs minus the load, counting this run's own running files as free (they're in the load)
slots() {
  if [ -n "${JOBS:-}" ]; then echo "$JOBS"; return; fi
  awk -v n="$NPROC" -v l="$(load1)" -v r="$1" 'BEGIN { s = int(n - l + r + 0.5); print (s > n ? n : (s < 1 ? 1 : s)) }'
}
limit() { awk -v n="$NPROC" -v l="$(load1)" 'BEGIN { f = l / n; if (f < 1) f = 1; t = int(300 * f); print (t > 900 ? 900 : t) }'; }

OUTDIR=$(mktemp -d)
t0=$(date +%s)
run_one() {
  local t=$1 out=$OUTDIR/$2.log s=$(date +%s%N) lim
  lim=$(limit)
  timeout -k 15 "$lim" node "$t" >"$out" 2>&1; local code=$?
  [ $code = 124 ] && echo "TIMED OUT after ${lim}s (the limit grows with the machine's load)" >>"$out"
  echo "$code $(( ($(date +%s%N) - s) / 1000000 ))" >"$out.status"
}
if [ -n "${JOBS:-}" ]; then echo "${#runs[@]} test runs, $JOBS at once"
else echo "${#runs[@]} test runs, $(slots 0) at once to start with (load $(load1) on $NPROC CPUs), looked at again as each finishes"; fi
for i in "${!runs[@]}"; do
  while :; do n=$(jobs -rp | wc -l); [ "$n" -lt "$(slots "$n")" ] && break; wait -n; done
  run_one "${runs[$i]}" "$i" &
done
wait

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
# remember each file's time for the next run's order
{ for t in "${!took[@]}"; do echo "$t ${took[$t]}"; done; awk 'NR == FNR { s[$1] = 1; next } !($1 in s)' <(for t in "${!took[@]}"; do echo "$t"; done) "$TIMES"; } | sort >"$TIMES.new" && mv "$TIMES.new" "$TIMES"

# ---- each failed file again, alone: a check that only fails while the machine is busy is told apart
# from one that fails anyway. The first failure's output is above either way.
again=() underload=()
if [ ${#failed[@]} -gt 0 ] && [ "$REPEAT" = 1 ] && [ "${RETRY:-1}" != 0 ]; then
  mapfile -t retry < <(printf '%s\n' "${failed[@]}" | awk '!s[$0]++')
  echo "-- running ${#retry[@]} failed file(s) again, alone"
  for j in "${!retry[@]}"; do
    t=${retry[$j]}; run_one "$t" "r$j"
    read -r code ms <"$OUTDIR/r$j.log.status"
    if [ "$code" = 0 ]; then underload+=("$t"); mark='ok alone'; else again+=("$t"); mark='FAIL again'; fi
    printf '== %s  %s  (%d.%ds)  %s\n' "$mark" "$t" $((ms / 1000)) $((ms % 1000 / 100)) "$(tail -1 "$OUTDIR/r$j.log")"
    [ "$code" != 0 ] && [ "${VERBOSE:-0}" != 1 ] && grep -v '^PASS' "$OUTDIR/r$j.log" | head -40
    [ "${VERBOSE:-0}" = 1 ] && cat "$OUTDIR/r$j.log"
  done
else
  again=("${failed[@]}")
fi
rm -rf "$OUTDIR"
stop_server

echo "${#runs[@]} test runs in $(( $(date +%s) - t0 ))s"
[ ${#underload[@]} -gt 0 ] && echo "FAILED UNDER LOAD, PASSED ALONE (look at the output above: a check that depends on the machine's speed is a check to fix): ${underload[*]}"
if [ ${#again[@]} -gt 0 ]; then echo "FAILED: ${again[*]}"; exit 1; fi
if [ ${#underload[@]} -gt 0 ]; then echo "All passed (some only alone)."; else echo "All passed."; fi
