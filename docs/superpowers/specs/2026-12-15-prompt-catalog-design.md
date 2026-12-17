# The prompt catalog — structure, requirements and effort

Date: 2026-12-15. Status: approved by the owner (2026-12-15); §6 decides every open question of §5 and overrides
any earlier section it contradicts. Owner's request of 2026-12-15:
prompts organised by set → subgroup (plain tools / scripts) → use-case group (analytics,
support, development) → use case; an effort class per prompt; how a prompt declares what
it needs and how the server keeps out every prompt or route for something switched off.

Sources read: `guides/src/{useCases,workarounds,pages,pageTools,advice}.ts`,
`script-library/scripts/*/{core,compact}/*.js` (headers), `script-library/src/{provider,catalog,header}.ts`,
`src/lib/prompts/*` (`analytics.ts` as in HEAD `1c0cf3524`), `src/lib/resources/providerView.ts`,
`src/lib/toolSet.ts`, `src/lib/systemKind.ts`, `src/embeddable/BaseMcpServer.ts`
(`registerListedPrompts`, `listPromptsOfServedScripts`), `available_in` of the handlers named below.

## 0. Facts the design rests on

| Fact | Where |
|---|---|
| The guides define 10 use cases: analytics 4, development 3, support 3; `USE_CASE_GROUPS = ['analytics','development','support']`. | `guides/src/useCases.ts` |
| The guides define 8 workaround pages with no use-case group; their library group is `workaround`. | `guides/src/workarounds.ts`, `pages.test.ts` ("the library adds workaround") |
| Library scripts exist for `analytics` (7) and `workaround` (8), on core and compact each. `development` and `support` hold none (their `USE.md` says so). | `script-library/scripts/` |
| A page is decided from the `ProviderView`: `requires` unserved → not listed; a step whose `needs` are unserved is dropped, `unless` makes a fallback, `see` names only what is served; a page with no step left is not listed. | `guides/src/pages.ts` (`renderPage`, `stepLine`) |
| `servedTool` counts a tool served if it is in the model's **or** the script's tools (compact: with its `compactValue` in the schema's dispatch enum, its `compactProperty` in the schema). | `pages.ts` |
| A library script is visible where every `@calls` tool (names only, never a value) is in `view.scriptTools` and it can be run by URI. No system-kind tag exists. | `script-library/src/catalog.ts` (`visible`), `header.ts` |
| Prompts read a `PromptSource`: the listed **model** tools on the stated kind, `stateHandle`, and `servedScripts` (from `scriptInterfaces(view)`). They are re-registered once the view exists. | `src/lib/prompts/types.ts`, `BaseMcpServer.ts` |
| On `legacy` no prompt is listed today (`promptKindOf` → `undefined`); no tool declares `legacy` (parked), so a legacy server lists only the resource, run and session tools. **Owner, 2026-12-15: `legacy` is read as `onprem`** (`statedSystemKind`, `ProviderView.systemKind`): legacy follows the onprem rows, each listed where its requirements are served. `promptKindOf` still blocks prompts on legacy; Task 11's registration follows the onprem reading instead. | `src/lib/prompts/source.ts`, `src/lib/handlers/interfaces.ts`, `src/lib/systemKind.ts` |
| Tiny = the core (or core-ro) set under a model ceiling: the model sees only the script-run and resource tools (and on HTTP the long session); scripts reach the core set (not the background runs). `setKind` is `core`, `ceiling` is `true`. | `src/lib/toolSet.ts`, `providerView.ts` |
| HEAD's analytics prompts are one per **library script** (`analytics-corpus`, …-`impact`, …-`development`, …-`call-graph`, …-`dependency-graph`, …-`excerpt`, …-`classes`), each with a partial-read route and a script route; their partial routes are a private table (`PARTIAL_ROUTES`, `RouteTool {tool, member, part}`) that duplicates `ToolNames`. | `src/lib/prompts/analytics.ts` |
| Kind limits visible in tools: `RuntimeRunProgram` and `UpdateProgram` are `available_in: ['onprem']`; the other tools named below are onprem + cloud. | handlers' `available_in` |
| The workaround scripts call standard function modules (`BAL_DB_SEARCH`, `BP_JOBLOG_READ`, `DOCU_GET`, `READ_TEXT`, `SVRS_*`, …) through a helper class; every name was checked on premise only. | `workarounds.ts` header comment |

## 1. The catalog tree

Prompts are listed per set, so the set is the tree's root, not part of a name (§4). The
use cases are the guides' — nothing invented. The workaround pages have no use-case group in
the guides; they are shown as their own branch until the owner files them (Q1).

```
core | compact                                   tiny (subset of core)
├─ tools   (plain tools; the model calls them)    ├─ tools  — none: the model has no plain tool (decision)
│  ├─ analytics                                   └─ scripts
│  │  ├─ report explanation        report explanation tools prompt       ├─ analytics   (the 4 analytics use cases, -script)
│  │  ├─ change-impact         analytics-change-impact        ├─ development (the 3, -script)
│  │  ├─ where-used            analytics-where-used           ├─ support     (the 3, -script)
│  │  └─ development documentation  development documentation tools prompt └─ workaround  (the 8, -script)
│  ├─ development
│  │  ├─ change-activate       development-change-activate
│  │  ├─ create-rap            development-create-rap
│  │  └─ code execution       code execution tools prompt
│  ├─ support
│  │  ├─ debug                 support-debug
│  │  ├─ short-dump analysis         short-dump analysis tools prompt
│  │  └─ trace-profile         support-trace-profile
│  └─ workaround (no guide group — Q1)
│     helper-class, run-sequence, customizing, logs, texts,
│     field-catalog, transport-keys, version-history   workaround-<name>
└─ scripts (library scripts; the model launches a run)
   └─ the same 18 leaves, each <group>-<use-case>-script
```

Leaves per set: core 36, compact 36, tiny 18. Every leaf is shown only where its
requirements are served (§3) — the counts are the catalog's ceiling, not what a server lists.

**The prompts that exist today and where they land** (Q2, Q3):

| Today | Kind | Lands as |
|---|---|---|
| `create`, `get`, `update`, `delete`, `activate`, `check`, `unit_test`, `transport` | one operation, plain tools, core + compact | not use cases: kept as **operation prompts** outside the tree, or folded into `development-change-activate` / `-create-rap` (Q2) |
| `where_used` | one operation | the step `analytics-where-used` starts with; name clash `where_used` / `…-where-used` (Q2) |
| `analytics-<script>` ×7 (HEAD) | one per library script, two routes each | the building blocks the analytics use-case prompts chain; kept as script prompts, or replaced by the 4 use-case prompts (Q3) |

## 2. Assessment

Classes: **A** ready — the guide page (text, steps, set variants) and every tool/script exist,
the prompt is text over them; **B** guide-like text must be written; **C** needs a library
script; **D** needs a tool or part the set lacks; **E** not doable on this set.
Kind column: what onprem / cloud change. Legacy is read as onprem (owner, 2026-12-15) and
follows the onprem column: a row is listed where its requirements are served — on legacy today,
whose server lists no ABAP tool (none declares `legacy`), that is none that names one.

### 2.1 Use cases — plain tools (core and compact; tiny: E by decision)

| Prompt | Needs on core | Needs on compact | Exists | Missing | Core | Compact | Kind |
|---|---|---|---|---|---|---|---|
| report explanation tools prompt | `GetObjectOutline`, `GetSourcePart`, `GetIncludesList`/`GetProgram`; hints program-include, ddic | `HandlerGetPartial`, `HandlerGet` | guide page, tools | prompt text | A | A | cloud: no customer reports in ABAP Cloud — classes only (Inference) |
| analytics-change-impact | `GetWhereUsed`; `SearchSource`, `ListTransports`, outline/parts | `HandlerSystem` `where_used`/`search_source`/`transports`, `HandlerGetPartial` | guide, tools | prompt text | A | A | — |
| analytics-where-used | `GetWhereUsed`, `SearchSource` | `HandlerSystem` `where_used`/`search_source` | guide, tools, `where_used` op prompt | prompt text | A | A | — |
| development documentation tools prompt | hint package/transport; `GetPackageContents`, `ReadTransportObjects`, outline/parts | `HandlerGet` `PACKAGE` part `contents`, `TRANSPORT`; `HandlerGetPartial` | guide, tools | prompt text | A | A | — |
| development-change-activate | one write tool (`WRITE_ANY`), `ActivateObjects`, `RunUnitTest` | `HandlerLock`, `HandlerUpdate`, `HandlerActivate`, `HandlerUnitTestRun` | guide, tools, `update` op prompt | prompt text | A | A | cloud: `UpdateProgram` onprem only (drops with the tool) |
| development-create-rap | `CreateBehaviorDefinition`, `CreateServiceDefinition`, `CreateServiceBinding`, `ListServiceBindingTypes`, `UpdateServiceBinding`, `ActivateObjects` | `HandlerCreate` `BEHAVIOR_DEFINITION`/`SERVICE_DEFINITION`/`SERVICE_BINDING`, `HandlerServiceBindingListTypes`, `HandlerUpdate` `SERVICE_BINDING`, `HandlerActivate` | guide, tools | prompt text | A | A | — |
| code execution tools prompt | `RuntimeRunClass` or `RuntimeRunProgram`; helper-class, run-sequence workarounds; `RuntimeListFeeds` | `HandlerProfileRun` `CLASS`/`PROGRAM`; `HandlerDumpList` | guide, tools | prompt text | A | A | cloud: report route drops (`RuntimeRunProgram` onprem); FM via helper class: released APIs only |
| support-debug | `DebugSetBreakpoints`, `DebugStartListener`, `DebugWait`; a run tool; two calls at once or a 2-key script | `HandlerDebugBreakpoints`, `HandlerDebugSession` `listen`/`attach` | guide (both sets' steps) | prompt text | A | A | — ; the listen-and-run step needs the client to make two calls without awaiting the first |
| short-dump analysis tools prompt | `RuntimeListFeeds`, `RuntimeGetDumpById` | `HandlerDumpList`, `HandlerDumpView` | guide, tools | prompt text | A | A | — |
| support-trace-profile | `RuntimeRunClass`/`RuntimeRunProgram` (`profile`), `RuntimeListProfilerTraceFiles`, `RuntimeAnalyzeProfilerTrace` | runtime-trace hint (`HandlerProfileRun`/`List`/`View`) | guide, tools | prompt text | A | A | cloud: report profiling drops |

### 2.2 Use cases — scripts

| Prompt | Scripts | Exists | Missing | Core | Compact | Tiny | Kind |
|---|---|---|---|---|---|---|---|
| report explanation script prompt | corpus → call-graph, dependency-graph → excerpt | all 4 scripts, both sets; launch paragraphs (`analytics.ts`); guide's CHAIN steps | prompt text; tiny: the guide's follow-up steps (selection texts, field lists) worded for a script of the model's own | A | A | B | as plain |
| analytics-change-impact-script | corpus → impact → excerpt | scripts, guide | as above; tiny: the transports and dynamic-search follow-ups | A | A | B | — |
| analytics-where-used-script | impact (depth 1) or corpus → call-graph | scripts, guide | as above; tiny: the `SearchSource` follow-up | A | A | B | — |
| development documentation script prompt | development → corpus → graphs → excerpt | scripts, guide | as above | A | A | B | compact `development` reads no version history (no version tool) — default transports absent |
| development-change-activate-script | none — guide asks for a script of the model's own | — | a `development/` library script (write, check, activate, unit test; compact: lock/unlock) | C | C | C | cloud: no program writes |
| development-create-rap-script | none | — | a `development/` RAP-stack script | C | C | C | — |
| code execution script prompt | none (helper class lives inside each workaround script) | — | a `development/` run script (class run, helper-class FM call, sequence) | C | C | C | cloud: released APIs only |
| support-debug-script | none | — | a `support/` debug script (listen + run on two session keys) | C | C | C | needs `sessionKeys ≥ 2` |
| short-dump analysis script prompt | corpus + call-graph only for the upstream step | analytics scripts | a `support/` dump script (list, read, read the stack's units) | C | C | C | — |
| support-trace-profile-script | none | — | a `support/` profile script (run with profile, newest trace, hit list) | C | C | C | cloud: classes only |

### 2.3 Workarounds (group pending Q1)

| Page | Plain (core / compact) | Script(s) | Script core / compact / tiny | Kind |
|---|---|---|---|---|
| helper-class | A / A — create, write, activate, run, delete a class | none generic | C / C / C | cloud: released APIs only |
| run-sequence | A / A | none | C / C / C | — |
| customizing | A / A | none | C / C / C | cloud: no SPRO (guide) — E on cloud |
| logs | A / A | read-application-logs, read-job-logs | A / A / A | cloud: E (unreleased FMs; Inference, not measured) |
| texts | A / A | read-documentation, read-sapscript-texts | A / A / A | cloud: E (Inference) |
| field-catalog | A / A | read-field-catalog | A / A / A | cloud: E (Inference) |
| transport-keys | A / A | read-transport-keys | A / A / A | cloud: E (Inference) |
| version-history | A / A | read-version-history, read-class-enhancement | A / A / A | cloud: E (Inference) |

Every workaround (plain or script) needs the class write and run tools: on the `-ro` sets
(core-ro, compact-ro, tiny-ro) each is E — the access narrowing removes it (§3).

### 2.4 Counts

| Set | Rows | A | B | C | D | E |
|---|---|---|---|---|---|---|
| core | 36 (18 tools + 18 scripts) | 27 | 0 | 9 | 0 | 0 |
| compact | 36 (18 + 18) | 27 | 0 | 9 | 0 | 0 |
| tiny | 18 (scripts only) | 5 | 4 | 9 | 0 | 0 (tools subgroup E by decision) |
| **all** | **90** | **59** | **4** | **27** | **0** | — |

E is a property of a (set, kind, narrowing) — cloud for the workaround
scripts, legacy where a row's tools are not listed there, `-ro` for writes and runs — and is enforced by the requirements, not by a row.
No D: every tool a use case names exists on both sets (`pages.test.ts` checks the names).
The 9 C rows per set are 6 missing scripts for development/support and 3 workarounds with
no script; one script serves its row on core, compact and tiny alike only once written per set.

## 3. Requirement declaration and availability

### 3.1 One table, the guides' types

A prompt is a **row of one table** that points at a guide page; its requirements are the
page's `Link`s, not code.

```ts
// guides/src/prompts.ts — the catalog
interface PromptRow {
  readonly page: string;               // a USE_CASES or WORKAROUNDS name: the text and steps come from it
  readonly group: UseCaseGroup | 'workaround';
  readonly subgroup: 'tools' | 'scripts';
  readonly sets: readonly ('core' | 'compact' | 'tiny')[];
  readonly requires?: readonly Link[]; // beyond the page's own (scripts: the library scripts it launches)
  readonly arguments: readonly PromptArgument[]; // each may carry `needs: Link[]`: dropped where unserved
}
```

`Link` gains three members, each served/unserved from the view like the others:

| New link | Served where | Replaces |
|---|---|---|
| `{ tool: { …, compactPart } }` (field of `ToolNames`) | the compact tool's `part` enum lists it | `RouteTool.part` in `analytics.ts` |
| `{ kind: 'onprem' \| 'cloud' }` | `view.systemKind` is that kind (new `ProviderView` field, from the stated system type) | nothing — today no kind beyond tool listing |
| `{ caller: 'model' \| 'script', link }` | `link` is served to that caller only | `servedTool`'s model-or-script union, for prompts |

Script headers gain `@kind onprem` (a script listed only on that kind) and, optionally,
`@calls HandlerCreate CLASS` (a dispatch value checked like `compactValue`) — Q4, Q5. Then a
library script on cloud or with its value denied is invisible, and every prompt or step that
names it drops through the existing `{ script }` link with no prompt-side rule.

### 3.2 How availability is computed

| Input | Read from | Decides |
|---|---|---|
| set | `view.setKind`, `view.ceiling` (tiny = core + ceiling) | which rows (`sets`), which page steps (`only`) |
| listed tools after access | `view.modelTools` (tools subgroup), `view.scriptTools` (scripts subgroup) | tool links |
| compact members and parts | the tool's registered schema: dispatch enum (`compactValue`), property (`compactProperty`), `part` enum (`compactPart`) | value-level links |
| served scripts | `library.read(uri, view)` → `visible()` | `{ script }` links |
| run conditions | `uriRunnable`, `nestingDepth`, `sessionKeys` | `nestedRuns`, `sessionKeys` links; the chain as one run or one run per script |
| system kind | `view.systemKind`; `legacy` is `onprem` (owner, 2026-12-15) — `promptKindOf`'s block on legacy is not followed | `{ kind }` links |

The subgroup fixes the **caller** every tool link is checked for: a tools prompt is evaluated on
the view with `scriptTools` emptied (the model must call each tool itself); a scripts prompt on
the view with `modelTools` cut to the run and resource tools (the run must be launchable by the
model: `uriRunnable(view, 'model')`) and tool links checked against `scriptTools`. Same
`renderPage`, two derived views — no second evaluator.

### 3.3 Include, exclude, drop

| Level | Rule (all from `renderPage`) |
|---|---|
| prompt | listed iff its set is in `sets`, page `requires` + row `requires` are served under the subgroup's view, and at least one step is left; a scripts prompt also needs ≥1 `{ script }` link served |
| route / step | dropped where a `needs` link is unserved; `unless` gives the fallback (one run per script where `nestedRuns` is unserved; two calls where `sessionKeys < 2`) |
| named link | named in the text only where served (`see`) |
| argument | dropped where its `needs` are unserved; `client` exists only on scripts prompts |
| launch | the run step's text gets `launchParagraph(client, stateHandle)` from lib (unchanged) |

### 3.4 Shared with the guides, not duplicated

- The guides package owns the table and renders the text (it already owns the pages, `Link`, `servedTool`, `toolsNamed`).
- `ResourceProvider` gains `prompts?(view): readonly ProvidedPrompt[]` — name, description, arguments, `instruction(args)` — beside `guidePages` and `scriptInterfaces`. `BaseMcpServer` registers them where it now re-registers prompts once the view exists (`listPromptsOfServedScripts`), after lib's operation prompts. lib keeps the client launch words and the argument schema helpers (`closedRequiredArgument`); guides call them through the hook's input.
- `analytics.ts`'s `PARTIAL_ROUTES`/`RouteTool`/`familyOf` go away: the partial route is the page's steps evaluated on the tools view. A plain registration (`registerAbapPrompts`) has no provider and lists only the operation prompts, as today.

### 3.5 Tests

| Test | Proves |
|---|---|
| **Nothing switched off is shown** — over `TOOL_SETS` (the 8 sets of `guides/src/__tests__/views.ts`) × narrowings (none, deny one tool at a time from every row's links, deny a compact value, script-only, data tools on/off, `-ro`) × kind (onprem, cloud, none) × library (served / absent) × `nestingDepth` 0/1 × `sessionKeys` 1/2 × each `client` | every listed prompt's every rendered text names only tools served to its subgroup's caller (with value and part), only visible script URIs; a prompt whose requirements are gone is not listed |
| **Everything on is shown** | full core and full compact with the library on onprem list every row of their set; tiny lists every scripts row whose scripts exist |
| **The table is the guides'** | every row's `page` exists, its `group` is the page's group, every `{script}` a row names exists in the library for each set in `sets` |
| **Load-bearing** | delete a requirement from one row (and a `@kind` from one header) → the first test goes red; revert |
| fixture | `tests/fixtures/tools/listed-prompts.json` per set and kind, regenerated, diff reviewed |

## 4. Naming

| Part | In the name | Why |
|---|---|---|
| set | no | prompts are listed per set |
| group | prefix: `analytics-`, `development-`, `support-`, `workaround-` | HEAD already uses `analytics-`; clients sort by name, so a group stays together |
| use case | the guide page's name | one name across guides, library and prompts |
| subgroup | suffix `-script` for the scripts subgroup, none for plain tools | the plain prompt is the default; tiny lists only `-script`, the same names as core, so docs carry one name per prompt |

Examples: `analytics-change-impact`, `analytics-change-impact-script`, short-dump analysis tools prompt,
`workaround-logs-script`. The operation prompts keep their names (Q2).

## 5. Open questions for the owner — settled by §6

Each question below is decided in §6 (same numbers); the list is kept as the record of what was asked.


1. Workarounds have no use-case group in the guides: file them (logs → support, texts / field-catalog / version-history / transport-keys → analytics, helper-class / run-sequence → development, customizing → ?) or keep a `workaround` branch?
2. Operation prompts (`create` … `transport`, `where_used`): keep them outside the tree as they are, or fold them into the use-case prompts (and resolve `where_used` vs `analytics-where-used`)?
3. HEAD's seven `analytics-<script>` prompts: keep as script building blocks beside the four use-case prompts, or replace them?
4. Add a `@kind onprem` header tag so the workaround scripts (function modules checked on premise only) are hidden on cloud?
5. Let `@calls` carry a dispatch value (`HandlerCreate CLASS`) so a script whose value is denied is hidden?
6. One subgroup = one prompt: does the split replace HEAD's two routes in one prompt (tools route + script route)?
7. An analytics use case chains 3–4 scripts: one launch through a composing script where `nestedRuns` is served, else one launch per script — or one library script per use case (C instead of A)?
8. The 6 missing `development/` and `support/` scripts: write them (C rows become A), or list those use cases on the tools subgroup only?
9. Tiny's analytics follow-up steps (transports, dynamic-call search) need words for "a script of your own" — write them in the guide pages (B), or drop those steps on tiny?
10. Prompts come from the guides provider (`ResourceProvider.prompts?(view)`): acceptable that a plain registration without the guides lists only the operation prompts?

## 6. Owner's decisions (2026-12-15)

1. **Workarounds are their own branch.** The eight workaround pages stay out of analytics, support and development:
   the group `workaround`, prompts `workaround-<page>` (tools) and `workaround-<page>-script` (scripts), as §1
   draws it. No workaround is filed under a use-case group.
2. **Operation prompts stay outside the tree.** `create`, `get`, `update`, `delete`, `activate`, `check`,
   `unit_test`, `transport` and `where_used` keep their names and behaviour as an **operations** group, listed by lib
   on every registration (with or without the guides). The use case `where-used` is renamed so that it does not
   clash with the `where_used` operation: the guide page becomes usage listing (still unreleased, so the rename is
   free), its prompts usage listing tools prompt and usage listing script prompt; §4's rule of one name across guides,
   library and prompts holds.
3. **The seven per-script prompts stay** — `analytics-corpus`, `analytics-impact`, `analytics-development`,
   `analytics-call-graph`, `analytics-dependency-graph`, `analytics-excerpt`, `analytics-classes` — in the scripts
   subgroup, one per library script, beside the use-case prompts. They keep their names (an exception to §4's
   `-script` suffix: each already names a script) and their `client` argument and launch paragraphs; they lose the
   partial-read route (decision 6), so each is listed only where its script is served and runnable by the model.
4. **`@kind onprem`** is a header tag of the library: a script carrying it is visible only where `view.systemKind`
   is `onprem`. Every workaround script carries it. A plain workaround row whose page needs unreleased function
   modules on cloud (`customizing`, `logs`, `texts`, `field-catalog`, `transport-keys`, `version-history`; §2.3)
   carries `{ kind: 'onprem' }` among its row requirements, so the tools prompt drops on cloud too.
5. **`@calls` carries a dispatch value**: `@calls HandlerCreate CLASS` — a tool and, after one space, a value of one
   of its dispatch fields. The script is visible only where the tool is a script's tool **and** its registered
   schema offers that value (as `servedTool` checks `compactValue`). This supersedes the catalog rule of
   2026-12-13 ("the catalog checks tools only"). The compact workaround scripts name their values
   (`HandlerCreate CLASS`, `HandlerUpdate CLASS`, `HandlerLock CLASS`, `HandlerActivate CLASS`,
   `HandlerProfileRun CLASS`, `HandlerDelete CLASS`).
6. **One prompt per subgroup.** A use case has a tools prompt (`<group>-<page>`) and a scripts prompt
   (`<group>-<page>-script`); the HEAD two-route prompt (partial route + script route in one text,
   `ROUTES_HEADLINE`, `SCRIPT_ONLY_WORDS`, `PARTIAL_ROUTES`) goes away.
7. **An analytics use case launches one composing library script** — one task, one run: report explanation script,
   `change-impact.js`, usage listing script, development documentation script in `script-library/scripts/analytics/{core,compact}/`,
   each running the analytics scripts it composes by URI (nested runs). Where a script may not run scripts
   (`nestedRuns` unserved), the use case's scripts prompt is not offered (no one-run-per-script fallback in a
   prompt). The excerpt step stays the model's after the run (it needs the lines the question picks): the composing
   script answers the URIs, the prompt's text names `analytics-excerpt` / `excerpt.js` as the follow-up. A composing
   script declares what it runs with a new header tag, `@runs <group>/<name>` (one per script it runs): it is visible
   only where each is visible and a script can run a script by its URI (`uriRunnable(view, 'script')`).
8. **No new development or support scripts in 26.6.0.** The six use cases of those groups get tools prompts only;
   their scripts rows are not in the catalog. The same holds for the three workaround pages without a script
   (`helper-class`, `run-sequence`, `customizing`): no scripts row.
9. **Tiny writes the analytics follow-ups as "a script of your own"** (class B): the guide pages' steps that tiny
   cannot take with a model-called tool (the transports check, the dynamic-call source search, the selection texts,
   the field lists) get a tiny-only text (`only` on the ceiling view) telling the model to make them as calls inside a
   script of its own, naming the tools a script may call.
10. **Without the guides provider only the operation prompts are listed** — a plain registration
    (`registerAbapPrompts`), `--guides off`, and any embedder without the guides provider.

### 6.1 The catalog after the decisions

| Subgroup | core / compact | tiny |
|---|---|---|
| tools | 10 use cases (analytics 4, development 3, support 3) + 8 workarounds = 18 | none |
| scripts | 4 analytics use cases + 7 per-script + 5 workarounds with scripts = 16 | the same 16 |
| operations (lib) | 9 (`where_used` included), as today | as today |

Every count is a ceiling: a row is listed only where its requirements are served (§3), so `-ro` loses the workaround
rows, cloud the `@kind onprem` and `{ kind: 'onprem' }` ones, `nestingDepth 0` the four analytics use-case scripts
prompts, library off every scripts row, guides off every row but the operations.
