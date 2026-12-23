#!/usr/bin/env bash
# Throwaway branch: why Cragmoor's browser tests are so much slower on GitHub. Not for merging.
[ "$1" = browser ] || { echo "not here"; exit 0; }
cd "$(dirname "$0")/../.." || exit 1
lscpu | grep -E "Model name|^CPU\(s\)|Thread|L3|MHz"; nproc; free -m | head -2; df -h /dev/shm /tmp | cat
mkdir -p tools/tests/out; node tools/precache.mjs >/dev/null
tools/test-server.sh start; export FOLD_BASE=http://127.0.0.1:$(cat tools/tests/out/test-server.port)/
Z=tools/tests/zz
for o in 1 "" 1 ""; do export OLDC=$o; echo "#### old=$o"; node $Z/cpu.cjs; node $Z/start2.cjs $PWD; done
for o in 1 ""; do export OLDC=$o; echo "#### old=$o"; for f in layout-folds scan-join cragmoor-looks cragmoor-fog cragmoor share-world; do echo "== $f"; MIN=6000 timeout 200 node $Z/ts.mjs tools/tests/browser/$f.cjs | cut -c1-120; done; done
exit 0
