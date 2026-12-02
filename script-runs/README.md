# @mcp-abap-adt/script-runs

The in-memory store of the MCP ABAP ADT server's **script runs**: an `IScriptRuns` — the contract
of [`@mcp-abap-adt/lib`](https://www.npmjs.com/package/@mcp-abap-adt/lib) — that keeps each
owner's runs and their answers in the process's memory, 16 per owner (reserved, running and kept),
until discarded or the process ends. Handles are the host's `prefix` and 128 random bits; another
owner's handle reads exactly as an unknown one.

```ts
import { InMemoryScriptRuns } from '@mcp-abap-adt/script-runs';

const scriptRuns = new InMemoryScriptRuns({ prefix: 'replica-1.' }); // one per process
```
