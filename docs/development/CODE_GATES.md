# Code gates: what the compiler checks, and what keeps it so

Since 24.0.0 the server's code is checked by the compiler with nothing taken on the author's word.
This page says what each gate refuses, where it runs and how to read a refusal. Every gate runs
in `npm run lint:check`, `npm run build`, `npm run test:check` or `npm test`, so CI refuses what it
refuses.

**Production code** is every package's `src`, `bin` and `scripts`, and the root's `src`, `scripts`
and `tools`. **Test code** is every `__tests__` tree. **The test infrastructure** is every
`helpers` or `testers` directory inside a `__tests__` tree. Fixtures under `__fixtures__` are wrong
on purpose and are read only by the test that proves a scan refuses them.

## TypeScript

Every `tsconfig` is `strict` with `noImplicitAny` and `exactOptionalPropertyTypes`: an optional
property is `?: T` when a caller leaves it out and `?: T | undefined` when a caller may pass
`undefined`. A key that may be absent is left out of an object literal, never set to `undefined`
against a `?: T`.

## Production code: no assertion, no `any`, no regex

| Rule | Refused | Gate |
|---|---|---|
| Type assertion | `x as T`, `<T>x`, `as unknown as T`, `as never`, and in JavaScript `/** @type {T} */ (x)` (only `as const` and `@type {const}` stay) | `staticTypes.test.ts`; Biome `noUnsafeTypeAssertion` |
| `any` | the `any` type anywhere a type is written, JSDoc's `*` and `?` in JavaScript too | `staticTypes.test.ts`; Biome `noExplicitAny`, `noImplicitAnyLet`; `noImplicitAny` |
| `!` | a non-null assertion (`x!`) and a definite assignment (`let x!: T`, `field!: T`) | `staticTypes.test.ts` |
| Suppression | `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, `biome-ignore` in any comment | `staticTypes.test.ts` |
| Regex | a regex literal and any reference to `RegExp` (a call, a `new`, an alias, a type, `globalThis.RegExp` / `['RegExp']`); `match` / `matchAll` / `search` on a string, called or taken off it (`call`, `bind`, `String.prototype`, destructuring) | Biome `noRestrictedGlobals` and `tools/biome/regex.grit`; the string half needs types: `noRegexOverInput.test.ts`. The rule is for our own code: searching ABAP source for an expression the caller gives (`regex` of the source search) is not under it, so `RegExp` is open in `src/lib/search-source/linePattern.ts` alone |
| Regex in a library script | in `script-library/scripts/` (script bodies Biome cannot parse, left out of Biome and of the prose scan), a regex literal, `RegExp`, or a call of `match` / `matchAll` / `search` / `test` / `exec` (or `replace` / `replaceAll` / `split` given a regex) anywhere but a corpus script's dynamic-call detection, `DYNAMIC` and `dynamicKind` (the owner's exception, 2026-12-12) | `libraryScriptRegex.test.ts` (the scan: `unit/sources/helpers/libraryRegexScan.ts`) |
| `any` value | an expression the checker types `any` that is not handed on whole into a slot declared `unknown` or `any`, outside the boundaries | `unknownSweep.test.ts` (no lint rule or compiler option sees it) |

- **The scans read syntax trees, never text** (`src/__tests__/unit/sources/helpers/typeEscapeScan.ts`,
  `regexScan.ts`), over every production source on disk, `.ts`, `.mts`, `.cts`, `.js`,
  `.mjs` and `.cjs`. The type gate (`helpers/unknownSweep.ts`) reads types, so it reads the
  TypeScript sources: every package's `src` and the root's `scripts`; a JavaScript source carries
  no type for it to read. The scans list the sources in their own process, from what is on disk,
  untracked files included, with one exclusion list (`helpers/repoFiles.ts`). Each scan's run over
  the repository is a source check (`src/__tests__/static/`, `npm run check:sources`, once in CI's
  `static-checks`; the testing guide, "The source checks"), and its fixtures stay beside the scan
  in `src/__tests__/unit/sources/`.
- **A value from outside the type system** — a tool's arguments from the model, SAP's answers, a
  parsed document, the environment, a file, a caught value — is checked at run time, in plain
  code, once, at the boundary where it enters; it is typed after. A value that has a contract type
  is typed by that contract (the interface's declared type, the handler's argument type,
  `ReturnType<…>`), never held as `unknown` and narrowed by hand.
- **The type gate** (`unknownSweep.test.ts`, `helpers/unknownSweep.ts`) reads the checker's
  types over every production project, each program accepted by the compiler first: a
  configuration that does not parse, or a diagnostic before emit, fails it, naming the project
  and its first diagnostics. It makes no analysis of who brought a value in — the type and the
  written text say:
  - **an expression typed `any` is an error**: every expression the checker types `any`
    (`JSON.parse`'s answer, an element of `Array.isArray`'s `any[]`, `Reflect.get`'s, a third
    party's declaration), unless it is inside a listed boundary, or handed on whole into a slot
    declared `unknown` or `any`: an argument whose parameter is so declared, a return of a
    function so declared (one written without a return type returns into its contract's, as
    `ProxyHandler.get`'s), an initializer or an assignment into a declaration so written —
    through parentheses, a conditional's branch, the right operand of `??` or `||`, an `await`.
    Returned into `Promise<unknown>`, handed to a type parameter or into any narrower slot, it
    is laundered, and an error. The keyword `any` written is Biome's `noExplicitAny`; reading
    or inspecting an `unknown` is the compiler's to refuse. This is the gate's one rule: no
    Biome rule and no compiler option sees an expression typed `any` (measured: a production
    `JSON.parse(text).field` leaves `npm run lint:check` and `npm run test:check` green, and
    only this gate goes red).
- **The boundaries**, each site by `file#owner(name)`; a site inside a function a list names is
  in it:
  - `THROWN_READERS` — the readers of thrown values and failure slots: a caught value is
    inspected only there (`thrownValue.ts`'s `thrownAs` and `asError`, `answer.ts`'s
    `messageOf`, …);
  - `PARSE_SITES` — **typed at the parse** (the owner's rule): `unknown` lives only inside a
    parse function, up to the code that checks it; JSON is `JsonValue` / `JsonObject`
    (`src/lib/json.ts`), XML is `XmlNode` (`src/lib/xml/node.ts`), a wire value is `WireValue`
    (`src/lib/wireValue.ts#wireValueOf`) from there on;
  - `PROGRAM_INPUT_SITES` — a value of `process.argv` / `process.env`;
  - `SINK_SITES` — functions of a sink's own; `SINK_SLOTS` — none today, a tool result's
    content being typed.
- **Running it alone.** `npm run sweep:unknown` runs the gate alone (no SAP system). It builds
  and checks each production project's program once (`sweepProduction`), for its sites and for
  the keys its lists may name.
- **The lists name exact sites and stay short:** an entry no production site has is stale and
  refused. A finding is fixed in the code — typed by its
  contract, its wire or parse answer, or made generic — never by widening a list.
- **Text is read with plain string code** (`src/lib/plainText.ts`), never a regex.
- **Biome** (`biome.json`) turns the three rules on as errors for production, with no override.
  `lint:check`, `lint` and the build's check name the same directories — every production
  directory, and the hand-run code of the root's `tools` and each package's `bin` and `tools`,
  which Biome lints for the production rules alone (no formatter, no recommended set) —
  which `unit/sources/staticTypes.test.ts` checks against the directories found on disk.

## Source rules in Biome

Rules about what a source imports or writes, each an error in `npm run lint:check` and the
build, read from the syntax tree — `noRestrictedImports` per directory, `noRestrictedGlobals`,
and the GritQL plugins under `tools/biome/` — never from a pattern over text:

| Rule | Refused | Where |
|---|---|---|
| No timers module | an import, `require` or `import()` of `timers`, `node:timers` or their `/promises` forms (the fake-time helper counts only the globals it wraps) | production |
| Credentials built by their sources | an import of `@mcp-abap-adt/auth-providers` (a type-only one too) | production but the credential sources and the broker's handlers: `src/lib/credentialSources.ts`, `src/lib/auth`, `server-runtime/src/stdio/auth` |
| Listing writers | an import of `detail/complete` or `detail/tsvCells` from outside `src/lib/detail`, an inline type import of either too (`detailImportType.grit`); a string naming `incomplete_answer`, the guard they replaced (`noIncompleteAnswer.grit`) | `src`, `compact-readonly-entries`, `compact-modify`, `server-runtime`, outside `__tests__` (typechecks included) |
| Minified answers | `JSON.stringify` with a third argument (`indentedStringify.grit`) | production but `scripts/list-tools.ts` and the two hand-run explorers in `tools/` |
| `McpError` | the identifier anywhere (`mcpError.grit`); in `src/lib/utils.ts` anywhere but its `export … from` re-export (`mcpErrorReexportOnly.grit`) | `src` outside `__tests__` (typechecks and declarations included), the protocol methods' errors aside: `src/lib/prompts/refusals.ts` (prompt refusals) and `src/lib/resources/native.ts` (native `resources/read` and `resources/list`, e.g. `-32002` resource not found) |
| Prompts read no deny entry | an import of `src/lib/access`, an inline type import too (`promptsAccessImportType.grit`) | `src/lib/prompts` |
| The client contract | an import of anything but `@mcp-abap-adt/interfaces-adt` (#216), an inline type import too (`contractImportType.grit`) | `src/lib/adtClientContract.ts` |
| Live launches | `child_process`, the MCP SDK client module, `StdioClientTransport` imported or read off a namespace import, `startChild` (`liveLaunch.grit`) | `src/__tests__/integration`, `admin`, `testers/hardMode.ts` aside |
| No SDK `Client` | an import of the SDK's `Client` (it arms a request timer) | `testers/hardMode.ts`, `helpers/pinServer.ts` |
| Live skips | a `testSkip` call or a string saying it skips (`liveSkipLogged.grit`), `skipRunningTest` in a hook (`liveSkipInHook.grit`) | `src/__tests__/integration`, `admin`; `helpers/runningTest.ts` aside for the first |

## Rules the types hold

What the type checker can verify is a type, checked by `tsc` in `npm run build` and
`npm run test:check`, not a scan of the sources.

| Rule | The type | Refused at compile time |
|---|---|---|
| A debugger tool outside the main flow never reads the call's connection | `OutOfFlowContext` (`src/lib/debugger/access.ts`): the call's context without `connection` and `recordedFrom` (a recorded call's own context, which holds the connection) — absent from the type and, by `outOfFlowContext`, from the object; the call's own context stays behind a module-private symbol, read only by `requireDebugger` and `debugBatchRecorder`. Such a tool is registered with `defineOutOfFlowTool`, typed to `OwnConnectionToolName` (`DEBUGGER_OWN_CONNECTION_TOOLS`) | `context.connection` and `context.recordedFrom` in such a handler or in any helper it is handed to; `defineTool` with a listed literal name; `defineOutOfFlowTool` with a name not listed (`unit/debugger/defineTool.test.ts` keeps each as `@ts-expect-error`). Its limit: `defineTool` reads a literal name only — a definition typed as a plain `ToolDefinition` passes; the shipped definitions are `as const`, and `unit/debugger/outOfFlowRegistrations.test.ts` checks at run time that each listed name is registered through `defineOutOfFlowTool` and each so registered is listed |
| A credential reaches the connection factory only through an approved producer | `SourcedCredential` (`src/lib/credentialSources.ts`): nominal, made only by `credentialFromSapConfig`, `credentialFromHeaders`, `credentialFromDestination` (the broker's `getProvider` answer) and, for a held connection, `heldCredential` over a `CurrentCredential` that takes only sourced ones. `createAbapConnection`, `ResolvedConnection.credential` and the factory's sibling record take it. It guarantees the producer, not the provenance: `credentialFromDestination` takes any `IAuthProvider`, and which destination or request a credential belongs to stays the caller's to keep right | any `IAuthProvider` that went through no producer, handed to the connection factory, a `ConnectionSource`'s answer or `CurrentCredential` |

## The test infrastructure: no `any`

The helpers and testers hold no `any`: Biome's `noExplicitAny` and `noImplicitAnyLet` are errors
there, and `staticTypes.test.ts` refuses the `any` type in them
(`testInfrastructureSources`). Their conventions:

- **The test config is parsed once.** `tests/test-config.yaml` goes through
  `helpers/testConfigSchema.ts` (`parseTestConfig`); `loadTestConfig()` answers `TestConfig`. A
  handler's section is read with `handlerTestCases(config, name)`, a shared dependency list with
  `sharedDependenciesOf(shared, kind)`. A value the schema does not name stays as it was; one it
  names must have its type, else the load is refused naming the file and the key's path.
  `src/__tests__/unit/testConfigSchema.test.ts` proves the committed template parses.
- **A test reads its case's params through a schema of what it reads:**
  `readCaseParams(context.params, Schema, '<case>')`, a `z.looseObject` per file; a value the
  test needs and the case may leave out is taken with `stated(value, 'key')`, which refuses with
  the key's name.
- **A handler's JSON answer is read through a schema** of the fields the test reads:
  `handlerAnswer(response, z.looseObject({ … }))` (`helpers/testHelpers.ts`).
- **A caught value is read by shape:** `thrownWords(error)` and `thrownStatus(error)`
  (`helpers/thrownValue.ts`), never `catch (error: any)`.
- **`HighTester` drives tool entries,** `defineTool(TOOL_DEFINITION, handleX)`: the arguments it
  builds from the case go through the tool's schema, as a model's call does.

Test files themselves may still hold assertions, `any` and regular expressions: many build a
deliberately wrong value to prove a check at a boundary, or prove a refusal of the compiler.

## Reading a refusal

- `staticTypes.test.ts` "holds no escape" lists each finding as `{ rule, where: 'file:line',
  text }`; "holds no any" the same for the test infrastructure.
- `noRegexOverInput.test.ts` lists each site as `file:line` and its first line.
- `unknownSweep.test.ts` "has no expression typed any outside a listed boundary" lists each
  error as `file:line text`.
- A fixture per refusal lives under `src/__tests__/unit/sources/__fixtures__/`; a new rule comes
  with a fixture its scan refuses and a clean one it accepts.
