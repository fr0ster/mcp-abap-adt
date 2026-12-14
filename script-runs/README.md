# @mcp-abap-adt/script-runs

The **script runs** of the MCP ABAP ADT server: a model's JavaScript program, run in a child
process of its own over QuickJS, calling the tools of the session that started it
(`RunScript`, `GetScriptRun`, `StopScript`; compact `HandlerScriptRun`, `HandlerScriptGet`,
`HandlerScriptStop`). This package holds the runner, its launch under Node's permission model and
the in-memory store of runs; the contracts and the tools are
[`@mcp-abap-adt/lib`](https://www.npmjs.com/package/@mcp-abap-adt/lib)'s. The server launchers
depend on it; an application embedding lib installs it only to offer scripts.

The package installs on Node 22, like the servers; **scripts run on Node 22.13 or later**
(`--permission`). On an older Node `scriptRunsSupported()` is `false`, `scriptRunOwner()` answers
`undefined` and no script tool is listed.

```ts
import { defaultScriptTools } from '@mcp-abap-adt/lib/embeddable';
import { HandlerExporter } from '@mcp-abap-adt/lib/handlers';
import { scriptRunOwner } from '@mcp-abap-adt/script-runs';

const scriptRuns = scriptRunOwner({ prefix: 'replica-1.' }); // one per process, shared by every instance

const exporter = new HandlerExporter({
  systemType: 'onprem',
  ...(scriptRuns !== undefined && {
    scriptRuns: {
      owner: scriptRuns,
      tools: defaultScriptTools(),
      freshConnection, // each run opens its own connection
    },
  }),
});
exporter.registerOnServer(mcpServer, () => connection);

// At the process's shutdown: every run stopped, every child killed.
scriptRuns?.killAll();
```

- **`scriptRunOwner(options?)`** — the owner of a process's runs over `InMemoryScriptRuns` and
  this package's runner, its launch configuration resolved once. **`InMemoryScriptRuns`** — the
  `IScriptRuns` store alone: each long session's runs and their answers in the process's memory,
  under the session key lib hands it (26.5.1; before, per owner), until discarded, the session
  ends (`endSession`) or the process ends; 16 executing per session (`SCRIPT_RUNS_PER_SESSION`,
  26.5.0's `SCRIPT_RUNS_PER_OWNER`: from the reservation until the run ends; a kept answer counts
  nothing); the handle is the `prefix` and 128 random bits; another session's handle reads
  exactly as an unknown one.
  **`scriptRunner(launchConfiguration())`** — the runner alone, for an owner over a store of your
  own.
- **The child** is forked with `--permission`, `--allow-worker` and a read grant of this package
  and its QuickJS package only, an empty environment, no stdio but the IPC channel, and JSON
  serialisation. The script has `mcp.call` and `console.log` and nothing else.
- **Dependency, pinned exactly:** `quickjs-wasi` `3.7.1` (MIT; QuickJS, the quickjs-ng engine,
  compiled to WASI). An ES module: the runner's worker loads it with `import()` and reads its
  `quickjs.wasm`; the launch grants the package's directory.

The user guide: [Script runs](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/SCRIPT_RUNS.md).
The embedder's part: [Script runs: the owner](https://github.com/fr0ster/mcp-abap-adt/blob/main/src/embeddable/docs/ARCHITECTURE.md#script-runs-the-owner-2620).

License: Apache-2.0.
