#!/usr/bin/env bash
# The check when a coding agent stops (.claude/settings.json, the Stop hook): the changed scripts parse, the
# offline file list and the test map are complete, storage goes through the kit, and changed games survive some
# random play. A few seconds, at most 25. With nothing changed since origin/main it does nothing. When it fails
# it says why (exit 2 hands that to the agent), at most three times in a row in one session, then lets it stop.
# It's a first look, not the tests a change needs: tools/tests/run.sh --changed.
#   tools/quick-check.sh </dev/null     by hand
set -u
input=$([ -t 0 ] || timeout 2 cat)
field() { sed -n "s/.*\"$1\": *\"\([^\"]*\)\".*/\1/p" <<<"$input" | head -1; }
dir=$(field cwd); cd "${dir:-$(dirname "$0")}" 2>/dev/null || exit 0
root=$(git rev-parse --show-toplevel 2>/dev/null) && cd "$root" && [ -f tools/tests/map.mjs ] || exit 0
command -v node >/dev/null || exit 0

base=$(git merge-base origin/main HEAD 2>/dev/null) || exit 0
changed=$( { git diff --name-only "$base"; git ls-files --others --exclude-standard; } | sort -u)
tries=${TMPDIR:-/tmp}/fold-quick-check-$(field session_id | tr -cd 'A-Za-z0-9-')
[ -n "$changed" ] || { rm -f "$tries"; exit 0; }

out=$(mktemp -d); trap 'rm -rf "$out"' EXIT
check() { local name=$1; shift; { timeout 20 "$@" >"$out/$name" 2>&1; echo $? >"$out/$name.code"; } & }
for f in $changed; do
  [[ $f =~ \.(js|mjs|cjs)$ && $f != */vendor/* && -f $f ]] && check "parse-${f//\//_}" node --check "$f"
done
node tools/games-list.mjs 2>/dev/null      # (games/games.js; what's wrong with it, checks/about.mjs says)
for t in about files testmap storage-only structure; do [ -f "tools/tests/checks/$t.mjs" ] && check "$t" node "tools/tests/checks/$t.mjs"; done
games=$(sed -n 's#^games/\([a-z0-9][a-z0-9-]*\)/.*#\1#p' <<<"$changed" | sort -u | paste -sd,)
[ -n "$games" ] && check monkey env FOLD_GAMES="$games" MONKEY_SECS=20 node tools/tests/smoke/monkey.mjs
wait

failed=
for c in "$out"/*.code; do
  code=$(cat "$c") name=$(basename "$c" .code)
  [ "$code" = 0 ] || [ "$code" = 124 ] && continue      # (out of time on a busy machine says nothing)
  failed+="$name:"$'\n'"$(grep -v '^PASS' "$out/$name" | grep . | head -8)"$'\n'
done
[ -n "$failed" ] || { rm -f "$tries"; exit 0; }
n=$(( $(cat "$tries" 2>/dev/null || echo 0) + 1 )); echo "$n" >"$tries"
if [ "$n" -gt 3 ]; then rm -f "$tries"; echo "quick check still failing after three tries: letting it go"; exit 0; fi
{ echo "tools/quick-check.sh found problems in what you changed (try $n of 3):"; echo "$failed"; } >&2
exit 2
