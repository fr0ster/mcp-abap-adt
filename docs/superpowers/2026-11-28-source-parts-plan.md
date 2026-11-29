# Plan: source code read whole or in parts

The steps that implement `docs/superpowers/2026-11-28-source-parts-spec.md` (spec §n) under
`docs/architecture/SOURCE_PARTS.md` (design §n). Steps only: each task names its files, the
interfaces it adds, the tests written first (red before the code, then green), and its commit. One
logical change per commit; every commit ends with the session's attribution lines.

**How the work runs**

- Work goes in a worktree under each repository's `.worktrees/` (the main checkouts are shared
  and never switched). PRs, by repository:
  - mcp-abap-adt-interfaces: one PR (section 1, tasks 1.1–1.4), and one for the navigation's
    source body (task 1.5), released before PR B's task 4.0;
  - mcp-abap-adt-clients, PR A: adt-clients and adt-strategies (sections 2 and 3), merged as
    clients #337;
  - mcp-abap-adt-clients, PR B: adt-code-analyzer (section 4). It starts now, from clients `main`,
    where #337 is merged, and builds against the workspace adt-clients and adt-strategies;
  - mcp-abap-adt: #401 (section 5).
- **The rule, across repositories:** a package is published, visible on the registry and through
  the post-publication gate before a package of another repository builds against it; the
  dependent's first task moves its dependency to that version. So section 5 starts once
  adt-clients 49.0.0 and adt-code-analyzer 0.1.0 are on the registry and through the gate.
- **Inside mcp-abap-adt-clients** the owner's standing exception for one repository holds: its
  packages are workspace-linked to each other during development and up to the release. Before
  the tag set of the clients release:
  - every `package.json` of the release declares semver ranges only, no `file:`, `link:` or
    `workspace:` specifier;
  - the publish order is the root's `publishOrder`, by dependency: adt-strategies, adt-clients
    (it depends on adt-strategies), adt-clients-legacy, adt-code-analyzer;
  - after publishing, a clean install of adt-code-analyzer 0.1.0 from the registry, outside the
    repository, proves the release installs (the post-publication gate below).
- **Releases are the controller's.** No PR of this plan bumps a version or publishes. Each PR
  merges on its own; interfaces-adt is released once for every open task, and one clients release
  (adt-clients 49.0.0, with adt-strategies and adt-code-analyzer 0.1.0 beside it) is cut after
  the open clients tasks have merged, PR B among them.
- **Before interfaces-adt is released**, adt-clients' member is written to the atom's shape and
  tested on its own; the `implements` clause and the conformance typecheck against the atom are
  the dependency task of PR A, done once the atom is published, before PR A merges.
- **node:test in PR B.** The analyzer's tests are on node:test from the start. Clients #317
  (Jest to node:test, branch `refactor/node-test`) adds the shared runner
  `tools/node-test/runner.mjs`, with a thin `tools/run-tests.mjs` and `tools/test-entries.json`
  per package and the test build into `.test-build/` (its spec,
  `docs/superpowers/specs/2026-11-28-node-test-spec.md` on that branch, §2 and §3). #317 merges
  first; PR B then rebases onto it and runs its tests through that runner. Until then PR B may
  carry a minimal node:test setup of its own, which the rebase replaces.
- **The post-publication gate**, after every publish and before a consumer in another repository
  starts: in an empty
  directory outside every repository, `npm install <package>@<version> --ignore-scripts` from the
  registry, then load its entry (`node -e "require('<package>')"`); a failure stops the sequence.
- **The common release gate**, before every package's tag: every document the change touches is
  reviewed, not only the listed ones (README, everything under `docs/`, usage examples, guides);
  every fact the spec or a live run measured is in the design (`SOURCE_PARTS.md`) or the ERRATA.
- After every install: the lockfile has no `"link": true` but the repository's own workspace
  siblings, and every third-party entry resolves from the registry.
- **Live** marks a task that needs a live run; the run is announced to the owner when ready and
  started only on the owner's go. Onprem is the on-premise system through its tunnel, cloud the
  trial system.
- Each task's "proven load-bearing" step: break the rule the test protects, see it red, revert.

## Every refusal and its test

Each code of spec §1.5 has a test that asserts it by name, with its payload, and states the
requests made (zero where the refusal comes before any). The task that writes it:

| Code | Raised by (spec §1.5) | Task: the case |
|---|---|---|
| `not_found` | `resolve`, `part` | 4.11: a short form with no match; a full address and a `ref` whose element the outline (or O) no longer holds; a local method's short form whose candidates are all dropped (`dropped` carried) |
| `ambiguous` | `resolve`, `part` | 4.11: a short form with two matches; two local-method candidates after resolution; a handler short form of several handlers |
| `not_readable` | `outline` (status), `resolve`, `part` | 4.9: status `informational` (a data element, `PLE`, `PNM`), `abbreviated_name`; 4.11: each refused as a target |
| `duplicate_address` | `outline` (status), `resolve`, `part`, `interfaces` | 4.9: two entries of one address; 4.11: such an address and its short form, two local methods resolving to one canonical address (also with one filtered out or excluded by `include`, and under the lock on O); 4.11a: the same in `interfaces` with the sibling filtered out |
| `ref_invalid` | `resolve`, `part` | 4.10: `undecodable`, `foreign_include` |
| `start_mismatch` | `part`, `interfaces` | 4.6: each address field alone; 4.11: `include` (with `answered_include`) and `side`; 4.11a: a navigated `PERFORM` |
| `end_mismatch` | `part`, `interfaces` | 4.6: a class position ending at a later method; a split `TYPES BEGIN OF` |
| `bad_nesting`, `unbalanced` | `part`, `interfaces` | 4.4: each nesting row refused; 4.11: through `part` |
| `crosses_include` | `part` | 4.5: `INCLUDE` inside a handler; 4.11 |
| `no_end` | `part`, `interfaces` | 4.4; 4.6a: a statement without its period; 4.11: a definition without `ENDCLASS`; 4.11a |
| `inside_macro` | `part`, `interfaces` | 4.4: a start inside a macro body; 4.11; 4.11a |
| `unlexable` | `part`, `interfaces` | 4.3: each case with its line; 4.11; 4.11a: every element of the include |
| `include_unknown` | `part`, `interfaces` | 4.8: a link of no shape; 4.11: a target whose include has none |
| `event_not_found` | `part` | 4.5: none at the occurrence; only in another include; 4.11; 5.9 under the lock |
| `event_count_mismatch` | `part` | 4.5: counts differ, one entry for two handlers; 4.11: a stale `ref`'s count on a read by `ref`, O's count under the lock; 5.9 |
| `include_not_member` *(next minor)* | `member` | 4.11; 5.9: an include diff and an include-container insert into another object |
| `spans_includes` *(next minor)* | `insertion` | 4.11: a side `start_mismatch` `include`; 5.9 |
| `section_missing` *(next minor)* | `insertion` | 4.7; 4.11; 5.9 |
| `already_exists` *(next minor)* | `insertion` | 4.11; 5.9 |
| `shares_lines` *(next minor)* | `insertion` (anchors); lib: `UpdateSourcePart` (merge) | 4.7 / 4.11; 5.8; 5.9: a chained declaration, a handler sharing its line |
| `range_outside`, `range_needs_one_target` | lib: `GetSourcePart` | 5.6 |
| `range_with_size` | lib: each source read's `part: "size"` | 5.4 |
| `filter_without_parts` | lib: `GetObjectOutline` | 5.5 |
| `targets_empty` | lib: `GetSourcePart` | 5.6: zero targets, zero requests |
| `edits_empty` *(next minor)* | lib: `UpdateSourcePart` | 5.9: zero edits, zero requests |
| `edits_with_source` *(next minor)* | lib: compact `HandlerUpdate` | 5.10 |
| `source_changed` *(next minor)* | lib: `UpdateSourcePart` | 5.9: `hash`, `etag`, `include_moved` |
| `edits_span_includes`, `edits_overlap` *(next minor)* | lib: `UpdateSourcePart` | 5.9; 5.8 (`edits_overlap` in the merge) |
| `relative_to_required` *(next minor)* | lib: `UpdateSourcePart` schema | 5.9: zero requests |
| `diff_malformed`, `hunks_overlap`, `hunks_order` *(next minor)* | lib: `UpdateSourcePart` (diff parser) | 5.7: each `reason` and order |
| `hunk_mismatch`, `hunk_outside` *(next minor)* | lib: `UpdateSourcePart` (merge) | 5.8 |
| `not_writable` *(next minor)* | lib: `UpdateSourcePart` | 5.9: a function group's main source |
| `insert_shape_mismatch` *(next minor)* | lib: `UpdateSourcePart` | 5.9: both directions |

## 1. `@mcp-abap-adt/interfaces-adt` (repository mcp-abap-adt-interfaces, `packages/interfaces-adt`)

**Task 1.1 — the outline atom.**
- Files: `src/adt/IAdtUtilities.ts` (or a new `src/adt/IAdtObjectOutline.ts` beside it), `src/index.ts`.
- Adds: `AdtOutlineCode`, `IAdtObjectOutlineReadable<R>` (spec §1.1).
- Tests first: `src/__typechecks__/objectOutline.ts`: a hand-written conforming object accepted;
  one missing the member, one with another signature refused (`@ts-expect-error`).
- Commit: `feat(adt): IAdtObjectOutlineReadable, the atom of getObjectOutline`.

**Task 1.2 — the navigation atom.**
- Files: as 1.1, `src/adt/IAdtNavigation.ts`.
- Adds: `IAdtNavigationTargetOptions`, `IAdtNavigationTargetReadable<R>`.
- Tests first: `src/__typechecks__/navigationTarget.ts`, structural fixtures as in 1.1.
- Commit: `feat(adt): IAdtNavigationTargetReadable, the atom of getNavigationTarget`.

**Task 1.3 — the result slots.**
- Files: `src/adt/IAdtUtilities.ts` (`IUtilResults`).
- Adds: the slots `objectOutline`, `navigationTarget`.
- Tests first: a typecheck that a result set naming both slots is an `IUtilResults`, and that a
  wrong slot type is refused.
- Commit: `feat(adt): IUtilResults slots for the outline and navigation`.

**Task 1.5 — the navigation's source body** (interfaces-adt 34.1.0, approved by the owner; its own
PR in that repository, released before PR B's task 4.0).
- Files: `src/adt/IAdtNavigation.ts`.
- Adds: `source?: string | undefined` on `IAdtNavigationTargetOptions` (spec §1.1).
- Tests first: the structural fixtures of 1.2 with and without `source`; a `source` of another
  type refused.
- Commit: `feat(adt): the navigation target's source body`. CHANGELOG under `[Unreleased]`; the
  release is the controller's; the post-publication gate before PR B's task 4.0.

**Task 1.4 — ready to publish.**
- The "types and constants only" check and the export surface green; `test:check`, `build`, lint.
- README atom list, CHANGELOG entry under `[Unreleased]`.
- The common release gate.
- Commit: `docs: the outline and navigation atoms; CHANGELOG`. Push, its own PR in that
  repository, review, merge; the release is the controller's; the post-publication gate.

## 2. `@mcp-abap-adt/adt-clients` (repository mcp-abap-adt-clients, `packages/adt-clients`)

**Task 2.1 — the dependency.**
- `packages/adt-clients/package.json`: interfaces-adt to the published range; root
  `npm install`; lockfile check.
- Commit: `chore(deps): interfaces-adt <version>`.

**Task 2.2 — the navigation address.**
- Files: `src/endpoints/objects.ts` (`NAVIGATION`).
- Tests first: the address record's unit test (path, query building); `noHardcodedObjectAddresses`
  stays green.
- Commit: `feat(endpoints): the navigation target address`.

**Task 2.3 — `getNavigationTarget` and both atoms on `AdtUtils`.**
- Files: `src/core/shared/navigationTarget.ts` (the low-level request), `src/core/shared/AdtUtils.ts`
  (the member, both overloads, `implements IAdtObjectOutlineReadable` and
  `IAdtNavigationTargetReadable`), the utils result set (`navigationTarget` slot, default
  `rawDocument`), `src/__tests__/unit/capabilities/factoryReturnsCoverClass.ts` (`getObjectOutline`
  leaves `AwaitingItsAtom`), the capability manifest.
- Tests first, all red before the code:
  - `src/__tests__/unit/shared/navigationTarget.test.ts`: method `POST`, URL, query for each
    option combination (`uri` alone, with `filter`, with `fullname`, both), the caller's `Accept`
    and the default, no body, `timeout: 0`, stateless, one request; the slot applied; the caller's
    `analyse` applied;
  - a typecheck that `AdtUtils` satisfies both interfaces-adt atoms;
  - the coverage test with `getObjectOutline` removed from `AwaitingItsAtom`.
- Commit: `feat(utils): getNavigationTarget; AdtUtils implements the outline and navigation atoms`.

**Task 2.4 — live navigation (Live: onprem and cloud).**
- Files: `src/__tests__/integration/core/shared/navigationTarget.test.ts`, the overlay keys for the
  probed objects in the template and `docs/development/TEST_CONFIG_SCHEMA.md`: objects that exist
  already and are only read (an onprem program and a cloud function group whose outlines carry a
  form, a module, a local class, a type and a local method).
- Cases (spec §3.2): a form fragment `200` with `#start=`; a local method's
  `implementationIdentifier` `200`; its `definitionIdentifier` as measured per system; three
  navigations through `AdtBatchConnection('communication')` equal to their answers alone.
- The answers recorded, sanitised, into `corpus/adt/answers/` (the corpus scrub rules), one per
  kind adt-strategies' tests read (spec §3.3): form, module, local class, type, local method
  (implementation and definition link) on both systems; the `400` exception from cloud only (on
  onprem the definition link answers `200`, the same as the implementation link).
- Commit: `test(utils): navigation target live, onprem and cloud; corpus answers`.

**Task 2.5 — ready to publish.**
- Root gate (`npm run check`), unit suites green; the live run of 2.4 green on both systems; the
  common release gate.
- Docs: `docs/usage/ERRATA.md` entries (spec §3.2), `README.md`, `docs/usage/CLIENT_API_REFERENCE.md`,
  `docs/architecture/ARCHITECTURE.md`; CHANGELOG under `[Unreleased]`; no version change.
- Commit: `docs: navigation target, the ERRATA entries; CHANGELOG`. adt-clients is ready to
  release; it goes out in the controller's clients release (49.0.0), not before.

## 3. `@mcp-abap-adt/adt-strategies` (same repository, `packages/adt-strategies`)

adt-strategies depends on interfaces-adt only (its `dependencies` and `devDependencies` name no
adt-clients): it reads adt-clients' recorded corpus as files of the repository, which is not a
package dependency. So it never builds against adt-clients, and its section shares PR A.
adt-clients depends on adt-strategies, so adt-strategies is published first in the clients
release. Its tests read the corpus answers of task 2.4.

**Task 3.1 — the dependency.** interfaces-adt to the published range (if not done in 2.1).
Commit: `chore(deps): interfaces-adt <version>`.

**Task 3.2 — `readNavigationTarget`.**
- Files: `src/results/navigation.ts`, `src/index.ts`.
- Interfaces: `INavigationTarget`, `readNavigationTarget` (spec §1.2), through `sourcePosition`
  and the shared parse helpers; no regular expression.
- Tests first: `src/__tests__/navigationReadings.test.ts` over the corpus answers of task 2.4: form,
  module, local class, type, local method; the `400` exception and a reference without `start`
  read as `undefined`; `publicApi.test.ts` names the new export.
- Commit: `feat(results): readNavigationTarget`.

**Task 3.3 — ready to publish.** Gate green; the common release gate; README surface list;
CHANGELOG under `[Unreleased]`. Commit: `docs: readNavigationTarget; CHANGELOG`. PR A, holding both
sections, is reviewed and merged (clients #337); both go out in the clients release with the
analyzer.


## 4. `@mcp-abap-adt/adt-code-analyzer` (same repository, new `packages/adt-code-analyzer`)

**Task 4.0 — adt-clients: the navigation's source body** (in PR B: clients #337 merged without
it; the same task, the same repository).
- interfaces-adt to the release of task 1.5 (`packages/adt-clients/package.json`), lockfile check.
- Files: `src/core/shared/navigationTarget.ts`, `src/core/shared/AdtUtils.ts`,
  `docs/usage/CLIENT_API_REFERENCE.md`, `docs/usage/ERRATA.md` (design §2's handler reading: no
  body dumps on an event, the definition answered with the source), CHANGELOG `[Unreleased]`.
- Tests first: `navigationTarget.test.ts`: no body and no `Content-Type` without `source`; with
  it, exactly the text as the `text/plain; charset=utf-8` body (empty, CRLF, non-ASCII); one
  request, stateless. Live (onprem, and cloud on a function group): a local class's link with
  its include's source answers `CLASS … DEFINITION`, recorded into the corpus; on a function
  group whose class definition and implementation are in two includes, which include the
  answer names with the body (not measured yet; recorded into design §2, and an answer in
  another include is the analyzer's `start_mismatch` `include`).
- Commits: `chore(deps): interfaces-adt <version>`; `feat(utils): getNavigationTarget sends the source body`.

**Task 4.1 — the package.**
- Files: `packages/adt-code-analyzer/{package.json, tsconfig.json, README.md, CHANGELOG.md, src/index.ts}`;
  the root `package.json` workspaces and `publishOrder` (last, after adt-strategies, adt-clients and adt-clients-legacy);
  `release.yml` job; `allowScripts` unchanged.
- Dependencies: adt-clients and adt-strategies as workspace siblings, declared by semver range,
  never `file:`, `link:` or `workspace:`: during development the range their current workspace
  version satisfies (npm links a sibling only then), moved by the controller's release commit to
  the released versions (adt-clients `^49.0.0`) with the version bump; interfaces-adt by its
  published range from the registry. The lockfile's `"link": true` is only for these siblings
  (the repository's standing exception); every other entry resolves from the registry. The
  clean install after the release proves the package installs from the registry alone.
- Tests: on node:test. If #317 has merged, PR B is rebased onto it first and the package gets
  its thin `tools/run-tests.mjs` and `tools/test-entries.json` over the shared
  `tools/node-test/runner.mjs`, its `tsconfig.test.json` and test build as #317's spec states.
  If not, a minimal setup (`tsc` into `.test-build/`, `node --test` over it) is added, named as
  temporary in the package README, and replaced at the rebase.
- Tests first: the source scan (`src/__tests__/sources.test.ts`): no `makeAdtRequest`, no ADT path
  literal outside the shape constants, no regular expression literal or `RegExp`, no timer, no
  import or `require` of `abaplint` or an `@abaplint/` module, and no such name in any
  dependency section of the package's `package.json` — green on the empty package, each proven
  load-bearing by a planted violation.
- Commit: `feat(analyzer): the adt-code-analyzer package and its source rules`.

**Task 4.2 — the contracts.**
- Files: `src/types.ts`.
- Interfaces: everything of spec §1.3, the refusal union of spec §1.5 (the analyzer's codes),
  `InsertElement`, `ContainerBlock`, `InsertAnchors`.
- Tests first: typechecks for the discriminated unions (each refusal code with its payload; a
  wrong payload refused); `GetHandlers`, and a `BlockEndScanner.handler` call
  without a context refused; `Resolved` with `start`; `InterfaceAnswer.elements` by `index`,
  `address` optional (absent for a `PNM`); `OutlineElement.provisional`; `part`'s per-target
  inner `Located`; `insertion`'s `located` as inner results; the `CodeAnalyzer` signatures of
  spec §1.4 (a call with another shape refused).
- Commit: `feat(analyzer): the contracts`.

**Task 4.3 — the lexer.**
- Files: `src/lexer/lexer.ts`.
- Interfaces: statements with their tokens, line and column spans; a block stack hook; the
  `unlexable` refusal.
- Tests first: `src/__tests__/lexer.test.ts`: every lexical form of spec §4.2, each `unlexable`
  case with its line.
- Commit: `feat(analyzer): the lexer`.

**Task 4.4 — the scanner: blocks and nesting.**
- Files: `src/scanner/blocks.ts`, `src/scanner/nesting.ts`.
- Interfaces: the closed table of design §5.2; the nesting table; `bad_nesting`, `unbalanced`,
  `no_end`, `inside_macro`, `crosses_include`.
- Tests first: `src/__tests__/scanner.test.ts`: each table row; each nesting row accepted and
  refused; each fail-closed rule; `DEFERRED`, `LOAD`, `LOCAL FRIENDS`; macro cases.
- Commit: `feat(analyzer): block ends and nesting`.

**Task 4.5 — the scanner: event handlers and the `GET` rule.**
- Files: `src/scanner/handlers.ts`, `src/scanner/getHandlers.ts` (the `GET` statement's shape and
  its handler name, spec §2.1).
- Interfaces: `BlockEndScanner.handler` (spec §1.3): the `occurrence`-th handler of the event in
  the named include, found by its statement, never by navigation; spec §2.1's table, identity,
  end and refused statements; a `GET` opening a handler only when its shape fits and its name is
  one of the `GetHandlers` given (the scanner reads nothing else); `event_not_found`,
  `event_count_mismatch`.
- Tests first: `src/__tests__/handlers.test.ts` and `src/__tests__/getHandlers.test.ts`: every
  unit input of spec §2.1 as a planted case (each handler row as start and as end; three
  `START-OF-SELECTION` handlers by occurrence 1–3, occurrence 4; the counts differing, one entry
  for two handlers; case, comment after, shared line, in a comment, a literal or a macro body;
  two `AT SELECTION-SCREEN ON …`; only in another include; the implicit `START-OF-SELECTION`; a
  `PLE`; the `GET` cases: `GET spfli.` and its case and blank variants, `GET spfli LATE.`,
  `GET spfli FIELDS carrid connid.` (named `GET SPFLI`), `GET spfli LATE FIELDS carrid.` (named
  `GET SPFLI LATE`), each a start when its name is listed and ordinary when not; `GET TIME.`,
  `GET TIME FIELD t.`, `GET TIME STAMP FIELD ts.`, `GET RUN TIME FIELD r.`, `GET REFERENCE OF x
  INTO r.`, `GET spfli INTO x.`, `GET.` ordinary and not ends; `GET TIME.` a start only with
  `GET TIME` listed), each rule proven load-bearing.
- Commit: `feat(analyzer): event handlers and the GET rule`.

**Task 4.6 — identity, derived end, boundary.**
- Files: `src/scanner/locate.ts` (`BlockEndScanner.locate`).
- Interfaces: identity over the whole address with scope from the block stack; the end derived
  from the text; `end_mismatch` against SAP's end; `shares`.
- Tests first: `src/__tests__/locate.test.ts`: spec §4.2's identity, derived-end and boundary cases.
- Commit: `feat(analyzer): locate, the identity and boundary checks`.

**Task 4.6a — the opening statement.**
- Files: `src/scanner/statement.ts` (`BlockEndScanner.statement`).
- Interfaces: spec §1.3's member.
- Tests first: `src/__tests__/statement.test.ts`: spec §4.2's interface cases of the scanner (a
  multi-line `FORM` statement with comments and a literal holding `.`, `MODULE … INPUT.` and
  `OUTPUT.`, a start on another statement, no period, an unlexable include, a start inside a
  macro), a planted case per refusal, each rule proven load-bearing.
- Commit: `feat(analyzer): the opening statement`.

**Task 4.8 — include links and readers.**
- Files: `src/includes.ts`.
- Interfaces: spec §2.2's link shapes (plain string comparison), `IncludeReaders`,
  `include_unknown`.
- Tests first: every row's link parsed; a foreign shape refused.
- Commit: `feat(analyzer): include links`.

**Task 4.9 — the outline.**
- Files: `src/outline.ts`.
- Interfaces: `SourceOutline` from `readObjectOutline`; readable or informational per design §5.0;
  `scope`; addresses, a handler's with its `occurrence`; `informational.reason`; the function
  group's two-outline path; `FUGR/FF` elements.
- Tests first: `src/__tests__/outline.test.ts`: spec §4.2's "Per call" `outline` cases, over the
  recorded outlines (class, interface, program, function group and its include, and the
  recorded `END-OF-SELECTION` twice: two parts, occurrence 1 and 2).
- Commit: `feat(analyzer): the outline and its addresses`.

**Task 4.10 — `ref`.**
- Files: `src/ref.ts`.
- Tests first: `src/__tests__/ref.test.ts`: the `ref` cases of spec §4.2's "Per call" `resolve`
  (round trips, `undecodable`, `foreign_include`).
- Commit: `feat(analyzer): ref`.

**Task 4.11 — `AdtCodeAnalyzer`: `outline`, `resolve`, `part`.**
- Files: `src/AdtCodeAnalyzer.ts`, `src/index.ts`.
- Interfaces: `AdtCodeAnalyzerOptions`; the members only through `client`; the envelope over
  `AdtBatchConnection` on onprem and cloud, single navigation elsewhere; `source` and `outline`
  given (the locked form: next minor, section 6); the function module path; the etag from the
  wire answer; `resolve` and `part` exactly as their spec §1.4 entries state.
- Tests first: `src/__tests__/calls.test.ts` (recording connection): spec §4.2's "Per call" cases
  (the variant A cases of both sides among them, definition and implementation, on the
  one-include and the `SEWORKINGAREA` recordings, recorded read-only by task 4.13),
  for `resolve` and `part` (its unlocked form), each call's design §4.5 row exactly, every
  refusal of its spec §1.4 entry as a planted case beside a target that answers, and the
  connection that fails on any navigation of a `PE` or `PLE` fragment.
- Commit: `feat(analyzer): AdtCodeAnalyzer`.

**Task 4.11a — `interfaces`.**
- Files: `src/interfaces.ts`, `src/AdtCodeAnalyzer.ts` (the member), `src/index.ts`.
- Interfaces: `ElementInterface`, `InterfaceAnswer`, `AdtCodeAnalyzer.interfaces` (spec §1.3 and
  §1.4's `interfaces` entry).
- Tests first: `src/__tests__/interfaces.test.ts` (recording connection): spec §4.2's "Per call"
  `interfaces` cases, its design §4.5 row exactly, every refusal of its spec §1.4 entry planted.
  Until task 4.13 records the onprem answers, the recordings are hand-written from design §2's
  measured shapes; 4.13 replaces them with the sanitised recordings and the tests stay green.
- Commit: `feat(analyzer): each element's interface`.

**Task 4.12 — the analyzer's live objects (Live: onprem and cloud).**
- The analyzer only reads, so its live tests use objects that exist and are not changed (the
  shared read-only fixtures rule): delivered objects and the repository's shared objects. The
  overlay keys name them per system: a class with local classes and local test classes, an
  interface, a function group with forms, modules and a local class defined in an include of
  its own, onprem a program with events, forms (one with a multi-line `USING … CHANGING …`
  statement), modules, local classes and a local interface; onprem the delivered logical-database
  reports whose outlines name `GET` handlers (`RPLMIT00`: `GET PERNR`; one with a `LATE` handler
  and one with a `FIELDS` handler, chosen among those measured in design §2), named in the
  overlay, beside `ZAC_SHR_PROG` (no `GET` handler).
- An object kind no existing object provides on a system is added to adt-clients' shared setup
  (`npm run shared:setup`, its check) here, and created with the owner before task 4.13's run.
- Files: the overlay templates, `docs/development/TEST_CONFIG_SCHEMA.md`, the shared setup where
  needed.
- Commit: `test(analyzer): the live objects and their overlay keys`.

**Task 4.13 — live analyzer (Live: onprem and cloud).**
- Files: `src/__tests__/integration/*.test.ts`.
- Cases: spec §6's analyzer rows: every block of the test classes located and equal to the source
  read back; function group parts on both; program parts on both (on cloud on delivered
  programs, read-only: `DEMO_ABAP_OBJECTS_EVENTS`, `RSA1H000`, `SEWORKINGAREA`, and the include
  `/AIF/CONTACT_LIST_TOP`); `interfaces` of every form, module, local class and local interface
  of the programs and of the function group (both),
  each equal to its lines in the source read back, and every method's declaration of the test
  class and interface; which statement a local class's link navigates to on cloud, recorded into
  design §2; the outline names of every selection-screen event form the shared program has,
  recorded into design §2 (the abbreviations). A local class's definition by variant A: on a one-include program
  (the body answers the definition) and on `SEWORKINGAREA` (the body answers the implementation in
  `…FC1`, the bodyless request the definition in `…FCL`), and its implementation side on both,
  recorded, sanitised, for task 4.11. The `GET` handlers (spec §6's row, onprem, read-only): each
  report's outline `GET` names recorded as SAP writes them into design §2 (a `LATE` and a
  `FIELDS` handler among them), every `GET` handler located by its name and occurrence, its
  boundaries equal to the source read back, every other `GET` ordinary and not an end; a name
  that does not meet spec §2.1's match is recorded and refused, never assumed.
- The navigation answers of a local class (without a body: its implementation in a one-include
  program; with the include's source as the body: its definition, program and function group)
  recorded, sanitised, into the package's fixtures for task 4.11a; events: parts by the scanner,
  the run's trace holding no navigation of an event.
- Commit: `test(analyzer): live parts and interfaces, onprem and cloud`.

**Task 4.14 — ready to publish.**
- PR B is on #317's runner (rebased, the minimal setup gone); the root gate green; the common
  release gate; every `package.json` of the clients release declares semver ranges only; the
  package README (spec §4.3, a custom `BlockEndScanner` example), CHANGELOG under `[Unreleased]`
  (its first release, 0.1.0, is the controller's). Before publishing, the package is built and
  tested on the workspace siblings only; no install of it outside the repository is attempted
  then (its released dependencies are not on the registry yet).
- Commit: `docs(analyzer): README; CHANGELOG`. PR B is reviewed and merged. The controller's
  clients release publishes in `publishOrder` (adt-strategies, adt-clients 49.0.0,
  adt-clients-legacy, adt-code-analyzer 0.1.0); then the post-publication gate: a clean install of
  `@mcp-abap-adt/adt-code-analyzer@0.1.0` from the registry, outside the repository, and its entry
  loads.

## 5. mcp-abap-adt 24.3.0 (this repository, #401)

Starts once adt-clients 49.0.0 and adt-code-analyzer 0.1.0 are on the registry and through the
post-publication gate.

**Task 5.1 — the dependencies.** adt-clients, adt-strategies, adt-code-analyzer and
interfaces-adt to their published ranges (`package.json` of lib and of every package that
declares them); `npm install`; lockfile check. Commit: `chore(deps): …`.

**Task 5.2 — lib's contracts.**
- Files: `src/lib/sourceParts/types.ts`, exported from lib's public entry where an embedder needs
  them.
- Interfaces: `CodeAnalyzer` (with `interfaces`), `CodeAnalyzerFactory`, and lib's refusal union
  with every payload of spec §1.5's lib rows of the reads, discriminated on `code` (`InsertContainer`,
  `Edit`, `UpdateSourcePartArgs` and the write rows: next minor, section 6).
- Tests first: typechecks: each refusal code with its payload, a wrong payload refused; the
  shipped `AdtCodeAnalyzer` assignable to `CodeAnalyzer`.
- Commit: `feat(lib): the source-parts contracts`.

**Task 5.3 — the hash and the seam.**
- Files: `src/lib/sourceParts/sourceHash.ts`, `src/lib/sourceParts/codeAnalyzer.ts` (the members
  factory from `createAdtClient` with `rawDocument` and `wireItself`, and the default factory over
  the shipped `AdtCodeAnalyzer`; the contracts are task 5.2's), `src/lib/handlers/interfaces.ts` (the analyzer on the handler context),
  `src/lib/handlers/HandlerExporter.ts` and `src/embeddable/BaseMcpServer.ts` (the optional
  `codeAnalyzer`), the composition roots in `server-runtime/`.
- Tests first: hash known vectors; the seam test (an embedder's analyzer is called, the shipped
  one is not).
- Commit: `feat(lib): the source hash and the codeAnalyzer seam`.

**Task 5.4 — `part: "size"`.**
- Files: `src/lib/handlers/readPart.ts`, `src/lib/handlers/sourceRange.ts` (the size answer from
  the one GET, `range_with_size`), the 17 handlers of spec §5.2, lib's source reading keeping
  `etag`.
- Tests first: per tool, written and green before any change: the call without `part` answers
  byte for byte its recorded answer and sends the same requests (spec §5.8, "Whole reads
  unchanged"), then kept green; then the size answer, empty / final line feed / CRLF / mixed,
  `etag` present and absent, `range_with_size` before any request; legacy schemas without `size`.
- Commit: `feat(read): part "size" on every source read`.

**Task 5.5 — `GetObjectOutline` views.**
- Files: `src/handlers/system/readonly/handleGetObjectOutline.ts`.
- Cloud: `OUTLINE_TYPES` gains `PROG/P` (and `PROG/I`) for cloud; `available_in` of
  `GetSourcePart` covers programs and includes on cloud.
- Tests first: without `view` byte-identical to today on the recorded documents (written before
  any change, green, then kept green); `PROG/I`; `kinds`; `parts` with each filter;
  `filter_without_parts` before any request; no view chosen by size; spec §5.8's "Interfaces in
  `parts`" cases (every entry shape; the trace exactly; a class's and an interface's methods
  carrying their declarations' text in the answer, one source `GET` per include; a filter keeping
  one local method and not its class still answering the class's definition text; nothing for
  `kinds` or without `view`; a filter keeping only events and function modules: the outline alone;
  every kept outline element passed to `interfaces` as it is: a provisional local method
  answered with its canonical address and `ref`, none dropped; a kept local interface method
  answered without an address and with its interface's definition entry;
  one element refused); `PROG/P` and
  `PROG/I` accepted by the cloud schema and answered over the recorded cloud outlines.
- Commit: `feat(outline): PROG/I, the kinds and parts views, each piece's interface`.

**Task 5.6 — `GetSourcePart`.**
- Files: `src/handlers/source/readonly/handleGetSourcePart.ts`, the read-only and full group
  registrations.
- Tests first: schema shapes; `targets_empty`, `range_needs_one_target`, `range_outside`,
  a line range inside the second of two handlers; the
  answer per element over a recording connection with the shipped analyzer.
- Commit: `feat(read): GetSourcePart`.

**Task 5.10 — compact.**
- Files: `src/lib/compact/compactSchemas.ts`, `compactRoutes.ts`, `compactDescriptions.ts`,
  `compact-readonly-entries/src/handlers`, `compact-modify/src/handlers`.
- Adds to `HandlerGet`: `part: "size"`, `part: "source_part"`, and a new `part: "outline"`
  (`object_adt_type`, `object_name`, `view` and the filters) routed to `GetObjectOutline`'s
  handler; `object_structure` stays the repository tree. Outline types as the full tool's.
- Tests first: compact parity with the full tools on the same recordings (the `outline` part
  against `GetObjectOutline`, the `parts` view's interfaces included); on a stated legacy
  system `size`, `source_part` and `outline` with a view or a filter refused with zero
  requests (`HandlerUpdate`'s `edits`: next minor, section 6).
- Commit: `feat(compact): size, source_part and the outline part`.

**Task 5.11 — sets, batch, legacy, descriptions.**
- Files: the group definitions and `available_in`, `tools/batch-handlers.json`, the legacy sets,
  the descriptions.
- Tests first: the tool lists per binary and variant; the batch eligibility sentences; a legacy
  direct dispatch with the new fields sends zero requests; the literal-scan test; the prompts and
  listed-tool snapshots regenerated.
- Commit: `feat(sets): the new tools in their sets; outside batch mode; off on legacy`.

**Task 5.12 — shared objects (Live: onprem and cloud).**
- Files: `src/__tests__/admin/shared-deps/` (setup, check), the test-config template, the system
  configs' keys.
- Objects (spec §6): a test class with local classes, local test classes and ABAP Doc; a test
  interface; a test function group with forms, modules, a local class (its definition in an
  include of its own) and a module; onprem, a test program with events, forms (one whose opening
  statement runs over several lines with `USING` and `CHANGING`), modules, local classes, a local
  interface and an include.
- Run `shared:setup` with the owner; activation checked in ADT with the owner.
- Commit: `test(shared): the source-parts shared objects`.

**Task 5.13 — live suites (Live: onprem and cloud).**
- Files: `src/__tests__/integration/high/sourceParts/*.test.ts`.
- Cases: every row of spec §6, each stating where it runs (the writes and the storage
  measurement: next minor, section 6).
- Then one hard-mode run of the new tools per system.
- Commit: `test(integration): source parts live, onprem and cloud`.

**Task 5.14 — docs and the measured facts.**
- Files: `docs/architecture/SOURCE_PARTS.md` (every measured fact of the run into §2),
  `docs/user-guide/SOURCE_PARTS.md` (new), the generated `AVAILABLE_TOOLS*.md`, `BATCH_MODE.md`,
  `README.md`, `HANDLER_EXPORTER.md`, `ARCHITECTURE.md` §5, `docs/development/tests/`, the
  adt-clients ERRATA entries for what the runs measured (a follow-up PR there if new).
- Commit: `docs: source parts for users and embedders`.

**Task 5.15 — release 24.3.0 (Live: onprem and cloud).**
- Full integration on onprem and cloud (the minor-release rule), every failure fixed first;
  `test:install`; the release gate; the common release gate.

- CHANGELOG 24.3.0 (dated on each edit, checked on release day); the goal, this plan and the spec
  deleted, what they owe the future moved into the PR description.
- Commit: `docs: CHANGELOG 24.3.0; the working documents leave`. Merge, tag and publish follow the
  release guide; `release:verify` after publishing.

## 6. Next minor: the partial update

24.3.0 is reads only (the goal). These steps are the next minor's, kept so it starts from them:
nothing below is done in 24.3.0. The spec's §8 holds their contracts and tests.

- In adt-code-analyzer: `member`, `insertion` and `part`'s locked form (spec §1.4, each marked),
  with their spec §4.2 tests; the insert anchors below.

**Task 4.7 — insert anchors.**
- Files: `src/scanner/anchors.ts` (`BlockEndScanner.anchors`).
- Tests first: each anchor kind; `section_missing`; a shared `ENDCLASS` / `ENDINTERFACE` line.
- Commit: `feat(analyzer): insert anchors`.

**Task 5.7 — the diff parser.**
- Files: `src/lib/sourceParts/diff.ts`.
- Tests first: the grammar of spec §8.2 and every `diff_malformed` reason; `new_start` for change,
  pure addition and pure deletion, after adding and removing hunks; `hunks_order`,
  `hunks_overlap`; the no-newline marker in valid and invalid places.
- Commit: `feat(update): the unified diff parser`.

**Task 5.8 — the merge.**
- Files: `src/lib/sourceParts/merge.ts`.
- Tests first: replace, insert at the analyzer's anchors, element- and include-relative diffs,
  confinement (pure additions at `0`, `n`, `1 ≤ k < n`), `shares_lines`, `edits_overlap`, line
  ends kept, the final line end kept, ABAP Doc lines untouched.
- Commit: `feat(update): the merge`.

**Task 5.9 — `UpdateSourcePart`.**
- Files: `src/handlers/source/high/handleUpdateSourcePart.ts`, `src/lib/sourceParts/writeSequence.ts`
  (spec §8.1 over `withLock`), the write group registrations.
- Tests first (recording connection, the shipped analyzer): design §4.5's partial-update sequence
  exactly in each case of spec §8.3 (full address, short form, a handler edit, a handler and a form);
  the drift table; every safety case (zero `PUT`, `UNLOCK` sent); unlock after a failure past the
  lock; the lock and write target per row of spec §2.2; `insert_shape_mismatch` both ways (a
  class-shaped insert into an interface, an interface-shaped insert into a class),
  `edits_span_includes`, `include_not_member`, `not_writable`; spec §8.3's events under the lock
  (the second of two handlers replaced, the first untouched; an element diff of one handler;
  `shares_lines`; `event_not_found`; `event_count_mismatch`) and its one-include cases (the `…P01` local method written there,
  each planted refusal with zero `PUT`); a form `replace`, a method `insert` into a local class
  and a local method's element diff in one call: one locked `part`, one envelope, `insertion`
  making no request; `edits_empty` and `relative_to_required` with zero
  requests; every row of "Every refusal and its test" assigned to this task.
- Commit: `feat(update): UpdateSourcePart`.

- In lib: `InsertContainer`, `Edit`, `UpdateSourcePartArgs` and the write refusal rows (task 5.2's
  next-minor half); compact `HandlerUpdate`'s `edits` and `edits_with_source` (task 5.10's); the
  write sets and `available_in` (task 5.11's).
- Live: spec §8.4's rows and the SAP storage measurement (text sent, `sent_hash`, text read back,
  its hash, every difference recorded into design §2 and the ERRATA); the shared objects'
  write paths.
