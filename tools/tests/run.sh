#!/usr/bin/env bash
# Runs the whole test suite: the game bots (plain Node), then the browser tests
# (headless Chromium via Playwright, against a local server this script starts and stops).
#
#   tools/tests/run.sh            everything (about 3 minutes)
#   tools/tests/run.sh bots       just the game bots (no browser)
#   tools/tests/run.sh browser    just the browser tests
#   tools/tests/run.sh layout     one test by name (bots/<name>.mjs or browser/<name>.cjs)
#
# Each test prints PASS/FAIL lines. The script exits non-zero if any test failed.
# Screenshots go to tools/tests/out/ (not committed).
#
# Each test file finishes in under 2 minutes, so an agent can run them one per command.

cd "$(dirname "$0")/../.." || exit 1
DIR=tools/tests
case "${1:-all}" in
  all)     tests=("$DIR"/bots/*.mjs "$DIR"/browser/*.cjs) ;;
  bots)    tests=("$DIR"/bots/*.mjs) ;;
  browser) tests=("$DIR"/browser/*.cjs) ;;
  *)       tests=($(ls "$DIR"/bots/"$1".mjs "$DIR"/browser/"$1".cjs 2>/dev/null)) ;;
esac
[ ${#tests[@]} -gt 0 ] || { echo "no test named $1"; exit 2; }

needs_server=0
for t in "${tests[@]}"; do [[ $t == *.cjs ]] && needs_server=1; done
if [ $needs_server = 1 ]; then
  started=0
  if ! curl -s -o /dev/null http://localhost:8765/; then tools/test-server.sh start || exit 1; started=1; fi
fi

failed=()
for t in "${tests[@]}"; do
  echo "== $t"
  timeout 150 node "$t" || failed+=("$t")
  echo
done
[ "${needs_server}" = 1 ] && [ "${started}" = 1 ] && tools/test-server.sh stop

if [ ${#failed[@]} -gt 0 ]; then echo "FAILED: ${failed[*]}"; exit 1; fi
echo "All ${#tests[@]} test files passed."
