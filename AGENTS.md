# Rules for every agent working in this repository

Every agent and every person who changes this repository reads this file before starting work;
agent-specific entry points (`CLAUDE.md`) import it. The **repository owner** sets these rules,
changes them and alone grants an exception; nothing here is relaxed because a standard, a
library, a reviewer or a convenience suggests it. An exception exists only when it is listed in
"Exceptions" below. Where `CLAUDE.md` or another document differs from this file, this file wins;
existing code is not precedent and does not authorize anything.

## How a change is made

- **Goal → spec → plan, each approved by the repository owner, before any change.** Read-only
  investigation may come first. The goal holds only the goal; the spec answers it; the plan is
  steps, not code. An executor that finds the spec incomplete or wrong stops and brings the
  revision back for approval; it does not implement its own assumption.
- **One task, one PR,** carrying goal, spec, plan, code, tests and docs through every review.
- **Change documents** (goal, spec, plan of a task) live in `docs/superpowers/` while the task is
  open and are removed in the task's PR before its final merge-ready run; git keeps them.
  Research notes that belong to no task are not change documents.
- **Codex reviews every PR,** and again after any change made for its findings or any material
  change, before the repository owner is asked to merge.
- **The repository owner authorizes merges and releases.** An agent merges only with explicit
  approval for that PR at its reviewed head. Approval of a goal, spec, plan or code is not
  approval to merge.
- **A release tag only on a verified merge:** the owner's approval to merge a release PR also
  authorizes its tag. Fetch `origin`, verify the PR is `MERGED` and that its merge commit is
  `origin/main`, and tag that commit.
- **The repository owner publishes to npm.** Agents prepare and verify a release, never publish.
  After a publish: `npm run release:verify`.
- **CI:** on an open PR the full matrix runs only through `npm run pr:matrix -- <PR>`; full CI on a
  merged commit (release recovery) only with the owner's authorization. Delete the cancelled runs
  of your own task's branch, nothing else.
- **Docs change with the code,** in the same PR: README, `docs/`, examples, CHANGELOG. Every
  CHANGELOG entry is dated; a past entry is never rewritten except as a correction the owner
  authorized. A breaking change has a migration note.
- **Docs name no consumer:** no product that embeds this server or builds on it is named in docs,
  examples, tool descriptions or comments; describe the transport, interface or format instead.
- **Never bypass a gate:** no `git stash`, no `--no-verify` or any other way of skipping hooks or
  required CI checks.
- **Dependencies from the npm registry only,** as semver ranges: no `file:`, `link:`, `npm link`,
  git or tarball dependency. Packages of this repository may be linked to each other during
  development only; every published manifest declares semver ranges, the packages of one release
  are published in dependency order, and a clean install from the registry proves the release.

## Caller-visible state

These rules apply to state a later call can reference, use or control: resources, script runs,
read envelopes, held sessions, locks, debugger sessions. Internal state (registries, caches,
configuration) keeps its isolation and lifecycle but needs no handle or list tool.

- **Before such state is built, the approved spec defines** the handle it belongs to,
  storage, lifetime, listing and discarding.
  The implementation adds no default the spec does not state.
- **The server does not identify state by the MCP transport session,** a cookie or connection
  affinity. A later call names it by an explicit handle (opaque, cryptographically random, at
  least 128 bits) that the creating tool returns.
- **One server instance serves one MCP session,** with its own SAP connections. State that
  crosses sessions lives in an object the host creates and hands to the instances, never in an
  unscoped module global.
- **State is isolated by the long session's handle.** The handle is the owner: whoever presents
  it continues that state, and no other handle reaches it. An unknown handle and another
  session's get the same answer. The handle is a bearer secret; protecting it (HTTPS, isolated
  callers, no traces on a shared machine) is the deployer's, as `SECURITY.md` says.
- **Nothing expires by time.** No TTL, no idle expiry, no deadline, no age-based clean-up —
  whether by timer or by comparing timestamps. State ends by an explicit tool, the host, SAP, or
  the process ending.
- **The handle's holder can list and discard its state.** Nothing is evicted or silently lost.
- **A store of such state is a contract.** The shipped implementation sets no count or quota; a
  consumer that needs one implements the contract itself.

## Configuration and limits

- **The consumer configures the server** through startup options, environment, YAML, the embedding
  API or trusted request headers. A tool argument describes the operation; it never overrides
  configuration or policy. The server infers nothing it was not told (not the system kind, not
  the connection type).
- **Every limit is the consumer's or SAP's.** The server sets no bound of its own — not on a
  read, an answer, parallelism or the state it keeps; a limit applies only when the consumer
  gives it, or when it is listed under Exceptions.
- **No automatic retry** unless the consumer configured it or it is listed under Exceptions. A
  refused SAP logon is never retried.

## Live SAP access by contributors

These bind development, testing and investigation; they are not behaviour of the server.

- Only the test user the repository owner authorized for that system. No two runs against one
  system overlap, from any checkout or machine.
- Check the realm before logon; one logon per run; logoff in a `finally`. A refused logon ends the
  run: no retry, no other credentials, ask the owner.
- Write only objects created for the run, in `$TMP`, and delete them afterwards; shared fixtures
  and other packages need an exception.
- Never expose a credential or secret in logs, tool output, commits, screenshots or reviews.

## Exceptions

Granted by the repository owner; nothing else is an exception.

- On HTTP and SSE, held state (long session, locks, debugger,
  read envelopes) ends when the user has not called for the idle bound: `--state-idle-minutes`,
  at least 30, default 30. An HTTP or SSE server serves many users, so forgotten state must end;
  stdio is started by one user, and its state ends with that user's client.
- The debugger stop sends `stopListener` once more while the listener's open poll has not
  answered: a stop that reaches SAP before the poll leaves the poll holding for its full hold
  (60 s). One retry narrows that race; it is not closed (measured 2026-10-12;
  `docs/user-guide/DEBUGGER.md`).
- The size of one stored resource is bounded so that one write cannot exhaust the server process:
  4 MiB by default, which the operator's configuration can raise.
- Script runs and background runs: at most 16 running at once per handle; an ended run whose
  answer is kept does not count.

## Enforced by CI

The required `merge-ready` check includes, each with fixtures that prove it fails:

- A scan of production source for timers, timeouts and time-based expiry (constants, timestamp
  comparisons that end state), with exceptions keyed to the exact site and listed above.
- A shared compliance suite every store of caller-visible state is registered in: owner
  isolation by handle, unknown versus foreign handle, listing, discarding, no loss over time. A store not
  registered fails the check.
- Manifest and lockfile validation: registry-only ranges, links only between this repository's
  packages.
- Change documents of a task are absent from the tree of its final merge-ready run.
- Docs, examples and descriptions checked against a list of consumer names the owner keeps;
  semantic neutrality stays the review's.

Adding an exception, excluding code from a check or weakening a gate needs the repository owner's
approval.
