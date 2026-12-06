# Rules for every agent working in this repository

Every agent and every person who changes this repository reads this file before starting work;
agent-specific entry points (`CLAUDE.md`) import it. The **repository owner** sets these rules,
changes them and alone grants an exception; nothing here is relaxed because a standard, a
library, a reviewer or a convenience suggests it. An exception to the server's behaviour exists
only when it is listed in "Exceptions" below; the owner's authorization of one development step
(a shared fixture, a write outside `$TMP`, a CI recovery run) is given for that step and is not
such an exception. Where `CLAUDE.md` or another document differs from this file, this file wins;
existing code is not precedent and does not authorize anything.

## How a change is made

- **Goal → spec → plan, each approved by the repository owner, before any change.** Read-only
  investigation may come first. The goal holds only the goal; the spec answers it; the plan is
  steps, not code. An executor that finds the spec incomplete or wrong stops and brings the
  revision back for approval; it does not implement its own assumption.
- **One task, one PR,** carrying goal, spec, plan, code, tests and docs through every review.
- **Change documents** — a task's goal, spec and plan, named `<date>-<topic>-goal.md`,
  `-spec.md`, `-plan.md` — live in `docs/superpowers/` while the task is open and are removed in
  the task's PR before its final merge-ready run; git keeps them. Research notes
  (`<date>-<topic>-research.md`) belong to no task and are not change documents.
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
- **CI runs only from the merge command.** `npm run pr:merge -- <PR>`, run on the owner's
  instruction for that PR, enables auto-merge; that event (`pull_request` `auto_merge_enabled`)
  is CI's only trigger — never a push, never main, no dispatch, no run cancelled — and GitHub
  merges once `merge-ready` is green. A branch never changes `.github/workflows/**`, except a
  `ci/*` branch the owner approved. This is the workflow's configuration and the guards'
  (`ci.yml`, `scripts/ci/workflow-guard.ts`), not a rule to remember.
- **Docs change with the code,** in the same PR: README, `docs/`, examples, CHANGELOG. Every
  CHANGELOG entry is dated; a past entry is never rewritten except as a correction the owner
  authorized. A breaking change has a migration note.
- **Docs name no consumer.** The server makes no assumption about who uses it: it gives
  capabilities, and the consumer decides how to use them. So no application that embeds this server or imports its library is
  named in docs, CHANGELOG, examples, tool descriptions or comments; describe the transport,
  interface or format instead. MCP clients, which speak the standard protocol, may be named in
  client configuration guides and behaviour notes.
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
  The implementation adds no default the spec does not state, and a spec adds no limit or
  exception of its own: those are the owner's alone (Exceptions).
- **The server does not identify state by the MCP transport session,** a cookie or connection
  affinity. A later call names it by an explicit handle (opaque, cryptographically random, at
  least 128 bits) that the creating tool returns.
- **One server instance serves one MCP session,** with its own SAP connections. State that
  crosses sessions lives in an object the host creates and hands to the instances, never in an
  unscoped module global.
- **State is isolated by the long session's handle** (`state_handle`). That handle is the owner:
  whoever presents it continues the long session, and there is no other check of who is calling.
  Every handle a long session's call creates — a session resource, a script or background run, a
  read envelope, a lock, a debugger session — belongs to that long session; presented with another
  long session's handle it reads exactly as an unknown one. The one kind kept across sessions:
  resources stored on disk (`MCP_RESOURCE_DIR`) are global to the server instance — every caller
  who can reach the server uses them; who can reach it is the server's configuration, not the
  server's decision. On stdio one process is one long
  session and on SSE the client's SSE session is one, each identified by its instance's handle;
  every call there is inside it. On Streamable HTTP the long session is opened explicitly
  (`SessionOpen`; compact `HandlerSession` with `action: 'open'`), the one call that creates state
  without a `state_handle`; any other call that would create state without one is refused,
  naming how to open one. Nothing beside the handle — no connection, destination or
  credential header — decides whose state it is. The handle is a bearer secret;
  protecting it (HTTPS, isolated callers, no traces on a shared machine) is the deployer's, as
  `SECURITY.md` says.
- **Nothing expires by time,** except as listed under Exceptions. No TTL, no idle expiry, no deadline, no age-based clean-up —
  whether by timer or by comparing timestamps. State ends by an explicit tool, the host, SAP, or
  the process ending.
- **Every kind of state a long session holds has tools to list and discard it,** for that long
  session. The long sessions themselves are not listed: the model keeps its handles, and a long
  session ends by its close tool. Nothing is evicted or silently lost.
- **A store of such state is a contract.** The shipped implementation sets no count or quota of
  its own. A consumer that needs one gives it where the server takes it as configuration (such
  as the open read envelopes per long session), or implements the contract itself. A bound on how
  many runs execute at once is not a quota on what is stored.

## Configuration and limits

- **The consumer configures the server** through startup options, environment, YAML, the embedding
  API or trusted request headers. A tool argument describes the operation; it never overrides
  configuration or policy. The server infers nothing it was not told (not the system kind, not
  the connection type).
- **Every limit is the consumer's or SAP's.** The server sets no bound of its own — not on a
  read, an answer, parallelism or the state it keeps; a limit applies only when SAP imposes it,
  the consumer gives it, or it is listed under Exceptions.
- **Repeating a request is the consumer's decision.** The server and its connectors do not
  repeat a request on their own; where there is no other way, a repeat is an owner's exception,
  listed under Exceptions. A refused SAP logon is never retried.

## Live SAP access by contributors

These bind development, testing and investigation; they are not behaviour of the server.

- Only the test user the repository owner authorized for that system. No two runs against one
  system overlap, from any checkout or machine.
- Check the realm before logon; one logon per run; logoff in a `finally`. A refused logon ends the
  run: no retry, no other credentials, ask the owner.
- A test that changes no object uses the shared fixtures (`npm run shared:setup`): created once,
  never deleted, written only when their source differs (owner, 2026-10-19). A test or probe that
  creates, changes or deletes objects writes only objects it created, in the package the test
  configuration names, and deletes them afterwards; switching cleanup off is for debugging one
  run, whose objects are then deleted by hand. Anything else needs the owner's authorization.
- Never expose a credential or secret in logs, tool output, commits, screenshots or reviews.

## Exceptions

Granted by the repository owner; nothing else is an exception.

- On HTTP and SSE, a long session's held state (locks, debugger, read envelopes) ends when no
  call of that long session has arrived for the idle bound: `--state-idle-minutes`, at least 30,
  default 30; a call in flight pauses it. stdio has no idle bound. An HTTP or SSE server serves many users, so forgotten state must end;
  stdio is started by one user, and its state ends with that user's client.
- The session keep-alive: the server's long-lived SAP connection sends an ordinary stateful
  request after a whole tick with no request in its stateful session, so SAP does not end the
  idle session (measured: after 35–60 min). `--session-keep-alive-minutes`, default 10, `0`
  off; armed at logon, stopped at logoff (owner, 2026-11-19).
- The connection package's resends, each at most once per request, each for a request SAP did
  not run or refused for what it carried (the connection's README): a request on a pooled socket
  that ended with no byte of an answer; the CSRF recovery; the credential's renewal after a
  `401`; a stateless syntax check sent again on a temporary session after a CSRF `403` that
  replaced the session.
- `DebugWait` waits at most `hold_seconds`: default 10, at most 30.
- Leftover SAP sessions (stdio only). While a server lives, its state is reached only by its
  handle. When a stdio process ends without logging off, its handles end with it; the SAP
  sessions it held stay until SAP's own timeout, recorded in the runtime directory. The next
  stdio process of the same destination (name, URL, client, system kind) takes up a single
  record at its start, or lists and logs off the records (`ListLeftoverSessions`,
  `LogoffLeftoverSession`): the destination decides, because no handle is left.
- The header correction: a read SAP answered `406` or `415`, or a write it answered `415`, is sent
  once more with the corrected `Accept` / `Content-Type` pair; a write answered `406` is not
  sent again (SAP has usually run it) — that answer is the call's. The corrected pair is kept,
  so the next call of that operation sends it from the start (`REQUEST_HEADERS.md`).
- The debugger stop sends `stopListener` once more while the listener's open poll has not
  answered: a stop that reaches SAP before the poll leaves the poll holding for its full hold
  (60 s). One retry narrows that race; it is not closed (measured 2026-10-12;
  `docs/user-guide/DEBUGGER.md`).
- The size of one stored resource is bounded so that one write cannot exhaust the server process:
  4 MiB by default, which the operator's configuration can raise.
- Script runs: at most 16 executing at once per long session; background runs: the same, counted
  separately. A run counts from its start until it has ended; an ended run whose answer is kept
  does not count.

## Enforced by CI

The required `merge-ready` check includes, each with fixtures that prove it fails:

- A scan of production source for timers, timeouts and time-based expiry (constants, timestamp
  comparisons that end state), with exceptions keyed to the exact site and listed above. A
  consumer-given or SAP-given time is passed through, never a constant of the server's. The
  scan catches the known forms; review covers the rest.
- A shared compliance suite for every store of caller-visible state: isolation by long session,
  unknown versus foreign handle, listing, discarding, no loss over time, no quota of its own.
  Every store of caller-visible state implements a contract listed in one file; a PR that
  introduces a new kind of state adds its contract there (review checks that it did). A class
  implementing a listed contract that the suite does not run fails the check.
- Manifest and lockfile validation: registry-only ranges, links only between this repository's
  packages.
- Change documents: a PR's final merge-ready run fails while the PR's diff adds a
  `docs/superpowers/*-goal.md`, `*-spec.md` or `*-plan.md` — a task's change documents are
  deleted in the PR that added them; a `*-research.md` may stay.

Adding an exception to the server's behaviour, excluding code from a check or weakening a gate
needs the repository owner's approval.
