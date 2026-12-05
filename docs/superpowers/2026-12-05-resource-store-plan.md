# Plan: server state follows its rules (26.5.1)

> Executed task by task (subagent-driven): a fresh implementer per task, a review per task, a
> whole-branch review at the end. Steps, not code.

**Goal:** `2026-12-05-resource-store-goal.md`. **Spec:** `2026-12-05-resource-store-spec.md`
(owner-approved 2026-12-05). **Rules:** `AGENTS.md` (PR #434).

## Global constraints

- No timer, TTL, expiry, retry, count or quota beyond the spec; the owner's exceptions only.
- Registry-only dependencies: the server takes adt-clients 49.1.1 only once it is on npm.
- Every rule gets a test that fails without it (break, see red, revert); a test that reads a
  file the repo ignores (`package.json`, …) is checked with `git ls-files`.
- Tests only through npm scripts; no `git stash`, no `--no-verify`; subagents never edit
  `AGENTS.md`, `CLAUDE.md` or `docs/SCOPE.md`.
- Live SAP (E19) only by the controller: one run, test user, logoff in `finally`.

## Review focus

1. A session ends while a run is mid-call: nothing of its key survives, no record appears later.
2. Streamable HTTP: a stale handle is never run as a call without a handle.
3. The file store under a directory swapped for a link between two calls.
4. A compact tool whose actions differ (some create state, some do not).
5. A `406` on a `POST` read is not resent, a `415` without a method is.

---

## Phase A — adt-clients 49.1.1 (repository `mcp-abap-adt-clients`, own PR)

### A1 — every failure carries its request

- Worktree `mcp-abap-adt-clients/.worktrees/failure-request`, branch `fix/failure-request`.
- `answering` / `answeringExchange` receive the request they send, so `resolvedRefusal` fills
  `request: { method, url }` (`packages/adt-clients/src/utils/adtResponse.ts`).
- A batch part's failure carries its part's request (`AdtBatchConnection`, where a part is
  rejected with its response only).
- Tests: a resolved refusal (status the connection resolved) and a real batch part failure
  each carry `request.method` and `request.url`; the paths that already carried it are
  unchanged.
- Docs and CHANGELOG (dated), version 49.1.1 of `@mcp-abap-adt/adt-clients`.
- **Gate A:** Codex, the owner's merge, tag `adt-clients-v49.1.1` (the repo's tag form), the
  owner publishes, `release:verify` / a clean install check.

## Phase B — the server (PR #433, after 49.1.1 is on npm)

### B1 — session keys, the live-key registry, the end of a session

- A session key (128 random bits) minted when a long session begins: stdio at the instance's
  start, SSE at the connection's instance, Streamable HTTP at `SessionOpen`; retired when it
  ends; kept across handle redraws.
- A host-created live-key registry handed to instances; one port through which every store call
  passes; ordinary operations refused for a non-live key, `endSession` allowed for the key just
  retired.
- The end sequence: retire → stop runs → wait for in-flight store writes → `endSession` on each
  store → the existing ends (locks logoff, envelopes, debug session, batch).
- SSE: the idle bound ends held SAP state only; the key lives until the connection closes.
- Tests: spec §11 "Sessions", "In-flight", "SSE", the stdio takeover.

### B2 — which calls create state; Streamable HTTP admission

- `createsState` on handler entries (`true` or the set of compact actions); the task lists every
  registry entry and marks it, from the classes in spec §2.1 (lock acquisition, debugger start,
  envelopes, batch recording, `WriteResource`, runs, `background`).
- HTTP dispatch before anything is sent: the §1.2 table — `SessionOpen` opens; no handle and a
  state-creating call → `long_session_required`; an unknown/closed handle → today's
  unavailable answer; the implicit held-state path goes.
- Long reads without a session run in the call; `background: true` without one is refused.
- Tests: every §1.2 row, argument and header forms; one compact tool with both kinds of actions.

### B3 — resources

- Contract (`src/lib/resources`): `SessionKey`, `scope` (`session` / `global` / `operator`),
  `read` / `list` / `discard` / `endSession`, the store-side input-domain check.
- Memory store: no TTL, no totals, keyed by session.
- File store (global): start sequence and confinement invariant (spec §3.4) — the mechanism
  chosen here and stated in the task report; layout of 26.5.0, `owner: null` written, ignored on
  read; `RECORD_MAX`; bounded read in the spec's order; discard of the validated file only.
- Size setting `--resource-max-mb` / `MCP_RESOURCE_MAX_MB` / YAML `resources.max-mb` /
  constructor option: at least 4, representable maximum, refusal words.
- Tools: `ListResources`, `DiscardResource` (full and compact names as the two existing),
  `scope` in answers, operator scripts read-only; access-policy entries and action lists.
- Tests: spec §11 "Resources", access-policy parity for the new tools.

### B4 — script runs and background runs

- `IScriptRuns` / `IBackgroundRuns` keyed by `SessionKey`, `endSession`, a terminal marker; the
  16 counts non-terminal entries per store; refusal words.
- SAP-user ownership goes (`resolveScriptOwner` for ownership, `backgroundCaller`); the run's
  connection-identity check stays.
- A script's own calls under the captured key, refused once it is retired.
- Tests: spec §11 "Runs".

### B5 — envelopes and batch

- `sameSession` by key; `SessionKey.digest`, `sessionDigestOf`, the header list go;
  `--batch-open-envelopes` per long session; batch recording and kept answers end with the
  session.
- Tests: an envelope accepted with other credential headers in the same session; one refused in
  another session.

### B6 — read buffer

- The three cases of spec §7 through CLI, env, YAML, embedder; `DEFAULT_READ_BUFFER_MB` goes;
  `maxMegabytes` optional.
- Tests: each case.

### B7 — header correction

- Bump `@mcp-abap-adt/adt-clients` to `^49.1.1` (registry), lockfile regenerated.
- `correctOnce` and `correctPhaseParts` read `request.method` from the failure; spec §8 table.
- Tests: every row on both paths with real adt-clients failures (direct resolved refusal, batch
  part); `406` without a method not resent, `415` without one resent.

### B8 — RuntimeRunClass

- No trace-list read; arguments removed; `profile` answers `profiler_id` and `object_name`;
  description as spec §9; `newTraceAfter` goes.
- Tests: the handler reads no trace list; the answer's shape.

### B9 — docs, migration, version

- Every doc spec §10 lists; `MIGRATION-26.5.md`; CHANGELOG 26.5.1 (dated); version 26.5.1 in
  every package of the release; generated tool docs regenerated.

### B10 — live (controller, E19)

- `RuntimeRunClass` with profile, the trace found as documented; a lock taken and released in a
  Streamable HTTP long session; a lock refused without one.

- **Gate B:** goal, spec and plan deleted from the branch; full matrix (`pr:matrix`); Codex; the
  owner's merge of PR #433.

## Phase C — PR #434 completed, then the tag

- PR #434 updated with `main` (26.5.1's code); its plan tasks 1 (time sites) and 2 (store
  compliance suite, against the B1/B3/B4/B5 contracts) implemented; its plan deleted; full
  matrix; Codex; the owner's merge.
- Tag `v26.5.1` on PR #434's merge commit (the release gate reads that PR's run); the owner
  publishes; `release:verify`.
