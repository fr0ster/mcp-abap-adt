#!/usr/bin/env bash
# Runs the full CI matrix on a pull request — the one way to run it before a
# merge. Pushes never run it: ci.yml runs the full matrix only on
# `ready_for_review` (or a dispatch with full=true), and only that run reports
# `merge-ready`, the check a merge requires.
#
#   npm run pr:matrix -- <PR number>
#
# In this fixed order: refuse unless the PR is open; if it is not a draft,
# mark it draft (`gh pr ready --undo`); mark it ready (`gh pr ready`), which
# is the `ready_for_review` event; then print the URL of the full run once it
# appears. It never pushes.
#
# Finding the run: a ci.yml `pull_request` run on the PR's head commit,
# created after this script marked the PR ready, whose jobs include a
# full-mode name — `merge-ready` or `build-and-test (os, node)` (a job still
# waiting on `needs` may not be listed yet); a light run has neither. GitHub needs a few
# seconds to create it, so the script asks up to 30 times, 10 s apart
# (about five minutes) — a bounded wait of this CLI helper, nothing more.
#
# Cancelled runs are deleted: marking the PR draft and ready again cancels the
# run in progress (ci.yml's concurrency group), and a push supersedes one too.
# Once the full run is found, the cancelled ci.yml runs of the PR's branch (up
# to 1000, the full run itself never) are deleted, so the PR's checks list only
# the runs that count. A failed listing stops the script (set -e); a delete
# that fails is reported on stderr and the others go on.
set -euo pipefail

pr="${1:-}"
case "$pr" in
  '' | *[!0-9]*)
    echo "usage: npm run pr:matrix -- <PR number>" >&2
    exit 2
    ;;
esac

state=$(gh pr view "$pr" --json state --jq .state)
if [ "$state" != OPEN ]; then
  echo "PR #$pr is $state, not open: nothing to run." >&2
  exit 1
fi
draft=$(gh pr view "$pr" --json isDraft --jq .isDraft)
head=$(gh pr view "$pr" --json headRefOid --jq .headRefOid)

since=$(date -u +%Y-%m-%dT%H:%M:%SZ)
if [ "$draft" = false ]; then
  gh pr ready "$pr" --undo
fi
gh pr ready "$pr"
echo "PR #$pr marked ready at $since; looking for the full run of $head …"

for _ in $(seq 1 30); do
  ids=$(gh run list --workflow ci.yml --event pull_request --commit "$head" \
    --json databaseId,createdAt \
    --jq ".[] | select(.createdAt >= \"$since\") | .databaseId")
  for id in $ids; do
    if gh run view "$id" --json jobs --jq '.jobs[].name' | grep -Eq '^(merge-ready$|build-and-test \()'; then
      gh run view "$id" --json url --jq .url
      branch=$(gh pr view "$pr" --json headRefName --jq .headRefName)
      cancelled=$(gh run list --workflow ci.yml --branch "$branch" \
        --status cancelled --limit 1000 --json databaseId --jq '.[].databaseId')
      for run in $cancelled; do
        [ "$run" = "$id" ] && continue
        if gh run delete "$run" >/dev/null; then
          echo "deleted cancelled run $run"
        else
          echo "could not delete cancelled run $run" >&2
        fi
      done
      exit 0
    fi
  done
  sleep 10
done
echo "No full run of $head appeared yet; see: gh run list --workflow ci.yml --commit $head" >&2
exit 1
