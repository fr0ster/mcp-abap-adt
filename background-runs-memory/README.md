# @mcp-abap-adt/background-runs-memory

The in-memory store of the MCP ABAP ADT server's **background runs**: an `IBackgroundRuns` — the
contract of [`@mcp-abap-adt/lib`](https://www.npmjs.com/package/@mcp-abap-adt/lib) — that keeps
each long session's runs and their answers in the process's memory.

A class or program run (`RuntimeRunClass`, `RuntimeRunProgram`, compact `HandlerProfileRun`) called
with `background: true` answers at once with a `run_handle`; lib runs it on an ABAP session of its
own, waits for SAP's answer, logs that session off and hands the answer to the store. The
launchers of `mcp-abap-adt`, `mcp-abap-adt-http` and `mcp-abap-adt-sse` create this store; lib
ships none, so a consumer that keeps runs elsewhere implements `IBackgroundRuns` itself and never
installs this package.

```ts
import { InMemoryBackgroundRuns } from '@mcp-abap-adt/background-runs-memory';
import { EmbeddableMcpServer } from '@mcp-abap-adt/lib/embeddable';

const backgroundRuns = new InMemoryBackgroundRuns({ prefix: 'replica-1.' }); // one per process
const server = new EmbeddableMcpServer({ connection, freshConnection, backgroundRuns });
```

- **Whose run:** each run is its long session's, under the session key lib hands every call
  (26.5.1; before, the system, the client and the backend user). Another session's handle reads
  exactly as an unknown one, whatever its SAP user. `endSession(key)` drops every record of a
  session when it ends.
- **16 runs running per session** (`BACKGROUND_RUNS_PER_SESSION`, 26.5.0's
  `BACKGROUND_RUNS_PER_CALLER`): a run counts from its start until its finish, and a kept answer
  counts nothing; the start of a 17th running one is refused. No process-wide limit.
- **No timeouts:** a finished run's answer stays until it is taken; every answer ends with the
  process or its session. A long read's answer is taken by the one read that answers it (the
  server discards it then); a run of code stays until its session discards it or ends.
- **Handles:** 128 random bits as hex, after the optional `prefix` (an instance id, when the host
  routes handles between instances — the routing is the host's).

License: Apache-2.0.
