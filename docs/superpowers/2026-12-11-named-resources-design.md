# Named resources with descriptions — design

Date: 2026-12-11. Branch: `feat/named-resources`. Target release: 26.6.0.

## 1. Why

Measured 2026-12-11 in a live benchmark (Codex on the compact read-only server): the model
called `ListResources` and got 169 entries, each an opaque `mcp-abap://resource/<hex>` with
`kind: transfer` and nothing that said what it held. A script had written one 212 KB snapshot
holding a whole analysis corpus. The model could not tell that a resource held the very object it
had to analyse, so to find one FORM it read all 212 KB, and it re-ran scripts to read results it
already had. Partial source reads already exist (`GetObjectOutline`, then `GetSourcePart`); what
is missing is a way to *find* the right stored piece.

## 2. The owner's decisions (binding)

1. **Named resources.** A resource is created with a name that says which object or part it
   holds — one resource per object or part, named after it (`<PROGRAM> / FORM <FORM>`), instead of
   one opaque blob.
2. **`ListResources` describes each resource**: every resource, with a description of what is in
   it.
3. **Who writes them.** The script library's discovery script (a separate package task, later)
   writes one named resource per object or part, plus a corpus index resource listing their URIs.
   This design covers the server and lib side, and states the contract the library will use (§9).

## 3. What exists on origin/main (13641d9e2)

### 3.1 The contract — `src/lib/resources/index.ts`

- Kinds: `RESOURCE_KINDS = ['transfer', 'script', 'checkpoint']` (:15).
- URI: `RESOURCE_URI_PREFIX = 'mcp-abap://resource/'` (:35) and 32 lowercase hex
  (`RESOURCE_URI_LENGTH`, :37). The library itself "parses no URI" (header comment :5-10); the
  URI's form is each store's.
- `MIME_TYPE_MAX_LENGTH = 127` (:42); `DEFAULT_RESOURCE_MAX_MB = 4` (:47, the owner's exception).
- `ResourceInput { kind, text, mime_type?, scope? }` (:59-65).
- `ResourceReference { uri, kind, scope, mime_type, bytes }` (:67-74); `ResourceRecord` adds
  `text` (:76-78).
- `IResourceStore` (:106-136): `scopes?`, `write(key, input)` → reference | `ResourceTooLarge` |
  `ResourceRefused`, `read(key?, uri)`, `list(key?)`, `discard(key?, uri)`, `endSession(key)`.
- Scopes are the store's (`ResourceScopeInfo`, :50-57; `offeredResourceScopes`, :150-198).
- `recordMaxBytes(maxBytes)` (:208-225): the largest on-disk record the file store will read,
  `6 × maxBytes + FIELDS`, the fields bound by their input domain (URI length, longest kind, 127
  escaped `mime_type` code units).
- `resourceInputProblem(input, maxBytes)` (:274-291): the domain every store checks on `write`
  (an embedder's values are not schema-checked) — `outside-domain` or `too-large` (the text's UTF-8
  bytes over the bound). Words: `RESOURCE_INPUT_OUTSIDE_DOMAIN_WORDS` (:294-295).

### 3.2 The port — `src/lib/resources/port.ts`

`resourceTools({ store, keys, key, signal })` (:50-97) binds the store to the call's session key
through `LiveSessionKeys.operate`; a store failure is `resource_store_unavailable`, a write without
a key `long_session_required`, `{ refused: 'too-large' }` is `resource_too_large`
(`resourceTooLargeWords`, `src/lib/auth/serverRefusal.ts:269-271`), `{ refused: 'scope' }` is
`resource_scope_refused`. `list()` (:90) hands back what the store answers. "The input … reaches the
store as given: the port routes nothing" (:47-48).

### 3.3 The tools — `src/lib/resources/group.ts`

Five tools, the same names in the full and the compact sets, each `[read-only]`, `connectionless`,
`scriptResource` (:213-223):

| Tool | Input (now) | Answer (now) |
|---|---|---|
| `ReadResource` (:73-100) | `uri` | `uri, kind, scope, mime_type, bytes, text` |
| `WriteResource` (:101-150) | `kind` (default `transfer`), `text`, `mime_type?`, `scope?` (only where the store offers scopes, :131-150) | `uri, kind, scope, mime_type, bytes` |
| `WriteScript` (:151-175) | `script` | the same, `kind: script` |
| `ListResources` (:176-193) | none (`z.object({})`, :183) | `{ resources: [{ uri, kind, scope, mime_type, bytes }] }` |
| `DiscardResource` (:194-212) | `uri` | `{ discarded: uri }` |

`referenceOf` (:28-31) picks the five reference fields. No name, no description, no time exists
anywhere in the contract or the stores.

### 3.4 The standalone store — `server-runtime/src/resourceStore.ts`

- `newRecord` (:138-150) mints the URI: prefix + `randomBytes(16)` hex (:143) — 128 random bits,
  opaque.
- `MemoryResourceStore` (:161): session resources in a `Map` per key; `list` (:197).
- `FileResourceStore` (:316): global `script` / `checkpoint` on disk as
  `<dir>/<sub>/<id>.json` holding `{ owner: null, record: { uri, kind, mime_type, bytes, text } }`
  (:408); a path is built only from a checked 32-hex id (`resourceId`, :289); a read validates the
  shape (`recordOf`, :562-580) and the bound (`bytes > this.bound.bytes`, :578), bounded by
  `recordMax` (`recordMaxBytes`).
- `standaloneResourceStore` (:696): scopes `session` (:671) and, with `MCP_RESOURCE_DIR`, `global`
  (:679); `list` (:744) is the memory list then the file list.

### 3.5 How a script writes a resource

`mcp.call('WriteResource', { kind, text, … })` (`docs/user-guide/SCRIPT_RUNS.md:120`). The child's
arguments reach `execute` (`src/lib/scriptRuns/exporterContext.ts:236-262`) and then the entry's
`call`, which parses them with the tool's own zod schema (`entryOf`,
`src/lib/handlers/interfaces.ts:305-328`). So a script can set exactly what the schema has: today
no metadata — an unknown `name` key is stripped by the parse. Whatever the schema gains, a script
gains on the same path, with the same checks.

### 3.6 Description rules and their tests

- `src/__tests__/unit/sources/descriptionsFunctional.test.ts`: every served tool's description —
  no negation (`FORBIDDEN`, `n't`), no other tool of its set named, `[read-only]` where nothing
  changes, a first sentence no other tool shares, no vague subject.
- `src/__tests__/unit/descriptions/descriptionRules.ts`: a purpose is one sentence of at most 160
  characters, with none of the form markers (`list of`, `json`, `entries`, `field`, `returns`, …).
- `src/__tests__/unit/toolDescriptionsCarryNoLiterals.test.ts`: tool **and parameter**
  descriptions name no package, customer object or transport (CLAUDE.md, "What we write names
  nothing concrete").
- `tools/tool-search.json` (:5212-5254): the search metadata of the five tools, kept by hand and
  checked by `toolSearchTable.test.ts`.

## 4. Where the name lives: stored metadata, not the URI

**Decision: `name` and `description` are stored metadata beside the record. The URI stays an
opaque, store-minted identifier.**

Considered: a URI that carries the name (`mcp-abap://resource/<name>` or `…/<hex>/<name>`).

| Consideration | Name in the URI | Stored metadata |
|---|---|---|
| Stability, opacity | The URI's form becomes ours: the library would mint or parse it, which the contract leaves to each store (`index.ts:5-10`). | Unchanged: the store mints, the library parses nothing. |
| Uniqueness | Two resources may share a name (the owner's case: a re-run writes the same object again) — the URI then needs a disambiguator anyway, and the name is no longer the key. | The URI stays the identity; names may repeat. |
| Confinement on disk | The file store builds paths only from a checked 32-hex id (`resourceId`, :289) — the basis of its confinement (§3.4 of its own header). A name in the URI is a printable string with `/`, spaces, any script: it cannot become a path component without escaping rules of our own. | Nothing new reaches a path: the name is a field inside the JSON record. |
| The bound | A long name in a URI multiplies across every answer and every index entry. | Counted once, inside the record's bound (§6). |
| Embedder stores | Every embedder's URI scheme would have to change. | New optional fields: an existing store compiles and works (§8). |

## 5. The contract changes

### 5.1 Types (`src/lib/resources/index.ts`)

- `ResourceInput` gains `readonly name?: string | undefined` and
  `readonly description?: string | undefined`.
- `ResourceReference` gains the same two optional fields: the store answers what it kept.
  `ResourceRecord` inherits them.
- `IResourceStore` keeps its signatures. Nothing new is required of a store: a store that ignores
  the two fields still satisfies the interface, and its resources list unnamed.

### 5.2 What counts as a name and a description

- **`name`**: a short, printable text saying which object or part the resource holds. Printable
  means: at least one character other than a space, every code point outside the control ranges
  (U+0000–U+001F, U+007F–U+009F), and no lone surrogate. **No length bound of our own**: the
  name counts inside the one bound a resource already has (§6).
- **`description`**: what is in the resource, the same printable rule (one line: an answer the
  model reads in a listing), no length bound of its own, counted inside the same bound.
- One plain-code predicate, `isPrintableResourceText(value: string): boolean`, exported from
  `@mcp-abap-adt/lib/resources`, walks the code points with `for … of` and `codePointAt` (no
  regular expression, no `String.prototype.isWellFormed` — the lib target is ES2022). The tool
  schemas use it (zod `refine`) and `resourceInputProblem` uses it, so a model's call, a script's
  call and an embedder's direct `write` meet the same rule.
- Names are **not unique** and carry **no format** the server reads. The server never parses a
  name; the convention for what goes into it is the writer's (§9).

## 6. The bound: one resource, one bound

The file store must know the largest record it reads (`recordMaxBytes`): an unbounded name or
description would make that unbounded. Instead of a limit of our own, **the existing bound of one
resource covers its text, name and description together**: the UTF-8 bytes of the three, summed,
are at most `maxMegabytes` MiB (4 by default, raised by the operator with `--resource-max-mb`).

- `resourceInputProblem` answers `too-large` when `text + name + description` bytes exceed
  `maxBytes`.
- `bytes` in a reference stays the **text's** size (what `ReadResource` hands back as `text`);
  its meaning does not change.
- `recordMaxBytes` stays `6 × maxBytes + FIELDS`: every escaped byte of the three fields is in
  `6 × maxBytes`; `FIELDS` gains only the two keys and their empty values
  (`"name":"","description":""`).
- `FileResourceStore.recordOf` checks the sum against the bound where it checked `bytes` alone
  (:578).
- `resourceTooLargeWords` says "the resource's text, name and description are larger than N MiB
  together, …" and keeps naming the bound and the setting.

## 7. The tools

### 7.1 `WriteResource` and `WriteScript`

Both gain two optional arguments, the same on both tools:

- `name` — `z.string().refine(isPrintableResourceText, …).optional()`. Described as: what the
  resource holds, such as an object or a part of it; shown by `ListResources`. (No example object: the literal rule.)
- `description` — the same schema. Described as: what is in the resource, in one line; shown by
  `ListResources`.

A refused value is the schema's refusal (`invalidArgumentsWords`), nothing stored. The answer is
the store's reference, with `name` / `description` when the store kept them — never echoed from the
input, so an embedder store that keeps no names answers truthfully.

`WriteScript` gets them because saved scripts are what a model looks for in a listing most often.

### 7.2 `ListResources`

**Each entry**, keys in this order, a key present only when it has a value:

| Key | Meaning |
|---|---|
| `uri` | the identity, as today |
| `name` | when the resource has one |
| `description` | when the resource has one |
| `kind` | `transfer`, `script`, `checkpoint` |
| `scope` | the scope the store reports |
| `bytes` | the text's size |

- **No time.** No store records one today; the owner's list says "if it exists", and it does not.
  (Owner question 2.)
- **`mime_type` leaves the listing** — it is not in the owner's list of fields and costs tokens
  on every entry; `ReadResource` and `WriteResource` keep it. (Owner question 1.)
- **An unnamed resource lists as today** minus `mime_type`: `uri, kind, scope, bytes`, no `name`
  or `description` key.

**No filter — decided by the owner (2026-12-11).** `ListResources` keeps its empty input and
answers every resource the caller reaches, each with its name and description. A listing of 169
described entries costs far less than reading a corpus's code, and the model picks the entry it
needs from the names. No paging and no count either (no limit of our own).

**Description**: `[read-only]` + "Lists the resources this caller reaches, each with its name and
description." — no negation, no other tool named, no form marker, under 160 characters, a first
sentence no other tool shares.

### 7.3 `ReadResource` by name: no

- **Names are not unique** (decision 2 and §5.2): a read by name would have to refuse, pick one,
  or answer several — each a new behaviour for one call that already has an exact form.
- **The URI is the identity** in the contract; a read by name would add a second key every
  embedder store must answer (`IResourceStore.read` by name), breaking §8.
- The way to a named resource is short: `ListResources` → the entry whose name says it holds
  the object or part → its `uri` → `ReadResource { uri }`.

`ReadResource`'s answer gains `name` and `description` when present (it answers the reference
plus the text).

## 8. Back-compatibility

- **Embedder stores compile unchanged**: the new fields are optional on `ResourceInput` and
  `ResourceReference`; no new method. A typecheck file proves it (plan step 2).
- **Embedder stores work unchanged**: a store that drops the two fields answers references without
  them; the tools answer what the store answered, and the listing shows those resources unnamed.
- **An embedder store that calls `resourceInputProblem`** gets the name rule and the summed bound
  with it — the same as the shipped stores; it is the store's own domain check.
- **Records on disk**: a 26.5.x record (no `name`, no `description`) reads and lists unnamed. A
  record with a `name` or `description` that is not printable text is not a valid record (not
  available, skipped by a listing), as for any other malformed field. A 26.5.x server reading a
  26.6.0 record ignores the two fields (it reads named fields only); a record whose name and
  description pushed it past the older server's `recordMax` is skipped there — accepted, a
  downgrade case.
- **Model and scripts**: `WriteResource` / `ReadResource` answers keep every field they had and
  may gain two. `ListResources` entries lose `mime_type` (owner question 1); a script that read
  `mime_type` from a listing reads it with `ReadResource`.
- Scopes, policies, `connectionless`, `scriptResource`, the live-key port and the store's
  confinement are untouched.

## 9. The contract the script library will use (stated, implemented later)

The discovery script of the script library (a separate package task) writes, through
`mcp.call('WriteResource', …)`:

1. **One resource per object or part**, `kind: 'transfer'` (a session resource), `name` saying
   which object or part it holds — the library's convention, recommended
   `<TYPE> <OBJECT>` for an object and `<TYPE> <OBJECT> / <PART KIND> <PART>` for a part (the
   owner's example has this shape) — and `description` saying what the text is (a source part, an
   outline, a where-used result, the lines it covers).

   **Several granularities per unit (owner, 2026-12-11).** Each unit that is read gets a resource
   per level an analysis may need, so that an analysis takes exactly the piece it needs:
   - a method's implementation;
   - the method's interface (its definition or signature), separately;
   - a class's definition;
   - a FORM;
   - a function module's signature apart from its body;
   - and always the full code of each unit an analysis reads: the whole method, the whole event
     block (`START-OF-SELECTION`, `AT SELECTION-SCREEN`, …) and the whole procedure (FORM, function
     module), since an analysis needs the code itself, not only its interface.

   Part kinds in the name say which level a resource holds, for example `method`, `event`,
   `method interface`, `definition`, `form` and `fm signature`. The partial reads (the structure,
   then its parts) give these levels directly.

   **The graphs are their own named resources**, for example `<corpus> / dependency graph` and
   `<corpus> / call graph`. An impact analysis needs the graph alone (owner, 2026-12-11): it walks
   the graph's nodes and edges and reads no code.

   The exception is a dynamic call, whose target is known only at run time, not in the code:
   `CALL FUNCTION lv_name`, `CALL METHOD (lv_meth)`, `PERFORM (lv_form) IN PROGRAM (lv_prog)`,
   `SUBMIT (lv_report)`, `CREATE OBJECT … TYPE (lv_class)`. The graph cannot resolve such a call.
   Such links do not appear in the graph at all.

   What a script can do is detect the constructs that signal a dynamic call, and list them as a
   separate named resource: `<corpus> / dynamic call candidates`. Each entry carries:
   - the statement kind;
   - the name of the unit's code resource;
   - the line.

   The analysis then does not read every method. It sends only the listed units to an LLM, and
   only when the task really needs the dynamic links. That LLM may be the model itself or
   subagents, each analysing one unit's code. This does not save tokens, but it keeps each
   context small, so the context limit is never reached. The server runs no LLM; that is the
   consumer's.
2. **One corpus index resource**: `kind: 'transfer'`, `mime_type: 'application/json'`, `name`
   `<corpus> / index`, `description` naming the corpus; its text is
   `{ "resources": [ { "uri", "name", "description" } ] }` — the same keys as a `ListResources`
   entry, so the model reads one shape.
3. **A re-run** finds the previous corpus's resources in `ListResources` by their names (or
   through its previous index) and discards them (`DiscardResource`) before or after writing the new one — the library's choice; the
   server keeps both until then (names are not unique, nothing expires).
4. **A part larger than the bound** is the library's to split; the server refuses it
   `resource_too_large` as today.

The server guarantees: the name and description it is given are kept and answered as given;
`ListResources` answers every resource with them; nothing about a name is parsed or required to be
unique.

## 10. Testing

node:test, `node:assert/strict`, small data (a few characters of text; a bound exercised through
`resourceInputProblem(input, maxBytes)` with a small `maxBytes`, never a 4 MiB string), no time
bounds, no timers. Every new test is proven load-bearing by a deliberate break (each named in the
plan), watched red, reverted. Covered:

- the contract: the printable predicate (each refused class and the accepted ones), the summed
  bound, `recordMaxBytes` with the two fields at their worst, the outside-domain words;
- the typecheck: a store written against the 26.5.14 contract still implements `IResourceStore`;
- the standalone stores: memory and disk keep and answer both fields; restart reads them; a 26.5
  record reads unnamed; a malformed name on disk is not available;
- the tools: write/read/list answer the fields; an unnamed resource's listing has no `name` /
  `description` key; refused names store nothing; long and non-Latin names are kept; duplicate
  names give two URIs; `ListResources` takes no argument; `WriteScript`; an embedder store that
  ignores names; a script's `mcp.call` writes a named resource and finds it in the listing;
- the existing description, literal and search-metadata tests stay green with the new text.

## 11. Documentation and the 26.6.0 migration note

- `docs/user-guide/SCRIPT_RUNS.md` ("Resources for scripts"): the table's inputs and answers,
  a paragraph on names, descriptions and the summed bound, and the script example
  writing a named resource.
- `README.md` (:310-312): `WriteResource` with a name and description; `ListResources` shows
  each resource's name and description.
- `src/embeddable/docs/ARCHITECTURE.md`, "Script resources": the contract's two optional fields,
  `isPrintableResourceText`, the summed bound; and a **"Changed — resources: names and
  descriptions (26.6.0)"** entry beside the other 26.6.0 entries, with its **Migrating** list:
  - an embedder store: nothing required; to keep names, store `name` / `description` from the
    input and answer them in `write`, `read` and `list`; a store calling
    `resourceInputProblem` now also refuses a non-printable name or description and counts them
    in the bound;
  - code reading `ResourceReference`: two optional fields;
  - scripts and models: `ListResources` entries no longer carry `mime_type`;
  - operators: `--resource-max-mb` bounds text, name and description together.
- `docs/architecture/ARCHITECTURE.md` (:580 area): one line on stored names.
- `tools/tool-search.json`: `ListResources` and `WriteResource` keywords for names
  (`resource name`, `resource description`, `named resource`).
- `CHANGELOG.md`: the 26.6.0 entry is written at the release, dated the release day.
- `docs/user-guide/AVAILABLE_TOOLS*.md` are generated and list no resource tool today; checked,
  not edited.

## 12. Out of scope

- The script library and its discovery script (their own task).
- A write time, an expiry, a count or a page size.
- A `ListResources` filter (the owner's decision, §7.2); reading by name; renaming a resource;
  uniqueness of names.
- Any change of the URI, the scopes, the store's confinement or the access policy.
