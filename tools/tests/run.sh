#!/usr/bin/env bash
# Throwaway branch: why Cragmoor's browser tests are so much slower on GitHub. Not for merging.
[ "$1" = browser ] || { echo "not here"; exit 0; }
cd "$(dirname "$0")/../.." || exit 1
lscpu | grep -E "Model name|^CPU\(s\)|Thread|L3|MHz"; nproc; free -m | head -2; df -h /dev/shm /tmp | cat
mkdir -p tools/tests/out; node tools/precache.mjs >/dev/null
tools/test-server.sh start; export FOLD_BASE=http://127.0.0.1:$(cat tools/tests/out/test-server.port)/
Z=tools/tests/zz
echo "== cpu"; node $Z/cpu.cjs
echo "== starts"; node $Z/start2.cjs $PWD
for f in layout-folds scan-join; do echo "== $f"; MIN=1500 node $Z/ts.mjs tools/tests/browser/$f.cjs | cut -c1-200; done
echo "== two at once"; (MIN=1500 node $Z/ts.mjs tools/tests/browser/layout-folds.cjs | cut -c1-120 | sed 's/^/A /') & (MIN=1500 node $Z/ts.mjs tools/tests/browser/scan-join.cjs | cut -c1-120 | sed 's/^/B /'); wait
exit 0
