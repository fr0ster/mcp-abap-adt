# Spec: change a part of the source without the whole object

Goal: [2026-12-02-partial-update-goal.md](2026-12-02-partial-update-goal.md). This spec answers
to it. It replaces §8 of `2026-11-28-source-parts-spec.md`, §6 of `2026-11-28-source-parts-plan.md`
and §7 of `docs/architecture/SOURCE_PARTS.md` (a design that located the part again through the
analyzer). Release: mcp-abap-adt **26.1.0** (a new tool, a minor). No other package changes.

## 1. Approaches

| Approach | What it does | Why it is not taken / taken |
|---|---|---|
| A. Locate again through the analyzer | Under the lock: outline, `part` over the text read, `member`; then merge | Needs new analyzer calls (`member`, `part` over a given text) and an adt-code-analyzer release. The goal's hash check already makes it redundant: equal text means the part is where the model read it. And applying a diff to a part is MCP lib's work, not the ADT libraries'. |
| **B. Hash plus the lines the read answered (taken)** | Under the lock: read the include, compare the hash, translate the diff to include lines, merge, write | MCP lib only; no request beyond lock, read, write, read back, unlock. |
| C. Apply by context, like `patch` | Search for the hunk's context in the current text | Guessing; refused by the goal ("nothing is guessed"). |

## 2. The tool `UpdateSourcePart`

High-level write tool, `available_in: ['onprem', 'cloud']` (on cloud its `object_type` offers
`CLAS/OC`, `INTF/OI`, `FUGR/F`, `FUGR/FF` only: a cloud system has no program to write, and
`UpdateProgram` / `UpdateInclude` are onprem-only), in every full write set, never in a
`-ro` set. Compact has its own handler, `HandlerUpdatePartial` (§8). Handler: `src/handlers/source/high/handleUpdateSourcePart.ts`.

### 2.1 Arguments

```ts
interface UpdateSourcePartArgs {
  object_type: 'CLAS/OC' | 'INTF/OI' | 'PROG/P' | 'PROG/I' | 'FUGR/F' | 'FUGR/FF'; // SOURCE_PART_TYPES
  object_name: string;
  function_group?: string;        // required with FUGR/FF, as in GetSourcePart
  include: string;                // the include link GetSourcePart answered (`include`)
  source_hash: string;            // the hash of the version the diff rests on (below)
  version?: 'active' | 'inactive'; // the version the diff rests on; default 'active'
  edits: Edit[];                  // at least one
  transport_request?: string;
  activate?: boolean;             // default false
}

type Edit =
  | { relative_to: 'part'; first_line: number; last_line: number; diff: string }
  | { relative_to: 'include'; diff: string };
```

- `object_type`, `object_name`, `function_group` are `GetSourcePart`'s fields (`SOURCE_PART_SHAPE`),
  so a model passes back what it read with.
- `first_line` / `last_line`: the lines of the include the part's answer named (`first_line`,
  `last_line` of a `GetSourcePart` entry, or of a range read; integers ≥ 1).
- Each `Edit` branch is a strict object: a part edit without its lines, or an include edit with
  them, is refused by the schema.
- `version`: the base of the change. **Default `active`**: the model read with `GetSourcePart`'s
  default and the diff rests on the active version. `inactive` is stated on purpose, for a second
  change before activation (the model chains on the hash this tool answered, or read with
  `version: 'inactive'`).
- `activate` (default `false` for every row, `UpdateInterface`'s own default notwithstanding) and
  `transport_request` mean what they mean in the object's `Update<Type>` tool (§3, last column):
  with `activate: true` the activation runs after the unlock, through `judgedActivation`, as
  there, and the pre-write check that tool runs when activating runs here on the merged text.

### 2.2 The answer

`answer` with `{ tool: 'UpdateSourcePart', detail }` (`DETAIL_SHAPE`, as every `Update<Type>`).
On success, beside the projection of the write as `terseWrite` gives it:

```ts
{
  include: string;
  edits: { first_line: number; last_line: number }[];  // in call order: the lines each edit's
                                                       // result occupies in the written include
  source_hash: string;   // sourceHash of the inactive include read back under the lock after
                         // the write: the base of a next call with version 'inactive'
}
```

For an `include` edit with several hunks, `first_line`..`last_line` spans its first changed place
to its last in the written include, deletions included (a deletion's place is the line that now
stands where the removed lines stood). An edit whose result is empty (a pure deletion of all its
lines) answers the empty range at that place: `first_line` = the line that now stands where the
removed lines stood (`lines + 1` when they were the include's last), `last_line = first_line - 1`;
deleting lines 3–4 answers `first_line: 3, last_line: 2`.

## 3. The include: membership, reader, lock and write

The include is checked against the object by plain string code before any request: it must be
one of the object's include links below, with the object's name (and, for a function group, its
group), compared in lower case as SAP writes them. Anything else is `include_not_member`, nothing
sent. The function group's main source is `not_writable`, nothing sent.

| `object_type` | Include link | Reader / lock / write: the adt-clients accessor | The `Update<Type>` tool with the same lock/write pairing |
|---|---|---|---|
| `CLAS/OC` | `/sap/bc/adt/oo/classes/<c>/source/main` | `getClass()`: lock the class, write `source/main` | `UpdateClass` |
| `CLAS/OC` | `…/oo/classes/<c>/includes/implementations` | `getLocalTypes()`, under the class's lock | `UpdateLocalTypes` |
| `CLAS/OC` | `…/includes/definitions` | `getLocalDefinitions()`, under the class's lock | `UpdateLocalDefinitions` |
| `CLAS/OC` | `…/includes/macros` | `getLocalMacros()`, under the class's lock | `UpdateLocalMacros` |
| `CLAS/OC` | `…/includes/testclasses` | `getLocalTestClass()`, under the class's lock | `UpdateLocalTestClass` |
| `INTF/OI` | `/sap/bc/adt/oo/interfaces/<i>/source/main` | the interface | `UpdateInterface` |
| `PROG/P` | `/sap/bc/adt/programs/programs/<p>/source/main` | the program | `UpdateProgram` |
| `PROG/P` | `/sap/bc/adt/programs/includes/<i>/source/main` (an include of the program, as its outline names it) | the include itself | `UpdateInclude` |
| `PROG/I` | `/sap/bc/adt/programs/includes/<i>/source/main` | the include itself | `UpdateInclude` |
| `FUGR/F` | `/sap/bc/adt/functions/groups/<g>/includes/<i>/source/main` | the function include itself | `UpdateFunctionInclude` |
| `FUGR/F`, `FUGR/FF` | `/sap/bc/adt/functions/groups/<g>/fmodules/<f>/source/main` | the function module itself | `UpdateFunctionModule` |
| `FUGR/F` | `/sap/bc/adt/functions/groups/<g>/source/main` | — | `not_writable` |

A program's include (row 7) and a function group's include (row 10) are named by the outline the
model read; the string check proves the link's shape and its object, not that the outline lists
it. A program include of another program is still a program include: the lock and write go to
that include, as `UpdateInclude` would, under the same access checks (§7). The handler reuses
the accessor calls of the tool in the last column (lock options `analyseLock`, `analyseException`,
`withAdtHeaders` operation names), not a new client path.

## 4. The sequence

All of it inside one `withLock` (`src/lib/strategies/withLock.ts`), so the lock is released on
every path out and a release failure is reported as `left_locked`. The lock is held only for
steps 3–8: one call locks, reads, writes, reads back and unlocks; nothing is held between calls.

1. **Before the lock**, with no request: the schema; `edits_empty`; the include check (§3); the
   diff grammar of every edit (§5.1). A refusal here sends nothing. For the function-module row,
   `checkFunctionModuleGroup` runs here, as `UpdateFunctionModule` runs it (SAP ignores the group
   of the address, so it is the one check that the module belongs to the named group).
2. **Lock** the row's lock target.
3. **Read the base** through the row's reader, **never through the read buffer** (the handler
   builds its reader without `HandlerContext.readBuffer`: it is the authority, not a cache hit):
   - `version: 'active'` (default): read `active` → **T**; read `inactive` → **I**. SAP answers
     the active text for `inactive` when there is no inactive version, so `I = T` then. When
     `I ≠ T` (compared as received), the call is refused `inactive_version`: an inactive change
     exists (another user's, or the model's own not yet activated) and the diff does not rest on
     it; nothing is written.
   - `version: 'inactive'`: read `inactive` → **T**.
4. **Drift**: `sourceHash(T)` (`src/lib/sourceParts/sourceHash.ts`, the function `GetSourcePart`
   hashes with, over the text exactly as received) must equal `source_hash`, else
   `source_changed` with the current hash and the version compared. No `etag` is compared: equal
   hashes prove equal text.
5. **Apply** every edit to T (§5.2) into the merged text M. Any refusal: nothing written.
6. **Check**, only with `activate: true` and only where the row's `Update<Type>` runs a
   pre-write check when activating: that check on M; a refusal ends the call before the write.
7. **Write** M once with the lock handle, through the row's update. For the function-module row
   the check `UpdateFunctionModule` runs after its update runs here too (own-lock path only; the
   compact handler runs no check, as compact's low writes run none).
8. **Read back** the include at `inactive`: its hash is the answer's `source_hash`. For the
   function-module row this is the long-polling read `UpdateFunctionModule` makes to wait until
   the write is visible. **Once the `PUT` succeeded the call never answers a failure for what
   follows**: a failed read back answers the write's success with `edits` and no `source_hash`,
   plus `read_back: 'failed'` and SAP's answer, so the model reads again before its next change; a
   failed activation answers as the row's `Update<Type>` answers it, with `edits` and
   `source_hash` beside it, since the write happened. The function module's post-update check likewise: a
   failed check answers the write's success with `check: 'failed'` and SAP's answer.
9. **Unlock**, then, with `activate: true`, activate as the row's `Update<Type>` does.

`LOCK` and `UNLOCK` are stateful, the rest stateless, as in every `Update<Type>`. **The trace per
row** is the row's `Update<Type>` sequence with the base read(s) of step 3 added after the lock
and the read back of step 8 before the unlock (for the function module, its own long-polling
read serves as that read back). Any other request is a defect.

## 5. The diff and the merge

Lib code, plain string code, no regular expression: `src/lib/sourceParts/diff.ts` (parse) and
`src/lib/sourceParts/merge.ts` (apply). Every refusal names its edit (its index in `edits`) and,
where it has one, the hunk (index in the edit).

### 5.1 The grammar (before the lock)

- Hunks only. Any line before the first `@@` is `diff_malformed` `header`; file headers (`---`,
  `+++`) are refused the same way.
- A hunk header is exactly `@@ -a,b +c,d @@`, optionally followed by a space and any text; both
  counts required; integers without sign or leading zeros (`0` alone allowed); else
  `diff_malformed` `hunk_header`.
- A hunk line starts with ` `, `-` or `+`, else `diff_malformed` `line_prefix`. Context and
  removed lines number `b`, context and added lines number `d`, else `diff_malformed` `counts`;
  `b = 0` with `d = 0` is `diff_malformed` `counts`.
- `a` is the first old line; for `b = 0` it is the line after which lines are added (`0` = before
  line 1). `c` must equal `a` plus the net lines added by earlier hunks of the same diff, plus 1
  when `b = 0` and `d > 0`, minus 1 when `d = 0` and `b > 0`; else `diff_malformed` `new_start`.
- Hunks ascend by `a` (`hunks_order`); their old ranges and addition points are disjoint
  (`hunks_overlap`).
- `\ No newline at end of file` is accepted only in the last hunk of a `relative_to: 'include'`
  edit, where `git diff` puts it: right after the last old line of the hunk (a `-` line followed
  only by `+` lines and their own marker, or the hunk's last line when it is `-`) — the include
  ends without a line end; right after the hunk's last line when it is `+` — the result will end
  without one; right after the hunk's last line when it is a context line — both do. At most one
  marker per side. Anywhere else `diff_malformed` `no_newline_marker`. A marker is never
  required (SAP stores every include without a final line end, measured): a missing old-side
  marker on an unterminated T is accepted. A stated marker must hold for T (checked under the
  lock, `hunk_mismatch`): an old-side one on a T with a final line end, a new-side one on a hunk
  not ending the include, contradict it.
- An empty `diff` is `diff_malformed` `empty`.
- A line end inside the diff text may be LF or CRLF; the hunk lines are split on either.

### 5.2 Applying (under the lock, on T)

- Lines of T are compared **without their line ends**.
- A `part` edit: `1 ≤ first_line ≤ last_line ≤ lines(T)`, else `part_outside`. Its hunks are
  numbered within the part: line 1 is `first_line`, line n = `last_line - first_line + 1`. Every
  context and removed line must be within 1..n, and a pure addition (`b = 0`) must be after line
  k with `1 ≤ k < n`; else `hunk_outside`, even when the text there would match. The hunks are
  then shifted by `first_line - 1`.
- An `include` edit: every old line within `1..lines(T)`, a pure addition after `0..lines(T)`,
  else `hunk_outside`.
- Every context and removed line equals T at its place, else `hunk_mismatch` (with the line, the
  expected text from the diff; T's text is not echoed).
- The edits of one call must not touch the same line of T or add at the same point
  (`edits_overlap`, naming both). An addition point strictly inside another edit's range (its
  removed or context lines) is such an overlap. The end of the include belongs to the hunk that
  touches T's last line: it also owns the point after it, so another edit adding there overlaps,
  and the result's final line end comes from that hunk alone. A hunk of another edit that crosses
  a part edit's edge (lines inside and outside the part) overlaps too. They are applied bottom-up on T, so each edit's numbers refer
  to T as read.
- **Line ends** (design §7.2, kept): every untouched line keeps its own line end, mixed stays
  mixed; the include's final state (with or without a closing line end) is kept unless the hunk
  touching T's last line states a `\ No newline at end of file` marker, whose new side then says it; added lines take the line end of the first
  line they replace, else of the line they follow, else of T's first line, else LF.
- No `shares_lines` check: the model edits the lines it read, all of them; a diff that changes a
  statement on a shared line changes exactly what the model sent, checked line by line.

## 6. Refusals

Each refusal is answered as `GetSourcePart`'s are (`refusalAnswer` of
`src/lib/sourceParts/answers.ts`): a code, its fields, fixed words. A refusal before the lock
sends nothing; after it, nothing is written and `UNLOCK` is sent.

| Code | When | Fields |
|---|---|---|
| `edits_empty` | `edits` is empty | — |
| `include_not_member` | the include is not one of the object's links (§3) | `include` |
| `not_writable` | the function group's main source | `include` |
| `not_served_on_legacy` | a stated legacy system: `legacyRefusal`'s code, its words widened from the reads to the partial update | — |
| `diff_malformed` | §5.1 | `edit`, `hunk`, `reason` |
| `hunks_order`, `hunks_overlap` | §5.1 | `edit`, `hunks` |
| `source_changed` | §4 step 4 | `version` (compared), `source_hash` (current) |
| `inactive_version` | §4 step 3, `version: 'active'` and an inactive version that differs | — (the words name `version: 'inactive'` for one's own unactivated change) |
| `part_outside` | §5.2 | `edit`, `lines` (T's count) |
| `hunk_outside` | §5.2 | `edit`, `hunk` |
| `hunk_mismatch` | §5.2 | `edit`, `hunk`, `line` (in T), `expected` |
| `edits_overlap` | §5.2 | `edits` (two indexes) |

SAP's own refusals (the lock, the check, the write, the activation) are answered as the row's
`Update<Type>` answers them.

## 7. Rights, sets, descriptions

- **Access checks**: exactly as every `Update<Type>`: `transport_request` is checked against
  the allowed requests (`src/lib/access/checkedArguments.ts`, `REQUEST_ARGUMENTS`). The server
  makes no call to SAP to find an object's package (`docs/user-guide/ACCESS_RESTRICTIONS.md`), so
  no package is checked here either, as for `UpdateClass` / `UpdateInclude`.
- **Sets**: `UpdateSourcePart` in every full write set that serves `GetSourcePart`;
  `HandlerUpdatePartial` in every compact write set that serves `HandlerGetPartial`; neither in
  a `-ro` set. Both are checked for requests as above.
- **Description**: `updateTool`-style, functional only (memory: descriptions say what the tool
  does): "Changes part of the source of an ABAP class, interface, program, include or function
  module by a unified diff of the part `GetSourcePart` read, or of the whole include …"; it names
  that `include` and `source_hash` come from `GetSourcePart` read with its default (active)
  version, that `version: 'inactive'` changes one's own unactivated change (the hash this tool
  answered is its base), and that `source_changed` means read again. The tool-search entry and its meaning vectors updated with it.
- **Batch**: not admitted to `HandlerBatch` or read envelopes (a write under a lock).
- **Legacy**: refused (§6).

## 8. Compact: `HandlerUpdatePartial`

A compact handler of its own, beside `HandlerGetPartial` (`src/lib/compact/sourceParts.ts`), in
every compact write set, never in a compact `-ro` set:

- `object_type`: `COMPACT_PARTIAL_TYPES` (`CLASS`, `INTERFACE`, `PROGRAM`, `INCLUDE`,
  `FUNCTION_GROUP`, `FUNCTION_MODULE`), mapped to ADT codes by `COMPACT_SOURCE_PART_ADT_TYPES`;
  `object_name`, `function_group` (with `FUNCTION_MODULE`), `include`, `source_hash`, `version`,
  `edits`, `transport_request` as in §2.1; **`lock_handle`, required**; no `activate`.
- It writes under the lock the model holds, as compact `HandlerUpdate` does: the model calls
  `HandlerLock` on the row's lock target (§3), then `HandlerUpdatePartial` with that handle, then
  unlocks and, when it wants, `HandlerActivate`. The handler runs §4's steps 3, 4, 5, 7 and 8 with
  the given handle — read, drift, apply, write, read back — and nothing else: no lock, no unlock,
  no check, no activation. One operation: the update of a part.
- Its answer is §2.2's; its refusals are §6's.
- The description names the lock target per type (a class's local include is written under the
  class's lock; a program include and a function include under their own), so the model locks the
  right object.
- **`HandlerLock` gains `FUNCTION_INCLUDE`** (lock and unlock; onprem and cloud, as
  `UpdateFunctionInclude` is): `object_name` the include, `function_group_name` its group; the
  lock and unlock are the calls `UpdateFunctionInclude` makes (the function include's own lock).
  Without it a compact model could not lock a function group's include, so `HandlerUpdatePartial`
  could not write one. A function group's includes and a class's local includes are the point of
  the compact partial update.

The requests, in order: `GET` (T), `PUT`, `GET` (read back). Tests: the trace per row of §3 with a
given handle; drift and every refusal with zero `PUT`; the handle passed to the `PUT`.

## 9. Tests

Unit, on the recording connection (`src/__tests__/helpers/recordingConnection`), no fake
analyzer (none is used):

- **The trace** of §4, exactly, for every row of §3 (lock target, reader, writer, read back,
  unlock): any other request or order fails.
- **Base and drift**: `version: 'active'` with no inactive version (one `inactive` read equal to
  the active one), hash equal → written; hash different → `source_changed`; an inactive version
  that differs → `inactive_version`; `version: 'inactive'`, hash equal to the inactive text →
  written over it, different → `source_changed`. A chain: a second call with
  `version: 'inactive'` and the hash the first answered, no read between → written. Every
  refusal with zero `PUT` and `UNLOCK` sent.
- **The read under the lock ignores the read buffer**: a context with a `readBuffer` holding the
  include's old text and SAP answering new text: the hash is compared with SAP's text, no
  `If-None-Match` sent.
- **Grammar**: every `diff_malformed` reason; `new_start` for a change, a pure addition
  (`@@ -3,0 +4,2 @@`), a pure deletion (`@@ -5,1 +4,0 @@`), each right and wrong, after earlier
  hunks that add and that remove; `hunks_order`; `hunks_overlap`; the no-newline marker valid and
  invalid; CRLF diff text.
- **Merge**: a part edit shifted by `first_line`; `part_outside`; `hunk_outside` for a context
  line past n with matching text, for an addition at 0 and at n, accepted at `1 ≤ k < n`;
  `hunk_mismatch`; two edits applied bottom-up with both numbered on T; `edits_overlap`; mixed
  line ends kept; final line end kept, added, removed by the marker; added lines' line end rule.
- **The answer**: each edit's new lines (including a full deletion and a multi-hunk include
  edit), `source_hash` of the read back, not of the text sent.
- **Failure after the lock** (SAP refusing the `PUT`, a throw in the merge): `UNLOCK` sent.
- **`activate: true`**: the check on M before the `PUT`, the activation after the unlock, as the
  row's `Update<Type>`.
- **Access**: a disallowed request refused before any request.
- **Cloud schema**: `PROG/P` and `PROG/I` are not offered on the cloud variant.
- Every refusal of §6 has a test that asserts its code and fields, and its request count.

Live (onprem and cloud where the row is writable; cloud has no programs to write):

| Row | Onprem | Cloud |
|---|---|---|
| class `source/main`: a part edit of a method (active base), then a second edit with `version: 'inactive'` and the answered hash (no read between), then `inactive_version` for an active-base call before activation | live | live |
| class local include (`implementations`) | live | live |
| interface | live | live |
| program, program include | live | — |
| function group include, function module | live | live |
| `source_changed` after a concurrent `Update<Type>` | live | live |
| **SAP's storage of line ends**: write CRLF lines, an LF line, trailing blanks, no final line end; record text sent, text read back and every difference | live | live |

The storage measurement's result goes into `docs/architecture/SOURCE_PARTS.md` §2.

## 10. Docs

- `docs/architecture/SOURCE_PARTS.md` §7 rewritten for this design (approach B, the table of §3,
  the sequence of §4, line ends, the answer's read-back hash); §8 (tools) names `UpdateSourcePart`.
- `docs/user-guide/AVAILABLE_TOOLS*.md` (and the compact tools' docs for `HandlerUpdatePartial`), the tool lists and sets, `README.md` where reading in
  parts is described, `CHANGELOG.md` [26.1.0].
- `docs/superpowers/2026-11-27-source-reads-in-parts-goal.md`, `2026-11-28-source-parts-spec.md`
  and `2026-11-28-source-parts-plan.md` are deleted (their reads are implemented, their update is
  replaced by this spec); `2026-11-29-abap-parser-research.md` stays.

## 11. Left to the builder

Names of internal functions and files beyond those given; how the row table of §3 is coded (one
table, each row naming its accessor and its `Update<Type>`'s calls); the exact fixed words of each
refusal; the test file layout.
