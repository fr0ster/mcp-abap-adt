#!/usr/bin/env bash
# Publish the packages of this repository (tools/release-dirs.json) to npm,
# in dependency order.
#
# Usage: npm run release:publish            (add --dry-run to rehearse)
#
# A real publish runs only from main's tagged commit whose Release workflow
# succeeded — whoever runs it; see the gate below.
#
# Same shape as llm-agent's scripts/publish-all.sh, deliberately: one command,
# already-published versions skipped, abort on the first failure.
#
# The packages are NOT npm workspaces here, and that is on purpose —
# declaring the workspace pulls @mcp-abap-adt/lib into the root install, and a
# version not yet on the registry makes a plain `npm install` fail with a 404.
# So each is published by path instead; `npm publish <folder>` runs that
# package's own prepublishOnly.
#
# On the first publish a browser window may open for 2FA. Tick "trust this
# device for 5 minutes" and the rest go through without a prompt.
set -uo pipefail

cd "$(dirname "$0")/.."

DRY=""
for arg in "$@"; do
  [ "$arg" = "--dry-run" ] && DRY="--dry-run"
done

# Refuse before anything is published unless this is a verified release:
# a clean working tree, HEAD == origin/main after a fetch, HEAD tagged
# v<version of package.json>, and the Release workflow run of that tag
# concluded success (scripts/ci/publish-gate.ts; the reasons are printed).
# --dry-run checks the clean tree only and says what it skipped. This guards
# against an accidental publication, not a deliberate `npm publish` by hand.
# --disable-warning: node reads the .ts as an ES module after trying CommonJS
# (the root package.json states no type: dist ships as CommonJS, so it cannot
# be "module"); the note it prints about that is silenced, nothing else.
if ! node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON -e "import('./scripts/ci/publish-gate.ts').then((gate) => gate.main(process.argv.slice(1)))" -- $DRY; then
  echo "Publish refused: not a verified release (see above)." >&2
  exit 1
fi

# The packages, in publish order, from tools/release-dirs.json — the one list
# CI and the install tests read too (scripts/ci/release-dirs.mjs prints it,
# `.` and `./<dir>` per line).
#
# Order matters and is not cosmetic: dependency order. The library goes
# first: background-runs-memory, script-runs, guides, script-library, responsible-rules,
# compact-readonly-entries and compact-modify take lib as a peer (the binary
# package owns it). server-runtime takes lib, background-runs-memory,
# script-runs and responsible-rules as peers and holds the stdio, Streamable
# HTTP and SSE launch code; every binary package depends on it (and on lib,
# background-runs-memory, script-runs and responsible-rules), so it goes
# before the binaries. The compact binaries depend on
# compact-readonly-entries, the three writing ones (compact, compact-http,
# compact-sse) on compact-modify too. No binary package depends on another,
# so their order among themselves does not matter.
#
# Read under `set -e`: a failed read (an unreadable or malformed list) ends
# the script here, before anything is published.
set -e
LISTED="$(node scripts/ci/release-dirs.mjs)"
set +e
PACKAGES=()
while IFS= read -r dir; do
  [ -n "$dir" ] && PACKAGES+=("$dir")
done <<< "$LISTED"
if [ "${#PACKAGES[@]}" -eq 0 ]; then
  echo "Publish refused: tools/release-dirs.json names no package." >&2
  exit 1
fi

PUBLISHED=0
SKIPPED=0

for dir in "${PACKAGES[@]}"; do
  echo
  name="$(node -p "require('$dir/package.json').name")"
  version="$(node -p "require('$dir/package.json').version")"
  echo ">>> $name@$version"

  if npm view "$name@$version" version >/dev/null 2>&1; then
    echo "    already on npm — skipping"
    SKIPPED=$((SKIPPED + 1))
    continue
  fi

  # Abort on ANY failure. Continuing would publish the server on top of a
  # library that is not there, which is an uninstallable release set.
  npm publish "$dir" --access public $DRY
  status=$?
  if [ "$status" -ne 0 ]; then
    echo >&2
    echo "ERROR: 'npm publish' failed for $name@$version (exit $status)." >&2
    echo "Aborting: the remaining packages will NOT be published." >&2
    echo "A 404/401/403 here usually means the npm login / 2FA session dropped —" >&2
    echo "re-authenticate ('npm whoami' to check, 'npm login' to renew) and re-run." >&2
    echo "Already-published packages are detected and skipped on the next run." >&2
    echo >&2
    echo "Published before failure: $PUBLISHED  Skipped: $SKIPPED" >&2
    exit "$status"
  fi
  PUBLISHED=$((PUBLISHED + 1))
done

echo
echo "Published: $PUBLISHED  Skipped: $SKIPPED"
