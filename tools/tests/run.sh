#!/usr/bin/env bash
# Throwaway branch: the same browser tests from two commits, in turns, on one GitHub machine (is the game slower, or
# the machine?). Not for merging.
[ "$1" = browser ] || { echo "not here"; exit 0; }
cd "$(dirname "$0")/../.." || exit 1
lscpu | grep -E "Model name|^CPU\(s\)|Thread|MHz|Flags" | cut -c1-900; nproc; free -m | head -2
git worktree add -q --detach /tmp/old 278d2ea; git worktree add -q --detach /tmp/new 456d382
for d in /tmp/old /tmp/new; do (cd $d/server && uv sync --locked --quiet); done
one() { local v=$1; shift; (cd /tmp/$v; unset GATE_PART; FOLD_NO_LOCK=1 RETRY=0 VERBOSE=1 JOBS=$J tools/tests/run.sh "$@" 2>&1 | grep -E "^== |FAIL| ms|test runs in" | cut -c1-200 | sed "s/^/$v J=$J  /"); }
for r in 1 2; do for v in old new; do J=1 one $v cragmoor-perf.cjs cragmoor-looks-sky.cjs together.cjs share-world-computer.cjs; done; done
for v in old new; do J=2 one $v cragmoor-perf.cjs cragmoor-looks-sky.cjs cragmoor-fog.cjs layout-folds.cjs share-world.cjs; done
exit 0
