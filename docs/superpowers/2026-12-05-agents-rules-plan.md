# Plan: the CI checks of AGENTS.md ("Enforced by CI")

Spec: `AGENTS.md` (owner-approved 2026-12-05), section "Enforced by CI". PR #434.

Every check is a node:test test under `src/__tests__/unit/agentsRules/`, so it runs in `npm test`
in every cell and `merge-ready` rests on it — except check 4, which needs the PR's diff and runs
as a step of the `merge-ready` job. Every check has fixtures under
`src/__tests__/unit/agentsRules/__fixtures__/` that it refuses, each by the one rule it breaks.
Lists the owner keeps live in `tools/agents-rules/`. Sources are parsed with TypeScript (as
`noReadDeadlines.test.ts` does), so comments and strings neither hide nor fake a site.

## Task 1 — timers and time-based expiry

- Scope: the production source of every package of the repository (`src/`, `server-runtime/src`,
  `script-runs/src`, `background-runs-memory/src` and the other packages' `src`), tests excluded.
- Found: calls of `setTimeout`, `setInterval`, the waits of `timers/promises`,
  `AbortSignal.timeout`; reads of `Date.now()`, `new Date()`, `performance.now()` whose value is
  compared or stored for a later comparison.
- `tools/agents-rules/time-sites.json`: each allowed site (file, enclosing function) with its
  reason — the AGENTS.md exception it implements, or "consumer-given" (the value comes from the
  consumer's configuration or a tool argument, no constant of the server's), or "measurement"
  (a duration logged or answered, nothing ends by it).
- A site not in the list fails; a listed site that no longer exists fails too (the list stays
  exact).
- Fixtures: a timer, an interval, a `Date.now()` expiry comparison, a `timers/promises` sleep,
  and a clean file.

## Task 2 — the store compliance suite

- `tools/agents-rules/state-contracts.json`: the contracts of caller-visible state
  (`IResourceStore`, `IScriptRuns`, `IBackgroundRuns`, the read envelopes' store, the held
  sessions' store — exact names read from the code when the task starts).
- An inventory test finds, with the type checker, every class in production source that
  implements a listed contract, and fails for one the suite does not run.
- The suite, run against each registered store: isolation by long session (another long
  session's handle reads as unknown, the same answer as an unknown handle); listing; discarding;
  nothing ends with time (fake clock moved forward, state still there); no quota of its own
  (many entries accepted).

## Task 3 — manifests and lockfile

- Every `package.json` of the repository: dependency ranges only semver ranges; no `file:`,
  `link:`, `workspace:`, git, URL or tarball specifier; a dependency on a package of this
  repository is a semver range too.
- `package-lock.json`: `"link": true` only for a path of this repository's own packages; every
  other package `resolved` from `https://registry.npmjs.org/`.
- Fixtures: one manifest and one lockfile per refused form.

## Task 4 — change documents

- `scripts/ci/change-documents.mjs <base> <head>`: lists the files the PR's diff adds
  (`git diff --diff-filter=A --name-only <base>...<head>`) and fails when one matches
  `docs/superpowers/*-goal.md`, `*-spec.md` or `*-plan.md`; `*-research.md` passes.
- A step of `merge-ready` in a full run on a pull request runs it against the PR's base; a
  light run prints a notice only.
- Its decision is a function with a unit test over lists of names (fixtures as data).

## Task 5 — consumer names

- `tools/agents-rules/consumer-names.txt`: the names the owner keeps, one per line.
- A test scans README files, `docs/`, CHANGELOG, examples and tool descriptions (the description
  sources under `src/`) for each name, case-insensitively, and fails naming file and line.
- Fixtures: a doc naming a listed consumer, and one naming an MCP client (passes).

## Task 6 — docs

- `AGENTS.md` "Enforced by CI" names each test file and list; `docs/development/` gets a short
  page on adding a site, a contract or a name (each change to a list needs the owner's
  approval).
- This plan is deleted before the final merge-ready run.

## Order and merging

The current code breaks checks 1 and 2 where 26.5.1 changes it (the resource store's one-hour
expiry, ownership by SAP user, runs counted with kept answers, envelopes by credential digest).
So PR #434 merges after 26.5.1, and its checks run green on 26.5.1's code. Checks 3, 4 and 5
do not depend on it.

## Open for the owner

1. `RuntimeRunClass` searches for the trace it wrote with a poll the server chose: 5 attempts,
   2 s apart, unless the call passes `max_trace_attempts` / `trace_retry_delay_ms`
   (`src/handlers/system/high/handleRuntimeRunClass.ts:147`). Not an exception yet.
2. The consumer names for `consumer-names.txt`.
