# Partial update Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A model changes a part of an ABAP source by a diff of what it read; the server locks,
checks the hash, applies the diff, writes the whole include, reads it back and unlocks.

**Architecture:** MCP lib only. A diff parser and a merge (pure functions), an include table
naming each writable include's adt-clients accessor, one sequence used by the full tool
`UpdateSourcePart` (own lock) and the compact `HandlerUpdatePartial` (the model's lock).

**Tech Stack:** TypeScript, zod, node:test, adt-clients (no change), `withLock`.

**Spec:** `docs/superpowers/2026-12-02-partial-update-spec.md` (goal:
`docs/superpowers/2026-12-02-partial-update-goal.md`).

## Global Constraints

- No change to adt-clients, adt-strategies, adt-code-analyzer, interfaces-*; registry-only deps.
- Plain string code for diffs and include links: no regular expression (`regexes cost more`).
- Base version default `'active'`; `'inactive'` only when stated. No `etag` anywhere.
- With `version: 'active'`, an inactive text differing from the active one is `inactive_version`.
- The base read never goes through the read buffer.
- `activate` default `false` for every row.
- Hash: `sourceHash` of `src/lib/sourceParts/sourceHash.ts`, over the text exactly as received.
- Any refusal: zero `PUT`; after a lock, `UNLOCK` sent (`withLock`).
- Access: only `transport_request` (`REQUEST_ARGUMENTS`); no package lookup.
- Cloud variant: `object_type` without `PROG/P`, `PROG/I` (compact: without `PROGRAM`, `INCLUDE`).
- Release: mcp-abap-adt 26.1.0, all 18 manifests, registry entries, Glama Dockerfiles (as commit
  `ce594315c` did for 26.0.1).
- Tests: `npm run test:build`, then `node tools/run-tests.mjs --concurrency 1 <.test-build/tree/src/…test.js>`;
  a live file: `npm run test:coverage-family -- <src/…test.ts>`. Never `node --test` directly.

## Review Focus

- An include with CRLF lines and a diff sent with LF: lines compare equal, untouched lines keep CRLF, added lines take CRLF (Task 2 test `crlf include, lf diff`).
- A diff text ending with a line end (the usual case) does not yield a phantom empty hunk line (Task 1 test `trailing line end`).
- An include without a final line end, edited in its last line without a marker: the include still ends without one (Task 2 test `no final line end kept`).
- Two part edits on adjacent but disjoint lines (`last_line` of one + 1 = `first_line` of the next) are accepted, not `edits_overlap` (Task 2 test `adjacent parts`).
- Non-ASCII text (Cyrillic comments): the hash under the lock equals `GetSourcePart`'s for the same text (Task 4 test `hash of non-ascii include`).

---

### Task 1: The diff parser

**Files:**
- Create: `src/lib/sourceParts/diff.ts`
- Test: `src/__tests__/unit/sourceParts/diff.test.ts`

**Interfaces:**
- Produces:
  ```ts
  type HunkLine = { kind: ' ' | '-' | '+'; text: string };
  interface Hunk { a: number; b: number; c: number; d: number; lines: HunkLine[];
                   noNewline?: { side: 'old' | 'new' } }
  type DiffRefusal =
    | { code: 'diff_malformed'; hunk?: number;
        reason: 'empty' | 'header' | 'hunk_header' | 'line_prefix' | 'counts' | 'new_start' | 'no_newline_marker' }
    | { code: 'hunks_order' | 'hunks_overlap'; hunks: [number, number] };
  function parseDiff(text: string, relativeTo: 'part' | 'include'): Hunk[] | DiffRefusal;
  ```

- [ ] **Step 1: Write the failing tests** — one `it` per rule of spec §5.1, asserting the returned
  hunks or the exact refusal object: `empty`; a line before `@@` and `---`/`+++` → `header`;
  `@@ -01,2 +1,2 @@`, `@@ -1 +1 @@`, `@@ -1,2 +1,2` → `hunk_header`; a line starting with `x` →
  `line_prefix`; wrong counts and `b=0,d=0` → `counts`; `new_start` right and wrong for a change,
  `@@ -3,0 +4,2 @@`, `@@ -5,1 +4,0 @@`, after a hunk adding 2 and after one removing 1;
  `hunks_order`; `hunks_overlap` (old ranges and two additions at one point); the marker after
  the last line of an include diff on each side (accepted), in a part diff, mid-hunk, after a
  non-last hunk (`no_newline_marker`); a diff split on CRLF; **`trailing line end`**: `"@@ -1,1
  +1,1 @@\n-a\n+b\n"` gives exactly one removed and one added line.
- [ ] **Step 2: Run and see them fail** — `npm run test:build && node tools/run-tests.mjs --concurrency 1 .test-build/tree/src/__tests__/unit/sourceParts/diff.test.js`; expected: fails (module missing).
- [ ] **Step 3: Implement `parseDiff`** — plain string code, line by line; integers read by
  character checks (no `parseInt` of signed/leading-zero text).
- [ ] **Step 4: Run and see them pass.**
- [ ] **Step 5: Commit** — `feat(update): the unified diff parser`.

### Task 2: The merge

**Files:**
- Create: `src/lib/sourceParts/merge.ts`
- Test: `src/__tests__/unit/sourceParts/merge.test.ts`

**Interfaces:**
- Consumes: `Hunk` (Task 1).
- Produces:
  ```ts
  type ParsedEdit = { relativeTo: 'part'; firstLine: number; lastLine: number; hunks: Hunk[] }
                  | { relativeTo: 'include'; hunks: Hunk[] };
  type MergeRefusal =
    | { code: 'part_outside'; edit: number; lines: number }
    | { code: 'hunk_outside'; edit: number; hunk: number }
    | { code: 'hunk_mismatch'; edit: number; hunk: number; line: number; expected: string }
    | { code: 'edits_overlap'; edits: [number, number] };
  interface Merged { text: string; ranges: { first_line: number; last_line: number }[] }
  function applyEdits(text: string, edits: ParsedEdit[]): Merged | MergeRefusal;
  ```

- [ ] **Step 1: Write the failing tests** — spec §5.2 and §2.2's ranges: a part edit shifted by
  `firstLine`; `part_outside` (`lastLine` > lines); `hunk_outside` for a context line past n
  whose text matches, for an addition at 0 and at n; addition at `1 ≤ k < n` accepted; include
  edit bounds; `hunk_mismatch` naming the T line and expected text; two edits applied bottom-up,
  both numbered on T; `edits_overlap` (shared line; same addition point); **`adjacent parts`**
  accepted; mixed line ends kept; **`crlf include, lf diff`**; **`no final line end kept`**; the
  marker adding and removing the final line end; added lines' line end: first replaced line's,
  else the preceding line's, else T's first line's, else LF; `ranges` for a part edit, a
  multi-hunk include edit (first changed to last changed line) and a full deletion
  (`last_line = first_line - 1`).
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement `applyEdits`** — split T into lines keeping each line end; validate all
  edits first (no partial application), then apply bottom-up; compute `ranges` on the result.
- [ ] **Step 4: Run and see them pass.**
- [ ] **Step 5: Commit** — `feat(update): the merge`.

### Task 3: Refusals and the include table

**Files:**
- Modify: `src/lib/sourceParts/types.ts` (`LibRefusal`), `src/lib/sourceParts/legacy.ts` (words),
  `src/lib/sourceParts/answers.ts` (words per new code)
- Create: `src/lib/sourceParts/writableIncludes.ts`
- Test: `src/__tests__/unit/sourceParts/writableIncludes.test.ts`, the existing legacy test

**Interfaces:**
- Produces:
  ```ts
  // LibRefusal gains: edits_empty; include_not_member {include}; not_writable {include};
  // source_changed {version, source_hash}; inactive_version; and DiffRefusal | MergeRefusal (+ edit index).
  type WritableRow = 'class_main' | 'class_implementations' | 'class_definitions' | 'class_macros'
    | 'class_testclasses' | 'interface' | 'program' | 'program_include' | 'function_include'
    | 'function_module';
  interface WritableInclude { row: WritableRow; include: string;
    lockTarget: { kind: 'class' | 'interface' | 'program' | 'include' | 'function_include' | 'function_module';
                  name: string; group?: string } }
  function writableIncludeOf(object: SourceObject, include: string): WritableInclude | LibRefusal;
  ```
- [ ] **Step 1: Failing tests** — every row of spec §3 accepted with its `row` and lock target;
  another object's class include, an interface link for a class, a garbage link →
  `include_not_member`; the group's `source/main` → `not_writable`; upper/lower case of names;
  a program include link with `PROG/P` and with `PROG/I`. The legacy words now name the partial
  update (`not_served_on_legacy` code unchanged).
- [ ] **Step 2: Run, fail. Step 3: Implement** (plain string comparison against the §3 shapes).
  **Step 4: Run, pass. Step 5: Commit** — `feat(update): the writable includes and their refusals`.

### Task 4: The sequence

**Files:**
- Create: `src/lib/sourceParts/partialUpdate.ts`
- Test: `src/__tests__/unit/sourceParts/partialUpdate.test.ts` (recording connection,
  `src/__tests__/helpers/recordingConnection`)

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces:
  ```ts
  interface PartialUpdateInput { object: SourceObject; include: string; sourceHash: string;
    version: 'active' | 'inactive'; edits: ParsedEdit[]; transportRequest?: string }
  interface PartialUpdateResult { include: string; edits: { first_line: number; last_line: number }[];
    source_hash: string }
  // own lock: lock → base read(s) → drift → merge → [check] → write → read back → unlock → [activate]
  function updateOwnLocked(context: HandlerContext, input: PartialUpdateInput, activate: boolean):
    Promise<McpResult>;
  // the model's lock: base read(s) → drift → merge → write → read back
  function updateUnderHandle(context: HandlerContext, input: PartialUpdateInput, lockHandle: string):
    Promise<McpResult>;
  ```
  Each row's lock/read/update/unlock/activate/check calls are the ones its `Update<Type>`
  handler makes (spec §3 last column; same `analyseLock`, `analyseException`, `withAdtHeaders`
  operation names, `judgedActivation`); the function-module row adds `checkFunctionModuleGroup`
  before the lock, the post-update `check`, and uses the long-polling `inactive` read as the read
  back, as `handleUpdateFunctionModule.ts` does. Readers are built from `createAdtClient` with no
  `readBuffer`.
- [ ] **Step 1: Failing tests** — for every row: the exact trace (spec §4 "The trace per row");
  base and drift table of spec §9; the chain (second call `version: 'inactive'` with the first
  answer's hash, no read between); a context holding a `readBuffer` with an old text: no
  `If-None-Match`, SAP's text hashed; **`hash of non-ascii include`**; `PUT` refused by SAP and a
  throw in the merge → `UNLOCK` sent; `activate: true` on the class row: the check on M before
  `PUT`, activation after `UNLOCK`; `updateUnderHandle`: no `LOCK`/`UNLOCK`, the handle on the
  `PUT`; every refusal of spec §6 with its code, fields and request count.
- [ ] **Step 2: Run, fail. Step 3: Implement** inside `withLock` for the own-lock path.
  **Step 4: Run, pass. Step 5: Commit** — `feat(update): the partial update sequence`.

### Task 5: `UpdateSourcePart`

**Files:**
- Create: `src/handlers/source/high/handleUpdateSourcePart.ts`
- Modify: `src/lib/handlers/groups/HighLevelHandlersGroup.ts` (register), `src/lib/handlers/write.ts`
  (export), `src/lib/variantToolSet.ts` (write sets), the cloud `object_type` narrowing, the
  tool-search entry (`src/lib/toolSearch/`) and its meaning vectors
- Test: `src/__tests__/unit/sourceParts/updateSourcePart.test.ts`; the surface/parity tests that
  list tools (`toolSurface.test.ts`, `parity/toolSetParity.test.ts`, the coverage ledger)

**Interfaces:**
- Consumes: Task 4 (`updateOwnLocked`), `SOURCE_PART_SHAPE`'s object fields.
- Produces: tool `UpdateSourcePart`, schema exactly spec §2.1 (`edits` items strict objects;
  `version` enum default `'active'`; `activate` default `false`), description per spec §7.

- [ ] **Step 1: Failing tests** — schema: a part edit without lines and an include edit with
  them refused; `edits_empty`; a disallowed `transport_request` refused before any request; on
  the cloud variant `PROG/P`/`PROG/I` not offered; legacy refused; one end-to-end call through
  `HandlerExporter` on the recording connection answering spec §2.2; the tool in every full write
  set, in no `-ro` set.
- [ ] **Step 2: Run, fail. Step 3: Implement and register. Step 4: Run, pass** — plus the whole
  unit suite: `npm test`.
- [ ] **Step 5: Commit** — `feat(update): UpdateSourcePart`.

### Task 6: Compact `HandlerUpdatePartial`

**Files:**
- Modify: `src/lib/compact/sourceParts.ts` (`handlerUpdatePartialDefinitionFor(values)`),
  `src/lib/compact/index.ts` (export via `compact-shared`), `src/lib/access/narrowing.ts`
  (`fixed('HandlerUpdatePartial', COMPACT_PARTIAL_TYPES, …)`), the compact descriptions
- Create: `compact-modify/src/handlers/handleHandlerUpdatePartial.ts`
- Modify: `compact-modify/src/group.ts` (entry with `heldLockOf: updateHeldLockOf`)
- Test: `compact-modify/src/__tests__/handlerUpdatePartial.test.ts`,
  `compact/src/__tests__/compactProgramIsOnprem.test.ts` (PROGRAM/INCLUDE onprem only)

**Interfaces:**
- Consumes: Task 4 (`updateUnderHandle`), `COMPACT_SOURCE_PART_ADT_TYPES`.
- Produces: tool `HandlerUpdatePartial` per spec §8 (`lock_handle` required, no `activate`,
  `function_group_name` as in `HandlerGetPartial`); description names each type's lock target.

- [ ] **Step 1: Failing tests** — the trace `GET`, [`GET`], `PUT`, `GET` under the given handle;
  a handle the instance does not hold refused before any request (`heldLockOf`); drift and every
  refusal with zero `PUT`; in every compact write set, in no compact `-ro` set.
- [ ] **Step 2: Run, fail. Step 3: Implement. Step 4: Run, pass** (`npm test`).
- [ ] **Step 5: Commit** — `feat(compact): HandlerUpdatePartial`.

### Task 7: Live coverage

**Files:**
- Create: `src/__tests__/integration/coverage/partialUpdate.live.test.ts`; its cases in
  `tests/test-config.yaml.template` (shared test class, include, interface, function group)

- [ ] **Step 1: Write the cases of spec §9's live table** (onprem rows; cloud rows where
  writable), each asserting the written text read back, the answered hash, and cleanup.
- [ ] **Step 2: Run on onprem (E19) and cloud (trial)** — ping the tunnel first
  (`curl http://127.0.0.1:8000/sap/public/ping` → 200), one onprem run at a time:
  `MCP_TEST_CONFIG=… npm run test:coverage-family -- src/__tests__/integration/coverage/partialUpdate.live.test.ts`.
- [ ] **Step 3: Record the line-end storage measurement** (text sent, text read back, every
  difference) into `docs/architecture/SOURCE_PARTS.md` §2.
- [ ] **Step 4: Commit** — `test(update): live partial update; SAP's storage of line ends measured`.

### Task 8: Docs, cleanup and release

**Files:**
- Modify: `docs/architecture/SOURCE_PARTS.md` (§7 rewritten for approach B; §8 names both tools),
  `docs/user-guide/AVAILABLE_TOOLS*.md`, the compact tools' docs, `README.md` (reading in parts →
  changing in parts), `CHANGELOG.md` `[26.1.0] - <date>`
- Delete: `docs/superpowers/2026-11-27-source-reads-in-parts-goal.md`,
  `2026-11-28-source-parts-spec.md`, `2026-11-28-source-parts-plan.md`; at the end of the PR also
  this goal, spec and plan (the parser research stays)
- Modify: the 18 manifests, registry entries, Glama Dockerfiles → 26.1.0; lockfile by
  `npm install --package-lock-only` (no `"link": true` outside workspace siblings)

- [ ] **Step 1: Docs**, each against the code as built.
- [ ] **Step 2: Version bump** as commit `ce594315c` did.
- [ ] **Step 3: Gate** — `npm run build`, `npm run lint:check`, `npm run test:check`, `npm test`.
- [ ] **Step 4: Commit** — `docs(26.1.0): …`, `chore(release): 26.1.0 — …`.
