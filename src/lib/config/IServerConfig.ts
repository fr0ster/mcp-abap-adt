/**
 * What every binary's configuration holds: the values of lib's shared rows
 * (`--system-type`, `--conf`; `--state-idle-minutes` in the HTTP
 * binaries only), and what chooses the tools (`--set`, `--profile`, the
 * access lists).
 *
 * The transport, HTTP and destination fields are not here: each
 * belongs to the package that reads it — core's `CoreConfig` (the
 * destination, the browser, the login), http's `HttpConfig` (the Streamable
 * HTTP listener).
 */

/** TLS configuration for HTTPS server */
import type { SqlLineBreak } from '@mcp-abap-adt/interfaces-adt';
import type { AccessRestrictions } from '../access/accessLists.js';
import type { ToolProfile } from '../access/toolAccess.js';
import type { ToolSetName } from './toolSetName.js';

export interface TlsConfig {
  /** Path to TLS certificate file (PEM) */
  cert: string;
  /** Path to TLS private key file (PEM) */
  key: string;
  /**
   * Intermediate CA certificate(s) (PEM), optional: sent with the server's
   * certificate, completing the chain. Not a trust store for clients: no
   * client certificate is requested.
   */
  ca?: string;
}

/**
 * The object-oriented handler sets an embedder may combine
 * (`registryForExposition`, `expositionGroups`). The binaries take no set: each
 * fixes its own. `compact` is not served by these groups: the facade is
 * the compact binaries'. `data` is the data tools (`DataHandlersGroup`),
 * opt-in: served only when named.
 */
export type HandlerSet = 'readonly' | 'high' | 'compact' | 'debug' | 'data';

export interface IServerConfig {
  /** Path to YAML config file (`--conf`). */
  configFile?: string | undefined;

  /**
   * SAP system type: onprem | cloud | legacy (`--system-type`, `SAP_SYSTEM_TYPE`).
   * Stated, never defaulted: a connection is not built without it
   * (`system_type_required`). It is never read from the credential (a JWT
   * reaches an on-premise system as well) nor guessed from the URL.
   */
  systemType?: 'onprem' | 'cloud' | 'legacy' | undefined;
  /**
   * The form `systemType` came from: `--system-type`, `SAP_SYSTEM_TYPE`, or
   * `system-type (config file)`. Only the CLI form beats an `SAP_SYSTEM_TYPE`
   * a destination's env file brings (core).
   */
  systemTypeSource?: string | undefined;

  /**
   * `--shutdown-timeout` in seconds (`MCP_SHUTDOWN_TIMEOUT`,
   * `shutdown-timeout`): the forced close after this long; absent: none.
   */
  shutdownTimeout?: number | undefined;

  /**
   * The idle bound on held state: it ends after this many minutes without a
   * tool call (`--state-idle-minutes`, `MCP_STATE_IDLE_MINUTES`,
   * `state-idle-minutes`). A whole number, at least 30; default 30. The
   * HTTP binaries only: stdio has no idle bound (core's `CoreConfig`
   * leaves this field out).
   */
  stateIdleMinutes?: number | undefined;

  /**
   * The session keep-alive's interval in minutes
   * (`--session-keep-alive-minutes`, `MCP_SESSION_KEEP_ALIVE_MINUTES`,
   * `session-keep-alive-minutes`): a whole number, 0 off; default 10.
   */
  sessionKeepAliveMinutes?: number | undefined;

  /**
   * Whether a batch's answers keep the raw part each came in
   * (`--batch-keep-raw-parts`, `MCP_BATCH_KEEP_RAW_PARTS`,
   * `batch.keepRawParts`). Default `false`.
   */
  batchKeepRawParts?: boolean | undefined;

  /**
   * The consumer's bound on the parts (requests) one ADT batch envelope of a call
   * carries (`--batch-parts-per-envelope`, `MCP_BATCH_PARTS_PER_ENVELOPE`,
   * `batch.partsPerEnvelope`): a positive whole number. Absent: the default, 100 (`DEFAULT_PARTS_PER_ENVELOPE`).
   */
  batchPartsPerEnvelope?: number | undefined;

  /**
   * The consumer's bound on the requests a call keeps in flight at once where
   * it reads several objects one request each (`--requests-in-flight`,
   * `MCP_REQUESTS_IN_FLIGHT`, `requests.inFlight`): a positive whole number.
   * Absent: one at a time.
   */
  requestsInFlight?: number | undefined;

  /**
   * The consumer's bound on the envelopes one long session holds open
   * (`--batch-open-envelopes`, `MCP_BATCH_OPEN_ENVELOPES`,
   * `batch.openEnvelopes`): a positive whole number. Absent: no bound.
   */
  batchOpenEnvelopes?: number | undefined;

  /**
   * The read buffer's settings (`--read-buffer`, `--read-buffer-mb`, and
   * their environment and YAML forms): `{ maxMegabytes }` (the bound,
   * with eviction), `{}` (no bound), or `false` for none. Absent: on, unbounded.
   */
  readBuffer?: { maxMegabytes?: number | undefined } | false | undefined;

  /**
   * The bound of one resource's text and description together, in
   * MiB (`--resource-max-mb`, `MCP_RESOURCE_MAX_MB`, `resources.max-mb`):
   * a whole number from 4. Absent: 4.
   */
  resourceMaxMb?: number | undefined;

  /**
   * The directory of the global resources (`--resource-dir`,
   * `MCP_RESOURCE_DIR`, `resources.dir`). Absent: none.
   */
  resourceDir?: string | undefined;
  /** The form `resourceDir` came from, for the start's fault. */
  resourceDirSource?: string | undefined;

  /**
   * The directory of the operator's scripts (`--script-dir`,
   * `MCP_SCRIPT_DIR`, `resources.script-dir`). Absent: none.
   */
  scriptDir?: string | undefined;

  /**
   * How many tool calls one script run has in flight at once
   * (`--script-parallel-calls`, `MCP_SCRIPT_PARALLEL_CALLS`,
   * `script-runs.parallel-calls`): a whole number from 1. Absent: 16.
   */
  scriptParallelCalls?: number | undefined;

  /**
   * How many scripts of one RunScripts call run at once
   * (`--script-runs-parallel`, `MCP_SCRIPT_RUNS_PARALLEL`,
   * `script-runs.parallel`): a whole number from 1. Absent: 16.
   */
  scriptRunsParallel?: number | undefined;

  /**
   * How many levels of scripts a script may start below itself
   * (`--script-nesting-depth`, `MCP_SCRIPT_NESTING_DEPTH`,
   * `script-runs.nesting-depth`): a whole number from 0, where 0 lets no
   * script run a script. Absent: 3.
   */
  scriptNestingDepth?: number | undefined;
  /**
   * The threshold of a script's answer, in KiB (`--script-answer-max-kb`,
   * `MCP_SCRIPT_ANSWER_MAX_KB`, `script-runs.answer-max-kb`): a whole number
   * from 1. Absent: the provisional default, 64.
   */
  scriptAnswerMaxKb?: number | undefined;
  /**
   * The function modules a script may call with `mcp.rfcCall` on an RFC
   * destination (`rfc.allow` in the config file, `readRfcAllow`); absent,
   * none is called.
   */
  rfcModules?: readonly string[] | undefined;
  /**
   * Whether the library's workaround scripts are served and a script run
   * may create temporary objects (`--allow-workaround`,
   * `MCP_ALLOW_WORKAROUND`, YAML `script-runs.allow-workaround`). Default
   * `false`.
   */
  allowWorkaround?: boolean | undefined;

  /**
   * Whether the script library is served beside the guides
   * (`--script-library`, `MCP_SCRIPT_LIBRARY`, `script-library.enabled`):
   * `false` hides it. Our launchers read it; absent: `true`.
   */
  scriptLibrary?: boolean | undefined;

  /**
   * Whether the guides are served (`--guides`, `MCP_GUIDES`,
   * `guides.enabled`): `false` hides them. Our launchers read it; absent:
   * `true`.
   */
  guides?: boolean | undefined;

  /**
   * Whether the operation prompts are listed (`--tool-prompts`,
   * `MCP_TOOL_PROMPTS`, `tool-prompts.enabled`): `true` lists them before
   * the guides' catalog. Our launchers read it; absent: `false`.
   */
  toolPrompts?: boolean | undefined;

  /**
   * The set this start serves (`--set`, `MCP_SET`, YAML `set`): `ro` or
   * `rw`. Our launchers read it; absent: `ro`.
   */
  set?: ToolSetName | undefined;

  /**
   * The tool profile this start serves (`--profile`, `MCP_PROFILE`, YAML
   * `profile`): `tiny`, `full`, a task by its guide page, or one of
   * `profiles`. Our launchers read it; absent: `tiny`.
   */
  profile?: string | undefined;

  /**
   * The config file's own profiles (YAML `profiles`), parsed, by name.
   * Absent or empty: none.
   */
  profiles?: ReadonlyMap<string, ToolProfile> | undefined;

  /**
   * The tools registered with `readOnlyHint` (`--read-only-hint-actions`,
   * `MCP_READ_ONLY_HINT_ACTIONS`, `annotations.read-only-hint`): tool-name
   * patterns, checked; `[]` (`none`) marks none. Absent: the default.
   */
  readOnlyHintActions?: readonly string[] | undefined;

  /**
   * Whether the binary serves the data tools (`--enable-data-tools`,
   * `MCP_ENABLE_DATA_TOOLS`, `enable-data-tools`). Default `false`.
   */
  enableDataTools?: boolean | undefined;
  structuredContent?: boolean | undefined;

  /**
   * How the data tools send every line break of an SQL statement
   * (`--sql-line-break`, `SAP_SQL_LINE_BREAK`, `sql-line-break`). Absent:
   * nothing is passed, and adt-clients sends CRLF.
   */
  sqlLineBreak?: SqlLineBreak | undefined;

  /**
   * The form `sqlLineBreak` came from: `--sql-line-break`,
   * `SAP_SQL_LINE_BREAK`, or `sql-line-break (config file)`.
   */
  sqlLineBreakSource?: string | undefined;

  /**
   * The access restrictions (`--deny-actions`, `--script-only-actions`,
   * `--allowed-packages`, `--allowed-requests`, `--denied-tables`,
   * `--allowed-tables`, and their environment and YAML forms;
   * `readAccessRestrictions`). Absent: none.
   */
  accessRestrictions?: AccessRestrictions | undefined;
}
