#!/usr/bin/env bash
# Wait for everything a commit (default: HEAD) sets off on GitHub, and say how each ended: the tests and the
# website (pages.yml), and the server (server.yml) when server/ changed.
# Asks the Actions API, not the site: the site's CDN caches files for up to 10 minutes,
# so polling build.json can look stuck long after a deploy finished.
# Gives up after 100 s so it never outlives a tool call's 2-minute limit; run it again to keep waiting
# (DEPLOY_WAIT=280 waits longer). It doesn't wait for the longer tests after a push (after-push.yml): a failure there
# opens an issue. If publishing failed with GitHub's transient artifact error and the
# commit is still the newest on main, it re-runs the failed job once (never for an older
# commit: that would roll the site back). A push overtaken by a newer one goes out with that one: it waits for it.
#   tools/deploy-wait.sh [sha]
# Exit: 0 all went through, 1 something failed, 3 still running.
set -u
cd "$(dirname "$0")/.."
REPO=apbeers/fold-arcade
SHA=$(git rev-parse "${1:-HEAD}") || exit 1
END=$((SECONDS + ${DEPLOY_WAIT:-100}))
api() { gh api "repos/$REPO/$1" "${@:2}" 2>/dev/null; }
# one line per run the push set off (not nightly or by-hand ones, nor the tests after it): id, status, conclusion, attempt, name
runs() { api "actions/runs?head_sha=$SHA&per_page=50" --jq '.workflow_runs[] | select((.event == "push" or .event == "pull_request") and .name != "After a push") | [.id, .status, (.conclusion // "-"), .run_attempt, .name] | @tsv'; }
why() {   # the failed jobs of a run, and what they said
  api "actions/runs/$1/jobs" --jq '.jobs[] | select(.conclusion == "failure") | [.id, .name] | @tsv' | while IFS=$'\t' read -r job name; do
    echo "  $name:"
    api "actions/jobs/$job/logs" | sed 's/^[0-9TZ:.-]* //' | grep -E '^(FAIL|FAILED|TIMED OUT)|##\[error\]' | awk '!seen[$0]++' | cut -c1-240 | head -12 | sed 's/^/    /'
  done
}
seen=
while [ $SECONDS -lt $END ]; do
  list=$(runs)
  if [ -z "$list" ]; then echo "no run yet for ${SHA:0:7}"; sleep 5; continue; fi
  # (the runs of one push appear a moment apart: look twice before believing that these are all)
  if [ "$seen" != "$(cut -f1 <<<"$list")" ]; then seen=$(cut -f1 <<<"$list"); sleep 4; continue; fi
  if cut -f2 <<<"$list" | grep -qv '^completed$'; then sleep 6; continue; fi
  latest=$(api commits/main --jq .sha)
  bad=0 next=
  while IFS=$'\t' read -r id _ conclusion attempt name; do
    case "$conclusion" in
      success|skipped|neutral) echo "ok: $name, ${SHA:0:7} (run $id, attempt $attempt)" ;;
      cancelled)
        if [ -n "$latest" ] && [ "$latest" != "$SHA" ]; then echo "$name of ${SHA:0:7}: overtaken by a newer push, ${latest:0:7}, which carries it"; next=$latest
        else echo "FAILED: $name, ${SHA:0:7} was cancelled (run $id)"; bad=1; fi ;;
      *)
        log=$(why "$id")
        if [ "$attempt" = 1 ] && [ "$SHA" = "$latest" ] && grep -q 'No artifacts named "github-pages"' <<<"$log"; then
          api "actions/runs/$id/rerun-failed-jobs" -X POST >/dev/null && { echo "known GitHub flake: publishing again, once"; next=$SHA; continue; }
        fi
        echo "FAILED: $name, ${SHA:0:7} (run $id, attempt $attempt): $conclusion"; echo "$log"; bad=1 ;;
    esac
  done <<<"$list"
  [ $bad = 1 ] && exit 1
  [ -z "$next" ] && exit 0
  [ "$next" = "$SHA" ] && sleep 8
  SHA=$next seen=
done
echo "still running for ${SHA:0:7}: run tools/deploy-wait.sh again"
runs | awk -F'\t' '{ print "  " $5 ": " ($2 == "completed" ? $3 : $2) }'
exit 3
