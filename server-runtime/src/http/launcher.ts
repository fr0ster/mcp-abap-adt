/**
 * `mcp-abap-adt-http` — the Streamable HTTP binary. Credentials
 * come only from each request's `x-sap-*` headers; no destination, no
 * broker, no store, no login. The tools are the `ToolSet` the command passes.
 */

import { InMemoryBackgroundRuns } from '@mcp-abap-adt/background-runs-memory';
import {
  answerVersionOrHelp,
  generateHelp,
  type LauncherEdges,
  libInstances,
  partsPerEnvelopeStartLine,
  processEdges,
  readStartupConfig,
} from '@mcp-abap-adt/lib/config';
import {
  OwnPromptsHost,
  shippedCodeAnalyzer,
  skipSapAnswers,
  substringLineMatch,
  temporaryLinksServed,
  temporaryObjectsServed,
  workaroundStartLine,
} from '@mcp-abap-adt/lib/embeddable';
import { installTransportShutdown } from '@mcp-abap-adt/lib/http-transport';
import { noopLogger } from '@mcp-abap-adt/lib/logger';
import {
  type ShutdownProcess,
  stderrStateLogger,
} from '@mcp-abap-adt/lib/state';
import {
  coreToolSets,
  restrictedStart,
  scriptWritesOf,
  type ToolSets,
} from '@mcp-abap-adt/lib/tool-set';
import { listenerSystemTypeRequiredWords } from '@mcp-abap-adt/responsible-rules';
import { answerInitConf, confFolder, confTemplate } from '../initConf.js';
import {
  launcherProfileRules,
  launcherSet,
  launcherStart,
  startFaultsWords,
  storedAtStart,
} from '../profiles.js';
import { launcherResourceProviders } from '../resourceProviders.js';
import { launcherResources } from '../scriptRuns.js';
import { secondCopyLine } from '../secondCopy.js';
import {
  type HttpConfig,
  httpParameters,
  readHttpConfig,
} from './config/httpParameters.js';
import { StreamableHttpServer } from './StreamableHttpServer.js';

/**
 * What a command passes the Streamable HTTP launcher: the tools it serves,
 * its own name, its own version and its own npm package — nothing else. Everything the
 * launcher does is http's, the same for any tool set:
 * `mcp-abap-adt-http` passes `coreToolSets`, `mcp-abap-adt-compact-http`
 * compact's two sets.
 */
export interface HttpLauncherOptions {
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

/** What the launcher takes from the program: the process's edges. */
export interface HttpLauncherDeps {
  stderr: (line: string) => void;
  exit: (code: number) => void;
  /** Where the shutdown listens: `process` in the program. */
  processLike: ShutdownProcess;
  /** The faults of the action lists and the config file's profiles, not told yet: any stops the start. */
  faults?: readonly string[] | undefined;
}

const HELP_SECTIONS = `
CREDENTIALS (each request's headers; nothing is stored, shared or cached):
    x-sap-url                      The system's URL (required)
    x-sap-client                   The client (optional)
    x-sap-jwt-token                A token you hold, sent as a Bearer token
    x-sap-login, x-sap-password    A user and password (basic)
  A request without them is answered 400 (ping excepted). x-mcp-destination is
  refused with 400: destinations are served only by mcp-abap-adt (stdio).

  System Context (per request, first found wins):
    x-sap-responsible              Responsible of created objects
    x-sap-master-system            Master system of created objects
    x-sap-language                 Master/original language for created objects
    x-sap-debug-terminal-id        The debugger's terminal id (where the debugger is served)
    x-sap-debug-ide-id             The debugger's IDE id
    x-sap-debug-breakpoint-conflict  replace (default) or refuse-if-held: whether a take-over
                                   of the debugger, and every later change of its breakpoints,
                                   first asks if another debugger listens for the same SAP user
    From the headers only: SAP_RESPONSIBLE, SAP_MASTER_SYSTEM and SAP_DEBUG_* of the
    process environment are not read. With x-sap-login, the login is the responsible
    when none is stated.

  Held state (a long session, a lock, a batch, a debug session) is reached again
  with its state_handle, on the instance that holds it: send it as the
  state_handle argument every tool declares, or in the x-mcp-state-handle header
  (the header wins). A long session (SessionOpen / SessionClose; compact:
  HandlerSession) keeps one instance and its SAP session for every call carrying
  its handle, until its close logs that session off.
  MCP_STATE_IDLE_MINUTES / --state-idle-minutes bound held state between calls.

  A health check answers GET /mcp/health.
`;

/** http's help: its own table, the set's TOOLS section, the headers. */
export function httpHelp(
  options: { toolSet?: ToolSets; program?: string } = {},
): string {
  const toolSet = options.toolSet ?? coreToolSets;
  const program = options.program ?? 'mcp-abap-adt-http';
  return generateHelp(httpParameters(toolSet, program), {
    description:
      "  MCP server for SAP ABAP systems via ADT, over Streamable HTTP: credentials only from\n  each request's x-sap-* headers. stdio (destinations, logins) is mcp-abap-adt; a\n  binary is its transport.",
    sections: [
      toolSet.toolsHelp('http'),
      HELP_SECTIONS,
      `\nEXAMPLES:\n  # Listen on port 3000\n  ${program} --port=3000\n`,
    ],
  });
}

export async function main(
  options: HttpLauncherOptions,
  edges: LauncherEdges = processEdges(),
): Promise<StreamableHttpServer | undefined> {
  // A second copy of lib stops the start before anything is read.
  const secondCopy = secondCopyLine(libInstances(), options.packageName);
  if (secondCopy !== undefined) {
    edges.stderr(secondCopy);
    edges.exit(1);
    return undefined;
  }
  const { argv, stderr, exit } = edges;
  if (
    answerVersionOrHelp(edges, {
      version: options.version,
      help: () => httpHelp(options),
    }) ||
    answerInitConf(edges, {
      table: httpParameters(options.toolSet, options.program),
      version: options.version,
      toolSet: options.toolSet,
    })
  ) {
    return undefined;
  }
  // http's own table: an option of another binary, --transport, or the
  // removed --exposition stops here.
  const faults: string[] = [];
  const config = readStartupConfig(
    httpParameters(options.toolSet, options.program),
    argv,
    process.env,
    { stderr, exit },
    (args, env, yaml) =>
      readHttpConfig(args, env, yaml, options.toolSet, (told) =>
        faults.push(...told),
      ),
    // The action lists' faults of every form are told with the profiles'.
    { actionListsAtStart: true },
    // `--conf @<name>`: a config of the folder that holds the stores.
    () => confFolder(httpParameters(options.toolSet, options.program), argv),
    // `--conf <path>` where no file is: the file `--init-conf` writes.
    confTemplate({
      table: httpParameters(options.toolSet, options.program),
      version: options.version,
      toolSet: options.toolSet,
    }),
  );
  if (config === undefined) return undefined;
  return launch(config, options, {
    stderr,
    exit,
    processLike: edges.processLike,
    faults,
  });
}

/** Everything after the parameters are read: the tool list, the server, the shutdown. */
export async function launch(
  config: HttpConfig,
  options: HttpLauncherOptions,
  deps: HttpLauncherDeps,
): Promise<StreamableHttpServer | undefined> {
  // The system kind is required, never guessed: stated by --system-type,
  // SAP_SYSTEM_TYPE or YAML system-type (no request header states it).
  // Without it the start ends here, before anything listens — so no tool
  // list is filtered for a kind nobody stated.
  if (config.systemType === undefined) {
    deps.stderr(`[MCP] ${listenerSystemTypeRequiredWords()}`);
    deps.exit(1);
    return undefined;
  }
  // The process's script runs: one owner for every instance and the
  // shutdown, which kills every run's child (spec §5.5).
  const toolSet = launcherSet(options.toolSet, config.set);
  const resources = launcherResources(toolSet, deps.stderr, {
    maxMegabytes: config.resourceMaxMb,
    parallelCalls: config.scriptParallelCalls,
    scriptRunsParallel: config.scriptRunsParallel,
    scriptNestingDepth: config.scriptNestingDepth,
    answerMaxKb: config.scriptAnswerMaxKb,
    directory: config.resourceDir,
    directorySource: config.resourceDirSource,
    scriptDirectory: config.scriptDir,
  });
  // The resource directory cannot be used: told with the configuration's
  // faults in one message, and the start stops.
  if ('fault' in resources) {
    deps.stderr(
      `[MCP] ${startFaultsWords([...(deps.faults ?? []), resources.fault])}`,
    );
    deps.exit(1);
    return undefined;
  }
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
    return undefined;
  }
  // --set and --profile, resolved once: an unknown profile, or one none of
  // whose tools this launch serves, stops the start.
  const start = launcherStart(
    config,
    toolSet,
    'http',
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
    return undefined;
  }
  // The access restrictions: the denied actions applied to the registry,
  // one strategy for every instance, and the start line, once per process.
  const restricted = restrictedStart(
    toolSet,
    'http',
    // The data tools only when the start parameters turn them on; no
    // request header does.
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
  const server = new StreamableHttpServer(restricted.registry, {
    // The kind resolved here, passed explicitly: nothing is written into
    // the process environment.
    systemType: config.systemType,
    ...(restricted.accessChecks !== undefined && {
      accessChecks: restricted.accessChecks,
    }),
    abapGitRestrictions: restricted.abapGitRestrictions,
    version: options.version,
    stateIdleMinutes: config.stateIdleMinutes,
    sessionKeepAliveMs:
      config.sessionKeepAliveMinutes === undefined
        ? undefined
        : config.sessionKeepAliveMinutes * 60_000,
    // Batch mode: one InstanceBatch per pooled instance.
    batch: {
      keepRawParts: config.batchKeepRawParts === true,
      // --batch-open-envelopes: the consumer's bound; absent, none.
      openEnvelopes: config.batchOpenEnvelopes,
    },
    // The state's lines go to stderr whatever the transport logger says.
    stateLogger: stderrStateLogger,
    host: config.host,
    port: config.port,
    // As stated: `false` gives event streams; absent, the server's default.
    enableJsonResponse: config.httpJsonResponse,
    path: config.httpPath,
    logger: noopLogger,
    tls: config.tls,
    allowedHosts: config.allowedHosts,
    allowedOrigins: config.allowedOrigins,
    enableDnsRebindingProtection: config.enableDnsRebindingProtection,
    // --protocol: auto serves the 2026-07-28 era per POST, legacy none.
    ...(config.protocol !== undefined && { protocol: config.protocol }),
    // No runtime session file and no leftover-session tool: one server holds
    // the sessions of many users, so they are stdio's only.
    // Background runs of the long reads (and, in the write sets, of the
    // run tools), kept in this process's memory and handed to every
    // instance; they end with the process. Every set serves them.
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
    // Under a profile, only its prompts of the catalog.
    ...(start.prompts !== undefined && { providerPrompts: start.prompts }),
    profile: start.profile,
    // UseProfile and choose-profile, within the launch's bound.
    profileRules,
    // The own prompts beside them, read from the store at each request.
    ...(resources.own !== undefined && {
      ownPrompts: new OwnPromptsHost({ store: resources.own.store }),
    }),
    ...(start.profileSwitch !== undefined && {
      profileSwitch: start.profileSwitch,
    }),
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
    // --sql-line-break / SAP_SQL_LINE_BREAK / sql-line-break: absent,
    // nothing is passed and adt-clients sends CRLF.
    ...(config.sqlLineBreak !== undefined && {
      sqlLineBreak: config.sqlLineBreak,
    }),
  });
  installTransportShutdown({
    scriptRuns,
    begin: () => server.beginShutdown(),
    stopListening: () => server.stopListening(),
    release: () => server.releaseConnections(),
    exit: deps.exit,
    stderr: deps.stderr,
    processLike: deps.processLike,
    shutdownTimeoutMs:
      config.shutdownTimeout === undefined
        ? undefined
        : config.shutdownTimeout * 1000,
  });
  await server.start();
  return server;
}
