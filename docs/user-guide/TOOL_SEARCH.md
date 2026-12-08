# Tool search: three texts per tool

A client that does not hand every tool to the model picks a few by search
first: lexical (BM25), vector (embeddings), or both. The methods do not
match the same words, so every tool the server lists carries three texts, and
a client indexes the one its search uses:

| Text | Where it is | For |
|---|---|---|
| `description` | `tools/list`, each tool's `description` | the model's choice among the tools it is given: what the tool does on what its parameters name, its parameters and its result |
| `keywords` | `tools/list`, each tool's `_meta["mcp-abap-adt/search"].keywords` | lexical search (BM25): the terms, synonyms and object kinds users ask with — `CDS view`, `BAPI`, `where used`, `short dump`, `SE16` |
| `semantic` | `tools/list`, each tool's `_meta["mcp-abap-adt/search"].semantic` | vector search: one or two natural sentences of what a user wants when this tool is the answer |

A client that knows none of this reads `description`, as before.

## Reading them

Over MCP, each tool of `tools/list` carries:

```json
{
  "name": "GetDdl",
  "description": "[read-only] Reads the CDS view (or classic DDL view) named by ddl_name in one request: …",
  "inputSchema": { "…": "…" },
  "_meta": {
    "mcp-abap-adt/search": {
      "keywords": ["read", "show", "…", "CDS view", "DDL source", "DDLS", "…"],
      "semantic": "Show the DDL source of a CDS view: its fields, associations, joins and annotations."
    }
  }
}
```

An embedder of `@mcp-abap-adt/lib` reads them without a server, from the
subpath `@mcp-abap-adt/lib/tool-search`:

```ts
import {
  TOOL_SEARCH_META_KEY, // 'mcp-abap-adt/search'
  toolSearchText, // (name, offered?) => { keywords, semantic } | undefined
  toolSearchTexts, // () => ReadonlyMap<name, { keywords, semantic }>
} from '@mcp-abap-adt/lib/tool-search';
```

The table is `tools/tool-search.json` in the package: one entry per tool of
every set (the full set, the `-ro` sets and the compact sets).

## Texts per system type

A compact tool whose `object_type` (or `target_type`) picks the object offers
on each system type the members that type's ADT table serves (ABAP cloud: no
`PROGRAM`, no `INCLUDE` for a write). Its search texts follow its enum: a
server declared `SAP_SYSTEM_TYPE=cloud` lists `HandlerCreate` without the
keywords `program` and `report`, and its semantic sentence without
`program`. On premise, and with no system type declared, the texts are the
table's own.

In the table such an entry groups, under `members`, the keywords that name
each member, and may write its `semantic` as a list of items, each naming its
member:

```json
"HandlerProfileRun": {
  "keywords": ["run class", "run program", "execute report", "…"],
  "semantic": {
    "before": "Run an ABAP ",
    "items": [
      { "member": "CLASS", "text": "class" },
      { "member": "PROGRAM", "text": "program" }
    ],
    "join": "or",
    "after": " and see its output, optionally under the profiler or in the background."
  },
  "members": { "CLASS": ["run class"], "PROGRAM": ["run program", "execute report"] }
}
```

The sentence reads `before`, the items kept (`A, B or C`; `join` is `or` or
`and`), then `after`. `toolSearchText(name, offered)` answers the texts for
the members `offered` names — a keyword grouped under another member and an
item naming one are left out; `toolSearchText(name)` and `toolSearchTexts()`
answer the table's own, every word kept. `tools/list` carries the texts of
the members the tool offers on the server's declared system type.

`HandlerSystem` groups by `action` the same way: its `members` are its actions
(`search_source`, `search_object`, `where_used`, `package_tree`, `transports`,
`atc_findings`, `atc_results`, `atc_result`), each keyword under the action it names, and
its `semantic` sentence is a list of one item per action. A denied action
(`HandlerSystem.where_used`, [ACCESS_RESTRICTIONS.md](ACCESS_RESTRICTIONS.md))
leaves its keywords and its item out of the texts of `tools/list`; with every
action offered, the sentence reads as it did before the grouping, with the
ATC findings and results in one item (`serial: true` joins the items as a
list with a comma before the last).

## Embedding with bge-m3 on a GPU

Measured with Ollama 0.24: bge-m3 (F16) on the GPU answers some texts with a
NaN that Ollama cannot encode (HTTP 500, "unsupported value: NaN"): 54 of the
296 `semantic` texts. A client embedding with bge-m3 on the GPU loses those
tools from its index. On the CPU (Ollama option `num_gpu: 0`) every text
embeds.

## How they are checked

Each text says what its tool does, as briefly and exactly as it can; none is tuned to an
embedding model or to sample queries, since how a client searches — its model, its threshold,
its top K, its own words — is the client's. The tests check the texts, not a ranking:
`toolSearchTable.test.ts` holds an entry for every served tool and none for another, each with
keywords and a semantic sentence, and `descriptionsFunctional.test.ts` holds every `description` to its rules:
no negation, no other tool of its set named, `[read-only]` on every tool that
changes nothing in the system, the meaning of the `-ro` binaries — reads, checks,
the ATC run and its readers, the debugger's reads and the batch tools included;
a repository change, a run of code (a test, class or program run), a trace
scheduled, a debug session opened, changed or ended and a session logoff carry
none — a tool's tag is the one its typed flag gives (`[read-only]`,
`[low-level]` or `[debug]`), written by the description builder —, a first sentence no other tool of its set shares, and no vague subject
("an ABAP object") in it; and a `-ro` set serves only marked tools.

Structured answer contracts are discovered from public tool definitions (or MCP
`tools/list` when `--structured-content` is enabled), not through search metadata.
With the default off, MCP lists no output schema and sends no structured result;
an embedder can still inspect the definition's Zod `outputSchema` and convert it
with `outputJsonSchema`. Search texts, meaning vectors, the
`_meta["mcp-abap-adt/search"]` contract and input argument contracts are unchanged.
The search metadata still describes the offered members, not their output schema.
