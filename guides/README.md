# @mcp-abap-adt/guides

The **guides** of the MCP ABAP ADT server: read-only resources under `mcp-abap://guide/` that tell
the model how to do a typical task, how to work with the tools of an object class, and how a script
does what no tool does — naming only the tools, guides and library scripts this server serves. The package is one resource provider (`ResourceProvider` of
[`@mcp-abap-adt/lib`](https://www.npmjs.com/package/@mcp-abap-adt/lib)); a host registers it on its
server, and an application embedding lib registers it to serve the guides too.

```ts
import { guidesProvider } from '@mcp-abap-adt/guides';
import { HandlerExporter } from '@mcp-abap-adt/lib/handlers';
import { scriptLibraryProvider } from '@mcp-abap-adt/script-library';

// `resourceProviders` of a BaseMcpServer subclass or of HandlerExporter.
const library = scriptLibraryProvider();
const exporter = new HandlerExporter({
  // … the exporter's options
  resourceProviders: [guidesProvider({ library }), library],
});
```

`guidesProvider({ library })` takes the script library the host registers beside it (any
`ResourceProvider`): a page names a library script, and the index a catalog, only where that
provider serves it. Without it, no library is named.

The model reads a guide as it reads any resource (`ReadResource`, or the protocol's
`resources/read`), and finds them through `ListResources` or `mcp-abap://guide/index`. The
server's instructions link the guide index, the script hint where served, and the client hints.
Read the hint for your own client.

## What it serves

| URI | What it holds |
|---|---|
| `mcp-abap://guide/index` | Every layer's served guides, one line each, under its layer, and the library's catalogs. |
| `mcp-abap://guide/scripts` | The script hint: scripts first, one per step, data through resources. |
| `mcp-abap://guide/reading-much` | Reading much code or many objects: which way fits — outline and parts, where-used lines, an envelope or batch, a script — and what costs without use. The prompts whose task reads that much name it. |
| `mcp-abap://guide/tool-search` | Each allowed tool's search keywords and semantic text. |
| `mcp-abap://guide/clients/<name>` | Client hints for `codex`, `claude-code` and `antigravity`. Each page is served to every client. |
| `mcp-abap://guide/tools/<group>` | A tool hint, one per object class, the same groups on every server kind: `class-interface`, `program-include`, `function`, `cds`, `ddic`, `rap`, `package`, `transport`, `search`, `debugger`, `runtime-trace`, `scripts-resources`. |
| `mcp-abap://guide/workaround/<name>` | What no tool does but a script can: `helper-class`, `run-sequence`, `customizing`, `logs`, `texts`, `field-catalog`, `transport-keys`, `version-history`, `class-enhancement`. |

No layer repeats another. A **tool hint** is a short handwritten text (one for the core names, one
for compact) giving the method for that object class, no order of calls, then the tools this
server allows for it: an advice line (what it answers and how large) where there is something to
add, the name alone where there is none. A **workaround** is a helper class that calls standard function modules, and exists only where the handler code offers no tool
for the work; a table read is a tool, named in the data hints.

The words are finished pieces — every page, step, tool card, example and prompt, for the core names
and for the compact ones — generated from the tables below by `npm run pieces:generate`, which
`npm run build` runs before it compiles, into `src/guidePieces.ts`. That file is committed; after a change of a
table generate it again, or `guidePieces.test.ts` fails. A server picks from the pieces, and puts a
page together when it is read. What it picks is decided from its `ProviderView`: the tools the model
and a script may call, as registered — their descriptions and input schemas already lack what the
access configuration denies. The guides add no check of their own:

- a denied tool is neither listed nor described;
- a tool only a script reaches is shown with its call, `mcp.call('<name>', { <required args> })`;
- on compact, a group lists each `Handler*` tool with the group's values of the dispatch field its
  entry restricts (`object_type`, or `HandlerSystem`'s `action`), its other dispatch fields whole,
  each read from its registered schema, the model's from the model's tools and a script's from the
  script's; an entry with none of its values left counts as absent; a compact tool shows its values
  and an example, not its description;
- an example is the first of `COMPACT_EXAMPLES` (verified least arguments per route) whose route
  the caller's registered schema still offers; with none, no example; beside it, each of
  `COMPACT_UNIT_EXAMPLES` (`HandlerRead` part `elements`'s `read` and `list`, verified the same way) whose route
  and values the schema offers, as a `By name` line;
- a workaround names a tool, a value, a hint, a workaround or a library script only
  where it is served; a step that needs one that is not is left out whole, and a page whose
  requirements are not served is neither listed nor read; a compact value counts where the
  registered schema offers it, in its `enum` or as its `const`;
- the fixed words (the index, the `scripts` guide) name a tool, a debugger operation or a run by URI
  only where the caller's tools offer it;
- a guide with nothing left is neither listed nor read.

## The prompts

`ResourceProvider.prompts` offers one prompt per use case (`<profile>-<use case>`: the goal, the values given and the
profile, rendered by lib's `promptText`), the four that have a document of the user's own written (`tiny-write-…`, under every profile), one per workaround, and the ones that run a library script. A use case's
prompt is listed where its profile is in use or the model can switch to it, and where a tool its goal needs is served under its profile
(`onlyWith`).

## The profiles

`shippedProfiles(view)` answers the profiles of a set, one per kind of work. The tools of a reading profile are
declared (`src/coreProfiles.ts`, `src/compactProfiles.ts`); those of `development` are made, on core, from its
use cases (`src/useCases/`: a goal with the calls that reach it, on core and on compact) and clusters
(`src/clusters/`: tools of no use apart, such as a lock with its write, check and activation). A call that reaches into
the work of another profile names it (`profile`): it grants its own profile nothing, and its prompt asks for the
switch at that step. A mark never names `development`: a read has a reading profile, and the type of `profile` holds
no other. `npm run
pieces:generate` writes them into `src/profilePieces.ts`, which is committed; `useCaseProfiles.test.ts`
fails when it differs. A server picks from them what its set serves. The generator stops, naming what to
correct, where a use case calls a tool its profile does not hold and names no other profile, where the profile a
call names does not hold the tool, where a use case calls a tool its family has not, or that a kind of system does not serve and the call
does not say so; where a tool is in no cluster and not listed as standing alone; where a transport, a kind of
system or a set leaves a profile a part of a cluster; where an example names an ADT code its profile
does not open; and where a profile but `debug` would change a debug variable or end the debugged
program, itself or by a script. It lists the members no use case calls. With the variable `CI`
set it writes nothing and ends with the name of a file that is not current.

## The tables

`TOOL_GROUPS` and `TOOL_HINTS` (group → title, summary, core and compact texts),
`CORE_GROUP_TOOLS` (group → tools; a tool may be in several groups), `COMPACT_GROUP_TOOLS` (group →
`{ tool }` or `{ tool, field, values }`), `COMPACT_EXAMPLES` and `COMPACT_UNIT_EXAMPLES` (tool → examples, each checked by a test
against the tool's registered schema on every variant offering its route), and `WORKAROUNDS` (pages of steps and their links) are exported. Tests hold them to lib's
tool sets: every tool they name is served by a set of its kind, every tool of every set — the
resource, run and session tools included — is in some group, every value of a field a compact entry
restricts is in some group, and every link a page names is served where the page names it.

Beside the links a guide page uses, three serve the prompts: `{ kind: 'onprem' | 'cloud' }`, served
where the server states that system kind (`view.systemKind`; nowhere where it states none);
`{ caller: 'model' | 'script', link }`, `link` with its tools checked against that caller's tools
alone; and a tool link's `compactPart`, served where the compact tool's `part` enum lists that part
(or the enum of `compactField`, the granular reads' `HandlerRead` `elements` `list` and `read`, which
pages name).
None is named. A guide page states no caller: a tool counts as served where the model or a script
may call it (`servedTool(view, names, caller?)`).

## Requirements

Node 22 or later. `@mcp-abap-adt/lib` is a peer dependency: the provider contract and the view are
lib's.

## License

Apache-2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
