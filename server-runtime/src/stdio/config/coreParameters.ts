/**
 * `mcp-abap-adt`'s parameter table: the destination, the
 * browser and the login, beside lib's shared rows. Nothing of the HTTP
 * binaries is here; the CLI or YAML form of one of their options — or any
 * form of `--transport`, which is gone — stops the start naming the binary
 * that serves it. Their environment variables are not read.
 */

import {
  ACCESS_RESTRICTION_ROWS,
  ALLOW_TEMPORARY_OBJECTS_ROW,
  BATCH_KEEP_RAW_PARTS_ROW,
  BATCH_OPEN_ENVELOPES_ROW,
  BATCH_PARTS_PER_ENVELOPE_ROW,
  CONF_ROW,
  DESTINATION_KEY_ENV,
  DESTINATION_KEYS,
  type DestinationKey,
  ENABLE_DATA_TOOLS_ROW,
  flagValue,
  GUIDES_ROW,
  HTTP_OPTIONS_REMOVED,
  type IServerConfig,
  numberValue,
  type Parameter,
  ParameterRefusal,
  type ParameterTable,
  type ParameterValue,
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
  type RemovedParameter,
  RFC_MAPPING,
  readAccessRestrictions,
  readBufferSettings,
  readOnlyHintActionsValue,
  readParameters,
  readRfcAllow,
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
  STATE_IDLE_CLI,
  STATE_IDLE_YAML,
  STRUCTURED_CONTENT_ROW,
  statedCustomProfiles,
  TLS_OPTIONS_REMOVED,
  TOOL_PROMPTS_ROW,
  textValue,
  transportRemoved,
  wordValue,
  type YamlConfig,
} from '@mcp-abap-adt/lib/config';
import type { ProtocolOption } from '@mcp-abap-adt/lib/embeddable';
import { coreToolSets, type ToolSets } from '@mcp-abap-adt/lib/tool-set';
import { SYSTEM_TYPE_ROW, SYSTEM_TYPES } from '@mcp-abap-adt/responsible-rules';
import { refuseActionFaults, withoutActionLists } from '../../profiles.js';
import {
  STDIO_MESSAGE_LIMIT,
  STDIO_MIN_MESSAGE_LIMIT,
  STDIO_READ_MARGIN,
} from '../boundedStdioTransport';
import { resolveEnvFilePath } from './envResolver';

const DESTINATION = 'DESTINATION AND LOGIN';

/** How an expired session is renewed (`--renewal`). */
const RENEWALS = ['refresh-then-login', 'refresh-only'] as const;

/** The connection types (`--connection-type`). */
const CONNECTION_TYPES = ['http', 'rfc'] as const;

/** `--deferred-logon`'s and `--restore-session`'s CLI forms, as the refusal names them. */
const DEFERRED_LOGON_CLI = '--deferred-logon';
const RESTORE_SESSION_CLI = '--restore-session';

/** The destination, browser and login rows: core's own. */
export const CORE_ROWS: readonly Parameter[] = [
  {
    key: 'mcpDestination',
    cli: '--mcp',
    yaml: 'mcp',
    kind: 'string',
    section: DESTINATION,
    help: 'The destination this start serves: a stored destination by name, its service key or session under the auth-broker path (service-keys/, sessions/). One start serves one destination: --mcp, or the env file (--env or --env-path), never both; for several systems, one config and one process each',
  },
  {
    key: 'envDestination',
    cli: '--env',
    yaml: 'env',
    kind: 'string',
    section: DESTINATION,
    help: 'The destination this start serves, as an env file by destination name (resolved to sessions/<name>.env). Excludes --mcp and --env-path',
  },
  {
    key: 'envPath',
    cli: '--env-path',
    env: 'MCP_ENV_PATH',
    yaml: 'env-path',
    kind: 'string',
    section: DESTINATION,
    help: 'The destination this start serves, as an env file by explicit path (or a file name relative to the working directory). Excludes --mcp and --env',
  },
  {
    key: 'authBrokerPath',
    cli: '--auth-broker-path',
    env: 'AUTH_BROKER_PATH',
    yaml: 'auth-broker-path',
    kind: 'string',
    section: DESTINATION,
    help: "The stores' base directory, which holds service-keys/, sessions/ and conf/ (default: the platform paths). --conf @<name> looks for conf/<name>.yaml in the folder given by --auth-broker-path on the command line or AUTH_BROKER_PATH, never by this key: the file is found before it is read",
  },
  {
    key: 'unsafe',
    cli: '--unsafe',
    env: 'MCP_UNSAFE',
    yaml: 'unsafe',
    kind: 'flag',
    section: DESTINATION,
    help: 'Write named sessions to disk instead of keeping them in memory',
  },
  {
    key: 'browser',
    cli: '--browser',
    env: 'MCP_BROWSER',
    yaml: 'browser',
    kind: 'string',
    section: DESTINATION,
    help: 'Browser for a login: system (default), auto, chrome, edge, firefox, none, headless (none and headless: the URL on stderr). Excludes --browser-program',
  },
  {
    key: 'browserProgram',
    cli: '--browser-program',
    env: 'MCP_BROWSER_PROGRAM',
    yaml: 'browser-program',
    kind: 'string',
    section: DESTINATION,
    help: 'The program that opens the login URL instead of a --browser name (Linux: an executable, macOS: an application, Windows: a program). Excludes --browser',
  },
  {
    key: 'renewal',
    cli: '--renewal',
    env: 'MCP_RENEWAL',
    yaml: 'renewal',
    kind: 'enum',
    values: RENEWALS,
    section: DESTINATION,
    help: 'How an expired session is renewed: refresh, then log in (default); or refresh only, never a login',
  },
  {
    key: 'browserAuthPort',
    cli: '--browser-auth-port',
    env: 'MCP_BROWSER_AUTH_PORT',
    yaml: 'browser-auth-port',
    kind: 'port',
    section: DESTINATION,
    help: 'Login callback port, 1-65535 (default: 61001)',
  },
  {
    key: 'deferredLogon',
    cli: DEFERRED_LOGON_CLI,
    env: 'MCP_DEFERRED_LOGON',
    yaml: 'deferred-logon',
    kind: 'flag',
    section: DESTINATION,
    help: 'Start without contacting the SAP system: the tools are listed at once and the first tool call logs on. Default: off — the start logs on and exits 1 when it fails',
  },
  {
    key: 'restoreSession',
    cli: RESTORE_SESSION_CLI,
    env: 'MCP_RESTORE_SESSION',
    yaml: 'restore-session',
    kind: 'flag',
    section: DESTINATION,
    help: "With --deferred-logon: the first tool call takes up the destination's one leftover session instead of logging on. Refused without --deferred-logon",
    // A template used as it is states nothing a start without
    // --deferred-logon refuses.
    unstatedInTemplate: true,
  },
  {
    key: 'connectionType',
    cli: '--connection-type',
    env: 'SAP_CONNECTION_TYPE',
    yaml: 'connection-type',
    kind: 'enum',
    values: CONNECTION_TYPES,
    section: DESTINATION,
    help: 'SAP connection type, required for a destination. rfc needs the SAP NW RFC SDK',
  },
];

/**
 * The RFC address, the client and the logon language, in
 * `--connection-type`'s form: `SAP_X` → `--x` → `x`. Each is read as stated
 * — no default, no derivation; the destination's own `.env` ranks between
 * the environment and YAML (the broker factory merges them).
 */
const DESTINATION_KEY_HELP: Readonly<Record<DestinationKey, string>> = {
  ashost:
    'RFC: the application server host; with --sysnr, the application-server address',
  sysnr:
    'RFC: the system number of the application server (two digits). In YAML quote it ("00"): unquoted, YAML reads digits as a number and drops their leading zeros',
  mshost:
    'RFC: the message server host; with --msserv or --sysid and --group, the message-server address',
  msserv: 'RFC: the message server service (name or port)',
  sysid: 'RFC: the system id, which names the message server service',
  group: 'RFC: the logon group of the message server, required with --mshost',
  saprouter: 'RFC: the SAProuter string, with either address',
  client:
    'The SAP client; required over RFC. In YAML quote it ("001"): unquoted, YAML reads digits as a number and drops their leading zeros',
  language:
    'The logon language (RFC, required) and the master language of created objects',
};

/** The quoted examples the template writes for the destination's digit keys. */
const DESTINATION_KEY_EXAMPLE: Readonly<
  Partial<Record<DestinationKey, string>>
> = {
  sysnr: '"00"',
  client: '"001"',
};

export const DESTINATION_KEY_ROWS: readonly Parameter[] = DESTINATION_KEYS.map(
  (key) => ({
    key,
    cli: `--${key}`,
    env: DESTINATION_KEY_ENV[key],
    yaml: key,
    kind: 'string',
    section: DESTINATION,
    help: DESTINATION_KEY_HELP[key],
    ...(DESTINATION_KEY_EXAMPLE[key] === undefined
      ? {}
      : { templateExample: DESTINATION_KEY_EXAMPLE[key] }),
  }),
);

/** The message server's five keys (`--mshost`, `--msserv`, `--sysid`, `--group`, `--saprouter`). */
export const MESSAGE_SERVER_KEYS = [
  'mshost',
  'msserv',
  'sysid',
  'group',
  'saprouter',
] as const satisfies readonly DestinationKey[];

/**
 * The message server's rows of {@link DESTINATION_KEY_ROWS}, as 19.1.0
 * exported them; the table carries every destination key.
 */
export const MESSAGE_SERVER_ROWS: readonly Parameter[] =
  DESTINATION_KEY_ROWS.filter((row) =>
    MESSAGE_SERVER_KEYS.some((key) => key === row.key),
  );

/** The longest login bound: a day. */
export const MAX_LOGIN_TIMEOUT_SECONDS = 86_400;

/** Whether `text` is one or more ASCII digits. Plain code. */
function isDigits(text: string): boolean {
  if (text.length === 0) return false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    if (c < 48 || c > 57) return false;
  }
  return true;
}

/** A configured value as a parameter's reader takes it (`Parameter.parse`). */
type ConfiguredValue = Parameters<NonNullable<Parameter['parse']>>[0];

/**
 * `--login-timeout`'s value: a whole number of seconds from 1 to 86 400,
 * read by plain code — digits only, as a string or a YAML number.
 */
export function parseLoginTimeout(raw: ConfiguredValue, name: string): number {
  const text = typeof raw === 'string' ? raw.trim() : String(raw);
  const value =
    typeof raw === 'number'
      ? raw
      : isDigits(text)
        ? Number.parseInt(text, 10)
        : Number.NaN;
  if (
    !Number.isInteger(value) ||
    value < 1 ||
    value > MAX_LOGIN_TIMEOUT_SECONDS
  ) {
    throw new ParameterRefusal(
      `Invalid ${name}: "${text}". Must be a whole number of seconds from 1 to ${MAX_LOGIN_TIMEOUT_SECONDS}`,
    );
  }
  return value;
}

/**
 * `--login-timeout` / `MCP_LOGIN_TIMEOUT` / `login-timeout`: the bound
 * on each login, opt-in. No default: without it a login ends on its result,
 * the user's refusal or its request's end.
 */
export const LOGIN_TIMEOUT_ROW: Parameter = {
  key: 'loginTimeout',
  cli: '--login-timeout',
  env: 'MCP_LOGIN_TIMEOUT',
  yaml: 'login-timeout',
  kind: 'custom',
  parse: parseLoginTimeout,
  valueHint: '=<seconds>',
  section: DESTINATION,
  help: `Ends a browser login that has not finished after this many seconds (1-${MAX_LOGIN_TIMEOUT_SECONDS}). Default: none — a login ends when it finishes, the user refuses it, or its request ends`,
};

/** The refusal of a `--stdio-message-limit` value, in fixed words: the value is never echoed. */
export function stdioMessageLimitRefusal(name: string): string {
  return `Invalid ${name}: must be a whole number of bytes from ${STDIO_MIN_MESSAGE_LIMIT}`;
}

/**
 * `--stdio-message-limit`'s value: a whole number of bytes from
 * `STDIO_MIN_MESSAGE_LIMIT`, read by plain code — ASCII digits as a string,
 * or a YAML integer; a list, a mapping, a boolean or a fraction is refused.
 */
export function parseStdioMessageLimit(
  raw: ConfiguredValue,
  name: string,
): number {
  const value =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && isDigits(raw.trim())
        ? Number.parseInt(raw.trim(), 10)
        : Number.NaN;
  if (!Number.isSafeInteger(value) || value < STDIO_MIN_MESSAGE_LIMIT) {
    throw new ParameterRefusal(stdioMessageLimitRefusal(name));
  }
  return value;
}

/**
 * `--stdio-message-limit` / `MCP_STDIO_MESSAGE_LIMIT` / `stdio-message-limit`:
 * the server's assumption about the most bytes the stdio client buffers.
 * Absent (or blank): the MCP SDK client's default read buffer
 * (`STDIO_DEFAULT_MAX_BUFFER_SIZE`, 10 MiB). The server writes no frame
 * longer than this less one read (`STDIO_READ_MARGIN`).
 */
export const STDIO_MESSAGE_LIMIT_ROW: Parameter = {
  key: 'stdioMessageLimit',
  cli: '--stdio-message-limit',
  env: 'MCP_STDIO_MESSAGE_LIMIT',
  yaml: 'stdio-message-limit',
  kind: 'custom',
  parse: parseStdioMessageLimit,
  valueHint: '=<bytes>',
  section: 'OPTIONS',
  help: `The server's assumption about the most bytes the MCP client buffers for one stdio message; it changes nothing in the client, and a value above the client's real buffer brings the disconnect back. Default (not given or blank): ${STDIO_MESSAGE_LIMIT}, the MCP SDK client's default read buffer. The server writes no message longer than this less ${STDIO_READ_MARGIN} bytes, room for one read of the client (verified for Node, Python MCP and the TS SDK on Bun); a client that reads larger chunks needs a correspondingly lower value. A longer answer is answered an error naming both sizes. A whole number of bytes from ${STDIO_MIN_MESSAGE_LIMIT}`,
};

/**
 * `--auth-debug` / `auth-debug`: the token providers' debug line names
 * a refused request's secrets by their first and last four characters. The
 * command line and the configuration file only — no environment variable
 * turns it on.
 */
export const AUTH_DEBUG_ROW: Parameter = {
  key: 'authDebug',
  cli: '--auth-debug',
  yaml: 'auth-debug',
  kind: 'flag',
  section: DESTINATION,
  help: "Auth debugging: the token providers' debug lines go to stderr, and a refused token request's line names the first and last four characters of each secret it sent. No environment variable. Off by default",
};

/**
 * The login bound as the user set it, for the login-bound sentence: the form it came
 * from (`parameterSource`) with its value — `` `--login-timeout=300` ``,
 * `` `MCP_LOGIN_TIMEOUT=300` ``, or `` `login-timeout: 300` in the
 * configuration file ``.
 */
export function statedLoginTimeout(seconds: number, source?: string): string {
  if (source === LOGIN_TIMEOUT_ROW.env) {
    return `\`${LOGIN_TIMEOUT_ROW.env}=${seconds}\``;
  }
  if (source !== undefined && !source.startsWith('--')) {
    return `\`${LOGIN_TIMEOUT_ROW.yaml}: ${seconds}\` in the configuration file`;
  }
  return `\`${LOGIN_TIMEOUT_ROW.cli}=${seconds}\``;
}

/** `--allow-destination-header`: there is no header to allow any more. */
const ALLOW_DESTINATION_HEADER_REMOVED = {
  cli: ['--allow-destination-header'],
  yaml: ['allow-destination-header'],
  words: (form: string) =>
    `${form} is gone: \`mcp-abap-adt\` serves the destination it is started with (--mcp, --env, --env-path); the HTTP binaries take credentials only from \`x-sap-*\` headers`,
};

/**
 * Removed from stdio in 20.1.1: stdio has no idle bound. The server's life and
 * its held state are the client's — a stop tool, the client closing stdin,
 * the backend's answer or the process's shutdown ends them, never the
 * server's clock. The CLI flag and the YAML key, stated to stdio, stop the
 * start, so a configuration that states a bound is never silently ignored.
 * `MCP_STATE_IDLE_MINUTES` is not read: it is the HTTP binaries'
 * environment variable, and a binary does not read another binary's (an
 * environment is inherited). The HTTP binaries keep the bound.
 */
export const STATE_IDLE_REMOVED_FROM_STDIO: RemovedParameter = {
  cli: [STATE_IDLE_CLI],
  yaml: [STATE_IDLE_YAML],
  words: (form: string) =>
    `${form} was removed from \`mcp-abap-adt\` in 20.1.1: stdio has no idle bound — held state ends by its stop tool, the client closing stdin, the backend or the shutdown; remove it from the configuration (the HTTP binaries keep it)`,
};

/** Removed in 16.0.0: its only purpose was to switch off the working directory's .env. */
const AUTH_BROKER_REMOVED = {
  cli: ['--auth-broker'],
  env: ['MCP_USE_AUTH_BROKER'],
  yaml: ['auth-broker'],
  words: (form: string) =>
    `${form} was removed in 16.0.0 — remove it from the configuration`,
};

/**
 * core's table for a family's sets: its rows, the shared rows, and what it
 * refuses — the family's removed `--exposition` among them, naming the stdio
 * binary its words asked for. `mcp-abap-adt-compact` is this table with
 * compact's sets.
 */
export function coreParameters(
  toolSet: ToolSets,
  program = 'mcp-abap-adt',
): ParameterTable {
  return {
    program,
    served: 'stdio',
    rows: [
      CONF_ROW,
      SYSTEM_TYPE_ROW,
      ...CORE_ROWS,
      ...DESTINATION_KEY_ROWS,
      LOGIN_TIMEOUT_ROW,
      AUTH_DEBUG_ROW,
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
      STDIO_MESSAGE_LIMIT_ROW,
      ...ACCESS_RESTRICTION_ROWS,
    ],
    removed: [
      toolSet.expositionRemoved('stdio'),
      transportRemoved('stdio'),
      ALLOW_DESTINATION_HEADER_REMOVED,
      AUTH_BROKER_REMOVED,
      STATE_IDLE_REMOVED_FROM_STDIO,
      SSE_OPTIONS_REMOVED,
      HTTP_OPTIONS_REMOVED,
      TLS_OPTIONS_REMOVED,
    ],
    // YAML `profiles`: the config file's own tool profiles.
    mappings: [PROFILES_MAPPING, RFC_MAPPING],
  };
}

/** `mcp-abap-adt`'s table: core's, the set and the profile chosen at the start. */
export const CORE_PARAMETERS: ParameterTable = coreParameters(coreToolSets);

/**
 * What `mcp-abap-adt` reads: the shared values and the destination's. No idle
 * bound: stdio states none (`STATE_IDLE_REMOVED_FROM_STDIO`).
 */
export interface CoreConfig extends Omit<IServerConfig, 'stateIdleMinutes'> {
  /**
   * `--protocol` / `MCP_PROTOCOL` / `protocol`: `auto` (the default) or
   * `legacy`, handed to the server (`StdioServerOptions.protocol`).
   */
  protocol?: ProtocolOption | undefined;
  /** The env file, resolved (`--env` / `--env-path` / `MCP_ENV_PATH`). */
  envFile?: string | undefined;
  /** Alias of `envFile`, kept for configs made by hand. */
  envFilePath?: string | undefined;
  /** `--env` / `env` as the user gave it: a destination name or a path */
  envDestination?: string | undefined;
  /** `--env-path` / `MCP_ENV_PATH` / `env-path` as the user gave it */
  envPath?: string | undefined;
  /**
   * The parameter `envFile` came from, as the user gave it: `--env`,
   * `--env-path`, `MCP_ENV_PATH`, `env (config file)`, or
   * `env-path (config file)`.
   */
  envFileSource?: string | undefined;
  /** The stores' base directory */
  authBrokerPath?: string | undefined;
  /** Default MCP destination from --mcp parameter */
  mcpDestination?: string | undefined;
  /** Write named sessions to disk (`--unsafe`) */
  unsafe?: boolean | undefined;
  /**
   * `--deferred-logon`: the start contacts no SAP system and the first tool
   * call logs on (#353); off, the start logs on and exits 1 when it fails.
   */
  deferredLogon?: boolean | undefined;
  /**
   * `--restore-session`: with `deferredLogon`, the first tool call takes up
   * the destination's one leftover session. `undefined` when no form states
   * it; stated without `deferredLogon` it is refused (`readCoreConfig`).
   */
  restoreSession?: boolean | undefined;
  /**
   * The form `restoreSession` came from: `--restore-session`,
   * `MCP_RESTORE_SESSION`, or `restore-session (config file)`.
   */
  restoreSessionSource?: string | undefined;
  /**
   * The browser of a login (`--browser`): system (default), auto, chrome,
   * edge, firefox, none, headless — mapped by the platform to one of
   * auth-providers' browsers.
   */
  browser?: string | undefined;
  /** The program that opens the login URL (`--browser-program`); excludes `browser`. */
  browserProgram?: string | undefined;
  /** How an expired session is renewed (`--renewal`); default `refresh-then-login`. */
  renewal?: (typeof RENEWALS)[number] | undefined;
  /** Port for the login's callback (`--browser-auth-port`) */
  browserAuthPort?: number | undefined;
  /** `--login-timeout` in seconds: the bound on each login; absent: none. */
  loginTimeout?: number | undefined;
  /**
   * `--stdio-message-limit` in bytes: what the stdio client buffers at most;
   * absent: the MCP SDK client's default.
   */
  stdioMessageLimit?: number | undefined;
  /**
   * The form `loginTimeout` came from: `--login-timeout`,
   * `MCP_LOGIN_TIMEOUT`, or `login-timeout (config file)`.
   */
  loginTimeoutSource?: string | undefined;
  /** `--auth-debug`: the providers' debug lines on stderr, secrets in their prepared form. */
  authDebug?: boolean | undefined;
  /** SAP connection type: http or rfc; required for a destination, no default */
  connectionType?: (typeof CONNECTION_TYPES)[number] | undefined;
  /**
   * The form `connectionType` came from: `--connection-type`,
   * `SAP_CONNECTION_TYPE`, or `connection-type (config file)`. Only the CLI
   * form beats an `SAP_CONNECTION_TYPE` the env file brings (as in 15.x).
   */
  connectionTypeSource?: string | undefined;
  /** RFC: the application server host (`--ashost`, `SAP_ASHOST`, `ashost`). */
  ashost?: string | undefined;
  /** RFC: the system number (`--sysnr`, `SAP_SYSNR`, `sysnr`). */
  sysnr?: string | undefined;
  /** RFC: the message server host (`--mshost`, `SAP_MSHOST`, `mshost`). */
  mshost?: string | undefined;
  /** RFC: the message server service (`--msserv`, `SAP_MSSERV`, `msserv`). */
  msserv?: string | undefined;
  /** RFC: the system id (`--sysid`, `SAP_SYSID`, `sysid`). */
  sysid?: string | undefined;
  /** RFC: the logon group (`--group`, `SAP_GROUP`, `group`). */
  group?: string | undefined;
  /** RFC: the SAProuter string (`--saprouter`, `SAP_SAPROUTER`, `saprouter`). */
  saprouter?: string | undefined;
  /** The client (`--client`, `SAP_CLIENT`, `client`). */
  client?: string | undefined;
  /** The logon language (`--language`, `SAP_LANGUAGE`, `language`). */
  language?: string | undefined;
  /**
   * The form each destination key came from (`--<key>`, `SAP_<KEY>`, or
   * `<key> (config file)`): the CLI and the environment rank above the
   * destination's own means, YAML below them.
   */
  destinationKeySource?: Partial<Record<DestinationKey, string>> | undefined;
}

const str = textValue;

/**
 * core's configuration from the arguments (without the program's own two),
 * the environment and the loaded config file, read by core's table for
 * `toolSet` (core's two sets unless a sibling command passes its own). A removed
 * parameter (`--exposition` among them) or an invalid value throws a
 * `ParameterRefusal` in its words. `told`: the faults of the action lists and
 * the profiles are handed to it instead, and the caller stops the start
 * (`refuseActionFaults`); the configuration then states no restrictions.
 */
export function readCoreConfig(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  yaml: YamlConfig | null = null,
  toolSet: ToolSets = coreToolSets,
  told?: ((faults: readonly string[]) => void) | undefined,
): CoreConfig {
  const faulty = refuseActionFaults(argv, env, yaml, toolSet, told);
  const table = coreParameters(toolSet);
  const values = readParameters(
    faulty ? withoutActionLists(table) : table,
    argv,
    env,
    yaml,
  );
  const source = (key: string) => parameterSource(table, key, argv, env, yaml);

  const deferredLogon = flagValue(values.deferredLogon) ?? false;
  const restoreSession = flagValue(values.restoreSession);
  const restoreSessionSource = source('restoreSession');
  // Without the deferred logon the start takes up the destination's
  // leftover session on its own: a restore flag stated there, `true` or
  // `false`, would be ignored in silence, so it stops the start.
  if (restoreSession !== undefined && !deferredLogon) {
    throw new ParameterRefusal(
      `${restoreSessionSource ?? RESTORE_SESSION_CLI} needs ${DEFERRED_LOGON_CLI}: a start without it takes up the destination's leftover session on its own`,
    );
  }

  const envDestination = str(values.envDestination);
  const envPath = str(values.envPath);
  const authBrokerPath = str(values.authBrokerPath);
  // Two names for the env file, or a stored destination beside one: one of
  // them would be ignored, so the start is refused naming both as used.
  const envDestinationSource = source('envDestination') ?? '--env';
  const envPathSource = source('envPath') ?? '--env-path';
  if (envDestination !== undefined && envPath !== undefined) {
    throw new ParameterRefusal(
      `${envDestinationSource} and ${envPathSource} both name the env file: give one of them`,
    );
  }
  const mcpDestination = str(values.mcpDestination);
  if (
    mcpDestination !== undefined &&
    (envDestination !== undefined || envPath !== undefined)
  ) {
    const fileSource =
      envPath !== undefined ? envPathSource : envDestinationSource;
    throw new ParameterRefusal(
      `${source('mcpDestination') ?? '--mcp'} and ${fileSource} both name the destination: give --mcp (a stored destination) or the env file, not both`,
    );
  }
  // --env: a destination name (sessions/<name>.env under the platform paths);
  // --env-path: an explicit path. Nothing is looked up in the working
  // directory: a .env there is read only when named (--env-path=./.env).
  const envFile = resolveEnvFilePath({
    envDestination,
    envPath,
    authBrokerPath,
  });

  return {
    configFile: str(values.configFile),
    systemType: wordValue(values.systemType, SYSTEM_TYPES),
    // Never written to process.env: the launcher resolves it against the
    // env file's SAP_SYSTEM_TYPE (effectiveSystemType), as for the
    // connection type, and passes it to the server.
    systemTypeSource: source('systemType'),
    batchKeepRawParts: values.batchKeepRawParts === true,
    batchPartsPerEnvelope: numberValue(values.batchPartsPerEnvelope),
    requestsInFlight: numberValue(values.requestsInFlight),
    readBuffer: readBufferSettings(table, values, argv, env, yaml),
    resourceMaxMb: numberValue(values.resourceMaxMb),
    resourceDir: textValue(values.resourceDir),
    resourceDirSource: source('resourceDir'),
    scriptDir: textValue(values.scriptDir),
    scriptParallelCalls: numberValue(values.scriptParallelCalls),
    scriptRunsParallel: numberValue(values.scriptRunsParallel),
    scriptNestingDepth: numberValue(values.scriptNestingDepth),
    scriptAnswerMaxKb: numberValue(values.scriptAnswerMaxKb),
    rfcModules: readRfcAllow(yaml),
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
    sqlLineBreakSource: source('sqlLineBreak'),
    sessionKeepAliveMinutes: numberValue(values.sessionKeepAliveMinutes),
    protocol: wordValue(values.protocol, PROTOCOL_OPTIONS),
    // With a fault the start stops, so no list is in force.
    accessRestrictions: faulty
      ? undefined
      : readAccessRestrictions(argv, env, yaml),
    shutdownTimeout: numberValue(values.shutdownTimeout),
    stdioMessageLimit: numberValue(values.stdioMessageLimit),
    mcpDestination,
    envDestination,
    envPath,
    envFile,
    envFilePath: envFile,
    // At most one of the path and the name is given (refused above).
    envFileSource:
      envFile === undefined
        ? undefined
        : envPath
          ? source('envPath')
          : source('envDestination'),
    authBrokerPath,
    unsafe: flagValue(values.unsafe) ?? false,
    deferredLogon,
    restoreSession,
    restoreSessionSource,
    browser: str(values.browser),
    browserProgram: str(values.browserProgram),
    renewal: wordValue(values.renewal, RENEWALS),
    browserAuthPort: numberValue(values.browserAuthPort),
    loginTimeout: numberValue(values.loginTimeout),
    authDebug: values.authDebug === true,
    loginTimeoutSource:
      values.loginTimeout === undefined ? undefined : source('loginTimeout'),
    connectionType: wordValue(values.connectionType, CONNECTION_TYPES),
    connectionTypeSource: source('connectionType'),
    ...destinationKeysOf(values, source),
  };
}

/** The destination keys set, each with its source; an unset one has no key. */
function destinationKeysOf(
  values: Record<string, ParameterValue>,
  source: (key: string) => string | undefined,
): Pick<CoreConfig, DestinationKey | 'destinationKeySource'> {
  const out: Pick<CoreConfig, DestinationKey> = {};
  const sources: Partial<Record<DestinationKey, string>> = {};
  for (const key of DESTINATION_KEYS) {
    const value = str(values[key]);
    if (value === undefined) continue;
    out[key] = value;
    const from = source(key);
    if (from !== undefined) sources[key] = from;
  }
  return { ...out, destinationKeySource: sources };
}
