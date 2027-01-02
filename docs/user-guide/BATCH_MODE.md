# Batch Mode

Batch mode records tool calls instead of sending them, then sends them together, in ADT batch
envelopes (`multipart/mixed`), and answers each call by its number. A few envelope round trips
replace many requests.

What the server does and what it leaves to the caller:

- **Each call's own requests are the server's.** A call whose own requests follow one another (a
  read of an object's structure built from its metadata, an ATC run's worklist and run) is
  recorded as one call: its first step goes in the batch, and each later step in a later envelope
  of the same `HandlerBatch` `end`.
- **Envelopes per session type are adt-clients' doing.** The server hands the recorded calls, in
  the order made, to adt-clients, which sends consecutive requests of one session type (a lock
  and an unlock stateful, the rest stateless) in one envelope and the next run in the next. A lock
  of one object and an update of another may be one batch.
- **The server checks nothing between calls.** It does not look at what the calls of a batch do
  to each other. Calls that need each other's answers — a lock and the update that takes its
  handle, a create and the lock of what it created — are the caller's to order: one batch per
  step, reading the earlier batch's answers before recording the next.
- **SAP's answer comes back as SAP sent it.** A request SAP refused is that call's answer, in SAP's
  words, under its number.
- **At most 100 parts in an envelope by default** (`--batch-parts-per-envelope` sets another
  bound): the server packs the recorded calls into consecutive envelopes of at most that many
  parts, each call's parts together; large envelopes load the system.

Two forms serve it, on stdio and Streamable HTTP:

| Binaries | Tools |
|---|---|
| `mcp-abap-adt-compact`, `-compact-http` | `HandlerBatch` with `action: 'begin' \| 'end' \| 'answers'` — batch mode, below |
| `mcp-abap-adt`, `-http` | `CreateReadEnvelope`, `ExecuteReadEnvelope`, `DiscardReadEnvelope`, `ListReadEnvelopes` — read envelopes, [Envelopes in the core binaries](#envelopes-in-the-core-binaries) |

`number` / `numbers` go with `HandlerBatch` `answers` alone. The core binaries' tools carry no
batch-mode sentence; the reads an envelope admits carry the envelope sentence instead.

The debugger has a batch of its own — `DebugBatchBegin` / `DebugBatchEnd` / `DebugBatchAnswers`
in the full binaries, compact `HandlerDebug` `batch_begin` / `batch_end` — at an ABAP stop or an AMDP break; its answers
are read with `DebugBatchAnswers` (compact `HandlerDebug` `batch_answers`), and one batch of either
kind is open at a time. See
[DEBUGGER.md](DEBUGGER.md#the-debugger-batch-several-calls-at-a-stop-in-one-envelope).

## The flow

1. **`HandlerBatch` `begin`** switches the server into batch mode. It sends nothing and answers
   `{ "batch": "on", "state_handle": "…" }`. The batch is state of the long session: over
   Streamable HTTP `begin` runs inside one (`SessionOpen` first, see
   [Over Streamable HTTP](#over-streamable-http)).
2. **Recording.** From now on, a call the table below admits is recorded and answers nothing (an
   empty content). Every recorded call is numbered,
   in the order made, from 1 — one number per call, covering every request it put into the
   batch (`HandlerRead` `part: 'draft'` sends each part's three version reads together, under its
   one number).
   A call refused, or one whose handler refused its arguments before sending anything, takes no
   number: a call no entry of the table below admits is refused `batch_not_recordable`, and a
   long read given `background: true` `batch_no_background` ("in batch mode a read takes no
   background: it is recorded, and the batch is sent at its end"). A long read without
   `background` is recorded. Calls are recorded in the order made, whatever their session kind:
   the server checks nothing between them (see Phases). A refused call's words say that its own
   requests depend on each other in a way batch mode does not record, and what to do: call it
   outside the batch, or record its steps as separate batches.
3. **`HandlerBatch` `end`** sends every recorded call with the credentials in force now, and
   leaves batch mode whatever happens: the calls packed into runs of at most the parts per
   envelope (100 by default), in recorded order, each call's parts together; each run handed to
   adt-clients, which sends one envelope per run of a session type. As its parts come, each
   call's handler goes on, inside `end`: a request it builds from an answer (its own chain) goes
   in the next envelope, until the call has nothing more to send. Nothing is sent twice and
   nothing is retried. The parts are kept by number in **the map** — each number, the parts of
   its call's requests, in the order sent. It answers
   `{ "recorded": <calls>, "sent": <requests>, "received": <parts> }`, summed over every envelope
   sent, `sent` equal to `received`. Or it answers its own error, and then there is no map:
   - the envelope failed — what came, as it came: SAP's answer to the envelope (its status and
     body, with `step: "execute"`), the transport's error, or a credential refusal;
   - fewer parts came than requests were sent — `batch_parts_mismatch` ("1 of 2 parts came; the
     answers cannot be matched to the calls"); more parts than requests — `batch_parts_mismatch`
     ("more parts came than the 2 requests sent; the answers cannot be matched to the calls");
   - the answer could not be split into parts — `batch_unsplit` ("the envelope's answer could
     not be split into the calls' parts").

   Which part belongs to which call is known only when `HandlerBatch` `end` worked without error; after
   its error, every number of that batch answers that same error.
4. **`HandlerBatch` `answers`** reads the map by number: `number` (one) or `numbers` (a list, answered
   in the order given). A number answers what its call's handler came to inside `end` — the
   answer the tool gives for that call outside batch mode for the same SAP answers: its
   projection of a success, or the failure as the tool answers it. An answer, once read, is kept,
   and a number read again answers the same. A request a handler would record after `end` has
   finished is refused `batch_ended` ("the batch has ended; this call can send nothing more"),
   and that is its answer. A number of a batch
   whose `HandlerBatch` `end` failed answers that error. A number the last batch does not have answers
   `{ "number": n, "error": "no_answer", "message": "no answer with that number" }`.

The map stays readable until the next `HandlerBatch` `end` replaces it (or the server instance ends),
so a phase can read the lock handles of the previous one while it is being recorded. A number
never read is left with its map: when the map is replaced or the instance ends, its call is let
go, nothing sent for it.
`HandlerBatch` `answers` is served while a batch is open; nothing else of the batch runs on a clock — over
Streamable HTTP the held state's idle bound (`stateIdleMinutes`, 30 minutes by default)
is the one clock that touches it. stdio has no idle bound: there no clock touches it, and the
batch lasts until its `HandlerBatch` `end`, the client closing stdin, or the process's shutdown.

When the server instance ends with a batch open — the client closes its connection (stdio), the HTTP pool lets the instance go, a long session's `SessionClose`, the process shuts down — or (HTTP) the idle bound ends the
held state, the open batch is dropped: nothing recorded is sent, and the last batch's map goes
with it. A `HandlerBatch` `end` after the idle bound is refused `batch_mode_off`, and `HandlerBatch` `answers` answers
"no answer with that number".

## Envelopes in the core binaries

The core binaries (`mcp-abap-adt`, `-http`) batch reads by an
explicit handle instead of a mode. Nothing switches into recording: a read is recorded only when
the call names an envelope.

1. **`CreateReadEnvelope`** sends nothing and answers `{ "envelope_handle": "…" }` — 32
   upper-case hex characters, 128 random bits — plus the instance's `state_handle` where it has
   one.
2. **Recording.** A read that an envelope admits takes the optional argument `envelope_handle`.
   Called with it, the read sends nothing and answers `{ "envelope_handle": "…", "number": n }`,
   numbered in recording order from 1. A call whose requests are independent of each other (a
   version diff, a draft read) records them all under its one number. Called without it, the read
   runs as before, also while an envelope is open.
3. **`ExecuteReadEnvelope`** sends every recorded read stateless and answers every number at
   once, in recording order: `[{ "number": 1, "content": […] }, { "number": 2, "content": […],
   "isError": true }, …]`, with `raw` when `--batch-keep-raw-parts` is on. An empty envelope
   answers `[]` and sends nothing. Execution ends the envelope: its handle is not available
   afterwards.
4. **`DiscardReadEnvelope`** ends an envelope without sending anything. **`ListReadEnvelopes`**
   lists the session's open envelopes, each with how many calls it recorded.

Several envelopes may be open at once, each with its own numbering, and an envelope may be open
beside a debugger batch.

**What is recorded.** The reads of `tools/batch-handlers.json` whose set is `core` (the table
below). A read whose own requests follow one another — the version list of a function module or
an enhancement, an outline view, `GetEnhancements`, `SearchSource` over `objects`, `GetWhereUsed`
of one object — is recorded as one call, as compact batch mode records its twin: its first step
goes in the envelope, and each later step in a later envelope of the same `ExecuteReadEnvelope`
(adt-clients sends a request recorded while its envelope is answered in its next one). Any other tool given
`envelope_handle` — with any value — is refused `envelope_not_recordable` and sends nothing; an
admitted read given an empty or non-string handle gets the schema's refusal. `background: true`
with a handle is refused `batch_no_background`, and a listed long read given a handle runs in no
background: it is recorded. Access restrictions are checked when a read is recorded, before it
takes a number. One node-structure read per envelope: a second is refused
`envelope_node_structure`. Transport reads, reads that batch their own requests
(`GetObjectsList`, `GetPackageContents`, `GetObjectInfo`), and `SearchSource` over `packages`
are not recorded.

**Answers.** A number's answer is what the read answers outside an envelope for the same SAP
answer: a part's `404` answers that number only. A recorded read that sends a request built from
an answer after the envelope's last ADT envelope was answered answers `batch_not_recordable` under
its number, and every read goes stateless. No `406`/`415`
correction is resent. A failed ADT envelope (SAP's refusal, a transport error, a credential
refusal, parts that do not match, an answer that cannot be split) answers every number it carried
with that failure, as it came. Where the ADT envelope was refused, or not sent, as a whole, each of
those answers carries `envelope_refused: true`: the failure says nothing of that read, which may be
answered when it is sent by itself. A credential refusal, and a call that was stopped, carry no such
mark: every read would meet them.

**The bound.** The recorded reads go in consecutive ADT envelopes of at most 100 parts — the
default, because large envelopes load the system — or of at most what
`--batch-parts-per-envelope=<parts>` sets, in recording order, balanced (101 one-part reads at 100
are 51 and 50), each call's parts together; a call that needs more parts than the bound is
answered an error naming both numbers, and nothing is sent. The first
failed ADT envelope (or a part answered `401`) ends the sending: the earlier envelopes' answers are
kept, and the reads not sent answer that failure. `--batch-open-envelopes=<n>`
(`MCP_BATCH_OPEN_ENVELOPES`, YAML `batch.openEnvelopes`, an embedder's `openEnvelopes`) bounds how
many envelopes one long session holds open (since 26.5.1; before, one server instance); at the
bound a create is refused `envelope_limit`, and nothing is evicted. Without it there is no bound.

**Whose envelope.** A handle is valid only in the long session that created it — on stdio the
process, over Streamable HTTP the session `SessionOpen` opened,
named by its `state_handle` — and the long session alone decides (since 26.5.1): a call of the
same session with other destination or credential headers reaches it, and 26.5.0's comparison of
those headers is gone. Over Streamable HTTP `CreateReadEnvelope` without a long session's
`state_handle` is refused `long_session_required`, nothing sent. Nothing is read from SAP to
decide it: creating an envelope sends nothing. An unknown handle and another session's handle get the same answer:
`envelope_unavailable`, "envelope is not available". An execute takes its envelope as it arrives:
a record, a discard or a second execute that comes after it answers `envelope_unavailable`, and an
execute whose connection fails before it sends gives the envelope back unchanged.

**Lifetime.** What an envelope recorded is held with the envelope, in its instance's held state
(the long session over Streamable HTTP), never anywhere else. No clock of its own. An envelope ends by its execution, a discard, the instance's
close (stdin closed, the pool letting the instance go, `SessionClose`,
the process's shutdown), and over Streamable HTTP the held state's idle bound
(`stateIdleMinutes`). An open envelope is held state: over Streamable HTTP it keeps the instance
in the pool, and every call of the envelope sends its `state_handle`. A SAP session lost and
replaced under the same connection context leaves the envelope valid; execution sends on the
connection in force then.

## Phases

A call the table does not list is refused in batch mode — a high-level create (validate, create,
lock, write, unlock, check, activate), an update under the caller's lock that reads the metadata
and writes it back patched, a `404` fallback, a poll. The table lists the calls whose own chain
batch mode records (marked "each step in a later envelope"). Calls that need each other's answers
are the caller's to order. Run such work as phases, each its own batch, with the single-step
tools:

1. create — `HandlerWrite` `create` (compact);
2. lock — `HandlerWrite` `lock`; read the lock handles with `HandlerBatch` `answers` (over Streamable HTTP the
   lock is the instance's held state: every later phase sends that instance's `state_handle`).
   The instance holds a lock once its number is read, and only while the SAP session the
   envelope went out on is still the instance's: a lock read after that session ended answers
   its handle, and a write or an unlock under it is refused, sending nothing — lock again. A
   lock number never read before the next `HandlerBatch` `end` replaces the map, and a lock batch whose
   `HandlerBatch` `end` failed, leave locks in SAP that no handle reaches: they last until that session's
   logoff (stdio: the process's end; Streamable HTTP: the pooled
   instance's end; or SAP's own
   session timeout). An unlock number is read the same way: the instance drops the handle from its
   held locks when that number is read, so an unlock number never read leaves the handle held after
   SAP unlocked it — a later write under that handle is sent and SAP refuses it, where a read
   unlock makes the instance refuse it at once, sending nothing — and over Streamable HTTP the
   pooled instance stays held for a lock that no longer exists, until the instance ends and its
   session's logoff releases every lock. Read every lock number and every unlock number before the
   next phase's `HandlerBatch` `end`;
3. write — `HandlerWrite` `update` with `lock_handle` (for PACKAGE, DOMAIN, DATA_ELEMENT and
   FUNCTION_GROUP the whole metadata document in `source_code`, read beforehand with `HandlerRead`
   part `metadata`);
4. unlock — `HandlerWrite` `action: unlock`;
5. read back, check — `HandlerRead` (one part per call: `source`, `metadata`), `HandlerTest`
   `action: syntax`.
6. activate — `HandlerWrite` `activate`: one object of a type the per-object activation maps answers its
   verdict, and so do parts of one class alone, its text elements among them; any other list
   (`objects[]`) or `object_adt_type`, PACKAGE, SERVICE_DEFINITION and SERVICE_BINDING start an
   activation run and answer `{ run_id, note }`;
7. the run's state — `HandlerWrite` `action: activation_status` with that `run_id` (`running` while
   the run goes on; `finished`, `error` or `failed` once it ended): with `with_long_polling: true`
   one read that SAP holds until the run ends and that answers its final status, without it a read
   answered at once, as often as you choose; then `part: activation_results` for the messages it
   produced.

Running unit tests with the synchronous runner is one call — `HandlerRun` `action: unit_run`
with `runner: 'sync'`: one `POST /sap/bc/adt/abapunit/testruns`, its answer the finished result
at the batch's end.
`unit_run` runs every test class of each container named; a function module's run covers
every test of its group. With the asynchronous runner (`runner: 'async'`, the default) it is three
phases, each its own batch:

1. start — `HandlerRun` `action: unit_run`, answering the run's `run_id` (with `tests`, or with
   `target`: all tests of one object of any run object type, or of a package — a target run takes
   this runner);
2. the run's status, as often as you choose — `HandlerTest` `action: unit_status` (a CDS unit
   test: `cds_status`) with that `run_id`, until it says `FINISHED`;
3. the result — `HandlerTest` `action: unit_result` (`cds_result`, or `HandlerRead` with
   `object_type: UNIT_TEST` / `CDS_UNIT_TEST`) with the `run_id`.

Profiling a run is two phases, each its own batch, and the read of its trace:

1. schedule — `HandlerRun` `schedule` with the profiling flags, answering the `profiler_id`;
2. run — `HandlerRun` `run` with `object_type` (`CLASS` or `PROGRAM`), its `object_name` and that `profiler_id`:
   its answer names the trace it wrote (`profile.trace`), read from the trace list in a later envelope of the same `end`;
3. the trace — `HandlerRead` with `object_type: RUNTIME_PROFILE`, that `trace_id` in `object_name` and the view in `part`.

Deleting is two phases, each its own batch:

1. deletion check — `HandlerWrite` `delete_check` per object; read each verdict with `HandlerBatch` `answers`;
2. delete — `HandlerWrite` `delete` for the objects whose check permitted it: the deletion request alone,
   with no lock held on the object (a held lock is what makes ADT refuse a deletion).

A class include (`LOCAL_TEST_CLASS`, `LOCAL_TYPES`, `LOCAL_DEFINITIONS`, `LOCAL_MACROS`) and a
class's unit tests (`UNIT_TEST`) are removed by writing them empty under the class lock: lock
(`HandlerWrite` `lock` with `object_type: CLASS`), delete (`HandlerWrite` `delete` with that `lock_handle`), unlock,
activate — each phase its own batch, as a write.

A message class and one message of it are exceptions to what follows: in compact, as in the full
set, the class's update and delete and the message's create, update and delete are chains of
requests, each built from the answer before it; batch mode records each as one call, each later
step in a later envelope of the same `HandlerBatch` `end` (the table below). Both reads and the
create of a message class are one request each.

Compact `HandlerWrite` `create` is one request for every other type, in batch mode and outside it alike: the
create request of the type's create alone — no validation, lock, write, check or activation, no
service-group read for a service binding, no read-back after a function group's `400`; the object
is created inactive with what the create carries. Its schema lists only what a create sends —
`activate`, `fields`, `source_code`, `fixed_values`, `test_class_source`, a class's `abstract`, a
behavior definition's `root_entity`, a behavior implementation's `behavior_definition` are gone
from it: the content goes in through the write phase, the activation through `HandlerWrite` `activate`.
`UNIT_TEST` is refused before anything is
sent: its create is a chain (the test classes' lock, write, unlock and activation) — "HandlerWrite
create does not create UNIT_TEST: its create is a chain of requests, not one — use CreateUnitTest of
the full set". A `CDS_UNIT_TEST` create is its class's create request alone (a final class, as
`CreateCdsUnitTest` creates it), recorded like every other create; its tests go in through
`HandlerWrite` `lock` of the class, `update` of the `CDS_UNIT_TEST` with the `lock_handle`, `unlock`
and `activate`. Many tests go as one batch per step: the creates, then the locks, the updates, the
unlocks and the activations. A `PACKAGE` is recorded over HTTP only: over RFC a package is created in an ABAP session of
its own, outside the batch.

Compact `HandlerWrite` `update` is one request for every other type, in batch mode and outside it alike: the
write of the type under the `lock_handle` the caller passes (required) — the `PUT` of the source,
of the class include (`CLASS` with `include`, `CDS_UNIT_TEST`, `BEHAVIOR_IMPLEMENTATION`) or of
the metadata document, and for `SERVICE_BINDING` its publication request. For PACKAGE, DOMAIN,
DATA_ELEMENT, FUNCTION_GROUP and TABLE_TYPE, and for INCLUDE with `part: 'metadata'`, `source_code`
is the whole metadata document, sent byte for byte:
nothing is read before the write or after it. Locking, unlocking and activating are their own
calls (`HandlerWrite` `lock`, `unlock`, `activate`); for a class include and
`CDS_UNIT_TEST` the lock is the class's — `HandlerWrite` `lock` with `object_type: CLASS`. A `PACKAGE` update is recorded over HTTP
only: over RFC the package lock is held in an ABAP session of its own, outside the batch.

Compact `HandlerWrite` `delete` is one request for every other type, in batch mode and outside it alike: the
deletion request alone, as adt-clients' `delete()` sends it — no lock, no deletion check; SAP's
answer is the result, as it came. `HandlerWrite` `delete_check` sends the one deletion check
(`POST /sap/bc/adt/deletion/check`) and answers SAP's verdict as it came: `deletable: true` with
SAP's message when it carries one (a permitted check whose message says the object does not exist
included), or SAP's refusal in its words.
For a class include (`CLASS` with `include`; a `DELETE` on an include answers `405`), `HandlerWrite` `delete` is one
`PUT` of empty content under the `lock_handle` given — the class's lock; no lock, unlock or
activation of its own. `CDS_UNIT_TEST` deletes its test class.

Compact `HandlerRead` is one request per part, in batch mode and outside it alike: `part: source`
the source alone, `part: metadata` the metadata document alone, each answered
`{ part: 'source', source }` or `{ part: 'metadata', metadata }` beside the object's name. PACKAGE,
DOMAIN, DATA_ELEMENT and TABLE_TYPE have a metadata document and no source: an
absent `part` reads their metadata, and `source` is refused before anything is sent, naming the
parts the type has. Every other type reads its source when `part` is absent. A function module
is read at the group its arguments name — `function_module_name` as `GROUP|MODULE`, or with
`function_group_name` — or, named alone, at the group SAP's repository search names (one search
first). `node_structure` of a package (`DEVC/K`) is one request: SAP answers an
empty package and a package that does not exist with the same blank body, and that answer is the
empty listing with `blank` stating both readings — `part: metadata` of the package tells them
apart. `urls` (up to five requests, each built from an earlier answer) is refused in batch mode
(`batch_not_recordable`).

Compact `HandlerWrite` `activate` waits for no run, in batch mode and outside it alike. One object of
CLASS, PROGRAM, INTERFACE, FUNCTION_GROUP, TABLE, STRUCTURE, DDL, DOMAIN, DATA_ELEMENT,
BEHAVIOR_DEFINITION or METADATA_EXTENSION (by `object_type` or its ADT code) is the per-object
`POST /sap/bc/adt/activation`, answering the verdict, then the one read of the list of inactive
objects, which says what of the object is still inactive (`still_inactive`). One or several parts of
one class alone (`CLAS/OM/public`, `CLAS/OCN/testclasses`, …), its text elements (`CLASS_TEXT_ELEMENTS`,
`CLAS/OCX`) among them, are that same request and answer, on every system; `still_inactive` then names
all that is still inactive of the class. Every other call — several
objects, parts of several classes, a part beside another object — is the one
`POST /sap/bc/adt/activation/runs`, answering `{ run_id, note }`: the run was accepted and has no verdict
yet, so the list is not read after it (`note` says so). An answer without a run id is a failure with
`step: start activation run`. Where a part of a class is among the objects of either request, the list
is read first, for the reference SAP lists it by. `HandlerWrite` reads the run by its id, one request
per action: `activation_status`
(`GET /sap/bc/adt/activation/runs/{run_id}`, answered `{ run_id, part, status, document }`) and
`activation_results` (`GET /sap/bc/adt/activation/results/{run_id}`, answered
`{ run_id, part, messages, document }`), each with SAP's document as it came. `activation_status`
with `with_long_polling: true` is `GET /sap/bc/adt/activation/runs/{run_id}?withLongPolling=true`:
SAP holds that one request until the run ends and answers its final status (`finished`, `error` or
`failed`). Without it the read answers at once, `running` while the run goes on; asking again is
yours: the server sets no timer. On a system whose discovery offers no activation runs
(SAP_BASIS 751, 7.40), the run's `POST` answers SAP's refusal; a group activation there is
`ActivateObjects` (the full set) or `ActivateObjectLow` (the low handlers group), which take the
classic `POST /sap/bc/adt/activation` where the system's capability map (read at logon) reads
`activation/runs` not served or knows nothing.

Compact `HandlerFeed` with `action: "list"` reads one page per call: the one `GET /sap/bc/adt/runtime/dumps` (or the
system-messages or gateway-errors feed) with `$top` from 1 to 100 (SAP answers at most 100; `top`
101 is refused before any request, naming the cap), answered `{ feed_type, count, entries, next_to }`.
`next_to` is the `to` of SAP's next link, as it came. Listing further is a chain of calls, each its
own batch: `HandlerFeed` `list` with `to` set to the previous answer's `next_to`, until an answer
carries no `next_to`. The next link's page starts at the boundary second, inclusive: entries of that
second may repeat; match them by `dump_id`.

Compact `HandlerTest` `action: unit_result` / `cds_result` and `HandlerRead` with `object_type:
UNIT_TEST` / `CDS_UNIT_TEST` are one request each, in batch mode and outside it alike: the
`GET /sap/bc/adt/abapunit/results/{run_id}` alone, answered `{ success, run_id, run_result }` with
the result document SAP answered, parsed. The run's status is its own call
(`HandlerTest` `action: unit_status` / `cds_status`, one status read with long polling). A result
read before the status says `FINISHED` is whatever SAP answers for it; a finished run's result
carries `executionTime` on each test method.

**Envelopes per session type are adt-clients' doing.** Only LOCK and UNLOCK go stateful, as
adt-clients sends them. The server records every call in the order made, whatever its kind, and
checks nothing between calls; at `HandlerBatch` `end` adt-clients' `execute()` sends consecutive
requests of one session type — LOCK, UNLOCK, stateless — in one envelope and the next run in the
next. `end` answers `recorded`, `sent` and `received` summed over those envelopes. A lock of one
object and an update of another may be one batch: they go in two envelopes, in the order recorded.
What SAP answers a request comes back under its call's number as SAP sent it.

### The phases, measured

Measured 2026-10-19 (`src/__tests__/integration/batch/communicationBatch.test.ts`, the case
`batch.test_cases.communication`): the compact server started over stdio and called through an MCP
client, with three objects — a class, an interface and a domain — in a package with a transport
request. Each phase was one `HandlerBatch` begin, the calls, end, then the answers by number:

1. reads — `HandlerRead` part `metadata` of each object, each answering `404` (the names are free);
2. create — `HandlerWrite` `create` × 3;
3. reads — `HandlerRead` part `metadata` of the domain, the document its write sends back whole;
4. lock — `HandlerWrite` `lock` × 3, the lock handles read from the answers;
5. write — `HandlerWrite` `update` × 3 under those handles: the class's and the interface's sources, the
   domain's whole document in `source_code`;
6. unlock — `HandlerWrite` `action: unlock` × 3;
7. activate — `HandlerWrite` `activate` × 3, one object each, each answering `activated: true`;
8. reads — `HandlerRead` × 3: the sources and the document as written;
9. deletion check — `HandlerWrite` `delete_check` × 3, each answering `deletable: true`;
10. delete — `HandlerWrite` `delete` × 3;
11. reads — `HandlerRead` part `metadata` of each object, each answering `404`.

| Destination | Result | Runs |
|---|---|---|
| on premise (HTTP) | passed | 2 |
| on premise (RFC) | passed | 2 |
| ABAP Cloud | not run: the test configuration names no ABAP Cloud destination | — |

On both, every recorded call answered nothing, every batch end recorded 3 calls (1 for the
domain document) with no envelope failure, and every number's answer was its own: in phases 1 and
11 numbers 1, 2 and 3 answered `404` each, in every other phase no number answered an error. (This
run predates the map: `HandlerBatch` `end` then built every answer itself.) The objects' entries went into
the configured transport request; no other request was created. The server, stopped by the end of
its stdin, logged its sessions off and exited `0`. Over RFC the server connected to the RFC
gateway only, with no HTTP connection to the system.

Time of each batch end, in milliseconds (the last run on each; recording a call took 1–10 ms):

| Phase | on premise (HTTP) | on premise (RFC) |
|---|---:|---:|
| reads (names free) | 538 | 238 |
| create | 999 | 947 |
| reads (domain document) | 141 | 235 |
| lock | 862 | 202 |
| write | 471 | 611 |
| unlock | 108 | 104 |
| activate | 1436 | 1402 |
| reads (written) | 205 | 356 |
| deletion check | 595 | 647 |
| delete | 3265 | 3062 |
| reads (deleted) | 386 | 212 |

## Reads of several objects inside one call

Two rules decide what goes in an envelope:

1. **Independence.** One envelope of a phase holds only reads that do not depend on each other; a
   read that needs another's answer goes in a later phase.
2. **The node structure workaround.** Several node structure parts in one envelope cross-talk
   their metadata (a part carries another part's `DESCRIPTION`, measured 2026-10-18), so the
   metadata of the objects read is read separately, in a second phase of requests that do not
   conflict.

Within those rules, the tools below send a phase of one read — and, in some, the reads of one
object — as single requests rather than as an envelope of one part. That is an implementation
choice, not a rule: an envelope of one part would be as correct.

- **Function module group checks.** A group activation (`ActivateObjects`, `HandlerWrite` `activate` with
  `objects`) and `GetWhereUsed` with several `GROUP|FM` targets check, before anything else, that
  each function module is in the group its reference names, from the module's metadata. Two or
  more modules have their metadata reads in one envelope (in envelopes of at most the parts per
  envelope); the answer is the one read one after
  another: the first failure in the references' order. A module that does not exist is its own
  `404` part beside the other modules' `200`s, answered as SAP's `404` with its key, as before.
  Every module of an envelope is read, also after a failure in it; no later envelope is sent after
  one, and the refusal says so ("only function module metadata was read"). One module is its one
  request.
- **`GetEnhancements`.** An object of no known `object_type` is probed as a class, a program and an
  include, by their metadata. With `objects` naming two or more objects (two spellings of one name
  and type are one), every probe of every such object goes in one envelope (in envelopes of at most the parts per
  envelope), and each object's kind
  is decided over those answers as the sequential version decides it: a `404` part means not that
  kind; a probe the decision does not reach (the program probe of a class) decides nothing, a
  `401` there included; a `401` on a probe the decision reaches ends the list there, as the
  sequential version ends it. Then every object's enhancements; with `include_nested`, an object's
  includes root only after its enhancements answered, in the next envelope. Each nested include
  uses its listing program's context, and the same include can be read in both programs' contexts.
  A phase left with one
  object's reads sends them as single requests, and one object — `object_name`, or `objects`
  naming one — is read as the sequential version reads it (an implementation choice).
- **`GetObjectsList`.** Pass 1 reads the node structures in envelopes, level by level, without
  descriptions — one parent included; at medium and full, pass 2 reads each object's own metadata
  in a second batch (rule 2). A metadata read SAP refused with any status but `401` (a `404`, a
  `403`, a `500`) is that object's: it stays in the list with SAP's status and message
  (`metadata_error`, `METADATA_ERROR` at full), the others are read and answered, and the answer
  counts such objects at every `detail` (`# refused` at terse, `refused_objects` at medium and
  full) — on both paths alike. A `401`, a credential refusal and a failed envelope still end the
  call.
- **`GetObjectInfo`: the structure first, the descriptions second.** The structure comes back
  first, each node structure sent as its own request whatever `include_descriptions` says (rule 2:
  node structures cross-talk inside an envelope). `include_descriptions: false` (the default) reads no
  object metadata; the enrichment (`enrich`, on by default) still runs its searches, one per node,
  in an envelope. With `include_descriptions: true` the server also runs the metadata phase itself:
  every leaf's metadata, in envelopes (the second phase of rule 2: metadata reads do not
  conflict), and each leaf's
  description is its metadata's. The sequential version reads the same metadata, one request
  each, so both paths answer from one source. A leaf whose metadata read SAP refused — a `401`
  included — has no description, and the call answers, on both paths.
- **`SearchSource`.** Several targets' rounds go in envelopes; without `max_hits` a single target,
  and any phase of one read (one mask's quickSearch, a walk level of one node structure, a round of
  one source read), goes as single requests (an implementation choice). With `max_hits` a round
  holds one or several targets, and two or more reads of it go in envelopes (below).
- **At most 100 parts in an envelope, by default.** Large envelopes load the system, so the
  server keeps every envelope at most 100 parts (since 2026-12-29; before, a phase's
  independent reads went in one envelope of any size). The consumer may set another bound:
  `--batch-parts-per-envelope=<parts>` (`MCP_BATCH_PARTS_PER_ENVELOPE`, YAML
  `batch.partsPerEnvelope`; a positive whole number; an embedder's `partsPerEnvelope` option).
  This packs; it refuses nothing. It applies to every phase, in one place (`runPhaseOutcome` /
  `runPhase`, `src/lib/batch/phases.ts`), to a batch end and to `ExecuteReadEnvelope`, and it
  counts **parts** — the requests in the envelope. Every read of the phase runs once and records its requests, nothing
  sent; the recorded parts are planned in consecutive envelopes of at most that many parts,
  balanced (`packByParts`: 302 one-request reads at 300 are 151 and 151, never 300 and 2), each
  read's parts together — one that does not fit starts the next envelope — and the plan's part
  counts are checked before the first envelope is sent (`checkedEnvelopes`): a read that needs more
  parts than the bound is answered an error naming both numbers — "a read of this step needs N
  parts in one ADT batch envelope, more than the B parts per envelope set" — and nothing of the
  phase is sent. The envelopes then go one after another, each read handed its own answers.
- **A failed envelope is answered as SAP answered it.** An envelope SAP refuses or fails is every
  part's failure, as it came, and the call answers that; with a bound, an envelope that failed or
  met a credential refusal ends the phase: no later envelope is sent, and the reads it would have
  carried answer that same failure, as one envelope holding them all would have. A part SAP
  answered `401` — in the envelope or in its format-correction envelope — and a correction envelope
  that failed end the phase the same way, `GetEnhancements` included. The group checks also stop
  after an envelope holding a failure (the first failure is the answer). **The exception is
  `GetObjectInfo`'s metadata phase** (`include_descriptions: true`): a failed metadata read — a part
  SAP refused, or a whole envelope that failed — gives those leaves no description and the call
  still answers, the next envelope sent; only a credential refusal ends it. **And the sources
  `SearchSource` reads**: an envelope SAP answered with a `500` (a dump over one of its sources) has
  its sources asked again by themselves, as many at once as `--requests-in-flight` allows (one by
  default), and the later envelopes are sent: the sources SAP answers are searched, the one it
  dumps on is named as not read.
- **`SearchSource` and `max_hits`.** Without `max_hits` every target is read and every hit
  answered: every target's round goes in one phase (in envelopes of at most the bound). With
  `max_hits` the targets are read in rounds. With the consumer's bound
  (`--batch-parts-per-envelope`) every round is that many targets. Without one the rounds grow
  (each still sent in envelopes of at most the default 100 parts):
  the first reads as many targets as `--requests-in-flight` says (one when it is not given, and
  over RFC), and each round that does not reach `max_hits` is followed by one twice as large. The
  hits are counted after each envelope,
  one count for all targets. Once they reach `max_hits` no new target is read; only what targets
  earlier in walk order still miss is read, because their hits come first (with
  `max_hits_per_object` also the rest of the target that reached the limit, so that
  `truncated.by_object_cap` is known). The answer is the first `max_hits` hits in walk order.
  A round reads objects past the limit too, so a credential refusal or a failed envelope there
  fails the call, although the hits before it would have been enough. SAP's own envelope limit is
  not measured.
- **`SearchSource` lists its packages first.** The packages a mask finds and their subpackages are
  all listed before the first source is read, so `max_hits` does not shorten that part. Each
  package is asked once per call, and only for the object types searched. Narrow a wide mask, or
  run the search with `background: true`.
- **A large envelope of package lists costs more per part.** Measured on one on-premise system
  (2026-12-19; the last row 2026-12-16): the same 5,404 package list reads (node structures),
  sent with different `--batch-parts-per-envelope`.

  | Bound | Parts in an envelope, about | SAP time for all 5,404 | Per part |
  |-------|-----------------------------|------------------------|----------|
  | 100 | 98 | 78 s | 14 ms |
  | 500 | 492 | 122 s | 23 ms |
  | 1000 | 901 | 187 s | 35 ms |
  | none | 5,404 | 1,226 s | 227 ms |

  Bound 100 was measured twice (76 s and 78 s; the second is shown), the others once. For about
  25 s another measurement ran beside the end of the bound 1000 run and the start of the first
  bound 100 run. Other systems and other reads may differ: source reads did not show
  this on the same system (about 9,100 in one envelope took 106 s).
- **Descriptions are never taken from a batched node structure.** Inside an envelope a node
  structure part can carry another part's `DESCRIPTION` (measured, 2026-10-18). The package
  listings with `include_descriptions: true` send each node structure as its own request and take
  each object's description from it; `GetObjectInfo` and `GetObjectsList` take each object's
  from its metadata, in the second phase (above).
- **Single requests: as many at once as the consumer sets, over RFC one at a time.** Where a tool
  reads single requests — the package listings with `include_descriptions: true` and
  `GetObjectInfo`'s structure, whatever its options, and `SearchSource` without a communication
  batch — it keeps one request in flight unless the consumer sets more with
  `--requests-in-flight=<requests>` (`MCP_REQUESTS_IN_FLIGHT`, YAML `requests.inFlight`); 24.2.2
  and earlier kept 8. On the single-request path, `SearchSource` uses that concurrency with
  `max_hits` too; the growing rounds above are the batched path's only. Once the shared limit is reached, targets already in flight finish and
  no new target starts. The answer keeps the first hits in walk order. An RFC connection
  gets one at a time whatever is set
  (`readsInFlight`, `src/lib/connectionKind.ts`), a batch connection or another view over it
  included: an RFC connection is one ABAP session, and reads sent to it in parallel were lost
  without an error (measured on premise, 2026-09-26, `SearchSource`). The others over RFC are
  unit-tested only.
- **An envelope that fails as a whole** is every read's failure in it: the answer is the one the
  sequential reads give with those reads failed, each naming the envelope's request. An envelope
  whose own request answered `404` once the endpoint is known served is such a failure, never each
  part's "not found" (`GetEnhancements` reports its probes refused, not the object missing). A
  credential refusal ends the call as it came. A destination with no communication batch reads one
  after another, as before.
- **A credential refusal in a list reports the first one in object order.** Where two objects of a
  list meet a credential refusal on different reads, the call answers the refusal of the first
  object in the list, which may not be the read the sequential version would have sent first. A
  credential refusal stops everything anyway; the answer names one of them (accepted by the
  owner).

A part's `404` beside other parts' `200`s is that part's answer: measured (see "The phases,
measured" above, and adt-clients' `docs/usage/BATCH.md`). The function module metadata reads and
the `GetEnhancements` probes in one envelope are pinned by unit tests only
(`src/__tests__/unit/batch/moduleGroupChecks.test.ts`, `includeTrees.test.ts`); they are not yet
measured on a system.

## A system without the communication batch

The tools that read several independent things inside one call (the package walks,
`GetObjectInfo`, `SearchSource`, `GetStructuresList`, `GetEnhancements`,
`DescribeByList`, `GetWhereUsed`, `RuntimeListFeeds`, and the function module group checks of a
group activation — `ActivateObjects`, `HandlerWrite` `activate` with `objects`)
send them in envelopes to `/sap/bc/adt/communication/batch`.
Whether a destination has that endpoint is learned only from the outer status of its first
envelope: `2xx` means served, for good; `404` means not served, and from then on that
destination's reads run sequentially, one request after another. Any other status decides
nothing, and an inner part's status is that item's answer, never a verdict.

Measured 2026-10-18 on the system (`src/__tests__/integration/batch/noCommunicationBatch.test.ts`,
one `GetObjectInfo` of a package, one tier, no enrichment): the first envelope's outer status was
`202`; the destination was marked served, and a second call on it sent its reads in envelopes
again. The system serves the communication batch, so the not-served branch (an outer `404`, the
destination marked, the reads sequential) is shown by the unit tests only
(`src/__tests__/unit/batch/availability.test.ts`), not measured.

### `GetWhereUsed`'s objects cache after a credential refusal

`GetWhereUsed` with `objects` keeps each object it answers in the objects cache that
`GetObjectNodeFromCache` reads. A call that ends on a credential refusal keeps what it answered
before the refusal, and the two versions answer a different amount before it:

- Without the batch, each object is answered, and cached, before the next one is read; the
  objects before the refused read are in the cache.
- In envelopes, a refusal in the last phase still caches the objects before the refused one.
  A refusal in an earlier phase — with a type filter, a scope read answered `401` — ends the call
  before the scoped searches are sent, so the objects whose scope was already answered get no
  where-used answer and are not cached; a refusal thrown for a whole envelope caches nothing from
  that phase.

A call that ends without a refusal caches the same objects on both versions.

### Request headers and a request answered `406` or `415`

The server sends every request of the adt-clients members that take an `Accept` and
`Content-Type` pair (adt-clients 36: create, update, delete, check, activate, the deletion check,
the where-used, node structure and virtual folder reads, the data previews, the transport
actions, the debugger's requests, the trace scheduling, abapGit's link and pull) with a pair of
its own: one default pair per member and object type — the pair adt-clients 35 sent, completed
where it sent one header or none — and a corrected pair once the system named another.

A request SAP answers `415` naming a type is sent once more with it as the `Content-Type` (the
`Accept` as sent), whatever its method: SAP refused the body before using it. A `GET` or `HEAD`
SAP answers `406` naming the types it serves is sent once more with them as the `Accept` (the
`Content-Type` as sent). A `406` to any other method — a create, a change, a delete — or to a
request whose method the failure does not carry is **not** sent again (since 26.5.1): SAP has
usually run it, and the `406` is the call's answer. The method is read from the failure itself
(adt-clients 49.1.1 carries the request on every failure, a batch part's included), never
guessed. In every case the corrected pair is kept for that system and member —
the system the destination points at, whatever the credentials: two destinations to the same
system share it — and sent from then on, in an envelope and outside one. It is kept in memory
for the process and replaced when a later `406`/`415` corrects it again. A `406`/`415` that names
no type, or names what was sent, is the request's answer; the second request's answer is the
call's answer.

In the tools above that read in envelopes, the correction is the phase's: right after a phase's
envelope answers, before any answer is read, the requests SAP answered `406`/`415` that the table
above resends go in one more envelope — only those requests, each sent again by its member with the
corrected pair; the others keep their answer, their corrected pair remembered. One round:
what that envelope answers is the request's answer. A read without a header pair (a search, a
source or metadata read) is sent as it is, and its `406` is its answer: `DescribeByList` answers an
object whose typed search is refused `406` with that search's error, and searches without the
type only after an empty or otherwise failed typed search.

The correction is the server's, around the member calls, so it applies on whatever connection
the server is given — an embedder's injected one included.

`HandlerBatch` `end` corrects nothing: a recorded call's `406`/`415` is its answer (see "Credentials and
failures").

The members, their default pairs and the correction in full:
[Request headers](../architecture/REQUEST_HEADERS.md).

## Over Streamable HTTP

Every HTTP request is an MCP session of its own, served by a pooled server instance. A batch is
state, so it lives in a long session: open one with `SessionOpen` (compact `HandlerSession`
`action: 'open'`) first — `HandlerBatch` `begin` without its `state_handle` is refused
`long_session_required`, nothing sent (since 26.5.1; before, `begin` held an instance of its own).
Send the `state_handle` as the `state_handle` argument on every call of the batch,
`HandlerBatch` `end` and `HandlerBatch` `answers` included — every tool of the Streamable HTTP binaries declares that
optional argument — or, from a client that sets headers, in the `x-mcp-state-handle` request
header: the pool routes the call to the instance that holds the batch, one request at a time, in
the order they arrive. A call without the handle reaches no long session and no batch. A tool call whose handle the pool does not know — one
that never existed, or whose state ended — is answered `state is not available` by the pool itself,
before any instance is made and with nothing logged on; a JSON-RPC array holding a tool call is
answered the same, one such answer per request in it that has an `id` (an array whose tool call
carries a `state_handle` argument is answered `400`: "a JSON-RPC batch cannot carry
state_handle"). When both the header and the argument are sent, the header wins. The handle is
a bearer secret: whoever holds it reaches the batch. A client that leaves during `HandlerBatch` `end` does
not stop it: the map is kept for the next `HandlerBatch` `answers` with the handle.

**Batches inside a long session.** A long session (`SessionOpen`; compact `HandlerSession`
`action: 'open'`) keeps one instance and its SAP session across calls, and its `state_handle` is
the instance's: `HandlerBatch` `begin` on it answers that same handle, and the phases (lock, write, unlock)
all run on that one SAP session. The session tools run at once and are never recorded, in a
communication batch and in a debugger batch alike: `SessionOpen` leaves an open batch open;
`SessionClose` closes the instance, which drops an open batch and its answers with nothing sent
and logs off the SAP session (which releases its locks); its answer names what was held
(`"batch": true`). On stdio nothing is needed: the batch is the process's.

## In a script

A script run has envelopes and batches of its own, under the same rules, table and refusals
(since 26.6.0). They are not the model's: neither reaches the other's, nor does another run or a
sub-run. `--batch-open-envelopes` bounds each run by itself.

- **Core**: an envelope belongs to the run and is named by its handle on any session key. It is sent
  on the key of its execute call; several, executed on different keys, go out side by side.
- **Compact**: batch mode is the state of one session key: `begin` on a key records the calls made
  on that key alone, and `end` and `answers` are called on it too.
- What is open when the run ends is let go, nothing sent. No `state_handle` is answered or taken:
  the run is the session.
- The debugger batch is not a script's.

See [Script runs](SCRIPT_RUNS.md#many-reads-in-one-request).

## Credentials and failures

`HandlerBatch` `end` sends on the instance's connection as it is at that moment, with the credential in
force then; it holds that connection for the whole send. A credential refusal — refused before
SAP was asked, or SAP's `401` the credential could not renew — ends `HandlerBatch` `end` and reaches the
caller as it came; there is no map, and every number read answers the same refusal. If
`HandlerBatch` `end` fails before anything is sent (taking the connection, the system lookup), batch mode
ends too, there is no map, and every number read answers that failure.

A part SAP answered `401`, `406` or `415` is that call's answer, as any other failure: in batch
mode nothing recorded is corrected and sent again.

## Raw parts

With `--batch-keep-raw-parts` (`MCP_BATCH_KEEP_RAW_PARTS`, YAML `batch.keepRawParts`; default
off) each answer also carries SAP's raw parts of its call's requests, in the order sent:
`{ status, status_text, headers, body }`, `body` `""` when a part had none. A number of a batch
whose `HandlerBatch` `end` failed answers that error alone, with no raw part.

## Which calls are recorded

A call refused by the access restrictions ([Access restrictions](ACCESS_RESTRICTIONS.md)) is
refused when it is recorded, before anything else: it takes no number. A package-tree read the
check makes is sent on the instance's connection at once, not recorded. `HandlerRead`
`part: 'draft'` is recorded: each part's three version reads go into the envelope,
and a `$batch` part keeps its `ETag` (measured).

The data tool (compact `HandlerGetData`) is recorded as listed below where it is served: only by
a binary started with `--enable-data-tools`.

The transport creates are recorded with their own chain: `HandlerTransport` `create_request`
and `create_task` type the task from the create's answer, that step in a later envelope of the
same `HandlerBatch` `end`. So is `HandlerTest` `syntax` of a function module: the check is built
from the module's metadata, read first.

<!-- batch-handlers:start -->

136 entries, rendered from `tools/batch-handlers.json`. A tool that is not listed is refused in batch mode. A set serves an entry when it serves the tool.

### Compact sets (`mcp-abap-adt-compact`, `-compact-http`; with `--set ro` the reads)

| Tool | Recorded | Sends |
|---|---|---|
| `HandlerFeed` | when action is view | GET /sap/bc/adt/runtime/dump/{id} (the view asked), or a Gateway error's own document GET /sap/bc/adt/gw/errorlog/{kind}/{opid} |
| `HandlerFeed` | when action is list and feed_type is any value but gateway_errors | GET /sap/bc/adt/runtime/dumps (feed_type system_messages: /sap/bc/adt/runtime/systemmessages) with $top (1 to 100), to, from and the dump filters: one page, SAP's next link answered as next_to |
| `HandlerFeed` | when action is list and feed_type is gateway_errors and from is absent and to is absent | feed_type gateway_errors without from and to: GET /sap/bc/adt/gw/errorlog with $top (1 to 100), one page; with from or to the log tables may be read after the feed's answer, so it is not an entry |
| `HandlerGetData` | every call | POST /sap/bc/adt/datapreview/freestyle with sql_query, or with SELECT * FROM object_name, as the body |
| `HandlerRead` | when part is source (absent reads as source) and object_type is one of TRANSPORT, TABLE, STRUCTURE, DDL, SERVICE_DEFINITION, SERVICE_BINDING, CLASS, PROGRAM, INCLUDE, TYPE_GROUP, ADOBE_FORM, INTERFACE, FUNCTION_GROUP, BEHAVIOR_DEFINITION, BEHAVIOR_IMPLEMENTATION, METADATA_EXTENSION, CLASS_TEXT_ELEMENTS | one request: GET the type's source (as the full set's Get<Type>, part source) |
| `HandlerRead` | when part is metadata (absent reads as metadata for PACKAGE, DOMAIN, DATA_ELEMENT, TABLE_TYPE, MESSAGE_CLASS, MESSAGE_CLASS_MESSAGE) and object_type is one of PACKAGE, DOMAIN, DATA_ELEMENT, FUNCTION_GROUP, TABLE, STRUCTURE, DDL, SERVICE_DEFINITION, SERVICE_BINDING, CLASS, PROGRAM, INCLUDE, TYPE_GROUP, ADOBE_FORM, INTERFACE, FUNCTION_MODULE, BEHAVIOR_DEFINITION, BEHAVIOR_IMPLEMENTATION, METADATA_EXTENSION, TABLE_TYPE, MESSAGE_CLASS, MESSAGE_CLASS_MESSAGE, TRANSPORT and a FUNCTION_MODULE, if read, is named with parent_name | one request: GET the type's metadata document (as the full set's Get<Type>, part metadata); FUNCTION_MODULE at the group its arguments name |
| `HandlerRead` | when part is action_log and object_type is TRANSPORT | one request: GET the action log of a transport request or task (as the full set's ReadTransportActionLog) |
| `HandlerRead` | when part is object_structure | GET /sap/bc/adt/repository/objectstructure?objecttype=…&objectname=… |
| `HandlerRead` | when part is draft and a FUNCTION_MODULE, if read, is named with parent_name | as the full set's draft read: for each part of the object, GET its source or metadata ?version=active, ?version=inactive and ?version=workingArea, all sent together |
| `HandlerRead` | when the call reads a table's or a structure's components | GET the object's element info (as the full set's GetDdicFields), then the same of each structure a field is typed by; each step in a later envelope |
| `HandlerRead` | when object_type is RUNTIME_PROFILE | traces: GET /sap/bc/adt/runtime/traces/abaptraces; hitlist, statements, db_accesses: GET …/runtime/traces/abaptraces/{id}/hitlist, /statements or /dbAccesses (mode analyze: summarised locally) |
| `HandlerRead` | when part is versions and object_type is any value but FUNCTION_MODULE, ENHANCEMENT_IMPLEMENTATION | one request: GET the object's version feed; function modules and enhancements can need dependent requests |
| `HandlerRead` | when part is one of version_source, version_diff and object_type is any value but DOMAIN, DATA_ELEMENT, TABLE_TYPE | GET of the object's version feed (a function module's metadata before it), then, in a later envelope, GET of the version named, or of the two compared, sent together |
| `HandlerRead` | when part is metadata (absent reads as metadata for CHECK_VARIANT) and object_type is CHECK_VARIANT | a check variant: GET /sap/bc/adt/atc/checkvariants/{name}?version=…; when SAP answers that nothing is there POST /sap/bc/adt/datapreview/freestyle, the classic variant's tables; each step in a later envelope |
| `HandlerRead` | when part is outline | outline: GET …/objectstructure, after the metadata read its URL is built from where the object needs one (a class needs none: one request, measured 2026-12-29); each step in a later envelope |
| `HandlerRead` | when part is elements | elements: GET …/objectstructure, then GET of the source (or its ranges) the elements named in it are read from; each step in a later envelope |
| `HandlerRead` | when part is enhancements | enhancements: GET …/source/main/enhancements/elements, then the reads its answer names (includes, implementations); each step in a later envelope |
| `HandlerRead` | when part is versions and object_type is one of FUNCTION_MODULE, ENHANCEMENT_IMPLEMENTATION | versions of a function module: GET of its metadata (naming its group), then GET of the version feed built from it; of an enhancement implementation, GET of its version feed and the reads its answer names; each step in a later envelope |
| `HandlerRun` | when action is one of run, schedule and profiler_id is absent | schedule: POST /sap/bc/adt/runtime/traces/abaptraces/parameters: schedules a trace and answers its profiler_id; run: POST /sap/bc/adt/oo/classrun/{name} or /sap/bc/adt/programs/programrun/{name} |
| `HandlerRun` | when action is run and profiler_id is given | run under a trace: POST /sap/bc/adt/oo/classrun/{name}?profilerId={profiler_id} or /sap/bc/adt/programs/programrun/{name}?profilerId={profiler_id}, then GET /sap/bc/adt/runtime/traces/abaptraces for the trace it wrote, in a later envelope |
| `HandlerRun` | when action is unit_run and runner is sync | unit_run: POST /sap/bc/adt/abapunit/testruns: runs every test class of each container named and answers the finished result |
| `HandlerRun` | when action is unit_run and runner is async (absent reads as async) | unit_run: POST /sap/bc/adt/abapunit/runs: starts the run and answers its id; the result is read with unit_status / unit_result |
| `HandlerRun` | when action is atc_run | atc_run: GET /sap/bc/adt/atc/customizing (the check variant), POST /sap/bc/adt/atc/worklists, then POST /sap/bc/adt/atc/runs of that worklist; each step in a later envelope |
| `HandlerSearch` | when action is one of inactive_objects, adt_types | one request: GET inactive objects or the repository type list, as selected |
| `HandlerSearch` | when action is browse | browse: POST /sap/bc/adt/repository/informationsystem/virtualfolders/contents |
| `HandlerSearch` | when action is search_object | search_object: GET /sap/bc/adt/repository/informationsystem/search?operation=quickSearch&query=…&maxResults=…[&objectType=…] |
| `HandlerSearch` | when action is where_used and objects is absent and enable_all_types is any value but true and enable_only_types is absent and disable_types is absent and in_object is absent and object_identifiers is absent and object_type is any value but FUGR/FF, function, functionmodule, function_module, func | where_used of one object without a type filter and without in_object: POST /sap/bc/adt/repository/informationsystem/usageReferences?uri=… with the default scope; with in_object its code lines are read with the identifiers that answer returns, and with object_identifiers a usage that came without a line is asked again alone, so neither is an entry |
| `HandlerSearch` | when action is search_source | search_source: GET of the objects named (and the includes their structure names), then GET of each source searched; each step in a later envelope |
| `HandlerSearch` | when action is where_used and objects is absent and enable_only_types is absent and disable_types is absent and in_object is absent and object_identifiers is absent | where_used of one object: of a function module GET of its metadata (naming its group) first, with enable_all_types POST of the scope read first; then POST /sap/bc/adt/repository/informationsystem/usageReferences built from that answer; each step in a later envelope |
| `HandlerTest` | when action is unit_status | unit_status: GET /sap/bc/adt/abapunit/runs/{id}?withLongPolling=true |
| `HandlerTest` | when action is cds_status | cds_status: GET /sap/bc/adt/abapunit/runs/{id}?withLongPolling=true |
| `HandlerTest` | when action is unit_result and run_id is given | unit_result: GET /sap/bc/adt/abapunit/results/{run_id}[?withNavigationUris=false] |
| `HandlerTest` | when action is cds_result and run_id is given | cds_result: GET /sap/bc/adt/abapunit/results/{run_id}[?withNavigationUris=false] |
| `HandlerTest` | when action is syntax and object_type is any value but FUNCTION_MODULE | syntax: POST /sap/bc/adt/checkruns?reporters=abapCheckRun for the one object (/checkruns for a package) |
| `HandlerTest` | when action is syntax and object_type is FUNCTION_MODULE | syntax of a function module: GET of its metadata (naming its group), then POST /sap/bc/adt/checkruns?reporters=abapCheckRun built from it; each step in a later envelope |
| `HandlerTest` | when action is atc_status | atc_status: GET /sap/bc/adt/atc/runs/{id} |
| `HandlerTest` | when action is atc_findings | atc_findings: GET /sap/bc/adt/atc/worklists/{id}?includeExemptedFindings=false, then for a finding SAP placed in a class method GET /sap/bc/adt/oo/classes/{name}/objectstructure once per class (#496); each step in a later envelope |
| `HandlerTest` | when action is atc_results | atc_results: GET /sap/bc/adt/atc/results?createdBy={user}[&centralResult=true][&ageMin=N][&ageMax=N] |
| `HandlerTest` | when action is atc_result | atc_result: GET /sap/bc/adt/atc/results/{displayId}; with findings, POST /sap/bc/adt/atc/worklists, PUT /sap/bc/adt/atc/result/worklist/{worklistId}/{displayId}, GET /sap/bc/adt/atc/worklists/{worklistId}, and when its findings are not the result's GET /sap/bc/adt/atc/worklists/{worklistId}/{objectSetName} (the set of kind ALL) (#497); then for a finding SAP placed in a class method GET /sap/bc/adt/oo/classes/{name}/objectstructure once per class (#496); each step in a later envelope |
| `HandlerTest` | when action is atc_customizing | atc_customizing: GET /sap/bc/adt/atc/customizing |
| `HandlerTest` | when action is atc_variants | atc_variants: GET /sap/bc/adt/atc/variants?name={name}[&maxItemCount=N] |
| `HandlerTest` | when action is atc_checks | atc_checks: GET /sap/bc/adt/atc/checkvariants/formtemplate; with check_names then GET /sap/bc/adt/atc/checkvariants/formtemplate?test={check} for each named check that has parameters; each step in a later envelope |
| `HandlerTransport` | when action is create_request | create_request: POST /sap/bc/adt/cts/transportrequests, then GET of the request by the number its answer names (its first task), then, for a task type other than the default, PUT /sap/bc/adt/cts/transportrequests/{task} with that type; each step in a later envelope |
| `HandlerTransport` | when action is create_task | create_task: POST /sap/bc/adt/cts/transportrequests/{number}/tasks, then, for a task type other than the default, PUT /sap/bc/adt/cts/transportrequests/{task} of the task its answer names, with that type; each step in a later envelope |
| `HandlerTransport` | when action is one of add_object, remove_object | PUT /sap/bc/adt/cts/transportrequests/{number} with the one object added or removed |
| `HandlerTransport` | when action is move_objects | POST /sap/bc/adt/cts/transportrequests/{number}/moveobjects with all the objects given |
| `HandlerTransport` | when action is sort_and_compress | POST /sap/bc/adt/cts/transportrequests/{number}/sortandcompress |
| `HandlerWrite` | when action is binding_types | GET /sap/bc/adt/businessservices/bindings/bindingtypes |
| `HandlerWrite` | when action is create and object_type is one of DOMAIN, DATA_ELEMENT, TABLE, STRUCTURE, DDL, SERVICE_DEFINITION, SERVICE_BINDING, CLASS, PROGRAM, INTERFACE, FUNCTION_GROUP, FUNCTION_MODULE, BEHAVIOR_DEFINITION, BEHAVIOR_IMPLEMENTATION, METADATA_EXTENSION, INCLUDE, TYPE_GROUP, ADOBE_FORM, TABLE_TYPE, MESSAGE_CLASS, CDS_UNIT_TEST | POST the create request of the type's create() alone ({collection uri}[?corrNr=…]) — no validate, lock, write, unlock, check or activate |
| `HandlerWrite` | when action is create and object_type is PACKAGE and the connection is HTTP | POST /sap/bc/adt/packages[?corrNr=…], the package create alone; over RFC a package is created in an ABAP session of its own, outside the batch |
| `HandlerWrite` | when action is lock and object_type is one of CLASS, PROGRAM, INTERFACE, FUNCTION_GROUP, TABLE, STRUCTURE, DDL, DOMAIN, DATA_ELEMENT, BEHAVIOR_DEFINITION, BEHAVIOR_IMPLEMENTATION, METADATA_EXTENSION, SERVICE_DEFINITION, SERVICE_BINDING, INCLUDE, TYPE_GROUP, ADOBE_FORM, CHECK_VARIANT, TABLE_TYPE, TABLE_SETTINGS, PROGRAM_TEXT_ELEMENTS, FUNCTION_GROUP_TEXT_ELEMENTS, CLASS_TEXT_ELEMENTS | POST {object uri}?_action=LOCK&accessMode=MODIFY, stateful |
| `HandlerWrite` | when action is lock and object_type is PACKAGE and the connection is HTTP | POST /sap/bc/adt/packages/{name}?_action=LOCK&accessMode=MODIFY, stateful; over RFC the package lock is held in an ABAP session of its own, outside the batch |
| `HandlerWrite` | when action is unlock and object_type is one of CLASS, PROGRAM, INTERFACE, FUNCTION_GROUP, TABLE, STRUCTURE, DDL, DOMAIN, DATA_ELEMENT, BEHAVIOR_DEFINITION, BEHAVIOR_IMPLEMENTATION, METADATA_EXTENSION, SERVICE_DEFINITION, SERVICE_BINDING, INCLUDE, TYPE_GROUP, ADOBE_FORM, CHECK_VARIANT, TABLE_TYPE, TABLE_SETTINGS, PROGRAM_TEXT_ELEMENTS, FUNCTION_GROUP_TEXT_ELEMENTS, CLASS_TEXT_ELEMENTS and lock_handle is given | POST {object uri}?_action=UNLOCK&lockHandle=…, stateful |
| `HandlerWrite` | when action is unlock and object_type is PACKAGE and lock_handle is given and the connection is HTTP | POST /sap/bc/adt/packages/{name}?_action=UNLOCK&lockHandle=…, stateful; over RFC the package lock is held in an ABAP session of its own, outside the batch |
| `HandlerWrite` | when action is update and lock_handle is given and object_type is one of DOMAIN, DATA_ELEMENT, FUNCTION_GROUP, TABLE, STRUCTURE, DDL, SERVICE_DEFINITION, SERVICE_BINDING, CLASS, CDS_UNIT_TEST, PROGRAM, INTERFACE, BEHAVIOR_DEFINITION, BEHAVIOR_IMPLEMENTATION, METADATA_EXTENSION, INCLUDE, TYPE_GROUP, TABLE_TYPE, CLASS_TEXT_ELEMENTS | one request under the lock_handle given: PUT of the source, the class include or the metadata document as given ({object uri}…?lockHandle=…[&corrNr=…]); for SERVICE_BINDING its publication request |
| `HandlerWrite` | when action is update and lock_handle is given and object_type is PACKAGE and the connection is HTTP | PUT /sap/bc/adt/packages/{name}?lockHandle=…[&corrNr=…], the metadata document as given; over RFC the package lock is held in an ABAP session of its own, outside the batch |
| `HandlerWrite` | when action is delete and object_type is one of PACKAGE, DOMAIN, DATA_ELEMENT, TABLE, STRUCTURE, DDL, SERVICE_DEFINITION, SERVICE_BINDING, CLASS, CDS_UNIT_TEST, PROGRAM, INTERFACE, FUNCTION_GROUP, BEHAVIOR_DEFINITION, BEHAVIOR_IMPLEMENTATION, METADATA_EXTENSION, INCLUDE, TABLE_TYPE | the deletion request alone: POST /sap/bc/adt/deletion/delete (a metadata extension: DELETE /sap/bc/adt/ddic/ddlx/sources/{name}[?corrNr=…]) |
| `HandlerWrite` | when action is delete and lock_handle is given and object_type is CLASS and include is given | PUT of empty content to the class include under the lock_handle given ({class uri}/includes/{include}?lockHandle=…[&corrNr=…]) |
| `HandlerWrite` | when action is delete and lock_handle is given and object_type is TYPE_GROUP | DELETE /sap/bc/adt/ddic/typegroups/{name}?lockHandle=…[&corrNr=…], the type group under the lock_handle given |
| `HandlerWrite` | when action is delete and lock_handle is given and object_type is ADOBE_FORM | DELETE /sap/bc/adt/formobjects/sfpf5f/{name}?lockHandle=…[&corrNr=…], the Adobe form under the lock_handle given |
| `HandlerWrite` | when action is update and lock_handle is given and object_type is ADOBE_FORM and part is metadata | GET the repository search of the form's name, which tells a classic form (refused, nothing written), then PUT /sap/bc/adt/formobjects/sfpf5f/{name}?lockHandle=…[&corrNr=…], the Adobe form's metadata document as given; each step in a later envelope (its layout and data provider are a write and its read-back each) |
| `HandlerWrite` | when action is activate and objects is absent and object_adt_type is absent and object_type is one of DOMAIN, DATA_ELEMENT, TABLE, STRUCTURE, DDL, CLASS, PROGRAM, INTERFACE, FUNCTION_GROUP, BEHAVIOR_DEFINITION, METADATA_EXTENSION, BEHAVIOR_IMPLEMENTATION, CLASS_TEXT_ELEMENTS | POST /sap/bc/adt/activation?method=activate&preauditRequested=true for the one object (a type the per-object activation maps, or a class's text elements), then GET /sap/bc/adt/activation/inactiveobjects; each step in a later envelope |
| `HandlerWrite` | when action is activate and objects is given and the object_adt_type of every objects item is any value but FUGR/FF, function, functionmodule, function_module, func | POST /sap/bc/adt/activation/runs?method=activate&preauditRequested=… for the objects listed, answering { run_id } (one object of a type the per-object activation maps, or parts of one class alone, its text elements among them: POST /sap/bc/adt/activation?method=activate, then GET /sap/bc/adt/activation/inactiveobjects); a part of a class among them: GET /sap/bc/adt/activation/inactiveobjects first; each step in a later envelope |
| `HandlerWrite` | when action is activate and objects is absent and object_adt_type is given and object_adt_type is any value but FUGR/FF, function, functionmodule, function_module, func | POST /sap/bc/adt/activation/runs?method=activate&preauditRequested=… for the one object, answering { run_id } (a code the per-object activation maps, or a part or the text elements of a class: POST /sap/bc/adt/activation?method=activate, then GET /sap/bc/adt/activation/inactiveobjects); a part of a class: GET /sap/bc/adt/activation/inactiveobjects first; each step in a later envelope |
| `HandlerWrite` | when action is activate and objects is absent and object_adt_type is absent and object_type is one of PACKAGE, SERVICE_DEFINITION, SERVICE_BINDING, INCLUDE, TYPE_GROUP, ADOBE_FORM, CHECK_VARIANT, TABLE_TYPE, PROGRAM_TEXT_ELEMENTS, FUNCTION_GROUP_TEXT_ELEMENTS | POST /sap/bc/adt/activation/runs?method=activate&preauditRequested=true for the one object, answering { run_id } (PROGRAM_TEXT_ELEMENTS on premise only) |
| `HandlerWrite` | when action is delete_check and object_type is any value but FUNCTION_MODULE | POST /sap/bc/adt/deletion/check for the one object |
| `HandlerWrite` | when action is validate | POST the type's validation endpoint (…/validation?objname=…, /cts/transportchecks for a service binding) |
| `HandlerWrite` | when action is activation_status and run_id is given | GET /sap/bc/adt/activation/runs/{run_id}; with with_long_polling true, GET /sap/bc/adt/activation/runs/{run_id}?withLongPolling=true, which SAP holds until the run ends |
| `HandlerWrite` | when action is activation_results and run_id is given | GET /sap/bc/adt/activation/results/{run_id} |
| `HandlerWrite` | when action is create and object_type is MESSAGE_CLASS_MESSAGE | create of a message: GET of its class's document, POST ?_action=LOCK, PUT of the document with the message added under that lock, POST ?_action=UNLOCK; each step in a later envelope |
| `HandlerWrite` | when action is update and lock_handle is absent and object_type is one of MESSAGE_CLASS, MESSAGE_CLASS_MESSAGE | update of a message class or a message: GET of the document, POST ?_action=LOCK, PUT of the patched document under that lock, POST ?_action=UNLOCK; each step in a later envelope |
| `HandlerWrite` | when action is one of activate, delete_check, delete and objects is absent and object_adt_type is absent and object_type is FUNCTION_MODULE | activate, delete_check or delete of a function module: GET of its metadata (naming its group), then POST of the activation run, the deletion check or the deletion; each step in a later envelope |
| `HandlerWrite` | when action is delete and object_type is one of MESSAGE_CLASS, MESSAGE_CLASS_MESSAGE | delete of a message class or a message: POST /sap/bc/adt/deletion/check, then POST /sap/bc/adt/deletion/delete (a message: its class's lock, PUT, unlock); each step in a later envelope |
| `HandlerWrite` | when action is create and object_type is CHECK_VARIANT | create of a check variant: POST /sap/bc/adt/atc/checkvariants/validation?objname=…, then POST /sap/bc/adt/atc/checkvariants[?corrNr=…]; each step in a later envelope |
| `HandlerWrite` | when action is update and lock_handle is given and object_type is CHECK_VARIANT | update of a check variant: GET /sap/bc/adt/atc/checkvariants/{name}?version=workingArea; for a check it does not hold GET /sap/bc/adt/atc/checkvariants/formtemplate, then GET /sap/bc/adt/atc/checkvariants/formtemplate?test={check} for each; then PUT /sap/bc/adt/atc/checkvariants/{name}?lockHandle=…[&corrNr=…] of the document changed, under the lock_handle given; each step in a later envelope |
| `HandlerWrite` | when action is delete and lock_handle is given and object_type is CHECK_VARIANT | delete of a check variant: GET /sap/bc/adt/atc/checkvariants/{name}?version=workingArea, then DELETE /sap/bc/adt/atc/checkvariants/{name}?lockHandle=…[&corrNr=…] under the lock_handle given; each step in a later envelope |

### Core sets (`mcp-abap-adt`, `-http`): envelopes

| Tool | Recorded | Sends |
|---|---|---|
| `GetAdtTypes` | every call | one request: GET the object type list |
| `GetATCChecks` | every call | GET /sap/bc/adt/atc/checkvariants/formtemplate; with check_names then GET /sap/bc/adt/atc/checkvariants/formtemplate?test={check} for each named check that has parameters; each step in a later envelope |
| `GetATCCustomizing` | every call | one request: GET /sap/bc/adt/atc/customizing |
| `GetATCFindings` | every call | one request: GET /sap/bc/adt/atc/worklists/{id} |
| `GetATCResult` | every call | GET /sap/bc/adt/atc/results/{displayId}; with findings, POST /sap/bc/adt/atc/worklists, PUT /sap/bc/adt/atc/result/worklist/{worklistId}/{displayId}, GET /sap/bc/adt/atc/worklists/{worklistId}, and when its findings are not the result's GET /sap/bc/adt/atc/worklists/{worklistId}/{objectSetName} (the set of kind ALL) (#497); then for a finding SAP placed in a class method GET /sap/bc/adt/oo/classes/{name}/objectstructure once per class (#496); each step in a later envelope |
| `GetBehaviorDefinition` | every call | one request: GET the behavior definition's source, or with part metadata its metadata document, at the version asked |
| `GetBehaviorImplementation` | every call | one request: GET the behavior pool's source, or with part metadata its metadata document, at the version asked |
| `GetCheckVariant` | every call | GET /sap/bc/adt/atc/checkvariants/{name}?version=…; when SAP answers that nothing is there POST /sap/bc/adt/datapreview/freestyle, the classic variant's tables; each step in a later envelope |
| `GetClass` | every call | one request: GET the class source, or with part metadata its metadata document, at the version asked |
| `GetDataElement` | every call | one request: GET the data element's metadata document at the version asked |
| `GetDdicFields` | every call | GET the object's element info, then the same of each structure a field is typed by; each step in a later envelope |
| `GetDdl` | every call | one request: GET the DDL source's source, or with part metadata its metadata document, at the version asked |
| `GetDomain` | every call | one request: GET the domain's metadata document at the version asked |
| `GetEnhancements` | every call | GET …/source/main/enhancements/elements of each object, then the reads its answer names (includes, implementations); each step in a later envelope |
| `GetFunctionGroup` | every call | one request: GET the function group's source (its main program), or with part metadata its metadata document, at the version asked |
| `GetFunctionInclude` | every call | one request: GET the function group's include's source, or with part metadata its metadata document, at the version asked |
| `GetFunctionModule` | when part is metadata and function_group_name is given | one request: GET the function module's metadata document at the group given, checked against that group locally |
| `GetInactiveObjects` | every call | one request: GET /sap/bc/adt/activation/inactiveobjects |
| `GetInclude` | every call | one request: GET the include's source, or with part metadata its metadata document, at the version asked |
| `GetInterface` | every call | one request: GET the interface's source, or with part metadata its metadata document, at the version asked |
| `GetLocalDefinitions` | every call | one request: GET the class's definitions include, at the version asked |
| `GetLocalMacros` | every call | one request: GET the class's macros include, at the version asked |
| `GetLocalTestClass` | every call | one request: GET the class's testclasses include, at the version asked |
| `GetLocalTypes` | every call | one request: GET the class's implementations include, at the version asked |
| `GetMainPrograms` | every call | one request: GET the include's main programs |
| `GetMessageClass` | every call | one request: GET the message class's metadata document |
| `GetMessageClassMessage` | every call | one request: GET the message class document, the message read from it locally |
| `GetMetadataExtension` | every call | one request: GET the metadata extension's source, or with part metadata its metadata document, at the version asked |
| `GetObjectDraft` | when a FUNCTION_MODULE, if read, is named with function_group_name | for each part of the object, GET its source or metadata ?version=active, ?version=inactive and ?version=workingArea, all sent together under one number |
| `GetObjectOutline` | when view is absent and element_types is absent and element_name is absent and parent is absent | one request: GET the object's outline at the version asked (a view is its own chain: the next entry) |
| `GetObjectOutline` | when view is given | a view (kinds, parts): GET …/objectstructure, then GET of the source (or its ranges) the elements named in it are read from; each step in a later envelope |
| `GetObjectsByType` | every call | one request: POST /sap/bc/adt/repository/nodestructure for the one node asked; at most one per envelope |
| `GetObjectStructure` | every call | one request: GET /sap/bc/adt/repository/objectstructure for the object |
| `GetObjectVersionDiff` | when object_type is any value but domain, data_element | GET of the object's version feed (a function module's metadata before it), then GET of the two versions named, sent together in a later envelope, compared locally |
| `GetObjectVersions` | when object_type is any value but function_module, enhancement | one request: GET the object's version feed |
| `GetObjectVersions` | when object_type is one of function_module, enhancement | versions of a function module: GET of its metadata (naming its group), then GET of the version feed built from it; of an enhancement implementation, GET of its version feed and the reads its answer names; each step in a later envelope |
| `GetObjectVersionSource` | when object_type is any value but domain, data_element | GET of the object's version feed (a function module's metadata before it), then GET of the version named, in a later envelope |
| `GetPackage` | every call | one request: GET the package's metadata document at the version asked |
| `GetProgram` | every call | one request: GET the program's source, or with part metadata its metadata document, at the version asked |
| `GetServiceBinding` | every call | one request: GET the active service binding, or with part metadata its metadata document |
| `GetServiceDefinition` | every call | one request: GET the service definition's source, or with part metadata its metadata document, at the version asked |
| `GetSqlQuery` | every call | one request: POST /sap/bc/adt/datapreview/freestyle with the query |
| `GetStructure` | every call | one request: GET the structure's source, or with part metadata its metadata document, at the version asked |
| `GetTable` | every call | one request: GET the table's source, or with part metadata its metadata document, at the version asked |
| `GetTableContents` | every call | one request: POST /sap/bc/adt/datapreview/freestyle with SELECT * FROM the table |
| `GetTableSettings` | every call | one request: GET the table's technical settings document |
| `GetTableType` | every call | one request: GET the table type's metadata document at the version asked |
| `GetTransaction` | every call | one request: GET the transaction's object properties |
| `GetWhereUsed` | when objects is absent and enable_only_types is absent and disable_types is absent | one object: of a function module GET of its metadata (naming its group) first, with enable_all_types POST of the scope read first; then POST /sap/bc/adt/repository/informationsystem/usageReferences built from that answer; each step in a later envelope |
| `ListATCResults` | every call | one request: GET /sap/bc/adt/atc/results?createdBy=… with the filters given |
| `ListCheckVariants` | every call | one request: GET /sap/bc/adt/atc/variants?name={name}[&maxItemCount=N] |
| `ListServiceBindingTypes` | every call | one request: GET /sap/bc/adt/businessservices/bindings/bindingtypes |
| `RuntimeAnalyzeProfilerTrace` | every call | one request: GET the trace's view asked, summarised locally |
| `RuntimeGetDumpById` | every call | one request: GET /sap/bc/adt/runtime/dump/{id} in the view asked |
| `RuntimeGetGatewayErrorLog` | when from is absent and to is absent | one request without from and to: GET /sap/bc/adt/gw/errorlog, or one entry's detail; with from or to the log tables may be read after the feed's answer, so it is not an entry |
| `RuntimeGetProfilerTraceData` | every call | one request: GET the trace's view asked (hit list, statements or DB accesses) |
| `RuntimeListProfilerTraceFiles` | every call | one request: GET /sap/bc/adt/runtime/traces/abaptraces |
| `RuntimeListSystemMessages` | every call | one request: GET /sap/bc/adt/runtime/systemmessages |
| `SearchObject` | every call | one request: GET /sap/bc/adt/repository/informationsystem/search?operation=quickSearch with the query |
| `SearchSource` | when packages is absent | objects: GET of the objects named (and the includes their structure names), then GET of each source searched; each step in a later envelope |

<!-- batch-handlers:end -->
