#!/usr/bin/env bash
# Merges a pull request the one way main changes: through CI. CI never runs
# on a push and never on main; it runs when a pull request is put to merge —
# enabling auto-merge is the `auto_merge_enabled` event ci.yml listens to —
# and GitHub merges once `merge-ready` is green on the head.
#
#   npm run pr:merge -- <PR number>
#
# A PR is merged only on the repository owner's explicit instruction for
# that PR: `npm run pr:merge -- <n>`, run by the owner or by an agent acting
# on that instruction with the owner's credentials. Other contributors open
# pull requests and push branches only.
#
# In this fixed order:
# 1. refuse unless the PR is open, not a draft, from this repository, into
#    the default branch, and mergeable (no conflict) — nothing is changed;
# 2. if auto-merge is already enabled, disable it, so that nothing merges
#    while the branch moves and enabling it again is a new event;
# 3. when the branch is behind its base, bring it up to date
#    (`gh pr update-branch`, which the ruleset's up-to-date rule requires)
#    and wait until GitHub reports the new head;
# 4. refuse if the head changed again since (a push during the wait);
# 5. enable auto-merge with a merge commit for exactly that head
#    (`gh pr merge --auto --merge --match-head-commit <head>`), which starts
#    CI on it;
# 6. print the URL of the run once it appears.
# It never pushes from this machine.
#
# A push to the PR after this leaves the new head without merge-ready, so
# GitHub does not merge it: run pr:merge again.
#
# The waits are bounded waits of this CLI helper: up to 30 asks, 10 s apart
# (about five minutes), for GitHub to compute mergeability, to report the
# updated head, and to create the run.
set -euo pipefail

pr="${1:-}"
case "$pr" in
  '' | *[!0-9]*)
    echo "usage: npm run pr:merge -- <PR number>" >&2
    exit 2
    ;;
esac

field() { gh pr view "$pr" --json "$1" --jq ".$1"; }

repo=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
default=$(gh repo view --json defaultBranchRef --jq .defaultBranchRef.name)
state=$(field state)
if [ "$state" != OPEN ]; then
  echo "PR #$pr is $state, not open: nothing to merge." >&2
  exit 1
fi
if [ "$(field isDraft)" = true ]; then
  echo "PR #$pr is a draft: mark it ready for review first (gh pr ready $pr)." >&2
  exit 1
fi
if [ "$(field isCrossRepository)" != false ]; then
  echo "PR #$pr comes from another repository: CI runs only this repository's branches. Push the change to a branch of $repo." >&2
  exit 1
fi
base=$(field baseRefName)
if [ "$base" != "$default" ]; then
  echo "PR #$pr merges into $base, not $default: only a merge into $default is checked. Retarget it to $default." >&2
  exit 1
fi

# GitHub computes mergeability lazily: UNKNOWN until it has.
mergeable=UNKNOWN
for _ in $(seq 1 30); do
  mergeable=$(field mergeable)
  [ "$mergeable" != UNKNOWN ] && break
  sleep 10
done
if [ "$mergeable" != MERGEABLE ]; then
  echo "PR #$pr is not mergeable ($mergeable): resolve the conflict with its base first." >&2
  exit 1
fi

if [ "$(gh pr view "$pr" --json autoMergeRequest --jq '.autoMergeRequest != null')" = true ]; then
  gh pr merge "$pr" --disable-auto
fi

head=$(field headRefOid)
behind=$(gh api "repos/$repo/compare/$base...$head" --jq .behind_by)
if [ "$behind" != 0 ]; then
  echo "PR #$pr is $behind commit(s) behind $base: updating its branch …"
  gh pr update-branch "$pr"
  old="$head"
  for _ in $(seq 1 30); do
    head=$(field headRefOid)
    [ "$head" != "$old" ] && break
    sleep 10
  done
  if [ "$head" = "$old" ]; then
    echo "GitHub has not reported the updated head of PR #$pr yet: run pr:merge again." >&2
    exit 1
  fi
fi

now=$(field headRefOid)
if [ "$now" != "$head" ]; then
  echo "The head of PR #$pr changed while pr:merge ran ($head, now $now): run pr:merge again." >&2
  exit 1
fi

since=$(date -u +%Y-%m-%dT%H:%M:%SZ)
gh pr merge "$pr" --auto --merge --match-head-commit "$head"
echo "PR #$pr set to merge at $head; looking for its CI run …"

for _ in $(seq 1 30); do
  id=$(gh run list --workflow ci.yml --event pull_request --commit "$head" \
    --json databaseId,createdAt \
    --jq "[.[] | select(.createdAt >= \"$since\")][0].databaseId // empty")
  if [ -n "$id" ]; then
    gh run view "$id" --json url --jq .url
    exit 0
  fi
  if [ "$(field state)" = MERGED ]; then
    echo "PR #$pr is already merged: merge-ready had passed on $head."
    exit 0
  fi
  sleep 10
done
echo "No CI run of $head appeared yet; see: gh run list --workflow ci.yml --commit $head" >&2
exit 1
