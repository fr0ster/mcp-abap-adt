# Report event parts in the source-parts tools (adt-clients #352, #353)

## Intent

`@mcp-abap-adt/adt-code-analyzer` 0.2.0 (published 2026-12-11) can read two things it could not read before:
- report event handlers whose outline name ADT abbreviates (`AT ... VALUE ... P_A`) or truncates (`TOP-OF-PAGE DURING LINE-SELECT`);
- a handler whose body crosses `INCLUDE`, read through `expand`.

This change lets the model reach both through `GetObjectOutline` and `GetSourcePart` (and compact's `HandlerGet` parts). The write path is unchanged.

## What changes

- **Dependency.** `@mcp-abap-adt/adt-code-analyzer` `^0.1.1` → `^0.2.0`.
- **Abbreviated handlers in the outline.** They now come as readable elements with a `ref`. This needs no code of ours: the analyzer's outline already answers them that way. Tests and docs that expect `informational` `abbreviated_name` are updated.
- **`GetSourcePart`, a handler's `header`.** A handler's answer entry gains `header`: the event's name as the scanner matched it, upper case, blanks collapsed (`AT SELECTION-SCREEN ON VALUE-REQUEST FOR P_A`). This lets the model see the full event behind an abbreviated address.
- **`GetSourcePart`, a handler that crosses `INCLUDE`.**
  - When `part` refuses a target `crosses_include`, the call is in the active version and no range was given, the handler reads that target through `expand`.
  - The target's entry is `kind: 'expanded'`:
    - `address`;
    - `header`;
    - `segments`, in reading order:
      - a source segment carries `include`, `first_line`, `last_line`, `text` and `etag`;
      - a gap carries `include` and `line` (the `INCLUDE` statement's), `name` and `reason` (`sap` with SAP's answer as the other refusals carry it, or `not_resolvable`);
    - `complete`.
  - The other targets of the call are answered as today.
- **What stays a refusal.**
  - An inactive version keeps `crosses_include`: `expand` reads active sources only.
  - So does a range (`start_line` / `end_line`): a range cuts one element of one source.
  - `UpdateSourcePart` is unchanged: a write needs one range of one include.
- **The `CodeAnalyzer` contract** gains `expand?`, optional. An embedder's own analyzer without it keeps today's behaviour: the target is refused `crosses_include`.
- **Answer schema and docs.**
  - The structured answer's schema (`GetSourcePartSchema`) gains the `expanded` entry.
  - The tool's description says it, without naming another tool.
  - `docs/architecture/SOURCE_PARTS.md` §2 states the measured abbreviations and the matching rule, and §4 the expanded read.
  - The analyzer's limitations are cited, not repeated: a statement on the same line as `INCLUDE` or as the next opener; a function group's `INCLUDE` of a program include outside it; a block opened in an include and closed in its includer.

## Approaches considered

1. **(Chosen) `part` first, `expand` only for `crosses_include`.** One extra pass, and only for the handlers that need it. Every other answer stays exactly as it is.
2. **`expand` for every handler.** Every handler would answer segments. That changes the answer shape for the common case, for nothing.
3. **A new tool `GetExpandedSourcePart`.** The model would have to learn to retry with another tool. The owner's rule is to answer in the call when the server can.

## Testing

- **Unit tests** use the analyzer's recorded fixtures, copied from adt-clients `report-events-*` (no system named):
  - an abbreviated handler is read by its ref, with `header`;
  - a crossing handler answers `expanded`, with its segments;
  - an inactive version or a range keeps `crosses_include`;
  - an analyzer without `expand` keeps `crosses_include`;
  - compact `HandlerGet` gets the same.
- **Live:** the existing source-parts live suite on premise gets one case, where a report holding an `INCLUDE` inside a handler is created in `$TMP`, read and deleted.

## Release

A PATCH under the owner's rule: for the LLM, nothing it relied on changes, and the outline and the part answer only gain fields.
