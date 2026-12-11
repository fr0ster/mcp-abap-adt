# Report event parts in the source-parts tools — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** `GetObjectOutline` and `GetSourcePart` (and compact's `HandlerGet` parts) reach abbreviated report handlers and handlers whose body crosses `INCLUDE`, through `@mcp-abap-adt/adt-code-analyzer` 0.2.0.

**Architecture:**
- The analyzer already answers abbreviated handlers as parts. `GetSourcePart` adds the handler's `header`.
- For a target `part` refuses `crosses_include` (active version, no range, an analyzer that has `expand`), it reads the target through `expand` and answers a `kind: 'expanded'` entry.
- The contract `CodeAnalyzer` gains an optional `expand`.

**Tech Stack:** TypeScript, zod, node:test (`tools/run-tests.mjs`).

**Spec:** `docs/superpowers/2026-12-11-report-event-parts-design.md` (owner-approved 2026-12-11).

## Global Constraints

- **Code:** no regex in production code; no `any`; no `as` casts to dodge types; no timers; no limits of our own.
- **The write path is unchanged:** `UpdateSourcePart` still refuses `crosses_include`.
- **`expand` is used only when all of these hold:** the version is `active`, no `start_line` / `end_line` is given, the analyzer has `expand`, and `part` answered the target `crosses_include`. Otherwise today's answer is kept.
- **Compact:** `HandlerGet` reaches `GetSourcePart` through `handleHandlerGetPartial`, so it gets the same behaviour with no code of its own. One test proves it.
- **Committed files name no SAP system.** Fixtures are copied from adt-clients `packages/adt-code-analyzer/src/__tests__/fixtures/report-events*`.
- **Low memory:**
  - run tests with `npm run test:build`, then `node tools/run-tests.mjs --concurrency 1 <files>`;
  - the gates are `npm run test:check`, `npm run lint:check` and `npm run check:sources`;
  - run the full unit suite once, at the end.
- **Commits:** Conventional, in English, ending with the Co-Authored-By and Claude-Session trailers. Never `--no-verify`; never commit `.superpowers/`.

## Review Focus

1. **Several targets in one call, one crossing `INCLUDE`:** the others keep their `part` entries and their order (`target_index`). The test is in Task 2.
2. **`expand` refuses the target** (for example `bad_nesting` inside an include): that refusal becomes the target's error entry, the way `part`'s refusals are. The test is in Task 2.
3. **An `expanded` answer with `complete: false`:** the gap is visible in both the JSON text and the structured answer. The test is in Task 2.
4. **An analyzer whose `expand` throws:** it is answered as `part`'s throw is (`answerThrown`), never as an unhandled rejection. The test is in Task 2.

---

### Task 1: The dependency, the contract, abbreviated handlers in the outline

**Files:**
- Modify:
  - `package.json`: `@mcp-abap-adt/adt-code-analyzer` `^0.2.0`. Run `npm install`; then the lockfile must show this package from the registry only, with no `"link": true`.
  - `src/lib/sourceParts/types.ts`: `CodeAnalyzer.expand?`; re-export `ExpandedPart` and `Segment` beside the other analyzer types.
  - `src/__tests__/unit/sourceParts/outlineViews.test.ts` and any other test expecting `informational` `abbreviated_name` for a `...` handler.
- **Interfaces produced:** `CodeAnalyzer.expand?(object: SourceObject, targets: readonly Target[], options: { outline?: SourceOutline | undefined }): Promise<Located<readonly Located<ExpandedPart>[]>>`.

- [ ] **Step 1: The failing test.** In `outlineViews.test.ts`, an outline holding `AT ... VALUE ... P_A` (the fixture `report-events-outline.xml`, copied to this repo's fixtures) lists it with a `ref` and no `informational`.
- [ ] **Step 2: Run it.** Expected: FAIL on 0.1.1.
- [ ] **Step 3: Bump the dependency, add the contract member, update the stale expectations.**
- [ ] **Step 4: Run** `outlineViews.test.ts` and `getSourcePart.test.ts`. Expected: PASS. `npm run test:check` is clean.
- [ ] **Step 5: Commit:** `feat(source-parts): adt-code-analyzer 0.2.0 — abbreviated handlers are readable (adt-clients #352)`

### Task 2: `GetSourcePart` answers `header` and `expanded`

**Files:**
- Modify:
  - `src/handlers/source/readonly/handleGetSourcePart.ts` (`readSourcePart`, `partEntry`, `partsAnswer`);
  - `src/lib/structuredAnswers/sources.ts` (`LocatedSourcePart.header`, a new `ExpandedSourcePart`, `GetSourcePartSchema.parts` as a union on `kind`).
- Test: `src/__tests__/unit/sourceParts/getSourcePart.test.ts`.
- **Interfaces:** the entries of `parts`.
  - `{ kind: 'part', …today, header?: string }`.
  - `{ kind: 'expanded', target_index, address, header, complete, segments }`, where each segment is one of:
    - `{ kind: 'source', include, first_line, last_line, text, etag? }`;
    - `{ kind: 'gap', include, line, name, reason: 'sap' | 'not_resolvable', error? }`. A `sap` gap's `error` is built the way `locatedError` renders a `SapAnswer`.

- [ ] **Step 1: Write the failing tests.** Inject a `CodeAnalyzer` the way the file already does.
  - **`header`:** a handler's `part` entry carries `header` `AT SELECTION-SCREEN ON VALUE-REQUEST FOR P_A`.
  - **The expanded entry:** a target refused `crosses_include` with an analyzer that has `expand` gives the expanded entry. Assert its segments and `complete: true`, in the text and in the structured answer, and check it against `GetSourcePartSchema`.
  - **Still a refusal:** `version: 'inactive'`, a given range, and an analyzer without `expand` each keep `crosses_include`. Assert that `expand` was not called.
  - **Review Focus 1:** three targets, the middle one crossing; the order and `target_index` are kept.
  - **Review Focus 2:** `expand` refuses the target with `bad_nesting`, which becomes its error entry.
  - **Review Focus 3:** a `sap` gap gives `complete: false`, and the gap's `error` appears in both forms.
  - **Review Focus 4:** an `expand` that throws is answered as a thrown `part`.
  - **Compact:** `HandlerGet` with the partial-read arguments answers the same expanded entry.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Call `part` first. Collect the indices refused `crosses_include`. If the conditions hold, call `expand` once with those targets, and merge the answers back by index.
- [ ] **Step 4: Run** `getSourcePart.test.ts`, the structured-answer tests (`src/__tests__/unit/structuredAnswers/` and `platform/structuredAnswers/`) and the compact tests touched. Expected: PASS. `npm run test:check` and `npm run lint:check` are clean.
- [ ] **Step 5: Commit:** `feat(source-parts): GetSourcePart reads a handler across INCLUDE, its origins kept (adt-clients #353)`

### Task 3: Docs, the tool description, the live case

**Files:**
- Modify:
  - `docs/architecture/SOURCE_PARTS.md`:
    - §2: the measured abbreviations and the matching rule, cited from the analyzer README, not copied;
    - around line 206 and around 469: abbreviated names are now readable;
    - the readable / informational table (around 389): drop "an abbreviated handler name";
    - §4: the expanded read, its conditions, and the limitations the analyzer README states.
  - The `GetSourcePart` description (`TOOL_DEFINITION` in `handleGetSourcePart.ts`): a sentence that a handler crossing an include answers its segments in reading order. It names no other tool and follows the description rules.
  - The regenerated tool docs (`npm run docs:tools`, and `npm --prefix compact run docs:tools` if the compact docs change).
  - `src/__tests__/integration/coverage/sourceParts.live.test.ts`: one case.
- [ ] **Step 1: The docs and the description.** Run the description tests (`src/__tests__/unit/descriptions/`) and `docs:tools`.
- [ ] **Step 2: The live case.**
  - On premise only, gated as the file's other cases are.
  - Create a report in `$TMP`: a handler holding `INCLUDE`, the include created and activated.
  - `GetSourcePart` by the handler's ref answers `expanded`, with the root and include segments.
  - Delete both objects in a `finally`.
  - Do not run it: the controller runs the live suite.
- [ ] **Step 3: Gates.** `npm run test:check`, `npm run lint:check`, `npm run check:sources`, then the full unit suite once (`npm test`, in the background).
- [ ] **Step 4: Commit:** `docs(source-parts): abbreviated handlers and the expanded read (adt-clients #352, #353)`
