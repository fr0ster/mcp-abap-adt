# Script-only tools Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A third access list, script-only. A matched tool is hidden from the model and callable
from scripts. One decision (`toolAccess`) answers both callers, and lib takes a model ceiling
for tiny.

**Architecture:** MCP lib only. `toolAccess` runs today's `narrowedEntries` once per view (model,
script) with the view's inputs. Registries carry an optional script view. `BaseMcpServer`
registers the model view with the SDK and copies the script view into a run's snapshot.
`HandlerExporter` hands out the model view and runs scripts on the script view.

**Tech Stack:** TypeScript, zod, node:test.

**Spec:** `docs/superpowers/2026-12-11-script-only-tools-design.md`. Its §5.2 table is the
contract, the owner's rulings of 2026-12-11 (spec §11) included: beside a script-only list only
an exact deny closes a script-run tool, and the ceiling holds all five resource tools.

## Global Constraints

- No regular expression in production code.
- No `any`.
- No `as` casts to dodge types.
- No timers.
- Static types first.
- Tests carry no time bounds and use small data.

How these apply here:

- No change to adt-clients, adt-strategies, interfaces-*; registry-only dependencies.
- No change to `scriptRuns/dispatcher.ts`, `exclusions.ts`, `eligibility.ts`, the launchers or any
  handler (spec §6).
- With no script-only list and no ceiling, every caller builds exactly today's single map.
- Tests:
  - build with `npm run test:build`, then run a file with
    `node tools/run-tests.mjs --concurrency 1 <src/…test.ts>`;
  - run a live file with `npm run test:coverage-family -- <src/…test.ts>`;
  - never run `node --test` directly.
- Every new test is proven load-bearing: apply the step's named break, see it red, revert.

## Review Focus

- `script-only: *` leaves `RunScript` (`HandlerScriptRun`) listed for the model (Task 3 test
  `a script-only pattern skips the script-run tools`; Task 6 test `RunScript stays listed under
  script-only *`).
- Beside a script-only list, `deny: *`, `deny: Run*` and an allowlist's implicit default leave
  the script-run tools to the model. An exact `deny: RunScript` and a stated
  `default-action: deny` close them, and an exact allow reopens them. Without a script-only
  list, `deny: *` closes them as today (Task 3 test `only an exact deny or a stated default
  closes a script-run tool`).
- A script-only tool's direct call is byte-equal to a denied tool's (Task 6 test `direct call of
  a script-only tool answers as a denied one`).
- Nothing configured: no script view anywhere, the same groups and entries (Task 5 test `no
  script view without a list`; Task 9 `nothingConfigured`).
- The derived routes. Script-only `HandlerGet` hides `HandlerGetPartial` from the model. Under
  `deny: HandlerGet` plus `script-only: HandlerGet`, scripts get `HandlerGet` but not
  `HandlerGetPartial` (Task 3 test `derived routes per view`).
- The pair rule. `HandlerLock.unlock` as script-only under `deny: HandlerLock` gives scripts the
  unlock alone (Task 3 test `HandlerLock unlock script-only`).
- A run's abapGit raw admission reads the script view's schemas, and the model's raw admission
  reads the model's (Task 6 test `abapGit schemas per view`).
- Prompts, search members, the batch sentence and the background offer come from the model view
  only (Task 6).

---

### Task 1: The grammar and the policy field

**Files:**
- Modify: `src/lib/access/deniedActions.ts`
- Test: `src/__tests__/unit/access/deniedActions.test.ts`

**Interfaces:**
- Produces:
  ```ts
  interface ToolActionPolicy {
    readonly allowedActions?: readonly AllowedEntry[];
    readonly defaultAction?: 'allow' | 'deny';
    readonly scriptOnlyActions?: DeniedActions | undefined;
  }
  function parseScriptOnlyEntry(text: string, name: string): DeniedEntry;
  ```
- Consumes: `isScriptRunTool` (`src/lib/scriptRuns/tools.ts`).

- [ ] **Step 1: Write the failing tests:**
  - `script-only takes the deny grammar`: `*`, `GetClass`, `Get*`, `HandlerGet.CLASS`,
    `HandlerActivate.CLAS/OC` and `HandlerDebugSession.get*` parse equal to `parseDeniedEntry`'s
    result.
  - `script-only refuses an exact script-run tool`: `RunScript`, `HandlerScriptGet` and
    `RunScript.x` each throw a `ParameterRefusal` whose message is `Invalid <name> entry
    "<text>": the script-run tools start scripts; hide them with --deny-actions`, with `<name>`
    being the form passed.
  - `script-only accepts patterns over the script-run tools`: `Run*` and `*` parse.
  - Break: drop the script-run check, and `refuses an exact script-run tool` goes red.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.** Add the field and `parseScriptOnlyEntry` (`parseDeniedEntry`, then
  the refusal when `!toolIsPrefix && isScriptRunTool(tool)`).
- [ ] **Step 4: Run and see them pass.** Then prove the break.
- [ ] **Step 5: Commit:** `feat(access): the script-only grammar`.

### Task 2: The configuration row

**Files:**
- Modify: `src/lib/config/accessRestrictions.ts`
- Test: `src/__tests__/unit/config/accessRestrictions.test.ts`

**Interfaces:**
- Produces: `SCRIPT_ONLY_ACTIONS_ROW: Parameter`. `readAccessRestrictions` answers
  `scriptOnlyActions` when a form gives entries.
- Consumes: `parseScriptOnlyEntry` (Task 1).

- [ ] **Step 1: Write the failing tests:**
  - `script-only from the CLI, env and YAML`: `--script-only-actions=GetClass,Get*`,
    `MCP_SCRIPT_ONLY_ACTIONS` and `restrictions.script-only-actions` each give the two parsed
    entries.
  - `script-only: CLI beats env beats YAML`: all three given, the CLI's entries win; env and YAML
    only, env's win.
  - `script-only absent when not given`: the key is absent. An empty YAML list leaves it absent.
  - `a malformed script-only entry names its form`: `Get**` given by env throws with
    `MCP_SCRIPT_ONLY_ACTIONS` in the message.
  - `an exact RunScript stops the start`: `--script-only-actions=RunScript` throws the Task 1
    words naming `--script-only-actions`.
  - `the row follows the deny row`: the index of `SCRIPT_ONLY_ACTIONS_ROW` in
    `ACCESS_RESTRICTION_ROWS` is the deny row's index plus one.
  - Break: read the row with `parseDeniedEntry`, and `an exact RunScript stops the start` goes
    red.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.** Add the row (help text: "Tools or tool actions hidden from the model
  and callable from scripts: the deny grammar. Wins over --deny-actions; an exact
  --allow-actions entry opens the tool for the model too. The script-run tools cannot be named
  exactly. Default: none."). Read it in `readAccessRestrictions`.
- [ ] **Step 4: Run and see them pass,** together with every test that pins a binary's `--help`
  restriction section. Update their expected text where they list the rows.
- [ ] **Step 5: Commit:** `feat(config): --script-only-actions`.

### Task 3: The decision — `toolAccess`

**Files:**
- Create: `src/lib/access/toolAccess.ts`
- Modify: `src/lib/access/withoutDenied.ts`
- Test: `src/__tests__/unit/access/toolAccess.test.ts` (new), `src/__tests__/unit/access/withoutDenied.test.ts` (must pass unchanged)

**Interfaces:**
- Produces:
  ```ts
  type Caller = 'model' | 'script';
  interface ToolAccessOptions { readonly modelCeiling?: ReadonlySet<string> | undefined }
  const SCRIPT_MODEL_CEILING: ReadonlySet<string>;
  interface ToolAccess {
    forModel(groups: readonly BaseHandlerGroup[]): BaseHandlerGroup[];
    forModel(groups: readonly IHandlerGroup[]): IHandlerGroup[];
    forScripts(groups: readonly BaseHandlerGroup[]): BaseHandlerGroup[];
    forScripts(groups: readonly IHandlerGroup[]): IHandlerGroup[];
    may(caller: Caller, tool: string, value?: string): boolean;
    hasScriptView(): boolean;
    unmatched(groups: readonly IHandlerGroup[]): { readonly denied: readonly string[]; readonly scriptOnly: readonly string[] };
    closedForEveryone(groups: readonly IHandlerGroup[]): number;
  }
  function toolAccess(denied: DeniedActions, policy?: ToolActionPolicy, options?: ToolAccessOptions): ToolAccess;
  // withoutDenied.ts, internal:
  interface ViewRules { denied: DeniedActions; whole: DeniedActions; allowedValues: DeniedActions;
                        defaultAllowed: boolean; scriptOnlyGiven: boolean }
  // model view, script-run tools: closed only by an exact, value-less deny entry when scriptOnlyGiven
  function narrowedEntries(entries: readonly HandlerEntry[], rules: ViewRules): HandlerEntry[] | undefined;
  ```
- `withoutDenied(groups, denied, policy)` keeps its overloads and returns
  `toolAccess(denied, policy).forModel(groups)`.

- [ ] **Step 1: Write the failing tests.** The fixture is one small `BaseHandlerGroup` with two
  plain tools, one compact tool (`HandlerGet` from its narrowing) and one tool excluded from
  scripts (`excludedFromScripts('session', …)`).
  - `the precedence table`: one table-driven test over spec §5.2 rows 1–15. Each row asserts
    `may('model', X)`, `may('script', X)`, and whether X is in `forModel(groups)` and in
    `forScripts(groups)`; the message names the row.
    - Break (a): make script-only lose to deny in the script view; rows 4 and 12 go red.
    - Break (b): let an exact allow lose to script-only in the model view; rows 6 and 8 go red.
  - `a script-only pattern skips the script-run tools`: `script-only: *` over a group holding
    `RunScript` and `HandlerScriptRun` keeps both in `forModel` (row 16). Break: drop the skip;
    red.
  - `only an exact deny or a stated default closes a script-run tool` (rows 16–18), over a group holding `RunScript`
    and `GetClass`, each case asserting `may('model', 'RunScript')` and its presence in
    `forModel`:
    - `script-only: GetClass` with `deny: *`: open;
    - `script-only: GetClass` with `deny: Run*`: open;
    - `script-only: GetClass` with `allow: GetProgram` (implicit default deny): open;
    - `script-only: GetClass` with `default-action: deny`: closed;
    - `script-only: GetClass` with `default-action: deny` and `allow: RunScript` (allowed by
      name): open;
    - `script-only: GetClass` with `deny: RunScript` (the exact-deny case): closed;
    - no script-only list, `deny: *`: closed (as today).
    - Break (a): drop the pattern skip, and the first two cases go red.
    - Break (b): let the skip ignore an exact deny, and the exact-deny case goes red.
    - Break (d): let the skip ignore a stated `default-action: deny`, and the stated-default case
      goes red; drop the exact allow's precedence, and the allowed-by-name case goes red.
    - Break (c): apply the skip without a script-only list, and the last case goes red.
  - `a tool no script may call is closed for everyone`: rows 20 and 21, and
    `closedForEveryone(groups)` is `1` for row 20 and `0` for row 21. Break: count without the
    eligibility check; red.
  - `the model ceiling`: with `modelCeiling: new Set(['ReadResource'])` and `deny: *`, `forModel`
    holds exactly `ReadResource`, and `forScripts` holds nothing. With `allow: GetClass` the
    model still holds only `ReadResource`, and scripts get `GetClass` (row 22). Break: apply the
    lists to the ceiling; red.
  - `SCRIPT_MODEL_CEILING`: equals the six script-run names plus `ListResources`, `ReadResource`,
    `WriteResource`, `WriteScript` and `DiscardResource`.
  - `script-only by value`: `script-only: HandlerGet.CLASS`. The model's `HandlerGet` schema
    refuses `object_type: 'CLASS'`, and the script's accepts it. Under `deny: *` the script's
    `HandlerGet` accepts only `CLASS`.
  - `HandlerLock unlock script-only`: `deny: HandlerLock` plus `script-only: HandlerLock.unlock`
    gives scripts a `HandlerLock` that accepts `action: 'unlock'` and refuses `'lock'`; the model
    has no `HandlerLock`.
  - `derived routes per view`:
    - `script-only: HandlerGet` leaves `HandlerGetPartial` out of `forModel` and in `forScripts`;
    - `deny: HandlerGet` plus `script-only: HandlerGet` gives scripts `HandlerGet` and not
      `HandlerGetPartial`;
    - `script-only: UpdateClass` closes `UpdateSourcePart`'s class rows for the model only.
  - `the identity returns`:
    - no lists: `forModel(groups)` and `forScripts(groups)` hold the same group objects as the
      input;
    - script-only alone: `forScripts` returns the input groups as they are;
    - `hasScriptView()` is false with no script-only list and no ceiling, and true with either.
  - `may answers by value`: `may('script', 'HandlerGet', 'CLASS')` and
    `may('model', 'HandlerGet', 'CLASS')` follow `script-only: HandlerGet.CLASS`.
  - `unmatched names both lists`: a deny `DebugStep` and a script-only `GetFoo` that match
    nothing come back in their own lists.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.**
  - Build `ViewRules` per caller as spec §5.1 states.
  - Refactor `narrowedEntries` to take them, with the derived denials computed from
    `rules.denied`.
  - A script-only tool entry denies a name in the model view only when `!isScriptRunTool(name)`.
  - With a script-only list given, a script-run tool in the model view is closed only by an
    exact, value-less deny entry naming it or by a stated `default-action: deny`, unless an
    exact allow names it; deny patterns and an allowlist's implicit default skip it (spec §5.4).
  - The ceiling filters the model view by name.
  - `withoutDenied` delegates to `forModel`.
- [ ] **Step 4: Run and see them pass,** with `withoutDenied.test.ts`,
  `lockActionDenials.test.ts` and `rebuiltDescriptions.test.ts` unchanged and green. Then prove
  each break.
- [ ] **Step 5: Commit:** `feat(access): toolAccess — one decision, two views`.

### Task 4: The start line

**Files:**
- Modify: `src/lib/access/startLine.ts`
- Test: `src/__tests__/unit/access/startLine.test.ts`

**Interfaces:**
- Produces:
  ```ts
  function accessStartLine(
    restrictions: AccessRestrictions,
    unmatched: { readonly denied: readonly string[]; readonly scriptOnly: readonly string[] },
    tree: boolean,
    scriptOnly?: { readonly closedForEveryone: number; readonly ceiling: number | undefined },
  ): string;
  ```

- [ ] **Step 1: Write the failing tests:**
  - `script-only clause`: three entries, one unmatched and two closed give
    `script-only-actions 3 (matching nothing here: GetFoo; closed for everyone: 2)`. The clause
    sits after `deny-actions`.
  - `script-only clause, nothing to name`: `script-only-actions 2`.
  - `ceiling clause`: `model ceiling 9`.
  - `today's lines unchanged`: every existing expectation in the file passes as written.
  - Break: drop the closed count; red.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.**
- [ ] **Step 5: Commit:** `feat(access): the script-only start line`.

### Task 5: The registry, `registryOf` and `restrictedStart`

**Files:**
- Modify: `src/lib/handlers/registry/CompositeHandlersRegistry.ts`, `src/lib/toolSet.ts`
- Test: `src/__tests__/unit/access/scriptOnlyRegistry.test.ts` (new), `src/__tests__/unit/access/resourceToolsAtStart.test.ts`

**Interfaces:**
- Produces:
  ```ts
  interface ScriptView<Group extends IHandlerGroup> {
    readonly groups: Group[];
    readonly filterImplicitGroups: (groups: IHandlerGroup[]) => IHandlerGroup[];
  }
  // CompositeHandlersRegistry
  constructor(handlerGroups?: Group[], failOnDuplicate?: boolean,
              filterImplicitGroups?: (groups: IHandlerGroup[]) => IHandlerGroup[],
              scriptView?: ScriptView<Group>);
  getScriptHandlerGroups(): Group[] | undefined;
  readonly filterImplicitScriptGroups: ((groups: IHandlerGroup[]) => IHandlerGroup[]) | undefined;
  // toolSet.ts
  function registryOf(toolSet, transport, served, denied?, policy?, options?: ToolAccessOptions): CompositeHandlersRegistry;
  function restrictedStart(toolSet, transport, served, restrictions?, resourceTools?, options?: ToolAccessOptions): RestrictedStart;
  ```

- [ ] **Step 1: Write the failing tests:**
  - `no script view without a list`: `registryOf(fullToolSet, 'stdio', …, [], {})` answers
    `getScriptHandlerGroups()` `undefined` and `filterImplicitScriptGroups` `undefined`.
  - `the views differ by the script-only tools`: `scriptOnlyActions: [GetClass]` gives a model
    view without `GetClass` and a script view with it. The two name sets differ by exactly
    `{GetClass}`.
  - `implicit groups per view`: `filterImplicitScriptGroups` keeps a script-only `ReadResource`
    in a `ResourceHandlersGroup`, and `filterImplicitGroups` drops it.
  - `the ceiling reaches the registry`: `registryOf(compactToolSet, …, { modelCeiling:
    SCRIPT_MODEL_CEILING })`. The model view holds only ceiling names; the script view holds
    the set.
  - `the start line counts script-only` (in `resourceToolsAtStart.test.ts`):
    `restrictedStart(…, { deniedActions: [], scriptOnlyActions: [ListResources, GetFoo], lists:
    {} }, true)`. The start line names `GetFoo` only.
  - Break: always pass a script view; `no script view without a list` goes red.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.** `registryOf` builds `toolAccess(denied, policy, options)` and passes
  `scriptView` only when `hasScriptView()`. `restrictedStart` uses `unmatched` and
  `closedForEveryone` from the same `ToolAccess`.
- [ ] **Step 4: Run and see them pass,** with `nothingConfigured.test.ts` green unchanged.
- [ ] **Step 5: Commit:** `feat(access): registries carry the script view`.

### Task 6: The server — two site maps

**Files:**
- Modify: `src/embeddable/BaseMcpServer.ts`
- Test: `src/__tests__/unit/access/restrictedServer.test.ts`, `src/__tests__/unit/scriptRuns/admissionParity.test.ts`, `src/__tests__/unit/resources/resourcePolicyParity.test.ts`

**Interfaces:**
- Produces, all private:
  ```ts
  siteToolOf(entry: HandlerEntry, environment: SapEnvironment | undefined, flags: SiteFlags):
    { readonly listed: ListedTool; readonly site: SiteTool; readonly definition: ToolDefinition;
      readonly withHandle: ZodObject; readonly enveloping: Enveloping | undefined } | undefined;
  scriptSiteTools: Map<string, SiteTool> | undefined;
  scriptAbapGitSchemas: Map<string, ZodType> | undefined;
  ```
  Use the types the loop holds today. `SiteFlags` carries `servesEnvelopes` and `served`.
- Consumes: `getScriptHandlerGroups`, `filterImplicitScriptGroups` (Task 5).

- [ ] **Step 1: Write the failing tests:**
  - `a script-only tool is not listed` (`restrictedServer.test.ts`): an in-process server on
    `registryOf(…, scriptOnlyActions: [GetClass])`. tools/list lacks `GetClass`, no prompt's
    text names it, and no tool's search members name it.
  - `direct call of a script-only tool answers as a denied one`: the answer to `tools/call
    GetClass` is byte-equal (`deepEqual` on the JSON-RPC answer, id normalised) to the answer on
    a server with `deny: GetClass`. Break: register script-view entries with the SDK; red.
  - `RunScript stays listed under script-only *`: a server with a script-run owner and
    `script-only: *` lists `RunScript`, `StopScript` and `GetScriptRun`, and no tool of the set.
    Under `deny: *` with `script-only: GetClass` it lists the three and nothing else, and a run
    calls `GetClass`.
  - `an exact deny closes RunScript beside script-only`: `deny: RunScript` with
    `script-only: GetClass` lists no `RunScript`.
  - `mcp.call reaches a script-only tool` (`admissionParity.test.ts`): a run under
    `script-only: GetClass` calls `GetClass`. The answer equals the one under no restriction; an
    `allowed-packages` refusal equals the model's refusal under no script-only list. Break: copy
    `siteTools` into the snapshot; red.
  - `a tool closed for everyone`: under `script-only: *`, a script's call of a session tool gets
    today's exclusion words.
  - `abapGit schemas per view`: a script-only `HandlerAbapGit.push`. The run's raw admission
    accepts `push`, and the model's raw admission denies it.
  - `script_uri per view` (`resourcePolicyParity.test.ts`):
    - a script-only `ReadResource` offers `script_uri`;
    - `deny: ReadResource` does not;
    - a ceiling with `deny: *` does.
    - Break: read only the model map; the first case goes red.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.**
  - Extract `siteToolOf` from the loop at `BaseMcpServer.ts:2594–2790`, with no change in
    behaviour. Run the full `restrictedServer`, prompts and search suites green before going on.
  - Add the script loop, the two maps and the snapshot and `script_uri` reads (spec §6).
- [ ] **Step 4: Run and see them pass,** with `rebuiltDescriptions`, the prompt suites and
  `scriptRuns/*` green.
- [ ] **Step 5: Commit:** `feat(server): script-only tools — the model's and the script's maps`.

### Task 7: The exporter

**Files:**
- Modify: `src/lib/handlers/HandlerExporter.ts`
- Test: `src/__tests__/unit/access/exporterDenied.test.ts`, `src/__tests__/unit/scriptRuns/embedder.test.ts`

**Interfaces:**
- Produces: `HandlerExporterOptions.modelCeiling?: ReadonlySet<string> | undefined`. It
  inherits `scriptOnlyActions` from `ToolActionPolicy`.
- Private: `libraryEntries(view: Caller)`, `handedOut(key, view: Caller)`,
  `scriptHandlerGroups`, `scriptRegistryGroups`, `filterImplicitScriptGroups`.

- [ ] **Step 1: Write the failing tests:**
  - `getHandlerEntries hands out the model view` (`exporterDenied.test.ts`): with
    `scriptOnlyActions: [GetClass]` and `scriptRuns`, the entries lack `GetClass`. A run started
    through them calls `GetClass`.
  - `registerOnServer lists the model view`: the `McpServer`'s tools lack `GetClass`, and a run
    started there calls it.
  - `createRegistry carries both views`: `getScriptHandlerGroups()` holds `GetClass`, and
    `getHandlerGroups()` does not.
  - `RunScript's scope reads the script view`: `scriptOnlyActions` naming every write tool under
    `deny: *` with read allows. RunScript is listed with the full scope, not `[read-only]`.
    Break: read the scope from the model view; red.
  - `the ceiling on the exporter`: `modelCeiling: SCRIPT_MODEL_CEILING`. `getHandlerEntries`
    holds only ceiling names, and the run map holds the set.
  - `the embedder's own groups are untouched` (`embedder.test.ts`): a non-`BaseHandlerGroup`
    group is the same object in both views.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement** spec §6's exporter bullets.
- [ ] **Step 4: Run and see them pass,** with `scriptRuns/serverStrategy.test.ts`,
  `scriptRuns/scriptTools.test.ts` and `scriptRuns/resources.test.ts` green.
- [ ] **Step 5: Commit:** `feat(exporter): script-only tools on every path`.

### Task 8: The public surface

**Files:**
- Modify: `src/lib/access/index.ts`
- Test: `npm run test:check`

- [ ] **Step 1:** Export `toolAccess`, `parseScriptOnlyEntry`, `SCRIPT_MODEL_CEILING` and the
  types `ToolAccess`, `ToolAccessOptions` and `Caller`. `src/index.ts:16` carries them.
- [ ] **Step 2:** `npm run test:check` passes. A test file importing each name from the lib entry
  (`src/__tests__/unit/access/toolAccess.test.ts` imports through `../../../index`) compiles.
- [ ] **Step 3: Commit:** `feat(lib): export toolAccess and the script-only grammar`.

### Task 9: Unchanged behaviour

**Files:**
- Test: `src/__tests__/unit/access/nothingConfigured.test.ts`

- [ ] **Step 1: Add** `no script view with nothing configured`: for every set, on stdio and
  http, with the data tools on and off, `restrictedStart` with no restrictions gives a registry
  whose `getScriptHandlerGroups()` is `undefined`. The listed definitions equal those of
  `registryOf` without options. Break: make `registryOf` always pass a script view; red.
- [ ] **Step 2: Run and see it pass.**
- [ ] **Step 3: Commit:** `test(access): nothing configured, no script view`.

### Task 10: Live

**Files:**
- Create: `src/__tests__/integration/coverage/scriptOnlyTools.live.test.ts`

- [ ] **Step 1: Write** one hard-mode test. The server is started with
  `--script-only-actions=GetClass` and a script-run owner. tools/list lacks `GetClass`.
  `RunScript` with `mcp.call('GetClass', { class_name: <the shared class from test-config> })`
  answers the class source. The test states where it runs (hard mode, either system kind) in
  its title.
- [ ] **Step 2: Run:** `npm run test:coverage-family --
  src/__tests__/integration/coverage/scriptOnlyTools.live.test.ts`, with the full log saved.
- [ ] **Step 3: Commit:** `test(live): a script reaches a script-only tool`.

### Task 11: Docs

**Files:**
- Modify:
  - `docs/user-guide/ACCESS_RESTRICTIONS.md`
  - `docs/user-guide/CLI_OPTIONS.md`
  - `docs/configuration/YAML_CONFIG.md`
  - `docs/user-guide/SCRIPT_RUNS.md`
  - `docs/architecture/HANDLER_EXPORTER.md`
  - `src/embeddable/docs/ARCHITECTURE.md`
  - `docs/user-guide/HANDLERS_MANAGEMENT.md`
  - `README.md`
  - `CHANGELOG.md`

- [ ] **Step 1: ACCESS_RESTRICTIONS.md** as spec §9. The five examples, each runnable as
  written:
  - YAML:
    ```yaml
    restrictions:
      script-only-actions: [GetClass, UpdateClass]
    ```
  - CLI `--script-only-actions=GetClass,UpdateClass` and env
    `MCP_SCRIPT_ONLY_ACTIONS=GetClass,UpdateClass`.
  - `script-only-actions: ['*']` with `allow-actions: [GetProgram]`. The model sees
    `GetProgram` and the three script-run tools; scripts reach the whole set.
  - `deny-actions: ['*']` with `script-only-actions: [GetClass, UpdateClass]`. The model keeps
    the script-run tools, and scripts get the two: script-only wins over deny.
  - `deny-actions: [RunScript]` beside a script-only list: the exact deny still closes it.
  - `default-action: deny`, `allow-actions: [RunScript, StopScript, GetScriptRun]` and
    `script-only-actions: [GetClass]`: the model sees the three script-run tools, scripts get
    `GetClass`; without the allow entries the model would see nothing.
  - Code: `new HandlerExporter({ deniedActions, scriptOnlyActions:
    entries.map((e) => parseScriptOnlyEntry(e, 'scriptOnlyActions')), scriptRuns })`, and
    `restrictedStart(set, transport, served, restrictions, true, { modelCeiling:
    SCRIPT_MODEL_CEILING })`.
  - The table, rows 16–22, the start line clause and the "Script runs" correction.
- [ ] **Step 2: CLI_OPTIONS.md, YAML_CONFIG.md:** one row each, beside the deny row.
- [ ] **Step 3: SCRIPT_RUNS.md, HANDLER_EXPORTER.md, ARCHITECTURE.md, HANDLERS_MANAGEMENT.md,
  README.md:** the script view, `toolAccess`, `modelCeiling` and the option.
- [ ] **Step 4: CHANGELOG.md:** an `[Unreleased]` entry (dated, per the changelog rule) with
  spec §10's note and migration lines. The version bump is the release's, on the owner's word.
- [ ] **Step 5:** Every example's YAML and CLI forms are read by a test. Add a case to
  `config/accessRestrictions.test.ts` reading the YAML examples verbatim, and one to
  `access/toolAccess.test.ts` asserting each example's model and script views as the docs state
  them.
- [ ] **Step 6: Commit:** `docs: script-only actions`.

### Task 12: Close-out

- [ ] **Step 1:** Delete `docs/superpowers/2026-12-11-script-only-tools-design.md` and this plan
  once implemented. What they still owe (tiny adopting `SCRIPT_MODEL_CEILING`, the guides
  reading `toolAccess`) goes into the PR description first.
- [ ] **Step 2: Commit:** `docs: the script-only spec and plan leave — implemented`.
