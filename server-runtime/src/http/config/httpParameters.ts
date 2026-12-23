/**
 * `mcp-abap-adt-http`'s parameter table: the Streamable HTTP
 * listener, beside lib's shared rows and the TLS rows. No destination,
 * login, RFC allow list or removed SSE option is here; the CLI or YAML form of one — or any form of
 * `--transport`, which is gone — stops the start naming the binary that serves
 * it. Their environment variables are not read.
 */

import {
  ACCESS_RESTRICTION_ROWS,
  ALLOW_TEMPORARY_OBJECTS_ROW,
  BATCH_KEEP_RAW_PARTS_ROW,
  BATCH_OPEN_ENVELOPES_ROW,
  BATCH_PARTS_PER_ENVELOPE_ROW,
  CONF_ROW,
  DESTINATION_OPTIONS_REMOVED,
  ENABLE_DATA_TOOLS_ROW,
  flagValue,
  GUIDES_ROW,
  type IServerConfig,
  listValue,
  numberValue,
  type Parameter,
  ParameterRefusal,
  type ParameterTable,
  PROFILE_ROW,
  PROFILES_MAPPING,
  PROTOCOL_OPTIONS,
  PROTOCOL_ROW,
  parameterSource,
  READ_BUFFER_MB_ROW,
  READ_BUFFER_ROW,
  READ_ONLY_HINT_ROW,
  REQUESTS_IN_FLIGHT_ROW,
  RESOURCE_DIR_ROW,
  RESOURCE_MAX_MB_ROW,
  RFC_OPTIONS_REMOVED,
  readAccessRestrictions,
  readBufferSettings,
  readOnlyHintActionsValue,
  readParameters,
  SCRIPT_ANSWER_MAX_KB_ROW,
  SCRIPT_DIR_ROW,
  SCRIPT_LIBRARY_ROW,
  SCRIPT_NESTING_DEPTH_ROW,
  SCRIPT_PARALLEL_CALLS_ROW,
  SCRIPT_RUNS_PARALLEL_ROW,
  SESSION_KEEP_ALIVE_ROW,
  SET_NAMES,
  SET_ROW,
  SHUTDOWN_TIMEOUT_ROW,
  SQL_LINE_BREAK_ROW,
  SQL_LINE_BREAKS,
  SSE_OPTIONS_REMOVED,
  STATE_IDLE_ROW,
  STRUCTURED_CONTENT_ROW,
  statedCustomProfiles,
  type TlsConfig,
  TOOL_PROMPTS_ROW,
  textValue,
  tlsConfigOf,
  tlsRows,
  transportRemoved,
  wordValue,
  type YamlConfig,
} from '@mcp-abap-adt/lib/config';
import type { ProtocolOption } from '@mcp-abap-adt/lib/embeddable';
import { incompleteDnsRebindingWords } from '@mcp-abap-adt/lib/http-transport';
import { coreToolSets, type ToolSets } from '@mcp-abap-adt/lib/tool-set';
import { SYSTEM_TYPE_ROW, SYSTEM_TYPES } from '@mcp-abap-adt/responsible-rules';
import { refuseActionFaults, withoutActionLists } from '../../profiles.js';

const HTTP = 'STREAMABLE HTTP';

/** The MCP endpoint path when none is given (`--path`). */
export const DEFAULT_HTTP_PATH = '/mcp/stream/http';

/** The Streamable HTTP rows: today's names. */
export const HTTP_ROWS: readonly Parameter[] = [
  {
    key: 'host',
    cli: '--host',
    cliAliases: ['--http-host'],
    env: 'MCP_HTTP_HOST',
    yaml: 'http.host',
    kind: 'string',
    default: '127.0.0.1',
    valueHint: '=<host>',
    section: HTTP,
    help: 'Host to listen on (default 127.0.0.1, this machine only; 0.0.0.0 for every interface)',
  },
  {
    key: 'port',
    cli: '--port',
    cliAliases: ['--http-port'],
    env: 'MCP_HTTP_PORT',
    yaml: 'http.port',
    kind: 'port',
    ephemeral: true,
    default: 3000,
    section: HTTP,
    help: 'Port to listen on, 1-65535, or 0 for a free one the system chooses, announced on the listening line (default 3000)',
  },
  {
    key: 'httpPath',
    cli: '--path',
    cliAliases: ['--http-path'],
    env: 'MCP_HTTP_PATH',
    yaml: 'http.path',
    kind: 'string',
    default: DEFAULT_HTTP_PATH,
    valueHint: '=<path>',
    section: HTTP,
    help: `The MCP endpoint path: a client's URL is http(s)://<host>:<port><path> (default ${DEFAULT_HTTP_PATH})`,
  },
  {
    key: 'httpJsonResponse',
    cli: '--http-json-response',
    env: 'MCP_HTTP_ENABLE_JSON_RESPONSE',
    yaml: 'http.json-response',
    kind: 'flag',
    default: true,
    section: HTTP,
    help: 'Answer each request with one JSON response (true, the default); false answers with an SSE stream',
  },
  {
    key: 'allowedHosts',
    cli: '--http-allowed-hosts',
    env: 'MCP_HTTP_ALLOWED_HOSTS',
    yaml: 'http.allowed-hosts',
    kind: 'list',
    section: HTTP,
    help: 'Host header values accepted with DNS-rebinding protection (exact, with the port), comma-separated',
  },
  {
    key: 'allowedOrigins',
    cli: '--http-allowed-origins',
    env: 'MCP_HTTP_ALLOWED_ORIGINS',
    yaml: 'http.allowed-origins',
    kind: 'list',
    section: HTTP,
    help: 'Origin header values accepted with DNS-rebinding protection (exact, with the scheme), comma-separated',
  },
  {
    key: 'enableDnsRebindingProtection',
    cli: '--http-enable-dns-protection',
    env: 'MCP_HTTP_ENABLE_DNS_PROTECTION',
    yaml: 'http.enable-dns-protection',
    kind: 'flag',
    section: HTTP,
    help: 'Enable DNS-rebinding protection, with --http-allowed-hosts and/or --http-allowed-origins: either without the other is refused at startup (it would check nothing)',
  },
];

/**
 * http's table for a family's sets: its rows, the shared rows, and what it
 * refuses — the family's removed `--exposition` among them, naming the http
 * binary its words asked for. `mcp-abap-adt-compact-http` is this table
 * with compact's sets.
 */
export function httpParameters(
  toolSet: ToolSets,
  program = 'mcp-abap-adt-http',
): ParameterTable {
  return {
    program,
    served: 'http',
    rows: [
      CONF_ROW,
      SYSTEM_TYPE_ROW,
      ...HTTP_ROWS,
      ...tlsRows('http'),
      STATE_IDLE_ROW,
      BATCH_KEEP_RAW_PARTS_ROW,
      BATCH_PARTS_PER_ENVELOPE_ROW,
      REQUESTS_IN_FLIGHT_ROW,
      READ_BUFFER_ROW,
      READ_BUFFER_MB_ROW,
      RESOURCE_MAX_MB_ROW,
      RESOURCE_DIR_ROW,
      SCRIPT_DIR_ROW,
      SCRIPT_PARALLEL_CALLS_ROW,
      SCRIPT_RUNS_PARALLEL_ROW,
      SCRIPT_NESTING_DEPTH_ROW,
      SCRIPT_ANSWER_MAX_KB_ROW,
      ALLOW_TEMPORARY_OBJECTS_ROW,
      SCRIPT_LIBRARY_ROW,
      GUIDES_ROW,
      TOOL_PROMPTS_ROW,
      SET_ROW,
      PROFILE_ROW,
      READ_ONLY_HINT_ROW,
      BATCH_OPEN_ENVELOPES_ROW,
      ENABLE_DATA_TOOLS_ROW,
      STRUCTURED_CONTENT_ROW,
      SQL_LINE_BREAK_ROW,
      SESSION_KEEP_ALIVE_ROW,
      PROTOCOL_ROW,
      SHUTDOWN_TIMEOUT_ROW,
      ...ACCESS_RESTRICTION_ROWS,
    ],
    removed: [
      toolSet.expositionRemoved('http'),
      transportRemoved('http'),
      DESTINATION_OPTIONS_REMOVED,
      SSE_OPTIONS_REMOVED,
      // No RFC destination: the headers build HTTP settings only.
      RFC_OPTIONS_REMOVED,
    ],
    // YAML `profiles`: the config file's own tool profiles.
    mappings: [PROFILES_MAPPING],
  };
}

/** `mcp-abap-adt-http`'s table: http's, the set and the profile chosen at the start. */
export const HTTP_PARAMETERS: ParameterTable = httpParameters(coreToolSets);

/** What `mcp-abap-adt-http` reads. */
export interface HttpConfig extends IServerConfig {
  host?: string | undefined;
  port?: number | undefined;
  /** The MCP endpoint path */
  httpPath?: string | undefined;
  /** JSON responses rather than SSE streams */
  httpJsonResponse?: boolean | undefined;
  /** Allowed Host header values (DNS-rebinding protection; exact, incl. port) */
  allowedHosts?: string[] | undefined;
  /** Allowed Origin header values (DNS-rebinding protection; exact, incl. scheme) */
  allowedOrigins?: string[] | undefined;
  /** Enable DNS-rebinding protection */
  enableDnsRebindingProtection?: boolean | undefined;
  /** TLS: cert and key start HTTPS */
  tls?: TlsConfig | undefined;
  /**
   * `--protocol` / `MCP_PROTOCOL` / `protocol`: `auto` (the default) or
   * `legacy`, handed to the server (`StreamableHttpServerOptions.protocol`).
   */
  protocol?: ProtocolOption | undefined;
}

/**
 * `mcp-abap-adt-http`'s configuration from the arguments, the environment
 * and the loaded config file. A removed parameter, or an invalid value,
 * throws a `ParameterRefusal` in its words. `told`: the faults of the action lists and
 * the profiles are handed to it instead, and the caller stops the start
 * (`refuseActionFaults`); the configuration then states no restrictions.
 */
export function readHttpConfig(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  yaml: YamlConfig | null = null,
  toolSet: ToolSets = coreToolSets,
  told?: ((faults: readonly string[]) => void) | undefined,
): HttpConfig {
  const faulty = refuseActionFaults(argv, env, yaml, toolSet, told);
  const table = httpParameters(toolSet);
  const values = readParameters(
    faulty ? withoutActionLists(table) : table,
    argv,
    env,
    yaml,
  );
  // Incomplete DNS-rebinding settings check nothing: refused, naming the
  // forms used.
  const formOf = (key: string, cli: string) =>
    parameterSource(table, key, argv, env, yaml) ?? cli;
  const incomplete = incompleteDnsRebindingWords(
    {
      enableDnsRebindingProtection: flagValue(
        values.enableDnsRebindingProtection,
      ),
      allowedHosts: listValue(values.allowedHosts),
      allowedOrigins: listValue(values.allowedOrigins),
    },
    {
      enable: formOf(
        'enableDnsRebindingProtection',
        '--http-enable-dns-protection',
      ),
      hosts: formOf('allowedHosts', '--http-allowed-hosts'),
      origins: formOf('allowedOrigins', '--http-allowed-origins'),
    },
  );
  if (incomplete !== undefined) throw new ParameterRefusal(incomplete);
  return {
    configFile: textValue(values.configFile),
    systemType: wordValue(values.systemType, SYSTEM_TYPES),
    systemTypeSource: parameterSource(table, 'systemType', argv, env, yaml),
    stateIdleMinutes: numberValue(values.stateIdleMinutes),
    batchKeepRawParts: values.batchKeepRawParts === true,
    batchPartsPerEnvelope: numberValue(values.batchPartsPerEnvelope),
    requestsInFlight: numberValue(values.requestsInFlight),
    readBuffer: readBufferSettings(table, values, argv, env, yaml),
    resourceMaxMb: numberValue(values.resourceMaxMb),
    resourceDir: textValue(values.resourceDir),
    resourceDirSource: parameterSource(table, 'resourceDir', argv, env, yaml),
    scriptDir: textValue(values.scriptDir),
    scriptParallelCalls: numberValue(values.scriptParallelCalls),
    scriptRunsParallel: numberValue(values.scriptRunsParallel),
    scriptNestingDepth: numberValue(values.scriptNestingDepth),
    scriptAnswerMaxKb: numberValue(values.scriptAnswerMaxKb),
    // Off unless a form switched it on.
    allowTemporaryObjects: values.allowTemporaryObjects === true,
    // On unless a form switched it off.
    scriptLibrary: values.scriptLibrary !== false,
    guides: values.guides !== false,
    // Off unless a form switched it on.
    toolPrompts: values.toolPrompts === true,
    // --set and --profile: undefined when not given, the launcher's defaults.
    set: wordValue(values.set, SET_NAMES),
    profile: textValue(values.profile),
    profiles: statedCustomProfiles(yaml),
    readOnlyHintActions: readOnlyHintActionsValue(values.readOnlyHintActions),
    batchOpenEnvelopes: numberValue(values.batchOpenEnvelopes),
    enableDataTools: values.enableDataTools === true,
    structuredContent: values.structuredContent === true,
    sqlLineBreak: wordValue(values.sqlLineBreak, SQL_LINE_BREAKS),
    sqlLineBreakSource: parameterSource(table, 'sqlLineBreak', argv, env, yaml),
    sessionKeepAliveMinutes: numberValue(values.sessionKeepAliveMinutes),
    // With a fault the start stops, so no list is in force.
    accessRestrictions: faulty
      ? undefined
      : readAccessRestrictions(argv, env, yaml),
    shutdownTimeout: numberValue(values.shutdownTimeout),
    host: textValue(values.host),
    port: numberValue(values.port),
    httpPath: textValue(values.httpPath),
    httpJsonResponse: flagValue(values.httpJsonResponse),
    allowedHosts: listValue(values.allowedHosts),
    allowedOrigins: listValue(values.allowedOrigins),
    enableDnsRebindingProtection:
      flagValue(values.enableDnsRebindingProtection) ?? false,
    tls: tlsConfigOf(values),
    protocol: wordValue(values.protocol, PROTOCOL_OPTIONS),
  };
}
