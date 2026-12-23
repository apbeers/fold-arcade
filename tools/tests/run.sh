#!/usr/bin/env bash
# Runs tests in parallel: the game bots (plain Node) and the browser tests (headless Chromium via
# Playwright, against a local server of this run's own).
#
#   tools/tests/run.sh --changed       the tests your change needs (this branch since origin/main, plus
#                                      uncommitted files), each with why; everything if shared core changed
#   tools/tests/run.sh --changed main  …compared with another base
#   tools/tests/run.sh --gate <base>   what must pass before a deploy: the bots the change since <base> needs and
#                                      a short browser smoke (GATE in map.mjs)
#   tools/tests/run.sh --area kit      the files that matter for one area (--area list: the areas)
#   tools/tests/run.sh                 everything (when --changed says shared core changed)
#   tools/tests/run.sh bots            just the game bots (no browser);  browser: just the browser tests
#   tools/tests/run.sh server          the platform server's tests (pytest via uv; in "all" when uv is installed)
#   tools/tests/run.sh cragmoor        every test whose file name contains "cragmoor" (several names at once too)
#   JOBS=2 tools/tests/run.sh          how many run at once (default: as many as the machine has free)
#   REPEAT=5 tools/tests/run.sh knockabout   run each file 5 times (hunting a flaky check)
#   TEST_SEED=random tools/tests/run.sh bots   bots with new random numbers (default: the same every run)
#
# Which tests a path needs is tools/tests/map.mjs (bots/testmap.mjs keeps it complete). Each test's output
# is printed when it finishes, with its time. Only FAIL lines and summaries are shown unless VERBOSE=1.
# Screenshots go to tools/tests/out/.
#
# The quick files run first (bots up to 2 s, browser files up to 10), so a broken change fails in seconds: if one fails,
# also alone, the slow ones aren't started (ALL=1 runs them anyway). Then the slowest first: they set the total time.
# Times: this machine's earlier runs (tools/tests/out/times.txt), else GitHub's (tools/tests/times.txt).
#
# Sharing the machine (several agents, each in its own worktree):
# - A run of more than 3 files waits its turn for /tmp/fold-arcade-suite.lock, so big runs queue instead of
#   all running at once (FOLD_NO_LOCK=1 skips that; a run inside `flock` on that lock already has it).
# - How many files run at once follows the free CPUs: twice the CPUs less what other processes use (tests
#   mostly wait on browsers and timers, so two per idle CPU is safe; this run's own tests and browsers don't
#   count against it), capped by free memory; looked at again as each file finishes.
#   Each file's time limit (300 s) grows with the load.
# - A file that fails is run again alone at the end (not with REPEAT, or RETRY=0), to tell a check that
#   fails only on a busy machine from one that fails anyway. Both results are shown, and the run fails
#   either way: a check that depends on the machine's speed is a check to fix.

cd "$(dirname "$0")/../.." || exit 1
ROOT=$PWD DIR=tools/tests
TIMES=$DIR/out/times.txt KNOWN=$DIR/times.txt LOCK=/tmp/fold-arcade-suite.lock
all=("$DIR"/bots/*.mjs "$DIR"/browser/*.cjs)
command -v uv >/dev/null 2>&1 && all+=("$DIR"/server/pytest.mjs)

# Tests as "path games": games is * (all) or the FOLD_GAMES a smoke run is narrowed to (map.mjs).
tests=()
from_map() {   # read map.mjs's plan: show why, keep the runs; a "full" line means everything
  local line full=0 t g
  while IFS= read -r line; do
    case "$line" in
      why\ *)  echo "${line#why }" ;;
      run\ *)  read -r t g <<<"${line#run }"; tests+=("$DIR/$t.$([[ $t == browser/* ]] && echo cjs || echo mjs) $g") ;;
      full\ *) echo "${line#full }"; full=1 ;;
      none)    echo "nothing to test"; exit 0 ;;
    esac
  done
  return $full
}
[ $# -eq 0 ] && set -- all
asked="$*"
while [ $# -gt 0 ]; do
  arg=$1; shift
  case "$arg" in
    all)     for t in "${all[@]}"; do tests+=("$t *"); done ;;
    bots)    for t in "$DIR"/bots/*.mjs; do tests+=("$t *"); done ;;
    browser) for t in "$DIR"/browser/*.cjs; do tests+=("$t *"); done ;;
    server)  tests+=("$DIR/server/pytest.mjs *") ;;
    --area)  a=${1:-list}; shift
             plan=$(node "$DIR/map.mjs" --area "$a") || { echo "${plan#full }"; exit 2; }
             if [ "$a" = list ]; then sed 's/^why //' <<<"$plan"; exit 0; fi
             from_map <<<"$plan" ;;
    --gate)  plan=$(node "$DIR/map.mjs" --gate "${1:?--gate needs a base commit}") || { echo "map.mjs failed"; exit 2; }
             shift; from_map <<<"$plan" ;;
    --changed) base=origin/main; [ -n "${1:-}" ] && [[ $1 != -* ]] && { base=$1; shift; }
             plan=$(node "$DIR/map.mjs" --changed "$base") || { echo "map.mjs failed"; exit 2; }
             if ! from_map <<<"$plan"; then echo "→ shared core changed: running everything"; tests=(); for t in "${all[@]}"; do tests+=("$t *"); done; fi ;;
    *)       for t in "${all[@]}"; do [[ $(basename "$t") == *"$arg"* ]] && tests+=("$t *"); done ;;
  esac
done
[ ${#tests[@]} -gt 0 ] || { echo "no test matches: $asked"; exit 2; }
# one entry per file (all games wins; narrowed runs merge their games), the quick ones first, then slowest first;
# by last run's time, or a guess for new files
mkdir -p "$DIR/out"; touch "$TIMES"
mapfile -t tests < <(printf '%s\n' "${tests[@]}" | awk '
  { if ($2 == "*" || g[$1] == "*") g[$1] = "*"; else g[$1] = (g[$1] == "" ? $2 : g[$1] "," $2); if (!($1 in o)) { o[$1] = n++; k[n - 1] = $1 } }
  END { for (i = 0; i < n; i++) print k[i] " " g[k[i]] }' | awk -v times="$KNOWN $TIMES" '
  BEGIN { split(times, F, " "); for (i = 1; i <= 2; i++) while ((getline l < F[i]) > 0) { split(l, f, " "); t[f[1]] = f[2] } }
  { s = ($1 in t) ? t[$1] : ($1 ~ /\.cjs$|cragmoor|together/ ? 60 : 5); print (s <= ($1 ~ /\.cjs$/ ? 10 : 2) ? "0" : "1"), s, $0 }' | sort -k1,1n -k2,2nr -k3)
QUICK=0; for i in "${!tests[@]}"; do [[ ${tests[$i]} == 0\ * ]] && QUICK=$((QUICK + 1)); tests[$i]=${tests[$i]#* }; tests[$i]=${tests[$i]#* }; done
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
for t in "${tests[@]}"; do [[ ${t%% *} == *.cjs ]] && needs_server=1; done
[ $needs_server = 1 ] && { node tools/precache.mjs >/dev/null || exit 1; }   # the offline file list, as it is now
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
# Free CPUs are the CPUs minus what OTHER processes use: the machine's busy time (/proc/stat) less this
# run's own (this shell and every process under it, tests and their browsers, finished ones included),
# over the last few seconds. So a lone run uses every CPU however hard its own WebGL tests work, and one
# sharing the machine with other agents' tests backs off. Memory caps it too (MEM_PER_TEST MB per file).
NPROC=$(nproc 2>/dev/null || echo 4)
MEM_PER_TEST=${MEM_PER_TEST:-700}
load1() { cut -d' ' -f1 /proc/loadavg 2>/dev/null || echo 0; }
tree_ticks() {   # CPU ticks used by this run: this shell's own and reaped children's, plus every live descendant
  awk -v root=$$ '
    FNR == 1 { line = $0; sub(/^[^)]*\) /, "", line); split(line, f, " "); pid = FILENAME; sub(/^\/proc\//, "", pid); sub(/\/stat$/, "", pid)
               pp[pid] = f[2]; t[pid] = f[12] + f[13] + f[14] + f[15] }
    END { for (p in t) { q = p; n = 0; while (q != "" && q != root && q > 1 && n++ < 64) q = pp[q]; if (q == root) s += t[p] } print s + 0 }' /proc/[0-9]*/stat 2>/dev/null
}
cpu_ticks() { awk '/^cpu / { print $2 + $3 + $4 + $5 + $6 + $7 + $8 + $9, $5 + $6; exit }' /proc/stat 2>/dev/null; }
FOREIGN=0 S_T=0 S_TOT=0 S_IDLE=0 S_OWN=0
sample_load() {   # FOREIGN: CPUs busy with other processes, measured over at least 2 s
  [ -r /proc/stat ] || { FOREIGN=$(awk -v l="$(load1)" 'BEGIN { print int(l) }'); return; }
  local now tot idle own; now=$(date +%s)
  [ $((now - S_T)) -lt 2 ] && return
  read -r tot idle < <(cpu_ticks); own=$(tree_ticks)
  if [ "$S_T" != 0 ] && [ $((tot - S_TOT)) -gt 0 ]; then
    FOREIGN=$(awk -v n="$NPROC" -v dt=$((tot - S_TOT)) -v di=$((idle - S_IDLE)) -v dn=$((own - S_OWN)) \
      'BEGIN { busy = n * (dt - di) / dt; mine = n * dn / dt; f = busy - mine; print (f < 0.5 ? 0 : int(f + 0.5)) }')
  fi
  S_T=$now S_TOT=$tot S_IDLE=$idle S_OWN=$own
}
SLOTS=1
compute_slots() {   # SLOTS: how many files may run now, $1 of them running
  if [ -n "${JOBS:-}" ]; then SLOTS=$JOBS; return; fi
  sample_load
  local mem; mem=$(awk '/^MemAvailable:/ { print int($2 / 1024) }' /proc/meminfo 2>/dev/null || echo 99999)
  SLOTS=$(awk -v n="$NPROC" -v f="$FOREIGN" -v r="$1" -v m="$mem" -v per="$MEM_PER_TEST" \
    'BEGIN { s = int(2 * (n - f)); c = r + int(m / per); if (s > c) s = c; print (s < 1 ? 1 : s) }')
}
limit() { awk -v n="$NPROC" -v l="$(load1)" 'BEGIN { f = l / n; if (f < 1) f = 1; t = int(300 * f); print (t > 900 ? 900 : t) }'; }

[ -n "${CI:-}" ] && lscpu | grep 'Model name'       # (GitHub's machines differ: some draw 3D several times slower)
OUTDIR=$(mktemp -d)
t0=$(date +%s)
run_one() {   # $1: "path games" (games: * or the FOLD_GAMES to narrow a smoke run to)
  local t=${1%% *} g=${1#* } out=$OUTDIR/$2.log s=$(date +%s%N) lim
  lim=$(limit)
  [ "$g" = '*' ] && g=
  FOLD_GAMES=$g timeout -k 15 "$lim" node "$t" >"$out" 2>&1; local code=$?
  [ $code = 124 ] && echo "TIMED OUT after ${lim}s (the limit grows with the machine's load)" >>"$out"
  echo "$code $(( ($(date +%s%N) - s) / 1000000 ))" >"$out.status"
}
if [ -n "${JOBS:-}" ]; then echo "${#runs[@]} test runs, $JOBS at once ($NPROC CPUs)"
else compute_slots 0; echo "${#runs[@]} test runs, $SLOTS at once to start with ($NPROC CPUs, $FOREIGN busy with other work), looked at again as each finishes"; fi
label() { local g=${1#* }; [ "$g" = '*' ] && echo "${1%% *}" || echo "${1%% *} [$g]"; }
why() { grep '^FAIL' "$1"; grep -v '^PASS\|^FAIL' "$1" | head -40; }   # what failed first, then what else it said
again=() underload=()
declare -A took
batch() {   # runs number $1 up to (not with) $2: all of them, their output, and the failed ones again, alone
  local i j n t out code ms mark failed=() retry
  for ((i = $1; i < $2; i++)); do
    while :; do n=$(jobs -rp | wc -l); compute_slots "$n"; [ "$n" -lt "$SLOTS" ] && break; wait -n; done
    run_one "${runs[$i]}" "$i" &
  done
  wait
  for ((i = $1; i < $2; i++)); do
    t=${runs[$i]} out=$OUTDIR/$i.log
    read -r code ms <"$out.status"
    [ "${t#* }" = '*' ] && took[${t%% *}]=$(( ms / 1000 ))   # (a narrowed run's time says little about the whole)
    t=$(label "$t")
    if [ "$code" != 0 ]; then failed+=("${runs[$i]}"); mark=FAIL; else mark=ok; fi
    printf '== %s  %s  (%d.%ds)  %s\n' "$mark" "$t" $((ms / 1000)) $((ms % 1000 / 100)) "$(tail -1 "$out")"
    if [ "${VERBOSE:-0}" = 1 ]; then cat "$out"; elif [ "$code" != 0 ]; then why "$out"; fi
  done
  [ ${#failed[@]} -gt 0 ] || return 0
  # each failed file again, alone: a check that only fails while the machine is busy is told apart
  # from one that fails anyway. The first failure's output is above either way.
  if [ "$REPEAT" != 1 ] || [ "${RETRY:-1}" = 0 ]; then
    for t in "${failed[@]}"; do again+=("$(label "$t")"); done; return 0
  fi
  mapfile -t retry < <(printf '%s\n' "${failed[@]}" | awk '!s[$0]++')
  echo "-- running ${#retry[@]} failed file(s) again, alone"
  for j in "${!retry[@]}"; do
    t=${retry[$j]}; run_one "$t" "r$j"
    read -r code ms <"$OUTDIR/r$j.log.status"
    if [ "$code" = 0 ]; then underload+=("$(label "$t")"); mark='ok alone'; else again+=("$(label "$t")"); mark='FAIL again'; fi
    printf '== %s  %s  (%d.%ds)  %s\n' "$mark" "$(label "$t")" $((ms / 1000)) $((ms % 1000 / 100)) "$(tail -1 "$OUTDIR/r$j.log")"
    [ "$code" != 0 ] && [ "${VERBOSE:-0}" != 1 ] && why "$OUTDIR/r$j.log"
    [ "${VERBOSE:-0}" = 1 ] && cat "$OUTDIR/r$j.log"
  done
  return 0
}
QUICK=$((QUICK * REPEAT)) unrun=0
batch 0 "$QUICK"
if [ "$QUICK" -lt ${#runs[@]} ]; then
  if [ ${#again[@]} -gt 0 ] && [ "${ALL:-0}" != 1 ]; then unrun=$(( ${#runs[@]} - QUICK ))
  else [ "$QUICK" -gt 0 ] && echo "-- $QUICK quick run(s) done in $(( $(date +%s) - t0 ))s, now the slow ones"; batch "$QUICK" ${#runs[@]}; fi
fi
# remember each file's time for the next run's order
{ for t in "${!took[@]}"; do echo "$t ${took[$t]}"; done; awk 'NR == FNR { s[$1] = 1; next } !($1 in s)' <(for t in "${!took[@]}"; do echo "$t"; done) "$TIMES"; } | sort >"$TIMES.new" && mv "$TIMES.new" "$TIMES"
rm -rf "$OUTDIR"
stop_server

echo "$(( ${#runs[@]} - unrun )) test runs in $(( $(date +%s) - t0 ))s"
[ $unrun -gt 0 ] && echo "NOT RUN: the $unrun slower one(s), as a quick one fails (ALL=1 runs them too)"
[ ${#underload[@]} -gt 0 ] && echo "FAILED UNDER LOAD, PASSED ALONE (look at the output above: a check that depends on the machine's speed or on luck is a check to fix): ${underload[*]}"
[ ${#again[@]} -gt 0 ] && echo "FAILED: ${again[*]}"
[ ${#again[@]} -gt 0 ] || [ ${#underload[@]} -gt 0 ] && exit 1
echo "All passed."
