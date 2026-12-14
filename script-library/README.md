# @mcp-abap-adt/script-library

The **script library** of the MCP ABAP ADT server: ready scripts under
`mcp-abap://library/<group>/<name>.js` and one catalog per group under `mcp-abap://library/<group>`.
The model runs a library script by its URI (`RunScript({ script_uri, args })`; `HandlerScriptRun` on
the compact binaries), so the script's code never enters its context. The package is one resource
provider (`ResourceProvider` of [`@mcp-abap-adt/lib`](https://www.npmjs.com/package/@mcp-abap-adt/lib));
a host registers it on its server, and an application embedding lib registers it to serve the
library too. An embedder that does not want the library does not register it.

```ts
import { scriptLibraryProvider } from '@mcp-abap-adt/script-library';
import { HandlerExporter } from '@mcp-abap-adt/lib/handlers';

// `resourceProviders` of a BaseMcpServer subclass or of HandlerExporter.
const exporter = new HandlerExporter({
  // … the exporter's options
  resourceProviders: [scriptLibraryProvider()],
});
```

`scriptLibraryProvider()` serves the shipped scripts; `scriptLibraryProvider({ scripts, useTexts })`
serves others (`LibraryScript[]`, and a `UseText` per group from `parseUse`).

## What it serves

| URI | Kind | What it holds |
|---|---|---|
| `mcp-abap://library/<group>` | `catalog` | The group's catalog: its use text and, for each script this server lets the caller run, its URI, summary, args, result, the tools it calls and an example run. |
| `mcp-abap://library/<group>/<name>.js` | `script` | The script's code, in the server's set. |

`ListResources` lists the catalogs only, never a script: `ListResources({ query: "library" })`
finds them. The server's instructions carry one line of this provider: "`ListResources` with query
`library` lists the script library groups this server offers."

Everything is decided from the server's `ProviderView` when it is asked:

- **The set.** A script exists in a core and a compact version (`scripts/<group>/core/` and
  `scripts/<group>/compact/`). A server is served the version of its own set — core and tiny take
  core, compact takes compact — under the one URI, so the model sees one URI per script.
- **Visible.** A script is visible when every tool its header names in `@calls` is a tool scripts
  may call on this server (`view.scriptTools`), and when it can be run by its URI: by the model
  (`uriRunnable(view, 'model')`) or by a script (`uriRunnable(view, 'script')`). `@calls` names
  tools only. A value the access configuration denies (an object type, an action) is refused at the
  call, and the script ends with that error; the catalog does not check values.
- **Hidden.** A hidden script is not in its catalog — neither its block nor its use section — and
  reading or running it by its URI answers `resource_not_available`, from the model and from a
  script. A catalog with no visible script is neither listed nor read. A script's run of any URI
  beyond the server's nesting depth is refused `script_nesting_depth` before anything is read, so
  that answer says nothing about the URI either.
- **The example** is the shallowest run the view allows: the model's own run
  (`RunScript({ script_uri, args })`, `HandlerScriptRun` on compact) where the model can run it by
  its URI; else one level deep, a script running it (`mcp.call('RunScript', { script_uri, args })`).
  Never deeper. The args name each of the script's required args, not its optional ones
  (`[name]`), with no value filled in. A script reads the run's bound of calls in flight from
  `mcp.parallelCalls` and spreads its calls over session keys `0 … mcp.parallelCalls - 1`; it
  takes no argument for it.

## What a script answers

A library script keeps what it reads and finds out of the model's context: it stores its results
in session resources (`WriteResource`), so its result is handed over THROUGH RESOURCES, and answers only

- `stored_in`: one sentence saying so, "Stored in N resources of this session; read <URI> first." (a workaround's `stored` is its count of units);
- `resources`: each resource it wrote, `{ uri, holds }`, `holds` one line saying what it holds;
- `next`: the steps that read on, each `{ read: <uri>, for }` (a resource to read) or
  `{ run: <script URI>, args, for }` (a library script to run, its arguments ready, a value in
  angle brackets the caller's), `for` one line saying what the step gives;
- the data the next step needs, and nothing else: counts, the URIs a chain passes on (`index_uri`,
  `graph_uri`, …), the route a workaround took and its helper class. What a script read, object
  by object, is in its resources, not in the answer: the corpus writes a small overview (each
  object by role with the URI of its own resource) beside its full index, so none is read again
  by hand and no index is read whole to find one object.

There is no size limit of ours, but the store has one per resource (the server operator's
`--resource-max-mb`): a result that can grow with what it reads is split by its natural unit (a
job, a log, a document, an object, a request, a version) into resources of their own, listed in an
index, so a broad read is not refused whole. A unit the store refuses alone is named in the answer
with the store's words, and the rest is stored. The library's unit tests
check every run of a shipped script against this contract (`answerContractRefusal`,
`src/__tests__/quickjsRun.ts`).

## The header

Every script starts with a `/** … */` block whose `@` lines describe it. They are read by plain
code, and `parseHeader(code)` returns the header or the tags it misses.

```js
/**
 * @summary Reads a package's objects and writes one resource per unit.
 * @arg package string The package to read
 * @returns The URI of the index resource and the counts.
 * @calls GetPackageContents
 * @calls ReadResource
 * @set core
 * @group analytics
 */
```

| Tag | |
|---|---|
| `@summary` | What the script answers. Required. |
| `@arg <name> <type> <description>` | One per arg; none is fine. `[name]` marks an optional arg: the catalog says so, and its example run leaves it out. |
| `@returns` | What the script returns. Required. |
| `@calls <tool>` | One per tool the script calls; a tool name only. Required, at least one plain. `[tool]` marks a tool the script calls only where it is served and does without elsewhere: the catalog does not hide the script for it, and names it where it is served. |
| `@set core\|compact` | The set of tools the script is written for. Required. |
| `@group` | The group it belongs to. Required. |

A line that is not a tag continues the `@summary`, `@returns` or `@arg` above it. The `@set` and
`@group` must be the script's directories (`scripts/<group>/<set>/`): `npm run library:generate`
refuses a script whose header says otherwise, naming its file.

## `USE.md`

Each group has a handwritten `scripts/<group>/USE.md`, its catalog's text:

- **an intro** before the first heading, which names no script;
- **one section per script**, headed `## <name>`: what it answers and when to use it, its args with
  an example, what it returns, and what it writes to resources. It describes only that script;
- **composition sections**, headed `## composition: <name>, <name>…`: how the named scripts combine,
  in which order and what passes between them. They are rendered after the single ones.

A section is rendered only when every script it names is visible. A `## ` line inside a fenced code
block (`` ``` `` or `~~~`, closed by a run of the same character at least as long) is not a heading.

## Adding a script

A script is added by pull request:

1. Write `scripts/<group>/core/<name>.js` and `scripts/<group>/compact/<name>.js`, each with a
   complete header; the compact one calls the compact tools.
2. Add its section to `scripts/<group>/USE.md` (and a composition section where it combines with
   others).
3. Run `npm run library:generate` at the repository root. It writes `src/shipped.ts`, the shipped
   scripts and use texts as string constants, from `scripts/` (`tools/generate.mjs`, plain Node).
   Commit `shipped.ts` with the sources: nothing generates it during a build, and a test fails when
   it differs from `scripts/`.

What a script does is its author's responsibility: the server runs it as written.

## Requirements

Node 22 or later. `@mcp-abap-adt/lib` is a peer dependency: the provider contract and the view are
lib's.

## License

Apache-2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
