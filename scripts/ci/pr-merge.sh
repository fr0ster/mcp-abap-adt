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
#    the default branch, and mergeable (no conflict), and unless it adds a
#    task's change documents (docs/superpowers/<name>-goal.md, -spec.md,
#    -plan.md: AGENTS.md, "Change documents") — nothing is changed;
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

# Every lookup is read into a variable on its own line and checked: a gh
# call that fails stops the script, in plain words, before anything changes
# (`set -e` does not stop a failure inside an `if` or a `[ … ]`).
fail() {
  echo "$1" >&2
  exit 1
}
field() { gh pr view "$pr" --json "$1" --jq ".$1"; }
read_field() {
  local value
  value=$(field "$1") || fail "gh could not read $1 of PR #$pr: nothing was changed."
  [ -n "$value" ] || fail "gh answered no $1 for PR #$pr: nothing was changed."
  printf '%s' "$value"
}

repo=$(gh repo view --json nameWithOwner --jq .nameWithOwner) ||
  fail "gh could not read the repository: nothing was changed."
default=$(gh repo view --json defaultBranchRef --jq .defaultBranchRef.name) ||
  fail "gh could not read the default branch: nothing was changed."
[ -n "$repo" ] && [ -n "$default" ] ||
  fail "gh answered no repository or default branch: nothing was changed."

state=$(read_field state)
if [ "$state" != OPEN ]; then
  fail "PR #$pr is $state, not open: nothing to merge."
fi
draft=$(read_field isDraft)
case "$draft" in
  false) ;;
  true) fail "PR #$pr is a draft: mark it ready for review first (gh pr ready $pr)." ;;
  *) fail "gh answered isDraft=$draft for PR #$pr: nothing was changed." ;;
esac
cross=$(read_field isCrossRepository)
if [ "$cross" != false ]; then
  fail "PR #$pr comes from another repository: CI runs only this repository's branches. Push the change to a branch of $repo."
fi
base=$(read_field baseRefName)
if [ "$base" != "$default" ]; then
  fail "PR #$pr merges into $base, not $default: only a merge into $default is checked. Retarget it to $default."
fi

# GitHub computes mergeability lazily: UNKNOWN until it has.
mergeable=UNKNOWN
for _ in $(seq 1 30); do
  mergeable=$(read_field mergeable)
  [ "$mergeable" != UNKNOWN ] && break
  sleep 10
done
if [ "$mergeable" != MERGEABLE ]; then
  fail "PR #$pr is not mergeable ($mergeable): resolve the conflict with its base first."
fi

# The files the PR adds: status `added`, and for `renamed` or `copied` the
# new filename.
# The decision is scripts/ci/change-documents.ts, fed the names on stdin.
added=$(gh api "repos/$repo/pulls/$pr/files" --paginate \
  --jq '.[] | select(.status == "added" or .status == "renamed" or .status == "copied") | .filename') ||
  fail "gh could not read the files of PR #$pr: nothing was changed."
root=$(cd "$(dirname "$0")/../.." && pwd)
printf '%s\n' "$added" |
  (cd "$root" && NODE_NO_WARNINGS=1 node -e "import('./scripts/ci/change-documents.ts').then((check) => check.main())") ||
  exit 1 # the decision has printed its refusal

auto=$(gh pr view "$pr" --json autoMergeRequest --jq '.autoMergeRequest != null') ||
  fail "gh could not read whether auto-merge is enabled on PR #$pr: nothing was changed."
case "$auto" in
  true)
    gh pr merge "$pr" --disable-auto ||
      fail "gh could not disable the auto-merge of PR #$pr: auto-merge was not enabled again."
    ;;
  false) ;;
  *) fail "gh answered auto-merge=$auto for PR #$pr: nothing was changed." ;;
esac

head=$(read_field headRefOid)
behind=$(gh api "repos/$repo/compare/$base...$head" --jq .behind_by) ||
  fail "gh could not compare PR #$pr with $base: auto-merge was not enabled."
case "$behind" in
  '' | *[!0-9]*) fail "gh answered behind_by=$behind for PR #$pr: auto-merge was not enabled." ;;
esac
if [ "$behind" != 0 ]; then
  echo "PR #$pr is $behind commit(s) behind $base: updating its branch …"
  gh pr update-branch "$pr" ||
    fail "gh could not update the branch of PR #$pr: auto-merge was not enabled."
  old="$head"
  for _ in $(seq 1 30); do
    head=$(read_field headRefOid)
    [ "$head" != "$old" ] && break
    sleep 10
  done
  if [ "$head" = "$old" ]; then
    fail "GitHub has not reported the updated head of PR #$pr yet: run pr:merge again."
  fi
fi

now=$(read_field headRefOid)
if [ "$now" != "$head" ]; then
  fail "The head of PR #$pr changed while pr:merge ran ($head, now $now): run pr:merge again."
fi

since=$(date -u +%Y-%m-%dT%H:%M:%SZ)
gh pr merge "$pr" --auto --merge --match-head-commit "$head" ||
  fail "gh could not enable auto-merge on PR #$pr."
echo "PR #$pr set to merge at $head; looking for its CI run …"

for _ in $(seq 1 30); do
  id=$(gh run list --workflow ci.yml --event pull_request --commit "$head" \
    --json databaseId,createdAt \
    --jq "[.[] | select(.createdAt >= \"$since\")][0].databaseId // empty") || id=''
  if [ -n "$id" ]; then
    gh run view "$id" --json url --jq .url
    exit 0
  fi
  merged=$(field state) || merged=''
  if [ "$merged" = MERGED ]; then
    echo "PR #$pr is already merged: merge-ready had passed on $head."
    exit 0
  fi
  sleep 10
done
fail "No CI run of $head appeared yet; see: gh run list --workflow ci.yml --commit $head"
