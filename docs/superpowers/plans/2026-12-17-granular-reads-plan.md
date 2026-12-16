# Granular reads Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** the model reads code in small named units and changes it by partial update; whole-source reads and writes go to scripts by default; outline answers shrink.

**Architecture:** granular core tools and compact `HandlerGetPartial` values are thin wrappers over the existing source-parts machinery (`GetSourcePart` addresses); the binary's default `script-only-actions` carries the whole reads/writes; the outline's `ref` and `structuredContent` lose their repetitions.

**Spec:** `docs/superpowers/specs/2026-12-17-granular-reads-design.md`

## Global Constraints

- Tool names exactly: `GetClassDefinition`, `ListClassMethods`, `GetMethodSignature`, `GetMethodBody`, `GetProgramMain`, `ListProgramEvents`, `ListProgramForms`, `GetEventBody`, `GetFormBody`, `GetFunctionModuleSignature`, `GetFunctionModuleBody`.
- Compact `HandlerGetPartial` values: `read` ∈ `CLASS_DEFINITION`, `METHOD_DEFINITION`, `METHOD_BODY`, `MAIN_PROGRAM`, `EVENT_BODY`, `FORM_BODY`, `FUNCTION_MODULE_SIGNATURE`, `FUNCTION_MODULE_BODY` with `name`; `list` ∈ `METHODS`, `EVENTS`, `FORMS`.
- Whole reads and writes stay the model's (script-only default cancelled, owner 2026-12-17).
- No regex in production code, no `any`, no dodging `as`, static types first, no timers; descriptions pass `descriptionsFunctional`; every option has its YAML row.

## Review Focus

- A `List*` answer that still carries `ref`s or interface text (the size win depends on names only).
- A whole read left reachable by the model through another door (compact `HandlerGet` value, a prompt, a guide step naming it on the tools route).
- A partial update path that needs a whole read first (the model must be able to change a unit with list + body + partial update alone).
- `allow-actions` failing to reopen a script-only default tool to the model.
- Profiles and fixtures drifting (shipped profiles name tools the model no longer sees).

---

### Task 1: Granular core tools
**Files:** new handlers beside the source-parts handlers; tool registration; descriptions; tests per tool (unit with fixtures; live coverage entries).
- [ ] Tests: each tool answers one unit (or names only for `List*`) for a class, a program with events/forms in includes, a function module; `not_found` for a missing name; method `side` fixed by the tool; answer sizes asserted small for `List*` (no `ref`, no interface text).
- [ ] Implement as wrappers over the source-parts reads; register in core (and -ro: reads); descriptions minimal.
- [ ] Commit.

### Task 2: Compact `HandlerGetPartial` values
**Files:** compact partial schema and handler; compact descriptions; tests.
- [ ] Tests: each `read`/`list` value equals the core tool's answer for the same unit; unknown value refused by schema.
- [ ] Implement; commit.

### Task 3: (cancelled — whole reads and writes stay the model's, owner 2026-12-17)

### Task 4: Answers lose their repetitions (outline refs; no tool sends its data twice)
**Files:** outline parts view rendering; structured answers projection; tests and size fixtures.
- [ ] Tests: `ref` without repeated address and without the object's event/handler list; `GetSourcePart` still resolves every new `ref`; `structuredContent` of outline views follows `detail` (no full copy beside terse text); RFBILA00-like fixture size drops (assert a bound from the fixture).
- [ ] Implement; commit.

### Task 5: Guides, profiles, docs
**Files:** guides use cases/hints/advice, pageTools; profiles fixtures; ACCESS_RESTRICTIONS, tool docs (`npm run docs:tools`), CHANGELOG.
- [ ] Use-case steps name the lists and unit reads; in-object search for places; whole reads only on the scripts route; re-record pageRenderings, shippedProfiles, guides-on.json after review.
- [ ] Commit.

### Task 6: Measure
- [ ] Bench reinstall; one-case series (M1, M2, arc-1; claude/codex/agy × 2) compared with 2026-12-16: answer bytes, tokens, wall, blind score.
