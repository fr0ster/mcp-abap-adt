# Parallel tool calls inside one script run — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Un-awaited `mcp.call`s of one script run execute in parallel, up to a configurable bound (default 16). Each call runs on its own pooled SAP connection. The `RunScript` description states the bound.

**Architecture:** The bound travels in the runner's `start` message. The pump keeps up to `bound` calls in flight, keyed by id. The server's run accepts several calls in flight. The dispatcher leases one pooled connection per call, and held locks are kept per connection. The option is read like `--resource-max-mb`. The description note is built from the owner's bound, as `WriteResource` shows the store's scopes.

**Spec:** `docs/superpowers/2026-12-11-parallel-script-calls-design.md` (owner-approved 2026-12-11).

## Global Constraints

- **The bound:** a whole number of at least 1, default **16**, configurable.
  - CLI `--script-parallel-calls=<n>`, environment `MCP_SCRIPT_PARALLEL_CALLS`, YAML `script-runs.parallel-calls`, and the embedder option `ScriptRunOwner` `parallelCalls`.
  - Anything else is refused at startup in fixed words, as `--resource-max-mb` is.
  - A call past the bound **waits in the queue**: no error.
- **The description of `RunScript` / `HandlerScriptRun` states the bound in effect:** "Runs up to N tool calls at once; calls past N wait their turn." It follows the description rules (no negation, no other tool named).
- **One editor per lock.** A lock belongs to the call that took it, in its own session. A parallel call neither sees nor releases it.
- **The completion rule is unchanged.** The run settles when nothing is left to run or answer: no call in flight and none queued. Only a stop or a close interrupts.
- **Code:** no regex in production code; no `any`; no `as` casts to dodge types; no timers; no limit of our own beyond the owner's bound.
- **Testing:** no time bounds; small data. Run tests with `npm run test:build`, then `node tools/run-tests.mjs --concurrency 1 <compiled files>`. The gates are `npm run test:check`, `npm run lint:check` and `npm run check:sources`; the full suite runs once, at the end.
- **Commits:** Conventional, in English, with the Co-Authored-By and Claude-Session trailers. Never `--no-verify`; never commit `.superpowers/`.

## Review Focus

1. **Answers arrive out of order:** each reaches the call that made it, and the script sees its own value. The test is in Task 1.
2. **A stop while several calls are in flight** aborts every one of them, and none of their answers reaches the script afterwards. The test is in Task 2.
3. **A connection whose SAP session ended mid-call** is replaced for the next call that takes it, and only its own locks are dropped. The test is in Task 3.
4. **A bound of 1** behaves exactly as today: one call at a time, in order. The test is in Tasks 1 and 3.
5. **`Promise.all` with one call refused** (`isError`): the others still answer, and the script receives every result. The test is in Task 1.

---

### Task 1: The runner keeps up to `bound` calls in flight

**Files:**
- `script-runs/src/runner/wire.ts`: the `start` message gains `parallelCalls: number`; validate it as a whole number of at least 1.
- `script-runs/src/runner/pump.ts`: `inFlight` becomes a map by id; `sendNext` sends while the map holds fewer than the bound; `answered(id, …)` finds the call by id; `settle` needs an empty map and an empty queue.
- `script-runs/src/runner/runner.ts` / `guest.ts`: pass the bound through.
- Tests: `script-runs/src/__tests__/` (the pump with a fake host) and `script-runs/src/__tests__/platform/runner.test.ts`.

**Interfaces produced:**
- the `start` message is `{ type: 'start'; script; args?; parallelCalls: number }`;
- answers are accepted for any id in flight.

- [ ] **Step 1: The failing tests.**
  - **Bound 2, three un-awaited calls:** two `call` messages before any answer, the third after the first answer.
  - **Review Focus 1:** answers out of order reach their own calls (`Promise.all` gives `[a, b, c]` in the script's order).
  - **Review Focus 4:** bound 1 sends one call at a time.
  - **Review Focus 5:** one answer with `isError` leaves the others answered.
  - **The run settles only after the last answer.**
  - **A malformed bound** (0, 1.5, missing) is refused by the wire.
  - **Platform, real quickjs-wasi:** `Promise.all` of three calls with bound 2.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the script-runs tests and `npm --prefix script-runs run test:check`. Expected: PASS.
- [ ] **Step 5: Commit:** `feat(script-runs): the runner keeps up to its bound of calls in flight`

### Task 2: The server's run accepts several calls in flight

**Files:**
- `src/lib/scriptRuns/run.ts`:
  - `inFlight` becomes a map of id → `AbortController`;
  - `called` accepts a call while the map holds fewer than the bound and the id is `calls + 1`;
  - `finishing` waits for an empty map;
  - `stop` aborts all;
  - the `start` message carries `parallelCalls`.
- `src/lib/scriptRuns/owner.ts`: `ScriptRunOwnerOptions.parallelCalls?: number | undefined`, default 16, handed to each run.
- Tests: `src/__tests__/unit/scriptRuns/stateMachine.test.ts` and `runHarness.ts` (the fake child) where needed.

**Interfaces:**
- **Consumes:** Task 1's `start` message.
- **Produces:** `ScriptRunOwner` `parallelCalls`, and a `RunPort` / owner value giving the bound to the run and to the dispatcher context.

- [ ] **Step 1: The failing tests (fake child).**
  - **Two calls in flight:** both are dispatched before either answers.
  - **A call past the bound, or an id out of order,** fails the run as malformed.
  - **`done` while calls are in flight** waits for them.
  - **Review Focus 2:** a stop aborts every in-flight call, and their late answers are ignored.
  - **The default:** with no option, the bound is 16.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the scriptRuns unit and platform tests, then `test:check`. Expected: PASS.
- [ ] **Step 5: Commit:** `feat(script-runs): a run answers several tool calls at once`

### Task 3: A connection per call, from a run pool; one editor per lock

**Files:**
- `src/lib/scriptRuns/dispatcher.ts`:
  - `runMainConnection` becomes a pool that leases a connection per call: idle first, else opened through the same `open()` as a replacement;
  - a lease returns its connection when the call answers;
  - a spent connection is replaced, and only its own locks are dropped;
  - `connections.get`, `enterMainFlow` and `onMainConnection` act on the call's lease.
- `HeldLocks`: kept per pooled connection.
- Cleanup (in `run.ts` / `runConnections.ts`): every pooled connection is logged off.
- Tests: `src/__tests__/unit/scriptRuns/dispatcher.test.ts`, `runConnections.test.ts`, `cleanup.test.ts`.

**Interfaces:**
- **Consumes:** the bound from Task 2.
- **Produces:** an internal `RunConnectionPool`. No public API change beyond `parallelCalls`.

- [ ] **Step 1: The failing tests.**
  - **Two parallel calls** hold different connections.
  - **A returned connection** is reused by the next call.
  - **Cleanup** logs off every pooled connection.
  - **One editor per lock:** a lock taken in call A is held in A's connection only. Call B runs on another connection, and ending B's session leaves A's lock alone.
  - **Review Focus 3:** a spent connection is replaced, and only its own locks are dropped.
  - **Review Focus 4:** bound 1 uses one connection, as today.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the scriptRuns tests and `connectionAcquisition.test.ts` (it pins the run's connection source), then `test:check`. Expected: PASS.
- [ ] **Step 5: Commit:** `feat(script-runs): each parallel call runs on its own pooled SAP session`

### Task 4: The option and the description

**Files:**
- `server-runtime/src/stdio/config/coreParameters.ts`, `server-runtime/src/http/config/httpParameters.ts` and `server-runtime/src/sse/config/sseParameters.ts`: the option, read beside `resource-max-mb`.
- The launchers (`server-runtime/src/{stdio,http,sse}/launcher.ts`, `server-runtime/src/scriptRuns.ts`): pass it to `ScriptRunOwner`.
- `src/handlers/script_run/handleRunScript.ts` and `src/lib/compact/scriptRuns/handleHandlerScriptRun.ts`: the note with the bound, built per server.
- Tests: the existing config tests for `resource-max-mb`, extended or copied in their pattern, and the description tests.

- [ ] **Step 1: The failing tests.**
  - **Accepted:** CLI, env and YAML give the bound.
  - **Refused:** 0, -1, 1.5 and `x`, each in fixed words, at startup.
  - **Default:** absent gives 16.
  - **The description** of `RunScript` and `HandlerScriptRun` on a server built with 5 reads "Runs up to 5 tool calls at once; calls past 5 wait their turn."
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the config and description tests (both `src/__tests__/unit/descriptions/` and `src/__tests__/unit/sources/descriptionsFunctional.test.ts`), `npm run docs:tools` and `toolSet/httpToolDocs`. Expected: PASS.
- [ ] **Step 5: Commit:** `feat(script-runs): --script-parallel-calls, the bound stated in RunScript's description`

### Task 5: Docs and the live case

**Files:**
- `docs/user-guide/SCRIPT_RUNS.md`:
  - un-awaited calls run in parallel up to the bound, their order is not kept, and the script orders what it needs with `await`;
  - each call runs in its own SAP session, and a lock belongs to the call that took it;
  - the option.
- `docs/user-guide/CLI_OPTIONS.md`, `docs/configuration/YAML_CONFIG.md`, and `docs/architecture/ARCHITECTURE.md` (the script-run paragraph).
- The live case, on premise, in `src/__tests__/integration/coverage/scriptRuns.live.test.ts`, following that file's conventions: a script runs `Promise.all` of three reads, and each answer comes back to its own call. Write it, type-check it, and do not run it; the controller runs live suites.
- [ ] **Step 1: The docs and the live case.**
- [ ] **Step 2: Gates.** `test:check`, `lint:check`, `check:sources` and the coverage ledger test, then the full suite once with its exit code captured.
- [ ] **Step 3: Commit:** `docs(script-runs): parallel calls in a script, the bound and the session per call`

---

## Revision: sessions by key (owner, 2026-12-11)

The spec's "Connections" section now names connections by key. These tasks replace the pool heuristics of Task 3 and its fix rounds: the idle order, the routing by `lock_handle`, the reservation and the wait at the bound. The global constraints above stand. The one exception is the "one editor per lock" line, now per key, as the spec states.

### Task 6: `mcp.call`'s third argument travels to the server

**Files:**
- `script-runs/src/runner/` (the guest's `mcp.call`, the wire's `call` message, the pump);
- the runner tests;
- the platform test.

**Interfaces produced:**
- `mcp.call(tool, args, options?)` with `options: { session?: number }`;
- the `call` message carries `session` (a whole number, default 0).

**Behaviour:**
- The runner keeps its in-flight bound.
- A malformed `options` reaches the script as an `isError` answer without a message to the server:
  - not an object;
  - an unknown key;
  - a `session` that is not a whole number.
- The range check is the server's, because the server knows the bound.

- [ ] **Step 1: Write the failing tests:**
  - absent `options` sends session 0;
  - `{ session: 3 }` sends 3;
  - each malformed shape is refused in the script and sends nothing;
  - the wire refuses a `call` whose `session` is not a whole number.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests and see them pass.**
- [ ] **Step 5: Commit:** `feat(script-runs): mcp.call names the session it runs on`

### Task 7: Connections by key, locks per key

**Files:**
- `src/lib/scriptRuns/dispatcher.ts`: `runConnectionPool` becomes a map key → connection, with a turn per key;
- `src/lib/scriptRuns/exporterContext.ts`;
- `src/lib/state/heldLocks.ts`, if needed;
- `src/lib/scriptRuns/run.ts` (the call's session handed to dispatch);
- the tests: `dispatcher.test.ts`, `exporterContext.test.ts`, `cleanup.test.ts`, `runConnections.test.ts`, `stateMachine.test.ts`.

**Behaviour** (the spec's revised "Connections" section):
- a key outside 0..bound−1 is refused at once;
- a key's connection is opened by its first call and is key 0's main connection;
- calls on one key run one at a time, in order, and keys run in parallel;
- a spent connection is replaced on its key;
- `heldLocks` is kept per key;
- between a lock and its unlock, a key takes only the calls naming the handle and read-only calls (from the tool's declared kind); any other call there is refused at once, in fixed words;
- a handle held on another key is refused at once;
- cleanup waits for each key's turn, releases its locks, then logs off; the host's shutdown cuts the wait and sends no unlock.

Remove what the heuristics needed:
- idle order and `anyWaiting`;
- routing by `heldLockOf`;
- the reservation.

Delete or rewrite their tests; do not leave dead code.

- [ ] **Step 1: Write the failing tests:**
  - the compact chain `lock → HandlerGet → update → unlock` at bound 1 completes on key 0, and the read is sent stateless (recorded on the fake connection);
  - two keys run in parallel on two connections;
  - one key's calls run in order;
  - key = bound is refused, and so is a negative key;
  - a write without the handle between a lock and its unlock is refused, and so is a second lock;
  - a handle used on another key is refused;
  - cleanup releases the locks in the key's turn, then logs off every key's connection exactly once;
  - a spent connection is replaced on its key.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** every scriptRuns test file, `connectionAcquisition` and compact-modify's lock tests, then `test:check`.
- [ ] **Step 5: Mutation-prove** the refusals and the order per key.
- [ ] **Step 6: Commit:** `feat(script-runs): a run's connections are named by key`

### Task 8: Description, docs, live cases

**Files:**
- the description helper `withParallelCallsNote`: the new words, within the description rules;
- `docs/user-guide/SCRIPT_RUNS.md`: the session key, the lock rule per key, the end of the run;
- `src/embeddable/docs/ARCHITECTURE.md`;
- `docs/architecture/ARCHITECTURE.md` (the wire's `session`);
- `src/__tests__/integration/coverage/scriptRuns.live.test.ts`.

The live cases:
- the parallel reads use keys 1–3;
- a new on-premise case runs `HandlerLock → HandlerGet → HandlerUpdate → HandlerLock unlock` on key 0;
- the cleanup case stays.

Regenerate the tool docs (`npm run docs:tools`).

- [ ] **Step 1: Docs, description and live cases** (written and type-checked; the controller runs them).
- [ ] **Step 2: Gates:** `test:check`, `lint:check`, `check:sources`, and the full suite once, with its exit code.
- [ ] **Step 3: Commit:** `docs(script-runs): sessions by key`
