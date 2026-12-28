/**
 * The tools every start serves, read as a client reads them (`tools/list`):
 * the four binaries, each with `--set ro` and `rw` under `--profile full`,
 * core's two under `tiny`, and the two `rw` sets over stdio with
 * `--allow-workaround`, fourteen servers — stdio over an in-memory transport,
 * Streamable HTTP over real HTTP — per declared
 * system type (`SAP_SYSTEM_TYPE`, which a launcher requires).
 *
 * `listBinaries` is what the listed-schema test reads (every system type,
 * `legacy` included); `servedTools` is what the coverage guard derives its
 * required keys from (the on-premise and cloud variants, the two system
 * kinds a live run reaches).
 *
 * A server under `tiny` is started as every other, its registry built as the
 * launcher builds it (`tinySets.ts`), so what it lists is the profile's tools
 * alone.
 */

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Prompt, Tool } from '@modelcontextprotocol/sdk/types.js';
import { InMemoryBackgroundRuns } from '../../../background-runs-memory/src/InMemoryBackgroundRuns';
import { compactToolSets as compactStdioSets } from '../../../compact/src/launcher';
import { compactToolSets as compactHttpSets } from '../../../compact-http/src/launcher';
import { StreamableHttpServer } from '../../../server-runtime/src/http/StreamableHttpServer';
import { launcherResourceProviders } from '../../../server-runtime/src/resourceProviders';
import { StdioServer } from '../../../server-runtime/src/stdio/StdioServer';
import { resetProcessLatchForTests } from '../../lib/activeTools';
import { InstanceBatch } from '../../lib/batch/InstanceBatch';
import { temporaryObjectsServed } from '../../lib/scriptRuns/temporaryObjects';
import {
  BINARIES,
  coreToolSets,
  type ServedTransport,
  type ToolSet,
  type ToolSetKind,
  toolSetNameOf,
} from '../../lib/toolSet';
import { type AdtStandIn, adtStandIn } from './adtStandIn';
import { clientTransport } from './clientTransport';
import { scriptRunsOf } from './listingScriptRuns';
import {
  registryOf,
  tinyHttpReadOnlyToolSet,
  tinyHttpToolSet,
  tinyReadOnlyToolSet,
  tinyToolSet,
} from './tinySets';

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

export const TRANSPORTS: readonly ServedTransport[] = ['stdio', 'http'];
export const KINDS: readonly ToolSetKind[] = [
  'core',
  'core-ro',
  'compact',
  'compact-ro',
];

/** Each family's two sets, as its binary hands them to `main`. */
export const toolSets: Record<ServedTransport, Record<ToolSetKind, ToolSet>> = {
  stdio: {
    core: coreToolSets.rw,
    'core-ro': coreToolSets.ro,
    compact: compactStdioSets.rw,
    'compact-ro': compactStdioSets.ro,
  },
  http: {
    core: coreToolSets.rw,
    'core-ro': coreToolSets.ro,
    compact: compactHttpSets.rw,
    'compact-ro': compactHttpSets.ro,
  },
};

/** Core's two sets under the profile `tiny`, per transport. */
const TINY_SETS: Readonly<Record<ServedTransport, readonly ToolSet[]>> = {
  stdio: [tinyToolSet, tinyReadOnlyToolSet],
  http: [tinyHttpToolSet, tinyHttpReadOnlyToolSet],
};

/** One start the listings make: its transport, set and profile. */
export interface ServedStart {
  readonly transport: ServedTransport;
  readonly kind: ToolSetKind;
  readonly profile: 'full' | 'tiny';
  readonly toolSet: ToolSet;
  /** `--allow-workaround`: a script run may create temporary objects (never on ABAP Cloud). */
  readonly temporaryObjects: boolean;
  /** The command with its set, profile and switches: what a listing is named by. */
  readonly bin: string;
}

/** The command that serves `toolSet` on `transport` under `profile`. */
export function startOf(
  transport: ServedTransport,
  toolSet: ToolSet,
  profile: 'full' | 'tiny' = 'full',
  temporaryObjects = false,
): string {
  const family = toolSet.kind.startsWith('compact') ? 'compact' : 'core';
  const start = `${BINARIES[transport][family].bin} --set ${toolSetNameOf(toolSet)} --profile ${profile}`;
  return temporaryObjects ? `${start} --allow-workaround` : start;
}

/**
 * The families' `rw` sets over stdio with `--allow-workaround`: the
 * starts where every route a library script declares is given (the data
 * tools are on in every listing), so every library prompt is listed — and
 * documented — on some recorded start.
 */
const TEMPORARY_OBJECT_KINDS: readonly ToolSetKind[] = ['core', 'compact'];

/**
 * Every start the listings make: the four sets whole, then core's two under
 * `tiny`, on both transports, then the two `rw` sets with temporary objects
 * over stdio.
 */
export const SERVED_STARTS: readonly ServedStart[] = [
  ...KINDS.flatMap((kind) =>
    TRANSPORTS.map((transport) => ({
      transport,
      kind,
      profile: 'full' as const,
      toolSet: toolSets[transport][kind],
      temporaryObjects: false,
      bin: startOf(transport, toolSets[transport][kind]),
    })),
  ),
  ...([0, 1] as const).flatMap((at) =>
    TRANSPORTS.flatMap((transport) => {
      const toolSet = TINY_SETS[transport][at];
      return toolSet === undefined
        ? []
        : [
            {
              transport,
              kind: toolSet.kind,
              profile: 'tiny' as const,
              toolSet,
              temporaryObjects: false,
              bin: startOf(transport, toolSet, 'tiny'),
            },
          ];
    }),
  ),
  ...TEMPORARY_OBJECT_KINDS.map((kind) => ({
    transport: 'stdio' as const,
    kind,
    profile: 'full' as const,
    toolSet: toolSets.stdio[kind],
    temporaryObjects: true,
    bin: startOf('stdio', toolSets.stdio[kind], 'full', true),
  })),
];

/**
 * What a start with `temporaryObjects` serves on the declared system type, as
 * a launcher decides it (`temporaryObjectsServed`): never on ABAP Cloud.
 */
export const temporaryObjectsOf = (temporaryObjects: boolean): boolean =>
  temporaryObjectsServed(temporaryObjects, process.env.SAP_SYSTEM_TYPE);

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
 * The resource providers every listing's servers are given: the guides and
 * the script library each launcher registers (`launcherResourceProviders`),
 * so a listing is what a launched binary lists — the guide tools those
 * providers bring (FindGuide, ReadGuide, FindTool) among its tools, under
 * every rule the listings feed (the description rules, the coverage guard,
 * the listed schemas, hard mode).
 */
const launcherProviders = () => ({
  resourceProviders: launcherResourceProviders({}),
  // The operation prompts listed, as `--tool-prompts=on` lists them: the
  // prompt listings and their rules cover them (off by default, where the
  // catalog alone is listed: `toolPromptsSwitch.test.ts`).
  toolPrompts: true,
});

async function stdioTools(
  toolSet: ToolSet,
  temporaryObjects: boolean,
): Promise<ListedTool[]> {
  const temporary = temporaryObjectsOf(temporaryObjects);
  const server = new StdioServer(
    registryOf(toolSet, 'stdio', {
      dataTools: true,
      workaround: temporaryObjects,
      temporaryObjects: temporary,
    }),
    undefined,
    {
      allowWorkaround: temporaryObjects,
      batch: new InstanceBatch({ keepRawParts: false }),
      ...backgroundRunsOf(toolSet),
      ...scriptRunsOf(toolSet),
      ...launcherProviders(),
    },
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.start(undefined, serverSide);
  return listOver(clientSide);
}

async function httpTools(
  toolSet: ToolSet,
  standIn: AdtStandIn,
  temporaryObjects: boolean,
): Promise<ListedTool[]> {
  const temporary = temporaryObjectsOf(temporaryObjects);
  const mcp = new StreamableHttpServer(
    registryOf(toolSet, 'http', {
      dataTools: true,
      workaround: temporaryObjects,
      temporaryObjects: temporary,
    }),
    {
      allowWorkaround: temporaryObjects,
      host: '127.0.0.1',
      port: 0,
      batch: { keepRawParts: false },
      ...backgroundRunsOf(toolSet),
      ...scriptRunsOf(toolSet),
      ...launcherProviders(),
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
 * {@link listBinaries} starts it (SAP headers naming `standIn` over HTTP). The caller declares `SAP_SYSTEM_TYPE` first.
 */
export function binaryClient(
  transport: ServedTransport,
  kind: ToolSetKind,
  standIn: AdtStandIn,
): Promise<BinaryClient> {
  return toolSetClient(transport, toolSets[transport][kind], standIn);
}

/**
 * A client of a server of `toolSet` on `transport`, started as
 * {@link binaryClient} starts one; with `temporaryObjects`, as
 * `--allow-workaround` starts it.
 */
export async function toolSetClient(
  transport: ServedTransport,
  toolSet: ToolSet,
  standIn: AdtStandIn,
  temporaryObjects = false,
): Promise<BinaryClient> {
  const client = new Client({ name: 'binary-client', version: '1' });
  const temporary = temporaryObjectsOf(temporaryObjects);
  const served = {
    dataTools: true,
    workaround: temporaryObjects,
    temporaryObjects: temporary,
  };
  if (transport === 'stdio') {
    const server = new StdioServer(
      registryOf(toolSet, 'stdio', served),
      undefined,
      {
        allowWorkaround: temporaryObjects,
        batch: new InstanceBatch({ keepRawParts: false }),
        ...backgroundRunsOf(toolSet),
        ...scriptRunsOf(toolSet),
        ...launcherProviders(),
      },
    );
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.start(undefined, serverSide);
    await client.connect(clientSide);
    return { client, close: () => client.close() };
  }
  const headers = sapHeaders(standIn.url);
  const mcp = new StreamableHttpServer(registryOf(toolSet, 'http', served), {
    allowWorkaround: temporaryObjects,
    host: '127.0.0.1',
    port: 0,
    batch: { keepRawParts: false },
    ...backgroundRunsOf(toolSet),
    ...scriptRunsOf(toolSet),
    ...launcherProviders(),
  });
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
 * The listing of every binary ({@link SERVED_STARTS}) on each of
 * `systemTypes`, each declared through `SAP_SYSTEM_TYPE` as a launcher reads
 * it. The caller restores `SAP_SYSTEM_TYPE` afterwards.
 */
export async function listBinaries(
  systemTypes: readonly SystemType[],
  standIn: AdtStandIn,
): Promise<Listing[]> {
  const listings: Listing[] = [];
  for (const systemType of systemTypes) {
    process.env.SAP_SYSTEM_TYPE = systemType;
    for (const { transport, toolSet, temporaryObjects, bin } of SERVED_STARTS) {
      const tools =
        transport === 'stdio'
          ? await stdioTools(toolSet, temporaryObjects)
          : await httpTools(toolSet, standIn, temporaryObjects);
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
  readonly kind: ToolSetKind;
  readonly profile: 'full' | 'tiny';
  /** The binary's own tool set, the one its server was started with. */
  readonly toolSet: ToolSet;
  /** Whether it was started with `--allow-workaround`. */
  readonly temporaryObjects: boolean;
  readonly prompts: readonly ListedPrompt[];
}

/** The prompts `client`'s server lists, each argument's completion beside it; none without the capability. */
export async function promptsOf(client: Client): Promise<ListedPrompt[]> {
  const capabilities = client.getServerCapabilities();
  if (capabilities?.prompts === undefined) return [];
  // Declared where a listed prompt has an argument that completes.
  const completes = capabilities.completions !== undefined;
  const listed: ListedPrompt[] = [];
  for (const prompt of (await client.listPrompts()).prompts) {
    const completions: Record<string, readonly string[]> = {};
    for (const argument of completes ? (prompt.arguments ?? []) : []) {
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
 * The prompts of every binary ({@link SERVED_STARTS}) on each of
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
    for (const start of SERVED_STARTS) {
      const { transport, kind, profile, toolSet, bin } = start;
      const { client, close } = await toolSetClient(
        transport,
        toolSet,
        standIn,
        start.temporaryObjects,
      );
      try {
        listings.push({
          systemType,
          bin,
          transport,
          kind,
          profile,
          toolSet,
          temporaryObjects: start.temporaryObjects,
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
 * `tools/list` of all fourteen starts on both variants, `onprem` and
 * `cloud`: one entry per tool, binary and variant. Restores
 * `SAP_SYSTEM_TYPE` and the process latch as it found them. Each server
 * has its launcher's resource providers, so the guide tools they bring are
 * listed too.
 */
export async function servedTools(): Promise<readonly ServedTool[]> {
  const saved = process.env.SAP_SYSTEM_TYPE;
  resetProcessLatchForTests();
  const standIn = await adtStandIn();
  try {
    const served: ServedTool[] = [];
    for (const variant of SYSTEM_KINDS) {
      for (const { bin, tools } of await listBinaries([variant], standIn)) {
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
