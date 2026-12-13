# Guides and the Script Library Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship two packages:
- `@mcp-abap-adt/guides`: dynamic guides and the script hint;
- `@mcp-abap-adt/script-library`: scripts runnable by URI.

Both are served through a read-only resource-provider contract in lib, and found through `instructions`,
`ListResources` with `query`, and native MCP resources.

**Architecture:**
- lib gets `ResourceProvider` and a typed `ProviderView`.
- **The view is built after handler registration** from the server's effective tool maps: the model's view and the
  script view, each after the access decision and script eligibility.
- **The one resource port** (`resourceTools`, `src/lib/resources/port.ts`) consults the providers after the store.
  The model's tools, scripts and `script_uri` reads all go through it.
- **A provider-only mode** of the port serves native resources over HTTP and SSE.
- The guides and the library are providers in their own packages.
- Our binaries register both by default.

**Tech Stack:** TypeScript, `@modelcontextprotocol/sdk` 1.32.x (`ServerOptions.instructions` at construction,
`registerResource` / resource list and read handlers), node:test, QuickJS scripts (the `script-runs` runner).

**Spec:** `docs/superpowers/specs/2026-12-13-guides-library-design.md`. It is the authority; read it whole before your task.

## Global Constraints

- **No regular expressions in production code.** The one exception is the dynamic-call candidate detection inside the
  analytics library scripts (owner, 2026-12-12).
- **Types:** no `any`, and no `as` casts that dodge types (`as const` is fine). Static types come before runtime
  checks; a runtime check is only for data from outside the type system.
- **No timers, no TTLs, no limits of our own.**
- **Dependencies come from the registry only.**
  - The new packages are at version `26.5.14` (lockstep) and declare `@mcp-abap-adt/lib` as both a peer and a dev
    dependency, `^26.5.14`, during development.
  - At the 26.6.0 release step every floor is raised to `^26.6.0` and lib is published first, because lib 26.5.14
    lacks the provider API. That is not this plan's work, but the PR description must state it.
  - Their layout copies `script-runs/`.
- **No names of a real system, no other MCP server, no local bench or path** in committed files: code, tests, docs,
  scripts.
- **Constructed hostile objects and callers that break the types are out of scope.**
- **Provider URIs:**
  - `mcp-abap://guide/…` for the guides;
  - `mcp-abap://library/<group>` for a catalog;
  - `mcp-abap://library/<group>/<name>.js` for a script.
- **Kinds.** `RESOURCE_KINDS` (`transfer`, `script`, `checkpoint`) stays the writable set, unchanged. A new
  `PROVIDER_KINDS` = `RESOURCE_KINDS` plus `catalog` is what a provider entry may carry, so `catalog` is never
  writable.
- **Library switch on our binaries:** `--script-library` / `MCP_SCRIPT_LIBRARY` / YAML `script-library.enabled`.
  Default on; `off` or `false` hides it. An embedder controls it by registering the provider or not, so there is no
  lib option.
- **Library header tags:** `@summary`, `@arg <name> <type> <description>`, `@returns`, `@calls <tool>`,
  `@set core|compact`, `@group`.
- **Targeted tests:** `bash -c 'npm run test:build && node tools/run-tests.mjs --concurrency 1 <repo-relative .test.ts paths>'`.
  Run them with low concurrency; the machine is low on memory.
- **Live tests:** `MCP_TEST_CONFIG=/home/okyslytsia/prj/mcp-abap-adt/tests/test-config.yaml npm run test:coverage-family -- <file>`.
  - Use the test user only.
  - Ping `http://127.0.0.1:8000/sap/public/ping` first.
  - Run one on-premise run at a time.
  - Never print credentials.
  - Go through the MCP endpoint handlers.
- **Commits:** small, with the trailers `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and
  `Claude-Session: https://claude.ai/code/session_01FAcaVUMbx1tbsPf7eicYCG`. Never `--no-verify`, never commit
  `.superpowers/`.
- **Docs** go with the task that changes the behaviour. CHANGELOG `[Unreleased]` entries are dated, and nothing about
  the past is rewritten.

## Review Focus

1. **An empty or whitespace-only `query`** lists everything, like no `query`. Task 1 adds the test.
2. **A provider URI under `DiscardResource`** is refused `resource_not_available`, from the model and from a script.
   A write can never produce a provider URI, because the store mints its own. Task 1 adds the test.
3. **A hidden library script** answers `resource_not_available` on `ReadResource` and when run by its URI, from the
   model or nested in a script. It is hidden either because one of its calls is denied or because the library is
   switched off. Its use text is also absent from the catalog. Tasks 4 and 6 add the tests.
4. **A guide that loses its last allowed tool** to a deny is absent from both `list` and `read`. Task 3 adds the
   test.
5. **Native `resources/list` over Streamable HTTP** with a valid `x-mcp-state-handle` shows no written resource,
   global ones included: provider entries only. Task 2 adds the test.

---

### Task 1: lib — providers, the view, the port, `query`

**Files:**
- Create: `src/lib/resources/providers.ts`, `src/lib/resources/providerView.ts`
- Modify:
  - `src/lib/resources/index.ts` (`PROVIDER_KINDS`)
  - `src/lib/resources/port.ts`
  - `src/lib/resources/group.ts` (`ListResources` `query`, in its core and compact forms)
  - `src/embeddable/BaseMcpServer.ts`
  - `src/lib/handlers/HandlerExporter.ts`. Each takes the option `resourceProviders`, builds its view after
    registration, and passes providers and view to every `resourceTools(...)` call: `BaseMcpServer.ts` ~3567 and
    ~3866, and `HandlerExporter.ts` ~1064, ~1174 and ~1244.
- Test:
  - `src/__tests__/unit/resources/resourceProviders.test.ts`
  - `src/__tests__/unit/resources/listQuery.test.ts`
  - `src/__tests__/unit/resources/providerView.test.ts`

**Interfaces:**
- Produces, exported from lib's root:
  - `type ProviderKind = ResourceKind | 'catalog'`.
  - `interface ViewTool { readonly name: string; readonly description: string; readonly inputSchema: unknown; readonly search?: { readonly keywords: readonly string[]; readonly semantic: string } | undefined }`.
    `search` is the filtered `_meta` search text the registered tool carries (`src/lib/listedTool.ts`), not the
    raw `toolSearchTexts()`, so denied actions are not in it.
    `inputSchema` is the JSON schema the server lists, a value from outside the type system, read with checks.
  - `interface ProviderView { readonly setKind: 'core' | 'compact'; readonly modelTools: ReadonlyMap<string, ViewTool>; readonly scriptTools: ReadonlyMap<string, ViewTool>; readonly may: (caller: 'model' | 'script', tool: string, value?: string) => boolean; readonly ceiling: boolean }`
    - `modelTools` is the model's effective tools after access.
    - `scriptTools` is the script view's effective tools after access and `scriptEligible`. Tools absent from the
      model's list but callable by scripts (tiny, script-only) are in it with their schemas.
    - `may` is `toolAccess.may` restricted to tools in the matching map; it answers per value for compact
      `object_type` / `action`.
    - `ceiling` is true on tiny.
    - The scripts guide reads `WriteScript` presence and the run tool names from the maps.
  - `function providerViewOf(input: { setKind; registered: { model: readonly ViewTool[]; script: readonly ViewTool[] }; may: (caller, tool, value?) => boolean; ceiling: boolean; sessionKeys: number | undefined; nestingDepth: number | undefined }): ProviderView`
    in `providerView.ts`. It is called **after** registration on every path that serves calls: `BaseMcpServer`, and
    on `HandlerExporter` both `registerOnServer()` and `getHandlerEntries()` (~981), each building the view from
    the tools that path serves. The exporter's `createRegistry()` (~1710) carries `may` like `toolSet.ts`. `registered` holds the final tools as
    registered and dispatched: names and schemas after every skip and rewrite. `may` is the original access predicate,
    which the registry must carry through (`src/lib/toolSet.ts` ~205: keep `toolAccess`'s `may` on the registry
    beside its filtering callbacks). `sessionKeys` is the host's typed bound of session keys per run where script
    runs are served, else `undefined`; `nestingDepth` is the script-run owner's `scriptNestingDepth`, passed on every
    serving path.
  - `ProviderView` gains `readonly sessionKeys: number | undefined` and `readonly nestingDepth: number | undefined`
    (the script nesting depth where runs are served).
  - `function uriRunnable(view: ProviderView, caller: 'model' | 'script'): boolean` in `providerView.ts` holds the
    host's own conditions for a URI run.
    - **The model:** the run tool is in `modelTools`, and `ReadResource` is in the model's or the script view, as
      `BaseMcpServer` ~3621 gates it.
    - **A script:** the run tool and `ReadResource` are in `scriptTools`, and `nestingDepth` ≥ 1 (`scriptRuns/port.ts`
      ~313).
    - A test checks each condition against a real run's refusal.
  - `interface ProviderEntry { readonly uri: string; readonly kind: ProviderKind; readonly description: string; readonly bytes: number; readonly mime_type: string }`
  - `interface ResourceProvider { readonly prefix: string; list(view: ProviderView): readonly ProviderEntry[]; read(uri: string, view: ProviderView): { readonly entry: ProviderEntry; readonly text: string } | undefined; instructionLines?(setKind: 'core' | 'compact'): readonly string[] }`
  - `function matchesQuery(entry: { readonly uri: string; readonly description?: string | undefined }, query: string | undefined): boolean`
    - Plain code.
    - The query is split on whitespace; every word must occur, case-insensitively, in the URI or the description.
    - An empty, whitespace-only or absent query matches all.
- **The port.** `ResourceToolsOptions` gains `providers?`, `view?` and `mode?: 'all' | 'providers-only'` (default
  `'all'`). The `ResourceTools` operations:
  - `list(query?: string)` returns the store's references, then provider entries mapped into the port's listing
    shape (`scope: 'provider'`), filtered. In `'providers-only'` mode it returns no store entry.
  - `read(uri)`: a provider-prefixed URI goes to its provider, and `undefined` means `resource_not_available`.
    Other URIs go to the store, except in `'providers-only'` mode, where they are `resource_not_available`.
  - `discard` of a provider URI is `resource_not_available`.
  - `write` is unchanged.
- **No store, providers given:** the port works in `'providers-only'` mode. `ListResources` and `ReadResource` are
  served (read-only), and `WriteResource`, `WriteScript` and `DiscardResource` are not. Today both server paths
  omit every resource tool when there is no store; that changes only when providers are given.
- **The script-run dispatcher** reads `script_uri` through the same port, so a provider `script` entry runs. A nested
  run still needs `ReadResource` in the script view.

- [ ] **Step 1: Write the failing tests.**
  - **`providerView.test.ts`**, on core, compact and tiny registries built by lib's tool-set exports:
    - a tool in the registry that registration skips is absent from both maps;
    - with a deny list, `modelTools` lacks the denied tool;
    - with a script-only entry, `scriptTools` holds it and `modelTools` does not;
    - a script-ineligible tool is absent from `scriptTools`;
    - on compact with `HandlerGet` restricted by a deny entry on one object type, `may('model', 'HandlerGet', <that type>)`
      is `false` and another type is `true`;
    - on tiny, `ceiling` is true and `scriptTools` holds the core set's eligible tools;
    - `sessionKeys` equals the configured bound on a server with script runs, and is `undefined` without them.
  - **`resourceProviders.test.ts`**, with a fake provider on prefix `mcp-abap://guide/`:
    - `ListResources` lists its entry after the store's;
    - `ReadResource` returns its text and kind `catalog`;
    - `DiscardResource` of its URI answers `resource_not_available` from the model and from a script;
    - `WriteResource` with kind `catalog` is refused by the schema;
    - a provider `script` entry runs through `RunScript` with `script_uri`;
    - the same nested from a script whose view has `ReadResource`, and refused when the view lacks it;
    - the same through `HandlerExporter.registerOnServer()` and through `HandlerExporter.getHandlerEntries()`;
    - with no store and one provider, `ListResources` and `ReadResource` are listed and serve the provider, and
      `WriteResource` is not listed;
    - the provider's `read` receives a view whose `modelTools` has `RunScript`.
  - **`listQuery.test.ts`:**
    - `query: 'clas zcl_a'` matches the description `CLAS ZCL_A / method RUN: …`;
    - `'ZCL_A missing'` matches nothing;
    - `''` and `'   '` list everything;
    - `'guide/debugger'` matches on the URI alone.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.** The schema text of `query` is "Words to look for in each resource's URI and
  description; every word must occur, case does not matter."
- [ ] **Step 4: Run** `src/__tests__/unit/resources/`, `src/__tests__/unit/scriptRuns/`, `src/__tests__/unit/access/`,
  then `npm run test:check` and `npm run lint:check`. All pass.
- [ ] **Step 5: Docs.**
  - `docs/user-guide/SCRIPT_RUNS.md`: provider resources and `query`.
  - The embedder's guide (`src/embeddable/docs/ARCHITECTURE.md`): `resourceProviders` and `ProviderView`.
  - The resource tool reference, if generated.
  - A CHANGELOG entry.
- [ ] **Step 6: Commit.**

### Task 2: lib — `instructions` and native MCP resources

**Files:**
- Create: `src/lib/instructions.ts`, `src/lib/resources/native.ts`
- Modify:
  - `src/embeddable/BaseMcpServer.ts`: `instructions` into `super(...)`; native registration after the view is
    built.
  - The HTTP and SSE launcher paths in `server-runtime/src/` (they pass `transport`).
- Test:
  - `src/__tests__/unit/instructions.test.ts`
  - `src/__tests__/unit/resources/nativeResources.test.ts`
  - `server-runtime/src/__tests__/nativeResourcesHttp.test.ts`

**Interfaces:**
- Consumes: Task 1's types and port.
- Produces, exported from lib:
  - `function instructionsFor(setKind: 'core' | 'compact', providers: readonly ResourceProvider[]): string` builds
    a fixed opening line followed by each provider's `instructionLines(setKind)`.
    - It needs only constructor inputs. `BaseMcpServer` computes it in the `super(...)` argument from its options'
      tool set kind and `resourceProviders`.
    - An embedder passes the same text to its own `McpServer`.
  - `function registerNativeResources(server: McpServer, port: () => ResourceTools, view: ProviderView, transport: 'stdio' | 'http' | 'sse'): void`
    - It registers the low-level `resources/list` handler only when `ListResources` is in `view.modelTools`, and the
      `resources/read` handler only when `ReadResource` is. It does not use `registerResource`, which installs both.
      An unregistered method answers `-32601`.
    - It answers `resources/list` with `port().list()`: `{ uri, name: uri, description, mimeType }`.
    - It answers `resources/read` with `port().read(uri)`.
    - On `'http'` and `'sse'` the port it is handed is built in `'providers-only'` mode.
    - No subscription, no paging.
  - `BaseMcpServer` calls both.
  - **`HandlerExporter`** gains `registerNativeResources(server: McpServer, transport: 'stdio' | 'http' | 'sse'): void`.
    It uses its own view and its own session-bound port, keyed internally as its tools are, so the embedder never
    handles a key. It also gains `instructions(): string`, which returns `instructionsFor` for its set and
    providers.
  - `EmbeddableMcpServer` gets no new option, because it is to be removed.
  - **Access parity:** native `resources/list` is served only when `ListResources` is in the model's view, and
    `resources/read` only when `ReadResource` is. Otherwise the method answers "method not found".

- [ ] **Step 1: Write the failing tests.**
  - **`instructions.test.ts`:**
    - a server with a fake provider whose lines name `mcp-abap://guide/index` answers initialize with `instructions`
      holding that line and `ListResources`;
    - with no provider, the opening line alone;
    - on compact, the opening line names `HandlerScriptRun`; on core, `RunScript`.
  - **`nativeResources.test.ts`** (SDK client, in-memory pair, stdio mode):
    - with `ListResources` denied, `resources/list` is not served; with `ReadResource` denied, `resources/read` is
      not served;
    - on the `HandlerExporter` path, a resource written through `WriteResource` is read back through native
      `resources/read` on the same server;
    - `resources/list` equals `ListResources` without a key, written resources included;
    - `resources/read` of a provider URI returns its text and mime type;
    - `resources/read` of a library-like provider script URI that `list` does not show still returns it.
  - **`nativeResourcesHttp.test.ts`** (real Streamable HTTP launcher in-process; Review Focus 5):
    - open a session with `SessionOpen` and write a session resource and a global resource;
    - `ListResources` with the handle shows both, proving they exist;
    - with a valid `x-mcp-state-handle`, `resources/list` holds the provider entries and neither written resource;
    - `resources/read` of either written URI is not found.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the new tests and `src/__tests__/unit/resources/`, then `npm run test:check` and
  `npm run lint:check`.** All pass.
- [ ] **Step 5: Docs.**
  - The embedder's guide: `instructionsFor` and `registerNativeResources`.
  - `GUIDES_AND_LIBRARY.md` (new): "how the model finds things", native resources and why HTTP lists providers only.
  - A CHANGELOG entry.
- [ ] **Step 6: Commit.**

### Task 3: the `@mcp-abap-adt/guides` package

**Files:**
- Create `guides/` in `script-runs/`'s layout. Under `src/`:
  - `index.ts`, `provider.ts`, `coreClasses.ts`, `compactOperations.ts`, `render.ts`, `hint.ts`;
  - `texts/` (one `.ts` module per text, exporting a string, so nothing has to be copied into the build).
- **Register the package** in:
  - `tools/release-dirs.json`;
  - `TEST_ROOTS` in `tools/node-test-list.mjs`;
  - the root `package.json` lists (`lint`, `lint:check`, `build` in dependency order after lib, `prebuild`);
  - `tsconfig.paths.json`.
- Test: `guides/src/__tests__/guides.test.ts`, `guides/src/__tests__/coverage.test.ts`.

**Interfaces:**
- Consumes: `ResourceProvider`, `ProviderView`, `instructionLines`; the search texts come from `ViewTool.search`.
- Produces `function guidesProvider(): ResourceProvider` (prefix `mcp-abap://guide/`), serving:
  - `index`, `scripts`, `tool-search`;
  - on core and tiny, one guide per class: `class-interface`, `program-include`, `function`, `cds`, `ddic`, `rap`,
    `package`, `transport`, `search`, `debugger`, `runtime-trace`, `scripts-resources`;
  - on compact, one guide per operation: `read`, `change`, `create-delete`, `check-test`, `search`, `transport`,
    `debugger`, `runtime-trace`, `scripts-resources`.
- **Tables:**
  - `CORE_CLASSES: Readonly<Record<string, readonly string[]>>` (a tool may be in several classes);
  - `COMPACT_OPERATIONS: Readonly<Record<string, readonly { tool: string; values?: readonly string[] }[]>>`. An
    entry may restrict a tool to some dispatch values: the `search` operation lists `HandlerSystem` with only
    `search_object`, `search_source` and `where_used`. The guide shows only those values the registered schema still
    offers, and an entry with none left counts as absent;
  - `COMPACT_PARTICULARS: Readonly<Record<string, readonly { objectClass: string; note: string }[]>>`, per
    operation.
- **Which tools a guide lists:**
  - on core, a tool in `modelTools` or `scriptTools`;
  - on tiny (`ceiling`), the script tools;
  - on compact, a tool with the values of its dispatch fields (`object_type`, `action`, `operation`, `target_type`,
    whichever its registered schema has), taken from the **registered** schema only (so a value the set does not
    serve, such as one absent on cloud, is never offered). The registered schema and description already lack a
    denied value (owner, 2026-12-13), so the guide adds no access check of its own: the model's values come from the
    tool in `modelTools`, a script's from the tool in `scriptTools`. A denied pair that a schema still offers is
    refused at the call, as for any caller.
  - A guide with nothing left is neither listed nor read.
- **A guide's text** is its handwritten text, then the generated list. Each tool entry has:
  - the tool's name;
  - the first sentence of its description;
  - for a tool only `scriptTools` holds, `mcp.call('<name>', { <required args> })`;
  - on compact, its allowed values and one example of its arguments, with the operation's particulars table after
    the list.
- **The `scripts` guide** is the owner-approved hint. Its text is in `hint.ts` as given below (the controller pastes
  it into the brief), rendered per view:
  - it names `WriteScript` only when `WriteScript` is in `modelTools`;
  - it names the run tools by their names in that view (`RunScript` / `RunScripts`, or `HandlerScriptRun` /
    `HandlerScriptRuns`), and omits a run tool absent from the view;
  - its `{ session: n }` line names `n` from 0 to `view.sessionKeys − 1`, and is omitted when `sessionKeys` is
    `undefined`;
  - on compact, its example is `mcp.call('HandlerGet', { object_type, … })` with the first type the script view's
    `HandlerGet` schema offers. It is omitted when `HandlerGet` is not in `scriptTools`;
  - it adds one line on `RunScript` sub-runs from a script and one on the debugger in a script, each only when
    `scriptTools` has the tool.
- **`tool-search`** lists, for each allowed tool, its name, keywords and semantic text.
- **`instructionLines(setKind)`** gives two lines: the guides exist at `mcp-abap://guide/index`, and the
  `scripts` guide names the way to work.

- [ ] **Step 1: Write the failing tests in `guides.test.ts`.** Each case uses a real registry and access config
  through `providerViewOf`.
  - **Core:**
    - `deny: CreateClass` → `class-interface` lacks `CreateClass`;
    - a deny of every tool of `rap` → `rap` is absent from `list` and `read` (Review Focus 4);
    - `index` lists exactly the served guides.
  - **Compact:**
    - a deny that removes `HandlerGet` for `object_type` `CLASS` → `read` lists `HandlerGet` without `CLASS` and
      with `PROGRAM`;
    - a deny of every tool of the `debugger` operation → the `debugger` guide is absent;
    - a deny of `search_object`, `search_source` and `where_used` → the `search` guide is absent, although
      `HandlerSystem` still serves other actions;
    - `change` carries its particulars table;
    - a value only the script view's schema offers is listed under scripts and not under the model.
  - **Tiny:** `class-interface` lists `mcp.call('GetClass', …)`.
  - **`scripts` guide:**
    - without `WriteScript` it has no `WriteScript`;
    - on compact it has `HandlerScriptRun`, `HandlerScriptRuns` and the `HandlerGet` example;
    - with `RunScripts` denied it has no `RunScripts`.
  - **`tool-search`:** `deny: CreateClass` lacks `CreateClass`; a listed tool carries both its keywords and its
    semantic text.
- [ ] **Step 2: Write the failing `coverage.test.ts`.** The matrix is every tool set lib exports: core, core-ro,
  compact, compact-ro, tiny, tiny-ro, and their HTTP variants, whose session tools differ.
  - every tool named in a table exists in at least one set of its kind;
  - every tool of every set is named in some class or operation, the resource, run and session tools included.
- [ ] **Step 3: Run both and see them fail.**
- [ ] **Step 4: Implement.** Write the handwritten texts: order of steps, what to read in parts, pitfalls, on-premise
  or cloud only where it applies. A few lines each.
- [ ] **Step 5: Run the package tests, the root `npm run test:check` and `npm run lint:check`.** All pass.
- [ ] **Step 6: Docs:**
  - `guides/README.md`;
  - the guides part of `GUIDES_AND_LIBRARY.md`;
  - `ACCESS_RESTRICTIONS.md`: the guides follow the access decision;
  - a CHANGELOG entry.
- [ ] **Step 7: Commit.**
- [ ] **Step 8 (controller): show the owner the handwritten texts and the rendered `scripts` guide** for one core and
  one compact view. Apply the corrections before Task 6.

### Task 4: the `@mcp-abap-adt/script-library` package — engine

**Files:**
- Create `script-library/` in the same layout. Under `src/`:
  - `index.ts`, `provider.ts`, `header.ts`, `catalog.ts`;
  - `shipped.ts`: the shipped scripts and use texts as string constants, **tracked in git**. It is generated from
    `scripts/` by `npm run library:generate` (a plain-Node script, `script-library/tools/generate.mjs`, with no
    regex) and committed with the sources it mirrors. Nothing generates it during a build, so the root `tsc`, lint
    and `test:build` read the committed file.
- Keep the sources in `scripts/<group>/<set>/<name>.js` and `scripts/<group>/USE.md`.
- Register the package in the same places as Task 3.
- Test: `script-library/src/__tests__/header.test.ts`, `provider.test.ts`, `shipped.test.ts`.

**Interfaces:**
- Consumes: `ResourceProvider`, `ProviderView`.
- Produces:
  - `function scriptLibraryProvider(options?: { readonly scripts?: readonly LibraryScript[]; readonly useTexts?: Readonly<Record<string, UseText>> }): ResourceProvider`
    with prefix `mcp-abap://library/`. The defaults are the shipped scripts and texts.
  - `interface LibraryScript { readonly group: string; readonly set: 'core' | 'compact'; readonly name: string; readonly header: ScriptHeader; readonly code: string }`
  - `function parseHeader(code: string): ScriptHeader | { readonly missing: readonly string[] }`. It reads the `@`
    lines of the leading `/** … */` block with plain code.
  - `interface ScriptHeader { readonly summary: string; readonly args: readonly { name: string; type: string; description: string }[]; readonly returns: string; readonly calls: readonly string[]; readonly set: 'core' | 'compact'; readonly group: string }`
  - `interface UseText { readonly intro: string; readonly sections: readonly { readonly scripts: readonly string[]; readonly text: string }[] }`.
    `USE.md` holds an intro, which names no script; single-script sections headed `## <name>`; and composition
    sections headed `## composition: <name>, <name>…`, rendered after the single ones. A section is rendered only
    when every script it names is visible.
- **Behaviour:**
  - only scripts of `view.setKind` are served;
  - `@calls` names a tool only. A script is visible when every `@calls` tool is in `view.scriptTools`; a hidden
    script's `read` is `undefined`. A call of a value the access decision denies (a type, an action) is refused at
    the call, and the script ends with that error: the owner's rule (2026-12-13), with no value-level check in the
    catalog;
  - a catalog with no visible script is not listed or read;
  - `list` holds catalogs only.
- **A catalog** holds:
  - the intro;
  - for each visible script: its use section, URI, summary, args, returns, calls, and one example —
    `RunScript({ script_uri, args })`, or `HandlerScriptRun` on compact;
  - the example passes `parallel: <view.sessionKeys>` when that is defined;
  - the model example is shown only when `uriRunnable(view, 'model')`, and the `mcp.call` example only when
    `uriRunnable(view, 'script')`. With neither, the script is not visible;
  - the examples show the least depth (owner, 2026-12-13: the shallower the better). The model's direct run comes
    first. The `mcp.call` example is one level deep, a script running the library script itself, and is shown only
    when the model cannot run it directly. No example nests deeper.
- **`instructionLines`:** "`ListResources` with query `library` lists the script library groups this server
  offers." This holds even when none is visible.

- [ ] **Step 1: Write the failing tests.**
  - **`header.test.ts`:**
    - a full header parses;
    - each missing tag is named;
    - an `@arg` keeps a multi-word description;
    - a file without a leading block has everything missing.
  - **`provider.test.ts`.** Fixtures: `ga/core/a.js` calls `GetClass`; `ga/core/b.js` calls `GetProgram`; `ga/compact/a.js`.
    - a core view serves the core ones only;
    - under a view that denies `GetClass` to scripts:
      - the catalog lists `b` and not `a`, and holds no text of `a`'s use section;
      - `ReadResource` of `a` answers `resource_not_available`;
      - `RunScript` of `a` from the model answers `resource_not_available`;
      - a nested `RunScript` of `a` answers `resource_not_available` (Review Focus 3);
    - `ListResources` lists `mcp-abap://library/ga` and no script URI;
    - with both fixtures hidden, `ga` is absent;
    - a section `## composition: a, b` is not rendered when `a` is hidden, and `## b` still is;
    - with `sessionKeys: 4`, the example carries `parallel: 4`;
    - with `ReadResource` absent from both views, the model example is gone, and the script is hidden when the nested
      example is gone too;
    - with nesting depth 0, the nested example is gone;
    - with both examples possible, only the model's direct run is shown;
    - with `RunScript` denied to the model, the model example is gone.
  - **`shipped.test.ts`:** reads the sources from `<repository root>/script-library/scripts/` (an explicit path
    from the repository root, not the test build) and fails, naming `npm run library:generate`, when `shipped.ts`
    differs.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the package tests, the root `test:check` and `lint:check`.** All pass.
- [ ] **Step 5: Docs.** `script-library/README.md`: the header, `USE.md` sections, adding a script by PR, and the
  core and compact versions. Add a CHANGELOG entry.
- [ ] **Step 6: Commit.**

### Task 5: the three analytics scripts

**Files:**
- Create: `script-library/scripts/analytics/{core,compact}/{corpus,dependency-graph,call-graph}.js`, `script-library/scripts/analytics/USE.md`
- Test:
  - `script-library/src/__tests__/analytics.test.ts`
  - `script-library/src/__tests__/headersComplete.test.ts`
  - a fixture corpus under `script-library/src/__tests__/fixtures/`

**Interfaces:**
- Consumes: Task 4's header format and provider.
- Produces three scripts in each set. Exact args are this task's to choose, but each takes `parallel` (number,
  default 1): the number of session keys it uses, keys `0..parallel−1`.
  - **corpus:**
    - two scope modes: `package` (a package name) or `objects` (a list of `{ type, name }`);
    - writes one resource per unit and level, with description `<TYPE> <OBJECT> / <level> <PART>: <what>`;
    - writes the full code of each unit read: method, event block, FORM, FM;
    - writes an index resource listing every resource written, with its URI and description;
    - writes a dynamic-call candidates resource: unit, line and statement kind for `CALL FUNCTION <var>`,
      `CALL METHOD (…)`, `PERFORM (…) IN PROGRAM`, `SUBMIT (…)` and `CREATE OBJECT … TYPE (…)`. This regex is the
      only allowed one;
    - returns the index URI and counts.
  - **dependency graph** and **call graph:** each takes the corpus index URI, writes `<corpus> / dependency graph`
    or `<corpus> / call graph` (nodes and edges as JSON), and returns its URI. Dynamic candidates are not edges.
- **Each script:**
  - is self-contained, with the resource helper inlined;
  - throws on an `isError` answer.
- **The compact versions** call `HandlerGet`, `HandlerGetPartial`, `HandlerSystem` (actions `search_object`,
  `search_source`, `where_used`; `@calls` names `HandlerSystem`) and the
  resource tools. If a core call has no compact equivalent, stop and report it (spec §4).
- **The starting point** is the earlier experimental scripts the controller hands over in the brief, from outside the
  repository. Analyse and improve them; do not copy them.

- [ ] **Step 1: Write the failing tests.**
  - **`headersComplete.test.ts`:** every shipped script has a complete header, and each exists in both sets.
  - **`analytics.test.ts`,** for each script and set. A fake `mcp.call` serves the fixture corpus: `ZCL_FIX_A`
    calling `ZCL_FIX_B=>RUN`, program `ZFIX_P` with a FORM `F1` called by `PERFORM f1`, and a line
    `CALL FUNCTION lv_name`.
    - in both scope modes, the tools called equal the header's `@calls`;
    - the corpus writes `CLAS ZCL_FIX_A / method RUN: …`;
    - each unit's full-code resource equals the fixture's text;
    - the index names every resource written;
    - the candidates resource names `ZFIX_P` and the `CALL FUNCTION lv_name` line;
    - the dependency graph has exactly the edge `ZCL_FIX_A → ZCL_FIX_B` and no edge to `lv_name`;
    - the call graph has `ZFIX_P → F1` and `ZCL_FIX_A.RUN → ZCL_FIX_B.RUN`;
    - each answer holds URIs, not source text;
    - the shipped catalog under a view hiding `call-graph` names `call-graph` nowhere;
    - with `parallel: 1` every call uses one key, and with `parallel: 3` at least two calls overlap on distinct
      keys (the fake records when each call starts and finishes).
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Write the six scripts and `USE.md`** (owner, 2026-12-13).
  - **A single script's section** (`## corpus`, `## dependency-graph`, `## call-graph`) says:
    - what the script answers and when to use it;
    - its args, with an example;
    - what it returns to the consumer;
    - what it writes to resources, with their descriptions.

    It says nothing about other scripts.
  - **The composition is described separately**, in its own sections after the single ones:
    `## composition: corpus, dependency-graph` and `## composition: corpus, call-graph`. Each gives the order, what
    passes between the scripts (the corpus index URI) and what the chain leaves in resources.
- [ ] **Step 4: Run the package tests, the root `test:check` and `lint:check`.** All pass.
- [ ] **Step 5: Docs.** `GUIDES_AND_LIBRARY.md`: the library part, with `USE.md`'s text included. Add a CHANGELOG
  entry.
- [ ] **Step 6: Commit.**

### Task 6: wiring — our binaries, the switch, tiny prompts, packaging

**Files:**
- Modify:
  - `src/lib/config/authParameters.ts`, `IServerConfig.ts`, and the YAML and env readers (the switch, following
    `--script-nesting-depth`);
  - `server-runtime/src/`: register `guidesProvider()` and, unless switched off, `scriptLibraryProvider()`; pass
    the transport for native resources;
  - `server-runtime/package.json` and its build aliases (depends on both new packages, `^26.5.14`);
  - `scripts/ci/script-runs-install.mjs` (`PACKED` gains `guides` and `script-library`);
  - `src/lib/prompts/`: a tiny prompt source registered on the tiny kinds only;
  - the existing prompt fixture and tests that require an empty tiny listing.
- Test:
  - `src/__tests__/unit/config/scriptLibrarySwitch.test.ts`
  - `server-runtime/src/__tests__/providersWired.test.ts`
  - `src/__tests__/unit/prompts/tinyPrompts.test.ts`
  - the updated `src/__tests__/unit/prompts/promptListing.test.ts`

**Interfaces:**
- Consumes: `guidesProvider`, `scriptLibraryProvider`, `instructionsFor`, `registerNativeResources`.
- Produces:
  - `scriptLibrary: boolean` in the server config (default `true`);
  - the tiny prompts `analyse-object`, `where-used-impact` and `change-object`. Each tells the model to read
    `mcp-abap://guide/scripts` and the library catalog, to run a fitting library script by URI or write one, and to
    pass data through resources. None asks for a direct tool call.
  - On tiny-ro, `change-object` is not listed.
  - With the library switched off, the prompts say to write a script.

- [ ] **Step 1: Write the failing tests.**
  - **`scriptLibrarySwitch.test.ts`:**
    - the default is on;
    - `--script-library=off`, `MCP_SCRIPT_LIBRARY=false` and YAML `script-library.enabled: false` each turn it off;
    - a malformed value refuses the start in fixed words.
  - **`providersWired.test.ts`,** for core, compact, tiny and tiny-http, through the real launchers:
    - `ListResources` lists `mcp-abap://guide/index` and `mcp-abap://library/analytics`;
    - initialize carries `instructions`;
    - with the switch on, `mcp-abap://library/analytics/corpus.js` is read by `ReadResource`, run directly by the
      set's run tool, and run nested from a parent script, each on a fixture-free path (a script error about missing
      args is a run, not a refusal). On tiny-http this happens in a long session opened with `SessionOpen`, its
      handle passed when starting the parent;
    - with the switch off there is no library entry, and the same URI answers `resource_not_available` to
      `ReadResource`, to the set's run tool (`RunScript`, or `HandlerScriptRun` on compact) and to a nested run from
      a script.
  - **`tinyPrompts.test.ts`:**
    - tiny lists the three prompts and tiny-ro two;
    - `prompts/get` of each returns text naming `mcp-abap://guide/scripts`, with no direct-call instruction;
    - `change-object` on tiny names activation through a script;
    - with the switch off, the text says to write a script.
  - **`promptListing.test.ts`:** the other binaries' listings are unchanged.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the targeted suites and every CI static-checks step** (the `run:` lines of `static-checks` in
  `.github/workflows/ci.yml`), then the packed-install probe (`scripts/ci/script-runs-install.mjs`). Extend the probe
  to start a launcher from the packed install and read `mcp-abap://guide/index` and
  `mcp-abap://library/analytics`. All pass.
- [ ] **Step 5: Docs:**
  - the config references for the switch;
  - the generated prompt reference;
  - the root `README.md`;
  - the tiny packages' READMEs;
  - `GUIDES_AND_LIBRARY.md`: the switch;
  - a CHANGELOG entry.
- [ ] **Step 6: Commit.**

### Task 7: live verification and the full run

**Files:**
- Create: `src/__tests__/integration/coverage/scriptLibrary.live.test.ts`.

**Interfaces:**
- Consumes everything above.

- [ ] **Step 1: Write the live suite.** Use a real server as an MCP client, on premise, as the test user.
  - **The fixture:** a caller and a callee with an explicit call between them, named by a new test-config entry
    `script_library.caller` / `script_library.callee`, each `{ type, name }`. The template documents it.
  - Find such a pair among the shared objects the test config already names. If none has an explicit call, stop
    and report: the controller asks the owner. Do not create SAP objects.
  - The scope is that pair, in `objects` mode.
  - **On a core server:**
    - run `mcp-abap://library/analytics/corpus.js` by URI;
    - then run the two graphs from its index URI;
    - assert that the index names a resource described for each fixture object;
    - assert that the dependency graph holds the edge caller → callee;
    - assert that the call graph holds the caller's call of the callee.
  - **On a compact server:** the same assertions.
  - **On each server:** `ReadResource` of `mcp-abap://guide/index` and of one guide answers.
- [ ] **Step 2: Run it** with the live command. It passes on both sets.
- [ ] **Step 3: Run the full `npm test` once and every CI static-checks step.** All pass.
- [ ] **Step 4: Commit.**
- [ ] **Step 5 (controller): hand the owner the build for his own LLM check, outside the repository.** Merge only
  on his word.

### Task 8: remove `EmbeddableMcpServer` (owner, 2026-12-13)

No production server uses it: `StdioServer`, `StreamableHttpServer` and `SseServer` extend `BaseMcpServer`. Only tests
use it, as a harness that builds a server with an injected connection, plus docs and the public re-export.

**Files:**
- Create: `src/__tests__/helpers/TestMcpServer.ts`, the class moved as `TestMcpServer extends BaseMcpServer`, with
  the same options (renamed `TestMcpServerOptions`), for tests only.
- Delete:
  - `src/embeddable/EmbeddableMcpServer.ts`;
  - its re-export in `src/embeddable/index.ts`;
  - `src/__typechecks__/embeddable*.ts`;
  - the type-check cases that exist only for it.
- Modify:
  - every test that imports it (about 88 files): the import only, with no change to test logic;
  - code comments naming it;
  - the current docs: `docs/architecture/*`, `docs/user-guide/*`, the READMEs.
  - Do not touch `docs/MIGRATION-*.md` or earlier CHANGELOG entries: history is not rewritten.

**Interfaces:**
- Produces: no public `EmbeddableMcpServer` / `EmbeddableMcpServerOptions` / `EmbedderScriptRuns` export. Embedders
  use `HandlerExporter`.

- [ ] **Step 1: Move the class to the test helper and switch every test import.** Run the full `npm test` once. It
  passes with the same count as before, minus the deleted Embeddable-only type checks.
- [ ] **Step 2: Delete the class and its re-export.** `npm run test:check`, `npm run lint:check` and
  `npm run check:sources` pass. A search for `EmbeddableMcpServer` in `src` (comments included) and in the current
  docs finds nothing, apart from the CHANGELOG and the `MIGRATION-*` files.
- [ ] **Step 3: CHANGELOG.** Under Removed, dated: `EmbeddableMcpServer` is removed (no server of ours used it);
  embedders use `HandlerExporter`, with a pointer to `docs/architecture/HANDLER_EXPORTER.md`. Mark it as breaking
  for an embedder that imported it.
- [ ] **Step 4: Commit,** in small commits: the move, the deletion, the docs.

### Task 9: the guidance restructure (owner, 2026-12-13) — before the arc-1 comparison

Spec §7. It runs after Task 6, before the comparison, Task 7 and Task 8.

**Files:**
- Modify: the `guides/` package.
  - Tool hints move to `guide/tools/<group>`, one set of object-class groups for every server kind. The compact
    groups list `Handler*` tools with their `object_type` values for the group. The operation guides are removed.
  - New: `guide/usecase/<group>/<name>` (the nine use cases of spec §7) and `guide/workaround/<name>` (only those the
    handler code shows no tool for).
  - The index groups the layers.
- Modify: `src/lib/prompts/` and the launchers: the tiny prompts are removed (tiny lists no prompts again). Revert
  their tests and fixture, and the docs that now name them.
- Modify: `script-library/scripts/`. Create the groups `development` and `support` (empty, each with a `USE.md`
  intro). A use case names library scripts through the catalog.
- Test: the guides tests, rewritten for the new URIs.
  - Every group of every server kind resolves.
  - Every tool is in some group.
  - A use case links only to served hints, workarounds and scripts.
  - The index lists exactly the served groups.

- [ ] **Step 1:** check each workaround candidate against the handler code: run FM / report / class sequences, a
  helper class, text elements, customizing (SPRO), logs. Write in the report which already have a tool and which
  need a workaround guide.
- [ ] **Step 2:** failing tests for the new layout. Run them and see them red.
- [ ] **Step 3:** implement the layout. Draft the texts: the nine use cases and the workaround guides. Keep them
  short, with no repeats across layers.
- [ ] **Step 4:** remove the tiny prompts, their tests and their docs.
- [ ] **Step 5:** tests, `test:check`, `lint:check`, `check:sources`, `library:generate`, and the packed-install
  probe, which now reads `guide/index`. All pass.
- [ ] **Step 6 (controller):** the owner reads the texts. Then the workarounds and the support and development use
  cases are verified live on the on-premise test system, as the test user, in Task 7.
- [ ] **Step 7:** docs and CHANGELOG. Commit.
