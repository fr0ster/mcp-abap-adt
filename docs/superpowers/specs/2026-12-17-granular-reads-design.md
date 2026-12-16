# Granular reads for the model; whole reads and writes for scripts — design

Owner-approved 2026-12-17 (chat), for 26.6.0.

## Why

The one-case measurement (rfbila00, 2026-12-16) put our servers behind arc-1 on tokens and time for Codex and
agy, and for Claude without a profile. The cost is answer size: models reach part reads through
`GetObjectOutline` `view: parts` (160–250 KB for a large program, 55 % of its text repeated `ref` strings, the
same data again in `structuredContent`), then read 5–6 parts per call (63 KB a call by `ref`, 29 KB by
address). arc-1 answers 2–22 KB per read. Owner: «зменшуєм обєми відповідей і сети. Повні читання записи лишимо
для скриптів».

## Decisions

1. **Granular model tools on core** (names approved): `GetClassDefinition`, `ListClassMethods`,
   `GetMethodSignature`, `GetMethodBody`, `GetProgramMain`, `ListProgramEvents`, `ListProgramForms`,
   `GetEventBody`, `GetFormBody`, `GetFunctionModuleSignature`, `GetFunctionModuleBody`.
   - Thin wrappers over the source-parts machinery (`GetSourcePart` addresses: `CLAS/OM` with `side`,
     `PROG/PE`, `PROG/PU`, `FUGR/FF`, …); no new SAP access path.
   - `List*` answer names only (with the include and line span where known) — no `ref`, no interface text:
     a few KB, replacing the outline parts view as the model's way to learn names.
   - Minimal descriptions; the name says what it does. Each answers one unit; a missing name is the
     existing `not_found`.
2. **Compact**: the same through `HandlerGetPartial` values — a `read` value (`CLASS_DEFINITION`,
   `METHOD_DEFINITION`, `METHOD_BODY`, `MAIN_PROGRAM`, `EVENT_BODY`, `FORM_BODY`,
   `FUNCTION_MODULE_SIGNATURE`, `FUNCTION_MODULE_BODY`) with `name`, and a `list` value (`METHODS`, `EVENTS`,
   `FORMS`); the server builds the ADT address. No new compact tool.
3. ~~Whole reads and whole writes script-only by default~~ — **cancelled** (owner, 2026-12-17) after the direct
   replay of the matrix calls: whole reads answer 5–19 KB a call (`GetFunctionModule` 5, `GetInclude` 12,
   `GetProgram` 19), as small as arc-1's `SAPRead` (13 KB); the cost is the outline (75 KB a call,
   `structuredContent` 3.8 MB beside 2.9 MB of text) and the doubled `structuredContent` of part reads.
   Whole reads and writes stay the model's.
4. **Answers lose their repetitions**: in `view: parts`, a `ref` no longer repeats the element's address nor
   the object's whole event/handler list; no tool sends its data twice — `structuredContent` follows `detail`
   (owner rule: no second full copy beside the terse text), audited for every tool, `GetObjectOutline` and
   `GetSourcePart` first.
5. **Guides**: use-case steps name the granular tools (lists, then units by name; in-object search to find
   places) beside the whole reads; general hints keep the method.
6. **Docs**: tool docs, CHANGELOG.

## Open for the builder (ask if a choice changes behaviour)

- Create tools stay as they are (owner, 2026-12-17): they take no source; only the updates that take a whole
  source become script-only.
- Exact element-type codes the handlers accept (list only those in descriptions).
- Whether a method without `side` is ambiguous (definition vs implementation) — the granular tools fix the
  side, so the model never meets it.

## Measured by

The one-case series again (M1 all tools, M2 profile, arc-1; claude/codex/agy × 2), comparing answer bytes,
tokens, wall and blind score with the 2026-12-16 runs.
