# Named resources with descriptions — plan

Design: `docs/superpowers/2026-12-11-named-resources-design.md` (section numbers below are its).
Branch: `feat/named-resources`, one PR for the design, this plan, the code, the tests and the docs.
Steps, not code: what changes where, the signatures the steps share, each test's behaviour and
assertion, and the deliberate break that proves it load-bearing.

## Global constraints (hold in every step)

- **No regular expression in production code.** The printable check and every other text rule
  are plain code (`for … of`, `codePointAt`).
  `noRegexOverInput.test.ts` stays green.
- **No `any`.**
- **No `as` casts to dodge types.** A value is typed by its contract; only data from outside the
  type system (a record read from disk) is checked at runtime, as `recordOf` already does.
- **No timers** (`setTimeout`, `setInterval`, fake clocks) in code or tests.
- **No limits of our own.** No length bound on `name` or `description`, no page size, no count,
  no filter on the listing (the owner's decision): both fields count inside the operator's
  existing bound of one resource (design §6).
- **Static types first.** Optional fields are `?: T | undefined`; the compiler proves an older
  store still implements `IResourceStore` (step 2), no runtime guard does.
- **Tests carry no time bounds and use small data.** No 4 MiB strings: the bound is exercised
  through `resourceInputProblem(input, maxBytes)` with a small `maxBytes`. Each new test is watched
  red under its named break, then the break is reverted.
- **What we write names nothing concrete.** Test data and descriptions use placeholders
  (`OBJECT_A / PART_B`), never a real object, package or transport.
- **The machine is shared.** Run single files (`node tools/run-tests.mjs --concurrency 1
  <compiled file>` after `npm run test:build`) while implementing; the full `npm test` once, before
  the PR is marked ready.

## Shared names and signatures

- `src/lib/resources/index.ts`
  - `ResourceInput`: `+ readonly name?: string | undefined; readonly description?: string | undefined`
  - `ResourceReference`: the same two fields (so `ResourceRecord` too).
  - `export function isPrintableResourceText(value: string): boolean`
  - `export function resourceContentBytes(input: Pick<ResourceInput, 'text' | 'name' | 'description'>): number` — the UTF-8 bytes of the three, summed.
  - `resourceInputProblem(input, maxBytes)` — same signature, new rules.
  - `RESOURCE_INPUT_OUTSIDE_DOMAIN_WORDS` — names the new rule.
  - `export const RESOURCE_NAME_WORDS: string` — the schema's refusal words for `name` /
    `description` (one place, used by the tools' `refine`).
- `src/lib/auth/serverRefusal.ts`: `resourceTooLargeWords(maxMegabytes)` — new words, same
  signature.
- `src/lib/resources/group.ts`: `referenceOf` answers `name` / `description` only when present;
  a module-private `listingEntryOf(reference)` (no `mime_type`).
- `server-runtime/src/resourceStore.ts`: `newRecord`, `referenceOf`, the disk record and
  `recordOf` carry the two fields.

## Step 1 — the contract (`src/lib/resources/index.ts`, `serverRefusal.ts`)

Changes:
1. Add the two optional fields to `ResourceInput` and `ResourceReference`, each with a doc
   comment (what it holds; printable; counted in the bound; never parsed).
2. Add `isPrintableResourceText`: false for a text with no character other than a space; false for
   a code point in U+0000–U+001F or U+007F–U+009F; false for a lone surrogate (a code point in
   U+D800–U+DFFF met by `for … of`); true otherwise. Length is not looked at.
3. Add `resourceContentBytes`.
4. `resourceInputProblem`: `outside-domain` also when `name` or `description` is present and is
   not a string or not printable; `too-large` when `resourceContentBytes(input) > maxBytes`.
5. `recordMaxBytes`: the sample record gains `name: ''` and `description: ''`; the doc comment
   says the three fields' escaped bytes are inside `6 × maxBytes`.
6. `RESOURCE_INPUT_OUTSIDE_DOMAIN_WORDS` adds "name and description absent or printable text".
7. `resourceTooLargeWords`: "the resource's text, name and description are larger than N MiB
   together, the bound of one resource; …" — the setting named as today.
8. Export the new names from `@mcp-abap-adt/lib/resources` and `@mcp-abap-adt/lib/embeddable`
   (`src/embeddable/index.ts:150` block).

Tests — new file `src/__tests__/unit/resources/resourceNames.test.ts`:
- **`a printable text: letters of any script, spaces inside, slashes and punctuation`** — accepted:
  `OBJECT_A / PART_B`, a Cyrillic and a CJK name, a 300-character name. Break: add a length
  check of 64 → red on the long name.
- **`refused: blank, a C0 or C1 control, DEL, a lone surrogate`** — each of `''`, `'   '`,
  `'A\nB'`, `'A\u0000'`, `'A\u007f'`, `'A\u0085'`, `'A\ud800'` is false; a paired surrogate
  (an emoji) is true. Break: drop the C1 range → `\u0085` turns true, red.
- **`resourceInputProblem: a non-printable name or description is outside the domain`** — both
  fields, each refused class once. Break: check `name` only → the description case is red.
- **`the bound covers text, name and description together`** — with `maxBytes = 12`: text 4 +
  name 4 + description 4 bytes is in; one more byte in any of the three is `too-large`; a
  multi-byte character counts its UTF-8 bytes. Break: count `text` alone → red.
- **`recordMaxBytes holds the largest record of a small bound`** — `maxBytes = 6`: the record at
  its worst (the 64-hex owner, the longest URI and kind, a 127-unit escaped `mime_type`, a text of
  six control characters, each escaped `\u00XX`, and `name` / `description` present and empty —
  a printable name escapes at most two-fold, so the text carries the six-fold worst) serialises to
  at most `recordMaxBytes(6)` bytes. Break: drop the two keys from the sample → red.
- **`the too-large words name the bound, the setting and all three fields`**. Break: revert the
  words → red.

## Step 2 — a store written against 26.5.14 still compiles

New file `src/__tests__/typecheck/resourceStoreContract.typecheck.ts` (compiled by
`npm run test:check`, never run): a class implementing `IResourceStore` exactly as 26.5.14 had it
— `write` answers `{ uri, kind, scope, mime_type, bytes }`, `list` the same — and an object literal
`ResourceInput` with no name. A second assertion: a `ResourceReference` with `name: undefined`
(the `exactOptionalPropertyTypes` form) is accepted.
Break: make `name` required on `ResourceReference` → `npm run test:check` fails on this file;
revert.

## Step 3 — the standalone stores (`server-runtime/src/resourceStore.ts`)

Changes:
1. `newRecord` copies `name` / `description` from the input only when present (no `undefined`
   keys on the record).
2. `referenceOf` copies them only when present.
3. `FileResourceStore.write` writes them inside `record` when present.
4. `recordOf`: reads `name` and `description` with `jsonAt`; absent → unnamed; present and not a
   printable string → `undefined` (not a valid record); the bound check becomes
   `resourceContentBytes({ text, name, description }) > this.bound.bytes`.
5. The header comment and `GLOBAL_RESOURCE_SCOPE` / `SESSION_RESOURCE_SCOPE` words unchanged.

Tests — in `server-runtime/src/__tests__/platform/resourceStore.test.ts`, a new
`describe('names and descriptions', …)`:
- **`memory: kept, answered by write, read and list`** — deepEqual on the reference and the listed
  entry. Break: drop the fields in `newRecord` → red.
- **`memory: an unnamed resource has no name or description key`** — `Object.keys` of the
  reference and of the read record. Break: always set `name: input.name` → red.
- **`disk: kept in the record, read back by a new store on the same directory`** — write
  global with both fields, construct a second `standaloneResourceStore` on the directory, read and
  list. Break: drop them from the written JSON → red.
- **`disk: a 26.5 record without the fields reads and lists unnamed`** — hand-written record
  file (the existing helper that writes a 26.5.0 record). Break: require `name` in `recordOf` →
  red.
- **`disk: a record whose name is not printable text is not available, and stays`** — record
  file with `"name": "A\u0001"`, and one with `"name": 5`: read `undefined`, list skips, the file
  still exists. Break: accept any string → red.
- **`disk: the bound is checked on text, name and description together`** — covered through the
  shared `resourceContentBytes` (step 1); here only that `recordOf` calls it: a record whose
  header `bytes` matches the text but whose `name` is non-empty still reads (the sum is under the
  bound) — guards against comparing `bytes` with the sum. Break: compare `at('bytes')` with the
  sum → red.
- **`two writes of one name: two URIs, both listed`**. Break: key the memory map by name → red.

## Step 4 — the tools (`src/lib/resources/group.ts`)

Changes:
1. `WriteResource`'s `writeFields` and `WriteScript`'s schema gain `name` and `description`:
   `z.string().refine(isPrintableResourceText, { message: RESOURCE_NAME_WORDS }).optional()`, the
   parameter descriptions as design §7.1 (no example object, no negation).
2. `WriteScript` passes `name` / `description` to `write` when given (no `undefined` keys).
3. `referenceOf` answers `uri, name?, description?, kind, scope, mime_type, bytes`; `ReadResource`
   adds `text`.
4. `ListResources`: input stays `z.object({})` (no filter, the owner's decision); answer
   `{ resources }` of `listingEntryOf(reference)` for every reference the store listed —
   `uri, name?, description?, kind, scope, bytes`; the purpose sentence of design §7.2.
5. The class doc comment: names and descriptions are passed as given and answered as the store
   kept them.

Tests — new file `src/__tests__/unit/resources/namedResources.test.ts`, on an
`EmbeddableMcpServer` with `standaloneResourceStore()` as `resourceTools.test.ts` builds it, one
long session:
- **`WriteResource keeps a name and a description; ReadResource and ListResources answer them`**.
  Break: drop the two fields from `referenceOf` → red.
- **`an unnamed resource lists with uri, kind, scope and bytes only`** — exact `Object.keys`
  order. Break: keep `mime_type` in `listingEntryOf` → red.
- **`a refused name or description stores nothing`** — a blank name, a name with a line break, a
  description with a control: each call is refused with `RESOURCE_NAME_WORDS`, and
  `ListResources` is empty after. Break: remove the `refine` → red.
- **`a long, non-Latin name with slashes and inner spaces is kept as given`** — a 300-character
  name with two spaces between words and a leading space. Break: trim or collapse spaces in the
  tool → red.
- **`two resources of one name: two URIs, both listed`**. Break: a name index in the store → red.
- **`ListResources lists every resource, named and unnamed, and takes no argument`** — three
  resources of two kinds, one unnamed: all three listed; the listed input schema has no
  properties. Break: add an optional `kind` argument → the schema assertion red.
- **`WriteScript keeps a name and a description`**. Break: drop them from WriteScript's `write`
  call → red.
- **`an embedder store that keeps no names answers unnamed references`** — a small
  `IResourceStore` written for the test that drops the fields: `WriteResource` with a name
  answers no `name` (the answer is the store's, never the input echoed), and `ListResources`
  lists it unnamed. Break: echo `input.name` in the tool's answer → red.

In `src/__tests__/unit/scriptRuns/resources.test.ts`:
- **`a script writes a named resource and finds it in the listing`** — the script calls
  `mcp.call('WriteResource', { text, name, description })`, then
  `mcp.call('ListResources', {})`, returns the listing, which holds the entry with its name and
  description; the model-side
  `ReadResource` of that URI answers the name. Break: drop `name` from `writeFields` → the parse
  strips it → red.

Existing tests to update (assertions on the listing's shape): `resourceTools.test.ts`,
`resourcePort.test.ts`, `scriptRuns/resources.test.ts`, `platform/resources/resourceTools.test.ts`
— `mime_type` out of `ListResources` entries only.

Checks that must stay green, run once after the step:
`descriptionsFunctional.test.ts` (no negation, no other tool, unique first sentence),
`descriptions/purpose.test.ts` (one sentence, ≤160, no form marker),
`toolDescriptionsCarryNoLiterals.test.ts`, `toolSet/listedSchemas.test.ts`,
`parity/toolSetParity.test.ts`, `resources/resourcePolicyParity.test.ts`. Prove the new text is
held: put "not" into the `ListResources` purpose → `descriptionsFunctional` red; revert.

## Step 5 — search metadata (`tools/tool-search.json`)

`ListResources`: keywords add `resource name`, `resource description`; semantic "List the
resources of this session and the server's global ones with their URIs, names and descriptions." `WriteResource` / `WriteScript`: keyword `named resource`;
semantic mentions the name and description. Check: `descriptions/toolSearchTable.test.ts`,
`toolSearch/semanticItems.test.ts` green.

## Step 6 — documentation

1. `docs/user-guide/SCRIPT_RUNS.md`, "Resources for scripts" (:30-126): the table's inputs and
   answers (`name`, `description`; `ListResources` answers `uri`, `name`, `description`, `kind`,
   `scope`, `bytes` of every resource); a paragraph "Names and descriptions" (printable, may
   repeat, never parsed, counted in the bound; find the entry in the listing, then read by URI); the example at :120 writes a named checkpoint.
2. `README.md` :310-312: one clause on names and descriptions in writes and the listing.
3. `src/embeddable/docs/ARCHITECTURE.md`, "Script resources" (:668-735): the contract list gains
   the two optional fields and `isPrintableResourceText` / `resourceContentBytes`; the domain
   paragraph (:722) the new rule and the summed bound. A new entry
   **"Changed — resources: names and descriptions (26.6.0)"** after the script-runs 26.6.0 entry
   (:643-665), with **Migrating — hosts and embedders** (nothing required; how to keep names; the
   stricter `resourceInputProblem`; two optional fields on `ResourceReference`) and **Migrating —
   scripts** (`ListResources` entries without `mime_type`; `--resource-max-mb` covers the three
   fields).
4. `docs/architecture/ARCHITECTURE.md` :576-581: "a reference may carry `name` and
   `description`, stored beside the record".
5. `docs/user-guide/CLI_OPTIONS.md` and `docs/configuration/YAML_CONFIG.md`: the
   `--resource-max-mb` / `resources.max-mb` line says it bounds a resource's text, name and
   description together.
6. Not edited, checked: `docs/user-guide/AVAILABLE_TOOLS*.md` (generated, list no resource tool).
7. `CHANGELOG.md`: the 26.6.0 entry is written at the release, dated that day.
8. At the PR's last step, delete this plan and the design (they are done); what the script
   library still owes (design §9) goes into the PR description first.

## Step 7 — gates before the PR is marked ready

`npm run test:check`, `npm run lint:check`, `npm run test:build`, then each changed and new test
file alone, then the full `npm test` once (the machine is shared: not in parallel with other
agents' builds). No live SAP run is needed: the resource tools are connectionless.
