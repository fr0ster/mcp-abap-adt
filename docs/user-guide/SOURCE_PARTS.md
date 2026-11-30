# Reading source code in parts

A class or a report can be too large for a model's context: the largest
measured on premise answer 2.3 million and 5.4 million characters, fast, and
far beyond any context. So a model can read an ABAP object's source whole, as
before, or in the parts it needs: first its size, then its outline, then any
element of it. The design is [`docs/architecture/SOURCE_PARTS.md`](../architecture/SOURCE_PARTS.md).

In 25.0.0 these are reads only. Changing one part (replacing an element or a
diff, written whole under the lock) comes in the next minor.

They are served on premise and on ABAP Cloud (on the cloud, programs and
includes are SAP's delivered ones: they can be read, not created). On a
legacy system (SAP_BASIS 7.40) they are not served yet and are refused before
anything is sent (`not_served_on_legacy`).

## The steps

1. **Size.** Every source read (`GetClass`, `GetProgram`, `GetInclude`, the
   local-include reads, `GetFunctionModule`, `GetDdl`, …) takes
   `part: "size"` and answers the source's address, `version`, `bytes`,
   `lines`, `source_hash` and the `etag` SAP sent — no text. SAP sends the
   whole source for it (it has no size of its own), so it saves the model's
   context, not SAP's work.
2. **Outline.** `GetObjectOutline` with `view: "kinds"` answers each element
   type with its count and each include with its count; with
   `view: "parts"` every element, a readable one with its `address` and
   `ref`, and the interface of each piece: a method's declaration, a form's or
   a module's opening statement, a local class's or local interface's
   definition. `element_types`, `element_name` (exact or a `*` mask) and
   `parent` narrow the parts view.
3. **Part.** `GetSourcePart` takes `targets`, each an `address` the parts view
   answered or its `ref`, and answers each element's whole lines as SAP holds
   them, with `first_line`, `last_line`, `line_count`, `shares` and the
   include's `source_hash` and `etag`. With one target, `start_line` and
   `end_line` (counted from the element's first line) answer a range inside
   it.

## Compact tools

Use `HandlerGet` for the whole source or its size. Use `HandlerGetPartial`
to browse the structure and read selected code with the same `object_type`
and `object_name` in both steps.

- With no targets, filters or page size, the tool returns the outline's
  `kinds` view with counts by element type and include.
- A filter (`element_types`, `element_name` or `parent`) or a `limit`
  selects the `index` view by default. The index lists element names,
  types, and addresses or refs where available. It skips interface reads.
  To page, set `limit` and pass the returned `next_offset` as `offset`
  with the same filters. Supply a limit on each page and omit the offset
  for the first page.
- Request `view: "parts"` for the same outline and element interfaces as
  Core's `GetObjectOutline`. Pass `targets` to retrieve code with the
  same result as Core's `GetSourcePart`. A target accepts an address or
  ref, and a single target can take a line range.

Classes, interfaces, programs, includes and function groups support both
structure and target reads. For a function module, browse the function
group for the outline, or pass a `FUNCTION_MODULE` and its
`function_group_name` with targets.

```jsonc
// Get the structure summary of a class.
HandlerGetPartial { "object_type": "CLASS", "object_name": "ZCL_REPORT" }
// Browse the first 20 matching elements.
HandlerGetPartial { "object_type": "CLASS", "object_name": "ZCL_REPORT",
                    "element_name": "*FILTER*", "limit": 20 }
// Read a method's implementation using a ref from the index.
HandlerGetPartial { "object_type": "CLASS", "object_name": "ZCL_REPORT",
                    "targets": [{ "ref": "…" }] }
```

Existing calls with `HandlerGet` parts `outline` and `source_part` remain
valid. The separate tool keeps the arguments for structural and targeted
reads together.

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
  event, an abbreviated handler name. Read the include's lines instead.
- `event_count_mismatch`: the outline and the include count that event's
  handlers differently; read the outline again.
- `shares: "line"` or `"statement"` on a part: its lines also hold another
  statement (`ENDMETHOD. METHOD b.`, one name of a chained declaration). It is
  read all the same.

`targets_empty` (no target), `range_needs_one_target` (a range with several
targets), `range_with_size` (a range with `part: "size"`) and
`filter_without_parts` (a filter without `view: "parts"`) are refused before
anything is sent; `range_outside` names the element's line count.

## Batch mode

`GetSourcePart`, `HandlerGetPartial`, compact `source_part` and the outline's views need one
answer before the next request, so they run outside batch mode. A source
read with `part: "size"` is recordable as its whole read is.
