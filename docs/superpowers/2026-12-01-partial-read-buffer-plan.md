# Partial read buffer: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development or
> superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`)
> syntax for tracking.

**Goal:** partial reads reuse what SAP has not changed, the outline descriptions name the code's
structure, and a stdio start that SAP gives no session names that cause.

**Architecture:**
- interfaces-adt declares a conditional read (`ifNoneMatch`, `notModified`), and adt-clients sends
  it.
- mcp-abap-adt wraps the analyzer's members with an instance-owned `InstanceReadBuffer`. Each
  include or module source is kept on its own `ETag`; a class's source and outline are kept on the
  class metadata `ETag`.
- A server option switches the buffer off and bounds it.

**Tech stack:** TypeScript, node:test in all three repositories, the libraries' and the server's
existing live harnesses.

**Spec:** `docs/superpowers/2026-12-01-partial-read-buffer-spec.md`, which implements the goal
`docs/superpowers/2026-12-01-partial-read-buffer-goal.md`.

## Global constraints

- **Order:** interfaces-adt patch → interfaces-adt-connection patch → connection patch → adt-clients patch → mcp-abap-adt 26.0.1 (all patches: control options on the existing APIs). Each depends on the
  one before only as published on the registry; no link, `file:` or `npm link`.
- **One PR per repository:**
  - interfaces-adt: one in `~/prj/mcp-abap-adt-interfaces` (`packages/interfaces-adt`).
  - adt-clients: one in `~/prj/mcp-abap-adt-clients` (`packages/adt-clients`).
  - mcp-abap-adt: this PR, #416 (worktree `.worktrees/partial-read-buffer`).
  - Each library PR is made in its own `.worktrees/` worktree; no main checkout's branch is
    switched.
- interfaces-adt holds types and doc comments only.
- **No answer changes:** no tool, parameter or answer changes its shape or words, apart from the
  five outline descriptions and `object_structure`'s words (spec §5) and the start words (spec
  §6).
- **The rules from the goal:**
  - No timer and no expiry in the buffer.
  - Nothing kept is used without SAP's `304` on this read.
  - The buffer never holds an instance alive.
- Small focused commits, one per logical change, each ending with the session's attribution lines.
- **Probes:** every hand-run SAP probe uses one cookie jar and ends with the ICF logoff.
- **Live writes:** only on test objects the test creates and deletes.

## Review focus

1. **An entry from another read version.** A kept `inactive` text must never answer an `active`
   read. The key includes the version (task 3 tests it).
2. **A class changed between its metadata read and its source read.** The next read must re-read
   the source. The validator is read first (task 4 tests the order with a fake that changes
   between the two).
3. **A reader that fails after a kept entry:** a `404` after a delete, a `401`, a lost session.
   The failure must reach the caller as it is, and the entry must go (task 4).
4. **The same object read in two calls of one instance, with different element targets.** Both
   must use the kept text, with exactly one conditional request each (task 4, and live in task 8).
5. **An embedder that passes its own `codeAnalyzer`.** It must still get buffered members, because
   the buffer wraps the members, not the analyzer (task 5).

---

## Part A: interfaces-adt

### Task 1: the conditional read in the contract

**Files:**
- Modify: `packages/interfaces-adt/src/adt/IAdtCapabilities.ts`: the options of `read` and
  `readMetadata`.
- Modify: `packages/interfaces-adt/src/shared/IReadOptions.ts`.
- Modify: `packages/interfaces-adt/src/adt/IAdtResponse.ts`: `IAdtResult`.
- Modify: the package's `CHANGELOG.md` and `README.md`, at their sections on reads.

**Interfaces:**
- Produces: `ifNoneMatch?: string | undefined` on the three option shapes, and
  `notModified?: true | undefined` on `IAdtResult`. The doc comments carry spec §2's words and the
  measured coverage (the goal's "What SAP offers").

- [ ] Add the two fields, each documented beside `ifMatch` (`IAdtObject.ts`).
- [ ] Add a type test: a read call compiles with and without `ifNoneMatch`, and `notModified` is
  readable on a result. Use the package's existing type-test location.
- [ ] Run the package's build, type check and lint.
- [ ] Bump the patch version. Add a dated CHANGELOG entry with the measured table, and update the
  README.
- [ ] Commit, push, open the PR, watch CI. After the owner's review, merge and tag; the owner
  publishes.

## Part A2: interfaces-adt-connection and connection

### Task 1b: `admitNotModified` in the request contract

**Files:**
- Modify: `packages/interfaces-adt-connection/src/IAbapRequestOptions.ts` in
  `~/prj/mcp-abap-adt-interfaces`, in a new `.worktrees/` worktree from `origin/master`.
- Modify: that package's version (patch, 5.3.0 → 5.3.1), `CHANGELOG.md` and README.
- Test: the package's type test location, as in Task 1.

**Interfaces:**
- Produces: `admitNotModified?: true | undefined` on `IAbapRequestOptions`, with spec §2a's doc
  words.

- [ ] Add the field after `noResend`, with the doc text from spec §2a.
- [ ] Add a type test that pins the exact type `true | undefined` with `Equal`. Prove by mutation
  in a scratch copy outside the worktree that widening to `boolean | undefined` and removing the
  field each fail.
- [ ] Run the root `npm run check` and `npm run lint:check`. Bump the version, write the dated
  CHANGELOG entry, commit, push, open the PR.
- [ ] Review: task reviewer and Codex. Then merge and tag `interfaces-adt-connection-v5.3.1`; the
  owner publishes.

### Task 1c: connection admits `304` when asked (after Task 1b is published)

**Files:**
- Modify: `package.json` and `package-lock.json` in `~/prj/mcp-abap-connection` (worktree from
  `origin/master`): `@mcp-abap-adt/interfaces-adt-connection` `^5.3.1`, from the registry.
- Modify: `src/connection/AbstractAbapConnection.ts`:
  - `makeAdtRequest` builds the request's `validateStatus` from `admitNotModified`, beside the
    existing `noResend` mapping (`admitsRedirects`);
  - a new `admitsNotModified(status)` admits `2xx` or `304`;
  - `noResend` with the option keeps `admitsRedirects`, which already admits `304`.
- Test: `src/__tests__/AbstractAbapConnection.test.ts` and the transport seam tests
  (`adtTransport.test.ts`), following their patterns.

- [ ] Write the failing tests:
  - `a 304 is the answer under admitNotModified` (HTTP and RFC transports);
  - `a 304 is a refusal without it`;
  - `other statuses keep their verdict under admitNotModified` (401, 404, 500, 302);
  - `an admitted 304 writes no error line`;
  - `the credential-renewal resend and the dead-socket resend are unchanged under the option`.
- [ ] Implement them and run the package's tests, type check and lint. Break the mapping once on
  purpose, watch the tests fail, revert.
- [ ] Bump the patch version (25.2.1 → 25.2.2), write the dated CHANGELOG entry, update the README
  or docs that list request options. Commit, push, open the PR.
- [ ] Review: task reviewer and Codex. Then merge and tag following the repo's tag format; the
  owner publishes.

## Part B: adt-clients (after Parts A and A2 are published)

### Task 2: send `If-None-Match`, admit `304`, say "not modified"

**Files:**
- Modify: `packages/adt-clients/package.json`, from the registry: interfaces-adt `^34.2.1`,
  interfaces-adt-connection `^5.3.1` and connection `^25.2.2`, wherever adt-clients declares
  them. Then fix the `test:check` breakage the bump causes: 19–24 × TS2742 in
  `src/__tests__/typechecks/exact/abapGit*.ts`, and TS2344 in adt-clients-legacy when it is not
  bumped together. Find the cause first; bump the sibling packages in the repo to the same ranges
  if that is the cause.
- Modify: `packages/adt-clients/src/core/shared/objectWire.ts`: `objectSourceWire` and
  `objectMetadataWire` take `ifNoneMatch` from `options`.
- Modify: the source and metadata request functions whose readers the analyzer uses and that do
  not go through `objectWire`:
  - `core/include/read.ts` (`getIncludeSource`, which takes no options today; `AdtInclude.read`'s
    option type also gains `ifNoneMatch`);
  - `core/functionInclude/readSource.ts` (`readFunctionIncludeSource`, which takes no options
    today);
  - `core/functionGroup/read.ts` (`getFunctionGroupSource`);
  - `core/class/read.ts` (the four `getClass*Include` reads).
  - Class `readMetadata` (`AdtClassMemberBase.ts`) already forwards `options`.
- Modify: the `read` and `readMetadata` members on the way, so they pass `options` through (class
  and its four locals, interface, program, include, function include, function module, function
  group).
- Modify: `src/utils/adtResponse.ts` (`answering`):
  - `notModified` on a `304`;
  - a thrown `304` under `ifNoneMatch` is answered the same way (spec §3, a foreign connection);
    the member tells `answering` that the read was conditional.
- Modify: `src/batch/AdtBatchConnection.ts`: refuse `admitNotModified` with `noLog` / `noResend`
  (`BATCH_REFUSES_FLAGGED`).
- Test: a new unit file beside the existing request-seam tests of `core/shared`, plus the per-type
  read tests that exist.

**Interfaces:**
- Consumes: Task 1's fields.
- Consumes: Task 1b's `admitNotModified`.
- Produces: one shared helper, `conditionalRead(options): { headers?: Record<string, string>;
  admitNotModified?: true }`, in `core/shared/conditionalRead.ts`. Every request function above
  merges it into its request (its headers into the request's headers).

- [ ] Write the failing seam tests, one each:
  - `sends If-None-Match exactly when ifNoneMatch is given`: for each of the eleven readers and for
    class `readMetadata`, the recorded request's headers.
  - `admits 304 only under ifNoneMatch`: the recorded request carries `admitNotModified: true`
    with the option and no such key without it.
  - `a thrown 304 under ifNoneMatch is notModified`, and `a thrown 304 without it stays a
    failure`.
  - `the batch refuses admitNotModified`.
  - `a 304 is a success with notModified`: `ok`, `getResult().notModified === true`, and `analyse`
    not called.
  - `a 200 carries no notModified`.
  - `the rest of the request is unchanged`: URL, `Accept`, version query.
- [ ] Run them and see them fail.
- [ ] Implement `conditionalRead` and thread it through the request functions and the members.
- [ ] Run the package's unit tests, type check and lint; all pass.
- [ ] Break each rule once on purpose (no header, the flag always sent, `notModified` on a
  `200`, the batch accepting the flag), watch its test fail, revert.
- [ ] Commit.

### Task 3: live proof in adt-clients

**Files:**
- Test: a new live file in the package's integration tree, after the existing source-read live
  tests, run on premise and in the cloud.

- [ ] For each reader, read once and again with `ifNoneMatch` = the first `ETag`. The second is
  `notModified`, except a class's `source/main`, which is accepted as answered (`200` or `304`).
  Class metadata is `notModified` too.
  - On premise: test objects the environment creates and deletes (a program with an include, a
    function group with a module, a class with local includes, an interface).
  - In the cloud: a class and an interface created in the test package, and delivered objects for
    the read-only cases.
- [ ] Change one created include, then read it with its old `ETag`: SAP answers `200` with a new
  `ETag`.
- [ ] Run both systems and keep the run's log.
- [ ] Bump the patch version, write the dated CHANGELOG entry, update the README's read section.
  Commit, push, PR, CI, review. After approval, merge and tag; the owner publishes.

## Part C: mcp-abap-adt 26.0.1 (after Part B is published)

### Task 4: `InstanceReadBuffer` and the buffered members

**Files:**
- Modify: `package.json` and `package-lock.json` (regenerated by npm): the new adt-clients and
  interfaces-adt patches.
- Create: `src/lib/sourceParts/readBuffer.ts`.
- Modify: `src/lib/sourceParts/codeAnalyzer.ts`.
- Test: `src/__tests__/unit/sourceParts/readBuffer.test.ts`.

**Interfaces:**
- Produces:
  - `class InstanceReadBuffer { constructor(options: { maxMegabytes: number }) }`. It throws a
    plain configuration `Error` for a non-positive or fractional bound.
  - `DEFAULT_READ_BUFFER_MB = 64`.
  - `bufferedMembers(members: AnalyzerMembers, buffer: ReadBufferScope, classMetadata):
    AnalyzerMembers`, exported from `readBuffer.ts`. It returns members of the same types. The
    class metadata reader (`getClass({ ...classDocuments, metadata: wireItself })`) is built in
    `analyzerMembersOn` beside the other readers and passed in.
  - `analyzerMembersOn(variant, logger?, buffer?: ReadBufferScope)`. Which connections get the
    buffer is decided per connection by `codeAnalyzerOf` (Task 5).
- Key: the identity scope (Task 5) + reader name + upper-cased config names + read version
  (`active`, `inactive`, `workingArea`, or absent — four distinct keys).
- Size: the kept text's length × 2 bytes plus the key and `ETag` and a fixed per-entry overhead.
  Drop the entries used longest ago first. Do not keep an entry larger than the bound, nor a body
  that is not text.

- [ ] Write the failing tests with fake readers that record each call's options and answer
  scripted responses. One test per rule:
  - `keeps a 200 with an ETag and answers the next read from it on 304`. The second call sends
    `ifNoneMatch`, and the answer is the same object as the first.
  - `keeps nothing for a 200 without an ETag`. The second call sends no `ifNoneMatch`.
  - `replaces the entry on a 200 to a conditional read`.
  - `drops the entry and returns a failure as it is`.
  - `keys by read version`. An `inactive` entry is never sent as `ifNoneMatch` for an `active`
    read.
  - `a class's source stands on its metadata ETag`:
    - the metadata is read before the source;
    - a `304` with a kept source sends no source request;
    - a metadata `200` re-reads the source and keeps it on the new `ETag`.
  - `a change between metadata and source is caught next read`. The fake changes between the two
    requests; the next read answers the new text.
  - `one metadata request per class per call`. The outline and the source of one class in one
    member set make one metadata call; two member sets (two calls) make one each.
  - `only a class's outline is kept`. `PROG/P`, `PROG/I`, `FUGR/F` and `INTF/OI` outlines pass
    through with no option.
  - `the bound drops the entry used longest ago`, and `an entry over the bound is not kept`.
  - `the constructor refuses 0, -1 and 1.5`.
  - `two calls, two targets, one kept text`: the review focus.
- [ ] Run them and see them fail.
- [ ] Implement `readBuffer.ts` and the `analyzerMembersOn` parameter.
- [ ] Run `npm run test:check`, the lint, and these tests; all pass. Then run the existing
  `src/__tests__/unit/sourceParts/` tests unchanged (`wholeReadsUnchanged`, `codeAnalyzerSeam`,
  `getSourcePart`, `outlineViews`, `sizePart`, `sourceHash`).
- [ ] Break each rule once on purpose, watch its test fail, revert.
- [ ] Commit the dependency bump and the buffer as two commits.

### Task 5: who holds the buffer

**Files:**
- Modify: `src/handlers/interfaces.ts`: `HandlerContext.readBuffer?: ReadBufferScope`, the
  instance's buffer through the call's identity (spec §4.4: session digest on HTTP/SSE, the
  destination on stdio, the injected connection for an embedder; none → no buffer).
- Modify: `src/lib/sourceParts/codeAnalyzer.ts`, `codeAnalyzerOf`, deciding per connection inside
  the members factory (the analyzer calls one factory over several connections):
  - it passes `context.readBuffer`;
  - it wraps only when the connection the factory is called with is `context.connection` (an
    envelope or `$batch` view is another object);
  - it wraps only when the connection is HTTP: `isRfcConnection(connection)` is `false`
    (`src/lib/connectionKind.ts`).
- Modify: `src/embeddable/BaseMcpServer.ts`: recorded calls (communication batch, read envelope)
  carry no buffer.
- Modify: `src/lib/httpTransport/headerSource.ts` (`requestIdentityOf`) and
  `server-runtime/src/http/` (`InstancePool.byHandle(handle, identity)`, `StreamableHttpServer`):
  a `state_handle` reaches its instance only for the identity that opened it (spec §4.4); a
  mismatch gets the unknown-handle answer.
- Modify: `src/embeddable/EmbeddableMcpServer.ts`:
  - `readBuffer?: InstanceReadBuffer | false`, documented as spec §4.4;
  - absent: `new InstanceReadBuffer({ maxMegabytes: DEFAULT_READ_BUFFER_MB })`;
  - `false`: none.
- Modify: `server-runtime/src/stdio/StdioServer.ts` and `server-runtime/src/sse/SseServer.ts`,
  each with an option `readBuffer?: { maxMegabytes: number } | false`, made per instance.
- Modify: `server-runtime/src/http/StreamableHttpServer.ts`: a new buffer per pooled instance,
  beside `longSession: new LongSession()`.
- Test: `src/__tests__/unit/sourceParts/readBufferWiring.test.ts`, plus the hosts' existing
  instance tests under `server-runtime/src/*/__tests__`.

**Interfaces:**
- Consumes: Task 4's class, constant and `analyzerMembersOn` parameter.
- Produces: the hosts' `readBuffer` option, which Task 6's launchers fill.

- [ ] Write the failing tests:
  - `the call's own HTTP connection gets buffered members`;
  - `an envelope connection reads whole`;
  - `an RFC connection reads whole`;
  - `an embedder's codeAnalyzer factory receives buffered members`;
  - `readBuffer: false gives none`;
  - `absent gives one per instance`;
  - `two instances never share one` (stdio, SSE, HTTP pool).
- [ ] Run them and see them fail. Implement, run them and see them pass, together with the
  type check and lint.
- [ ] Commit.

### Task 6: the option rows

**Files:**
- Modify: `src/lib/config/authParameters.ts`:
  - `READ_BUFFER_ROW`: key `readBuffer`, `--read-buffer`, `MCP_READ_BUFFER`, YAML
    `read-buffer.enabled`, kind `flag`, default `true`;
  - `READ_BUFFER_MB_ROW`: key `readBufferMb`, `--read-buffer-mb`, `MCP_READ_BUFFER_MB`, YAML
    `read-buffer.mb`, kind `custom`, a whole number from 1, default `64`. It is refused when the
    buffer is off.
  - Write the help text in the style of the neighbouring rows.
- Modify: `src/lib/config/index.ts` (exports), and every binary's parameter table (stdio, SSE,
  HTTP: `server-runtime/src/*/config/*Parameters.ts`).
- Modify: the three launchers: hand `{ maxMegabytes }` or `false` to their host.
- Modify: `src/lib/config/README.md` ("The shared rows").
- Test: a new `src/__tests__/unit/readBufferOption.test.ts`, modelled on
  `src/__tests__/unit/requestsInFlight.test.ts`.

- [ ] Write the failing tests:
  - CLI beats env beats YAML;
  - default on with 64;
  - `false` in each form turns it off;
  - `0`, `-1`, `1.5` and `x` are refused, naming the form;
  - a bound with the buffer off is refused;
  - the YAML template carries both keys.
- [ ] Run them and see them fail. Implement, run them and see them pass, with the binaries'
  help and template tests.
- [ ] Commit.

### Task 7: the descriptions and the start words

**Files:**
- Modify: `src/lib/compact/sourceParts.ts`, `PARTIAL_PAIRS`: the five outline words, verbatim
  from spec §5.
- Modify: `src/lib/compact/compactSchemas.ts`, `READ_PART_WORDS`: the `object_structure` words
  from spec §5.
- Modify: `server-runtime/src/stdio/launcher.ts`, `startConnectionWords`. A thrown value whose
  `code` equals `ADT_SESSION_ERROR.NOT_CONNECTED` answers spec §6's words. The value is read at
  runtime, because it is thrown.
- Test: the existing description tests (`src/__tests__/unit/descriptions/`, the
  assembled-description and functional checks, and the retrieval vectors where they pin the words),
  and `server-runtime/src/stdio/__tests__/startConnector.test.ts`.

- [ ] Update the description tests to the new words first and see them fail; then change the
  words.
- [ ] Run `npm run test:retrieval` and keep its result in the PR. A drop in retrieval for
  `HandlerGetPartial` is reported to the owner, not tuned silently.
- [ ] Add `a start without an ABAP session names ADT_NOT_CONNECTED`, asserting the exact words
  with the destination. Keep `any other error keeps the generic line`. Make it pass.
- [ ] Commit the descriptions and the start words as two commits.

### Task 8: live proof in mcp-abap-adt

**Files:**
- Test: `src/__tests__/integration/coverage/readBuffer.live.test.ts`, plus its case in
  `tests/test-config.yaml.template`.

How the test works:
- It builds the analyzer over `liveConnection()`, wrapped in a recording connection (method, URL,
  `If-None-Match` sent, status).
- It uses `codeAnalyzerOf` with a context that holds a fresh `InstanceReadBuffer`.
- Writes go through `liveCall` on objects it creates, registered with `recordCreated` for the
  shared teardown, as `createLanguage.live.test.ts` does.

- [ ] **On premise:** create a program with one include and a class with a local definitions
  include. Read parts of each twice. The second run sends only conditional requests:
  - every include read answers `304`;
  - the class makes one metadata request, which answers `304`;
  - the parts are equal.
- [ ] Update the program's include and read again. Only that include answers `200`, and the part
  shows the change.
- [ ] Update the class and read again. The metadata answers `200`, then the source and the
  outline are read.
- [ ] **In the cloud:** the class cases on a class created in the test package.
- [ ] Run this file on both systems.
- [ ] Commit.

### Task 9: documentation and the release

**Files:**
- Modify: `README.md`, `docs/user-guide/CLI_OPTIONS.md`, `docs/configuration/YAML_CONFIG.md`,
  `docs/architecture/ARCHITECTURE.md` (the buffer's owner and lifetime), and the embedder docs
  that list `EmbeddableMcpServer` options.
- Modify: `CHANGELOG.md`: a dated 26.0.1 entry naming the buffer, the option, the words, the start
  words, the `cross-spawn` 7.1.2 lockfile fix (GHSA-ghv9-86vm-4v8m; the server never reaches the
  affected code, no user action), and the fix that binds a `state_handle` to the identity that
  opened it (another system, client or basic user on a handle gets the unknown-handle answer).
- Modify: the docs that still describe the handle as a bearer secret:
  `docs/user-guide/CLIENT_CONFIGURATION.md` (~85), `docs/user-guide/DEBUGGER.md` (~67),
  `docs/user-guide/BATCH_MODE.md` (~565), `docs/user-guide/HANDLERS_MANAGEMENT.md` (~334),
  `SECURITY.md` (~119) — the handle reaches its instance only with the identity that opened it;
  plus a migration note for HTTP consumers that switch user or system on one handle.
- Delete: this plan, the spec and the goal. Also `2026-11-28-source-parts-spec.md` if it is no
  longer active; check that it has no unimplemented section first.

- [ ] Update the docs and the CHANGELOG.
- [ ] Run the release gate:
  - build, `test:check`, lint, `npm test`, `npm audit`;
  - the live files this change touches, run on premise and in the cloud (a patch); every failure
    is fixed before the tag;
  - check the lockfile for `"link": true` and for anything not from the registry;
  - every dependency range resolves on the registry.
- [ ] Delete the working documents, carrying what they still owe into the PR description.
- [ ] Commit, push, watch CI. After the owner's review, merge and tag 26.0.1; the owner publishes.

## After the release (separate task)

- cloud-llm-hub, a patch of its own: the embedder contract of 26.0.1 — one read buffer and one
  injected connection per SAP user (an embedded instance shared between users gives them one
  identity); check Hub's embedding against it, and its handling of the handle binding. Carry this
  into the PR description of #416 when the working documents are deleted.
