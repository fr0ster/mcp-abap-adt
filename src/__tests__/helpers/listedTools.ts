/**
 * A start's `tools/list` as a client reads it, and its record: the helpers
 * of core's frozen list (`coreToolsListFrozen.test.ts`) and of compact's own
 * texts (`compactOwnTexts.test.ts`). A start runs in this process, on the
 * stdio or the Streamable HTTP launcher, with a deferred logon against the
 * local ADT stand-in.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { readHttpConfig } from '../../../server-runtime/src/http/config/httpParameters';
import { launch as launchHttp } from '../../../server-runtime/src/http/launcher';
import { readCoreConfig } from '../../../server-runtime/src/stdio/config/coreParameters';
import { launch as launchStdio } from '../../../server-runtime/src/stdio/launcher';
import { resetProcessLatchForTests } from '../../lib/activeTools';
import type { ToolSets } from '../../lib/toolSet';
import { clientTransport } from './clientTransport';

export const TRANSPORTS = ['stdio', 'http'] as const;
export type Transport = (typeof TRANSPORTS)[number];

/** What a tool is frozen as: the four fields a client reads. */
export interface Frozen {
  readonly name: string;
  readonly description: string | undefined;
  readonly inputSchema: unknown;
  readonly annotations: unknown;
}

const processLike = () =>
  Object.assign(new EventEmitter(), { stdin: new EventEmitter() });

export interface Started {
  readonly client: Client | undefined;
  readonly stderr: readonly string[];
  stop(): Promise<void>;
}

export async function startStdio(
  tools: ToolSets,
  argv: readonly string[],
): Promise<Started> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const exits: number[] = [];
  const stderr: string[] = [];
  let ended: () => void = () => undefined;
  const end = new Promise<void>((resolve) => {
    ended = resolve;
  });
  const edges = processLike();
  await launchStdio(
    readCoreConfig(argv, process.env, null, tools),
    { toolSet: tools, program: 'p', version: '0.0.0', packageName: 'p' },
    {
      browserStrategy: () => {
        throw new Error('no login in this test');
      },
      stderr: (line) => stderr.push(line),
      exit: (code) => {
        exits.push(code);
        ended();
      },
      processLike: edges,
      platform: 'linux',
      transport: serverSide,
    },
  );
  if (exits.length > 0) {
    return { client: undefined, stderr, stop: async () => undefined };
  }
  const client = new Client({ name: 'frozen', version: '1' });
  await client.connect(clientSide);
  return {
    client,
    stderr,
    stop: async () => {
      await client.close();
      edges.stdin.emit('end');
      await end;
    },
  };
}

export async function startHttp(
  tools: ToolSets,
  argv: readonly string[],
  standInUrl: string,
): Promise<Started> {
  const stderr: string[] = [];
  const server = await launchHttp(
    readHttpConfig(
      ['--host=127.0.0.1', '--port=0', ...argv],
      process.env,
      null,
      tools,
    ),
    { toolSet: tools, program: 'p', version: '0.0.0', packageName: 'p' },
    {
      stderr: (line) => stderr.push(line),
      exit: () => undefined,
      processLike: processLike(),
    },
  );
  if (server === undefined) {
    return { client: undefined, stderr, stop: async () => undefined };
  }
  const client = new Client({ name: 'frozen', version: '1' });
  await client.connect(
    clientTransport(
      new StreamableHTTPClientTransport(
        new URL(`http://127.0.0.1:${server.listeningPort()}/mcp/stream/http`),
        {
          requestInit: {
            headers: {
              'x-sap-url': standInUrl,
              'x-sap-client': '100',
              'x-sap-login': 'SET_USER',
              'x-sap-password': 'set-password',
            },
          },
        },
      ),
    ),
  );
  return {
    client,
    stderr,
    stop: async () => {
      await client.close();
      await server.stop();
    },
  };
}

/** The tools one start lists, as they are frozen; `more` are further arguments of the start. */
export async function listed(
  tools: ToolSets,
  transport: Transport,
  kind: string,
  set: string,
  profile: string,
  standInUrl: string,
  more: readonly string[] = [],
): Promise<readonly Frozen[]> {
  resetProcessLatchForTests();
  const argv = [
    `--system-type=${kind}`,
    `--set=${set}`,
    `--profile=${profile}`,
    ...more,
  ];
  const started =
    transport === 'stdio'
      ? await startStdio(tools, argv)
      : await startHttp(tools, argv, standInUrl);
  try {
    assert.ok(started.client !== undefined, started.stderr.join('\n'));
    const { tools: found } = await started.client.listTools();
    return found.map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
      annotations: tool.annotations,
    }));
  } finally {
    await started.stop();
  }
}

// -------------------------------------------------------------- comparing --

export const FIELDS = ['description', 'inputSchema', 'annotations'] as const;

/** What is recorded of one start: the ordered names, and a digest per field of each tool. */
export interface Digested {
  readonly tools: readonly string[];
  readonly digests: {
    readonly [name: string]: { readonly [field: string]: string };
  };
}

export const digest = (value: unknown): string =>
  createHash('sha256')
    .update(JSON.stringify(value) ?? 'undefined')
    .digest('hex');

export function recordOf(tools: readonly Frozen[]): Digested {
  const digests: { [name: string]: { [field: string]: string } } = {};
  for (const tool of tools) {
    digests[tool.name] = Object.fromEntries(
      FIELDS.map((field) => [field, digest(tool[field])]),
    );
  }
  return { tools: tools.map((tool) => tool.name), digests };
}

/** The first difference between two records, naming tool and field; `undefined`: none. */
export function firstDifference(
  now: Digested,
  was: Digested,
): string | undefined {
  if (new Set(now.tools).size !== now.tools.length) {
    return 'a tool name is listed twice';
  }
  for (const name of was.tools) {
    if (!now.tools.includes(name)) return `tool ${name} is no longer listed`;
  }
  for (const name of now.tools) {
    if (!was.tools.includes(name)) return `tool ${name} is newly listed`;
  }
  for (let at = 0; at < was.tools.length; at++) {
    if (now.tools[at] !== was.tools[at]) {
      return `order: position ${at} is ${now.tools[at]}, was ${was.tools[at]}`;
    }
  }
  assert.deepEqual(now.tools, was.tools);
  for (const name of was.tools) {
    for (const field of FIELDS) {
      if (now.digests[name]?.[field] !== was.digests[name]?.[field]) {
        return `tool ${name}: field ${field} differs`;
      }
    }
  }
  return undefined;
}
