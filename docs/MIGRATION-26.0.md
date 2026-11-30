# Migrating to 26.0.0

26.0.0 is a major (the owner's decision). Its one breaking change: **compact keeps one way to each
read**, so the outline and the source parts leave compact `HandlerGet` for `HandlerGetPartial`.
The full binaries (`GetObjectOutline`, `GetSourcePart`) do not change.

## Callers of compact `HandlerGet` parts `outline` and `source_part`

`HandlerGet` refuses `part: "outline"` and `part: "source_part"` before anything is sent, and no
longer takes `targets`, `view`, `element_types`, `element_name` or `parent`. Its `start_line` and
`end_line` stay: with `part: "source"` they answer a range of the whole source, as in 25.x; with
`HandlerGetPartial` they count from the first line of the one element read. The same reads are `HandlerGetPartial`'s, with the object named by `object_type` and
`object_name`:

| 25.x `HandlerGet` call | 26.0.0 `HandlerGetPartial` call |
| --- | --- |
| `part: "outline"`, `object_adt_type: "CLAS/OC"`, `object_name`, `view: "kinds"` | `object_type: "CLASS"`, `object_name` (`view` defaults to `kinds`) |
| `part: "outline"`, …, `view: "parts"`, filters | `object_type`, `object_name`, `view: "parts"`, the same filters |
| `part: "outline"` without a view (SAP's outline tree) | full binaries: `GetObjectOutline`; compact: `view: "index"` lists every element, with its address and ref where the outline gives them |
| `part: "source_part"`, `object_type`, `object_name`, `targets`, `start_line`, `end_line` | `object_type`, `object_name`, `targets`, `start_line`, `end_line` |
| `part: "source_part"` of a `FUNCTION_MODULE` with `function_group_name` | the same arguments |

`object_type` takes `CLASS`, `INTERFACE`, `PROGRAM`, `INCLUDE`, `FUNCTION_GROUP` and
`FUNCTION_MODULE`. A `HandlerGetPartial` read answers in the call: it takes no `background`, so it
gives no `run_handle`.

## Access restrictions

A `--deny-actions` entry that denies `HandlerGet` as a whole also removes `HandlerGetPartial`; one
on `HandlerGet` with an object type (for example `HandlerGet.CLASS`) also denies that type on
`HandlerGetPartial`. Deny `HandlerGetPartial` by name to remove it alone.
