# Guides and the Script Library Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship two packages:
- `@mcp-abap-adt/guides`: dynamic guides and the script hint;
- `@mcp-abap-adt/script-library`: runnable scripts by URI.

Both are served through a read-only resource-provider contract in lib, found through `instructions`, `ListResources`
with `query`, and native MCP resources.

**Architecture:**
- lib gets `ResourceProvider` and a typed `ProviderView`.
- The one resource port (`resourceTools`, `src/lib/resources/port.ts`) consults the providers after the store, for
  the model's tools, for scripts and for `script_uri` reads alike.
- The guides and the library are providers living in their own packages.
- Our binaries register both by default; an embedder registers them through lib options or exported helpers.

**Tech Stack:** TypeScript, `@modelcontextprotocol/sdk` 1.32.x (`ServerOptions.instructions`, `registerResource`),
node:test, QuickJS scripts (the `script-runs` runner).

**Spec:** `docs/superpowers/specs/2026-12-13-guides-library-design.md`. It is the authority; read it whole before your task.

## Global Constraints

- **No regular expressions in production code.** The one exception is the dynamic-call candidate detection inside the
  analytics library scripts (owner, 2026-12-12).
- **Types:** no `any`, and no `as` casts that dodge types (`as const` is fine). Static types come before runtime
  checks; a runtime check is only for data from outside the type system.
- **No timers, no TTLs, no limits of our own.**
- **Dependencies:** registry-only. The new packages declare `@mcp-abap-adt/lib` `^26.5.14` as both a peer and a dev
  dependency, at version `26.5.14` (lockstep). Their layout copies `script-runs/`.
- **No names of a real system, no other MCP server, no local bench or path** in committed files: code, tests, docs,
  scripts.
- **Constructed hostile objects and callers that break the types are out of scope.**
- **Provider URIs:**
  - `mcp-abap://guide/…` for the guides;
  - `mcp-abap://library/<group>` for a catalog;
  - `mcp-abap://library/<group>/<name>.js` for a script.
- **Kinds:** `transfer`, `script`, `checkpoint`, and the new read-only `catalog`.
- **Library switch:** `--script-library` / `MCP_SCRIPT_LIBRARY` / YAML `script-library.enabled` / lib option
  `scriptLibrary`. Default on; `off` or `false` hides it.
- **Library header tags:** `@summary`, `@arg <name> <type> <description>`, `@returns`, `@calls <tool>`,
  `@set core|compact`, `@group`.
- **Targeted tests:** `bash -c 'npm run test:build && node tools/run-tests.mjs --concurrency 1 <repo-relative .test.ts paths>'`.
  Run them with low concurrency; the machine is low on memory.
- **Live tests:** `MCP_TEST_CONFIG=/home/okyslytsia/prj/mcp-abap-adt/tests/test-config.yaml npm run test:coverage-family -- <file>`.
  - Use the test user only.
  - Ping `http://127.0.0.1:8000/sap/public/ping` first.
  - Run one on-premise run at a time.
  - Never print credentials.
  - Go through the MCP endpoint handlers, never hand-built sessions.
- **Commits:** small and focused, with the trailers `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and
  `Claude-Session: https://claude.ai/code/session_01FAcaVUMbx1tbsPf7eicYCG`. Never `--no-verify`, never commit
  `.superpowers/`.
- **Docs** go with the task that changes the behaviour: CHANGELOG `[Unreleased]` entries are dated, and nothing about
  the past is rewritten.

## Review Focus

1. **An empty or whitespace-only `query`** lists everything, like no `query`. It is not a refusal and does not
   produce an empty list. Task 1 adds the test.
2. **A provider URI under `WriteResource`, `WriteScript` or `DiscardResource`** is refused `resource_not_available`.
   This holds also from a script. Task 1 adds the test.
3. **A hidden library script run by its URI**, whether filtered by a denied call or with the library switched off,
   answers `resource_not_available`. This holds for the model's `RunScript` and for a nested `RunScript` in a
   script. Task 4 adds the test.
4. **A compact guide on a server whose deny list removes some `object_type` values** of `HandlerGet` lists only the
   values still allowed. With all of them denied, the tool is absent, and the guide too when nothing is left.
   Task 3 adds the test.
5. **Native `resources/list` over Streamable HTTP** shows no written resource of any session, only provider entries.
   Task 2 adds the test.

---

### Task 1: lib — resource providers in the port, `catalog`, `query`

**Files:**
- Create: `src/lib/resources/providers.ts`
- Modify:
  - `src/lib/resources/index.ts` (`RESOURCE_KINDS` gains `catalog`)
  - `src/lib/resources/port.ts`
  - `src/lib/resources/group.ts` (`ListResources` `query`; write answers carry `description`)
  - the compact resource tool forms, if separate
  - `src/embeddable/BaseMcpServer.ts` and `src/lib/handlers/HandlerExporter.ts` (option `resourceProviders`, passed
    to every `resourceTools(...)` call)
- Test:
  - `src/__tests__/unit/resources/resourceProviders.test.ts`
  - `src/__tests__/unit/resources/listQuery.test.ts`

**Interfaces:**
- Produces, in `src/lib/resources/providers.ts`, exported from lib's root and its resources entry:
  - `interface ProviderView { readonly setKind: 'core' | 'compact'; readonly modelMay: (tool: string, value?: string) => boolean; readonly scriptMay: (tool: string, value?: string) => boolean; readonly sessionKeys: number; readonly hasWriteScript: boolean; readonly tools: ReadonlyMap<string, { readonly description: string; readonly inputSchema: unknown }> }`
    - `tools` is the set the server registered, with each tool's JSON schema. The guides read argument summaries
      from it.
    - `tiny` is `setKind: 'core'`, with `modelMay` answering the ceiling.
  - `interface ProviderEntry { readonly uri: string; readonly kind: ResourceKind; readonly description: string; readonly bytes: number }`
  - `interface ResourceProvider { readonly prefix: string; list(view: ProviderView): readonly ProviderEntry[]; read(uri: string, view: ProviderView): { readonly entry: ProviderEntry; readonly mime_type: string; readonly text: string } | undefined }`
  - `function matchesQuery(entry: { uri: string; description?: string | undefined }, query: string | undefined): boolean`
    - Words are split on whitespace by plain code.
    - Each word must occur, case-insensitively, in the URI or the description.
    - An empty, whitespace-only or absent query matches everything.
- `ResourceToolsOptions` gains `providers?: readonly ResourceProvider[]` and `view?: ProviderView`. `ResourceTools`
  becomes:
  - `list(query?: string)`: the store's entries, then the providers' entries, filtered by `matchesQuery`.
  - `read`: a URI under a provider prefix goes to that provider, and `undefined` is `resource_not_available`.
  - `write` and `discard` of a provider URI: `resource_not_available`.
- `BaseMcpServer` / `HandlerExporter` option: `resourceProviders?: readonly ResourceProvider[] | undefined`. The server
  builds its `ProviderView` once, from its access decision (`toolAccess`), its registered tools, its set kind and the
  session-key bound.

- [ ] **Step 1: Write the failing tests.**
  - `resourceProviders.test.ts`, with a fake provider on prefix `mcp-abap://guide/`:
    - `ListResources` shows its entry after the store's;
    - `ReadResource` returns its text with kind `catalog`;
    - `WriteResource` with `uri`-shaped text is unaffected;
    - `DiscardResource` of the provider URI answers `resource_not_available`;
    - a provider `script` entry runs through `RunScript` with `script_uri` and returns its value;
    - the same from inside a script through `mcp.call('RunScript', { script_uri })`, when the script view has
      `ReadResource`;
    - the provider's `read` receives the server's `ProviderView`, whose `modelMay('RunScript')` is `true`.
  - `listQuery.test.ts`:
    - `query: 'class zcl'` matches an entry whose description is `CLAS ZCL_A / method RUN: …`;
    - `'ZCL missing'` matches nothing;
    - `'  '` and `''` list everything;
    - the URI alone matches (`'guide/debugger'`).
  - `resourceDescriptions.test.ts` (existing): add the assertion that `WriteResource`'s answer carries the
    `description` written.
- [ ] **Step 2: Run them and see them fail** (missing exports and the missing `query` argument).
- [ ] **Step 3: Implement** `providers.ts`, the port changes, the `catalog` kind, `query` on `ListResources` (the
  core and compact forms; schema text: "Words to look for in each resource's URI and description; every word must
  occur, case does not matter."), the description in write answers, and the `resourceProviders` option on both
  server paths.
- [ ] **Step 4: Run the new and existing resource and script-run suites:**
  - `src/__tests__/unit/resources/`;
  - `src/__tests__/unit/scriptRuns/`;
  - `npm run test:check`;
  - `npm run lint:check`.

  All pass.
- [ ] **Step 5: Docs.**
  - `docs/user-guide/SCRIPT_RUNS.md`: resources from providers; `query`.
  - The embedder's guide (`src/embeddable/docs/ARCHITECTURE.md`): `resourceProviders` and `ProviderView`.
  - CHANGELOG Added.
- [ ] **Step 6: Commit.**

### Task 2: lib — `instructions` and native MCP resources

**Files:**
- Create: `src/lib/resources/native.ts`
- Create: `src/lib/instructions.ts`
- Modify: `src/embeddable/BaseMcpServer.ts`. Pass `instructions` to `super(...)`, computed before it from the
  options; register native resources.
- Test:
  - `src/__tests__/unit/resources/nativeResources.test.ts`
  - `src/__tests__/unit/instructions.test.ts`

**Interfaces:**
- Consumes: Task 1's `ResourceProvider`, `ProviderView`, `resourceTools`.
- Produces:
  - `function instructionsFor(view: ProviderView, extra: readonly string[]): string` in `src/lib/instructions.ts`,
    exported from lib. `extra` carries the providers' lines.
  - `interface ResourceProvider` gains `instructionLines?(view: ProviderView): readonly string[]`. The guides
    package gives the short hint and the `mcp-abap://guide/index` pointer; the library its catalog pointer.
  - `function registerNativeResources(server: McpServer, port: () => ResourceTools, transport: 'stdio' | 'http'): void`, `port` giving the instance's resource port (Task 1) for the call,
    in `native.ts`, exported from lib. Over `'http'` it serves provider entries only.

- [ ] **Step 1: Write the failing tests.**
  - `instructions.test.ts`:
    - the initialize result's `instructions` is a non-empty string;
    - it holds `ListResources` and `mcp-abap://guide/index` when a guides-like fake provider is registered;
    - with no provider, it names no guide;
    - on a compact server it names `HandlerScriptRun`, and on a core server `RunScript`.
  - `nativeResources.test.ts`, through an SDK client over an in-memory pair:
    - `resources/list` on stdio equals `ListResources` without a key, written resources included;
    - `resources/read` of a provider URI returns its text and mime type;
    - over the HTTP launcher path, `resources/list` holds the provider entries and none of a session's written
      resources (Review Focus 5);
    - `resources/read` of a written resource's URI over HTTP is "not found".
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement** `instructionsFor`, the native registration and the `BaseMcpServer` wiring.
  - The embedder's own `McpServer` gets both helpers.
  - The lines say the guides and the library exist and how to find them. There is no tool list.
- [ ] **Step 4: Run the new tests, `src/__tests__/unit/resources/`, `npm run test:check` and `npm run lint:check`.**
  All pass.
- [ ] **Step 5: Docs.** In the embedder's guide, `instructionsFor` and `registerNativeResources` for an embedder's
  own server. Add a CHANGELOG entry.
- [ ] **Step 6: Commit.**

### Task 3: the `@mcp-abap-adt/guides` package

**Files:**
- Create `guides/`, copying `script-runs/`'s layout:
  - `package.json`, `README.md`, `LICENSE`, `NOTICE`, `tsconfig.json`, `tsconfig.test.json`;
  - `src/index.ts`, `src/provider.ts`, `src/coreClasses.ts`, `src/compactOperations.ts`, `src/render.ts`,
    `src/hint.ts`, `src/texts/*.md`.
- Register it in:
  - `tools/release-dirs.json`;
  - the root `package.json` lists (`lint`, `lint:check`, `build`, `prebuild`, the test roots);
  - `tsconfig.paths.json`.
- Test: `guides/src/__tests__/guides.test.ts`, `guides/src/__tests__/coverage.test.ts`.

**Interfaces:**
- Consumes: `ResourceProvider`, `ProviderView`, `instructionLines` (Tasks 1–2). The tool-search texts come from
  lib's `toolSearchTexts()`.
- Produces `function guidesProvider(): ResourceProvider` (prefix `mcp-abap://guide/`). Its URIs:
  - `index`;
  - `scripts`;
  - `tool-search`;
  - on core and tiny, one per class: `class-interface`, `program-include`, `function`, `cds`, `ddic`, `rap`,
    `package`, `transport`, `search`, `debugger`, `runtime-trace`, `scripts-resources`;
  - on compact, one per operation: `read`, `change`, `create-delete`, `check-test`, `search`, `transport`,
    `debugger`, `runtime-trace`, `scripts-resources`.
- `CORE_CLASSES: Readonly<Record<string, readonly string[]>>` maps a class to its tool names; a tool may appear in
  several classes. `COMPACT_OPERATIONS` maps an operation to its `Handler*` tools.
- **Who decides what is shown:**
  - on core, `view.modelMay` or `view.scriptMay` keeps a tool;
  - on tiny, `scriptMay` decides;
  - on compact, each `object_type` / `action` value is kept by `may(tool, value)`, the values coming from the tool's
    schema enum in `view.tools`.
- **A guide's text** is its handwritten markdown, then the generated list. Each listed tool carries:
  - its name;
  - its description's first sentence;
  - for a tool only a script may call, `mcp.call('<name>', { … })` with its required arguments;
  - on compact, its allowed values and one example of the arguments.
- **The `scripts` guide** is the approved hint. It is rendered per view:
  - it names `WriteScript` only when `hasWriteScript`;
  - `N` is `view.sessionKeys`;
  - the run tools are named in their set's names;
  - it has one line each on `RunScript` sub-runs from a script and on the debugger in a script.

- [ ] **Step 1: Write the failing tests** in `guides.test.ts`.
  - **On a core view:**
    - a `deny: CreateClass` view lists no `CreateClass` in `class-interface`;
    - a view denying every tool of `rap` serves no `rap`: its `read` returns `undefined` and its entry is absent;
    - `index` lists exactly the served guides.
  - **On a compact view:**
    - with `HandlerGet` restricted to `object_type` values `CLAS` and `PROG`, `read` lists exactly those two
      (Review Focus 4);
    - with all of them denied, `HandlerGet` is absent.
  - **On tiny** (ceiling model, `scriptMay` all): `class-interface` shows `mcp.call('GetClass', …)`.
  - **The `scripts` guide:**
    - without `WriteScript` it holds no `WriteScript`;
    - with `sessionKeys: 16` it holds `16`;
    - on compact it holds `HandlerScriptRun`.
  - **`tool-search`** lists only the allowed tools, with their keywords.
- [ ] **Step 2: Write the failing coverage tests** in `coverage.test.ts`, against the real registries of the core
  and compact sets (lib's tool-set exports):
  - every tool named in `CORE_CLASSES` / `COMPACT_OPERATIONS` exists in its set;
  - every tool of the set is in at least one class or operation.
- [ ] **Step 3: Run both and see them fail.**
- [ ] **Step 4: Implement the package.** Write the handwritten texts: order of steps, what to read in parts,
  pitfalls, on-premise or cloud only where it applies. Keep each text short: a few lines per class or operation.
- [ ] **Step 5: Run the package tests (`--root guides/src`) and the root `npm run test:check` and `lint:check`.**
  All pass.
- [ ] **Step 6: Docs:**
  - `guides/README.md`: what it serves, how an embedder registers it;
  - `docs/user-guide/GUIDES_AND_LIBRARY.md`: the guides part;
  - `docs/user-guide/ACCESS_RESTRICTIONS.md`: the guides follow the access decision;
  - a CHANGELOG entry.
- [ ] **Step 7: Commit.**
- [ ] **Step 8 (controller): show the owner the handwritten texts** and the rendered `scripts` hint for one core and
  one compact view, and apply the owner's corrections before Task 6.

### Task 4: the `@mcp-abap-adt/script-library` package — engine

**Files:**
- Create `script-library/`, same layout as `guides/`:
  - `src/index.ts`, `src/provider.ts`, `src/header.ts`, `src/catalog.ts`, `src/scripts.ts` (loads the shipped
    files), `scripts/<group>/<set>/`.
- Register it in the same places as Task 3; `files` includes `scripts/`.
- Test: `script-library/src/__tests__/header.test.ts`, `script-library/src/__tests__/provider.test.ts`.

**Interfaces:**
- Consumes: `ResourceProvider`, `ProviderView`, `instructionLines`.
- Produces:
  - `function scriptLibraryProvider(options?: { readonly scripts?: readonly LibraryScript[] }): ResourceProvider`
    with prefix `mcp-abap://library/`. `scripts` defaults to the shipped ones; tests pass fixtures.
  - `interface LibraryScript { readonly group: string; readonly set: 'core' | 'compact'; readonly name: string; readonly header: ScriptHeader; readonly code: string }`
  - `function parseHeader(code: string): ScriptHeader | { readonly missing: readonly string[] }`, plain code with no
    regex. It reads the leading `/** … */` block's `@` lines.
  - `interface ScriptHeader { summary; args: { name; type; description }[]; returns; calls: string[]; set; group }`
  - Group use texts: `scripts/<group>/USE.md`, put into the catalog before the generated list.
- **Behaviour:**
  - the provider serves only scripts of `view.setKind`;
  - a script whose any `@calls` fails `view.scriptMay` is omitted from its catalog, and its `read` returns
    `undefined`;
  - a catalog with no script left is not served;
  - `list` holds catalogs only.
- **The catalog lists for each script:**
  - its URI;
  - its summary;
  - its args;
  - its returns;
  - its calls;
  - one example `RunScript({ script_uri, args })` (`HandlerScriptRun` on compact).

- [ ] **Step 1: Write the failing tests.**
  - `header.test.ts`:
    - a full header parses;
    - each missing tag is named in `missing`;
    - `@arg` keeps a multi-word description;
    - a file with no leading block is all missing.
  - `provider.test.ts`, with two fixture scripts (one core, one compact):
    - the core view sees only the core one;
    - a fixture calling `GetClass`, under a view denying `GetClass` to scripts, is absent from the catalog, and
      `RunScript` with its URI answers `resource_not_available`, both from the model and nested in a script
      (Review Focus 3);
    - `ListResources` lists `mcp-abap://library/<group>` and no script URI.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement the package engine.**
- [ ] **Step 4: Run the package tests and the root `test:check` and `lint:check`.** All pass.
- [ ] **Step 5: Docs:**
  - `script-library/README.md`: the header format, how to add a script by PR, the core and compact versions;
  - a CHANGELOG entry.
- [ ] **Step 6: Commit.**

### Task 5: the three analytics scripts

**Files:**
- Create:
  - `script-library/scripts/analytics/core/{corpus,dependency-graph,call-graph}.js`;
  - the same three under `compact/`;
  - `script-library/scripts/analytics/USE.md`.
- Test: `script-library/src/__tests__/analytics.test.ts`, `script-library/src/__tests__/headersComplete.test.ts`.

**Interfaces:**
- Consumes: Task 4's header format and provider.
- Produces three scripts; the exact args are this task's (spec: left to the builder).
  - **corpus:**
    - takes a scope: a package, or a list of objects;
    - writes one resource per unit and level, each with description `<TYPE> <OBJECT> / <level> <PART>: <what>`;
    - writes the full code of each unit read: method, event block, FORM, FM;
    - writes a corpus index resource;
    - writes a dynamic-call candidates resource, listing each unit and line where `CALL FUNCTION <var>`,
      `CALL METHOD (…)`, `PERFORM (…) IN PROGRAM`, `SUBMIT (…)` or `CREATE OBJECT … TYPE (…)` occurs. The detection
      is a regex, the one allowed exception;
    - returns the index URI and the counts.
  - **dependency graph:** from the corpus index URI, writes `<corpus> / dependency graph` and returns its URI.
  - **call graph:** from the corpus index URI, writes `<corpus> / call graph` and returns its URI.
- **Each script:**
  - is self-contained: the shared resource helper is inlined;
  - runs independent calls with `Promise.all` on session keys;
  - throws on an `isError` answer.
- **Sources and the compact versions:**
  - Take the earlier experimental scripts the controller hands over (outside the repository) as a starting point.
    Analyse and improve them; do not copy them.
  - The compact versions call `HandlerGet`, `HandlerGetPartial`, `HandlerWhereUsed`, `HandlerSearch` and the
    resource tools.
  - If a core call has no compact equivalent, stop and report it (spec §4).

- [ ] **Step 1: Write the failing tests.**
  - `headersComplete.test.ts`:
    - every shipped script's header is complete;
    - each script exists in both `core` and `compact`.
  - `analytics.test.ts`, per script and set, with a fake `mcp.call` serving a small fixture corpus (two classes, one
    program with a FORM and a `CALL FUNCTION lv_name`):
    - the tools called equal the header's `@calls`;
    - the corpus writes a resource described `CLAS ZCL_FIX_A / method RUN: …`, a full-code resource per unit, and
      a candidates resource naming the `CALL FUNCTION lv_name` line;
    - the dependency graph names `ZCL_FIX_A → ZCL_FIX_B`;
    - the call graph names the FORM call;
    - each returns URIs, not data.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Write the six scripts and `USE.md`.** `USE.md` covers:
  - what each script answers and when to reach for it;
  - its args, with an example call;
  - what it returns and where large results land;
  - how the scripts combine: corpus, then the graphs.
- [ ] **Step 4: Run the package tests and the root `test:check` and `lint:check`.** All pass.
- [ ] **Step 5: Docs.** In `docs/user-guide/GUIDES_AND_LIBRARY.md`, the library part, with the analytics use text
  linked from `USE.md`. Add a CHANGELOG entry.
- [ ] **Step 6: Commit.**

### Task 6: wiring — our binaries, the switch, tiny prompts

**Files:**
- Modify:
  - `src/lib/config/authParameters.ts` and `IServerConfig.ts` (the switch, following `--script-nesting-depth`);
  - the YAML and env readers;
  - `server-runtime/src/` (register `guidesProvider()` and, unless switched off, `scriptLibraryProvider()` on every
    binary);
  - the launchers' dependencies (`guides`, `script-library` at `^26.5.14`);
  - `src/lib/prompts/` (prompts for tiny written for scripts).
- Test:
  - `src/__tests__/unit/config/scriptLibrarySwitch.test.ts`;
  - `server-runtime/src/__tests__/providersWired.test.ts`;
  - `src/__tests__/unit/prompts/tinyPrompts.test.ts`.

**Interfaces:**
- Consumes: `guidesProvider`, `scriptLibraryProvider`, `instructionsFor`, `registerNativeResources`.
- Produces:
  - `scriptLibrary: boolean` in the server config (default `true`);
  - tiny prompts `analyse-object`, `where-used-impact`, `change-object`. Each tells the model to read
    `mcp-abap://guide/scripts` and the library catalog, run a fitting library script by URI or write one, and pass
    data through resources. None asks for a direct tool call.

- [ ] **Step 1: Write the failing tests.**
  - `scriptLibrarySwitch.test.ts`: the default is on; `--script-library=off`, `MCP_SCRIPT_LIBRARY=false` and YAML
    `script-library.enabled: false` each turn it off; a malformed value refuses the start in fixed words.
  - `providersWired.test.ts`, for core, compact, tiny and tiny-http:
    - `ListResources` lists `mcp-abap://guide/index` and `mcp-abap://library/analytics`;
    - the initialize result carries `instructions`;
    - with the switch off, there is no library entry and running a library URI answers `resource_not_available`.
  - `tinyPrompts.test.ts`:
    - tiny lists exactly the three prompts;
    - each names `mcp-abap://guide/scripts`;
    - the other binaries' prompts are unchanged.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run every CI static-checks step** (the `run:` lines of the `static-checks` job in
  `.github/workflows/ci.yml`) and the targeted suites. All pass.
- [ ] **Step 5: Docs:**
  - the config references (CLI, env, YAML) for the switch;
  - `GUIDES_AND_LIBRARY.md`: how the model finds things, the switch;
  - tiny's README: its prompts;
  - a CHANGELOG entry.
- [ ] **Step 6: Commit.**

### Task 7: live verification and the full run

**Files:**
- Create: `src/__tests__/integration/coverage/scriptLibrary.live.test.ts`.

**Interfaces:**
- Consumes everything above.

- [ ] **Step 1: Write the live suite.** Through a real server as an MCP client, on premise with the test user:
  - on a core server, run `mcp-abap://library/analytics/corpus.js` by URI over the shared test package from the
    test config;
  - then the two graphs from its index URI;
  - assert that the documented resources exist, carry descriptions in the format, and that the graphs are
    non-empty;
  - do the same on a compact server;
  - check that `ReadResource` of `mcp-abap://guide/index` and of one class or operation guide answers on each.
- [ ] **Step 2: Run it** with the live command above. It passes on both sets.
- [ ] **Step 3: Run the full `npm test` once and every CI static-checks step.** All pass.
- [ ] **Step 4: Commit.**
- [ ] **Step 5 (controller): hand the owner the build for his own LLM check**, which runs outside the repository.
  Merge only on his word.
