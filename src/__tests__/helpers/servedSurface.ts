/**
 * What a client sees of a server serving some resource providers: the
 * instructions, the server's description, `tools/list`, `resources/list`
 * and `prompts/list`, each reduced to text and digests. The guides switch's
 * test compares it with the recording taken before the switch existed
 * (`tests/fixtures/guides/guides-on.json`) and, switched off, searches it
 * for any trace of a guide.
 */
import { createHash } from 'node:crypto';
import { compactModifyEntries } from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import {
  compactToolSetOf,
  fullToolSet,
  registryOf,
} from '@mcp-abap-adt/lib/tool-set';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { MemoryResourceStore } from '../../../server-runtime/src/resourceStore';
import type { ResourceProvider } from '../../lib/resources/providers';
import { ProviderServer } from '../unit/resources/providerStand';
import { stand } from '../unit/scriptRuns/runHarness';

/** The two families a surface is recorded for. */
export type SurfaceSet = 'core' | 'compact';

/** One listed tool: its name, its description in full, a digest of its schema. */
export interface ToolSurface {
  readonly name: string;
  readonly description: string;
  readonly schema: string;
}

/** One listed resource: its URI, its description in full. */
export interface ResourceSurface {
  readonly uri: string;
  readonly description: string;
}

/** What a client sees of one server. */
export interface Surface {
  readonly instructions: string;
  readonly description: string;
  readonly tools: readonly ToolSurface[];
  readonly resources: readonly ResourceSurface[];
  readonly prompts: readonly {
    readonly name: string;
    readonly description: string;
  }[];
}

const compactSet = compactToolSetOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
});

const digest = (text: string): string =>
  createHash('sha256').update(text).digest('hex');

/** The surface of a server of `set` serving `providers` (and the operation prompts with `toolPrompts`), over an in-memory transport. */
export async function surfaceOf(
  set: SurfaceSet,
  providers: readonly ResourceProvider[],
  /** `--tool-prompts`: the operation prompts listed; default off, as launched. */
  toolPrompts = false,
): Promise<Surface> {
  const server = new ProviderServer({
    registry:
      set === 'core'
        ? registryOf(fullToolSet, 'stdio', { dataTools: false })
        : registryOf(compactSet, 'stdio', { dataTools: false }),
    providers,
    owner: stand().owner,
    scriptRunTools: {
      tools: set === 'core' ? 'full' : 'compact',
      scope: 'all',
    },
    toolSetKind: set,
    nativeResources: 'stdio',
    toolPrompts,
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'surface', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  try {
    const tools = await client.listTools();
    // A server with nothing to list does not declare the capability.
    const capabilities = client.getServerCapabilities();
    const resources =
      capabilities?.resources === undefined
        ? { resources: [] }
        : await client.listResources();
    const prompts =
      capabilities?.prompts === undefined
        ? { prompts: [] }
        : await client.listPrompts();
    return {
      instructions: client.getInstructions() ?? '',
      description: client.getServerVersion()?.description ?? '',
      tools: tools.tools.map((tool) => ({
        name: tool.name,
        description: tool.description ?? '',
        schema: digest(JSON.stringify(tool.inputSchema)),
      })),
      resources: resources.resources.map((resource) => ({
        uri: resource.uri,
        description: resource.description ?? '',
      })),
      prompts: prompts.prompts.map((prompt) => ({
        name: prompt.name,
        description: prompt.description ?? '',
      })),
    };
  } finally {
    await client.close();
    await server.close();
  }
}

/**
 * Every body a client can read from a server of `set` serving `providers`:
 * each resource `ListResources` lists, read with `ReadResource` (compact's
 * `HandlerResource` `list` and `read`, 2026-12-27), and each
 * prompt `prompts/get` renders with no arguments (a prompt that needs
 * arguments is read with a placeholder per declared argument). Where a body
 * is read from: the key.
 */
export async function bodiesOf(
  set: SurfaceSet,
  providers: readonly ResourceProvider[],
  /** `--tool-prompts`: the operation prompts listed; default off, as launched. */
  toolPrompts = false,
  /** `--allow-workaround`: the workaround scripts served; default off, as launched. */
  allowWorkaround = false,
): Promise<ReadonlyArray<readonly [string, string]>> {
  const owner = stand().owner;
  Object.assign(owner, { resources: new MemoryResourceStore() });
  const server = new ProviderServer({
    registry:
      set === 'core'
        ? registryOf(fullToolSet, 'stdio', { dataTools: false })
        : registryOf(compactSet, 'stdio', { dataTools: false }),
    providers,
    owner,
    scriptRunTools: {
      tools: set === 'core' ? 'full' : 'compact',
      scope: 'all',
    },
    toolSetKind: set,
    toolPrompts,
    allowWorkaround,
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'bodies', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  const bodies: Array<readonly [string, string]> = [];
  const store = (action: 'list' | 'read', args: Record<string, string>) =>
    client.callTool(
      set === 'core'
        ? {
            name: action === 'list' ? 'ListResources' : 'ReadResource',
            arguments: args,
          }
        : { name: 'HandlerResource', arguments: { action, ...args } },
    );
  try {
    const listed = await store('list', {});
    const first = Array.isArray(listed.content) ? listed.content[0] : undefined;
    const document: { resources?: { uri: string }[] } = JSON.parse(
      first !== undefined && first.type === 'text' ? String(first.text) : '{}',
    );
    for (const { uri } of document.resources ?? []) {
      const read = await store('read', { uri });
      bodies.push([`resource ${uri}`, JSON.stringify(read.content)]);
    }
    if (client.getServerCapabilities()?.prompts !== undefined) {
      for (const prompt of (await client.listPrompts()).prompts) {
        const args: Record<string, string> = {};
        for (const argument of prompt.arguments ?? [])
          args[argument.name] = 'x';
        try {
          const got = await client.getPrompt({
            name: prompt.name,
            arguments: args,
          });
          bodies.push([`prompt ${prompt.name}`, JSON.stringify(got.messages)]);
        } catch {
          // A prompt that refuses placeholder arguments has no body to read.
        }
      }
    }
    return bodies;
  } finally {
    await client.close();
    await server.close();
  }
}
