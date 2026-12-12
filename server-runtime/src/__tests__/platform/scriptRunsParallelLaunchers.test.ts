/**
 * What each launcher hands its server from two rows (RunScripts design,
 * "The bound" and "readOnlyHint"), read as a client reads it:
 *
 * - `--script-runs-parallel` / `MCP_SCRIPT_RUNS_PARALLEL` / YAML
 *   `script-runs.parallel` reaches the owner the launcher builds — 16 when
 *   not given — and RunScripts' description; it leaves the owner's
 *   `parallelCalls` at its own value, and `--script-parallel-calls` leaves it.
 * - `--read-only-hint-actions` reaches the server: a list marks exactly its
 *   tools, `none` none — on core-ro, whose run tools carry the hint when
 *   nothing is given.
 *
 * stdio over an in-memory transport, Streamable HTTP and SSE over their own
 * transports on 127.0.0.1:0 beside an ADT stand-in on 127.0.0.1. The
 * readers alone: `src/__tests__/unit/config/readOnlyHintActions.test.ts`.
 */

import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { after, afterEach, before, describe, it } from 'node:test';
import type { ScriptRunOwner } from '@mcp-abap-adt/lib/embeddable';
import { fullToolSet, type ToolSet } from '@mcp-abap-adt/lib/tool-set';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { readOnlyToolSet as coreRoSet } from '../../../../core-ro/src/launcher';
import { readOnlyToolSet as httpRoSet } from '../../../../http-ro/src/launcher';
import {
  type AdtStandIn,
  adtStandIn,
} from '../../../../src/__tests__/helpers/adtStandIn';
import { clientTransport } from '../../../../src/__tests__/helpers/clientTransport';
import { readOnlyToolSet as sseRoSet } from '../../../../sse-ro/src/launcher';
import { readHttpConfig } from '../../http/config/httpParameters';
import {
  type HttpLauncherDeps,
  launch as launchHttp,
} from '../../http/launcher';
import { readSseConfig } from '../../sse/config/sseParameters';
import { launch as launchSse, type SseLauncherDeps } from '../../sse/launcher';
import { readCoreConfig } from '../../stdio/config/coreParameters';
import { type LauncherDeps, launch as launchStdio } from '../../stdio/launcher';

type Yaml = Parameters<typeof readCoreConfig>[2];

/** What a launched server answered: its owner's two bounds and its tools. */
interface Launched {
  readonly scriptRunsParallel: number | undefined;
  readonly parallelCalls: number | undefined;
  readonly tools: readonly Tool[];
}

let standIn: AdtStandIn;
before(async () => {
  standIn = await adtStandIn();
});
after(async () => {
  await standIn.close();
});

const savedEnv = process.env;
afterEach(() => {
  process.env = savedEnv;
});

function cleanEnv(extra: NodeJS.ProcessEnv = {}): void {
  const clean: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(savedEnv)) {
    if (!key.startsWith('SAP_') && !key.startsWith('MCP_')) clean[key] = value;
  }
  process.env = { ...clean, SAP_SYSTEM_TYPE: 'onprem', ...extra };
}

const processLike = () =>
  Object.assign(new EventEmitter(), { stdin: new EventEmitter() });

const sapHeaders = (): Record<string, string> => ({
  'x-sap-url': standIn.url,
  'x-sap-client': '100',
  'x-sap-login': 'BOUND_USER',
  'x-sap-password': 'bound-password',
});

/** `tools/list` as the wire carries it: keys holding `undefined` dropped. */
async function listOver(
  transport: Parameters<Client['connect']>[0],
): Promise<readonly Tool[]> {
  const client = new Client({ name: 'launched', version: '1' });
  await client.connect(transport);
  try {
    const tools: readonly Tool[] = JSON.parse(
      JSON.stringify((await client.listTools()).tools),
    );
    return tools;
  } finally {
    await client.close();
  }
}

function ownerFields(owner: ScriptRunOwner | undefined) {
  return {
    scriptRunsParallel: owner?.scriptRunsParallel,
    parallelCalls: owner?.parallelCalls,
  };
}

/** The stdio launcher's deps: no login, the test's transport. */
function stdioDeps(
  exits: number[],
  transport: NonNullable<LauncherDeps['transport']>,
): LauncherDeps {
  return {
    browserStrategy: () => {
      throw new Error('no login in this test');
    },
    stderr: () => {},
    exit: (code) => {
      exits.push(code);
    },
    processLike: processLike(),
    platform: 'linux',
    transport,
  };
}

/** The HTTP and SSE launchers' deps. */
function listenerDeps(exits: number[]): HttpLauncherDeps & SseLauncherDeps {
  return {
    stderr: () => {},
    exit: (code) => {
      exits.push(code);
    },
    processLike: processLike(),
  };
}

/** stdio: the tools its instance lists (the owner shows in the description). */
async function stdio(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  yaml: Yaml,
  toolSet: ToolSet = fullToolSet,
): Promise<readonly Tool[]> {
  cleanEnv(env);
  const exits: number[] = [];
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await launchStdio(
    readCoreConfig([...argv], process.env, yaml),
    {
      toolSet,
      program: 'mcp-abap-adt',
      version: '0.0.0',
      packageName: '@mcp-abap-adt/core',
    },
    stdioDeps(exits, serverSide),
  );
  assert.deepEqual(exits, []);
  return listOver(clientSide);
}

async function http(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  yaml: Yaml,
  toolSet: ToolSet = fullToolSet,
): Promise<Launched> {
  cleanEnv(env);
  const exits: number[] = [];
  const server = await launchHttp(
    readHttpConfig(
      ['--host=127.0.0.1', '--port=0', ...argv],
      process.env,
      yaml,
    ),
    {
      toolSet,
      program: 'mcp-abap-adt-http',
      version: '0.0.0',
      packageName: '@mcp-abap-adt/http',
    },
    listenerDeps(exits),
  );
  assert.ok(server !== undefined, `the HTTP launcher exited: ${exits}`);
  try {
    const port = server.listeningPort();
    assert.ok(port !== undefined);
    const owner: ScriptRunOwner | undefined = Reflect.get(
      server,
      'instanceScriptRunOwner',
    );
    const tools = await listOver(
      clientTransport(
        new StreamableHTTPClientTransport(
          new URL(`http://127.0.0.1:${port}/mcp/stream/http`),
          { requestInit: { headers: sapHeaders() } },
        ),
      ),
    );
    return { ...ownerFields(owner), tools };
  } finally {
    await server.stop();
  }
}

async function sse(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  yaml: Yaml,
  toolSet: ToolSet = fullToolSet,
): Promise<Launched> {
  cleanEnv(env);
  const exits: number[] = [];
  const server = await launchSse(
    readSseConfig(
      ['--sse-host=127.0.0.1', '--sse-port=0', ...argv],
      process.env,
      yaml,
    ),
    {
      toolSet,
      program: 'mcp-abap-adt-sse',
      version: '0.0.0',
      packageName: '@mcp-abap-adt/sse',
    },
    listenerDeps(exits),
  );
  assert.ok(server !== undefined, `the SSE launcher exited: ${exits}`);
  try {
    const port = server.listeningPort();
    assert.ok(port !== undefined);
    const owner: ScriptRunOwner | undefined = Reflect.get(
      server,
      'scriptRunOwner',
    );
    const headers = sapHeaders();
    const tools = await listOver(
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
    return { ...ownerFields(owner), tools };
  } finally {
    await server.stop();
  }
}

const descriptionOf = (tools: readonly Tool[], name: string): string =>
  tools.find((tool) => tool.name === name)?.description ?? '';

const hinted = (tools: readonly Tool[]): string[] =>
  tools
    .filter((tool) => tool.annotations?.readOnlyHint === true)
    .map((tool) => tool.name)
    .sort();

function noAnnotations(tools: readonly Tool[]): void {
  assert.ok(tools.length > 0);
  for (const tool of tools) {
    assert.equal(Object.hasOwn(tool, 'annotations'), false, tool.name);
  }
}

const FORMS: ReadonlyArray<
  readonly [string, readonly string[], NodeJS.ProcessEnv, Yaml]
> = [
  ['CLI', ['--script-runs-parallel=4'], {}, null],
  ['environment', [], { MCP_SCRIPT_RUNS_PARALLEL: '4' }, null],
  ['YAML', [], {}, { 'script-runs': { parallel: 4 } }],
];

const LISTENERS = [
  ['http', http, httpRoSet],
  ['sse', sse, sseRoSet],
] as const;

for (const [name, launched, roSet] of LISTENERS) {
  describe(`${name}: --script-runs-parallel reaches the owner and the description`, () => {
    for (const [form, argv, env, yaml] of FORMS) {
      it(`${form}: 4, parallelCalls left at 16`, async () => {
        const read = await launched(argv, env, yaml);
        assert.equal(read.scriptRunsParallel, 4);
        assert.equal(read.parallelCalls, 16);
        assert.ok(
          descriptionOf(read.tools, 'RunScripts').includes(
            'At most 4 run at once',
          ),
        );
      });
    }

    it('not given: 16', async () => {
      const read = await launched([], {}, null);
      assert.equal(read.scriptRunsParallel, 16);
      assert.ok(
        descriptionOf(read.tools, 'RunScripts').includes(
          'At most 16 run at once',
        ),
      );
    });

    it('--script-parallel-calls leaves it', async () => {
      const read = await launched(['--script-parallel-calls=4'], {}, null);
      assert.equal(read.scriptRunsParallel, 16);
      assert.equal(read.parallelCalls, 4);
    });
  });

  describe(`${name}: --read-only-hint-actions reaches the server`, () => {
    it('core-ro given nothing: its run tools', async () => {
      const read = await launched([], {}, null, roSet);
      assert.deepEqual(hinted(read.tools), ['RunScript', 'RunScripts']);
    });

    it('core-ro, none: no tool carries annotations', async () => {
      const read = await launched(
        ['--read-only-hint-actions=none'],
        {},
        null,
        roSet,
      );
      noAnnotations(read.tools);
    });

    it('core-ro, GetClass: GetClass alone', async () => {
      const read = await launched(
        ['--read-only-hint-actions=GetClass'],
        {},
        null,
        roSet,
      );
      assert.deepEqual(hinted(read.tools), ['GetClass']);
    });
  });
}

describe('stdio: --script-runs-parallel reaches the description', () => {
  for (const [form, argv, env, yaml] of FORMS) {
    it(`${form}: RunScripts states 4`, async () => {
      const tools = await stdio(argv, env, yaml);
      assert.ok(
        descriptionOf(tools, 'RunScripts').includes('At most 4 run at once'),
      );
    });
  }

  it('not given: 16', async () => {
    const tools = await stdio([], {}, null);
    assert.ok(
      descriptionOf(tools, 'RunScripts').includes('At most 16 run at once'),
    );
  });

  it('core-ro, none: no tool carries annotations', async () => {
    noAnnotations(
      await stdio(['--read-only-hint-actions=none'], {}, null, coreRoSet),
    );
  });
});
