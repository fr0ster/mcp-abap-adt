# Configuration

How a binary reads its parameters: CLI, then environment, then YAML — each binary from its
**own table** (19.0.0). An option of another binary is in none of its forms; its CLI and YAML
forms stop the start, naming the binary that serves it. Its environment variable is not read
(an environment is inherited); `MCP_TRANSPORT` is the one environment variable refused.

## Components

### The machinery (`authParameters.ts`)

A `ParameterTable` is `{ program, rows, removed }`. Each `Parameter` row names a parameter in
its forms — `cli` (and `cliAliases`), `env`, `yaml` (a dotted key for a nested one, `http.port`)
— with its `kind` (`string`, `flag`, `port`, `enum`, `list`, `custom`), its `default`, its help
`section` and sentence. Each `RemovedParameter` names forms that are not this binary's (exact CLI
names, CLI prefixes, top-level YAML keys, and the env names of a parameter that is gone) and the words that refuse them.

- `readParameters(table, argv, env, yaml)` — every row, CLI beating env beating YAML; a removed
  parameter's CLI or YAML form (or a gone parameter's env name) is refused first. A refusal is a
  `ParameterRefusal` carrying its `words`; a row reader's throw that is not one gets fixed words,
  never its message. Config file faults are refused naming the path and the kind: "cannot be
  read", "cannot be written", "is not valid YAML" (a parse failure, with its line).
- `parameterSource(table, key, …)` — the form a value came from, as a refusal names it.
- `validateYamlParameters(table, yaml)` — the config file's refusals: removed keys, secret-looking
  keys, invalid values.
- `parametersHelp(table)` / `generateHelp(table, { description, sections })` — the help text.
- `parametersTemplate(table)` — the `--conf` template, nested by the dotted keys.

### The shared rows

In every binary's table: `CONF_ROW` (`--conf` / `--config`), `BATCH_KEEP_RAW_PARTS_ROW` (`--batch-keep-raw-parts` / `MCP_BATCH_KEEP_RAW_PARTS` /
`batch.keepRawParts`, a flag, default `false`, read alone by `readBatchKeepRawParts`), `BATCH_PARTS_PER_ENVELOPE_ROW`
(`--batch-parts-per-envelope` / `MCP_BATCH_PARTS_PER_ENVELOPE` / `batch.partsPerEnvelope`, a positive whole number,
default 100: the bound on an envelope's parts (requests), handed to the servers as `partsPerEnvelope`; absent, the servers keep the default `DEFAULT_PARTS_PER_ENVELOPE`, because large envelopes load the system), `REQUESTS_IN_FLIGHT_ROW` (`--requests-in-flight` / `MCP_REQUESTS_IN_FLIGHT` / `requests.inFlight`, a positive whole number, no
default: the consumer's bound on the requests a call keeps in flight, handed to the servers as `requestsInFlight`; absent, one at a time), `READ_BUFFER_ROW`
(`--read-buffer` / `MCP_READ_BUFFER` / `read-buffer.enabled`, a flag, default `true`: whether an instance keeps the sources its partial reads fetched; `false` reads every partial read whole), `READ_BUFFER_MB_ROW` (`--read-buffer-mb` /
`MCP_READ_BUFFER_MB` / `read-buffer.mb`, a whole number from 1, no default: the megabytes one instance's buffer holds, with eviction; not given, the buffer is unbounded; refused beside `--read-buffer=false`, naming both forms; both rows are read together by `readBufferSettings` into `{ maxMegabytes }`, `{}` or `false`, handed to the servers as `readBuffer`), `ENABLE_DATA_TOOLS_ROW`
(`--enable-data-tools` / `MCP_ENABLE_DATA_TOOLS` / `enable-data-tools`, a flag, default `false`: the data tools,
handed to the tool set as `ServedTools`), `SQL_LINE_BREAK_ROW` (`--sql-line-break` / `SAP_SQL_LINE_BREAK` / `sql-line-break`, `crlf` or `lf`, no default: how the data tools send an SQL statement's line breaks, handed to the servers as `sqlLineBreak` and to `getSqlQuery` as `lineBreak`; absent, nothing is passed and adt-clients sends CRLF; stdio also reads it from the destination's `.env`), `PROTOCOL_ROW` (`--protocol` / `MCP_PROTOCOL` / `protocol`, `auto` or `legacy`, default `auto`: which MCP protocol eras the server answers — `auto` serves the 2026-07-28 era to a client that asks for it and every earlier one as before, `legacy` only the earlier ones, `server/discover` refused; handed to the servers as `protocol`), and `SYSTEM_TYPE_ROW` (`--system-type` / `SAP_SYSTEM_TYPE`, required), which is
`@mcp-abap-adt/responsible-rules`' with the rules that read it. `ACCESS_RESTRICTION_ROWS`
(`--allow-actions`, `--deny-actions`, `--script-only-actions`, `--default-action`, `--allowed-packages`, `--allowed-requests`, `--denied-tables`, `--allowed-tables`, their
`MCP_*` variables and `restrictions.*` keys), read by `readAccessRestrictions(argv, env, yaml)`
into `{ deniedActions, lists, allowedActions?, defaultAction?, scriptOnlyActions? }`; a malformed entry, an exact script-run tool named script-only, or both table lists, is a `ParameterRefusal`. In http's: `STATE_IDLE_ROW`
(`--state-idle-minutes` / `MCP_STATE_IDLE_MINUTES` / `state-idle-minutes`, the idle bound on held
state; stdio has none: it refuses the flag and the YAML key and does not read the variable, 20.1.1) and `tlsRows('http')` (`--tls-cert` / `--tls-key` / `--tls-ca`,
`MCP_TLS_*`), read with `tlsConfigOf(values)`.

The shared removed parameters: `transportRemoved('stdio' | 'http')` (`--transport`,
`MCP_TRANSPORT`, YAML `transport`, with the sentence of the binary that serves it of `TRANSPORT_GONE`),
`SSE_OPTIONS_REMOVED`, `HTTP_OPTIONS_REMOVED`, `TLS_OPTIONS_REMOVED`,
`DESTINATION_OPTIONS_REMOVED`, and the tool set's `expositionRemoved(transport)`: the binary
fixes its tool set (`binaries.ts`), so `--exposition` and YAML `exposition` stop the start
with `expositionGoneWords`, one sentence per word, naming the binary of the same transport that
serves what the words asked for. A removed parameter's `words(form, value)` receives the value the
form carried.

### The config file (`yamlConfig.ts`) and the start (`startup.ts`)

`loadYamlConfig(table, path)`, `validateYamlConfig(table, config)`,
`generateYamlConfigTemplate(table)`, `generateConfigTemplateIfNeeded(table, path)`,
`parseConfigArg(argv)`, `readConfigFile(table, argv, check?, folder?)`. `readStartupConfig(table,
argv, env, edges, read, folder?)` is a launcher's first step: the config file (its template written
when missing, the start ending `0`; `--conf @<name>` read from `conf/<name>.yaml` of `folder()`),
then the table; a `ParameterRefusal` is written to stderr as `[MCP] <words>` and the start ends `1`.
A file of comments alone loads as no key.

### The written config (`initConf.ts`) and the RFC list (`rfcAllow.ts`)

`initConfText({ table, version, name, catalogue, library })` is what `--init-conf <name>` writes:
every row and mapping of the table, commented out, in `CONF_SECTIONS` (`confSectionOf(key)`), the
catalogue (`actionCatalogue(tools)` of `/tool-set`) under `restrictions.allow-actions`, and the
library's tables and modules under `restrictions.allowed-tables` and `rfc.allow`.
`writeInitConf(folder, name, text)` writes it into `conf/`, never over a file; `isConfName`,
`confFileOf`. `readRfcAllow(yaml)` reads `rfc.allow` (`RFC_MAPPING` in a table's `mappings`).

### The tables

| Binary | Table | Reader | Config |
|---|---|---|---|
| `mcp-abap-adt` | `CORE_PARAMETERS` (`@mcp-abap-adt/core`) | `readCoreConfig` | `CoreConfig` |
| `mcp-abap-adt-http` | `HTTP_PARAMETERS` (`@mcp-abap-adt/http`) | `readHttpConfig` | `HttpConfig` |

`IServerConfig` holds the shared rows' fields; each package's config extends it (core's without
`stateIdleMinutes`: stdio has no idle bound).

```typescript
import { readCoreConfig } from '@mcp-abap-adt/core';

const config = readCoreConfig(process.argv.slice(2), process.env);
// config.mcpDestination, config.envFile, config.envFileSource, config.systemType, …
```

Environment variables and `.env` carry secrets and the session; YAML is configuration only, and
the validator refuses a secret- or session-looking key.

## Usage with AuthBrokerFactory

The launcher of `@mcp-abap-adt/core` maps a `CoreConfig` to an `IAuthBrokerFactoryConfig`
(`factoryConfigFrom`), passing the browser strategy explicitly. See
`server-runtime/src/stdio/auth/brokerFactory/UNIFIED_BROKER_LOGIC.md`.

`STRUCTURED_CONTENT_ROW` is shared by all transport parameter tables:
`--structured-content` / `MCP_STRUCTURED_CONTENT` / `structured-content`, a flag
defaulting to false. CLI wins over environment, then YAML; explicit false wins,
blank/null count as not given and malformed values refuse startup. The generated
help and YAML template come from this row (no separate static copies). The readers
resolve it to `structuredContent` and launchers pass it to the MCP registration
boundary. Off omits the structured MCP result; `tools/list` carries no output
schema either way (26.6.0);
direct and script calls retain structured answers. It is not a destination or a
session setting.
