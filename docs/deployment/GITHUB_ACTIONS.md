# GitHub Actions

The repository has two workflows, both in `.github/workflows/`. Neither publishes to npm or to
the MCP Registry, and neither needs a secret beyond the built-in `GITHUB_TOKEN`.

## CI (`ci.yml`)

**Goal:** every push gets a quick light run that tests the change; every change is tested in a
full run right before it is merged — once per tree
in the normal flow — and the release tests nothing again. A rerun, or a base that moved before
the merge (then CI is dispatched with `full=true` on the merge commit), tests again.

**Trigger:** every pull request (`opened`, `synchronize`, `reopened`, `ready_for_review`;
marking a PR draft starts no run); manual dispatch with boolean `full` (default: `true`). A push to `main`
or `develop` runs no CI: the pull request's run already tested the PR merged into its base,
the tree the merge lands.

**The full matrix runs only when asked — pushes never run it; `npm run pr:matrix -- <n>`
does.** A run is **full** on `ready_for_review` and on a dispatch with `full=true`; every other
pull request event — `opened` (draft or not), `synchronize`, `reopened` —
and a dispatch with `full=false` is **light**. `npm run pr:matrix -- <PR number>`
(`scripts/ci/pr-matrix.sh`) is the explicit action, in one fixed order: it refuses unless the PR
is open, marks a non-draft PR draft (`gh pr ready --undo`), marks it ready (`gh pr ready`, the
`ready_for_review` event), and prints the full run's URL once it appears (up to 30 checks, 10 s
apart — a bounded wait of this CLI helper). Once the full run is found it deletes the cancelled
`ci.yml` runs of the PR's branch (up to 1000; never the full run) — the runs its own draft/ready
toggle and earlier pushes cancelled — so the PR lists only the runs that count; a delete that fails
is reported and the others go on. It never pushes. A push after the full run leaves the
new head without `merge-ready`: the merge waits for the next `pr:matrix`.

**Cells:** four — `ubuntu-latest` on Node 22 and 24, `macos-latest` and `windows-latest` on
Node 22 (the lowest supported version). What differs between operating systems (paths, shells,
process handling) needs each OS; what differs between Node versions is checked on Linux. A
fifth or sixth cell (macOS or Windows on Node 24) would repeat both.
- **Light run (every push):** the Ubuntu / Node 22 cell alone, and only what tests the change:
  install, lint (root and each package), build, the type-checks (root and each package's
  `test:check`) and `npm test`. No audit, no `npm pack`, no install test, no `test:install`, no
  Docker image, no `meaning-vectors`. The other three cells succeed with a no-op;
  `release-checks` and `meaning-vectors` are skipped.
- **Full run:** the four cells, each with `npm run test:install` as well; the release work once,
  in `release-checks`; `meaning-vectors`; `merge-ready`. On the PR's current head (the merge ref
  GitHub builds), or on the dispatched ref.

**Check names carry the mode.** A light run names its checks `light · build-and-test (os, node)`,
`light · release-checks`, `light · meaning-vectors` (both skipped) and `light · not mergeable`
(which succeeds with a notice that the full run has not run); none of them satisfies the
ruleset. A full run names them `build-and-test (ubuntu-latest, 22)`,
`build-and-test (ubuntu-latest, 24)`, `build-and-test (macos-latest, 22)`,
`build-and-test (windows-latest, 22)`, `release-checks`, `meaning-vectors` and `merge-ready`. A light run never reports a
full run's check name, so the order of a push and of the explicit action does not matter: a light
run cannot shadow the full run's checks on the same commit. **The ruleset requires `merge-ready`
only.**

**Concurrency:** one group per pull request (`ci-<workflow>-pr-<number>`; a dispatch has its
own): the newest run cancels every older one, so two runs of one PR never test side by side.
`pr:matrix` (a full run) cancels a light run, whose work it repeats; a push (a new head) cancels
a full run of the old head, which could no longer gate the merge. Runs are not ordered by
GitHub: if a stale run reports last and wins, run `pr:matrix` again or re-run the latest run.

**`merge-ready`** exists only in a full run (`needs: [build-and-test, release-checks,
meaning-vectors]`, `if: always()`, so it is never skipped — a skipped required check counts as
passing). It succeeds only when every needed job succeeded, so a pull request merges only after
the full run passed on its head. When it succeeds it records the tree the cells
tested — that of `github.sha`, the commit they checked out (for a pull request GitHub's merge
commit, not the PR head) — as an artifact named `tested-tree-<tree sha>`, kept 90 days. Keep the
pull request up to date with its base before merging: the release finds the run by that tree
(below).

**Every job is capped by `timeout-minutes`** (45 for a test job, 10 for the release job), so a
hung test ends the run instead of GitHub's 6-hour default.

**Steps, on every active cell** (a light run: steps 1–5 and 7):
1. `npm ci --ignore-scripts` — no dependency's install script runs (see "Install scripts" below)
2. Biome lint: `npm run lint:check -- --diagnostic-level=error`, then each package's `lint:check`
   (`server`, `http`, `sse`, `compact`, `compact-readonly-entries`, `compact-modify`, `background-runs-memory`,
   `script-runs`, `responsible-rules`, `server-runtime`, `compact-http`, `compact-sse` and the six `-ro` packages)
3. `npm run build`
4. Test type-check: `npm run test:check`
5. `npm test` — every package's suites, once: the test build, then the node:test runner
   (`tools/run-tests.mjs`), whose walk finds every `….test.ts` under a `__tests__` directory of the root
   `src` and every package's `src` — `script-runs/src` among them, so the script runner's launch
   tests run on Linux, macOS and Windows in a full run
6. `npm run test:install` — full run only: bin smoke tests on all four cells; the install-layout
   matrix on Ubuntu / Node 22 only
7. The server-runtime, server, http, sse, background-runs-memory, script-runs and responsible-rules test type-check:
   `npm --prefix <dir> run test:check` (since 19.2.0 the transports' launch code and its suites live in `server-runtime`;
   `server`, `http` and `sse` keep the test of their own entry points)

Every step gates the run; none is `continue-on-error`.

**Once per full run, in `release-checks`** (Ubuntu / Node 22: install, build, then):
- `npm audit --audit-level=moderate` — every known advisory of moderate severity or above in the
  whole tree, dev dependencies included, fails the run
- `npm pack` of all nineteen packages (`lib`, `background-runs-memory`, `script-runs`, `responsible-rules`, `compact-readonly-entries`,
  `compact-modify`, `server-runtime`, `http`, `sse`, `core`, `compact`, `compact-http`, `compact-sse`, `core-ro`,
  `http-ro`, `sse-ro`, `compact-ro`, `compact-http-ro`, `compact-sse-ro`)
- an install of the nineteen tarballs into an empty directory (`--ignore-scripts`: it is outside the
  checkout and its `.npmrc`), a check that no package resolved a
  sibling — a dependency or a peer — other than the one built in that run (a nested copy is one the
  registry supplied), and
  `--version` and `--help` of each of the twelve bins
- the script runner from a clean install (`node scripts/ci/script-runs-install.mjs`, Node 22.13 or
  later): lib, script-runs and `core` packed and installed outside the checkout, then a script run
  under the permission flags, ending `done`
- the twelve Docker images, built from those tarballs and checked
  (`node scripts/ci/check-images.mjs --tarballs <dir>`): `docker/Dockerfile` with `VARIANT=<variant>`
  and `PACKAGE_SOURCE=tarballs`, so each image is this run's code: every package of the release in the
  image (`server-runtime` always among them) was installed from its tarball, none from the registry. Each
  binary answers `--version`
  with its package's version and a `tools/list`; a Streamable HTTP or SSE image also answers
  `/mcp/health` with `200`, passes its own `HEALTHCHECK`, and a `tools/call` with `x-sap-*` basic
  credentials reaches an ADT stand-in (`scripts/ci/adt-stand-in.mjs`, a container on the check's own
  Docker network) with exactly that credential. A `-ro` image lists no write tool, and its write
  sibling does. The images and containers are removed at the end.

**Glama images are not in CI.** `docker/Dockerfile.inspect.onprem` and
`docker/Dockerfile.inspect.cloud` install `core` from npm at their pinned version, so they can be
built only after the release is published; Glama builds them from the repository. No workflow
checks the published images.

## Release (`release.yml`)

**Trigger:** a pushed tag matching `v*.*.*`.

**Permissions:** `contents: write` (to create the release); the `full-ci` gate uses only
`actions: read` and `contents: read` (to inspect CI runs, artifacts and commit trees), the
`audit` job `contents: read`.

**Jobs:** the release runs no tests — the change was tested on the full matrix before it was
merged.
1. `full-ci` — `scripts/ci/release-gate.ts` (run by Node 24 as it is; unit-tested in
   `src/__tests__/unit/ci/releaseGate.test.ts` against a mocked GitHub) finds that run: it reads
   the tagged commit's tree and looks up the artifact `tested-tree-<tree>` directly (every page,
   expired ones skipped; no scan of runs). A hit counts only when its run is a `ci.yml` run (by
   workflow id) that concluded `success` and is the tagged commit's producer — a `pull_request`
   run of the PR merged into the tag (its head the merge's second parent; the PR, into the
   default branch, merged with the tag as its merge commit and that head as its head), or a
   `workflow_dispatch` run on the tagged commit — and
   when, in the attempt read (re-read afterwards: unchanged and still `success`), the four cells
   `build-and-test (ubuntu-latest, 22)`, `(ubuntu-latest, 24)`, `(macos-latest, 22)` and
   `(windows-latest, 22)` succeeded with their `Run tests` step successful and `merge-ready`
   succeeded (which itself requires `release-checks` and `meaning-vectors`). The trust model is in [RELEASE.md](./RELEASE.md). None found: it
   fails, naming `gh workflow run ci.yml --ref v<version> -f full=true`; an unanswered API call
   fails with its own message (rerun Release).
2. `audit` — `npm audit --package-lock-only --audit-level=moderate` (the lockfile, no install):
   not a retest — an advisory published after the pull request's run stops the release.
3. `release` — after `full-ci` and `audit` pass: creates a GitHub Release for the tag with
   `softprops/action-gh-release` and generated release notes. No package or other file is
   attached.

npm publishing is a manual step — see [RELEASE.md](./RELEASE.md).

## Install scripts

No workflow runs a dependency's install script, and nothing calls `npx`. `package.json`
`allowScripts` names every dependency that has one and denies it, and `.npmrc` sets
`strict-allow-scripts=true`, so a new dependency with an unreviewed install script fails the install
instead of running it.
npm reads those settings in full from 11.19.0; the Node 22 runner's npm 10 reads none of them, so
the workflows install with `--ignore-scripts`. `src/__tests__/unit/ci/workflowInventory.test.ts`
holds the workflows, the package scripts and the git hook to this.

## Troubleshooting

- **Release workflow did not trigger**: the tag must start with `v` and match `v*.*.*`, and it
  must be pushed (`git push origin v<version>`).
- **Release failed**: if `audit` failed, an advisory appeared since the PR's run: fix it in a new
  pull request. If `full-ci` found no full run of the tagged tree (main moved before the merge,
  the PR was merged out of date, or the artifact is older than its 90 days), run
  `gh workflow run ci.yml --ref v<version> -f full=true`, wait for the full run to pass, then
  rerun Release.

## Status badges

```markdown
[![Release](https://github.com/fr0ster/mcp-abap-adt/actions/workflows/release.yml/badge.svg)](https://github.com/fr0ster/mcp-abap-adt/actions/workflows/release.yml)
[![CI](https://github.com/fr0ster/mcp-abap-adt/actions/workflows/ci.yml/badge.svg)](https://github.com/fr0ster/mcp-abap-adt/actions/workflows/ci.yml)
```
