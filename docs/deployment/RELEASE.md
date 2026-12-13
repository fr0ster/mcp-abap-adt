# Release Process

How a release of this repository is made. Two things happen, and only one of them is automated:

- **npm publishing is manual**, from a maintainer's machine: `npm run release:publish`
  (`scripts/publish-all.sh`). No workflow publishes to npm.
- **The GitHub Release is automated**: pushing a `v*.*.*` tag runs `.github/workflows/release.yml`,
  which is provenance verification plus a fresh dependency advisory audit; no code retested
  (`provenance` finds the merged PR's CI run on the tagged tree), then creates a GitHub Release
  with generated notes. It attaches no files.

## The twenty-five packages

In publish order, which is dependency order: the order of `tools/release-dirs.json`, the one list
`scripts/publish-all.sh`, `scripts/verify-registry.mjs` and the install tests read. "Peers" are
`peerDependencies` (each also in `devDependencies`, for its own build and tests):

| Directory | Package | Depends on (siblings) | Peers |
|---|---|---|---|
| `.` | `@mcp-abap-adt/lib` | — | — |
| `background-runs-memory/` | `@mcp-abap-adt/background-runs-memory` | — | `lib` |
| `script-runs/` | `@mcp-abap-adt/script-runs` (`engines` `>=22.0.0`; scripts run on 22.13 or later) | — (`quickjs-wasi`, exactly `3.7.1`) | `lib` |
| `guides/` | `@mcp-abap-adt/guides` | — | `lib` |
| `script-library/` | `@mcp-abap-adt/script-library` | — | `lib` |
| `responsible-rules/` | `@mcp-abap-adt/responsible-rules` | — | `lib` |
| `compact-readonly-entries/` | `@mcp-abap-adt/compact-readonly-entries` | — | `lib` |
| `compact-modify/` | `@mcp-abap-adt/compact-modify` | — | `lib` |
| `server-runtime/` | `@mcp-abap-adt/server-runtime` (no bin) | `guides`, `script-library` (and the auth chain, `connection`, `logger`, `@modelcontextprotocol/sdk`, `express`, `dotenv`) | `lib`, `background-runs-memory`, `script-runs`, `responsible-rules` |
| `server/` | `@mcp-abap-adt/core` (bin `mcp-abap-adt`) | `server-runtime`, `lib`, `background-runs-memory`, `script-runs`, `responsible-rules` | — |
| `http/` | `@mcp-abap-adt/http` (bin `mcp-abap-adt-http`) | `server-runtime`, `lib`, `background-runs-memory`, `script-runs`, `responsible-rules` | — |
| `sse/` | `@mcp-abap-adt/sse` (bin `mcp-abap-adt-sse`) | `server-runtime`, `lib`, `background-runs-memory`, `script-runs`, `responsible-rules` | — |
| `compact/` | `@mcp-abap-adt/compact` (bin `mcp-abap-adt-compact`) | `server-runtime`, `lib`, `background-runs-memory`, `script-runs`, `responsible-rules`, `compact-readonly-entries`, `compact-modify` | — |
| `compact-http/` | `@mcp-abap-adt/compact-http` (bin `mcp-abap-adt-compact-http`) | `server-runtime`, `lib`, `background-runs-memory`, `script-runs`, `responsible-rules`, `compact-readonly-entries`, `compact-modify` | — |
| `compact-sse/` | `@mcp-abap-adt/compact-sse` (bin `mcp-abap-adt-compact-sse`) | `server-runtime`, `lib`, `background-runs-memory`, `script-runs`, `responsible-rules`, `compact-readonly-entries`, `compact-modify` | — |
| `core-ro/` | `@mcp-abap-adt/core-ro` (bin `mcp-abap-adt-ro`) | `server-runtime`, `lib`, `background-runs-memory`, `script-runs`, `responsible-rules` | — |
| `http-ro/` | `@mcp-abap-adt/http-ro` (bin `mcp-abap-adt-http-ro`) | `server-runtime`, `lib`, `background-runs-memory`, `script-runs`, `responsible-rules` | — |
| `tiny/` | `@mcp-abap-adt/tiny` (bin `mcp-abap-adt-tiny`) | `server-runtime`, `lib`, `background-runs-memory`, `script-runs`, `responsible-rules` | — |
| `tiny-ro/` | `@mcp-abap-adt/tiny-ro` (bin `mcp-abap-adt-tiny-ro`) | `server-runtime`, `lib`, `background-runs-memory`, `script-runs`, `responsible-rules` | — |
| `tiny-http/` | `@mcp-abap-adt/tiny-http` (bin `mcp-abap-adt-tiny-http`) | `server-runtime`, `lib`, `background-runs-memory`, `script-runs`, `responsible-rules` | — |
| `tiny-http-ro/` | `@mcp-abap-adt/tiny-http-ro` (bin `mcp-abap-adt-tiny-http-ro`) | `server-runtime`, `lib`, `background-runs-memory`, `script-runs`, `responsible-rules` | — |
| `sse-ro/` | `@mcp-abap-adt/sse-ro` (bin `mcp-abap-adt-sse-ro`) | `server-runtime`, `lib`, `background-runs-memory`, `script-runs`, `responsible-rules` | — |
| `compact-ro/` | `@mcp-abap-adt/compact-ro` (bin `mcp-abap-adt-compact-ro`) | `server-runtime`, `lib`, `background-runs-memory`, `script-runs`, `responsible-rules`, `compact-readonly-entries` | — |
| `compact-http-ro/` | `@mcp-abap-adt/compact-http-ro` (bin `mcp-abap-adt-compact-http-ro`) | `server-runtime`, `lib`, `background-runs-memory`, `script-runs`, `responsible-rules`, `compact-readonly-entries` | — |
| `compact-sse-ro/` | `@mcp-abap-adt/compact-sse-ro` (bin `mcp-abap-adt-compact-sse-ro`) | `server-runtime`, `lib`, `background-runs-memory`, `script-runs`, `responsible-rules`, `compact-readonly-entries` | — |

**No binary package depends on another binary package**, and `lib` is in `dependencies` of the
sixteen binary packages only: every package below them takes it as a peer, so one install tree
holds the binary's one copy (see
[One `lib` per server process](../architecture/README.md#one-lib-per-server-process-1920)).
`src/__tests__/unit/packages/packageSet.test.ts` and `dependencyRule.test.ts` hold the rule. The
sixteen binary packages depend on no other one, so their order among themselves does not matter;
`server-runtime` and the packages below it must be on npm first.

They are **not** npm workspaces: each is published by path. `scripts/publish-all.sh` publishes
them in that order, skips any `name@version` already on npm, and aborts on the first failure
so that no package goes out on top of a dependency that is missing.
`src/__tests__/unit/packages/packageSet.test.ts` keeps every range a registry range (no `file:`,
`link:`, `workspace:`) and the lockfile free of links.

## Steps

The version bump goes into the pull request that carries the change — there are no release
branches.

1. **Bump every manifest** — the twenty-five listed — and in each, the ranges on sibling packages
   (`@mcp-abap-adt/lib`, `background-runs-memory`, `script-runs`, `guides`, `script-library`,
   `responsible-rules`, `server-runtime`, `compact-readonly-entries`, `compact-modify`), in `dependencies`, `peerDependencies` and
   `devDependencies` alike, so they accept the new versions. A manifest left at an old version is silently skipped by the
   publish script ("already on npm"). Then refresh the lockfile:
   ```bash
   npm install --package-lock-only
   ```
   Every range must be a semver range that resolves on the registry (no `file:`, `link:` or
   `workspace:`).
2. **Bump the registry and Glama metadata** — part of the release, in the same PR:
   - the sixteen registry entries — `server.json`, `server-compact.json`, `server-ro.json`,
     `server-compact-ro.json`, `server-http.json`, `server-compact-http.json`, `server-http-ro.json`,
     `server-compact-http-ro.json`, `server-sse.json`, `server-compact-sse.json`,
     `server-sse-ro.json`, `server-compact-sse-ro.json`, `server-tiny.json`, `server-tiny-ro.json`,
     `server-tiny-http.json`, `server-tiny-http-ro.json`: both version fields each, at the version of
     the package the entry names, and a description of at most 100 characters (see
     [MCP_REGISTRY.md](./MCP_REGISTRY.md));
   - `docker/Dockerfile.inspect.onprem` and `docker/Dockerfile.inspect.cloud`: `ARG CORE_VERSION=<version>` — the images Glama builds, pinned so a
     rebuild cannot put a newer package under an older release number;
   - `glama.json`: the description, when what the server does changed.

   `src/__tests__/unit/releaseMetadata.test.ts` fails until the versions agree with the manifests,
   and also when a server package has no entry, an entry names another package or transport, or
   `docker/Dockerfile` has no stage for a variant.
   Glama picks the release up by itself from npm and the repository; nothing is set there by hand.
3. **Update `CHANGELOG.md` and the documentation** the change touches; for a breaking release, a
   migration note (`docs/MIGRATION-<major>.0.md`). If tools changed, regenerate the tool lists with
   `npm run docs:tools`.
4. **Build and test**:
   ```bash
   npm ci --ignore-scripts   # as the workflows do: no dependency's install script runs
   npm run prepare           # only to install this checkout's git hook (husky): it runs
                             # `biome check --staged` on the staged files, then the build
   npm run build          # all twenty-five packages
   npm run test:check
   npm test               # every package's suites, once
   npm run test:install   # binSmoke (packs all twenty-five, installs them, runs the sixteen bins)
                          # and the install matrix (one lib per process in every layout)
   npm --prefix server-runtime run test:check
   npm --prefix server run test:check
   npm --prefix http run test:check
   npm --prefix sse run test:check
   npm --prefix background-runs-memory run test:check
   npm --prefix script-runs run test:check
   npm --prefix responsible-rules run test:check
   ```
   With Docker, the images as CI builds them — every package packed into one directory, then:
   ```bash
   node scripts/ci/check-images.mjs --tarballs <directory>
   ```
5. **Rehearse the publish**:
   ```bash
   npm run release:dry    # must end with "Published: 19  Skipped: 0"
   ```
   The rehearsal needs a clean working tree and says which release checks it skipped (`HEAD`
   on `origin/main`, the tag, the Release workflow); the real publish (step 7) refuses without
   them.
6. **Merge and tag.** A PR is merged only on the repository owner's explicit instruction for that
   PR: `npm run pr:merge -- <PR number>`. Other contributors open pull requests and push branches
   only. `pr:merge` refuses a PR that is not open, a draft, a fork's, into another base or not
   mergeable; disables an auto-merge already enabled; brings the branch up to date with `main`;
   and enables auto-merge with a merge commit for exactly the head it verified
   (`--match-head-commit`); that is the one event CI runs on (nothing runs on a push or on `main`), and GitHub
   merges once `merge-ready` is green on the head. A push to the PR after `pr:merge` leaves the
   new head without `merge-ready`, so GitHub does not merge it: run `pr:merge` again. The
   workflows come only from main: a branch never changes `.github/workflows/**` (a `ci/*` branch
   made with the owner's approval is the one exception), and the pre-push hook and CI's first job
   refuse it. Once merged, fetch `origin`, verify the PR is `MERGED` and its merge commit is
   `origin/main`, then tag that commit and push the tag:
   ```bash
   git tag v<version> <merge-sha>
   git push origin v<version>
   ```
   `release.yml` is provenance verification plus a fresh dependency advisory audit; no code retested (main changes only through checked merges): the
   `provenance` job below, and an audit of the lockfile
   (`npm audit --package-lock-only --audit-level=moderate`) — an advisory published since the
   PR's run stops the release.

   **Trust model.** The `provenance` job (`scripts/ci/release-gate.ts`) accepts the tag only when
   the tagged commit is on `main`'s first-parent history; it is the two-parent merge commit of a
   merged pull request from this repository into `main`, whose head is the tag's second parent;
   and that head has a successful `ci.yml` `pull_request` run whose four cells (with their tests)
   and `merge-ready` passed and whose artifact `tested-tree-<tree>` names the tag's tree — the
   run tested exactly what the tag holds. A squash or rebase merge (no second parent), a tag on
   another commit, a fork's PR, a stacked PR into another base, or a run of another event, head
   or tree is refused. The artifact lives 90 days from the CI run, not from the merge (and a
   repository or organization setting may shorten it): tag while it exists.
7. **Publish to npm**, once the Release workflow of the tag has passed — from a clean checkout
   of `main` at the tagged commit:
   ```bash
   git switch main && git pull --ff-only
   npm run release:publish
   ```
   Before any package is published, `scripts/ci/publish-gate.ts` refuses — exit `1`, the reason
   printed, nothing published — unless the working tree is clean, `HEAD` is `origin/main` after
   `git fetch origin`, `HEAD` carries the tag `v<version of package.json>`, and the newest
   Release workflow run of that tag on `HEAD` concluded `success`. It guards against an
   accidental publication, not against a deliberate `npm publish` by hand.
   On the first package a browser window may open for 2FA. If a publish fails (often a dropped
   login: `npm whoami`, `npm login`), re-run: packages already on npm are skipped.

   Then check the release as the registry serves it:
   ```bash
   npm run release:verify               # the root package.json's version
   npm run release:verify -- <version>  # another one
   ```
   `scripts/verify-registry.mjs` takes the twenty-five packages from `tools/release-dirs.json` and
   checks each `<name>@<version>` with `npm view`. While any is not visible yet it says
   `not visible yet` with the count and exits `2`: the registry can lag a few minutes behind a
   publish, so run it again (it does not wait itself). Then it installs all twenty-five together
   into a fresh temporary directory outside the repository (`npm install --ignore-scripts`),
   fails on any `"link": true` in the lockfile and on any package not resolved from
   `https://registry.npmjs.org/`, reports the installed `adt-clients`, `adt-strategies` and
   `connection`, and runs every bin each package declares as `node <bin> --version`, which must
   answer exactly `<version>`. It exits `0` with one `OK: …` line only when all of that holds,
   and removes the directory. It does not cover the global wrapper-and-base layout: that is
   step 9.
8. **Publish the registry entries** — sixteen commands, one per server package
   (`mcp-publisher publish` alone takes `./server.json` only):
   ```bash
   mcp-publisher login github      # once per session
   for entry in server.json server-compact.json server-ro.json server-compact-ro.json \
     server-http.json server-compact-http.json server-http-ro.json server-compact-http-ro.json \
     server-sse.json server-compact-sse.json server-sse-ro.json server-compact-sse-ro.json \
     server-tiny.json server-tiny-ro.json server-tiny-http.json server-tiny-http-ro.json; do
     mcp-publisher publish "$entry"
   done
   ```
   See [MCP_REGISTRY.md](./MCP_REGISTRY.md). npm may answer the new version only a few minutes after
   the publish; install with `--prefer-online` if it still says `ETARGET`.
9. **Check an installed copy**, outside the repository, from the registry: each wrapper
   installed globally **in one command with its former base** — the layout that loaded two
   copies of `lib` in 19.1.0 — starts, and each of the two binaries answers `--version` with
   exactly `<version>` (and so with no `Two copies of @mcp-abap-adt/lib` line, which exits `1`).
   A fresh prefix per pair keeps the global tree clean. The block runs unchanged in bash and in
   zsh: it splits each entry with parameter expansion (no `set --`, no word splitting) and names
   every binary itself (no glob). It runs in a subshell, so its `exit 1` on a failure ends the
   block, not your terminal, and leaves the failure in `$?`:
   ```bash
   (
     version=<version>          # e.g. 23.0.0
     bindir=bin; suffix=        # Windows (Git Bash): bindir=.; suffix=.cmd
     failed=
     for pair in "core:mcp-abap-adt compact:mcp-abap-adt-compact" \
       "core:mcp-abap-adt core-ro:mcp-abap-adt-ro" \
       "core:mcp-abap-adt compact-ro:mcp-abap-adt-compact-ro" \
       "http:mcp-abap-adt-http compact-http:mcp-abap-adt-compact-http" \
       "http:mcp-abap-adt-http http-ro:mcp-abap-adt-http-ro" \
       "http:mcp-abap-adt-http compact-http-ro:mcp-abap-adt-compact-http-ro" \
       "sse:mcp-abap-adt-sse compact-sse:mcp-abap-adt-compact-sse" \
       "sse:mcp-abap-adt-sse sse-ro:mcp-abap-adt-sse-ro" \
       "sse:mcp-abap-adt-sse compact-sse-ro:mcp-abap-adt-compact-sse-ro"; do
       base=${pair%% *}; wrapper=${pair#* }
       prefix=$(mktemp -d)
       if npm install -g --prefix "$prefix" --prefer-online \
         "@mcp-abap-adt/${base%%:*}@$version" "@mcp-abap-adt/${wrapper%%:*}@$version"; then
         for entry in "$base" "$wrapper"; do
           bin="$prefix/$bindir/${entry#*:}$suffix"
           got=$("$bin" --version 2>&1)
           [ "$got" = "$version" ] || failed="$failed ${entry#*:}[$got]"
         done
       else
         failed="$failed install[${base%%:*}+${wrapper%%:*}]"
       fi
       rm -rf "$prefix"
     done
     if [ -n "$failed" ]; then echo "FAILED:$failed"; exit 1; fi
     echo "OK: nine wrapper+base pairs, every binary answers $version"
   )
   ```
   On Windows a global prefix puts each binary in the prefix itself with three shims
   (`<name>`, `<name>.cmd`, `<name>.ps1`); the block runs the `.cmd` one alone.

## What the workflows check

- `ci.yml` (CI runs only when a PR is put to merge — `npm run pr:merge -- <n>` enables
  auto-merge, the `auto_merge_enabled` event — never on a push, never on `main`, only for this
  repository's pull requests). First `workflows-from-main`: a PR from a branch not `ci/*` that
  changes `.github/workflows/` fails the run. A pull request that changes only the CI
  (`scripts/ci/change-kind.ts`) runs `static-checks`, the CI's own tests (`ci-tests`),
  `release-checks` and `merge-ready`, no development test — and its merge cannot be tagged (no cell ran `Run tests`):
  tag the merge of a pull request that changes anything else, which gets the full run: four
  cells — Ubuntu on Node 22 and 24, macOS and Windows on Node 22: each OS for what differs between
  operating systems, Linux for what differs between Node versions — each with `npm ci
  --ignore-scripts`, build, `Run tests` (the whole unit suite, `npm test`, once on Ubuntu / Node
  22; its platform part, `npm run test:platform`, on the other three) and `npm run test:install`; once, in `static-checks`
  (Ubuntu / Node 22), Biome lint (root and each package's `lint:check`) and the type-checks (root
  and each package's `test:check`); once, in `release-checks` (Ubuntu / Node 22),
  `npm audit --audit-level=moderate` (the whole tree, dev dependencies included), the script
  runner from a packed install (`scripts/ci/script-runs-install.mjs`), `npm pack` of all twenty-five
  packages and the sixteen Docker images built from those tarballs and checked
  (`scripts/ci/check-images.mjs`) — that the release packs, installs and its sixteen bins answer
  `--version` and `--help` is the install tests' in the Ubuntu / Node 22 cell (`installMatrix`,
  `binSmoke`); and `merge-ready` — the one
  check the ruleset requires —, which fails unless every job passed. The Glama reference images
  (`docker/Dockerfile.inspect.onprem`, `docker/Dockerfile.inspect.cloud`) are not built in CI:
  they install `core` from npm, so they exist only after the publish (Glama builds them).
- `release.yml` (tag `v*.*.*`): provenance verification plus a fresh dependency advisory audit; no code retested. Provenance (`scripts/ci/release-gate.ts`): the tag is
  on `main`'s first-parent history, the merge commit of a PR from this repository into `main`, and
  that PR's head passed `merge-ready` in a `ci.yml` `pull_request` run on the tag's tree (the
  `tested-tree-<tree>` artifact) — and `npm audit --package-lock-only --audit-level=moderate`,
  then a GitHub Release (`softprops/action-gh-release`, generated notes).

Every job is capped by `timeout-minutes` (45 for a test job, 10 for the release job), and every
step gates the run.

No workflow publishes an image: the images are built by whoever runs them, from
[`docker/Dockerfile`](../../docker/Dockerfile) (see [DOCKER.md](./DOCKER.md)).

See [GITHUB_ACTIONS.md](./GITHUB_ACTIONS.md).

## Version numbering

[Semantic Versioning](https://semver.org/): MAJOR for breaking changes, MINOR for compatible
features, PATCH for fixes.

## Troubleshooting

- **The release workflow did not run**: the tag must match `v*.*.*` and be pushed
  (`git push origin v<version>`).
- **`release:dry` reports `Skipped`** for a package: its manifest still names a version that is
  already on npm.
- **A publish aborted halfway**: fix the cause and run `npm run release:publish` again; it resumes
  after the packages already published.
