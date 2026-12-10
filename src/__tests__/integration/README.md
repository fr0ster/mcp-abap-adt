# Integration Tests

The tests in this directory run the handlers against a real SAP system. They need
`tests/test-config.yaml` (copied from `tests/test-config.yaml.template`) and skip without it.

## Structure

```
integration/
├── high/        # the high tools, one directory per object type (create → update → activate → delete)
├── readOnly/    # the read-only tools (ATC, function, structure, system, transport)
├── debugger/    # the debugger tools
├── server/      # EmbeddableMcpServer against the system
└── helpers/     # configuration, sessions, shared objects, the testers
```

There is no `low/` directory: the low set left the full binaries in 19.0.0, and its suites
and `LowTester` were removed with it. The single-step operations it served — lock, a write under
the lock, unlock, check, validate, activate — are the compact binaries'. Their requests are tested
against an ADT stand-in in `src/__tests__/unit/lowToCompact.test.ts` and
`src/__tests__/unit/compactCoversLow.test.ts`, not here.

## Testers

- `HighTester` runs a high tool's workflow and its cleanup.
- `LambdaTester` runs workflow functions (lambdas) that receive the tester's context — see
  [`helpers/testers/README.md`](helpers/testers/README.md).

In soft mode (the default) a tester calls the handler functions directly. In hard mode
(`integration_hard_mode.enabled: true`) it spawns the server and calls its MCP tools by name, so a
test names the tool the full binary serves (`ActivateClass`, `DeleteClass`, …). An operation only
compact serves (a package delete, `HandlerDelete` PACKAGE) is not served by a full-binary hard
mode; such a call is reported as not found.

Hard mode starts every binary with `--enable-data-tools`, so the data tools (`GetSqlQuery`,
`GetTableContents`, compact `HandlerGetData`) are served. A hard-mode run against a Streamable HTTP
server that is already running (`integration_hard_mode.http_url`, not `launch_http`) serves them
only if that server was started with the flag (or `MCP_ENABLE_DATA_TOOLS=true`, or
`enable-data-tools: true` in its configuration file); otherwise their cases answer that the tool
is not found.

## Running

The live suites run on `node:test`, through the repository's runner (`tools/run-tests.mjs`), and
only under a live npm script: `npm test` never reaches them (it leaves these directories out, and
refuses a live file it is given). Each live script builds the tests first and runs **one file at
a time** (`--concurrency 1`): the live files share one system, one session written by the setup,
the run's refusal marker and call log, and objects one file's cleanup must not race with another's.
The unit run's concurrency is another matter (`docs/development/tests/TESTING_GUIDE.md`, "The
node:test run's concurrency").

**Run `npm run build` first.** The live scripts build the tests, not the packages: the suites that
launch a server binary (the launcher and transport suites, every case through a started server)
run it from `dist`, so `dist` must be built from the code under test before any live suite.

```bash
# All integration tests — save the full log
npm run test:integration 2>&1 | tee /tmp/integration-test.log

# The high tools only
npm run test:high

# One file, by its source path
npm run test:integration -- src/__tests__/integration/high/class/ClassHighHandlers.test.ts

# A family of files, with the coverage ledger
npm run test:coverage-family -- src/__tests__/integration/high/class/ClassHighHandlers.test.ts

# With debug logs (--env works on every platform; a shell prefix does not on Windows)
npm run test:integration -- --env DEBUG_TESTS=true src/__tests__/integration/high/class/ClassHighHandlers.test.ts
```

A file is named by its source path; no path pattern is read. A suite is a
`liveSuite` (`helpers/live.ts`): it states where it runs and skips with the reason elsewhere (a
skipped `describe`, the reason its skip message); its cases call the system through `liveCall`,
which records each call for the coverage ledger under the running case's name path (`t.fullName`)
and refuses outside a case. A case that cannot run here (a system kind it is not available on, a
configuration it lacks) calls `skipRunningTest(reason)` (`helpers/runningTest.ts`): node:test
reports it skipped with the reason, never a pass. No live test carries a bound, a delay or a poll limit: each step
goes on the answer of the one before it, and a wait that does not end is ended with Ctrl-C
(below).

## Where a suite runs

Where a suite runs is decided in code, by what the configured system serves; the test config
gives data only.

- A `liveSuite` names the system kinds it runs on (`liveSuite(['onprem', 'cloud'], …)`).
- A suite of the testers is wrapped in `servedSuite(tools)` (`helpers/servedHere.ts`): it runs
  where the configured system serves every tool it calls — the tool's `available_in` and the
  system's ADT type table, the rule the server lists tools by — and is skipped elsewhere, naming
  the first tool not served and why (`notServedReason`). Inside a running case,
  `skipUnlessServed(tool)` does the same for one tool.
- A tester reads its case with `getTestCase(section, case)` (`helpers/configHelpers.ts`) for its
  `params` only. A case's `enabled` and `available_in` in the test config are not read: what the
  system serves is tested on it, what it does not serve is not. A case the config does not hold
  skips naming its key (`<section>.test_cases[name=<case>]`).
- The owner's switches are the exception: hard mode (`integration_hard_mode.enabled`), and the
  `batch` cases `refusal_follow_ups`, `debugger` and `amdp_http_handle`, and
  `read_buffer.conditional_reads`, each run only with `enabled: true` (`getEnabledTestCase`).

`tests/test-config.yaml.template` says, per section, which file reads it and on which systems;
`src/__tests__/unit/testConfigSections.test.ts` checks that it holds every section a tester reads
and no section nothing reads.

## Notes

1. **Cleanup.** `HighTester` and `LambdaTester` clean up in `afterEach`, even on failure, unless the
   YAML disables it (`skip_cleanup=true` or `cleanup_after=false`). A test that creates several
   objects deletes each of them.
2. **Errors.** Check `result.isError` before parsing an answer.
3. **Locks.** A lock a test takes is released by the test, and a refused release fails it
   (`helpers/rapFixtures.ts` shows the pattern); every lock goes through the connection's
   registry (see "A network drop in soft mode").
4. **Shared objects** are created once with `npm run shared:setup` and checked with
   `npm run shared:check`.

## A network drop in soft mode

A soft-mode file runs on one connection, and a network drop does not end its SAP session:
the connection keeps its cookies, and once the network is back the same session goes on,
its locks still held (measured on ABAP cloud and on premise). What the harness does with
a failed step:

- **A step that fails ends the test, and nothing is sent twice.** Every call's outcome is
  read from the answer's typed fields (`helpers/stepOutcome.ts`): `ok`, `network`
  (`connection_cause`), `session-lost` (`session_error`, `session_lost`), `credential`,
  `refused` (SAP answered), `unclassified`. Any outcome but `ok` ends the test, as in hard
  mode. A high-level step whose own unlock failed on the network ends the test too, even
  though its answer is a success, and its lock counts as still held. `HighTester` resends
  only a step SAP refused with a transient conflict (`409`, `SWB_TOOL`).
- **Locks** are owned by the connection's registry (`helpers/heldLiveLocks.ts`) until SAP
  answered their release: `held` from the lock's answer, `unlock-sent` once an unlock was
  sent (by the test, its cleanup, or a handler's own `withLock`, a `left_locked` answer).
  An unlock is sent once; one that failed is not sent again, and the lock is reported.
  Cleanup releases every `held` lock before the YAML policy decides about deletes.
- **Objects** are owned by the connection's record (`helpers/ownedObjects.ts`):
  `unconfirmed` before their create is sent (a create whose answer was lost is still
  deleted; its `404` counts as gone), `delete-sent` once a delete was sent (never sent
  again: "deletion unconfirmed"). The YAML policy still decides whether a failed test's
  objects are deleted.
- **The package delete** runs in its own lock-free sibling session
  (`force_new_connection: true`): a session that created a package cannot delete it
  (PAK/058). It is the one request of a file on another connection.
- **The file's logoff** is sent once, after a credential refusal never. It is reported as
  "logoff failed", "logoff not confirmed" (the connection cannot tell an answered logoff
  from a lost one) or "logoff not sent: a credential was refused". A soft-mode connection
  that still owns a lock, or an object whose create or delete is unconfirmed, fails the
  file and names what is left: it ends with that logoff if SAP received it, else with
  SAP's own timeout. Hard mode's connections only warn, as before.

A cleanup that runs while the network is still down cannot reach SAP. Its unlock fails
once, and the report names the lock as still held.

To cut the network in a live run, set how many connections to refuse and the test's full
name (as node:test names it, `suite > case`): the cut starts when that test first holds a
lock, destroys every open socket, refuses new ones, and ends once that many were refused —
counted, not timed, since a live test pauses nowhere. Its start and end go to stderr. With
`1`, the step right after the lock fails on the network and the cleanup that follows reaches
SAP in the same session.

```bash
npm run test:integration -- --env MCP_TEST_NETWORK_CUT_REQUESTS=1 \
  --env "MCP_TEST_NETWORK_CUT_AT=<suite> > <case>" \
  src/__tests__/integration/high/include/IncludeHighHandlers.test.ts 2>&1 | tee <log>
```

## Interrupting a run

The runner (`tools/run-tests.mjs`) starts every test file in a `node --test` of its own, in a
process group of its own (`detached`; on Windows a console process group of its own), so a
terminal's Ctrl-C reaches the runner alone.

- **The first interrupt:** no further file starts; every running file is told to stop through
  a file the runner owns (`MCP_ABAP_ADT_STOP_FILE`, no signal). A file finishes the case it is
  running, that case's cleanup included; a live suite (`liveDescribe`) skips its remaining
  cases with the reason ("the run was interrupted…"), and refuses their calls before they
  send (node:test runs a skipped case's body all the same). The runner says on stderr that it
  waits, waits for every running file to end by itself, and the run fails; under a live
  script the teardown still runs.
- **The second interrupt** ends the process tree of every file still running (the process
  group on POSIX; `taskkill /T /F` on Windows): a cleanup still running is cut there.

Tested on POSIX (`unit/platform/runner/interrupt.test.ts`, which sends the interrupt to the runner's
group as a terminal does); on Windows the console Ctrl-C cannot be sent by a test, and the
mechanism is not measured there yet (step 6's findings below are what was measured before it).

**Why the runner holds the interrupt** (Measured 2026-11-08, before it did; Node 22, 24 and 26,
Linux, macOS and Windows). Run as `node --test` does it, a first Ctrl-C cut a running cleanup on
every platform: on Linux and macOS the file's process was killed by the SIGINT, or by the
SIGTERM `node --test` sends it, and neither the runner nor `node --test` waited for it; on
Windows the console Ctrl-C ended every process of the run, and no listener in the file could
keep its cleanup alive. `t.signal` and a hook's signal never aborted on an interrupt.
