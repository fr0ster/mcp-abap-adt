# @mcp-abap-adt/guides

The **guides** of the MCP ABAP ADT server: read-only resources under `mcp-abap://guide/` that tell
the model what to call for a piece of work, in which order, and which tools this server allows for
it. The package is one resource provider (`ResourceProvider` of
[`@mcp-abap-adt/lib`](https://www.npmjs.com/package/@mcp-abap-adt/lib)); a host registers it on its
server, and an application embedding lib registers it to serve the guides too.

```ts
import { guidesProvider } from '@mcp-abap-adt/guides';
import { HandlerExporter } from '@mcp-abap-adt/lib/handlers';

// `resourceProviders` of a BaseMcpServer subclass or of HandlerExporter.
const exporter = new HandlerExporter({
  // … the exporter's options
  resourceProviders: [guidesProvider()],
});
```

The model reads a guide as it reads any resource (`ReadResource`, or the protocol's
`resources/read`), and finds them through `ListResources` or `mcp-abap://guide/index`. The
server's instructions carry two lines of this provider (`instructionLines`): where the index is, and
that the `scripts` guide names the way to work.

## What it serves

| URI | What it holds |
|---|---|
| `mcp-abap://guide/index` | The guides this server serves, one line each. |
| `mcp-abap://guide/scripts` | The script hint: scripts first, one per step, data through resources. |
| `mcp-abap://guide/tool-search` | Each allowed tool's search keywords and semantic text. |
| `mcp-abap://guide/<class>` | Core and tiny, one per object class: `class-interface`, `program-include`, `function`, `cds`, `ddic`, `rap`, `package`, `transport`, `search`, `debugger`, `runtime-trace`, `scripts-resources`. |
| `mcp-abap://guide/<operation>` | Compact, one per operation: `read`, `change`, `create-delete`, `check-test`, `search`, `transport`, `debugger`, `runtime-trace`, `scripts-resources`. |

Every guide is a short handwritten text, then a list computed from the server's `ProviderView` when
it is read: the tools the model and a script may call, as registered — their descriptions and input
schemas already lack what the access configuration denies. A guide adds no check of its own:

- a denied tool is neither listed nor described;
- a tool only a script reaches is shown with its call, `mcp.call('<name>', { <required args> })`;
- on compact, a tool's dispatch values (`object_type`, `action`, `operation`, `target_type`) come
  from its registered schema, the model's from the model's tools and a script's from the script's;
  an entry restricted to some values (`HandlerSystem` in `search`) with none of them left counts as
  absent; a compact tool shows its values and an example, not its description;
- an example is the first of `COMPACT_EXAMPLES` (verified least arguments per route) whose route
  the caller's registered schema still offers; with none, no example;
- the fixed words (the index, the `scripts` guide) name a tool, a debugger operation or a run by URI
  only where the caller's tools offer it;
- a guide with nothing left is neither listed nor read.

## The tables

`CORE_CLASSES` (guide → tools; a tool may be in several classes), `COMPACT_OPERATIONS` (guide →
`{ tool, values? }`), `COMPACT_EXAMPLES` (tool → examples, each checked by a test against the
tool's registered schema on every variant offering its route) and `COMPACT_PARTICULARS` (guide → `{ objectClass, note }`, the table after a
compact guide's list) are exported. A test holds them to lib's tool sets: every tool they name is
served by a set of its kind, and every tool of every set — the resource, run and session tools
included — is in some class or operation.

## Requirements

Node 22 or later. `@mcp-abap-adt/lib` is a peer dependency: the provider contract and the view are
lib's.

## License

Apache-2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
