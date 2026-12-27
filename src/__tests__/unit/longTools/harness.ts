/**
 * The stand the listed long tools' suites run on: an
 * embedded server on a connection the server's factory built (so a fresh one
 * can be opened from it), connected to the ADT stand-in, offering ONE listed
 * tool — taken from the group that registers it in the shipped binaries —
 * and the probe tool. The MCP client talks to it in memory.
 *
 * The stand-in gives every connection an ABAP session of its own and records
 * which session each request ran in, so a case can tell the instance's
 * connection from the call's own and see which one was logged off.
 */

import { BasicAuthProvider } from '@mcp-abap-adt/auth-providers';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { compactModifyEntries } from '../../../../compact-modify/src/group';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '../../../../compact-readonly-entries/src/group';
import type { IBackgroundRuns } from '../../../lib/backgroundRuns/contract';
import { isBackgroundTool } from '../../../lib/backgroundRuns/tools';
import { CompactHandlersGroup } from '../../../lib/compact/group';
import { CompactScriptHandlersGroup } from '../../../lib/compact/scriptRuns/group';
import { createAbapConnection } from '../../../lib/connectionFactory';
import { credentialFromDestination } from '../../../lib/credentialSources';
import { BackgroundRunHandlersGroup } from '../../../lib/handlers/groups/BackgroundRunHandlersGroup';
import { DataHandlersGroup } from '../../../lib/handlers/groups/DataHandlersGroup';
import { HighLevelHandlersGroup } from '../../../lib/handlers/groups/HighLevelHandlersGroup';
import { ReadOnlyHandlersGroup } from '../../../lib/handlers/groups/ReadOnlyHandlersGroup';
import { RuntimeRunHandlersGroup } from '../../../lib/handlers/groups/RuntimeRunHandlersGroup';
import { SearchHandlersGroup } from '../../../lib/handlers/groups/SearchHandlersGroup';
import { SystemHandlersGroup } from '../../../lib/handlers/groups/SystemHandlersGroup';
import type {
  HandlerContext,
  HandlerEntry,
  IHandlerGroup,
} from '../../../lib/handlers/interfaces';
import { CompositeHandlersRegistry } from '../../../lib/handlers/registry/CompositeHandlersRegistry';
import { LONG_TOOLS } from '../../../lib/longTools';
import { defaultSystemContextResolver } from '../../../lib/requestSystemResolution';
import type { LineMatchStrategy } from '../../../lib/search-source/lineMatch';
import type { SapAnswerStrategy } from '../../../lib/search-source/readFailure';
import {
  type AdtStandIn,
  adtStandIn,
  isLogoff,
  PROBE_PATH,
  probeGroup,
  type StandInRequest,
} from '../../helpers/adtStandIn';
import { stateSystemKind } from '../../helpers/systemKind';
import { TestMcpServer } from '../../helpers/TestMcpServer';

/**
 * Each listed tool's arguments: valid, and enough to make it send its first
 * request. Placeholder names only.
 */
export const LONG_TOOL_ARGS: Record<string, Record<string, unknown>> = {
  GetWhereUsed: { object_name: 'PLACEHOLDER_CLASS', object_type: 'class' },
  SearchObject: { object_name: 'PLACEHOLDER*' },
  SearchSource: { query: 'placeholder', packages: ['PLACEHOLDER_PACKAGE'] },
  GetPackageContents: { package_name: 'PLACEHOLDER_PACKAGE' },
  GetPackageTree: { package_name: 'PLACEHOLDER_PACKAGE' },
  GetObjectsList: {
    parent_name: 'PLACEHOLDER_PROGRAM',
    parent_tech_name: 'PLACEHOLDER_PROGRAM',
    parent_type: 'PROG/P',
  },
  GetStructuresList: { structure_name: 'PLACEHOLDER_STRUCTURE' },
  RuntimeListFeeds: { feed_type: 'dumps' },
  GetAbapKeywordDocumentation: { query: 'placeholder' },
  ListTransports: {},
  GetSqlQuery: { sql_query: 'SELECT * FROM placeholder_table', row_number: 5 },
  GetTableContents: { table_name: 'PLACEHOLDER_TABLE', max_rows: 5 },
  GetObjectInfo: { parent_type: 'PROG/P', parent_name: 'PLACEHOLDER_PROGRAM' },
  DescribeByList: { objects: [{ name: 'PLACEHOLDER_CLASS', type: 'CLAS/OC' }] },
  GetATCFindings: { worklist_id: 'worklist-placeholder-1' },
  ListATCResults: { created_by: '*' },
  GetATCResult: { display_id: 'result-placeholder-1' },
  RuntimeGetProfilerTraceData: {
    trace_id_or_uri: 'trace-placeholder-1',
    view: 'hitlist',
  },
  RuntimeAnalyzeProfilerTrace: { trace_id_or_uri: 'trace-placeholder-1' },
  HandlerFeed: { action: 'list' },
  HandlerGetData: { object_name: 'PLACEHOLDER_TABLE', max_rows: 5 },
  HandlerRead: { object_type: 'CLASS', object_name: 'PLACEHOLDER_CLASS' },
  HandlerTest: {
    action: 'atc_findings',
    worklist_id: 'worklist-placeholder-1',
  },
  HandlerSearch: { action: 'search_object', query: 'PLACEHOLDER*' },
};

const placeholderContext = {
  connection: null,
  logger: undefined,
} as unknown as HandlerContext;

/** The group of the shipped binaries that registers `tool`, and its entry. */
function shippedEntry(tool: string): {
  group: IHandlerGroup & { getHandlers(): HandlerEntry[] };
  entry: HandlerEntry;
} {
  const placeholder = {
    connection: null,
    logger: undefined,
  } as unknown as HandlerContext;
  const groups = [
    new ReadOnlyHandlersGroup(placeholder),
    new HighLevelHandlersGroup(placeholder),
    new SystemHandlersGroup(placeholder),
    new DataHandlersGroup(placeholder),
    new RuntimeRunHandlersGroup(placeholder),
    new SearchHandlersGroup(placeholder),
    // The halves in one group, as the compact binaries serve them: a
    // tool both serve (HandlerWrite) is joined into one.
    new CompactHandlersGroup(placeholder, [
      compactReadOnlyEntries,
      compactDataEntries,
      compactModifyEntries,
    ]),
  ];
  for (const group of groups) {
    const entry = group
      .getHandlers()
      .find((e) => e.toolDefinition.name === tool);
    if (entry) return { group, entry };
  }
  throw new Error(`no shipped group registers ${tool}`);
}

/** A group offering `tool` alone, its handler reading its own group's context. */
function oneToolGroup(
  tool: string,
  recordContext?: (context: HandlerContext) => void,
): IHandlerGroup {
  const { group, entry: shipped } = shippedEntry(tool);
  // With a recorder: the tool's own schema, its call recording the context
  // it runs in and answering at once.
  const entry: HandlerEntry =
    recordContext === undefined
      ? shipped
      : {
          ...shipped,
          call: async (context) => {
            recordContext(context);
            return { content: [{ type: 'text', text: 'recorded' }] };
          },
        };
  return {
    getName: () => `long-${tool}`,
    getHandlers: () => [entry],
    registerHandlers: () => {},
    setContext: (context: HandlerContext) => {
      (group as unknown as { context: HandlerContext }).context = context;
    },
  } as unknown as IHandlerGroup;
}

export interface LongStand {
  standIn: AdtStandIn;
  /** The server instance: what owns the call's own connection. */
  server: TestMcpServer;
  /** The session of the instance's (injected) connection. */
  instanceSession: string;
  /** Whether a request is the tool's own — not the instance's, not a connect, not a logoff. */
  isToolRequest(request: StandInRequest): boolean;
  /** Calls a tool; the promise settles with the answer (or the error). */
  call(name: string, args: Record<string, unknown>): Promise<CallAnswer>;
  /** The input properties the server lists for `name`. */
  inputs(name: string): Promise<string[]>;
  /** The description the server lists for `name`. */
  described(name: string): Promise<string>;
  close(): Promise<void>;
}

export interface CallAnswer {
  isError?: boolean;
  content?: Array<{ type: string; text?: string }>;
}

/**
 * The stand for `tool`. `injected: 'bare'` serves a connection the host
 * injected with no fresh-connection factory: a listed tool is refused.
 * `backgroundRuns`: the host's strategy, with the background-run tools
 * (full and compact) served beside the tool; none: the tool runs in the call.
 */
export async function longStand(
  tool: string,
  options: {
    injected?: 'built' | 'bare';
    backgroundRuns?: IBackgroundRuns;
    /** With a strategy: serve the background-run tools (default true). */
    runTools?: boolean;
    /** The server's `SearchSource` strategies (its options). */
    sapAnswerStrategy?: SapAnswerStrategy;
    lineMatchStrategy?: LineMatchStrategy;
    /** Records the context the tool's call runs in, in place of the call. */
    recordContext?: (context: HandlerContext) => void;
  } = {},
): Promise<LongStand> {
  // A long tool, or a tool that runs in the background (HandlerRun): a
  // stand of any other would test nothing of either.
  if (!LONG_TOOLS.includes(tool) && !isBackgroundTool(tool)) {
    throw new Error(`${tool} is not listed`);
  }
  const standIn = await adtStandIn();
  stateSystemKind();
  const built = createAbapConnection(
    { url: standIn.url, client: '100', authType: 'basic' },
    credentialFromDestination(
      new BasicAuthProvider('LONG_USER', 'long-password'),
    ),
  );
  // A consumer's connection comes connected.
  await built.connect();
  const handshake = new Set(standIn.requests.map((r) => r.url));
  const instanceSession = standIn.requests.at(-1)?.session ?? '';
  const connection: IAbapConnection =
    options.injected === 'bare' ? bareConnection(built) : built;
  const server = new TestMcpServer({
    connection: connection as never,
    handlersRegistry: new CompositeHandlersRegistry([
      oneToolGroup(tool, options.recordContext),
      probeGroup(),
      ...(options.backgroundRuns !== undefined && options.runTools !== false
        ? [
            new BackgroundRunHandlersGroup(placeholderContext),
            new CompactScriptHandlersGroup(placeholderContext),
          ]
        : []),
    ]),
    systemType: 'onprem',
    ...(options.backgroundRuns !== undefined
      ? { backgroundRuns: options.backgroundRuns }
      : {}),
    ...(options.sapAnswerStrategy !== undefined
      ? { sapAnswerStrategy: options.sapAnswerStrategy }
      : {}),
    ...(options.lineMatchStrategy !== undefined
      ? { lineMatchStrategy: options.lineMatchStrategy }
      : {}),
    logger: silent,
    systemContextResolver: defaultSystemContextResolver,
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'long-tools', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return {
    standIn,
    server,
    instanceSession,
    isToolRequest: (r) =>
      r.session !== instanceSession &&
      !handshake.has(r.url) &&
      !isLogoff(r.url),
    call: (name, args) =>
      client
        .callTool({ name, arguments: args }, undefined, {
          timeout: 120_000,
        })
        .then((answer) => answer as CallAnswer),
    described: async (name) => {
      const listed = await client.listTools();
      return listed.tools.find((t) => t.name === name)?.description ?? '';
    },
    inputs: async (name) => {
      const listed = await client.listTools();
      const tool = listed.tools.find((t) => t.name === name);
      return Object.keys(tool?.inputSchema.properties ?? {});
    },
    close: async () => {
      await client.close().catch(() => undefined);
      await (built as unknown as { disconnect(): Promise<void> })
        .disconnect()
        .catch(() => undefined);
      await standIn.close();
    },
  };
}

/** The probe's request on the instance's connection, answered. */
export const probeAnswered = (stand: LongStand, id: string): boolean =>
  stand.standIn.requests.some(
    (r) =>
      r.url === `${PROBE_PATH}${id}` && r.session === stand.instanceSession,
  );

/**
 * A connection the host injected, not built by the server's factory and with
 * no `freshConnection`: every member delegates to `built`.
 */
function bareConnection(built: IAbapConnection): IAbapConnection {
  return new Proxy({} as IAbapConnection, {
    get: (_target, property) => {
      const value = Reflect.get(built as object, property);
      return typeof value === 'function' ? value.bind(built) : value;
    },
  });
}

const silent = {
  info() {},
  debug() {},
  warn() {},
  error() {},
};

/** Real short waits until `done()` holds; fails after `limitMs`. */
export async function until(
  done: () => boolean | Promise<boolean>,
  limitMs = 10_000,
): Promise<void> {
  const end = Date.now() + limitMs;
  while (!(await done())) {
    if (Date.now() > end) throw new Error('the condition never held');
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
}

/** The JSON of an answer's first text. */
export function payloadOf(answer: CallAnswer): Record<string, unknown> {
  const text = answer.content?.[0]?.text ?? '';
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return { text };
  }
}
