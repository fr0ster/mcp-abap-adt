# Spec: partial reads reuse what SAP has not changed; descriptions name the code's structure

Implements `2026-12-01-partial-read-buffer-goal.md`. The goal's invariants bind this spec; where
the spec and the goal differ, the goal wins.

## 1. Releases, in order

1. **interfaces-adt, patch** (a control option on the existing reads; no new member): a conditional read option and a "not modified" result (§2).
2. **interfaces-adt-connection, patch**: a request option that admits `304` (§2a).
3. **connection, patch**: the option reaches both transports (§2a). Depends on 2 as published.
4. **adt-clients, patch**: the conditional read on every reader the partial reads use, and on a
   class's metadata (§3). Depends on 1 and 3 as published.
5. **mcp-abap-adt 26.0.1**, a patch: it fixes reads that download what SAP has not changed, descriptions that lead the model to the wrong read, and the start's words; the option only switches the fix off: the buffer, its option, the descriptions and the start's words (§4–§7).
   Depends on 4 as published. No tool, parameter or answer changes.

Each package depends on the one before only as published on the registry.

26.0.1 also takes `cross-spawn` 7.1.2 in the lockfile, nested under `@modelcontextprotocol/sdk`
(its range `^7.0.5`). This closes GHSA-ghv9-86vm-4v8m (critical; 7.0.0–7.0.6). The release
gate runs `npm audit` again, and the CHANGELOG names the advisory. The server never reaches the
affected code: only the SDK's `StdioClientTransport` spawns through cross-spawn, and the server
uses `StdioServerTransport`; the npm package ships no lockfile, so a fresh install already
resolves 7.1.2. The CHANGELOG line asks nothing of users.

## 2. interfaces-adt: the contract

Types and documentation only; the package holds no logic.

- **`ifNoneMatch?: string | undefined`** joins the read options of `IAdtReadable.read`, of
  `IAdtReadable.readMetadata`, and `IReadOptions`. It is documented beside `ifMatch`: "the `ETag`
  of an answer the caller holds; sent as `If-None-Match`. SAP answers `304` with no body when what
  it holds still carries that `ETag`, and the whole answer otherwise." The measured coverage goes
  into the doc comment: which reads answer `304` on premise and in the cloud, and that a class's
  `source/main` may answer `200` (the goal's "What SAP offers").
- **`notModified?: true | undefined`** joins `IAdtResult`. Present only when the read was sent
  with `ifNoneMatch` and SAP answered `304`. Its `value` is then the member's reading of an empty
  body, and the caller keeps what it holds. A read sent without `ifNoneMatch` never carries it.

## 2a. interfaces-adt-connection and connection: a request that admits `304`

Today a `304` cannot reach a caller as an answer: `IAbapRequestOptions` carries no status
admission, `makeAdtRequest` admits `2xx` (and `3xx` only under `noResend`), and both transports
throw anything else, logged at error level. A `304` is SAP's answer to a conditional read, not a
failure.

- **interfaces-adt-connection**: `admitNotModified?: true | undefined` joins
  `IAbapRequestOptions`, documented like its neighbours: "`true` makes a `304 Not Modified` the
  caller's answer, with its headers and an empty body, instead of a refusal. Every other status
  keeps today's verdict, and every resend stays as it is." Types and docs only.
- **connection**: `makeAdtRequest` maps the option to the transport request's `validateStatus`:
  `2xx` or `304`; with `noResend` as well, `noResend`'s admission (`2xx` and `3xx`) already holds
  it. Nothing else changes: CSRF recovery, the resend after a credential renewal and the resend on
  a dead pooled socket run as today, and a `304` is logged as an answer, not as a failure. Both
  transports (HTTP, RFC) honour it through the existing `validateStatus` seam.
- Tests (connection): through the real `makeAdtRequest` and each transport at its seam:
  - a `304` resolves with the option and is a refusal without it;
  - every other status keeps its verdict with the option;
  - no error-level line is written for an admitted `304`;
  - the resends are unchanged.

## 3. adt-clients: the conditional read

- Every reader of the analyzer's `IncludeReaders` sends `If-None-Match: <ifNoneMatch>` when the
  option is given and nothing when it is absent. These are class, its four local includes,
  interface, program, include, function include, function module and function group. So does
  `readMetadata` on a class. The request is otherwise unchanged: same URL, same `Accept`, same
  version query.
- With `ifNoneMatch` given, the request is sent with `admitNotModified: true` (§2a). Without it,
  nothing is added, so a `304` stays a refusal there.
- A connection that does not honour the option (a consumer's own `IAbapConnection`) throws on
  the `304`. A read sent with `ifNoneMatch` whose failure carries status `304` is answered as
  `notModified` all the same; the status is read from the thrown value, which comes from outside
  the type system.
- `AdtBatchConnection` refuses a request with `admitNotModified`, as it refuses `noLog` and
  `noResend`, before anything is queued. A `304` inside a `$batch` answer is not measured.
- A `304` is a success: the result carries `notModified: true`, and the `analyse` strategy is not
  asked to judge an empty body as absence. The answer's headers (its `ETag`) are passed on as SAP
  sent them.
- Tests:
  - At the request seam:
    - the header and `admitNotModified` are sent exactly when the option is given;
    - `notModified` is set only on a `304`, including a thrown one under `ifNoneMatch`;
    - the batch refuses the flag.
  - Live, on premise and in the cloud, on test objects the environment creates and deletes: each
    reader answers `notModified` to its own `ETag`; a changed object answers `200` with a new
    `ETag`; a class's metadata answers `notModified` to its own `ETag`; a class's `source/main` is
    accepted as answered, `200` or `304`.

## 4. mcp-abap-adt: the read buffer

### 4.1 The owner

`InstanceReadBuffer` (`src/lib/sourceParts/readBuffer.ts`) holds the instance's kept answers.

- **Construction:** `new InstanceReadBuffer({ maxMegabytes })`, a positive whole number; the
  constructor throws otherwise.
- **Entry:** keyed by reader, object identity (the reader's config names, upper-cased) and read
  version (`active`, `inactive`, `workingArea`, or absent). An entry holds either the whole
  response of a `200` and the `ETag` it carried, or, for a class's outline, the outline response
  and the class metadata `ETag` it stands on.
- **Size:** an entry is counted by the length of its text × 2 bytes. Keeping an entry that would
  pass the bound drops the entries used longest ago first. An entry larger than the bound is not
  kept.
- **Lifetime:** no timer, no expiry. It is not a `StatePart`, so it never holds an instance
  alive. It ends with the instance.

### 4.2 What each read does

The buffer wraps the members `analyzerMembersOn` builds (§4.3). The analyzer, and an embedder's
`codeAnalyzer` factory, receive the wrapped members and see the same answer types as today.

**An include, a program, an interface, a function module or a function group read**
(`localTypes`, `localDefinitions`, `localMacros`, `localTestClass`, `interface`, `program`,
`include`, `functionInclude`, `functionModule`, `functionGroup`):

| Held | Sent | SAP answers | Returned | Kept |
|---|---|---|---|---|
| nothing | the read | `200` with `ETag` | SAP's answer | that answer and its `ETag` |
| nothing | the read | `200` without `ETag` | SAP's answer | nothing |
| an entry | the read, `ifNoneMatch` = its `ETag` | `304` | the kept answer | the entry, marked used |
| an entry | the read, `ifNoneMatch` = its `ETag` | `200` | SAP's answer | replaced as in the first two rows |
| either | the read | a failure | the failure, as it is | the entry dropped |

**A class's own source** (`class`). It stands on the class metadata `ETag`:

1. Read the class's metadata with `ifNoneMatch` = the held metadata `ETag`, if any, in the read's
   version.
2. If it answered `304` and a source entry stands on that `ETag`, return the kept source.
3. Otherwise read `source/main` (unconditional) and keep it on the `ETag` the metadata just
   answered. Nothing is kept when the metadata answered no `ETag`.
4. A failure of either request is returned as it is and drops the class's entries.

The validator is read before the body. A change between the two requests leaves the kept source
newer than its `ETag`, and the next metadata read answers `200`.

**An outline** (`outline.getObjectOutline`): a class's (`CLAS/OC`) follows the same four steps
with the outline in place of the source. Every other type's outline is read as today, unkept.

**One metadata request per class per call.** The members of one call (one analyzer) remember the
class metadata answer of that call, so the outline and the source of one class share a single
conditional request. That memory ends with the call.

**What the answer says.** A kept answer is the response SAP sent at the `200`, and SAP confirmed
it on this read. The answer's `etag` and `source_hash` are the ones the response carries, as
today.

### 4.3 Where it applies

- `analyzerMembersOn(variant, logger, buffer?)` wraps the members when a buffer is given and the
  members are built over the call's own connection. Members built over an envelope (a batch) read
  whole, as today; a `304` inside a multipart answer is not measured.
- Only an HTTP connection gets a buffer. An RFC connection reads whole, as today, until its
  conditional read is measured.
- The decision is made per connection, inside the members factory: buffered members only for the
  call's own connection (`context.connection`, by identity) when it is not RFC. Every other
  connection the analyzer calls the factory with (its navigation `$batch`, an envelope, a view)
  reads whole. A recorded call (communication batch, read envelope) carries no buffer.
- `codeAnalyzerOf(context)` passes `context.readBuffer`.

### 4.4 Who holds it

`HandlerContext.readBuffer?: ReadBufferScope`: the instance's buffer seen through the call's
identity (`InstanceReadBuffer.scope(identity)`), the only way to read or keep. The identity names
the SAP system and user the call runs as, and holds no secret:

| Transport | Identity |
|---|---|
| HTTP, SSE | the request's session digest (SHA-256 of system URL, client, user, password or JWT; hex only) |
| stdio | the destination, fixed for the process |
| Embedder | the injected connection object |
| none of these | no buffer: the call reads whole |

A call never reads another identity's entries: a kept text reaches only the SAP user (system,
client, user) it was read for, and only after SAP answered `304` to that user on this read. A
user with ADT access to the system holds the display authorization the read needs.

**A `state_handle` reaches its kept HTTP instance only for the identity that opened it.** The
server forms the handle; the consumer sends the credentials with every request, and the server
stores none. `InstancePool` records, for each instance, the identity of the request that made it
(`requestIdentityOf`: the system URL through the platform `URL` parser — scheme and host
lower-cased, default port dropped, trailing slashes removed, the query kept, user, password and
fragment never in it; a URL the parser refuses gives no identity — the client, absent as `''`, and
for basic the login, trimmed and upper-cased; for a JWT, the token's user — `iss`, `sub` and the
tenant (`zid`, else `tid`) read from its payload without checking the signature, in `tokenUserOf`
alone: they bind the handle, SAP verifies the token; a token without a readable `sub` gives no
identity; all of it hashed, SHA-256, so no claim or login is held in plain text). An absent
identity, on either side, never matches. A request whose identity differs gets exactly the answer
an unknown handle gets (`state is not available`); nothing is sent, and the kept instance, its SAP
session, locks and long session are untouched. The same user's renewed credential (a new
password, a new JWT of the same user) reaches the instance and is taken. The system kind, and any
other behaviour, is never derived from a credential; reading the token's user for this identity
is the one decode of a token. So a
long session is one system, client and user: another needs its own handle, and a consumer may
hold several and switch between them by handle.

| Host | Buffer |
|---|---|
| stdio | one per process instance, made at start |
| SSE | one per instance |
| HTTP | one per pooled instance, made with it (`StreamableHttpServer`, beside `longSession`): it serves the calls of a long session, and an instance that lasts one request ends with its buffer |
| Embedder | `readBuffer?: InstanceReadBuffer \| false` (`EmbeddableMcpServer`); absent: the instance makes its own with the default bound (as `heldLocks`); `false`: none |

No buffer is shared between instances. An embedder's buffer is made for its instance alone and
never passed to another; this is the option's documented contract, as for `heldLocks` and
`envelopes`, not checked at run time.

### 4.5 The option

Two shared rows in every binary's table (`src/lib/config`), documented in the config README:

- **`READ_BUFFER_ROW`**: `--read-buffer` / `MCP_READ_BUFFER` / YAML `read-buffer.enabled`. A
  flag, default `true`; `false` turns the buffer off and every partial read reads whole.
- **`READ_BUFFER_MB_ROW`**: `--read-buffer-mb` / `MCP_READ_BUFFER_MB` / YAML `read-buffer.mb`. A
  positive whole number, default `64`. It is the bound of §4.1, and is refused when the buffer is
  off.

The launchers hand both to the hosts, which make the buffer per §4.4.

## 5. Descriptions

Function only, no negations; the structure each read gives named in the purpose.

`PARTIAL_PAIRS` (`src/lib/compact/sourceParts.ts`), the outline half of each pair:

| Type | Words |
|---|---|
| CLASS | reads the structure of a class: its interfaces, attributes, methods, events, types, macros and local classes |
| INTERFACE | reads the structure of an interface: its types, attributes, methods and events |
| PROGRAM | reads the structure of a program: its includes, data, types, forms, events, local classes, macros and screens |
| INCLUDE | reads the structure of the program or function group an include belongs to |
| FUNCTION_GROUP | reads the structure of a function group: its function modules, includes, data, forms, dialog modules and screens |

Each list names the element kinds SAP's outline of that type answers, as read from live outlines.
Classes and interfaces were read on premise and in the cloud; programs, includes and function
groups on premise. The element names were read to tell each kind's meaning:

- **Class** (`CL_GUI_ALV_GRID`, `CL_ABAP_TYPEDESCR`, `CL_ABAP_UNIT_ASSERT`):
  - `OR` the interfaces it implements, `OA` attributes, `OM` methods, `OE` events, `OT` types,
    `OK` macros.
  - `OCL` local classes, with their methods `OLD`, attributes `OLA` and types `OLT`; `OLN` local
    interfaces.
  - Also `OF` friends, `OLF` local friends and `OCX` text elements.
  - Visibility is an attribute of each element, not an element, so the words name no sections.
- **Interface** (`IF_HTTP_CLIENT`, `IF_ABAP_BEHV`): `IT` types, `IA` attributes, `IO` methods,
  `IE` events.
- **Program** (`RSUSR002`):
  - `I` includes, `PD` data, `PY` types, `PT` tables, `PG` type pools.
  - `PU` forms, `PE` events, `PK` macros.
  - `PL` local classes, with their methods `PLM`, attributes `PLA` and types `PLY`.
  - `PS` screens, `PC` GUI statuses, `PX` text elements.
- **Include** (`SR002SC0`, `SR002E10`, `LSFESTOP`): SAP answers the whole outline of the include's
  main program or function group. An include used by several main programs is refused `422` ("is
  used in N main programs"). `GetObjectOutline` already says so.
- **Function group** (`SFES`):
  - `FF` function modules, `FUGR/I` and `PROG/I` includes.
  - `PD` data, `TYPE/DG` type pools, `PU` forms.
  - `PO` / `PM` dialog modules (PBO / PAI), `PS` screens, `PC` GUI statuses, `PZ` GUI titles.

The element halves and `FUNCTION_MODULE` stay as they are.

`READ_PART_WORDS` (`src/lib/compact/compactSchemas.ts`), `object_structure`: "object_structure
(the repository tree of an object, such as a CDS view: its nodes and theirs; object_adt_type*,
object_name*)". The field words of `object_adt_type` and `object_name` keep naming the part. The
low-level `GetObjectStructure` purpose already names the repository structure and stays.

## 6. The start's words

`startConnectionWords` (`server-runtime/src/stdio/launcher.ts`): before the generic line, a
thrown value whose `code` is `ADT_SESSION_ERROR.NOT_CONNECTED` gets fixed words. The value comes
from outside the type system, so it is read at runtime:

> Destination "<destination>" could not be connected at start: SAP accepted the logon but opened
> no ABAP session (ADT_NOT_CONNECTED). A system opens a limited number of sessions per user.

No message of the error reaches the words.

## 7. Tests

- **Unit** (`InstanceReadBuffer`, the wrapped members with fake readers):
  - every row of §4.2's table;
  - the class sequence: validator before body, one metadata request per class per call, a `200`
    of the metadata re-reading the source and the outline;
  - envelope members and RFC unbuffered;
  - the bound dropping the entry used longest ago;
  - `false` and the option off.

  Each rule is broken once on purpose to see its test fail.
- **Option rows**: the parameter-table tests for the two rows, including a refused bound with the
  buffer off.
- **Start words**: a thrown `NOT_CONNECTED` gives §6's words; any other error keeps today's line.
- **Live**, on premise and in the cloud, through the partial read's handler
  (`handleGetSourcePart`, which `HandlerGetPartial` routes to; both reach `codeAnalyzerOf`) on
  test objects the test creates and deletes:
  - a second read of the same parts sends every source read conditionally (`304`) and answers as
    the first; a program's outline and the analyzer's batch are read whole, as §4.2 keeps only a
    class's outline; a class's second read is its metadata `304` and its include `304` alone;
  - an include changed between two reads is the one re-read, and the answer shows the change;
  - a class changed between two reads re-reads its source and outline.

  Request counts are taken from the connection's log of requests.
- The description words are pinned by the existing description tests, updated.

## 8. Documentation

- The release changes these docs:
  - `README.md`, `docs/user-guide/CLI_OPTIONS.md` and `docs/configuration/YAML_CONFIG.md`: the
    option.
  - `src/lib/config/README.md`: the rows.
  - The `EmbeddableMcpServer` docs: `readBuffer`.
  - `docs/architecture/ARCHITECTURE.md`: the buffer's owner and lifetime.
  - `CHANGELOG.md`: 26.0.1.
- The sentence "No hashing, no cache, …" of `2026-11-28-source-parts-spec.md` no longer holds for
  the analyzer's readers; that document is checked for whether it is still active, and deleted if
  not.
- This spec, its plan and the goal are deleted before the release.
