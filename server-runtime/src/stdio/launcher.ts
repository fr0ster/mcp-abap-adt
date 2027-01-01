import * as path from 'node:path';
import { classify, logFields } from '@mcp-abap-adt/auth-errors';
import { InMemoryBackgroundRuns } from '@mcp-abap-adt/background-runs-memory';
import type { SapConfig } from '@mcp-abap-adt/connection';
import type { IBrowser } from '@mcp-abap-adt/interfaces-auth';
import type { ILogger } from '@mcp-abap-adt/interfaces-utils';
import {
  assertDestinationName,
  browserCallbackStrategy,
  connectionCauseOf,
  errorClassOf,
  isNotConnected,
} from '@mcp-abap-adt/lib/auth';
import {
  ApprovedEndpointError,
  abapGitEndpointsFileOf,
  answerVersionOrHelp,
  DESTINATION_KEY_ENV,
  DESTINATION_KEYS,
  type DestinationKeyValues,
  generateHelp,
  type LauncherEdges,
  libInstances,
  partsPerEnvelopeStartLine,
  processEdges,
  readApprovedEndpointsFile,
  readStartupConfig,
  SQL_LINE_BREAK_ENV,
  SQL_LINE_BREAKS,
} from '@mcp-abap-adt/lib/config';
import {
  InstanceBatch,
  InstanceEnvelopes,
  LeftoverSessions,
  OwnPromptsHost,
  runtimeDirectory,
  sapAnswerOf,
  shippedCodeAnalyzer,
  skipSapAnswers,
  substringLineMatch,
  temporaryLinksServed,
  temporaryObjectsServed,
  workaroundStartLine,
} from '@mcp-abap-adt/lib/embeddable';
import {
  logOffAtOnce,
  type StateLogger,
  stderrStateLogger,
} from '@mcp-abap-adt/lib/state';
import {
  coreToolSets,
  restrictedStart,
  scriptWritesOf,
  type ToolSet,
  type ToolSets,
} from '@mcp-abap-adt/lib/tool-set';
import {
  type AuthDisplayConfig,
  formatAuthConfigForDisplay,
  thrownAs,
} from '@mcp-abap-adt/lib/utils';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import { answerInitConf, confFolder, confTemplate } from '../initConf.js';
import {
  launcherProfileRules,
  launcherSet,
  launcherStart,
  startFaultsWords,
  storedAtStart,
} from '../profiles.js';
import { launcherResourceProviders } from '../resourceProviders.js';
import { type LauncherResources, launcherResources } from '../scriptRuns.js';
import { secondCopyLine } from '../secondCopy.js';
import {
  AuthBrokerFactory,
  BrowserChoiceError,
  browserFor,
  browserOf,
  destinationFailureOf,
  destinationFailureWords,
  type IAuthBrokerFactoryConfig,
  promptLogger,
  type StartDestinationKeys,
} from './auth';
import {
  type CoreConfig,
  coreParameters,
  MESSAGE_SERVER_KEYS,
  readCoreConfig,
  statedLoginTimeout,
} from './config/coreParameters';
import {
  readEnvFileContext,
  withEnvFileContext,
} from './config/envFileContext';
import { getPlatformPaths } from './config/platformPaths';
import { StdioServer } from './StdioServer.js';
import {
  installShutdown,
  type ShutdownProcess,
  startBirth,
} from './shutdown.js';

const stderrLogger: ILogger = {
  info: (message, ...meta) => console.error(message, ...meta),
  warn: (message, ...meta) => console.error(message, ...meta),
  error: (message, ...meta) => console.error(message, ...meta),
  debug: (message, ...meta) => console.error(message, ...meta),
};

const silentLogger: ILogger = {
  info: () => {},
  warn: () => {},
  error: () => {},
  debug: () => {},
};
const loggerForTransport =
  process.env.DEBUG_AUTH_LOG === 'true' ? stderrLogger : silentLogger;

/** The one line `--auth-debug` prints at the start. */
export const AUTH_DEBUG_WARNING =
  "[MCP] --auth-debug is on: a refused token request's debug line on stderr names the first and last four characters of each secret it sent";

/**
 * The state's lifecycle lines — a cleanup that failed, an observer that
 * threw — on stderr whatever DEBUG_AUTH_LOG says: they are what an
 * operator needs to see, and the transport logger is silent by default.
 */
export const stateLoggerForTransport: StateLogger = stderrStateLogger;

// Keep strong reference to running server instance to avoid premature GC/exit
let activeServer: StdioServer | undefined;

/**
 * Additional help sections specific to v2 server
 */
const V2_HELP_SECTIONS = `
ENVIRONMENT VARIABLES:

  MCP Server Configuration:
    MCP_ENV_PATH                   Explicit .env file path (same as --env-path)
    MCP_UNSAFE                     Write named destinations' sessions to disk (true|false)
    MCP_DEFERRED_LOGON             Start without contacting SAP; the first tool call logs on (true|false)
    MCP_RESTORE_SESSION            With MCP_DEFERRED_LOGON: the first tool call takes up the leftover session (true|false)
    MCP_ENABLE_DATA_TOOLS          Serve the data tools: GetSqlQuery, GetTableContents (true|false)
    MCP_BROWSER                    Browser for a login: system|auto|chrome|edge|firefox|none|headless
    MCP_BROWSER_PROGRAM            The program that opens the login URL (excludes MCP_BROWSER)
    MCP_RENEWAL                    refresh-then-login (default) | refresh-only (never a login)
    MCP_BROWSER_AUTH_PORT          Login callback port, 1-65535 (default: 61001)

  Auth-Broker:
    DEBUG_AUTH_LOG                 Enable debug logging for auth-broker (true|false)
    AUTH_BROKER_PATH               Base directory of service-keys/ and sessions/

  Debug Options:
    DEBUG_CONNECTORS               Enable connector debug logging (true|false)
    DEBUG_CONNECTION_MANAGER       Enable connection manager debug logging (true|false)
    HANDLER_LOG_SILENT             Disable all handler logs (true|false)

AUTHENTICATIONS (exactly three; a .env or service key stating another is refused):
    basic   SAP_AUTH_TYPE=basic            user and password, HTTP or RFC
    snc     SAP_AUTH_TYPE=snc              RFC only, no user, no password
    jwt     SAP_AUTH_TYPE=jwt, SAP_GRANT_TYPE=authorization_code   browser login
  A token you hold (SAP_GRANT_TYPE=none) is not served over stdio: send it in the
  x-sap-jwt-token header to mcp-abap-adt-http, or create the session with
  mcp-auth.

SAP CONNECTION (.env file; secrets and the session live here, never in YAML):

  Basic Authentication (on-premise):
    SAP_URL                        SAP system URL (required over HTTP; never over RFC)
    SAP_CLIENT                     SAP client number (required over RFC)
    SAP_AUTH_TYPE                  Authentication type: basic|snc|jwt (required)
    SAP_CONNECTION_TYPE            Connection type: http|rfc (required for a destination)
                                   Precedence: --connection-type, then the environment
                                   or, where it has none, this file, then YAML
    SAP_SYSTEM_TYPE                SAP system type: cloud | onprem | legacy (same as --system-type)
                                   Required for a destination and for the inspection mode (no
                                   destination): no default, never guessed (not from the auth
                                   type, not from the URL); it decides the tools offered (its
                                   ADT type table: e.g. Programs need onprem), the connector
                                   and how the system's answers are read
    SAP_USERNAME                   SAP username (required for basic auth)
    SAP_PASSWORD                   SAP password (required for basic auth)
    SAP_LANGUAGE                   Logon language (required over RFC) and master language
                                   of created objects (e.g., EN, DE)
    SAP_SQL_LINE_BREAK             How the data tools send an SQL statement's line
                                   breaks: crlf | lf (same as --sql-line-break; not set:
                                   crlf). Precedence as SAP_CONNECTION_TYPE

  SNC (passwordless logon over RFC; no SAP_USERNAME, no SAP_PASSWORD):
    SAP_AUTH_TYPE=snc with SAP_CONNECTION_TYPE=rfc (or --connection-type=rfc)
    SAP_SNC_PARTNERNAME            The system's SNC name (required)
    SAP_SNC_QOP, SAP_SNC_LIB, SAP_SNC_MYNAME   Optional

  JWT/OAuth2 Authentication (SAP_GRANT_TYPE is required with jwt):
    SAP_GRANT_TYPE                 authorization_code (browser login)
    SAP_JWT_TOKEN                  The session's token (written by mcp-auth or the server)
    SAP_REFRESH_TOKEN              Refresh token (the server stores the one it obtains)
    SAP_UAA_URL                    UAA URL for OAuth2
    SAP_UAA_CLIENT_ID              UAA Client ID
    SAP_UAA_CLIENT_SECRET          UAA Client Secret
    An XSUAA service key needs XSUAA_MCP_URL (the system's URL) in sessions/<destination>.env

  RFC Connection (any system with SAP NW RFC SDK):
    --connection-type=rfc          Enables RFC transport via SADT_REST_RFC_ENDPOINT
                                   (or SAP_CONNECTION_TYPE=rfc in the .env or the environment)
    An RFC destination states one address, its client and its language, and no
    SAP_URL; nothing is derived from a URL and nothing has a default. An HTTP
    destination may state them beside SAP_URL: a script's mcp.rfcCall goes there,
    ADT stays on HTTP. Each key is
    also --<key> and the YAML key <key> (ashost, sysnr, mshost, ..., client,
    language). Precedence: the CLI, then the process environment, then this file,
    then YAML:
    SAP_ASHOST, SAP_SYSNR          An application server: its host and system number
    SAP_MSHOST                     Or a message server: its host,
    SAP_MSSERV / SAP_SYSID         its service (name or port) or system id, or both,
    SAP_GROUP                      and its logon group (required with SAP_MSHOST)
    SAP_SAPROUTER                  SAProuter string, with either address
    SAP_CLIENT, SAP_LANGUAGE       Required
    SAP_USERNAME, SAP_PASSWORD     Basic authentication (SNC takes neither)
    Requires: @mcp-abap-adt/sap-rfc-lite (an optional dependency, prebuilt for
    linux-x64 glibc, win32-x64 and darwin-arm64, nothing compiled on install;
    npm ls -g @mcp-abap-adt/sap-rfc-lite shows (empty) when it was left out) and,
    at run time, the SAP NW RFC library: SAP GUI's 64-bit sapnwrfc.dll in System32
    on Windows, else the SAP NW RFC SDK on the library search path

  System Context (first found wins; reads are unaffected):
    SAP_RESPONSIBLE                Responsible person of created objects, always sent. First
                                   found: the tool's argument; SAP_RESPONSIBLE in the
                                   destination's own .env (--env / --env-path file, or
                                   sessions/<destination>.env), then in the environment. Else
                                   the login: on-premise the destination's SAP_USERNAME, the
                                   environment's SAP_USERNAME; on a cloud system only the
                                   system's user. A create that finds none is refused (SNC, a
                                   token), a message class included.
    SAP_MASTER_SYSTEM              Master system of created objects (no tool takes it as an
                                   argument). First found: the destination's .env; the
                                   environment; on a cloud system, the system id.
                                   Otherwise left out of the request, never refused
                                   The environment is read once: later changes are not picked up
    SAP_DEBUG_TERMINAL_ID          The debugger's terminal id and IDE id (where the debugger is served),
    SAP_DEBUG_IDE_ID               each on its own. First found: the destination's .env; the
                                   environment. Else random per instance. A shared IDE id shares
                                   the user's catches without the system's listener conflict
    SAP_DEBUG_BREAKPOINT_CONFLICT  replace (default) or refuse-if-held: whether a take-over of
                                   the debugger, and every later change of its breakpoints, first
                                   asks if another debugger listens for the same SAP user, and
                                   refuses if so (a start without take-over always asks). First
                                   found: the destination's .env; the environment

  Streamable HTTP is served by mcp-abap-adt-http (@mcp-abap-adt/http), with credentials
  from each request's x-sap-* headers.

GENERATING A .ENV:
  Install the CLI: npm install -g @mcp-abap-adt/auth-broker-cli
  Generate .env: mcp-auth --service-key <key.json> --output <file.env> --type abap|xsuaa
             or: mcp-auth --destination <name> --type abap|xsuaa   (mcp-auth --help lists the rest)
  A jwt .env must state SAP_GRANT_TYPE.
`;

/** The examples of core's help: stdio only, under the command's own name. */
function examples(program: string): string {
  return `
EXAMPLES:
  # A named destination (for MCP clients)
  ${program} --mcp=TRIAL

  # An env file by destination name, from the sessions store
  ${program} --env=trial

  # An explicit env file (a .env in the working directory is read only when named)
  ${program} --env-path=./.env

  # RFC connection (any system with SAP NW RFC SDK): the .env states its
  # address (SAP_ASHOST, SAP_SYSNR), SAP_CLIENT and SAP_LANGUAGE, no SAP_URL
  # (or SAP_CONNECTION_TYPE=rfc in the .env file)
  ${program} --env-path=my-system.env --connection-type=rfc

  # RFC to an application server stated on the command line
  ${program} --env-path=my-system.env --connection-type=rfc --ashost=<host> --sysnr=<NN> --client=<client> --language=<language>

  # RFC through a message server and a logon group
  ${program} --env-path=my-system.env --connection-type=rfc --mshost=<host> --sysid=<SID> --group=<group>

  # Explicit system type (required: onprem, cloud or legacy)
  ${program} --env-path=<system>.env --system-type=onprem

  # A YAML config file (a template is written when it does not exist)
  ${program} --conf=my-config.yaml
`;
}

/**
 * core's help: its own table (no HTTP option), the set's TOOLS
 * section, the environment. `mcp-abap-adt-compact` passes compact's sets and its own
 * name.
 */
export function coreHelp(
  options: { toolSet?: ToolSets; program?: string } = {},
): string {
  const toolSet = options.toolSet ?? coreToolSets;
  const program = options.program ?? 'mcp-abap-adt';
  return generateHelp(coreParameters(toolSet, program), {
    description:
      '  MCP server for SAP ABAP systems via ADT (ABAP Development Tools), over stdio:\n' +
      '  one destination through the auth broker. Streamable HTTP is mcp-abap-adt-http;\n' +
      '  a binary is its transport.',
    sections: [toolSet.toolsHelp('stdio'), V2_HELP_SECTIONS, examples(program)],
  });
}

/**
 * What a command passes the stdio launcher: the tools it serves, its own
 * name, its own version and its own npm package — nothing else. Everything the
 * launcher does — options, the destination, credentials, cancellation,
 * failures, shutdown — is stdio's, the same for any tool set:
 * `mcp-abap-adt` passes `coreToolSets`, `mcp-abap-adt-compact` compact's two
 * sets.
 */
export interface LauncherOptions {
  /**
   * The tools served: a family's two sets, of which `--set` chooses one and
   * `--profile` what the model sees. The data tools join either with
   * `--enable-data-tools`.
   */
  toolSet: ToolSets;
  /** The command's own name: USAGE in `--help`, the `--conf` template's header. */
  program: string;
  /** The version `--version` and `initialize` report: the command's own package's. */
  version: string;
  /** The command's own npm package: the one a second copy of lib asks to reinstall. */
  packageName: string;
}

/** The process as the stdio `main` meets it: lib's edges, and the MCP transport. */
export interface StdioLauncherEdges extends LauncherEdges {
  /** The MCP transport; stdio unless a host passes its own (a test's). */
  transport?: Transport;
}

export async function main(
  options: LauncherOptions,
  edges: StdioLauncherEdges = processEdges(),
): Promise<void> {
  // A second copy of lib stops the start before anything is read.
  const secondCopy = secondCopyLine(libInstances(), options.packageName);
  if (secondCopy !== undefined) {
    edges.stderr(secondCopy);
    edges.exit(1);
    return;
  }
  const { argv, stderr, exit } = edges;
  if (
    answerVersionOrHelp(edges, {
      version: options.version,
      help: () => coreHelp(options),
    }) ||
    answerInitConf(edges, {
      table: coreParameters(options.toolSet, options.program),
      version: options.version,
      toolSet: options.toolSet,
    })
  ) {
    return;
  }

  // core's own table: an option of another binary, --transport, or the
  // removed --exposition stops here.
  const faults: string[] = [];
  const config = readStartupConfig(
    coreParameters(options.toolSet, options.program),
    argv,
    process.env,
    { stderr, exit },
    (args, env, yaml) =>
      readCoreConfig(args, env, yaml, options.toolSet, (told) =>
        faults.push(...told),
      ),
    // The action lists' faults of every form are told with the profiles'.
    { actionListsAtStart: true },
    // `--conf @<name>`: a config of the folder that holds the stores.
    () => confFolder(coreParameters(options.toolSet, options.program), argv),
    // `--conf <path>` where no file is: the file `--init-conf` writes.
    confTemplate({
      table: coreParameters(options.toolSet, options.program),
      version: options.version,
      toolSet: options.toolSet,
    }),
  );
  if (config === undefined) return;
  await launch(config, options, {
    browserStrategy: browserCallbackStrategy,
    stderr,
    exit,
    processLike: edges.processLike,
    faults,
    ...(edges.transport !== undefined && { transport: edges.transport }),
  });
}

/** What the launcher takes from the program: the process's edges, and the login strategy. */
export interface LauncherDeps {
  /** auth-providers' `browserCallbackStrategy` in the program (Ruling 1). */
  browserStrategy: IAuthBrokerFactoryConfig['browserStrategy'];
  /** The faults of the action lists and the config file's profiles, not told yet: any stops the start. */
  faults?: readonly string[] | undefined;
  /** One line to stderr; nothing the launcher says goes to stdout (H3). */
  stderr: (line: string) => void;
  exit: (code: number) => void;
  /** Where the shutdown listens: `process` in the program. */
  processLike: ShutdownProcess;
  /** The platform `--browser` is mapped for; `process.platform` when absent. */
  platform?: string;
  /** The MCP transport; stdio when absent. */
  transport?: Transport;
}

/**
 * The env file and the parameter it came from. `envFilePath` is
 * `CoreConfig`'s alias of `envFile`; `readCoreConfig` sets both and
 * states the source. A config made by hand names the field it set.
 */
function envFileOf(
  config: CoreConfig,
): Pick<IAuthBrokerFactoryConfig, 'envFile'> {
  const field = config.envFile ? 'envFile' : 'envFilePath';
  const path = config.envFile || config.envFilePath;
  if (!path) return {};
  return {
    envFile: {
      path,
      source: config.envFileSource ?? `CoreConfig.${field}`,
    },
  };
}

/** A start the launcher refuses, in words that name parameters only. */
class LauncherRefusal extends Error {
  readonly words: string;

  constructor(words: string) {
    super(words);
    this.name = 'LauncherRefusal';
    this.words = words;
  }
}

/**
 * A parameter the env file may state: the CLI, then the process environment,
 * then the env file (`withEnvFileContext`), then YAML. A config made by hand, with no source, is taken as it
 * is. A word in the environment that is not one of `values` is refused naming
 * the key, never quoting it: it may come from a file.
 */
function effectiveFromEnvironment<T extends string>(
  value: T | undefined,
  source: string | undefined,
  key: string,
  values: readonly T[],
  env: Readonly<Record<string, string | undefined>>,
): T | undefined {
  const overridable =
    source === key ||
    (source?.endsWith('(config file)') ?? false) ||
    value === undefined;
  if (!overridable) return value;
  const raw = env[key]?.trim().toLowerCase();
  if (!raw) return value;
  const word = values.find((each) => each === raw);
  if (word === undefined) {
    const words =
      values.length === 2
        ? values.join(' or ')
        : `${values.slice(0, -1).join(', ')} or ${values[values.length - 1]}`;
    throw new LauncherRefusal(
      `${key} (environment or env file) must be ${words}`,
    );
  }
  return word;
}

/** The connection type: see {@link effectiveFromEnvironment}. */
export function effectiveConnectionType(
  config: CoreConfig,
  env: Readonly<Record<string, string | undefined>>,
): CoreConfig['connectionType'] {
  return effectiveFromEnvironment(
    config.connectionType,
    config.connectionTypeSource,
    'SAP_CONNECTION_TYPE',
    ['http', 'rfc'] as const,
    env,
  );
}

/**
 * The destination keys the start parameters state (the RFC address, the
 * client, the language), by rank against the destination's means: the CLI
 * and the process's own environment above them, YAML below. A config made
 * by hand, with no source, ranks above them, as the CLI does. Read once,
 * at the start: no destination's `.env` joins the environment, so nothing
 * is read again after it.
 */
export function startDestinationKeys(config: CoreConfig): StartDestinationKeys {
  const overMeans: DestinationKeyValues = {};
  const underMeans: DestinationKeyValues = {};
  for (const key of DESTINATION_KEYS) {
    const value = config[key];
    if (value === undefined) continue;
    const source = config.destinationKeySource?.[key];
    const belowMeans =
      source !== undefined &&
      !source.startsWith('--') &&
      source !== DESTINATION_KEY_ENV[key];
    if (belowMeans) underMeans[key] = value;
    else overMeans[key] = value;
  }
  return { overMeans, underMeans };
}

/**
 * The message server's five fields of `config` as 19.1.0 read them: the CLI
 * form, else `env`'s variable, else the value read (YAML) — trimmed, a blank
 * one unset. The launcher no longer calls it: no destination's `.env` joins
 * the environment, so the start reads the keys once
 * ({@link startDestinationKeys}).
 */
export function effectiveMessageServer(
  config: CoreConfig,
  env: NodeJS.ProcessEnv,
): Pick<CoreConfig, (typeof MESSAGE_SERVER_KEYS)[number]> {
  const out: Pick<CoreConfig, (typeof MESSAGE_SERVER_KEYS)[number]> = {};
  for (const key of MESSAGE_SERVER_KEYS) {
    const value = config[key];
    const source = config.destinationKeySource?.[key];
    const fromCli = value !== undefined && (source?.startsWith('--') ?? true);
    const stated = fromCli
      ? value
      : env[DESTINATION_KEY_ENV[key]]?.trim() || value;
    if (stated) out[key] = stated;
  }
  return out;
}

/**
 * The system type: see {@link effectiveFromEnvironment}. The parser no longer
 * writes it into the environment, where it used to sit before the env file
 * was read and so beat the file's SAP_SYSTEM_TYPE even from YAML.
 */
export function effectiveSystemType(
  config: CoreConfig,
  env: Readonly<Record<string, string | undefined>>,
): CoreConfig['systemType'] {
  return effectiveFromEnvironment(
    config.systemType,
    config.systemTypeSource,
    'SAP_SYSTEM_TYPE',
    ['onprem', 'cloud', 'legacy'] as const,
    env,
  );
}

/**
 * How the data tools send an SQL statement's line breaks: see
 * {@link effectiveFromEnvironment} — `--sql-line-break` first, then
 * `SAP_SQL_LINE_BREAK` from the environment or the destination's `.env`,
 * then YAML. Absent: nothing is passed (adt-clients sends CRLF).
 */
export function effectiveSqlLineBreak(
  config: CoreConfig,
  env: Readonly<Record<string, string | undefined>>,
): CoreConfig['sqlLineBreak'] {
  return effectiveFromEnvironment(
    config.sqlLineBreak,
    config.sqlLineBreakSource,
    SQL_LINE_BREAK_ENV,
    SQL_LINE_BREAKS,
    env,
  );
}

/**
 * The factory's configuration, read from the parameters and the browser the
 * launcher mapped (`browserFor`). The callback port is left to the strategy
 * (61001) when none is given; the env file carries the parameter it came
 * from, as the user gave it.
 */
export function factoryConfigFrom(
  config: CoreConfig,
  collaborators: Pick<
    IAuthBrokerFactoryConfig,
    'browserStrategy' | 'logger' | 'promptLogger'
  > & {
    browser?: IBrowser | undefined;
    browserUnavailable?: string | undefined;
  },
): IAuthBrokerFactoryConfig {
  return {
    ...envFileOf(config),
    ...(config.mcpDestination && { mcpDestination: config.mcpDestination }),
    ...(config.authBrokerPath && { authBrokerPath: config.authBrokerPath }),
    unsafe: config.unsafe ?? false,
    ...(collaborators.browser !== undefined && {
      browser: collaborators.browser,
    }),
    ...(collaborators.browserUnavailable !== undefined && {
      browserUnavailable: collaborators.browserUnavailable,
    }),
    ...(config.browserAuthPort !== undefined && {
      browserAuthPort: config.browserAuthPort,
    }),
    ...(config.connectionType && { connectionType: config.connectionType }),
    ...(config.systemType && { systemType: config.systemType }),
    destinationKeys: startDestinationKeys(config),
    ...(config.renewal && { renewal: config.renewal }),
    ...(config.authDebug === true && { authDebug: true }),
    ...(config.loginTimeout !== undefined && {
      loginTimeoutMs: config.loginTimeout * 1000,
      loginTimeoutStated: statedLoginTimeout(
        config.loginTimeout,
        config.loginTimeoutSource,
      ),
    }),
    browserStrategy: collaborators.browserStrategy,
    promptLogger: collaborators.promptLogger,
    ...(collaborators.logger && { logger: collaborators.logger }),
  };
}

/**
 * The words a startup failure is reported in: what the failure reader makes
 * of it (`destinationFailureWords`: the failure message, its hint, the server's
 * sentence), else the destination and the error's class — never its
 * message, which may quote a file it could not parse.
 */
function startupWords(
  error: unknown,
  destination: string,
  factory: AuthBrokerFactory,
  platform: string,
): string {
  return destinationFailureWords(error, destination, {
    platform,
    sentenceFor: (e) => factory.sentenceFor(e),
  });
}

/**
 * The start's words for a system that gave no information where it must
 * (ABAP Cloud): a problem of the ABAP system with a valid configuration.
 */
export function startLookupFailedWords(destination: string): string {
  return `Destination "${destination}": the ABAP system gave no session user and system id: systeminformation answered without them or with an error, a problem of the ABAP system with a valid configuration; the server did not start`;
}

/**
 * The start's words for a destination whose system kind no parameter states.
 */
export function startSystemTypeRequiredWords(destination: string): string {
  return `Destination "${destination}": the SAP system type is required — set --system-type, SAP_SYSTEM_TYPE (the environment or the --env file) or system-type (YAML) to onprem, cloud or legacy; the server did not start`;
}

/**
 * The start's words for the inspection-only mode (no destination) when no
 * parameter states the system type: the tool set is the declared variant's
 * (its ADT type table), so listing it needs the variant; it is never picked.
 */
export function startInspectionSystemTypeRequiredWords(): string {
  return 'Inspection-only mode (no destination): the SAP system type is required, because the tools listed are those of its ADT type table — set --system-type, SAP_SYSTEM_TYPE (the environment) or system-type (YAML) to onprem, cloud or legacy; the server did not start';
}

/**
 * The start's words for a destination whose wire no parameter states.
 */
export function startConnectionTypeRequiredWords(destination: string): string {
  return `Destination "${destination}": the SAP connection type is required — set --connection-type, SAP_CONNECTION_TYPE (the environment or the destination's .env) or connection-type (YAML) to http or rfc; the server did not start`;
}

/**
 * The start's words for an ABAP Cloud destination whose system has no
 * systeminformation endpoint (`404`): the configuration is inconsistent.
 */
export function startCloudWithoutSystemInformationWords(
  destination: string,
): string {
  return `Destination "${destination}": the destination is stated as ABAP Cloud, but its system has no systeminformation endpoint, which every ABAP Cloud system has: the configuration is inconsistent; the server did not start`;
}

/**
 * The start's words for an on-premise system that gave no information
 * whose destination states no user.
 */
export function startSystemUserUnknownWords(destination: string): string {
  return `Destination "${destination}": the system gave no session user (systeminformation) and the destination states no user: set SAP_RESPONSIBLE or SAP_USERNAME in the destination or the environment, so the session user is known; the server did not start`;
}

/**
 * The start's words for a logon SAP accepted that opened no ABAP session
 * (`ADT_NOT_CONNECTED`); no message of the error reaches them.
 */
export function startNotConnectedWords(destination: string): string {
  return `Destination "${destination}" could not be connected at start: SAP accepted the logon but opened no ABAP session (ADT_NOT_CONNECTED). A system opens a limited number of sessions per user.`;
}

/**
 * The words the connection at start failed in: what the failure reader
 * makes of it (a chain failure, the server's own refusal — a system lookup
 * that failed — or the destination layer's), else the destination, the
 * error's class, its network or TLS code when it is a listed one
 * (`connectionCauseOf`) and the status SAP answered — never its
 * message.
 */
export function startConnectionWords(
  error: unknown,
  destination: string,
  factory: Pick<AuthBrokerFactory, 'sentenceFor'>,
  platform: string,
): string {
  const options = {
    platform,
    sentenceFor: (e: Parameters<AuthBrokerFactory['sentenceFor']>[0]) =>
      factory.sentenceFor(e),
  };
  const read = destinationFailureOf(error, { ...options, destination });
  if (read?.error === 'system_lookup_failed') {
    return startLookupFailedWords(destination);
  }
  if (read?.error === 'cloud_without_systeminformation') {
    return startCloudWithoutSystemInformationWords(destination);
  }
  if (read?.error === 'system_user_unknown') {
    return startSystemUserUnknownWords(destination);
  }
  if (read !== undefined) {
    return destinationFailureWords(error, destination, options);
  }
  if (isNotConnected(error)) {
    return startNotConnectedWords(destination);
  }
  const sap = sapAnswerOf(error);
  const cause = connectionCauseOf(error);
  return `Destination "${destination}" could not be connected at start: ${errorClassOf(error)}${cause === undefined ? '' : ` (${cause})`}${sap === undefined ? '' : `, SAP answered ${sap.status}`}`;
}

/** Where the summary says the settings point: the URL over HTTP, the address over RFC. */
function displayAddressOf(
  settings: SapConfig,
): Pick<AuthDisplayConfig, 'serviceUrl' | 'rfcAddress'> {
  if (settings.connectionType !== 'rfc') return { serviceUrl: settings.url };
  const rfcAddress: Array<[string, string]> =
    settings.ashost !== undefined
      ? [
          ['RFC ashost', settings.ashost],
          ['RFC sysnr', settings.sysnr],
        ]
      : [
          ['RFC mshost', settings.mshost],
          ...(settings.msserv !== undefined
            ? [['RFC msserv', settings.msserv] satisfies [string, string]]
            : []),
          ...(settings.sysid !== undefined
            ? [['RFC sysid', settings.sysid] satisfies [string, string]]
            : []),
          ['RFC group', settings.group],
        ];
  if (settings.saprouter !== undefined) {
    rfcAddress.push(['RFC saprouter', settings.saprouter]);
  }
  rfcAddress.push(['Language', settings.language]);
  return { rfcAddress };
}

/**
 * The startup check, then the summary. The destination's settings are
 * read and its provider is built — `getProvider(destination, { signal })`
 * with the start's own signal, aborted once the check ends — so a
 * destination the broker refuses stops the start; building sends nothing.
 * Then what its stores hold, masked as before (H4's one exception).
 */
async function checkAndSummarise(
  factory: AuthBrokerFactory,
  destination: string,
  config: CoreConfig,
  stderr: (line: string) => void,
  platform: string,
): Promise<void> {
  const settings = await factory.settingsFor(destination);
  const startup = new AbortController();
  try {
    await factory.getProvider(destination, { signal: startup.signal });
  } finally {
    startup.abort();
  }
  try {
    const broker = await factory.getBroker(destination);
    const connConfig = await broker.getConnectionConfig(destination);
    const displayConfig: AuthDisplayConfig = {
      ...displayAddressOf(settings),
      sapClient: settings.client,
      authType: settings.authType,
      username: connConfig?.username,
      password: connConfig?.password,
      jwtToken: connConfig?.authorizationToken,
    };
    try {
      const authConfig = await broker.getAuthorizationConfig(destination);
      if (authConfig) {
        displayConfig.uaaUrl = authConfig.uaaUrl;
        displayConfig.uaaClientId = authConfig.uaaClientId;
        displayConfig.uaaClientSecret = authConfig.uaaClientSecret;
        displayConfig.refreshToken = authConfig.refreshToken;
      }
    } catch {
      // The client is optional: a destination without one shows none.
    }
    const source = config.mcpDestination
      ? `service-key: ${config.mcpDestination}`
      : (config.envFile ?? config.envFilePath ?? 'unknown');
    stderr(formatAuthConfigForDisplay(displayConfig, source));
  } catch (error) {
    // The summary is information: it never stops a start the settings allowed.
    stderr(
      `[MCP] Warning: Could not display auth config: ${startupWords(error, destination, factory, platform)}`,
    );
  }
}

/**
 * Everything after the parameters are read: the tool list, one factory, the
 * destination the process serves checked and summarised, the shutdown, the
 * connection born (`connectAtStart`: the destination's one leftover session
 * taken up, or a logon — a browser login included — with the system
 * information), and only then the transport. A destination that cannot be
 * served, a logon or resume that fails, a system lookup that fails: each
 * ends the process with exit `1` and the failure's words on stderr, before
 * any transport opens.
 *
 * No exit and no rejection comes before the logoffs are answered: a start
 * that fails after its logon exits `1` only once SAP answered the logoff
 * (`logOffAtOnce`: every script run's child killed, every connection the
 * process owns logged off, each logoff followed to its answer, no timer),
 * and a launch that rejects — the
 * bin's exit follows — rejects only then. SAP ends a security session only
 * once it received the logoff whole.
 */
export async function launch(
  config: CoreConfig,
  options: LauncherOptions,
  deps: LauncherDeps,
): Promise<void> {
  // The process's script runs: one owner for the instance and the
  // shutdown, which kills every run's child (spec §5.5).
  const toolSet = launcherSet(options.toolSet, config.set);
  const resources = launcherResources(toolSet, deps.stderr, {
    maxMegabytes: config.resourceMaxMb,
    parallelCalls: config.scriptParallelCalls,
    scriptRunsParallel: config.scriptRunsParallel,
    scriptNestingDepth: config.scriptNestingDepth,
    answerMaxKb: config.scriptAnswerMaxKb,
    rfcModules: config.rfcModules,
    directory: config.resourceDir,
    directorySource: config.resourceDirSource,
    scriptDirectory: config.scriptDir,
  });
  // The resource directory cannot be used: told with the configuration's
  // faults in one message, and the start stops before any transport opens.
  if ('fault' in resources) {
    deps.stderr(
      `[MCP] ${startFaultsWords([...(deps.faults ?? []), resources.fault])}`,
    );
    deps.exit(1);
    return;
  }
  try {
    await launchStdio(config, options, toolSet, deps, resources);
  } catch (error) {
    await logOffAtOnce(resources.scriptRuns);
    throw error;
  }
}

/**
 * The .env a destination is read from: the --env file, else for
 * `--mcp=<name>` the broker's `<sessions>/<name>.env`. A name that is not a
 * destination name joins nothing here; the start refuses it later, naming it.
 */
export function destinationEnvFileOf(config: CoreConfig): string | undefined {
  const envFile = config.envFile ?? config.envFilePath;
  if (envFile) return envFile;
  const name = config.mcpDestination;
  if (!name) return undefined;
  try {
    assertDestinationName(name, '--mcp');
  } catch {
    return undefined;
  }
  const sessionsDir = getPlatformPaths(config.authBrokerPath, 'sessions')[0];
  return sessionsDir === undefined
    ? undefined
    : path.join(sessionsDir, `${name}.env`);
}

async function launchStdio(
  config: CoreConfig,
  options: LauncherOptions,
  toolSet: ToolSet,
  deps: LauncherDeps,
  resources: LauncherResources,
): Promise<void> {
  const { scriptRuns } = resources;
  // Every user's profile, selected or not, judged before anything is
  // served, with the faults of the configuration in one message.
  const profileRules = launcherProfileRules(options.toolSet, config.profiles);
  const atStart = await storedAtStart(
    resources.own,
    profileRules,
    deps.faults ?? [],
  );
  if ('refusal' in atStart) {
    deps.stderr(`[MCP] ${atStart.refusal}`);
    deps.exit(1);
    return;
  }
  // The destination's own file states SAP_CONNECTION_TYPE and
  // SAP_SYSTEM_TYPE below the process environment (as in 15.x): the --env
  // file, or for --mcp=<name> the destination's <sessions>/<name>.env the
  // broker reads (#320). Read as a file: nothing joins process.env.
  const stated = withEnvFileContext(
    process.env,
    readEnvFileContext(destinationEnvFileOf(config)),
  );
  let connectionType: CoreConfig['connectionType'];
  let systemType: CoreConfig['systemType'];
  let sqlLineBreak: CoreConfig['sqlLineBreak'];
  try {
    connectionType = effectiveConnectionType(config, stated);
    systemType = effectiveSystemType(config, stated);
    sqlLineBreak = effectiveSqlLineBreak(config, stated);
  } catch (error) {
    const refusal = thrownAs(error, LauncherRefusal);
    deps.stderr(
      `[MCP] ${refusal !== undefined ? refusal.words : 'SAP_CONNECTION_TYPE, SAP_SYSTEM_TYPE or SAP_SQL_LINE_BREAK: refused'}`,
    );
    deps.exit(1);
    return;
  }
  // Passed explicitly from here on: to the factory with the config, and
  // the system type and the SQL line break to the server.
  config = { ...config, connectionType, systemType, sqlLineBreak };

  // The destination's approved git endpoints (spec §5.2): its endpoints
  // file beside its .env, read once here; a file that cannot be served
  // ends the start, naming the entry, never a value.
  const envFile = destinationEnvFileOf(config);
  let abapGitEndpoints: ReturnType<typeof readApprovedEndpointsFile> = [];
  try {
    abapGitEndpoints =
      envFile === undefined
        ? []
        : readApprovedEndpointsFile(abapGitEndpointsFileOf(envFile));
  } catch (error) {
    const refused = thrownAs(error, ApprovedEndpointError);
    deps.stderr(
      `[MCP] ${refused !== undefined ? refused.words : 'the approved git endpoints could not be read'}; the server did not start`,
    );
    deps.exit(1);
    return;
  }

  // --set and --profile, resolved once: an unknown profile, or one none of
  // whose tools this launch serves, stops the start.
  const start = launcherStart(
    config,
    toolSet,
    'stdio',
    {
      dataTools: config.enableDataTools === true,
      workaround: config.allowWorkaround === true,
      temporaryObjects: temporaryObjectsServed(
        config.allowWorkaround,
        config.systemType,
      ),
      temporaryLinks: temporaryLinksServed(
        config.allowWorkaround,
        config.systemType,
      ),
    },
    {
      resourceTools: scriptRuns !== undefined,
      scriptRuns: scriptRuns !== undefined,
      sessionKeys: scriptRuns?.parallelCalls,
      nestingDepth: scriptRuns?.scriptNestingDepth,
      systemType: config.systemType,
    },
    config.accessRestrictions,
    atStart.stored,
  );
  if ('refusal' in start) {
    deps.stderr(`[MCP] ${start.refusal}`);
    deps.exit(1);
    return;
  }
  // The access restrictions: the denied actions applied to the registry,
  // the strategy for the call-time lists, and the start line, once.
  const restricted = restrictedStart(
    toolSet,
    'stdio',
    {
      dataTools: config.enableDataTools === true,
      workaround: config.allowWorkaround === true,
      temporaryObjects: temporaryObjectsServed(
        config.allowWorkaround,
        config.systemType,
      ),
      temporaryLinks: temporaryLinksServed(
        config.allowWorkaround,
        config.systemType,
      ),
    },
    config.accessRestrictions,
    // The resource tools, attached where the script runs have an owner.
    scriptRuns !== undefined,
    // What the model sees of the set: the profile's options.
    start.options,
    config.guides !== false,
    config.systemType,
    // UseProfile, served beside every profile but `full`.
    start.profile !== undefined,
  );
  const handlersRegistry = restricted.registry;

  // The browser of a login, mapped by the platform; a choice that
  // cannot be served stops the start before anything is read.
  let browser: IBrowser | undefined;
  let browserUnavailable: string | undefined;
  try {
    const mapping = browserFor(
      { browser: config.browser, program: config.browserProgram },
      deps.platform ?? process.platform,
    );
    // No browser on this platform refuses only a destination that logs in,
    // at the startup check; the others start.
    if (mapping.unavailable !== undefined) {
      browserUnavailable = mapping.unavailable;
    } else {
      browser = browserOf(mapping);
    }
  } catch (error) {
    const refusal = thrownAs(error, BrowserChoiceError);
    if (refusal === undefined) throw error;
    deps.stderr(`[MCP] ${refusal.words}`);
    deps.exit(1);
    return;
  }

  if (config.authDebug === true) {
    deps.stderr(AUTH_DEBUG_WARNING);
  }

  const factory = new AuthBrokerFactory(
    factoryConfigFrom(config, {
      browserStrategy: deps.browserStrategy,
      browser,
      browserUnavailable,
      // A login prompts on stderr whatever DEBUG_AUTH_LOG says; the broker's
      // diagnostics stay gated.
      promptLogger: promptLogger(deps.stderr, loggerForTransport),
      // --auth-debug routes the providers' debug lines to stderr.
      logger: config.authDebug === true ? stderrLogger : loggerForTransport,
    }),
  );

  // The start is tracked, and the shutdown installed, before anything
  // is read: a signal or the client closing stdin during the startup check
  // is latched like one later — latch, every owned connection logged off at
  // once and the running tools interrupted, the MCP server closed (none yet
  // is nothing to close), then the gate, the logins, the drain and the
  // flush. A shutdown during the start ends it with exit 1.
  const birth = startBirth();
  installShutdown({
    factory,
    instance: { close: async () => activeServer?.close() },
    onStdinEnd: true,
    exit: deps.exit,
    stderr: deps.stderr,
    processLike: deps.processLike,
    shutdownTimeoutMs:
      config.shutdownTimeout === undefined
        ? undefined
        : config.shutdownTimeout * 1000,
    birth,
    scriptRuns,
  });

  // --mcp=X → X; an --env file → default; neither → none (one destination either way).
  const destination = factory.defaultDestination;
  if (destination) {
    try {
      if (config.mcpDestination) {
        assertDestinationName(config.mcpDestination, '--mcp');
      }
      // Its wire is required (#320) and decided before its settings are
      // read: they are read per wire.
      if (connectionType === undefined) {
        deps.stderr(`[MCP] ${startConnectionTypeRequiredWords(destination)}`);
        deps.exit(1);
        return;
      }
      await checkAndSummarise(
        factory,
        destination,
        config,
        deps.stderr,
        deps.platform ?? process.platform,
      );
    } catch (error) {
      // A shutdown began meanwhile: its exit 1 is the process's one exit.
      if (birth.shutdownBegan()) return;
      deps.stderr(
        `[MCP] ${startupWords(error, destination, factory, deps.platform ?? process.platform)}`,
      );
      deps.exit(1);
      return;
    }
  }
  // The shutdown began during the check: no connector is born, no transport
  // opens.
  if (birth.shutdownBegan()) return;

  // A destination's system kind is required: never guessed. After the
  // destination's own check (which sends nothing), the start ends here
  // without it — before anything is sent and before the transport.
  if (destination && systemType === undefined) {
    deps.stderr(`[MCP] ${startSystemTypeRequiredWords(destination)}`);
    deps.exit(1);
    return;
  }
  // Inspection lists the declared variant's tool set: without a system type
  // there is none to list, and none is picked.
  if (!destination && systemType === undefined) {
    deps.stderr(`[MCP] ${startInspectionSystemTypeRequiredWords()}`);
    deps.exit(1);
    return;
  }

  if (!destination) {
    // Inspection-only mode: no connection parameters provided
    deps.stderr(
      '[MCP] Starting in inspection-only mode (no connection parameters).',
    );
    deps.stderr(
      '[MCP] To connect to SAP system, use --mcp=<destination> or --env-path=<path>',
    );
  }

  // The start line, once the start's checks passed.
  deps.stderr(restricted.startLine);
  for (const line of start.startLines) deps.stderr(line);
  // --allow-workaround: named on the start log when it is on.
  const temporaryLine = workaroundStartLine(
    config.allowWorkaround,
    config.systemType,
  );
  if (temporaryLine !== undefined) deps.stderr(temporaryLine);
  // The parts per envelope in force: the consumer's, or the default and why.
  deps.stderr(partsPerEnvelopeStartLine(config.batchPartsPerEnvelope));
  const server = new StdioServer(
    handlersRegistry,
    destination ? factory : undefined,
    {
      version: options.version,
      // The kind resolved above: every connection the server builds.
      systemType,
      // The connection type resolved above: the library lists a script
      // that needs RFC (`@rfc`) only on an RFC destination.
      ...(connectionType !== undefined && { connectionType }),
      // The process's runtime session files, beside the destination's
      // sessions (`--auth-broker-path` moves both).
      leftoverSessions: new LeftoverSessions({
        directory: runtimeDirectory(getPlatformPaths(config.authBrokerPath)[0]),
      }),
      // Background runs of the long reads (and, in the write sets, of the
      // run tools), kept in this process's memory; they end with the
      // process. Every set serves them.
      ...(toolSet.backgroundRuns && {
        backgroundRuns: new InMemoryBackgroundRuns(),
      }),
      ...(scriptRuns !== undefined && { scriptRunOwner: scriptRuns }),
      // --allow-workaround: the server's rule over its script runs.
      allowWorkaround: config.allowWorkaround === true,
      // --set: what `mcp.writes` tells a script run (`rw` writes).
      scriptWrites: scriptWritesOf(toolSet),
      // The guides unless --guides=off, and the script library unless
      // --script-library=off:
      // every instance serves them, each from its own view.
      resourceProviders: launcherResourceProviders(config),
      // The operation prompts only with --tool-prompts=on.
      toolPrompts: config.toolPrompts === true,
      // UseProfile and choose-profile, within the launch's bound.
      profileRules,
      // The own prompts beside them, read from the store at each request.
      ...(resources.own !== undefined && {
        ownPrompts: new OwnPromptsHost({ store: resources.own.store }),
      }),
      ...(start.profileSwitch !== undefined && {
        profileSwitch: start.profileSwitch,
      }),
      // Under a profile, only its prompts of the catalog.
      ...(start.prompts !== undefined && { providerPrompts: start.prompts }),
      profile: start.profile,
      // SearchSource's strategies: the shipped ones (DO22, DO24).
      sapAnswerStrategy: skipSapAnswers,
      lineMatchStrategy: substringLineMatch,
      codeAnalyzer: shippedCodeAnalyzer,
      // --batch-parts-per-envelope: the consumer's bound; absent, none.
      ...(config.batchPartsPerEnvelope !== undefined && {
        partsPerEnvelope: config.batchPartsPerEnvelope,
      }),
      // --read-buffer, --read-buffer-mb: the buffer's bound, or none.
      readBuffer: config.readBuffer,
      structuredContent: config.structuredContent,
      // --read-only-hint-actions: the tools marked readOnlyHint; absent, the default.
      ...(config.readOnlyHintActions !== undefined && {
        toolAnnotations: { readOnlyHint: config.readOnlyHintActions },
      }),
      // --requests-in-flight: the consumer's bound; absent, one at a time.
      ...(config.requestsInFlight !== undefined && {
        requestsInFlight: config.requestsInFlight,
      }),
      // --sql-line-break / SAP_SQL_LINE_BREAK (the destination's .env too):
      // absent, nothing is passed and adt-clients sends CRLF.
      ...(config.sqlLineBreak !== undefined && {
        sqlLineBreak: config.sqlLineBreak,
      }),
      ...(restricted.accessChecks !== undefined && {
        accessChecks: restricted.accessChecks,
      }),
      // Batch mode: the one instance's batch state, owned here.
      batch: new InstanceBatch({
        keepRawParts: config.batchKeepRawParts === true,
      }),
      // The read envelopes: the one instance's, owned here.
      envelopes: new InstanceEnvelopes({
        keepRawParts: config.batchKeepRawParts === true,
        // --batch-open-envelopes: the consumer's bound; absent, none.
        openEnvelopes: config.batchOpenEnvelopes,
      }),
      stateLogger: stateLoggerForTransport,
      logger: loggerForTransport,
      sentenceFor: (error) => factory.sentenceFor(error),
      // --deferred-logon: the first tool call makes the connection
      // (--restore-session: on the destination's one leftover session).
      deferredLogon: config.deferredLogon === true,
      // --stdio-message-limit: the client's buffer; absent, the SDK's default.
      ...(config.stdioMessageLimit !== undefined && {
        stdioMessageLimit: config.stdioMessageLimit,
      }),
      restoreAtFirstBirth:
        config.deferredLogon === true && config.restoreSession === true,
      abapGitEndpoints,
      abapGitRestrictions: restricted.abapGitRestrictions,
      // --protocol: auto installs the 2026-07-28 shim, legacy none.
      ...(config.protocol !== undefined && { protocol: config.protocol }),
      // --session-keep-alive-minutes: the held connection's keep-alive.
      sessionKeepAliveMs:
        config.sessionKeepAliveMinutes === undefined
          ? undefined
          : config.sessionKeepAliveMinutes * 60_000,
    },
  );
  activeServer = server;
  // The connection is born before the transport opens: nothing to retry,
  // the process ends with what failed. A shutdown during the birth (stdin
  // closed, a signal) ends it, and its exit — 1, the start failed — is the
  // process's one exit.
  if (destination && config.deferredLogon === true) {
    // Nothing is sent to the system before the first tool call that needs
    // the connection: it is born there.
    deps.stderr(
      `[MCP] Destination "${destination}": the logon is deferred to the first tool call (deferred logon)`,
    );
  } else if (destination) {
    try {
      await birth.joining(server.connectAtStart(destination));
    } catch (error) {
      deps.stderr(
        `[MCP] ${startConnectionWords(error, destination, factory, deps.platform ?? process.platform)}`,
      );
      // The birth logged off what it logged on; the exit waits for SAP's
      // answer to that logoff, so the session ends with the process.
      if (!birth.shutdownBegan()) await logOffAtOnce(scriptRuns);
      if (!birth.shutdownBegan()) deps.exit(1);
      return;
    }
  }
  // The shutdown began meanwhile: the transport never opens.
  if (!birth.open()) return;
  // stdio unless the edges carry a transport of their own (a test's).
  await (deps.transport === undefined
    ? server.start(destination)
    : server.start(destination, deps.transport));
}

/**
 * The launcher's last line when `main()` rejects: fixed words and auth-errors'
 * `logFields` of what the value classifies as — never its message.
 */
export function launcherFailedLine(thrown: unknown): string {
  return `[MCP] launcher failed: ${JSON.stringify(logFields(classify(thrown, 'unfamiliar-error')))}`;
}

// The bin calls `main({ toolSet: coreToolSets, … })` itself, and a sibling
// command imports it with its own set — nothing starts a server on import.
