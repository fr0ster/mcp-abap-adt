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
every set (core and compact, `ro` and `rw`).

## Texts per system type

A compact tool whose `object_type` (or `target_type`) picks the object offers
on each system type the members that type's ADT table serves (ABAP cloud: no
`PROGRAM`, no `INCLUDE` for a write). Its search texts follow its enum: a
server declared `SAP_SYSTEM_TYPE=cloud` lists `HandlerWrite` `create` without the
keywords `program` and `report`, and its semantic sentence without
`program`. With no system type declared the texts are the table's own, as listed without an
access list (a deny or script-only list still narrows them); on premise they are
too, except the abapGit actions that system type does not serve (below).

In the table such an entry groups, under `members`, the keywords that name
each member (a keyword may sit under several), and may write its `semantic`
as a list of items, each naming its member:

```json
"HandlerRun": {
  "keywords": ["run class", "schedule trace", "run unit tests", "run ATC", "…"],
  "semantic": {
    "before": "Runs by action: ",
    "items": [
      { "member": "run", "text": "run an ABAP class or program and see its output" },
      { "member": "schedule", "text": "prepare a trace so the next run is measured" },
      { "member": "unit_run", "text": "run ABAP Unit tests" },
      { "member": "atc_run", "text": "start an ATC run" }
    ],
    "join": "and",
    "serial": true,
    "after": "."
  },
  "members": { "run": ["run class"], "schedule": ["schedule trace"], "unit_run": ["run unit tests"], "atc_run": ["run ATC"] }
}
```

The sentence reads `before`, the items kept (`A, B or C`; `join` is `or` or
`and`), then `after`. `toolSearchText(name, offered)` answers the texts for
the members `offered` names — a keyword grouped only under other members and
an item naming only other members are left out; `toolSearchText(name)` and `toolSearchTexts()`
answer the table's own, every word kept. `tools/list` carries the texts of
the members the tool offers on the server's declared system type.

Every compact tool an access list narrows by value groups the same way, its
members the values a deny entry names: the `action` of `HandlerSearch`, the `object_type` and `part` of `HandlerRead`,
`HandlerAbapGit`, `HandlerBatch`, `HandlerDebug` and
`HandlerSession`; `HandlerWrite` `lock`'s `lock` and
`unlock` beside its object types; and `HandlerGetData`'s two modes, `sql` and
`table` (the table read, a name only the search table uses). Each keyword sits
under the value it names, and the `semantic` sentence is a list of one item per
value, or per group of values (`"members": [...]`). A hidden value
(`HandlerAbapGit.push`, [ACCESS_RESTRICTIONS.md](ACCESS_RESTRICTIONS.md)),
denied or script-only, leaves its keywords and its item out of the texts of
`tools/list`. A keyword grouped under several values (`start debugging` under
`listen`, `attach` and `start`) stays while any one of them is offered, as an
item naming several does. `serial: true` joins the items as a list with a comma
before the last.

The abapGit actions differ by system type, so a server with a declared type
drops the words of the actions that type does not serve: on premise,
`HandlerAbapGit` has no `branch info`, `modified objects`, `error log` or run
logs; on ABAP cloud, `HandlerAbapGit` has no
`switch branch`.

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
changes nothing in the system — reads, checks,
the ATC run and its readers, the debugger's reads and the batch tools included;
a repository change, a run of code (a test, class or program run), a trace
scheduled, a debug session opened, changed or ended and a session logoff carry
none — a tool's tag is the one its typed flag gives (`[read-only]`,
`[low-level]` or `[debug]`), written by the description builder —, a first sentence no other tool of its set shares, and no vague subject
("an ABAP object") in it. The mark is not the set: `--set ro` also serves tools that run code and debug, and those carry none.

Structured answer contracts are discovered from public tool definitions (or, on
compact, MCP `tools/list` when `--structured-content` is enabled — core's lists no
output schema), not through search metadata.
With the default off, MCP lists no output schema and sends no structured result;
an embedder can still inspect the definition's Zod `outputSchema` and convert it
with `outputJsonSchema`. Search texts, meaning vectors, the
`_meta["mcp-abap-adt/search"]` contract and input argument contracts are unchanged.
The search metadata still describes the offered members, not their output schema.
