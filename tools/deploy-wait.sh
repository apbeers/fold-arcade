#!/usr/bin/env bash
# Wait for the GitHub Pages deploy of a commit (default: HEAD), and say how it ended.
# Asks the Actions API, not the site: the site's CDN caches files for up to 10 minutes,
# so polling build.json can look stuck long after a deploy finished.
# Gives up after 100 s so it never outlives a tool call's 2-minute limit; run it again
# to keep waiting. If the deploy failed with GitHub's transient artifact error and the
# commit is still the newest on main, it re-runs the failed job once (never for an older
# commit: that would roll the site back).
#   tools/deploy-wait.sh [sha]
set -u
cd "$(dirname "$0")/.."
REPO=apbeers/fold-arcade
SHA=$(git rev-parse "${1:-HEAD}")
END=$((SECONDS + 100))
while [ $SECONDS -lt $END ]; do
  run=$(gh api "repos/$REPO/actions/runs?head_sha=$SHA&per_page=1" --jq '.workflow_runs[0] | "\(.id) \(.status) \(.conclusion) \(.run_attempt)"' 2>/dev/null)
  read -r id status conclusion attempt <<< "$run"
  if [ -z "${id:-}" ] || [ "$id" = null ]; then echo "no run yet for ${SHA:0:7}"; sleep 5; continue; fi
  if [ "$status" = completed ]; then
    if [ "$conclusion" = success ]; then echo "deployed ${SHA:0:7} (run $id, attempt $attempt)"; exit 0; fi
    log=$(gh api "repos/$REPO/actions/runs/$id/jobs" --jq '[.jobs[] | select(.conclusion == "failure")][0].id' | xargs -I{} gh api "repos/$REPO/actions/jobs/{}/logs" 2>/dev/null | grep '##\[error\]' | head -3)
    echo "deploy of ${SHA:0:7} failed (run $id, attempt $attempt):"; echo "$log"
    latest=$(gh api "repos/$REPO/commits/main" --jq .sha 2>/dev/null)
    if [ "$attempt" = 1 ] && [ "$SHA" = "$latest" ] && echo "$log" | grep -q 'No artifacts named "github-pages"'; then
      gh api -X POST "repos/$REPO/actions/runs/$id/rerun-failed-jobs" >/dev/null && echo "known GitHub flake: re-running the failed job once"
      sleep 8; continue
    fi
    exit 1
  fi
  sleep 6
done
echo "still running after 100 s (run ${id:-?}): run tools/deploy-wait.sh again"; exit 3
