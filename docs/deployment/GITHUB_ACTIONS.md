# GitHub Actions

The repository has two workflows, both in `.github/workflows/`. Neither publishes to npm or to
the MCP Registry, and neither needs a secret beyond the built-in `GITHUB_TOKEN`. The workflows
come only from main: a branch never changes them, except a `ci/*` branch made with the owner's
approval (below).

## CI (`ci.yml`)

**Goal:** main is the release line and changes only through checked merges. CI runs when a pull
request is put to merge — the merge command itself — and at no other time: never on a push,
never on `main`. GitHub merges once `merge-ready` is green. The release is provenance verification plus a fresh dependency advisory audit; no code retested.

**Who merges:** a PR is merged only on the repository owner's explicit instruction for that PR:
`npm run pr:merge -- <n>`. Other contributors open pull requests and push branches only.

**The merge command:** `npm run pr:merge -- <PR number>` (`scripts/ci/pr-merge.sh`), in one fixed
order: it refuses, changing nothing, unless the PR is open, not a draft, from this repository,
into the default branch and mergeable; it disables an auto-merge already enabled, so nothing merges
while the branch moves; when the branch is behind its base it brings it up to date
(`gh pr update-branch`, which the ruleset's up-to-date rule requires) and waits until GitHub
reports the new head; it refuses if the head changed again since; then it enables auto-merge with a
merge commit for exactly that head (`gh pr merge --auto --merge --match-head-commit <head>`) — the
`auto_merge_enabled` event, which starts CI on it — and prints the run's URL once it appears (bounded waits of this CLI helper: up to 30 asks, 10 s
apart). It never pushes from the machine it runs on. `src/__tests__/unit/ci/platform/prMerge.test.ts` runs it
against a scripted `gh`. **A push to the PR after `pr:merge` leaves
the new head without `merge-ready`, so GitHub does not merge it: run `pr:merge` again.**

**Trigger:** `pull_request` with `types: [auto_merge_enabled]` only. Opening, pushing to,
reopening or marking a PR ready starts nothing; a push to `main` runs nothing. There is no
`workflow_dispatch`: the release retests no code, and a dispatch's checks never count for a pull
request, so a dispatch would be a run nothing reads. Under `pull_request`, `github.sha` is
GitHub's merge commit of the PR into its base (main + PR), the tree the merge will carry; every
job checks it out.

**The workflows come only from main.** A branch never changes `.github/workflows/**`; the
workflows a branch runs are main's. The one exception is a branch named `ci/*` that exists only to
change CI, made with the owner's approval. Two checks hold this, with one decision
(`scripts/ci/workflow-guard.ts`):
- the git **pre-push hook** (`.husky/pre-push`, installed by `npm run prepare`) fetches
  `origin/main` and refuses a push to a branch — named by the destination ref, so the `ci/*`
  exception is the branch pushed to — whose `.github/workflows/` differs from main's, naming the
  files: restore them from main, or update the branch if main changed them;
- at merge, ci.yml's **first job, `workflows-from-main`**, compares the merge commit with its
  base and fails the run — every other job needs it, so `merge-ready` cannot be green — when the PR
  changes a workflow and its head branch is not `ci/*`. For any other PR this job is main's own
  (the PR did not change the file), so the PR cannot remove it; and the guard it runs is the
  base's copy of `scripts/ci/workflow-guard.ts` (`git show HEAD^1:…`), so the PR cannot change the
  logic that judges it either. Only when the base has no such file yet — the PR that adds it —
  does the PR's own copy run, and the log says so.

What remains possible, and is visible in the PR's diff to review: a push with `--no-verify`
(the hook skipped; the merge-time job still fails it), a branch named `ci/*` without the owner's
approval, and — because `pull_request` runs the PR's copy of `ci.yml` — a PR that changes the
workflow itself, or adds one with a push trigger and checks or statuses write that posts a check
named `merge-ready`. Only a separate GitHub App publishing the check would close the last one.

**Only this repository's pull requests into the default branch run.** Every job but
`merge-ready` is guarded by `github.event.pull_request.head.repo.full_name == github.repository &&
github.event.pull_request.base.ref == github.event.repository.default_branch`: a fork's code never
runs, and a PR into another base is not checked. `merge-ready` runs always — a skipped required
check would count as passing — and its first step fails such a pull request in plain words.

**No secret.** The workflow reads none and must never read one. The top-level `permissions` is
`{}`, each job asks for `contents: read` only, and no checkout persists the token
(`persist-credentials: false`).

**Cells:** four — `ubuntu-latest` on Node 22 and 24, `macos-latest` and `windows-latest` on
Node 22 (the lowest supported version). What differs between operating systems (paths, shells,
process handling) needs each OS; what differs between Node versions is checked on Linux. A
fifth or sixth cell (macOS or Windows on Node 24) would repeat both. The whole unit suite runs
once, on `ubuntu-latest` / Node 22 (`npm test`); the other three cells run its platform part
(`npm run test:platform`), so nothing else runs twice — on Windows the whole suite took about
2.8 times as long as on Ubuntu (61 minutes of file time against 22) and hit the job timeout, and
most of it is platform-independent logic and source scans. Each cell's matrix entry names its
script (`test-script`).
- **What runs follows what the pull request changes** (`scripts/ci/change-kind.ts`, the base's
  copy, as the workflow guard is, in the job `change-kind` after `workflows-from-main`, so the run's
  graph shows it): a pull request that changes only the CI —
  `.github/workflows/`, `scripts/ci/`, `src/__tests__/unit/ci/`, this document and
  `docs/deployment/RELEASE.md` — is `ci`, and its run is `workflows-from-main`, `change-kind`, `static-checks`,
  `ci-tests` (the CI's own tests, Ubuntu / Node 22), `release-checks` (which runs the CI's release
  scripts: the pack, the install, the images) and `merge-ready`, with no development test:
  it leaves every tested object as main has it, and the run itself checks that the changed
  workflow runs. A change to `ci.yml` itself is `ci` only when every changed line — a comment or a
  blank one too, since inside a `run: |` script it is part of what runs — lies inside a job such a
  run runs (`workflows-from-main`, `change-kind`, `static-checks`, `ci-tests`, `release-checks`,
  `merge-ready`): a
  line at the top level (the trigger, the permissions, a workflow `env:` before or after the jobs),
  in a cell or in a new job would go unexercised, so it makes the run
  `full`. The line reading needs `ci.yml` written in block form: a job header in flow style
  (`  <id>: {…}`) or a YAML anchor or alias (`&name`, `*name`, `<<:`) in either version makes any
  change to it `full` (`lineReadable`). Anything else — code, any other test or helper, any other document — is `full`.
  A `ci` merge carries no cell's `Run tests`, so the release gate refuses a tag on it: tag the
  merge of a `full` pull request.
- **The full run:** the four cells, each with install, build, `Run tests` (`npm test` on Ubuntu /
  Node 22, `npm run test:platform` on the other three) and `npm run test:install`;
  lint (root and each package) and the type-checks (root and each package's `test:check`) once,
  in `static-checks`, since they answer the same on every OS and Node; the release work once, in
  `release-checks`; `merge-ready`. On the PR's merge
  commit (`github.sha`), after `workflows-from-main`.

**Check names:** `workflows-from-main`, `change-kind`, `build-and-test (ubuntu-latest, 22)`, `build-and-test (ubuntu-latest, 24)`,
`build-and-test (macos-latest, 22)`, `build-and-test (windows-latest, 22)`, `static-checks`,
`ci-tests`, `release-checks` and `merge-ready`. **The ruleset requires `merge-ready` only.**

**No concurrency block, so no run is ever cancelled:** runs start only by `pr:merge`, so a group
would buy nothing, and a group's queued run replacing a pending one shows as cancelled — a run to
delete by hand.

**`merge-ready`** (`needs: [workflows-from-main, change-kind, build-and-test, static-checks, ci-tests,
release-checks]`, `if: always()`, so it is never skipped — a skipped required check
counts as passing). In a `full` run it succeeds only when every needed job but `ci-tests` succeeded
(`ci-tests` skipped); in a `ci` run only when `workflows-from-main`, `change-kind`, `static-checks`, `ci-tests` and
`release-checks` succeeded and the development jobs were skipped; with no kind, never. So a pull request merges only after
the run passed on its head. When it succeeds it records the tree the cells
tested — that of `github.sha`, the commit they checked out (for a pull request GitHub's merge
commit, not the PR head) — as an artifact named `tested-tree-<tree sha>`, kept for 90 days from the run (the `retention-days` it asks for; a
repository or organization setting may shorten it): the release gate's binding of the run to the tree the merge carries (below).

**Every job is capped by `timeout-minutes`** (45 for a test job, 30 for `static-checks`, 10 for the release job), so a
hung test ends the run instead of GitHub's 6-hour default.

**Steps, on every cell:**
1. `npm ci --ignore-scripts` — no dependency's install script runs (see "Install scripts" below)
2. `npm run build`
3. `Run tests` — the cell's `test-script`:
   - Ubuntu / Node 22: `npm test`, every package's suites, once: the test build, then the
     node:test runner (`tools/run-tests.mjs`), whose walk finds every `….test.ts` under a
     `__tests__` directory of the root `src` and every package's `src`;
   - Ubuntu / Node 24, macOS and Windows on Node 22: `npm run test:platform`, the same build and
     runner over the platform part, selected by directory (`--root`), so a new test there is
     picked up: `src/__tests__/unit/platform` and `src/__tests__/unit/ci/platform`,
     `script-runs/src/__tests__/platform`, `script-library/src/__tests__/platform`,
     `server-runtime/src/__tests__/platform` and `server-runtime/src/stdio/__tests__` — processes started, signalled and ended, sockets
     listened on and closed, the runtime directory and its files, files and paths read the
     platform's way, module loading, the portable build, the test runner's interrupt and file
     bound, the script runner's launch, the stdio transport. Each root holds platform tests only,
     so nothing platform-independent runs twice; a file with both kinds of case is split, its
     pure cases in an ordinary directory. A unit test that starts a process lies under one of them
     (`platformPlacement.test.ts` holds it there; TESTING_GUIDE.md, "The platform part"); the CI's
     own (`pr:merge`'s) are in `src/__tests__/unit/ci/platform`, so `ci-tests` runs them too.
     The script runner's launch, runner and host tests (`script-runs/src/__tests__/platform`)
     run on Linux, macOS and Windows
4. `npm run test:install` — bin smoke tests on all four cells; the install-layout
   matrix on Ubuntu / Node 22 only

**Once per run, in `static-checks`** (Ubuntu / Node 22; lint and the type-checks answer the same on
every OS and Node — since 26.5.5 they no longer run in each cell, where the root type-check, about
2.6 GB, had hit the macOS runner's memory ceiling):
1. `npm ci --ignore-scripts`
2. Biome lint: `npm run lint:check -- --diagnostic-level=error`, then each package's `lint:check`
   (`server`, `http`, `sse`, `compact`, `compact-readonly-entries`, `compact-modify`, `background-runs-memory`,
   `script-runs`, `responsible-rules`, `server-runtime`, `compact-http`, `compact-sse` and the six `-ro` packages)
3. `npm run build`
4. Test type-check: `npm run test:check`
5. The server-runtime, server, http, sse, background-runs-memory, script-runs and responsible-rules test type-check:
   `npm --prefix <dir> run test:check` (since 19.2.0 the transports' launch code and its suites live in `server-runtime`;
   `server`, `http` and `sse` keep the test of their own entry points)
6. The source checks: `npm run check:sources` (`src/__tests__/static/`; the testing guide, "The
   source checks") — the scans that read the code's text where no Biome rule or compiler check
   can, once, not in the cells; the rules that moved to Biome run in step 2, the export surfaces
   in steps 4 and 5

Every step gates the run; none is `continue-on-error`.

**Once per run, in `release-checks`** (Ubuntu / Node 22: install, build, then):
- `npm audit --audit-level=moderate` — every known advisory of moderate severity or above in the
  whole tree, dev dependencies included, fails the run
- `npm pack` of all twenty-five packages (`lib`, `background-runs-memory`, `script-runs`, `guides`, `script-library`, `responsible-rules`, `compact-readonly-entries`,
  `compact-modify`, `server-runtime`, `http`, `sse`, `core`, `compact`, `compact-http`, `compact-sse`, `core-ro`,
  `http-ro`, `tiny`, `tiny-ro`, `tiny-http`, `tiny-http-ro`, `sse-ro`, `compact-ro`, `compact-http-ro`,
  `compact-sse-ro`; the list is `tools/release-dirs.json`), for the images below.
  That the release packs and installs and runs is checked once, by the install tests of the Ubuntu /
  Node 22 cell (`npm run test:install`), not here: `installMatrix.test.ts` packs all twenty-five and
  installs them in every layout (`--ignore-scripts`), a local install's lockfile resolving every
  package of the release to its tarball — a sibling the registry supplied fails it — and each
  binary answering its version; `binSmoke.test.ts` installs the twenty-five tarballs together and runs
  `--version` and `--help` of each of the sixteen bins
- the script runner from a clean install (`node scripts/ci/script-runs-install.mjs`, Node 22.13 or
  later): lib, script-runs and `core` packed and installed outside the checkout, then a script run
  under the permission flags, ending `done`
- the sixteen Docker images, built from those tarballs and checked
  (`node scripts/ci/check-images.mjs --tarballs <dir>`): `docker/Dockerfile` with `VARIANT=<variant>`
  and `PACKAGE_SOURCE=tarballs`, so each image is this run's code: every package of the release in the
  image (`server-runtime` always among them) was installed from its tarball, none from the registry. Each
  binary answers `--version`
  with its package's version and a `tools/list`; a Streamable HTTP or SSE image also answers
  `/mcp/health` with `200`, passes its own `HEALTHCHECK`, and a `tools/call` with `x-sap-*` basic
  credentials reaches an ADT stand-in (`scripts/ci/adt-stand-in.mjs`, a container on the check's own
  Docker network) with exactly that credential. A `-ro` image lists no write tool, and its write
  sibling does. A tiny image lists exactly its model's tools (the script runs and the resources, on
  Streamable HTTP also `SessionOpen` and `SessionClose`); on Streamable HTTP its call is `SessionOpen`,
  then `RunScripts` with the returned `state_handle` — its one script searching through the stand-in,
  finished with the script's result — then `SessionClose`, answering `closed: true`. The images and
  containers are removed at the end.

**Glama images are not in CI.** `docker/Dockerfile.inspect.onprem` and
`docker/Dockerfile.inspect.cloud` install `core` from npm at their pinned version, so they can be
built only after the release is published; Glama builds them from the repository. No workflow
checks the published images.

## Release (`release.yml`)

**Trigger:** a pushed tag matching `v*.*.*`.

**Permissions:** `contents: write` (to create the release); the `provenance` gate uses only
`actions: read`, `contents: read` and `pull-requests: read` (to inspect the PR, its CI runs,
their artifacts and the commit), the `audit` job `contents: read`.

**Jobs:** provenance verification plus a fresh dependency advisory audit; no code retested — main changes only through checked merges.
1. `provenance` — `scripts/ci/release-gate.ts` (run by Node 24 as it is, on a full clone for the
   first-parent history; unit-tested in `src/__tests__/unit/ci/releaseGate.test.ts` against a
   mocked GitHub) accepts the tag only when:
   - the tagged commit is on `main`'s first-parent history;
   - it is a two-parent merge, the merge commit of a merged pull request from this repository
     into `main` (`merge_commit_sha` the tag), whose head is the tag's second parent;
   - that head has a successful `ci.yml` `pull_request` run (by workflow id) in whose latest
     attempt (re-read afterwards: unchanged and still `success`) the four cells
     `build-and-test (ubuntu-latest, 22)`, `(ubuntu-latest, 24)`, `(macos-latest, 22)` and
     `(windows-latest, 22)` succeeded with their `Run tests` step successful (whichever script
     the cell runs) and `merge-ready`
     succeeded, and which carries the artifact `tested-tree-<tree of the tag>` — the run tested
     exactly the tree the tag holds.

   A squash or rebase merge, a tag on a branch, a fork's PR, a PR into another base, or a run of
   another event, head or tree is refused, in plain words; an unanswered API call fails with its
   own message (rerun Release). The artifact lives 90 days from the CI run, not from the merge
   (and a repository or organization setting may shorten it): tag while it exists.
2. `audit` — the one release-time check besides `provenance`: a fresh dependency advisory audit,
   `npm audit --package-lock-only --audit-level=moderate` (the lockfile, no install). It tests no
   code; an advisory published since the pull request's run stops the release.
3. `release` — after `provenance` and `audit` pass: creates a GitHub Release for the tag with
   `softprops/action-gh-release` and generated release notes. No package or other file is
   attached.

npm publishing is a manual step — see [RELEASE.md](./RELEASE.md). `npm run release:publish`
refuses before any publish unless the working tree is clean, `HEAD` is `origin/main` after a
fetch and carries the tag `v<version>`, and that tag's Release workflow run concluded `success`
(`scripts/ci/publish-gate.ts`). It guards against an accidental publication, not a deliberate
`npm publish` by hand.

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
- **No CI run after `pr:merge`**: a pull request from a fork runs nothing (its `merge-ready`
  fails); a PR from a branch not `ci/*` that changes `.github/workflows/` fails
  `workflows-from-main`.
- **Release failed**: if `audit` failed, an advisory appeared since the PR's run: fix it in a new
  pull request. If `provenance` refused, the tag is not the merge commit GitHub made for a PR
  that passed `merge-ready` on the same tree (a squash or rebase merge, a tag on another commit,
  or an artifact that no longer exists — 90 days from the CI run, or less by a setting): tag the merge commit of a PR merged through
  `npm run pr:merge`.

## Status badges

```markdown
[![Release](https://github.com/fr0ster/mcp-abap-adt/actions/workflows/release.yml/badge.svg)](https://github.com/fr0ster/mcp-abap-adt/actions/workflows/release.yml)
[![CI](https://github.com/fr0ster/mcp-abap-adt/actions/workflows/ci.yml/badge.svg)](https://github.com/fr0ster/mcp-abap-adt/actions/workflows/ci.yml)
```
