/**
 * The launchers' bound of one RunScripts call (RunScripts design, "The
 * bound"): `--script-runs-parallel` / `MCP_SCRIPT_RUNS_PARALLEL` / YAML
 * `script-runs.parallel` reaches the owner each launcher builds — 16 when
 * not given — and RunScripts' description; it leaves the owner's
 * `parallelCalls` at its own value, and `--script-parallel-calls` leaves it.
 * The readers alone: `src/__tests__/unit/config/readOnlyHintActions.test.ts`.
 *
 * Runs in `npm test`; listeners on 127.0.0.1:0, in-memory transports.
 */

import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { afterEach, describe, it, mock } from 'node:test';
import type { ScriptRunOwner } from '@mcp-abap-adt/lib/embeddable';
import { fullToolSet } from '@mcp-abap-adt/lib/tool-set';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { main as httpMain } from '../../http/launcher';
import { main as sseMain } from '../../sse/launcher';
import { readCoreConfig } from '../../stdio/config/coreParameters';
import { launch } from '../../stdio/launcher';
import { StdioServer } from '../../stdio/StdioServer';

const savedEnv = process.env;
afterEach(() => {
  process.env = savedEnv;
  mock.restoreAll();
});

function cleanEnv(extra: NodeJS.ProcessEnv = {}): void {
  const clean: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(savedEnv)) {
    if (!key.startsWith('SAP_') && !key.startsWith('MCP_')) clean[key] = value;
  }
  process.env = { ...clean, SAP_SYSTEM_TYPE: 'onprem', ...extra };
}

const edges = (argv: string[]) => ({
  argv,
  stdout: () => {},
  stderr: () => {},
  exit: () => {},
  processLike: Object.assign(new EventEmitter(), {
    stdin: new EventEmitter(),
  }),
});

const LISTENERS = [
  [
    'http',
    httpMain,
    'mcp-abap-adt-http',
    '@mcp-abap-adt/http',
    ['--host=127.0.0.1', '--port=0'],
    'instanceScriptRunOwner',
  ],
  [
    'sse',
    sseMain,
    'mcp-abap-adt-sse',
    '@mcp-abap-adt/sse',
    ['--sse-host=127.0.0.1', '--sse-port=0'],
    'scriptRunOwner',
  ],
] as const;

for (const [name, main, program, packageName, where, field] of LISTENERS) {
  describe(`${name}: --script-runs-parallel reaches the owner`, () => {
    const owner = async (extra: string[], env: NodeJS.ProcessEnv = {}) => {
      cleanEnv(env);
      const server = await main(
        { toolSet: fullToolSet, program, version: '0.0.0', packageName },
        edges([...where, ...extra]),
      );
      try {
        const held: ScriptRunOwner | undefined = Reflect.get(
          Object(server),
          field,
        );
        return {
          scriptRunsParallel: held?.scriptRunsParallel,
          parallelCalls: held?.parallelCalls,
        };
      } finally {
        await server?.stop();
      }
    };

    it('CLI and environment; 16 when not given; parallelCalls apart', async () => {
      assert.deepEqual(await owner(['--script-runs-parallel=4']), {
        scriptRunsParallel: 4,
        parallelCalls: 16,
      });
      assert.deepEqual(await owner([], { MCP_SCRIPT_RUNS_PARALLEL: '3' }), {
        scriptRunsParallel: 3,
        parallelCalls: 16,
      });
      assert.deepEqual(await owner(['--script-parallel-calls=4']), {
        scriptRunsParallel: 16,
        parallelCalls: 4,
      });
    });
  });
}

describe('stdio: --script-runs-parallel reaches the owner and the description', () => {
  const launched = async (
    argv: string[],
    env: NodeJS.ProcessEnv,
    yaml: Parameters<typeof readCoreConfig>[2],
  ) => {
    cleanEnv(env);
    const started: StdioServer[] = [];
    const start = mock.method(
      StdioServer.prototype,
      'start',
      async function (this: StdioServer) {
        started.push(this);
      },
    );
    await launch(
      readCoreConfig(argv, process.env, yaml),
      {
        toolSet: fullToolSet,
        program: 'mcp-abap-adt',
        version: '0.0.0',
        packageName: '@mcp-abap-adt/core',
      },
      {
        stderr: () => {},
        exit: () => {},
        processLike: Object.assign(new EventEmitter(), {
          stdin: new EventEmitter(),
        }),
        platform: 'linux',
      } as unknown as Parameters<typeof launch>[2],
    );
    start.mock.restore();
    const server = started[0];
    assert.ok(server !== undefined, 'the launcher started no instance');
    const owner: ScriptRunOwner | undefined = Reflect.get(
      server,
      'scriptRunOwner',
    );
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.start(undefined, serverSide);
    const client = new Client({ name: 'bound', version: '1' });
    await client.connect(clientSide);
    try {
      const tools = (await client.listTools()).tools;
      const description = tools.find(
        (tool) => tool.name === 'RunScripts',
      )?.description;
      return {
        scriptRunsParallel: owner?.scriptRunsParallel,
        parallelCalls: owner?.parallelCalls,
        description: description ?? '',
      };
    } finally {
      await client.close();
    }
  };

  for (const [form, argv, env, yaml] of [
    ['CLI', ['--script-runs-parallel=4'], {}, null],
    ['environment', [], { MCP_SCRIPT_RUNS_PARALLEL: '4' }, null],
    ['YAML', [], {}, { 'script-runs': { parallel: 4 } }],
  ] as const) {
    it(`${form}: 4 reaches the owner and RunScripts' description`, async () => {
      const read = await launched([...argv], { ...env }, yaml);
      assert.equal(read.scriptRunsParallel, 4);
      assert.equal(read.parallelCalls, 16);
      assert.ok(read.description.includes('At most 4 run at once'));
    });
  }

  it('not given: 16', async () => {
    const read = await launched([], {}, null);
    assert.equal(read.scriptRunsParallel, 16);
    assert.ok(read.description.includes('At most 16 run at once'));
  });
});
