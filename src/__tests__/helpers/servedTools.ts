/**
 * The tools every binary serves, read as a client reads them (`tools/list`):
 * each of the sixteen binaries' servers — stdio over an in-memory transport,
 * SSE over a real SSE stream, Streamable HTTP over real HTTP — per declared
 * system type (`SAP_SYSTEM_TYPE`, which a launcher requires).
 *
 * `listBinaries` is what the listed-schema test reads (every system type,
 * `legacy` included); `servedTools` is what the coverage guard derives its
 * required keys from (the on-premise and cloud variants, the two system
 * kinds a live run reaches).
 *
 * A tiny binary's server is started as every other, from its own set
 * (`registryOf` applies the set's model ceiling, as its launcher does), so
 * what it lists is the ceiling's tools alone.
 */

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Prompt, Tool } from '@modelcontextprotocol/sdk/types.js';
import { InMemoryBackgroundRuns } from '../../../background-runs-memory/src/InMemoryBackgroundRuns';
import { compactToolSet as compactStdioSet } from '../../../compact/src/launcher';
import { compactToolSet as compactHttpSet } from '../../../compact-http/src/launcher';
import { readOnlyToolSet as compactHttpRoSet } from '../../../compact-http-ro/src/launcher';
import { readOnlyToolSet as compactRoSet } from '../../../compact-ro/src/launcher';
import { compactToolSet as compactSseSet } from '../../../compact-sse/src/launcher';
import { readOnlyToolSet as compactSseRoSet } from '../../../compact-sse-ro/src/launcher';
import { readOnlyToolSet as coreRoSet } from '../../../core-ro/src/launcher';
import { readOnlyToolSet as httpRoSet } from '../../../http-ro/src/launcher';
import { StreamableHttpServer } from '../../../server-runtime/src/http/StreamableHttpServer';
import { launcherResourceProviders } from '../../../server-runtime/src/resourceProviders';
import { SseServer } from '../../../server-runtime/src/sse/SseServer';
import { StdioServer } from '../../../server-runtime/src/stdio/StdioServer';
import { readOnlyToolSet as sseRoSet } from '../../../sse-ro/src/launcher';
import { toolSet as tinyStdioSet } from '../../../tiny/src/launcher';
import { toolSet as tinyHttpSet } from '../../../tiny-http/src/launcher';
import { toolSet as tinyHttpRoSet } from '../../../tiny-http-ro/src/launcher';
import { toolSet as tinyRoSet } from '../../../tiny-ro/src/launcher';
import { resetProcessLatchForTests } from '../../lib/activeTools';
import { InstanceBatch } from '../../lib/batch/InstanceBatch';
import type { BinaryKind, TinyKind } from '../../lib/config/binaries';
import {
  BINARIES,
  fullToolSet,
  registryOf,
  type ServedTransport,
  type ToolSet,
  type ToolSetKind,
} from '../../lib/toolSet';
import { type AdtStandIn, adtStandIn } from './adtStandIn';
import { clientTransport } from './clientTransport';
import { scriptRunsOf } from './listingScriptRuns';

/** The system kinds a live run reaches: the on-premise system and the BTP trial. */
export type SystemKind = 'onprem' | 'cloud';

/** Every declared system type a binary lists for. */
export type SystemType = SystemKind | 'legacy';

/** A tool's input schema as `tools/list` answers it. */
export type ListedSchema = Tool['inputSchema'];

/** One tool as `tools/list` answers it. */
export type ListedTool = Tool;

/** One tool one binary serves on one variant. */
export interface ServedTool {
  name: string;
  variant: SystemKind;
  binary: string;
  schema: ListedSchema;
}

/** One server's listing: which binary, on which declared system type. */
export interface Listing {
  readonly systemType: SystemType;
  readonly bin: string;
  readonly tools: readonly ListedTool[];
}

export const TRANSPORTS: readonly ServedTransport[] = ['stdio', 'http', 'sse'];
export const KINDS: readonly ToolSetKind[] = [
  'core',
  'core-ro',
  'compact',
  'compact-ro',
];

/** Each binary's own tool set, as its command hands it to `main`. */
export const toolSets: Record<ServedTransport, Record<ToolSetKind, ToolSet>> = {
  stdio: {
    core: fullToolSet,
    'core-ro': coreRoSet,
    compact: compactStdioSet,
    'compact-ro': compactRoSet,
  },
  http: {
    core: fullToolSet,
    'core-ro': httpRoSet,
    compact: compactHttpSet,
    'compact-ro': compactHttpRoSet,
  },
  sse: {
    core: fullToolSet,
    'core-ro': sseRoSet,
    compact: compactSseSet,
    'compact-ro': compactSseRoSet,
  },
};

/** The transports a tiny binary is served on: no SSE one. */
export type TinyTransport = Exclude<ServedTransport, 'sse'>;
export const TINY_TRANSPORTS: readonly TinyTransport[] = ['stdio', 'http'];
export const TINY_KINDS: readonly TinyKind[] = ['tiny', 'tiny-ro'];

/** Each tiny binary's own tool set, as its command hands it to `main`. */
export const tinyToolSets: Record<TinyTransport, Record<TinyKind, ToolSet>> = {
  stdio: { tiny: tinyStdioSet, 'tiny-ro': tinyRoSet },
  http: { tiny: tinyHttpSet, 'tiny-ro': tinyHttpRoSet },
};

/** One binary as the listings start it: its transport, kind, set and command. */
export interface ServedBinary {
  readonly transport: ServedTransport;
  readonly kind: BinaryKind;
  readonly toolSet: ToolSet;
  readonly bin: string;
}

/**
 * Every binary the listings start: the four kinds on the three transports,
 * then the two tiny kinds on stdio and Streamable HTTP.
 */
export const SERVED_BINARIES: readonly ServedBinary[] = [
  ...KINDS.flatMap((kind) =>
    TRANSPORTS.map((transport) => ({
      transport,
      kind,
      toolSet: toolSets[transport][kind],
      bin: BINARIES[transport][kind].bin,
    })),
  ),
  ...TINY_KINDS.flatMap((kind) =>
    TINY_TRANSPORTS.map((transport) => ({
      transport,
      kind,
      toolSet: tinyToolSets[transport][kind],
      bin: BINARIES[transport][kind].bin,
    })),
  ),
];

const sapHeaders = (url: string): Record<string, string> => ({
  'x-sap-url': url,
  'x-sap-client': '100',
  'x-sap-login': 'SURFACE_USER',
  'x-sap-password': 'surface-password',
});

/** The port a started server listens on: port 0 asked, the system's choice read back. */
function boundPort(server: { listeningPort(): number | undefined }): number {
  const port = server.listeningPort();
  if (port === undefined) throw new Error('the server listens on no port');
  return port;
}

async function listOver(
  transport: Parameters<Client['connect']>[0],
): Promise<ListedTool[]> {
  const client = new Client({ name: 'listed-schemas', version: '1' });
  await client.connect(transport);
  try {
    return (await client.listTools()).tools;
  } finally {
    await client.close();
  }
}

/** The background-run store a launcher hands over where its set serves runs. */
const backgroundRunsOf = (toolSet: ToolSet) =>
  toolSet.backgroundRuns
    ? { backgroundRuns: new InMemoryBackgroundRuns() }
    : {};

/**
 * The resource providers a listing's servers are given: `none` (the tools
 * the registry and the resource store declare, what the coverage guard and
 * the description rules read), or `launcher` — the guides and the script
 * library each launcher registers (`launcherResourceProviders`), whose
 * guide tools a launched binary lists beside them.
 */
export type Providers = 'none' | 'launcher';

const providersOf = (providers: Providers) =>
  providers === 'launcher'
    ? { resourceProviders: launcherResourceProviders({}) }
    : {};

async function stdioTools(
  toolSet: ToolSet,
  providers: Providers,
): Promise<ListedTool[]> {
  const server = new StdioServer(
    registryOf(toolSet, 'stdio', { dataTools: true }),
    undefined,
    {
      batch: new InstanceBatch({ keepRawParts: false }),
      ...backgroundRunsOf(toolSet),
      ...scriptRunsOf(toolSet),
      ...providersOf(providers),
    },
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.start(undefined, serverSide);
  return listOver(clientSide);
}

async function sseTools(
  toolSet: ToolSet,
  standIn: AdtStandIn,
  providers: Providers,
): Promise<ListedTool[]> {
  const sse = new SseServer(registryOf(toolSet, 'sse', { dataTools: true }), {
    host: '127.0.0.1',
    port: 0,
    batch: { keepRawParts: false },
    ...backgroundRunsOf(toolSet),
    ...scriptRunsOf(toolSet),
    ...providersOf(providers),
  });
  await sse.start();
  const port = boundPort(sse);
  const headers = sapHeaders(standIn.url);
  try {
    return await listOver(
      new SSEClientTransport(new URL(`http://127.0.0.1:${port}/sse`), {
        requestInit: { headers },
        eventSourceInit: {
          fetch: (url, init) =>
            fetch(url, {
              ...init,
              headers: { ...(init?.headers ?? {}), ...headers },
            }),
        },
      }),
    );
  } finally {
    await sse.stop();
  }
}

async function httpTools(
  toolSet: ToolSet,
  standIn: AdtStandIn,
  providers: Providers,
): Promise<ListedTool[]> {
  const mcp = new StreamableHttpServer(
    registryOf(toolSet, 'http', { dataTools: true }),
    {
      host: '127.0.0.1',
      port: 0,
      batch: { keepRawParts: false },
      ...backgroundRunsOf(toolSet),
      ...scriptRunsOf(toolSet),
      ...providersOf(providers),
    },
  );
  await mcp.start();
  const port = boundPort(mcp);
  try {
    return await listOver(
      clientTransport(
        new StreamableHTTPClientTransport(
          new URL(`http://127.0.0.1:${port}/mcp/stream/http`),
          { requestInit: { headers: sapHeaders(standIn.url) } },
        ),
      ),
    );
  } finally {
    await mcp.stop();
  }
}

/** A client connected to one binary's server, and how to end both. */
export interface BinaryClient {
  readonly client: Client;
  close(): Promise<void>;
}

/**
 * A client of the `kind` binary on `transport`, its server started as
 * {@link listBinaries} starts it (SAP headers naming `standIn` over HTTP
 * and SSE). The caller declares `SAP_SYSTEM_TYPE` first.
 */
export function binaryClient(
  transport: ServedTransport,
  kind: ToolSetKind,
  standIn: AdtStandIn,
): Promise<BinaryClient> {
  return toolSetClient(transport, toolSets[transport][kind], standIn);
}

/** A client of a server of `toolSet` on `transport`, started as {@link binaryClient} starts one. */
export async function toolSetClient(
  transport: ServedTransport,
  toolSet: ToolSet,
  standIn: AdtStandIn,
): Promise<BinaryClient> {
  const client = new Client({ name: 'binary-client', version: '1' });
  if (transport === 'stdio') {
    const server = new StdioServer(
      registryOf(toolSet, 'stdio', { dataTools: true }),
      undefined,
      {
        batch: new InstanceBatch({ keepRawParts: false }),
        ...backgroundRunsOf(toolSet),
        ...scriptRunsOf(toolSet),
      },
    );
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.start(undefined, serverSide);
    await client.connect(clientSide);
    return { client, close: () => client.close() };
  }
  const headers = sapHeaders(standIn.url);
  if (transport === 'sse') {
    const sse = new SseServer(registryOf(toolSet, 'sse', { dataTools: true }), {
      host: '127.0.0.1',
      port: 0,
      batch: { keepRawParts: false },
      ...backgroundRunsOf(toolSet),
      ...scriptRunsOf(toolSet),
    });
    await sse.start();
    const port = boundPort(sse);
    await client.connect(
      new SSEClientTransport(new URL(`http://127.0.0.1:${port}/sse`), {
        requestInit: { headers },
        eventSourceInit: {
          fetch: (url, init) =>
            fetch(url, {
              ...init,
              headers: { ...(init?.headers ?? {}), ...headers },
            }),
        },
      }),
    );
    return {
      client,
      close: async () => {
        await client.close();
        await sse.stop();
      },
    };
  }
  const mcp = new StreamableHttpServer(
    registryOf(toolSet, 'http', { dataTools: true }),
    {
      host: '127.0.0.1',
      port: 0,
      batch: { keepRawParts: false },
      ...backgroundRunsOf(toolSet),
      ...scriptRunsOf(toolSet),
    },
  );
  await mcp.start();
  const port = boundPort(mcp);
  await client.connect(
    clientTransport(
      new StreamableHTTPClientTransport(
        new URL(`http://127.0.0.1:${port}/mcp/stream/http`),
        { requestInit: { headers } },
      ),
    ),
  );
  return {
    client,
    close: async () => {
      await client.close();
      await mcp.stop();
    },
  };
}

/**
 * The listing of every binary ({@link SERVED_BINARIES}) on each of
 * `systemTypes`, each declared through `SAP_SYSTEM_TYPE` as a launcher reads
 * it. The caller restores `SAP_SYSTEM_TYPE` afterwards.
 */
export async function listBinaries(
  systemTypes: readonly SystemType[],
  standIn: AdtStandIn,
  providers: Providers = 'none',
): Promise<Listing[]> {
  const listings: Listing[] = [];
  for (const systemType of systemTypes) {
    process.env.SAP_SYSTEM_TYPE = systemType;
    for (const { transport, toolSet, bin } of SERVED_BINARIES) {
      const tools =
        transport === 'stdio'
          ? await stdioTools(toolSet, providers)
          : transport === 'sse'
            ? await sseTools(toolSet, standIn, providers)
            : await httpTools(toolSet, standIn, providers);
      listings.push({ systemType, bin, tools });
    }
  }
  return listings;
}

/** A declared system type, or none declared (`SAP_SYSTEM_TYPE` unset). */
export type DeclaredType = SystemType | 'none';

/** Declares `systemType` as a launcher reads it: `none` unsets it. */
export function declare(systemType: DeclaredType): void {
  if (systemType === 'none') delete process.env.SAP_SYSTEM_TYPE;
  else process.env.SAP_SYSTEM_TYPE = systemType;
}

/** One prompt as `prompts/list` answers it, with what each argument completes. */
export interface ListedPrompt {
  readonly prompt: Prompt;
  /** Argument → the values `completion/complete` answers for an empty value; only arguments that complete. */
  readonly completions: Readonly<Record<string, readonly string[]>>;
}

/** One server's prompts: which binary, on which declared system type. */
export interface PromptListing {
  readonly systemType: DeclaredType;
  readonly bin: string;
  readonly transport: ServedTransport;
  readonly kind: BinaryKind;
  /** The binary's own tool set, the one its server was started with. */
  readonly toolSet: ToolSet;
  readonly prompts: readonly ListedPrompt[];
}

/** The prompts `client`'s server lists, each argument's completion beside it; none without the capability. */
export async function promptsOf(client: Client): Promise<ListedPrompt[]> {
  if (client.getServerCapabilities()?.prompts === undefined) return [];
  const listed: ListedPrompt[] = [];
  for (const prompt of (await client.listPrompts()).prompts) {
    const completions: Record<string, readonly string[]> = {};
    for (const argument of prompt.arguments ?? []) {
      const { completion } = await client.complete({
        ref: { type: 'ref/prompt', name: prompt.name },
        argument: { name: argument.name, value: '' },
      });
      if (completion.values.length > 0) {
        completions[argument.name] = completion.values;
      }
    }
    listed.push({ prompt, completions });
  }
  return listed;
}

/**
 * The prompts of every binary ({@link SERVED_BINARIES}) on each of
 * `systemTypes`, each declared as a launcher reads it, read as a
 * client reads them: `prompts/list`, and `completion/complete` with an empty
 * value for every argument of every prompt. The caller restores
 * `SAP_SYSTEM_TYPE` afterwards.
 */
export async function listBinaryPrompts(
  systemTypes: readonly DeclaredType[],
  standIn: AdtStandIn,
): Promise<PromptListing[]> {
  const listings: PromptListing[] = [];
  for (const systemType of systemTypes) {
    declare(systemType);
    for (const { transport, kind, toolSet, bin } of SERVED_BINARIES) {
      const { client, close } = await toolSetClient(
        transport,
        toolSet,
        standIn,
      );
      try {
        listings.push({
          systemType,
          bin,
          transport,
          kind,
          toolSet,
          prompts: await promptsOf(client),
        });
      } finally {
        await close();
      }
    }
  }
  return listings;
}

const SYSTEM_KINDS: readonly SystemKind[] = ['onprem', 'cloud'];

/**
 * `tools/list` of all sixteen binaries on both variants, `onprem` and
 * `cloud`: one entry per tool, binary and variant. Restores
 * `SAP_SYSTEM_TYPE` and the process latch as it found them. With
 * `providers: 'launcher'` each server has its launcher's resource
 * providers, so the guide tools they bring are listed too.
 */
export async function servedTools(
  providers: Providers = 'none',
): Promise<readonly ServedTool[]> {
  const saved = process.env.SAP_SYSTEM_TYPE;
  resetProcessLatchForTests();
  const standIn = await adtStandIn();
  try {
    const served: ServedTool[] = [];
    for (const variant of SYSTEM_KINDS) {
      for (const { bin, tools } of await listBinaries(
        [variant],
        standIn,
        providers,
      )) {
        for (const tool of tools) {
          served.push({
            name: tool.name,
            variant,
            binary: bin,
            schema: tool.inputSchema,
          });
        }
      }
    }
    return served;
  } finally {
    await standIn.close();
    if (saved === undefined) delete process.env.SAP_SYSTEM_TYPE;
    else process.env.SAP_SYSTEM_TYPE = saved;
    resetProcessLatchForTests();
  }
}
