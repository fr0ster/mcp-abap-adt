# Handler Registration System with Dependency Injection

This module provides a flexible system for registering MCP tool handlers through Dependency Injection, allowing handlers to be organized into groups and selectively injected based on requirements.

## Architecture

### Core Components

1. **`IHandlerGroup`** - Interface for a group of handlers
2. **`IHandlersRegistry`** - Interface for handlers registry
3. **`BaseHandlerGroup`** - Base class providing common functionality for handler groups
4. **`CompositeHandlersRegistry`** - Registry implementation that accepts multiple handler groups via DI

### Handler Groups

Handlers are organized into logical groups:
- **`ReadOnlyHandlersGroup`** - All read-only handlers (get operations), but the data tools
- **`DataHandlersGroup`** - The data tools, `GetSqlQuery` and `GetTableContents`: opt-in. No other
  group serves them; add this group only when serving them is the customer's decision (SAP API
  Policy FAQ v1.3, June 2026, Q33, says ADT APIs are not intended for reading application tables,
  exporting business data or running SQL against SAP systems). The compact form, `HandlerGetData`,
  is `CompactDataHandlersGroup`'s (`@mcp-abap-adt/compact-readonly-entries`)
- Additional groups can be created (HighLevel, LowLevel, System, Search, etc.)

## Usage Examples

### Basic Usage: Register All Handlers

```typescript
import { CompositeHandlersRegistry } from "./handlers/index.js";
import { ReadOnlyHandlersGroup } from "./handlers/groups/index.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

// Create handler groups
const readonlyGroup = new ReadOnlyHandlersGroup();
// const highLevelGroup = new HighLevelHandlersGroup();
// const lowLevelGroup = new LowLevelHandlersGroup();

// Create registry with groups
const handlersRegistry = new CompositeHandlersRegistry([
  readonlyGroup,
  // highLevelGroup,
  // lowLevelGroup,
]);

// Register all tools on MCP server
const mcpServer = new McpServer({ name: "mcp-abap-adt", version: "1.0.0" });
handlersRegistry.registerAllTools(mcpServer);
```

### Prompts on a plain registration

`registerAllTools(server)` registers no MCP prompt. `registerAbapPrompts(server, registry)`
(`@mcp-abap-adt/lib/prompts`) registers the nine prompts (`create`, `get`, `update`, `delete`,
`activate`, `check`, `unit_test`, `where_used`, `transport`) for the tools the registry lists on
the kind its groups state:

```typescript
import { registerAbapPrompts } from "@mcp-abap-adt/lib/prompts";

handlersRegistry.registerAllTools(mcpServer);
registerAbapPrompts(mcpServer, handlersRegistry);
```

`BaseMcpServer` registers them itself after its tools when given `toolPrompts: true` (default
`false` since 26.6.0, our binaries' `--tool-prompts`); `prompts: false` turns every prompt off.

### Which variant a plain registration lists

`registerAllTools(mcpServer)` (and `registerTool`) on a plain SDK `McpServer` lists the
variant the groups' context states — `systemType` in the `HandlerContext` the groups are
built with, `HandlerExporter`'s `systemType` option. It is the rule a server instance
(`BaseMcpServer`) applies: a tool the variant's ADT type table does not serve, or whose
`available_in` leaves the environment out, is not listed; the others carry that variant's
description and schema, and their search `_meta` (`mcp-abap-adt/search`) names only the members
the variant offers. Its calls run on the same variant. `SAP_SYSTEM_TYPE` is not read on this
path, for the listing or for a call: an embedded library takes no configuration from the
environment.

```typescript
const registry = new HandlerExporter({ systemType: "cloud" }).createRegistry();
registry.registerAllTools(mcpServer); // the cloud tools, schemas and descriptions
```

The exporter's groups are built on a context with no connection: listed this way, their calls
have none to run on. `exporter.registerOnServer(mcpServer, connectionProvider)` lists the same
tools through the same code and runs each call on the connection the provider returns for it
(see [the Handler Exporter guide](../../../docs/architecture/HANDLER_EXPORTER.md)).

With no `systemType` stated, every definition is listed as it is (the on-premise description and
schema, every member in the search `_meta`), and every call that would reach a system is refused
`system_type_required` before anything is sent, whatever `SAP_SYSTEM_TYPE` says.

Groups that state different variants are refused at registration, before anything is registered:
the error names each group and the variant it states (`none` for a group that states none).
`registerAllTools` and `registerTool` take only one variant stated by every group, or none stated
by any (the definitions as they are); one group stating a variant beside another stating none is
refused.

`registerTool(server, entry)` registers a tool of one of the registry's groups through that
group's path, as `registerAllTools` registers it: the entry's call with the group's context, on
the stated variant. A tool no group of the registry holds (by its definition's name) is refused at
registration: its call would have no context to run on.

### How a tool is listed, and what its terse answer writes

`listedTool(definition, environment)` (`@mcp-abap-adt/lib/handlers`, with its type `ListedTool`)
is the rule both registration paths apply: on a stated environment it answers the description,
`inputSchema`, `outputSchema` and search `_meta` the tool is listed with, or `listed: false` with
the reason (`not-served`: the variant's ADT type table serves nothing it needs;
`not-available`: its `available_in` leaves the environment out). With `environment` undefined the
definition is answered as it is. A consumer that lists tools itself calls it rather than combining
the internal projections.

A tool whose terse answer is a listing declares it on its definition: `toolDefinition.listing`
(`ToolListing`), passed on by `listedTool` and the same on every variant. It is plain, immutable
data, with no function, projected from the schemas and head shapes the tool's writer is given:
each listing has one declaration (its head shapes, lists, tree root and fixed lines) that both its
writer and its `listing` are made from. A rows list written at a depth (below a tree's root row, a
tree row or a bullet) is declared `tree`. The data is frozen.

What the type checker enforces, in the normal `tsc` step:

- the writers (`writeListing`, `writeEmpty`, and `findingsText` for ATC) take only a declaration a
  tool's listing holds: the listing made by `toolListing` / `listingModes` keeps what it was
  projected from, branded, under the non-enumerable key `[declared]`, and each handler writes from
  its definition's `listing[declared]`; an unbranded declaration or a hand-built object does not
  compile;
- a head line the declaration does not name does not compile (labels inferred from the
  declaration); a section or part declared to open with a head (`opensWith`) writes it first; a part
  of a list of parts by kind is made for its kind and covers every list of its arm;
- a declaration that depends on a value of the call (a selection's columns) is a `family`: its
  heads and fixed lines are given once, and only its lists are built per value (one type for every
  value); the listing is projected for a stated value;
- a medium answer written by the listing writer from a declaration no listing states is
  `writeMediumListing`'s, and it, and every wrapper of it, is refused where a terse answer is due.

What tests cover instead: that each mode is selected by the argument values that select it, that a
recorded terse answer is what its selected mode declares (head order, header, row widths, a named
part head's value against its kind). Deliberate bypasses of the types are not guarded: spreading a
branded declaration or a bound schema and replacing parts of it, explicit type arguments to a
writer, or a listing made with `toolListing` and attached to no tool.

- `modes`: one `ListingMode` per listing the tool writes, each with `when`, the arguments that
  select it (`{ argument, equals }` for a value, where an argument left out holds the value it
  defaults to at the terse level; `{ argument, given }` for whether the call passes it at all;
  `{ argument, stated }` for whether it holds a value: a non-empty list or a string that is not
  blank; every selector holds; an `equals` selector states its `default`, the value an omitted
  argument holds), and `listing`, a `TerseListing`. For any call, exactly one mode's
  selectors hold where the call's terse answer is a listing (held by tests). A tool with one listing has one mode with no
  selector.
- `TerseListing`: `heads` (each `# label value` line it may open with: `label`, `about`, and
  `opens` on the head every section or part opens with), `title`, `end` and `empty` (fixed lines,
  where it writes them), `root` (a tree's root row's columns) and `lists`.
- `ListingList`, by `kind`: `rows` / `node` (`columns`, each with what its cell tells and, for a
  cell written only for some items, `when` saying for which; `header`: whether the columns' names
  are written `always`, only `when-rows`, or `none`; `heading`, the head line written before the
  list, with its `value` where fixed, such as `# list overwrite`; `groups`, each group line's
  `label`, what it names (`about`), its `mode` — `run`, a line wherever the value differs from the
  row before, or `gathered`, one line per value with every row of it under it — and `unless`, for
  which rows no line is written; whether a tree; the kinds of item left out; each item's own
  `lists`; `columnsFrom` where each answer names its columns), `marks` / `whole-marks` (one
  `# mark` line per item), `heads` (head lines as items, with the ones an item may be), `omitted`,
  `bullets`, `within`, `sections` (the head lines a section may open with, then its lists),
  `parts` (the head lines a part opens with, then its own `listing`), `kinds` (each kind of item
  and how it is written: a row, a mark, a section with its head lines, or a part with its head
  lines and its own `listing` — a list of parts by kind, each part written by its own kind's
  listing, and `named`, the head whose value is an item's kind), and `repeat`: a list written as
  the enclosing list it `repeats` (a tree's children), so the data is finite.

A compact tool carries the listing of each tool it routes to, with the routing argument's value
(`action`, `part`, `object_type`) before the target's own selectors. `listing` is library
metadata: no server lists it (`tools/list`), and no description states it.

The step answer types are exported as types beside it: `StepResponse<T>` (`StepSuccess<T>` or
`IAdtFailure<StepError>`), `StepSuccess` and `StepError` (the ADT error with the step it arose at,
its `cleanup` and `stillInactive`).

### Selective Handler Registration

```typescript
// For a read-only server (e.g., public API)
const readonlyRegistry = new CompositeHandlersRegistry([
  new ReadOnlyHandlersGroup(),
]);

// For a full-featured server
const fullRegistry = new CompositeHandlersRegistry([
  new ReadOnlyHandlersGroup(),
  new HighLevelHandlersGroup(),
  new LowLevelHandlersGroup(),
]);

// For a development server with all features
const devRegistry = new CompositeHandlersRegistry([
  new ReadOnlyHandlersGroup(),
  new HighLevelHandlersGroup(),
  new LowLevelHandlersGroup(),
  new SystemHandlersGroup(),
  new SearchHandlersGroup(),
]);
```

### Dynamic Handler Group Management

```typescript
const registry = new CompositeHandlersRegistry();

// Add groups dynamically
registry.addHandlerGroup(new ReadOnlyHandlersGroup());
registry.addHandlerGroup(new HighLevelHandlersGroup());

// Register all tools
registry.registerAllTools(mcpServer);

// Remove a group if needed
registry.removeHandlerGroup("HighLevelHandlers");

// Get information about registered groups
console.log(registry.getHandlerGroupNames()); // ["ReadOnlyHandlers", "HighLevelHandlers"]
console.log(registry.getRegisteredTools()); // Array of tool names
```

### Creating Custom Handler Groups

```typescript
import * as z from "zod";
import { BaseHandlerGroup } from "./handlers/base/BaseHandlerGroup.js";
import { defineTool, type HandlerEntry } from "./handlers/interfaces.js";

export class CustomHandlersGroup extends BaseHandlerGroup {
  protected groupName = "CustomHandlers";

  getHandlers(): HandlerEntry[] {
    return [
      defineTool(
        {
          name: "MyCustomTool",
          description: "Description of my custom tool",
          inputSchema: z.object({
            param1: z.string().describe("The first parameter."),
          }),
        },
        // context: the call's HandlerContext; args: { param1: string }
        async (context, args) => {
          return { content: [{ type: "text", text: `Result for ${args.param1}` }] };
        },
      ),
    ];
  }
}
```

`defineTool` types the handler by the schema; the entry's `call(context, args)` parses the
arguments with it before the handler runs, and refuses, naming each issue, what does not parse.

## Benefits

1. **Flexibility**: Inject only the handler groups you need
2. **Modularity**: Handlers are organized into logical groups
3. **Testability**: Easy to mock handler groups in tests
4. **Maintainability**: Clear separation of concerns
5. **Scalability**: Easy to add new handler groups without modifying existing code

## Integration with Server Architecture

The `CompositeHandlersRegistry` implements `IHandlersRegistry` and can be injected into the `McpServer` class:

```typescript
class McpServer {
  constructor(
    private handlersRegistry: IHandlersRegistry, // Injected
    // ... other dependencies
  ) {
    // Initialize protocol handler with registry
    this.protocolHandler.initialize(this.handlersRegistry, this.mcpServer);
  }
}
```

## Future Enhancements

- Create additional handler groups (HighLevel, LowLevel, System, Search)
- Support for handler group plugins
- Handler group validation and conflict detection
- Performance metrics per handler group

## Structured answers

A tool may declare an optional Zod 4 object `outputSchema` beside its input schema. A variant may override it. The root (`@mcp-abap-adt/lib`) and handlers (`@mcp-abap-adt/lib/handlers`) exports
provide shared answer schemas, `answerArm`, `answerEnvelope`, `outputJsonSchema`
(output-side draft-7), `scriptEligible` (existing script-call eligibility, not
changed by the output contract), and paired projection helpers. Inspect
`entry.toolDefinition.outputSchema` on a public handler entry; if present,
`outputJsonSchema(schema)` produces the JSON Schema without private dist imports. Direct entries and script calls retain `structuredContent` independently of MCP delivery.

Use `projectedAnswer` or `answerWithStructure` with two projections of the same typed reading; never derive records from serialized content. A tool that takes `detail` passes `structureAt(level, typed)`: the seam answers the terse text as `{ kind: "answer", detail: "terse", data: { text } }` (`TerseTextArm`), the medium text's answer as `{ kind: "answer", detail: "medium", data }` (`MediumTextArm`, its JSON value), and calls `typed` only at `full` and `raw`, so the structured channel follows `detail` like the text — never a typed record beside a text that does not carry it. A tool that takes no `detail` and always answers its terse text passes `TERSE_TEXT`. `terseFollowsDetail.test.ts` walks every structured tool at every level it takes: structured content no larger than 1.2 times its text plus 512 bytes, no `kind: "unstructured"` stub, and a route with no structured form answering its text alone. `typedFailurePayload` retrieves a safe failure's original payload and `itemError` / `structuredFailure` construct the error arm. Uncoded plain failures use `read_failed`. The frame alone does not project individual ADT tools.
Success is `{ answer: { kind: "answer", data: ... } }`; raw-capable tools have
a `kind: "raw"` arm for original document text or ordered wire responses.
Whole-call failures keep `isError: true` with `kind: "error"` and typed errors;
partial failures remain in the success data's errors with target indices as
applicable. SDK failures before the callback may remain content-only. Use the
[record and total semantics](../../../docs/user-guide/AVAILABLE_TOOLS.md#structured-answers)
for listings rather than interpreting rendered text.

For plain registration pass `{ structuredContent: true }` to the registry or group; for `HandlerExporter.registerOnServer` use the exporter's constructor option. A registry passed to an embeddable server uses that server's option; on a server of the core family the tools of a composite registry (such as `HandlerExporter.createRegistry()`) are listed with no output schema (26.6.0), their structured answers sent unlisted, while a registry that registers its own tools (`registerAllTools`) lists them as it registers them. All default to false. With delivery off neither the standard output schema nor structured content is exposed through MCP. With it on, the SDK validates the paired schema and successful answer. Recorded and background acknowledgments have explicit arms; retrieval tools retain associated structured results without changing legacy text.

The compact read contracts add an `operation` literal to the inner answer. It
is the action for `HandlerSearch`, the dispatched member and part (such as
`TABLE.source`) or address part for `HandlerRead`, and `targets`, `kinds`,
`parts` or `index` for its parts `outline` and `elements`. A route outside the structured
migration answers its text alone, with no `structuredContent` — never a stub
in place of the text, since a client that shows `structuredContent` instead
of the text (Claude Code does) would show the stub. A tool that declares an
output schema must send structured content on every success, so a compact
tool serving such a route declares none (`compactSchema` answers undefined:
today `HandlerRead` and `HandlerSearch`); where its served routes are all
structured, `HandlerRead`'s union is narrowed with them. A background or recording acknowledgment retains its own
kind and payload; the completed read carries the operation.
