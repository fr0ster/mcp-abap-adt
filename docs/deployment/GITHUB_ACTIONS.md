# GitHub Actions

The repository has two workflows, both in `.github/workflows/`. Neither publishes to npm or to
the MCP Registry, and neither needs a secret beyond the built-in `GITHUB_TOKEN`.

## CI (`ci.yml`)

**Trigger:** every pull request; manual dispatch with boolean `full` (default: `true`). A
push to `main` or `develop` runs no CI: the pull request's run already tested the PR merged
into its base, the tree the merge lands. Superseded PR runs are cancelled.

**Matrix:** `ubuntu-latest`, `macos-latest`, `windows-latest` × Node 22 and 24. Routine PRs
and dispatches with `full=false` run the full job workload on Ubuntu / Node 22 only
(the lowest supported Node version);
the other five jobs succeed with a no-op, retaining their required check names. PRs from
`release/*` and dispatches with `full=true` exercise all six cells. The independent
`meaning-vectors` job runs in both modes.

**Every job is capped by `timeout-minutes`** (45 for a test job, 10 for the release job), so a
hung test ends the run instead of GitHub's 6-hour default.

**Steps, on every active combination:**
1. `npm ci --ignore-scripts` — no dependency's install script runs (see "Install scripts" below)
2. Biome lint: `npm run lint:check -- --diagnostic-level=error`, then each package's `lint:check`
   (`server`, `http`, `sse`, `compact`, `compact-readonly-entries`, `compact-modify`, `background-runs-memory`,
   `responsible-rules`, `server-runtime`, `compact-http`, `compact-sse` and the six `-ro` packages)
3. `npm run build`
4. Test type-check: `npm run test:check`
5. `npm test` — every package's suites, once: the test build, then the node:test runner
   (`tools/run-tests.mjs`), whose walk finds every `….test.ts` under a `__tests__` directory of the root
   `src` and every package's `src`
6. `npm run test:install` — bin smoke tests on all active cells; the install-layout matrix on
   Ubuntu / Node 22 only
7. The server-runtime, server, http, sse, background-runs-memory and responsible-rules test type-check:
   `npm --prefix <dir> run test:check` (since 19.2.0 the transports' launch code and its suites live in `server-runtime`;
   `server`, `http` and `sse` keep the test of their own entry points)

Every step gates the run; none is `continue-on-error`.

**On Ubuntu / Node 22 only (always active):**
- `npm audit --audit-level=moderate` — every known advisory of moderate severity or above in the
  whole tree, dev dependencies included, fails the run
- `npm pack` of all eighteen packages (`lib`, `background-runs-memory`, `responsible-rules`, `compact-readonly-entries`,
  `compact-modify`, `server-runtime`, `http`, `sse`, `core`, `compact`, `compact-http`, `compact-sse`, `core-ro`,
  `http-ro`, `sse-ro`, `compact-ro`, `compact-http-ro`, `compact-sse-ro`)
- an install of the eighteen tarballs into an empty directory (`--ignore-scripts`: it is outside the
  checkout and its `.npmrc`), a check that no package resolved a
  sibling — a dependency or a peer — other than the one built in that run (a nested copy is one the
  registry supplied), and
  `--version` and `--help` of each of the twelve bins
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
- `docker/Dockerfile.inspect.onprem` and `docker/Dockerfile.inspect.cloud` (the Glama references) each
  built and its `mcp-abap-adt --version` run — when its pinned `core` version is on npm; before the release is published the step says so and builds
  nothing.

## Release (`release.yml`)

**Trigger:** a pushed tag matching `v*.*.*`.

**Permissions:** `contents: write` (to create the release); the `full-ci` gate uses only
`actions: read` and `contents: read` (to inspect CI runs and commit trees).

**Jobs:**
1. `full-ci` — requires a successful CI run from a `release/*` PR or a full manual dispatch,
   with all six named matrix jobs successful and their `Run tests` steps successful in that
   same run. The run's head commit must have the same git tree SHA as the tagged commit;
   the commit SHAs need not match. An up-to-date release PR normally satisfies this after
   merge, without a second full run. A lightweight green run cannot satisfy the gate.
2. `test` — after `full-ci` passes, Ubuntu × Node 22 and 24: `npm ci --ignore-scripts`, the audit CI runs, Biome lint (root and each package's
   `lint:check`), build, test type-check, tests (every package's, in the one root `npm test`), the
   server-runtime, server, http, sse, background-runs-memory and responsible-rules test type-check; on Node 22 also what CI runs on Ubuntu / Node 22 alone: `npm pack` of the
   eighteen packages, the install of the tarballs and the twelve bins, the twelve Docker images
   built from the tarballs and checked, and the Glama reference image when its version is on npm.
3. `release` — after `test` passes: creates a GitHub Release for the tag with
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
holds both workflows, the package scripts and the git hook to this.

## Troubleshooting

- **Release workflow did not trigger**: the tag must start with `v` and match `v*.*.*`, and it
  must be pushed (`git push origin v<version>`).
- **Release failed**: if `full-ci` failed, dispatch CI with `full=true` on the tagged commit, wait
  for success across all six cells, then rerun Release. For an existing tag, use
  `gh workflow run ci.yml --ref v<version> -f full=true`. Otherwise read the `test` job's log —
  a failing lint, build or test stops the release.

## Status badges

```markdown
[![Release](https://github.com/fr0ster/mcp-abap-adt/actions/workflows/release.yml/badge.svg)](https://github.com/fr0ster/mcp-abap-adt/actions/workflows/release.yml)
[![CI](https://github.com/fr0ster/mcp-abap-adt/actions/workflows/ci.yml/badge.svg)](https://github.com/fr0ster/mcp-abap-adt/actions/workflows/ci.yml)
```
