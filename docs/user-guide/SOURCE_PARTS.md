# Source code in parts

A class or a report can be too large for a model's context: the largest
measured on premise answer 2.3 million and 5.4 million characters, fast, and
far beyond any context. So a model can read an ABAP object's source whole, as
before, or in the parts it needs: first its size, then its outline, then any
element of it. Since 26.1.0 it can also change a part without the whole
object: it sends a unified diff of what it read, and the server writes the
include whole under the lock ([Changing a part](#changing-a-part)). The design
is [`docs/architecture/SOURCE_PARTS.md`](../architecture/SOURCE_PARTS.md).

They are served on premise and on ABAP Cloud (on the cloud, programs and
includes are SAP's delivered ones: they can be read, not created). On a
legacy system (SAP_BASIS 7.40) they are not served yet and are refused before
anything is sent (`not_served_on_legacy`).

## The steps

1. **Size.** Every source read (`GetClass`, `GetProgram`, `GetInclude`, the
   local-include reads, `GetFunctionModule`, `GetDdl`, …) takes
   `part: "size"` and answers the source's address, `version`, `bytes`
   (of the text a whole read answers, with LF line ends), `lines`,
   `source_hash` and the `etag` SAP sent — no text. SAP sends the
   whole source for it (it has no size of its own), so it saves the model's
   context, not SAP's work.
2. **Outline.** `GetObjectOutline` with `view: "kinds"` answers each element
   type with its count and each include with its count; with
   `view: "parts"` every element, a readable one with its `address` and
   `ref`, and the interface of each piece: a method's declaration, a form's or
   a module's opening statement, a local class's or local interface's
   definition. `element_types`, `element_name` (exact or a `*` mask) and
   `parent` narrow the parts view. The includes it reads go in one ADT batch
   where there are two or more.
   `source_of` — a list of element types — adds the source of every readable
   element of these types, whole: `parts`, as `GetSourcePart` answers them at
   `detail: full`, with `target_index` the element's index in `elements`, and
   `part_errors` for the elements refused. A definition is left out: its text
   is its interface. Where no source could be read, `source_refused` says why
   and the view is kept. `include_texts` hands back each include the parts
   were read from, an `INCLUDE` an event handler crosses included, once,
   whole (`include`, `etag`, `text`), so the code
   outside the units needs no second read of it. One call with `source_of`
   reads the outline, each include and each position once; a view and a
   `GetSourcePart` after it read them twice.
3. **Part.** `GetSourcePart` takes `targets`, each an `address` the parts view
   answered or its `ref`, and answers each element's whole lines as SAP holds
   them — at the default `detail: terse` under one head line (its include,
   lines and the include's `source_hash`, see below); at `full` with
   `first_line`, `last_line`, `line_count` (the element's lines), `shares` and
   the include's `source_hash` and `etag`. On the active version,
   with no range given, a handler holding an `INCLUDE` is answered as an
   `expanded` entry instead: `address`, `header`, `complete` and `segments`
   (otherwise it stays `crosses_include`, see below). With one target, `start_line` and
   `end_line` (counted from the element's first line) answer a range inside
   it.

## By name: the granular reads

When the unit is known by name, a list of names and then one unit is the
smallest route (26.6.0). Each list answers names grouped by include, each
with its first and last line — no `ref`, no address, no interface text, a
few hundred bytes for a large report:

- `ListClassMethods` — the methods by class: the class's own, then each
  local and test class with its includes; each method once, the lines of its
  declaration and of its implementation (from the class's outline alone);
- `ListProgramEvents` — each event block, a repeated name with its
  `occurrence`, an abbreviated name with the `header` it stands for; `ListProgramForms` — each form.

Asked for an include, the two lists of a program answer that include's own units: SAP
answers the include's outline with the outline of its main program or function group, and
the units placed in other includes are left out. Where that outline does not hold the
include (a function module's own include), the answer is `include_not_listed`, naming the
object the outline is of; the include's source can still be read.

Each unit read answers as `GetSourcePart` answers one part, and an unknown
name answers `not_found`: `GetClassDefinition`, `GetMethodSignature`,
`GetMethodBody` (a local or test class's method with `local_class`; an
interface method's `GetMethodSignature`, `IF~M`, reads its declaration from
the interface); `GetProgramMain` (the main source as
SAP holds it, its `INCLUDE` statements unexpanded); `GetEventBody` (with
`occurrence`, and `include` for a name in several includes) and `GetFormBody` (a function
group's event or form too, by the name of one of the group's includes);
`GetFunctionModuleSignature` (the `FUNCTION` statement with its parameters,
and any interface comment after it), `GetFunctionModuleBody`. A unit read takes `start_line` and
`end_line` in the include's numbering — the lines the list gave — inside the
unit, so a long event block is read in pieces; a range outside it answers
`range_outside`. `GetMethodBody` counts its range from the `METHOD` statement
as 1, as a short dump and the debugger count a method's lines: the line a dump
states is the line to ask for.

On compact, `HandlerRead` part `elements` serves the same: `read` (`CLASS_DEFINITION`,
`METHOD_DEFINITION`, `METHOD_BODY`, `MAIN_PROGRAM`, `EVENT_BODY`,
`FORM_BODY`, `FUNCTION_MODULE_SIGNATURE`, `FUNCTION_MODULE_BODY`) with
`unit_name` (an event also with `occurrence` and `program_include`), and `list`
(`METHODS`, `EVENTS`, `FORMS`), each answering what its core tool answers. An include is
named as `INCLUDE` or as `PROGRAM` for `FORMS`, `EVENTS`, `FORM_BODY` and `EVENT_BODY`.
With `read`, `start_line` and `end_line` are include lines, for `METHOD_BODY`
the method's own, from its `METHOD` statement; with `targets` they count from
the element.

### What a part read answers: `detail`

`GetSourcePart`, the unit reads and compact `HandlerRead` `elements` (`targets`,
`read`) take `detail`. At `terse`, the default, a part is one head line, then
its lines as SAP holds them (LF line ends), each after its number in the
include:

```text
# CLAS/OM PUB /sap/bc/adt/oo/classes/zcl_demo/source/main 10-13 source_hash 3f…
10:   METHOD pub.
11:   …
```

— its type and name (an event's `occurrence`), its include, its lines (`of`
the unit's line count when a range was read; for a range counted from the
element, `368-373 (lines 26-31 of its 40)`), and the include's
`source_hash`, which a partial update takes with the include (it takes no
`etag`); `shares` only when the part shares a line or a statement. An
expanded handler is its head, then each segment's include and lines (`##`);
a target's refusal is its own `# target <n> refused <code>: …` line. An
expanded handler's segments carry no `source_hash`: to change one, read its
include (or the segment at `full`). A read redirected to another object — an
interface method's declaration — names it in its head
(`# INTF/IO RUN in INTF/OI ZIF_DEMO …`), the object a partial update
addresses.
The number, the colon and the space before a line are not part of the code: a
diff for `UpdateSourcePart` is written without them. The number is the one
`start_line` and `end_line` of a unit read take (a method's count from its
`METHOD`), and the one the ADT editor
shows in that include. `GetProgramMain` numbers a range, and answers the whole
source bare. So does every read of an object's source (`GetInclude`,
`GetProgram`, `GetClass`, …, compact `HandlerRead`): with `start_line` or
`end_line` the lines in `source` are numbered, the whole source is bare.
`full` answers the JSON answer (address, `etag`, `line_count`, version,
object) with its typed record, which scripts read.

## Compact tools

Use `HandlerRead` for the whole source or its size (parts `source` and
`size`). Use its part `outline` to browse the structure and its part
`elements` to read selected code, with the same `object_type` and
`object_name` in both steps.

- With no filters or page size, part `outline` returns the outline's
  `kinds` view with counts by element type and include.
- A filter (`element_types`, `element_name` or `parent`) or a `limit`
  selects the `index` view by default. The index lists element names and
  types, each include once (`includes`, an element naming its include by
  index), and a `ref` only for an element another element shares its type
  and name with; any other element is read by the short address
  `{ "address": { "type", "name" } }`, as its `read_with` line says. It
  skips interface reads.
  To page, set `limit` and pass the returned `next_offset` as `offset`
  with the same filters. Supply a limit on each page and omit the offset
  for the first page.
- Request `outline_view: "parts"` for the same outline and element interfaces as
  Core's `GetObjectOutline`, with `source_of` for the sources beside them. Pass `targets` with part `elements` to retrieve code with the
  same result as Core's `GetSourcePart`. A target accepts an address or
  ref, and a single target can take a line range.

Classes, interfaces, programs, includes and function groups support both
structure and target reads. For a function module, browse the function
group for the outline, or pass a `FUNCTION_MODULE` and its function group
in `parent_name` with part `elements`.

```jsonc
// Get the structure summary of a class.
HandlerRead { "object_type": "CLASS", "object_name": "ZCL_REPORT", "part": "outline" }
// Browse the first 20 matching elements.
HandlerRead { "object_type": "CLASS", "object_name": "ZCL_REPORT", "part": "outline",
              "element_name": "*FILTER*", "limit": 20 }
// Read a method's implementation by its short address from the index.
HandlerRead { "object_type": "CLASS", "object_name": "ZCL_REPORT", "part": "elements",
              "targets": [{ "address": { "type": "CLAS/OM", "name": "RUN" } }] }
// Or by the ref the index gave an element whose type and name are not unique.
HandlerRead { "object_type": "CLASS", "object_name": "ZCL_REPORT", "part": "elements",
              "targets": [{ "ref": "…" }] }
```

Before 26.6.0 these reads were `HandlerGetPartial`'s (see
`docs/MIGRATION-26.6.md`).

## An example

```jsonc
// 1. How large is the report?
GetProgram { "program_name": "ZREPORT", "part": "size" }
// → { "lines": 41200, "bytes": 1650000, "source_hash": "…", … }

// 2. Which forms does it have, and how is each called?
GetObjectOutline { "object_type": "PROG/P", "object_name": "ZREPORT",
                   "view": "parts", "element_types": ["PROG/PU"] }
// → elements: [{ "name": "CALC", "address": {…}, "ref": "…", "interface": 0 }, …]
//   interfaces: [{ "id": 0, "kind": "statement",
//                  "text": "FORM calc USING iv TYPE i CHANGING cv TYPE string." }]

// 3. Read one form and the second START-OF-SELECTION handler.
GetSourcePart { "object_type": "PROG/P", "object_name": "ZREPORT",
                "targets": [ { "ref": "…" },
                             { "address": { "type": "PROG/PE",
                                            "name": "START-OF-SELECTION",
                                            "occurrence": 2 } } ] }
```

## Addresses

An address is `{ include, type, name, scope, side }`: the include the element
lives in, SAP's type and name, the enclosing names (a local method's class),
and `definition` or `implementation`. An event handler adds its
`occurrence`, its place among that event's handlers in the include. A short
form, `{ type, name }` with any of the other fields, is resolved only when
exactly one element matches: none is `not_found`, more than one `ambiguous`,
listing each match.

An element is read from its one include. A local method's include is the one
SAP's navigation names for its implementation, which may differ from the
include its outline link names; the parts view answers that canonical
include. An event handler is found by its statement, never by navigation.

## When a part is refused

Each element answers on its own: one element's refusal stands beside the
others' answers, `{ kind: "refusal", code, … }` for the server's own and
`{ kind: "sap", … }` for SAP's answer to one request. The codes and their
payloads are listed in the design. The usual ones:

- `start_mismatch`, `end_mismatch`: the source no longer matches what the
  outline or the `ref` said (it was changed since). Read the outline again
  and use its new addresses.
- `not_readable`: the element is informational — data, types, a local
  interface method (read with its interface's definition), a local class's
  event. Read the include's lines instead.
- `crosses_include`: the handler holds an `INCLUDE`. On the active version,
  with no line range, `GetSourcePart` answers it as an `expanded` entry
  instead: its `segments` in reading order, each lines of one include or a
  gap where an include could not be read (`complete` is then `false`). It is
  refused for a version other than active, a line range, or a replacement
  analyzer without `expand`. To change such a handler, write each include's own
  lines through `UpdateSourcePart` on that include; an expanded handler is not
  one range to write.
- `event_count_mismatch`: the outline and the include count that event's
  handlers differently; read the outline again.
- `shares: "line"` or `"statement"` on a part: its lines also hold another
  statement (`ENDMETHOD. METHOD b.`, one name of a chained declaration). It is
  read all the same.

`targets_empty` (no target), `range_needs_one_target` (a range with several
targets), `range_with_size` (a range with `part: "size"`) and
`filter_without_parts` (a filter or `source_of` without `view: "parts"`) are refused before
anything is sent; `range_outside` names the element's line count.

## Changing a part

`UpdateSourcePart` (core) and compact `HandlerWrite` `update` with `part: "edits"`, both served under `--set rw` alone,
change part of the source of a class (its main
source or a local include), an interface, a program or a program include (on
premise only), a function group's include or a function module. On a stated legacy system they are refused before anything is
sent (`not_served_on_legacy`).

The model sends what it read back with the change:

- `object_type`, `object_name` (and `function_group` for a `FUGR/FF`) as it
  read the part;
- `include`: the include the read answered for the part;
- `source_hash`: the hash the read answered;
- `version`: the version the diff rests on — `active` (the default, what a
  read gives by default) or `inactive` (below);
- `edits`: at least one, each a unified diff (hunks only, no `---` / `+++`
  header):
  - `{ "relative_to": "part", "first_line", "last_line", "diff" }` — a diff
    of the part. Hunk line numbers count within the part: line 1 is
    `first_line`. For a three-line part at lines 22–24 of the include, a
    hunk covering all three lines without changing their count starts
    `@@ -1,3 +1,3 @@`, never `@@ -22,3 +22,3 @@`. The include's line
    numbers go in `first_line` and `last_line` as the read answered them.
    It changes only lines inside the part;
  - `{ "relative_to": "include", "diff" }` — a diff of the whole include,
    its hunk line numbers counted within the whole include: line 1 is the
    include's first line;
- `transport_request` for a transportable package; `UpdateSourcePart` also
  takes `activate` (default `false`).

Under the object's lock the server reads the include as SAP holds it,
compares its hash with `source_hash`, applies every hunk at the lines it
names, writes the whole include once, reads it back and unlocks. A hunk
applies only where its context and removed lines equal the source exactly;
nothing is searched for or guessed. The answer gives each edit's new lines in
the written include (`edits`: `first_line`, `last_line`, in call order — a
part edit the whole part as written, an include edit its first changed place
to its last; an edit that removed everything answers the empty range where
its lines stood, `last_line = first_line - 1`) and the `source_hash` of the include read back.

```jsonc
// The method read with GetSourcePart: first_line 120, last_line 131, its include and source_hash.
UpdateSourcePart { "object_type": "CLAS/OC", "object_name": "ZCL_REPORT",
                   "include": "/sap/bc/adt/oo/classes/zcl_report/source/main",
                   "source_hash": "…",
                   "edits": [{ "relative_to": "part", "first_line": 120, "last_line": 131,
                               "diff": "@@ -4,1 +4,2 @@\n   DATA(lv) = 1.\n+  lv = lv + 1.\n" }] }
// → { "include": "…/source/main", "edits": [{ "first_line": 120, "last_line": 132 }],
//     "source_hash": "…", … }
```

### The base: active or inactive

- **`version: "active"` (the default).** The diff rests on the active text.
  When an inactive version exists that differs from it — another user's
  change, or the model's own not yet activated — the call is refused
  `inactive_version` and nothing is written.
- **`version: "inactive"`** changes one's own unactivated change. The answer's
  `source_hash` is of the inactive text read back after the write, so a second
  change chains on it with `version: "inactive"` and no read between.
- A `ref` from `GetObjectOutline` is short — the element's place in the
  outline and a check of what stands there — and belongs to the version it was
  read at: `GetSourcePart` reads the outline at that version to find the
  element, so an element that only moved is read at its new place. After a
  change that added or removed elements, read the outline again (or activate
  first): an older `ref` whose place now holds another element answers
  `not_found`. (An analyzer `ref` from an earlier release still reads by its
  link; one whose element moved answers `start_mismatch`.)

### What SAP keeps

SAP stores every source with CRLF after every line but the last, no trailing
blank and no final line end, whatever was sent (measured on premise and on
ABAP Cloud). The server keeps each untouched line's own line end and gives
added lines the line end of the lines around them; SAP's read back is the
text the answer's `source_hash` is of. So a change that only adds a final line
end or trailing blanks is written, and SAP does not keep it.

A read answers that text with LF line ends (the source reads, `GetSourcePart`,
`HandlerRead` `elements`, the version source): inside a JSON answer each CRLF is
escaped into four characters, about 5 % more text for no information. The line
numbers and the `source_hash` are those of SAP's text, so a diff of the LF text
applies as before. An outline's interface texts (`view: "parts"`) are answered
with LF too, and a size read's `bytes` counts the LF text.

### After the write

Once SAP accepted the write, the call reports it:

- a failed read back answers the write's success with the edits' lines and
  no `source_hash`, plus `read_back: "failed"` and SAP's answer: read the
  part again before the next change;
- a function module's failed check after the write answers the write's
  success with `check: "failed"` and SAP's answer;
- with `activate: true`, a failed activation is answered as the object's
  `Update<Type>` answers it, with the edits' lines and `source_hash` beside it.

A credential failure (`401`) after the write still answers a failure, and the
outcome is then unknown: the write may have happened. Read the part again
before the next change; do not resend the same call. The hash does not tell
the two cases apart: a change SAP normalises away (only a final line end, or
trailing blanks) leaves the stored text, and so its hash, as it was.

### The diff's rules

- Hunk headers are `@@ -a,b +c,d @@` with both counts; `c` must follow from
  `a` and the earlier hunks; hunks ascend and do not overlap.
- `\ No newline at end of file` is accepted only in the last hunk of an
  include edit, where `git diff` puts it. It is not needed: SAP stores every
  include without a final line end, and an edit that reaches the last line
  without the marker is applied as it stands (the include keeps ending
  without a line end). Only a marker that contradicts the include (it says the
  include ends without a line end, and it ends with one) is `hunk_mismatch`.
- A part edit's hunks stay inside the part: a context or removed line past
  its last line, or an addition before its first or after its last line, is
  `hunk_outside` even when the text there matches. Change lines around the
  part with an include edit.
- Edits of one call do not overlap: no two touch the same line or add at the
  same point; an addition inside another edit's range, an addition after the
  last line when another edit's hunk touches the last line, and a hunk that
  crosses a part edit's edge are all `edits_overlap`. The end of the include
  belongs to the hunk that touches the last line within one edit too: another
  hunk of the same diff adding after the last line is `hunks_overlap`. In an
  empty include, the addition at 0 is the one that reaches its end.
- A line holding two statements is changed as the diff says; it is not
  refused.

### Refusals

Refused before anything is sent: `edits_empty`, `include_not_member` (the
include link is not one of the object's, checked by the link's shape: a
program include is accepted under `PROG/P` by its shape alone, not by its
membership in the named program, and is locked and written as `UpdateInclude`
would), `not_writable` (a function group's main
source), `include_denied` (the deny list closes the `Update<Type>` tool that
writes the include, named in `tool`), `diff_malformed` (with its `reason`: `header`, `hunk_header`,
`line_prefix`, `counts`, `new_start`, `no_newline_marker`, `empty`),
`hunks_order`, `hunks_overlap`. Refused under the lock, nothing written:
`inactive_version`, `source_changed` (read the part again; the refusal names
the current `source_hash`), `part_outside`, `hunk_outside`, `hunk_mismatch`
(names the line and the expected text), `edits_overlap`, and `hunks_overlap`
when it needs the include's length (a hunk touching the include's last line
and another hunk of the same edit adding after it). SAP's own refusals
(the lock, the check, the write, the activation) are answered as the object's
`Update<Type>` answers them.

### Compact: `HandlerWrite` `update` with `part: "edits"`

Compact writes under the lock the model holds; the handler never locks,
unlocks, checks or activates by itself:

1. `HandlerWrite` `lock` the include's object (table below);
2. `HandlerWrite` `update` with `part: "edits"` with the `lock_handle` the lock answered, the fields
   above (`function_group_name` for a `FUNCTION_MODULE`) and no `activate`;
3. `HandlerWrite` `action: unlock`;
4. `HandlerWrite` `activate` when the change is to be active.

Each object is written under its own type:

| `object_type` | Writes | Lock with `HandlerWrite` `lock` |
|---|---|---|
| `CLASS` | the class's main source and its local includes | `CLASS` |
| `INTERFACE` | the interface | `INTERFACE` |
| `PROGRAM` (on premise) | the program's main source only | `PROGRAM` |
| `INCLUDE` (on premise) | the program include | `INCLUDE` |
| `FUNCTION_GROUP` | the group's function includes only | `FUNCTION_INCLUDE`: `object_name` the include alone, `function_group_name` its group |
| `FUNCTION_MODULE` | the function module | `FUNCTION_MODULE`: `object_name` `GROUP|MODULE`, or the module alone (its group from the repository search) |

A program's include sent as `PROGRAM`, or a function module sent as
`FUNCTION_GROUP`, is `include_not_member`: send it under its own type, which
the refusal names in `write_as` (`INCLUDE` or `FUNCTION_MODULE`).
`HandlerWrite` `lock` takes `FUNCTION_INCLUDE` (lock and unlock, on premise and cloud)
for this write.

```jsonc
HandlerWrite lock { "object_type": "FUNCTION_INCLUDE", "object_name": "LZFGRF01",
              "function_group_name": "ZFGR" }
// → { "lock_handle": "…" }
HandlerWrite update (part edits) { "object_type": "FUNCTION_GROUP", "object_name": "ZFGR",
                       "include": "/sap/bc/adt/functions/groups/zfgr/includes/lzfgrf01/source/main",
                       "source_hash": "…", "lock_handle": "…",
                       "edits": [{ "relative_to": "include", "diff": "@@ …" }] }
HandlerWrite lock { "object_type": "FUNCTION_INCLUDE", "object_name": "LZFGRF01",
              "function_group_name": "ZFGR", "action": "unlock", "lock_handle": "…" }
```

### Access restrictions

Only `transport_request` is checked against the allowed requests, as for
every `Update<Type>`; no package is checked. In compact, a `HandlerWrite` `update`
denial — the whole tool or one type — closes `HandlerWrite` `update` with `part: "edits"` for the
same type, and a denial of `LOCAL_TYPES`, `LOCAL_DEFINITIONS`, `LOCAL_MACROS`,
`LOCAL_TEST_CLASS`, `BEHAVIOR_IMPLEMENTATION`, `UNIT_TEST` or `CDS_UNIT_TEST`
closes its `CLASS`. In the full sets a denial of an `Update<Type>` tool closes,
in `UpdateSourcePart`, the includes that tool writes
([ACCESS_RESTRICTIONS.md](ACCESS_RESTRICTIONS.md)).

## Batch mode

`GetSourcePart`, `HandlerRead` `outline` and `elements`, the outline's views, `UpdateSourcePart`
and `HandlerWrite` `update` with `part: "edits"` need one answer before the next request, so they
run outside batch mode. A source read with `part: "size"` is recordable as its
whole read is.
